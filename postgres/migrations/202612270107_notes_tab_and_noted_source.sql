begin;

-- Notes tab server search + noted QBank source.
-- * Adds 'noted' to traps.bank_check_scope, traps.bank_pool_flags (staying plain SQL, stable,
--   inlinable, no SECURITY DEFINER, no SET clause), traps.bank_pool, traps.bank_pool_source_counts,
--   traps.bank_source_counts, and traps.create_custom_run.
-- * Adds traps.search_question_notes for student-scoped, cursor-paginated note search across
--   personal note text, concept titles, and question stems, with optional subject filter.

-- 1. Extend traps.bank_check_scope to allow 'noted'.
create or replace function traps.bank_check_scope(
  p_concept text,
  p_sources text[],
  p_difficulty text
) returns void
language plpgsql immutable set search_path = pg_catalog, traps as $$
begin
  if p_sources is not null and exists (
    select 1 from unnest(p_sources) u(s)
    where u.s is null or u.s not in ('unseen','wrong','guessed_right','confident_miss','due_week','saved','noted','all')
  ) then
    raise exception 'invalid source filter' using errcode = '22023';
  end if;
  if p_difficulty is null or p_difficulty not in ('any','easy','medium','hard') then
    raise exception 'invalid difficulty' using errcode = '22023';
  end if;
  if p_concept is not null and btrim(p_concept) = '' then
    raise exception 'invalid concept' using errcode = '22023';
  end if;
end;
$$;

-- 2. Extend traps.bank_pool_flags and traps.bank_pool with is_noted / 'noted'.
--    Drop both first because bank_pool_flags gains a return column (is_noted boolean).
--    Keep both plain SQL, stable, without SECURITY DEFINER or SET clauses so Postgres inlines them.
drop function if exists traps.bank_pool(uuid, text[], text, text[], text);
drop function if exists traps.bank_pool_flags(uuid, text[], text, text);

create function traps.bank_pool_flags(
  p_student uuid,
  p_subjects text[],
  p_concept text,
  p_difficulty text
) returns table(
  item_id uuid, version_id uuid, concept_id text, held boolean,
  is_unseen boolean, is_wrong boolean, is_guessed_right boolean, is_confident_miss boolean,
  is_due_week boolean, is_saved boolean, is_noted boolean
)
language sql stable as $$
  with latest as (
    select distinct on (a.item_id) a.item_id, a.correct, a.confidence
    from traps.attempts a
    left join traps.concepts ac on ac.concept_id = a.concept_id
    left join traps.qbank_resets ar on ar.student_id = p_student and ar.subject = ''
    left join traps.qbank_resets sr on sr.student_id = p_student and sr.subject = ac.subject
    where a.student_id = p_student
      and (greatest(ar.reset_at, sr.reset_at) is null or a.created_at >= greatest(ar.reset_at, sr.reset_at))
    order by a.item_id, a.created_at desc, a.id desc
  ),
  blind as (
    select b.item_id from traps.blind_spot_items(p_student) b
  ),
  holds as (
    select distinct u.item_id
    from traps.diagnostics dg, unnest(dg.item_ids) u(item_id)
    where dg.student_id = p_student and dg.finished_at is null
  )
  select p.item_id, p.version_id, p.concept_id,
    h.item_id is not null,
    l.item_id is null,
    l.item_id is not null and not l.correct,
    l.item_id is not null and l.correct and l.confidence = 'guess',
    bl.item_id is not null,
    s.due_on is not null and s.due_on <= traps.today() + 7,
    sv.item_id is not null,
    qn.item_id is not null
  from traps.published p
  join traps.concepts c on c.concept_id = p.concept_id
  left join holds h on h.item_id = p.item_id
  left join latest l on l.item_id = p.item_id
  left join blind bl on bl.item_id = p.item_id
  left join traps.item_schedule s on s.student_id = p_student and s.item_id = p.item_id
  left join traps.saved_items sv on sv.student_id = p_student and sv.item_id = p.item_id
  left join traps.question_notes qn on qn.student_id = p_student and qn.item_id = p.item_id
  left join traps.option_share_totals d on d.version_id = p.version_id
  where p.kind = 'question'
    and (p_subjects is null or cardinality(p_subjects) = 0 or c.subject = any(p_subjects))
    and (p_concept is null or p.concept_id = p_concept)
    and (
      p_difficulty = 'any'
      or (coalesce(d.attempts, 0) >= 50 and (
        (p_difficulty = 'easy' and (d.correct_picks::numeric / d.attempts::numeric) > 0.70)
        or (p_difficulty = 'medium' and (d.correct_picks::numeric / d.attempts::numeric) between 0.50 and 0.70)
        or (p_difficulty = 'hard' and (d.correct_picks::numeric / d.attempts::numeric) < 0.50)
      ))
    )
$$;

create function traps.bank_pool(
  p_student uuid,
  p_subjects text[],
  p_concept text,
  p_sources text[],
  p_difficulty text
) returns table(item_id uuid, version_id uuid, concept_id text)
language sql stable as $$
  select f.item_id, f.version_id, f.concept_id
  from traps.bank_pool_flags(p_student, p_subjects, p_concept, p_difficulty) f
  where not f.held
    and (
      p_sources is null or cardinality(p_sources) = 0
      or 'all' = any(p_sources)
      or ('unseen' = any(p_sources) and f.is_unseen)
      or ('wrong' = any(p_sources) and f.is_wrong)
      or ('guessed_right' = any(p_sources) and f.is_guessed_right)
      or ('confident_miss' = any(p_sources) and f.is_confident_miss)
      or ('due_week' = any(p_sources) and f.is_due_week)
      or ('saved' = any(p_sources) and f.is_saved)
      or ('noted' = any(p_sources) and f.is_noted)
    )
$$;

revoke all on function
  traps.bank_pool_flags(uuid, text[], text, text),
  traps.bank_pool(uuid, text[], text, text[], text)
from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

-- 3. Extend traps.bank_pool_source_counts (preserving force_custom_plan).
create or replace function traps.bank_pool_source_counts(
  p_subjects text[] default null,
  p_concept text default null,
  p_difficulty text default 'any'
) returns jsonb
language plpgsql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  perform traps.bank_check_scope(p_concept, null, p_difficulty);
  v_student := gate.actor();
  return (
    select jsonb_build_object(
      'unseen', count(*) filter (where f.is_unseen)::int,
      'wrong', count(*) filter (where f.is_wrong)::int,
      'guessed_right', count(*) filter (where f.is_guessed_right)::int,
      'confident_miss', count(*) filter (where f.is_confident_miss)::int,
      'due_week', count(*) filter (where f.is_due_week)::int,
      'saved', count(*) filter (where f.is_saved)::int,
      'noted', count(*) filter (where f.is_noted)::int,
      'all', count(*)::int
    )
    from traps.bank_pool_flags(v_student, p_subjects, p_concept, p_difficulty) f
    where not f.held
  );
end;
$$;

-- 4. Keep legacy fallback traps.bank_source_counts aligned with 'noted'.
create or replace function traps.bank_source_counts(p_subjects text[] default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare v_student uuid; v_today date;
begin
  if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode = '42501'; end if;
  v_student := gate.actor();
  v_today := traps.today();
  return (
    with pool as (
      select p.item_id, p.version_id, c.subject
      from traps.published p
      join traps.concepts c on c.concept_id = p.concept_id
      where p.kind = 'question'
        and (p_subjects is null or cardinality(p_subjects) = 0 or c.subject = any(p_subjects))
        and not exists (
          select 1 from traps.diagnostics dg
          where dg.student_id = v_student and dg.finished_at is null and p.item_id = any(dg.item_ids)
        )
    ),
    all_reset as (
      select r.reset_at
      from traps.qbank_resets r
      where r.student_id = v_student and r.subject = ''
    ),
    latest as (
      select distinct on (a.item_id) a.item_id, a.correct, a.confidence, a.created_at
      from traps.attempts a
      where a.student_id = v_student
      order by a.item_id, a.created_at desc, a.id desc
    ),
    blind as (
      select item_id from traps.blind_spot_items(v_student)
    )
    select jsonb_build_object(
      'unseen', count(*) filter (where l.item_id is null or (greatest(ar.reset_at, sr.reset_at) is not null and l.created_at < greatest(ar.reset_at, sr.reset_at)))::int,
      'wrong', count(*) filter (where l.item_id is not null and (greatest(ar.reset_at, sr.reset_at) is null or l.created_at >= greatest(ar.reset_at, sr.reset_at)) and not l.correct)::int,
      'guessed_right', count(*) filter (where l.item_id is not null and (greatest(ar.reset_at, sr.reset_at) is null or l.created_at >= greatest(ar.reset_at, sr.reset_at)) and l.correct and l.confidence = 'guess')::int,
      'confident_miss', count(*) filter (where b.item_id is not null)::int,
      'due_week', count(*) filter (where s.due_on is not null and s.due_on <= v_today + 7)::int,
      'saved', count(*) filter (where sv.item_id is not null)::int,
      'noted', count(*) filter (where qn.item_id is not null)::int,
      'all', count(*)::int
    )
    from pool p
    left join all_reset ar on true
    left join traps.qbank_resets sr on sr.student_id = v_student and sr.subject = p.subject
    left join latest l on l.item_id = p.item_id
    left join blind b on b.item_id = p.item_id
    left join traps.item_schedule s on s.student_id = v_student and s.item_id = p.item_id
    left join traps.saved_items sv on sv.student_id = v_student and sv.item_id = p.item_id
    left join traps.question_notes qn on qn.student_id = v_student and qn.item_id = p.item_id
  );
end;
$$;

-- 5. Extend traps.create_custom_run to allow 'noted' in p_sources.
create or replace function traps.create_custom_run(
  p_subjects text[] default null,
  p_sources text[] default array['all'],
  p_difficulty text default 'any',
  p_checkpoint_size int default 20,
  p_seed text default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_seed text;
  v_subjects text[];
  v_sources text[];
  v_row traps.custom_runs;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();

  if p_seed is null then
    v_seed := md5(gen_random_uuid()::text || ':' || clock_timestamp()::text);
  elsif p_seed !~ '^[0-9a-f]{32}$' then
    raise exception 'invalid run seed' using errcode = '22023';
  else
    v_seed := p_seed;
  end if;

  if p_subjects is not null and cardinality(p_subjects) > 0 then
    if cardinality(p_subjects) > 50 or exists (
      select 1 from unnest(p_subjects) s where s is null or btrim(s) = '' or char_length(s) > 80
    ) then
      raise exception 'invalid subjects' using errcode = '22023';
    end if;
    select array_agg(distinct btrim(s) order by btrim(s)) into v_subjects from unnest(p_subjects) s;
  else
    v_subjects := null;
  end if;

  if p_sources is null or cardinality(p_sources) = 0 or exists (
    select 1 from unnest(p_sources) s
    where s is null or s not in ('unseen', 'wrong', 'guessed_right', 'confident_miss', 'due_week', 'saved', 'noted', 'all')
  ) then
    raise exception 'invalid sources' using errcode = '22023';
  end if;
  select array_agg(distinct s) into v_sources from unnest(p_sources) s;

  if p_difficulty is null or p_difficulty not in ('any', 'easy', 'medium', 'hard') then
    raise exception 'invalid difficulty' using errcode = '22023';
  end if;

  if p_checkpoint_size is null or p_checkpoint_size not in (10, 20, 50) then
    raise exception 'invalid checkpoint size' using errcode = '22023';
  end if;

  insert into traps.custom_runs (
    student_id, seed, subjects, sources, difficulty, checkpoint_size
  ) values (
    v_student, v_seed, v_subjects, v_sources, p_difficulty, p_checkpoint_size
  )
  returning * into v_row;

  return jsonb_build_object(
    'runId', v_row.id,
    'seed', v_row.seed,
    'subjects', to_jsonb(v_row.subjects),
    'sources', to_jsonb(v_row.sources),
    'difficulty', v_row.difficulty,
    'checkpointSize', v_row.checkpoint_size,
    'resumeHash', v_row.resume_hash,
    'resumeItemId', v_row.resume_item_id,
    'answeredCount', v_row.answered_count,
    'correctCount', v_row.correct_count,
    'status', v_row.status,
    'createdAt', v_row.created_at,
    'updatedAt', v_row.updated_at,
    'completedAt', v_row.completed_at
  );
end;
$$;

-- 6. Server-backed, cursor-paginated note listing and search over traps.question_notes.
create or replace function traps.search_question_notes(
  p_query text default null,
  p_subject text default null,
  p_after_updated_at timestamptz default null,
  p_after_item_id uuid default null,
  p_limit int default 10
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_query text;
  v_pattern text;
  v_subject text;
  v_items jsonb;
  v_total_matching int;
  v_total_notes int;
  v_has_more boolean;
  v_next_cursor jsonb;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if (p_after_updated_at is null) <> (p_after_item_id is null) then
    raise exception 'invalid cursor' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'invalid page size' using errcode = '22023';
  end if;

  v_query := nullif(btrim(coalesce(p_query, '')), '');
  if v_query is not null and char_length(v_query) > 200 then
    raise exception 'invalid query' using errcode = '22023';
  end if;
  if v_query is not null then
    v_pattern := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  v_subject := nullif(btrim(coalesce(p_subject, '')), '');
  v_student := gate.actor();

  with all_notes as (
    select
      qn.item_id,
      p.concept_id,
      coalesce(c.title, p.body->>'title', p.concept_id) as title,
      c.subject,
      coalesce(p.body->>'stem', '') as stem,
      qn.note,
      qn.created_at,
      qn.updated_at
    from traps.question_notes qn
    join traps.published p on p.item_id = qn.item_id and p.kind = 'question'
    left join traps.concepts c on c.concept_id = p.concept_id
    where qn.student_id = v_student
  ),
  matched as (
    select *
    from all_notes an
    where (v_subject is null or an.subject = v_subject)
      and (
        v_pattern is null
        or an.note ilike v_pattern escape '\'
        or an.title ilike v_pattern escape '\'
        or an.stem ilike v_pattern escape '\'
        or coalesce(an.subject, '') ilike v_pattern escape '\'
      )
  ),
  page_plus_one as (
    select *
    from matched m
    where p_after_updated_at is null
       or (m.updated_at, m.item_id) < (p_after_updated_at, p_after_item_id)
    order by m.updated_at desc, m.item_id desc
    limit p_limit + 1
  ),
  page_rows as (
    select *
    from page_plus_one
    order by updated_at desc, item_id desc
    limit p_limit
  )
  select
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'itemId', pr.item_id,
          'conceptId', pr.concept_id,
          'title', pr.title,
          'subject', pr.subject,
          'stem', pr.stem,
          'note', pr.note,
          'createdAt', pr.created_at,
          'updatedAt', pr.updated_at
        )
        order by pr.updated_at desc, pr.item_id desc
      )
      from page_rows pr
    ), '[]'::jsonb),
    (select count(*)::int from matched),
    (select count(*)::int from all_notes),
    ((select count(*) from page_plus_one) > p_limit),
    case
      when (select count(*) from page_plus_one) > p_limit then (
        select jsonb_build_object('updatedAt', pr.updated_at, 'itemId', pr.item_id)
        from page_rows pr
        order by pr.updated_at asc, pr.item_id asc
        limit 1
      )
      else null
    end
  into v_items, v_total_matching, v_total_notes, v_has_more, v_next_cursor;

  return jsonb_build_object(
    'items', v_items,
    'totalMatching', v_total_matching,
    'totalNotes', v_total_notes,
    'hasMore', v_has_more,
    'nextCursor', v_next_cursor
  );
end;
$$;

revoke all on function traps.search_question_notes(text, text, timestamptz, uuid, int)
  from public, authenticated, anon;
grant execute on function traps.search_question_notes(text, text, timestamptz, uuid, int)
  to recall_web;

commit;
