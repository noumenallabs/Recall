-- Multi-concept filtering for SetBuilder source counts, bookmark tag summaries,
-- untimed custom QBank runs, and custom timed exam blocks.
--
-- * Adds nullable concepts text[] to traps.custom_runs (existing rows keep null).
-- * Adds traps.bank_check_concepts(text[]) capping custom selections at 50 concepts.
-- * Extends traps.bank_pool_flags (preserving plain SQL, sort-free index-ordered
--   latest/attempt_max CTEs, holdout filtering, and pass-reset watermarks from 202612280101),
--   traps.bank_pool, traps.bank_page, traps.bank_pool_source_counts, traps.list_bookmark_tags,
--   traps.create_custom_run, traps.get_custom_run, traps.recent_custom_runs,
--   traps.update_custom_run, and traps.start_mock (preserving 202612280111 abandoned_at check).
-- * Drops replaced signatures before recreating so no stale overloads remain in traps.
begin;

-- 1. Persist optional multi-concept filter on custom runs.
alter table traps.custom_runs
  add column if not exists concepts text[];

-- 2. Validation helper for multi-concept filters (capped at 50 concepts).
create or replace function traps.bank_check_concepts(p_concepts text[]) returns void
language plpgsql immutable set search_path = pg_catalog, traps as $$
begin
  if p_concepts is null or cardinality(p_concepts) = 0 then
    return;
  end if;
  if cardinality(p_concepts) > 50 then
    raise exception 'invalid concepts' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(p_concepts) u(c)
    where u.c is null or btrim(u.c) = '' or char_length(btrim(u.c)) > 80
  ) then
    raise exception 'invalid concepts' using errcode = '22023';
  end if;
end;
$$;

revoke all on function traps.bank_check_concepts(text[])
  from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

-- 3. Extend traps.bank_pool_flags and traps.bank_pool with optional p_concepts text[].
--    Both stay plain LANGUAGE sql STABLE without SECURITY DEFINER or SET clauses so
--    PostgreSQL inlines them and eliminates unused joins.
drop function if exists traps.bank_pool(uuid, text[], text, text[], text, text[]);
drop function if exists traps.bank_pool_flags(uuid, text[], text, text);

create function traps.bank_pool_flags(
  p_student uuid,
  p_subjects text[],
  p_concept text,
  p_difficulty text,
  p_concepts text[] default null
) returns table(
  item_id uuid, version_id uuid, concept_id text, subject text, held boolean,
  is_unseen boolean, is_wrong boolean, is_guessed_right boolean, is_confident_miss boolean,
  is_due_week boolean, is_saved boolean, is_noted boolean
)
language sql stable as $$
  with latest as (
    select distinct on (a.item_id)
      a.item_id,
      a.created_at,
      a.correct,
      a.confidence
    from traps.attempts a
    where a.student_id = p_student
    order by a.item_id, a.created_at desc, a.id desc
  ),
  attempt_max as (
    select
      a.item_id,
      max(a.created_at) filter (where not a.correct and a.confidence = 'sure') as max_confident_miss_at,
      max(a.created_at) filter (where a.correct) as max_correct_at
    from traps.attempts a
    where a.student_id = p_student
    group by a.item_id
  ),
  holds as (
    select distinct u.item_id
    from traps.diagnostics dg, unnest(dg.item_ids) u(item_id)
    where dg.student_id = p_student and dg.finished_at is null
  )
  select p.item_id, p.version_id, p.concept_id, c.subject,
    h.item_id is not null,
    (l.item_id is null or (greatest(ar.reset_at, sr.reset_at) is not null and l.created_at < greatest(ar.reset_at, sr.reset_at))),
    (l.item_id is not null and (greatest(ar.reset_at, sr.reset_at) is null or l.created_at >= greatest(ar.reset_at, sr.reset_at)) and not l.correct),
    coalesce(l.item_id is not null and (greatest(ar.reset_at, sr.reset_at) is null or l.created_at >= greatest(ar.reset_at, sr.reset_at)) and l.correct and l.confidence = 'guess', false),
    coalesce(not l.correct and am.max_confident_miss_at > coalesce(am.max_correct_at, '-infinity'::timestamptz), false),
    s.due_on is not null and s.due_on <= traps.today() + 7,
    sv.item_id is not null,
    qn.item_id is not null
  from traps.published p
  join traps.concepts c on c.concept_id = p.concept_id
  left join traps.qbank_resets ar on ar.student_id = p_student and ar.subject = ''
  left join traps.qbank_resets sr on sr.student_id = p_student and sr.subject = c.subject
  left join holds h on h.item_id = p.item_id
  left join latest l on l.item_id = p.item_id
  left join attempt_max am on am.item_id = p.item_id
  left join traps.item_schedule s on s.student_id = p_student and s.item_id = p.item_id
  left join traps.saved_items sv on sv.student_id = p_student and sv.item_id = p.item_id
  left join traps.question_notes qn on qn.student_id = p_student and qn.item_id = p.item_id
  left join traps.option_share_totals d on d.version_id = p.version_id
  where p.kind = 'question'
    and (p_subjects is null or cardinality(p_subjects) = 0 or c.subject = any(p_subjects))
    and (p_concept is null or p.concept_id = p_concept)
    and (p_concepts is null or cardinality(p_concepts) = 0 or p.concept_id = any(p_concepts))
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
  p_difficulty text,
  p_saved_tags text[] default null,
  p_concepts text[] default null
) returns table(item_id uuid, version_id uuid, concept_id text, subject text)
language sql stable as $$
  select f.item_id, f.version_id, f.concept_id, f.subject
  from traps.bank_pool_flags(p_student, p_subjects, p_concept, p_difficulty, p_concepts) f
  where not f.held
    and (
      p_sources is null or cardinality(p_sources) = 0
      or 'all' = any(p_sources)
      or ('unseen' = any(p_sources) and f.is_unseen)
      or ('wrong' = any(p_sources) and f.is_wrong)
      or ('guessed_right' = any(p_sources) and f.is_guessed_right)
      or ('confident_miss' = any(p_sources) and f.is_confident_miss)
      or ('due_week' = any(p_sources) and f.is_due_week)
      or ('saved' = any(p_sources) and f.is_saved and (
        p_saved_tags is null or cardinality(p_saved_tags) = 0
        or ('untagged' = any(p_saved_tags) and not exists (
          select 1 from traps.saved_item_tags sit
          where sit.student_id = p_student and sit.item_id = f.item_id
        ))
        or exists (
          select 1 from traps.saved_item_tags sit
          where sit.student_id = p_student and sit.item_id = f.item_id
            and sit.tag_key = any(p_saved_tags)
        )
      ))
      or ('noted' = any(p_sources) and f.is_noted)
    )
$$;

revoke all on function
  traps.bank_pool_flags(uuid, text[], text, text, text[]),
  traps.bank_pool(uuid, text[], text, text[], text, text[], text[])
from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

-- 4. Extend traps.bank_page with optional p_concepts text[].
drop function if exists traps.bank_page(text[], text, text[], text, text, text, uuid, int, text[]);

create function traps.bank_page(
  p_subjects text[] default null,
  p_concept text default null,
  p_sources text[] default array['all'],
  p_difficulty text default 'any',
  p_seed text default null,
  p_after_hash text default null,
  p_after_id uuid default null,
  p_limit int default 10,
  p_saved_tags text[] default null,
  p_concepts text[] default null
) returns jsonb
language plpgsql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
  v_items jsonb;
  v_remaining int;
  v_next_cursor text;
  v_count int;
  v_held int := 0;
  v_s1 bigint;
  v_s2 bigint;
  v_a1 bigint;
  v_a2 bigint;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_seed is null or p_seed !~ '^[0-9a-f]{32}$' then
    raise exception 'invalid seed' using errcode = '22023';
  end if;
  if (p_after_hash is null) <> (p_after_id is null) then
    raise exception 'invalid position' using errcode = '22023';
  end if;
  if p_after_hash is not null and p_after_hash !~ '^[0-9a-f]{32}$' then
    raise exception 'invalid position' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 10 then
    raise exception 'invalid page size' using errcode = '22023';
  end if;
  perform traps.bank_check_scope(p_concept, p_sources, p_difficulty);
  perform traps.bank_check_saved_tags(p_saved_tags);
  perform traps.bank_check_concepts(p_concepts);

  v_student := gate.actor();

  v_s1 := hashtextextended(p_seed, 1);
  v_s2 := hashtextextended(p_seed, 2);
  if p_after_hash is not null then
    v_a1 := traps.bank_hex_key(substr(p_after_hash, 1, 16));
    v_a2 := traps.bank_hex_key(substr(p_after_hash, 17, 16));
  end if;

  with after_pos as (
    select k.item_id, k.k1, k.k2
    from (
      select bp.item_id,
        uuid_hash_extended(bp.item_id, v_s1) as k1,
        uuid_hash_extended(bp.item_id, v_s2) as k2
      from traps.bank_pool(v_student, p_subjects, p_concept, p_sources, p_difficulty, p_saved_tags, p_concepts) bp
    ) k
    where p_after_hash is null or (k.k1, k.k2, k.item_id) > (v_a1, v_a2, p_after_id)
  ),
  page_rows as materialized (
    select a.item_id, a.k1, a.k2,
      traps.bank_key_hex(a.k1) || traps.bank_key_hex(a.k2) as h
    from after_pos a
    order by a.k1, a.k2, a.item_id
    limit p_limit
  )
  select
    coalesce((
      select jsonb_agg(
        qv.view || jsonb_build_object('posHash', pr.h)
        order by pr.k1, pr.k2, pr.item_id
      )
      from page_rows pr
      join traps.question_views(array(select item_id from page_rows)) qv on qv.item_id = pr.item_id
    ), '[]'::jsonb),
    (select count(*)::int from after_pos),
    (select pr.h || '.' || pr.item_id::text from page_rows pr order by pr.k1 desc, pr.k2 desc, pr.item_id desc limit 1)
  into v_items, v_remaining, v_next_cursor;

  v_count := jsonb_array_length(v_items);

  if v_remaining = 0 then
    select count(*)::int into v_held
    from traps.bank_pool_flags(v_student, p_subjects, p_concept, p_difficulty, p_concepts) f
    where f.held;
  end if;

  return jsonb_build_object(
    'seed', p_seed,
    'items', v_items,
    'remainingFromPosition', v_remaining,
    'nextCursor', v_next_cursor,
    'hasMore', v_remaining > v_count,
    'heldInScope', v_held
  );
end;
$$;

-- 5. Extend traps.bank_pool_source_counts with optional p_concepts text[].
drop function if exists traps.bank_pool_source_counts(text[], text, text, text[]);

create function traps.bank_pool_source_counts(
  p_subjects text[] default null,
  p_concept text default null,
  p_difficulty text default 'any',
  p_saved_tags text[] default null,
  p_concepts text[] default null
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
  perform traps.bank_check_saved_tags(p_saved_tags);
  perform traps.bank_check_concepts(p_concepts);
  v_student := gate.actor();
  return (
    select jsonb_build_object(
      'unseen', count(*) filter (where f.is_unseen)::int,
      'wrong', count(*) filter (where f.is_wrong)::int,
      'guessed_right', count(*) filter (where f.is_guessed_right)::int,
      'confident_miss', count(*) filter (where f.is_confident_miss)::int,
      'due_week', count(*) filter (where f.is_due_week)::int,
      'saved', count(*) filter (where f.is_saved and (
        p_saved_tags is null or cardinality(p_saved_tags) = 0
        or ('untagged' = any(p_saved_tags) and not exists (
          select 1 from traps.saved_item_tags sit
          where sit.student_id = v_student and sit.item_id = f.item_id
        ))
        or exists (
          select 1 from traps.saved_item_tags sit
          where sit.student_id = v_student and sit.item_id = f.item_id
            and sit.tag_key = any(p_saved_tags)
        )
      ))::int,
      'noted', count(*) filter (where f.is_noted)::int,
      'all', count(*)::int
    )
    from traps.bank_pool_flags(v_student, p_subjects, p_concept, p_difficulty, p_concepts) f
    where not f.held
  );
end;
$$;

-- 6. Extend traps.list_bookmark_tags with optional p_concepts text[].
drop function if exists traps.list_bookmark_tags(text[], text);

create function traps.list_bookmark_tags(
  p_subjects text[] default null,
  p_difficulty text default 'any',
  p_concepts text[] default null
) returns jsonb
language plpgsql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
  v_tags jsonb;
  v_total_saved int := 0;
  v_untagged int := 0;
  v_custom_count int := 0;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  perform traps.bank_check_scope(null, null, coalesce(p_difficulty, 'any'));
  perform traps.bank_check_concepts(p_concepts);
  v_student := gate.actor();

  select count(*)::int into v_custom_count
  from traps.bookmark_tags bt
  where bt.student_id = v_student;

  with holds as (
    select distinct u.item_id
    from traps.diagnostics dg, unnest(dg.item_ids) u(item_id)
    where dg.student_id = v_student and dg.finished_at is null
  ),
  scoped_saved as materialized (
    select s.item_id
    from traps.saved_items s
    join traps.published p on p.item_id = s.item_id and p.kind = 'question'
    join traps.concepts c on c.concept_id = p.concept_id
    left join holds h on h.item_id = s.item_id
    left join traps.option_share_totals d on d.version_id = p.version_id
    where s.student_id = v_student
      and h.item_id is null
      and (p_subjects is null or cardinality(p_subjects) = 0 or c.subject = any(p_subjects))
      and (p_concepts is null or cardinality(p_concepts) = 0 or p.concept_id = any(p_concepts))
      and (
        coalesce(p_difficulty, 'any') = 'any'
        or (coalesce(d.attempts, 0) >= 50 and (
          (p_difficulty = 'easy' and (d.correct_picks::numeric / d.attempts::numeric) > 0.70)
          or (p_difficulty = 'medium' and (d.correct_picks::numeric / d.attempts::numeric) between 0.50 and 0.70)
          or (p_difficulty = 'hard' and (d.correct_picks::numeric / d.attempts::numeric) < 0.50)
        ))
      )
  ),
  tag_counts as (
    select sit.tag_key, count(*)::int as cnt
    from traps.saved_item_tags sit
    join scoped_saved ss on ss.item_id = sit.item_id
    where sit.student_id = v_student
    group by sit.tag_key
  ),
  presets(ord, tag_key, label) as (
    values
      (1, 'preset:high_yield', 'High-yield'),
      (2, 'preset:revisit_before_exam', 'Revisit before exam'),
      (3, 'preset:confusing', 'Confusing'),
      (4, 'preset:image_or_table', 'Image or table')
  ),
  all_tags as (
    select
      0 as grp,
      pr.ord as ord,
      null::timestamptz as created_at,
      pr.tag_key as key,
      pr.label as label,
      true as is_preset,
      coalesce(tc.cnt, 0) as count
    from presets pr
    left join tag_counts tc on tc.tag_key = pr.tag_key
    union all
    select
      1 as grp,
      0 as ord,
      bt.created_at,
      bt.id::text as key,
      bt.label,
      false as is_preset,
      coalesce(tc.cnt, 0) as count
    from traps.bookmark_tags bt
    left join tag_counts tc on tc.tag_key = bt.id::text
    where bt.student_id = v_student
  )
  select
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'key', t.key,
          'label', t.label,
          'isPreset', t.is_preset,
          'count', t.count
        )
        order by t.grp asc, t.ord asc, t.created_at asc, t.label asc
      )
      from all_tags t
    ), '[]'::jsonb),
    (select count(*)::int from scoped_saved),
    (
      select count(*)::int
      from scoped_saved ss
      where not exists (
        select 1 from traps.saved_item_tags sit
        where sit.student_id = v_student and sit.item_id = ss.item_id
      )
    )
  into v_tags, v_total_saved, v_untagged;

  return jsonb_build_object(
    'tags', v_tags,
    'totalSaved', v_total_saved,
    'untaggedCount', v_untagged,
    'customCount', v_custom_count,
    'maxCustomTags', 20
  );
end;
$$;

-- 7. Extend custom runs RPCs to persist and return concepts + conceptTitles.
drop function if exists traps.create_custom_run(text[], text[], text, int, text, text[]);

create function traps.create_custom_run(
  p_subjects text[] default null,
  p_sources text[] default array['all'],
  p_difficulty text default 'any',
  p_checkpoint_size int default 20,
  p_seed text default null,
  p_saved_tags text[] default null,
  p_concepts text[] default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_seed text;
  v_subjects text[];
  v_sources text[];
  v_saved_tags text[];
  v_concepts text[];
  v_concept_titles text[];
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

  if p_saved_tags is not null and cardinality(p_saved_tags) > 0 then
    perform traps.bank_check_saved_tags(p_saved_tags);
    select array_agg(distinct k order by k) into v_saved_tags from unnest(p_saved_tags) k;
  else
    v_saved_tags := null;
  end if;

  if p_concepts is not null and cardinality(p_concepts) > 0 then
    perform traps.bank_check_concepts(p_concepts);
    select array_agg(distinct btrim(c) order by btrim(c)) into v_concepts from unnest(p_concepts) c;
  else
    v_concepts := null;
  end if;

  insert into traps.custom_runs (
    student_id, seed, subjects, concepts, sources, difficulty, checkpoint_size, saved_tags
  ) values (
    v_student, v_seed, v_subjects, v_concepts, v_sources, p_difficulty, p_checkpoint_size, v_saved_tags
  )
  returning * into v_row;

  if v_row.concepts is not null and cardinality(v_row.concepts) > 0 then
    select array_agg(c.title order by u.ord)
    into v_concept_titles
    from unnest(v_row.concepts) with ordinality as u(concept_id, ord)
    join traps.concepts c on c.concept_id = u.concept_id;
  end if;

  return jsonb_build_object(
    'runId', v_row.id,
    'seed', v_row.seed,
    'subjects', to_jsonb(v_row.subjects),
    'concepts', to_jsonb(v_row.concepts),
    'conceptTitles', to_jsonb(v_concept_titles),
    'sources', to_jsonb(v_row.sources),
    'savedTags', to_jsonb(v_row.saved_tags),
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

create or replace function traps.get_custom_run(p_run_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_row traps.custom_runs;
  v_concept_titles text[];
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_run_id is null then
    raise exception 'invalid run id' using errcode = '22023';
  end if;
  v_student := gate.actor();

  select * into v_row
  from traps.custom_runs
  where id = p_run_id
    and student_id = v_student
    and dismissed_at is null;

  if v_row.id is null then
    return null;
  end if;

  if v_row.concepts is not null and cardinality(v_row.concepts) > 0 then
    select array_agg(c.title order by u.ord)
    into v_concept_titles
    from unnest(v_row.concepts) with ordinality as u(concept_id, ord)
    join traps.concepts c on c.concept_id = u.concept_id;
  end if;

  return jsonb_build_object(
    'runId', v_row.id,
    'seed', v_row.seed,
    'subjects', to_jsonb(v_row.subjects),
    'concepts', to_jsonb(v_row.concepts),
    'conceptTitles', to_jsonb(v_concept_titles),
    'sources', to_jsonb(v_row.sources),
    'savedTags', to_jsonb(v_row.saved_tags),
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

create or replace function traps.recent_custom_runs(p_limit int default 5) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_limit int;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  v_limit := least(greatest(coalesce(p_limit, 5), 1), 20);

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'runId', r.id,
        'seed', r.seed,
        'subjects', to_jsonb(r.subjects),
        'concepts', to_jsonb(r.concepts),
        'conceptTitles', to_jsonb(r.concept_titles),
        'sources', to_jsonb(r.sources),
        'savedTags', to_jsonb(r.saved_tags),
        'difficulty', r.difficulty,
        'checkpointSize', r.checkpoint_size,
        'resumeHash', r.resume_hash,
        'resumeItemId', r.resume_item_id,
        'answeredCount', r.answered_count,
        'correctCount', r.correct_count,
        'status', r.status,
        'createdAt', r.created_at,
        'updatedAt', r.updated_at,
        'completedAt', r.completed_at
      )
      order by r.updated_at desc, r.id desc
    )
    from (
      select
        cr.*,
        case
          when cr.concepts is not null and cardinality(cr.concepts) > 0 then (
            select array_agg(c.title order by u.ord)
            from unnest(cr.concepts) with ordinality as u(concept_id, ord)
            join traps.concepts c on c.concept_id = u.concept_id
          )
          else null
        end as concept_titles
      from traps.custom_runs cr
      where cr.student_id = v_student
        and cr.dismissed_at is null
      order by cr.updated_at desc, cr.id desc
      limit v_limit
    ) r
  ), '[]'::jsonb);
end;
$$;

create or replace function traps.update_custom_run(
  p_run_id uuid,
  p_resume_hash text default null,
  p_resume_item_id uuid default null,
  p_answered_count int default 0,
  p_correct_count int default 0,
  p_status text default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_row traps.custom_runs;
  v_concept_titles text[];
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_run_id is null then
    raise exception 'invalid run id' using errcode = '22023';
  end if;
  if (p_resume_hash is null) <> (p_resume_item_id is null) then
    raise exception 'invalid resume cursor' using errcode = '22023';
  end if;
  if p_resume_hash is not null and p_resume_hash !~ '^[0-9a-f]{32}$' then
    raise exception 'invalid resume cursor' using errcode = '22023';
  end if;
  if p_answered_count is null or p_correct_count is null
     or p_answered_count < 0 or p_correct_count < 0 or p_correct_count > p_answered_count then
    raise exception 'invalid run counters' using errcode = '22023';
  end if;
  if p_status is not null and p_status not in ('active', 'completed') then
    raise exception 'invalid run status' using errcode = '22023';
  end if;

  v_student := gate.actor();

  update traps.custom_runs
  set resume_hash = p_resume_hash,
      resume_item_id = p_resume_item_id,
      answered_count = p_answered_count,
      correct_count = p_correct_count,
      status = case when status = 'completed' or p_status = 'completed' then 'completed' else 'active' end,
      completed_at = case
        when completed_at is not null then completed_at
        when p_status = 'completed' then clock_timestamp()
        else null
      end,
      updated_at = clock_timestamp()
  where id = p_run_id
    and student_id = v_student
    and dismissed_at is null
  returning * into v_row;

  if v_row.id is null then
    raise exception 'custom run not found' using errcode = '55000';
  end if;

  if v_row.concepts is not null and cardinality(v_row.concepts) > 0 then
    select array_agg(c.title order by u.ord)
    into v_concept_titles
    from unnest(v_row.concepts) with ordinality as u(concept_id, ord)
    join traps.concepts c on c.concept_id = u.concept_id;
  end if;

  return jsonb_build_object(
    'runId', v_row.id,
    'seed', v_row.seed,
    'subjects', to_jsonb(v_row.subjects),
    'concepts', to_jsonb(v_row.concepts),
    'conceptTitles', to_jsonb(v_concept_titles),
    'sources', to_jsonb(v_row.sources),
    'savedTags', to_jsonb(v_row.saved_tags),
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

-- 8. Extend traps.start_mock (preserving 202612280111 abandoned_at + bounded lateral + savedTags)
--    to support optional concepts array inside p_custom.
create or replace function traps.start_mock(
 p_profile text default 'neet-pg',
 p_custom jsonb default null
) returns jsonb
language plpgsql security definer
 set search_path=pg_catalog,gate,traps
 set plan_cache_mode=force_custom_plan as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_target_total int;
 v_section_count int;
 v_sec_duration_min int;
 v_ids uuid[];
 v_versions uuid[];
 v_total int;
 v_sections jsonb := '[]'::jsonb;
 v_s int;
 v_base int;
 v_rem int;
 v_cursor int := 0;
 v_cnt int;
 v_sec_dur_min int;
 v_sec_dur_sec int;
 v_total_duration_sec int := 0;
 v_now timestamptz;
 v_reserved uuid[];
 v_seed text;
 v_s1 bigint;
 v_s2 bigint;
 v_scope_subjects text[];
 v_subject_count int;
 v_per_subject int;
 v_subjects text[];
 v_concepts text[];
 v_sources text[];
 v_saved_tags text[];
 v_difficulty text;
 v_requested_count int;
 v_duration_min int;
 v_subject_summary text;
 v_custom_config jsonb;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_profile is null or p_profile not in ('neet-pg','ini-cet') then
  raise exception 'invalid mock profile' using errcode='22023';
 end if;
 if p_custom is not null and jsonb_typeof(p_custom) <> 'object' then
  raise exception 'invalid custom block config' using errcode='22023';
 end if;

 v_student := gate.actor();
 perform traps.lock_student(v_student);

 select * into v_session
 from traps.mock_sessions ms
 where ms.student_id = v_student
   and ms.submitted_at is null
   and ms.abandoned_at is null
 order by ms.started_at desc
 limit 1;

 if v_session.id is not null then
  v_session := traps.sync_mock_session(v_session.id);
  if v_session.submitted_at is not null or v_session.abandoned_at is not null then
   v_session := null;
  end if;
 end if;

 if v_session.id is not null then
  if p_custom is not null then
   raise exception 'active mock in progress' using errcode='55000';
  end if;
  if v_session.custom_config is null and v_session.profile_id = p_profile then
   set local plan_cache_mode = auto;
   return traps.mock_session_payload(v_session);
  end if;
  raise exception 'active mock in progress' using errcode='55000';
 end if;

 -- Custom timed block path
 if p_custom is not null then
  if p_custom->'subjects' is not null and jsonb_typeof(p_custom->'subjects') <> 'null' then
   if jsonb_typeof(p_custom->'subjects') <> 'array' then
    raise exception 'invalid subjects' using errcode='22023';
   end if;
   select array_agg(distinct s) into v_subjects
   from jsonb_array_elements_text(p_custom->'subjects') as s
   where length(trim(s)) > 0;
   if v_subjects is not null and cardinality(v_subjects) = 0 then
    v_subjects := null;
   end if;
  else
   v_subjects := null;
  end if;

  if p_custom->'concepts' is not null and jsonb_typeof(p_custom->'concepts') <> 'null' then
   if jsonb_typeof(p_custom->'concepts') <> 'array' then
    raise exception 'invalid concepts' using errcode='22023';
   end if;
   select array_agg(distinct btrim(c) order by btrim(c)) into v_concepts
   from jsonb_array_elements_text(p_custom->'concepts') as c
   where length(btrim(c)) > 0;
   if v_concepts is not null and cardinality(v_concepts) = 0 then
    v_concepts := null;
   end if;
  else
   v_concepts := null;
  end if;

  if p_custom->'sources' is not null and jsonb_typeof(p_custom->'sources') <> 'null' then
   if jsonb_typeof(p_custom->'sources') <> 'array' then
    raise exception 'invalid sources' using errcode='22023';
   end if;
   select array_agg(distinct s) into v_sources
   from jsonb_array_elements_text(p_custom->'sources') as s;
  end if;
  if v_sources is null or cardinality(v_sources) = 0 then
   v_sources := array['all'];
  end if;

  if p_custom->'savedTags' is not null and jsonb_typeof(p_custom->'savedTags') <> 'null' then
   if jsonb_typeof(p_custom->'savedTags') <> 'array' then
    raise exception 'invalid saved tags' using errcode='22023';
   end if;
   select array_agg(distinct k order by k) into v_saved_tags
   from jsonb_array_elements_text(p_custom->'savedTags') as k
   where length(trim(k)) > 0;
   if v_saved_tags is not null and cardinality(v_saved_tags) = 0 then
    v_saved_tags := null;
   end if;
  else
   v_saved_tags := null;
  end if;

  v_difficulty := coalesce(nullif(p_custom->>'difficulty', ''), 'any');

  if p_custom->'count' is null
     or jsonb_typeof(p_custom->'count') <> 'number'
     or (p_custom->>'count') !~ '^\d{1,3}$' then
   raise exception 'invalid block size' using errcode='22023';
  end if;
  v_requested_count := (p_custom->>'count')::int;
  if v_requested_count < 1 or v_requested_count > 100 then
   raise exception 'invalid block size' using errcode='22023';
  end if;

  if p_custom->'durationMinutes' is null
     or jsonb_typeof(p_custom->'durationMinutes') <> 'number'
     or (p_custom->>'durationMinutes') !~ '^\d{1,3}$' then
   raise exception 'invalid duration' using errcode='22023';
  end if;
  v_duration_min := (p_custom->>'durationMinutes')::int;
  if v_duration_min < 1 or v_duration_min > 240 then
   raise exception 'invalid duration' using errcode='22023';
  end if;

  perform traps.bank_check_scope(null, v_sources, v_difficulty);
  perform traps.bank_check_saved_tags(v_saved_tags);
  perform traps.bank_check_concepts(v_concepts);

  select coalesce(array_agg(distinct u.item_id), '{}'::uuid[])
  into v_reserved
  from traps.diagnostics d
  cross join lateral unnest(d.item_ids) as u(item_id)
  where d.student_id = v_student and d.finished_at is null;

  select array_agg(distinct c.subject order by c.subject)
  into v_scope_subjects
  from traps.concepts c
  where (v_subjects is null or c.subject = any(v_subjects))
    and (v_concepts is null or c.concept_id = any(v_concepts));

  v_subject_count := coalesce(cardinality(v_scope_subjects), 0);
  if v_subject_count = 0 then
   raise exception 'no matching questions' using errcode='55000';
  end if;

  v_seed := v_student::text || ':' || clock_timestamp()::text;
  v_s1 := hashtextextended(v_seed, 1);
  v_s2 := hashtextextended(v_seed, 2);
  v_per_subject := ceil(v_requested_count::numeric / v_subject_count)::int;

  if 'all' = any(v_sources) and v_difficulty = 'any' then
   loop
    with subjects as (
     select unnest(v_scope_subjects) as subject
    ),
    bounded as (
     select t.item_id, s.subject, t.h1, t.h2
     from subjects s
     cross join lateral (
      select p.item_id,
        uuid_hash_extended(p.item_id, v_s1) as h1,
        uuid_hash_extended(p.item_id, v_s2) as h2
      from traps.concepts c
      join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
      where c.subject = s.subject
        and (v_concepts is null or c.concept_id = any(v_concepts))
        and not (p.item_id = any(v_reserved))
      order by h1, h2, p.item_id
      limit v_per_subject
     ) t
    ),
    ranked as (
     select b.item_id, b.h1, b.h2,
       row_number() over (partition by b.subject order by b.h1, b.h2, b.item_id) as round
     from bounded b
    ),
    pick as (
     select r.item_id, r.round, r.h1, r.h2
     from ranked r
     order by r.round, r.h1, r.h2, r.item_id
     limit v_requested_count
    )
    select array_agg(k.item_id order by k.round, k.h1, k.h2, k.item_id),
           array_agg(p.version_id order by k.round, k.h1, k.h2, k.item_id)
    into v_ids, v_versions
    from pick k
    join traps.published p on p.item_id = k.item_id and p.kind = 'question';

    exit when coalesce(cardinality(v_ids), 0) = 0
      or cardinality(v_ids) >= v_requested_count
      or v_per_subject >= v_requested_count;
    v_per_subject := v_requested_count;
   end loop;
  else
   loop
    with pool as materialized (
     select bp.item_id, bp.version_id, bp.subject
     from traps.bank_pool(v_student, v_subjects, null, v_sources, v_difficulty, v_saved_tags, v_concepts) bp
    ),
    subjects as (
     select distinct bp.subject
     from pool bp
    ),
    bounded as (
     select t.item_id, t.version_id, s.subject, t.h1, t.h2
     from subjects s
     cross join lateral (
      select bp.item_id, bp.version_id,
        uuid_hash_extended(bp.item_id, v_s1) as h1,
        uuid_hash_extended(bp.item_id, v_s2) as h2
      from pool bp
      where bp.subject = s.subject
      order by h1, h2, bp.item_id
      limit v_per_subject
     ) t
    ),
    ranked as (
     select b.item_id, b.version_id, b.h1, b.h2,
       row_number() over (partition by b.subject order by b.h1, b.h2, b.item_id) as round
     from bounded b
    ),
    pick as (
     select r.item_id, r.version_id, r.round, r.h1, r.h2
     from ranked r
     order by r.round, r.h1, r.h2, r.item_id
     limit v_requested_count
    )
    select array_agg(k.item_id order by k.round, k.h1, k.h2, k.item_id),
           array_agg(k.version_id order by k.round, k.h1, k.h2, k.item_id)
    into v_ids, v_versions
    from pick k;

    exit when coalesce(cardinality(v_ids), 0) = 0
      or cardinality(v_ids) >= v_requested_count
      or v_per_subject >= v_requested_count;
    v_per_subject := v_requested_count;
   end loop;
  end if;

  if v_ids is null or cardinality(v_ids) = 0 then
   raise exception 'no matching questions' using errcode='55000';
  end if;

  v_now := clock_timestamp();
  v_total := cardinality(v_ids);
  v_sec_dur_sec := v_duration_min * 60;

  if v_subjects is null then
   v_subject_summary := 'All subjects';
  elsif cardinality(v_subjects) <= 2 then
   select string_agg(s, ', ' order by s) into v_subject_summary from unnest(v_subjects) as s;
  else
   select string_agg(s, ', ' order by s) || ' +' || (cardinality(v_subjects) - 2)::text || ' more'
   into v_subject_summary
   from (select s from unnest(v_subjects) as s order by s limit 2) top2;
  end if;

  v_sections := jsonb_build_array(jsonb_build_object(
   'index', 0,
   'label', 'Custom block',
   'startIndex', 0,
   'endIndex', v_total,
   'durationSeconds', v_sec_dur_sec,
   'startedAt', v_now,
   'deadlineAt', v_now + make_interval(secs => v_sec_dur_sec),
   'locked', false,
   'lockedAt', null
  ));

  v_custom_config := jsonb_build_object(
   'subjects', case when v_subjects is null then null else to_jsonb(v_subjects) end,
   'concepts', case when v_concepts is null then null else to_jsonb(v_concepts) end,
   'subjectSummary', v_subject_summary,
   'sources', to_jsonb(v_sources),
   'savedTags', case when v_saved_tags is null then null else to_jsonb(v_saved_tags) end,
   'difficulty', v_difficulty,
   'requestedCount', v_requested_count,
   'durationMinutes', v_duration_min
  );

  insert into traps.mock_sessions(
   student_id, profile_id, started_at, deadline_at,
   item_ids, version_ids, sections, active_section_index, custom_config
  )
  values (
   v_student, p_profile, v_now, v_now + make_interval(secs => v_sec_dur_sec),
   v_ids, v_versions, v_sections, 0, v_custom_config
  )
  returning * into v_session;

  set local plan_cache_mode = auto;
  return traps.mock_session_payload(v_session);
 end if;

 -- Standard full-length mock path (NEET-PG / INI-CET)
 if p_profile = 'neet-pg' then
  v_target_total := 180; v_section_count := 5; v_sec_duration_min := 42;
 else
  v_target_total := 200; v_section_count := 4; v_sec_duration_min := 45;
 end if;

 select coalesce(array_agg(distinct u.item_id), '{}'::uuid[])
 into v_reserved
 from traps.diagnostics d
 cross join lateral unnest(d.item_ids) as u(item_id)
 where d.student_id = v_student and d.finished_at is null;

 select count(distinct c.subject)::int into v_subject_count from traps.concepts c;
 if v_subject_count = 0 then
  raise exception 'no reviewed questions yet' using errcode='55000';
 end if;

 v_seed := v_student::text || ':' || clock_timestamp()::text;
 v_s1 := hashtextextended(v_seed, 1);
 v_s2 := hashtextextended(v_seed, 2);
 v_per_subject := ceil(v_target_total::numeric / v_subject_count)::int;

 loop
  with subjects as (
   select distinct c.subject
   from traps.concepts c
  ),
  bounded as (
   select t.item_id, s.subject, t.h1, t.h2
   from subjects s
   cross join lateral (
    select p.item_id,
      uuid_hash_extended(p.item_id, v_s1) as h1,
      uuid_hash_extended(p.item_id, v_s2) as h2
    from traps.concepts c
    join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
    where c.subject = s.subject
      and not (p.item_id = any(v_reserved))
    order by h1, h2, p.item_id
    limit v_per_subject
   ) t
  ),
  ranked as (
   select b.item_id, b.h1, b.h2,
     row_number() over (partition by b.subject order by b.h1, b.h2, b.item_id) as round
   from bounded b
  ),
  pick as (
   select r.item_id, r.round, r.h1, r.h2
   from ranked r
   order by r.round, r.h1, r.h2, r.item_id
   limit v_target_total
  )
  select array_agg(k.item_id order by k.round, k.h1, k.h2, k.item_id),
         array_agg(p.version_id order by k.round, k.h1, k.h2, k.item_id)
  into v_ids, v_versions
  from pick k
  join traps.published p on p.item_id = k.item_id and p.kind = 'question';

  exit when coalesce(cardinality(v_ids), 0) = 0
    or cardinality(v_ids) >= v_target_total
    or v_per_subject >= v_target_total;
  v_per_subject := v_target_total;
 end loop;

 if v_ids is null or cardinality(v_ids) = 0 then
  raise exception 'no reviewed questions yet' using errcode='55000';
 end if;

 v_total := cardinality(v_ids);
 v_base := v_total / v_section_count;
 v_rem := v_total % v_section_count;
 v_now := clock_timestamp();

 for v_s in 0..(v_section_count - 1) loop
  v_cnt := v_base + case when v_s < v_rem then 1 else 0 end;
  if v_cnt > 0 then
   v_sec_dur_min := greatest(1, round((v_sec_duration_min::numeric * v_cnt) / greatest(1, ceil(v_target_total::numeric / v_section_count)))::int);
   v_sec_dur_sec := v_sec_dur_min * 60;
   v_total_duration_sec := v_total_duration_sec + v_sec_dur_sec;
   v_sections := v_sections || jsonb_build_array(jsonb_build_object(
    'index', jsonb_array_length(v_sections),
    'label', 'Section ' || (jsonb_array_length(v_sections) + 1)::text,
    'startIndex', v_cursor,
    'endIndex', v_cursor + v_cnt,
    'durationSeconds', v_sec_dur_sec,
    'startedAt', case when jsonb_array_length(v_sections) = 0 then v_now else null end,
    'deadlineAt', case when jsonb_array_length(v_sections) = 0 then v_now + make_interval(secs => v_sec_dur_sec) else null end,
    'locked', false,
    'lockedAt', null
   ));
   v_cursor := v_cursor + v_cnt;
  end if;
 end loop;

 insert into traps.mock_sessions(
  student_id, profile_id, started_at, deadline_at,
  item_ids, version_ids, sections, active_section_index, custom_config
 )
 values (
  v_student, p_profile, v_now, v_now + make_interval(secs => v_total_duration_sec),
  v_ids, v_versions, v_sections, 0, null
 )
 returning * into v_session;

 set local plan_cache_mode = auto;
 return traps.mock_session_payload(v_session);
end;
$$;

revoke all on function
  traps.bank_page(text[], text, text[], text, text, text, uuid, int, text[], text[]),
  traps.bank_pool_source_counts(text[], text, text, text[], text[]),
  traps.list_bookmark_tags(text[], text, text[]),
  traps.create_custom_run(text[], text[], text, int, text, text[], text[]),
  traps.get_custom_run(uuid),
  traps.recent_custom_runs(int),
  traps.update_custom_run(uuid, text, uuid, int, int, text),
  traps.start_mock(text, jsonb)
from public, authenticated, anon;

grant execute on function
  traps.bank_page(text[], text, text[], text, text, text, uuid, int, text[], text[]),
  traps.bank_pool_source_counts(text[], text, text, text[], text[]),
  traps.list_bookmark_tags(text[], text, text[]),
  traps.create_custom_run(text[], text[], text, int, text, text[], text[]),
  traps.get_custom_run(uuid),
  traps.recent_custom_runs(int),
  traps.update_custom_run(uuid, text, uuid, int, int, text),
  traps.start_mock(text, jsonb)
to recall_web, recall_student;

commit;
