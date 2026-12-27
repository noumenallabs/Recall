-- Several migrations in this release replace the same function, so whichever ran last would drop
-- the others' changes. This one runs after all of them and defines each shared function once,
-- with every change in it. New work that touches one of these functions starts from here.
begin;

-- Both gain or lose returned columns between migrations, so they are dropped and made again.
drop function if exists traps.bank_pool(uuid, text[], text, text[], text, text[]);
drop function if exists traps.bank_pool_flags(uuid, text[], text, text);

create function traps.bank_pool_flags(
  p_student uuid,
  p_subjects text[],
  p_concept text,
  p_difficulty text
) returns table(
  item_id uuid, version_id uuid, concept_id text, subject text, held boolean,
  is_unseen boolean, is_wrong boolean, is_guessed_right boolean, is_confident_miss boolean,
  is_due_week boolean, is_saved boolean, is_noted boolean
)
language sql stable as $$
  with attempt_flags as (
    select
      a.item_id,
      (array_agg(a.correct order by a.created_at desc, a.id desc)
        filter (where greatest(ar.reset_at, sr.reset_at) is null or a.created_at >= greatest(ar.reset_at, sr.reset_at))
      )[1] as pass_latest_correct,
      (array_agg(a.confidence order by a.created_at desc, a.id desc)
        filter (where greatest(ar.reset_at, sr.reset_at) is null or a.created_at >= greatest(ar.reset_at, sr.reset_at))
      )[1] as pass_latest_confidence,
      (
        not (array_agg(a.correct order by a.created_at desc, a.id desc))[1]
        and max(a.created_at) filter (where not a.correct and a.confidence = 'sure')
            > coalesce(max(a.created_at) filter (where a.correct), '-infinity'::timestamptz)
      ) as is_confident_miss
    from traps.attempts a
    left join traps.concepts ac on ac.concept_id = a.concept_id
    left join traps.qbank_resets ar on ar.student_id = p_student and ar.subject = ''
    left join traps.qbank_resets sr on sr.student_id = p_student and sr.subject = ac.subject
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
    af.pass_latest_correct is null,
    af.pass_latest_correct is false,
    coalesce(af.pass_latest_correct and af.pass_latest_confidence = 'guess', false),
    coalesce(af.is_confident_miss, false),
    s.due_on is not null and s.due_on <= traps.today() + 7,
    sv.item_id is not null,
    qn.item_id is not null
  from traps.published p
  join traps.concepts c on c.concept_id = p.concept_id
  left join holds h on h.item_id = p.item_id
  left join attempt_flags af on af.item_id = p.item_id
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
  p_difficulty text,
  p_saved_tags text[] default null
) returns table(item_id uuid, version_id uuid, concept_id text, subject text)
language sql stable as $$
  select f.item_id, f.version_id, f.concept_id, f.subject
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

create or replace function traps.bank_page(
  p_subjects text[] default null,
  p_concept text default null,
  p_sources text[] default array['all'],
  p_difficulty text default 'any',
  p_seed text default null,
  p_after_hash text default null,
  p_after_id uuid default null,
  p_limit int default 10,
  p_saved_tags text[] default null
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

  v_student := gate.actor();

  v_s1 := hashtextextended(p_seed, 1);
  v_s2 := hashtextextended(p_seed, 2);
  if p_after_hash is not null then
    v_a1 := traps.bank_hex_key(substr(p_after_hash, 1, 16));
    v_a2 := traps.bank_hex_key(substr(p_after_hash, 17, 16));
  end if;

  -- after_pos holds every remaining question of the run, so it carries only the id and the two
  -- keys (kept small enough to stay in memory); the page's rows are rendered in one batch.
  with after_pos as (
    select k.item_id, k.k1, k.k2
    from (
      select bp.item_id,
        uuid_hash_extended(bp.item_id, v_s1) as k1,
        uuid_hash_extended(bp.item_id, v_s2) as k2
      from traps.bank_pool(v_student, p_subjects, p_concept, p_sources, p_difficulty, p_saved_tags) bp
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
    from traps.bank_pool_flags(v_student, p_subjects, p_concept, p_difficulty) f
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

create or replace function traps.bank_pool_source_counts(
  p_subjects text[] default null,
  p_concept text default null,
  p_difficulty text default 'any',
  p_saved_tags text[] default null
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
    from traps.bank_pool_flags(v_student, p_subjects, p_concept, p_difficulty) f
    where not f.held
  );
end;
$$;

create or replace function traps.create_custom_run(
  p_subjects text[] default null,
  p_sources text[] default array['all'],
  p_difficulty text default 'any',
  p_checkpoint_size int default 20,
  p_seed text default null,
  p_saved_tags text[] default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_seed text;
  v_subjects text[];
  v_sources text[];
  v_saved_tags text[];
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

  insert into traps.custom_runs (
    student_id, seed, subjects, sources, difficulty, checkpoint_size, saved_tags
  ) values (
    v_student, v_seed, v_subjects, v_sources, p_difficulty, p_checkpoint_size, v_saved_tags
  )
  returning * into v_row;

  return jsonb_build_object(
    'runId', v_row.id,
    'seed', v_row.seed,
    'subjects', to_jsonb(v_row.subjects),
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
 -- Full-length and custom-block bounded selection
 v_reserved uuid[];
 v_seed text;
 v_s1 bigint;
 v_s2 bigint;
 v_scope_subjects text[];
 v_subject_count int;
 v_per_subject int;
 -- Custom-block parameters
 v_subjects text[];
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
 where ms.student_id = v_student and ms.submitted_at is null
 order by ms.started_at desc
 limit 1;

 if v_session.id is not null then
  v_session := traps.sync_mock_session(v_session.id);
  if v_session.submitted_at is not null then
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

  -- Preload open diagnostic holds once instead of re-checking per subject.
  select coalesce(array_agg(distinct u.item_id), '{}'::uuid[])
  into v_reserved
  from traps.diagnostics d
  cross join lateral unnest(d.item_ids) as u(item_id)
  where d.student_id = v_student and d.finished_at is null;

  select array_agg(distinct c.subject order by c.subject)
  into v_scope_subjects
  from traps.concepts c
  where v_subjects is null or c.subject = any(v_subjects);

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
     from traps.bank_pool(v_student, v_subjects, null, v_sources, v_difficulty, v_saved_tags) bp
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

 v_now := clock_timestamp();
 v_total := cardinality(v_ids);
 v_section_count := least(v_section_count, v_total);
 v_base := v_total / v_section_count;
 v_rem := v_total % v_section_count;

 for v_s in 0..(v_section_count - 1) loop
  v_cnt := v_base + case when v_s < v_rem then 1 else 0 end;
  v_sec_dur_min := greatest(1, round((v_cnt::numeric / (v_target_total::numeric / case when p_profile = 'neet-pg' then 5 else 4 end)) * v_sec_duration_min)::int);
  v_sec_dur_sec := v_sec_dur_min * 60;
  v_total_duration_sec := v_total_duration_sec + v_sec_dur_sec;
  v_sections := v_sections || jsonb_build_array(jsonb_build_object(
   'index', v_s,
   'label', 'Section ' || (v_s + 1),
   'startIndex', v_cursor,
   'endIndex', v_cursor + v_cnt,
   'durationSeconds', v_sec_dur_sec,
   'startedAt', case when v_s = 0 then v_now else null end,
   'deadlineAt', case when v_s = 0 then v_now + make_interval(secs => v_sec_dur_sec) else null end,
   'locked', false,
   'lockedAt', null
  ));
  v_cursor := v_cursor + v_cnt;
 end loop;

 insert into traps.mock_sessions(student_id, profile_id, started_at, deadline_at, item_ids, version_ids, sections, active_section_index)
 values (v_student, p_profile, v_now, v_now + make_interval(secs => greatest(300, v_total_duration_sec)), v_ids, v_versions, v_sections, 0)
 returning * into v_session;

 set local plan_cache_mode = auto;
 return traps.mock_session_payload(v_session);
end;
$$;

create or replace function traps.daily_set(p_extra boolean) returns jsonb
language plpgsql security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
  v_done int;
  v_done_reviews int;
  v_done_new int;
  v_left int;
  v_day date;
  v_start timestamptz;
  v_end timestamptz;
  v_s1 bigint;
  v_s2 bigint;
  v_reserved uuid[];
  v_excluded uuid[];
  v_subject_rank text[];
  v_plan record;
  v_daily_size int;
  v_review_cap int;
  v_review_cap_hit boolean := false;
  v_new_cap_hit boolean := false;
  v_due_items jsonb := '[]'::jsonb;
  v_due int := 0;
  v_need int;
  v_has_open_traps boolean := false;
  v_stage1_items jsonb := '[]'::jsonb;
  v_stage1_count int := 0;
  v_stage2_items jsonb := '[]'::jsonb;
  v_stage2_count int := 0;
  v_stage2_need int;
  v_overflow_need int;
  v_overflow_items jsonb := '[]'::jsonb;
  v_overflow_count int := 0;
  v_total_items int := 0;
  v_empty_reason text := null;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  v_day := traps.today();
  v_start := v_day::timestamp at time zone 'Asia/Kolkata';
  v_end := (v_day + 1)::timestamp at time zone 'Asia/Kolkata';

  select * into v_plan from traps.adaptive_daily_plan(v_student);
  v_daily_size := v_plan.daily_target;

  -- Split today's daily attempts into reviews vs new items using index-backed lookups.
  -- An attempt is a review if the student had an earlier attempt on the same item, or
  -- (for directly seeded schedule fixtures without prior attempt rows) the schedule shows
  -- prior history with no later attempt on that item.
  select
    count(*)::int,
    count(*) filter (
      where exists (
        select 1 from traps.attempts prev
        where prev.student_id = v_student
          and prev.item_id = a.item_id
          and (prev.created_at < a.created_at or (prev.created_at = a.created_at and prev.id < a.id))
      )
      or (
        coalesce(s.reps, 0) + coalesce(s.lapses, 0) > 1
        and not exists (
          select 1 from traps.attempts later
          where later.student_id = v_student
            and later.item_id = a.item_id
            and (later.created_at > a.created_at or (later.created_at = a.created_at and later.id > a.id))
        )
      )
    )::int
  into v_done, v_done_reviews
  from traps.attempts a
  left join traps.item_schedule s
    on s.student_id = v_student and s.item_id = a.item_id
  where a.student_id = v_student and a.mode = 'daily'
    and a.created_at >= v_start and a.created_at < v_end;

  v_done_new := v_done - v_done_reviews;
  v_review_cap_hit := not p_extra
    and v_plan.explicit_review_cap is not null
    and v_done_reviews >= v_plan.explicit_review_cap;
  v_new_cap_hit := not p_extra
    and v_plan.explicit_new_cap is not null
    and v_done_new >= v_plan.explicit_new_cap;

  v_left := case when p_extra then traps.daily_size() else greatest(v_daily_size - v_done, 0) end;
  if v_left = 0 then
    v_empty_reason := case
      when v_review_cap_hit or v_new_cap_hit then 'cap_reached'
      else 'daily_target_done'
    end;
    return jsonb_build_object(
      'items', '[]'::jsonb,
      'due', 0,
      'fresh', 0,
      'doneToday', v_done,
      'doneReviewsToday', v_done_reviews,
      'doneNewToday', v_done_new,
      'size', v_daily_size,
      'extra', p_extra,
      'emptyReason', v_empty_reason
    );
  end if;

  v_s1 := hashtextextended(v_student::text, 1);
  v_s2 := hashtextextended(v_student::text, 2);

  select d.item_ids into v_reserved
  from traps.diagnostics d
  where d.student_id = v_student and d.kind = 'baseline' and d.finished_at is null;
  if v_reserved is null then
    v_reserved := '{}'::uuid[];
  end if;

  v_review_cap := case
    when p_extra then v_left
    when v_plan.explicit_review_cap is not null then least(v_left, greatest(0, v_plan.explicit_review_cap - v_done_reviews))
    when v_plan.has_plan then least(v_left, v_plan.review_target)
    else v_left
  end;

  -- Due-only fast path: pick up to v_review_cap eligible due reviews once and reuse them if
  -- fresh items are also needed. Views are rendered in one set-based batch.
  if v_review_cap > 0 then
    with due_pick as materialized (
      select p.item_id, p.concept_id, s.due_on::text as k1,
        uuid_hash_extended(p.item_id, v_s1) as h1,
        uuid_hash_extended(p.item_id, v_s2) as h2
      from traps.item_schedule s
      join traps.published p on p.item_id = s.item_id and p.kind = 'question'
      join traps.concepts c on c.concept_id = p.concept_id
      where s.student_id = v_student and s.due_on <= v_day
        and not exists (select 1 from traps.item_deferrals def
          where def.student_id = v_student and def.item_id = s.item_id
            and (def.suspended_at is not null or def.buried_until > v_day))
        and not exists (select 1 from traps.attempts a
          where a.student_id = v_student and a.created_at >= v_start and a.created_at < v_end
            and a.item_id = s.item_id)
        and not (s.item_id = any(v_reserved))
      order by k1, h1, h2, p.item_id
      limit v_review_cap
    )
    select
      coalesce(jsonb_agg(qv.view order by k.k1, k.h1, k.h2, k.item_id), '[]'::jsonb),
      count(*)::int
    into v_due_items, v_due
    from due_pick k
    join traps.question_views(array(select item_id from due_pick)) qv on qv.item_id = k.item_id;
  end if;

  if v_due = v_left then
    return jsonb_build_object(
      'items', v_due_items,
      'due', v_due,
      'fresh', 0,
      'doneToday', v_done,
      'doneReviewsToday', v_done_reviews,
      'doneNewToday', v_done_new,
      'size', v_daily_size,
      'extra', p_extra,
      'emptyReason', null
    );
  end if;

  v_need := v_left - v_due;
  if not p_extra and v_plan.explicit_new_cap is not null then
    v_need := least(v_need, greatest(0, v_plan.explicit_new_cap - v_done_new));
  end if;

  if v_need > 0 then
    select exists (
      select 1 from traps.student_concepts sc
      where sc.student_id = v_student and sc.cleared_at is null
    ) into v_has_open_traps;

    -- Preload distinct excluded item_ids once as a PL/pgSQL array parameter so
    -- PostgreSQL hashes p.item_id != all(v_excluded) across both Stage 1 and Stage 2.
    select coalesce(array_agg(ex.item_id), '{}'::uuid[])
    into v_excluded
    from (
      select s.item_id from traps.item_schedule s where s.student_id = v_student
      union
      select a.item_id from traps.attempts a where a.student_id = v_student
      union
      select def.item_id from traps.item_deferrals def
      where def.student_id = v_student
        and (def.suspended_at is not null or def.buried_until > v_day)
      union
      select u.item_id from unnest(v_reserved) as u(item_id) where u.item_id is not null
    ) ex;

    -- Precompute subject_rank once so Stage 1 and Stage 2 share the exact same ordering
    -- via unnest(v_subject_rank) with ordinality as sr(subject, r).
    select coalesce(
      array_agg(sr.subject order by sr.acc, sr.attempts, sr.subject),
      '{}'::text[]
    )
    into v_subject_rank
    from (
      select c.subject,
        coalesce(avg(case when a.correct then 1.0 else 0.0 end), 0.5) as acc,
        count(a.id) as attempts
      from traps.concepts c
      left join traps.attempts a on a.student_id = v_student and a.concept_id = c.concept_id
      group by c.subject
    ) sr;

    -- Stage 1: open-trap concepts only, bounded to at most v_need items per subject.
    if v_has_open_traps then
      with trap_subjects as (
        select distinct sr.subject, sr.r
        from traps.student_concepts sc
        join traps.concepts c on c.concept_id = sc.concept_id
        join unnest(v_subject_rank) with ordinality as sr(subject, r) on sr.subject = c.subject
        where sc.student_id = v_student and sc.cleared_at is null
      ),
      bounded as (
        select t.item_id, t.concept_id, ts.subject, ts.r, t.h1, t.h2
        from trap_subjects ts
        cross join lateral (
          select p.item_id, p.concept_id,
            uuid_hash_extended(p.item_id, v_s1) as h1,
            uuid_hash_extended(p.item_id, v_s2) as h2
          from traps.student_concepts sc
          join traps.concepts c on c.concept_id = sc.concept_id
          join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
          where sc.student_id = v_student
            and sc.cleared_at is null
            and c.subject = ts.subject
            and p.item_id != all(v_excluded)
          order by h1, h2, p.item_id
          limit v_need
        ) t
      ),
      ranked as (
        select b.item_id, b.concept_id,
          row_number() over (partition by b.subject order by b.h1, b.h2, b.item_id)::int * 100 + b.r::int as k2,
          b.h1, b.h2
        from bounded b
      ),
      pick as materialized (
        select r.item_id, r.concept_id, r.k2, r.h1, r.h2
        from ranked r
        order by r.k2, r.h1, r.h2, r.item_id
        limit v_need
      )
      select
        coalesce(jsonb_agg(qv.view order by k.k2, k.h1, k.h2, k.item_id), '[]'::jsonb),
        count(*)::int
      into v_stage1_items, v_stage1_count
      from pick k
      join traps.question_views(array(select item_id from pick)) qv on qv.item_id = k.item_id;
    end if;

    -- Stage 2: non-trap concepts only when Stage 1 yields fewer than v_need items,
    -- bounded to at most v_stage2_need items per subject in subject_rank order.
    if v_stage1_count < v_need then
      v_stage2_need := v_need - v_stage1_count;

      with bounded as (
        select t.item_id, t.concept_id, sr.subject, sr.r, t.h1, t.h2
        from unnest(v_subject_rank) with ordinality as sr(subject, r)
        cross join lateral (
          select p.item_id, p.concept_id,
            uuid_hash_extended(p.item_id, v_s1) as h1,
            uuid_hash_extended(p.item_id, v_s2) as h2
          from traps.concepts c
          join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
          where c.subject = sr.subject
            and not exists (select 1 from traps.student_concepts sc
              where sc.student_id = v_student and sc.concept_id = c.concept_id and sc.cleared_at is null)
            and p.item_id != all(v_excluded)
          order by h1, h2, p.item_id
          limit v_stage2_need
        ) t
      ),
      ranked as (
        select b.item_id, b.concept_id,
          row_number() over (partition by b.subject order by b.h1, b.h2, b.item_id)::int * 100 + b.r::int as k2,
          b.h1, b.h2
        from bounded b
      ),
      pick as materialized (
        select r.item_id, r.concept_id, r.k2, r.h1, r.h2
        from ranked r
        order by r.k2, r.h1, r.h2, r.item_id
        limit v_stage2_need
      )
      select
        coalesce(jsonb_agg(qv.view order by k.k2, k.h1, k.h2, k.item_id), '[]'::jsonb),
        count(*)::int
      into v_stage2_items, v_stage2_count
      from pick k
      join traps.question_views(array(select item_id from pick)) qv on qv.item_id = k.item_id;
    end if;
  end if;

  -- Overflow due reviews: only backfill when no explicit review cap is set, so an explicit
  -- review cap is never exceeded even when fresh items run short.
  v_overflow_need := v_left - v_due - v_stage1_count - v_stage2_count;
  if v_overflow_need > 0
     and (p_extra or v_plan.explicit_review_cap is null)
     and v_review_cap < v_left
     and v_due = v_review_cap then
    with due_overflow as materialized (
      select p.item_id, p.concept_id, s.due_on::text as k1,
        uuid_hash_extended(p.item_id, v_s1) as h1,
        uuid_hash_extended(p.item_id, v_s2) as h2
      from traps.item_schedule s
      join traps.published p on p.item_id = s.item_id and p.kind = 'question'
      join traps.concepts c on c.concept_id = p.concept_id
      where s.student_id = v_student and s.due_on <= v_day
        and not exists (select 1 from traps.item_deferrals def
          where def.student_id = v_student and def.item_id = s.item_id
            and (def.suspended_at is not null or def.buried_until > v_day))
        and not exists (select 1 from traps.attempts a
          where a.student_id = v_student and a.created_at >= v_start and a.created_at < v_end
            and a.item_id = s.item_id)
        and not (s.item_id = any(v_reserved))
      order by k1, h1, h2, p.item_id
      offset v_review_cap
      limit v_overflow_need
    )
    select
      coalesce(jsonb_agg(qv.view order by k.k1, k.h1, k.h2, k.item_id), '[]'::jsonb),
      count(*)::int
    into v_overflow_items, v_overflow_count
    from due_overflow k
    join traps.question_views(array(select item_id from due_overflow)) qv on qv.item_id = k.item_id;
  end if;

  v_total_items := v_due + v_overflow_count + v_stage1_count + v_stage2_count;
  if v_total_items = 0 then
    v_empty_reason := case
      when v_review_cap_hit or v_new_cap_hit then 'cap_reached'
      else 'no_items_available'
    end;
  end if;

  return jsonb_build_object(
    'items', v_due_items || v_overflow_items || v_stage1_items || v_stage2_items,
    'due', v_due + v_overflow_count,
    'fresh', v_stage1_count + v_stage2_count,
    'doneToday', v_done,
    'doneReviewsToday', v_done_reviews,
    'doneNewToday', v_done_new,
    'size', v_daily_size,
    'extra', p_extra,
    'emptyReason', v_empty_reason
  );
end;
$$;

create or replace function traps.queue_set(
 p_queue text,
 p_limit int default 10,
 p_subject text default null
) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_limit int;
 v_subject text;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 v_limit := least(greatest(coalesce(p_limit, 10), 1), 50);
 v_subject := nullif(btrim(p_subject), '');
 return coalesce((
  with q as materialized (
   select qi.item_id, row_number() over () as ord
   from traps.queue_items(v_student, p_queue) qi
   join traps.concepts c on c.concept_id = qi.concept_id
   where v_subject is null or c.subject = v_subject
   limit v_limit
  )
  select jsonb_agg(qv.view order by q.ord)
  from q
  join traps.question_views(array(select item_id from q)) qv on qv.item_id = q.item_id
 ), '[]'::jsonb);
end;
$$;

create or replace function traps.mock_misses_set(
 p_session_id uuid,
 p_limit int default 20,
 p_scope text default 'sure_wrong'
) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_session traps.mock_sessions;
 v_limit int;
 v_scope text;
 v_target_ms int;
begin
 if gate.role_of() is distinct from 'student' then
  raise exception 'not permitted' using errcode='42501';
 end if;
 select * into v_session from traps.mock_sessions ms
 where ms.id = p_session_id and ms.student_id = gate.actor();
 if not found or v_session.submitted_at is null then
  raise exception 'mock not submitted' using errcode='55000';
 end if;

 v_limit := least(greatest(coalesce(p_limit, 20), 1), 200);
 v_scope := coalesce(nullif(lower(btrim(p_scope)), ''), 'sure_wrong');
 if v_scope not in (
  'sure_wrong', 'wrong', 'skipped', 'marked',
  'slow', 'rushed_wrong', 'needs_review', 'correct'
 ) then
  raise exception 'invalid mock practice scope' using errcode='22023';
 end if;

 -- Match lib/pacing.mjs: 54s for INI-CET, 63s for NEET-PG; rushed wrong < 20s.
 v_target_ms := (case when v_session.profile_id = 'ini-cet' then 54 else 63 end) * 1000;

 return coalesce((
  with q as materialized (
   select
    g.item_index,
    g.item_id
   from (
    select
     (u.ord - 1)::int as item_index,
     u.item_id,
     ma.confidence,
     coalesce(ma.marked, false) as marked,
     ma.elapsed_ms,
     case
      when cardinality(coalesce(ma.selected_indices, '{}'::int[])) = 0 then 'skipped'
      when coalesce(ma.selected_indices, '{}'::int[]) = traps.question_answer_indices(v.body) then 'correct'
      else 'wrong'
     end as outcome
    from unnest(v_session.item_ids, v_session.version_ids) with ordinality as u(item_id, version_id, ord)
    join gate.versions v on v.id = u.version_id
    left join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int
   ) g
   join traps.published p on p.item_id = g.item_id and p.kind = 'question'
   where (
    (v_scope = 'sure_wrong' and g.outcome = 'wrong' and g.confidence = 'sure')
    or (v_scope = 'wrong' and g.outcome = 'wrong')
    or (v_scope = 'skipped' and g.outcome = 'skipped')
    or (v_scope = 'marked' and g.marked)
    or (v_scope = 'slow' and g.elapsed_ms is not null and g.elapsed_ms > v_target_ms)
    or (v_scope = 'rushed_wrong' and g.outcome = 'wrong' and g.elapsed_ms is not null and g.elapsed_ms < 20000)
    or (v_scope = 'needs_review' and (g.outcome in ('wrong', 'skipped') or g.marked))
    or (v_scope = 'correct' and g.outcome = 'correct')
   )
   order by g.item_index
   limit v_limit
  )
  select jsonb_agg(qv.view order by q.item_index)
  from q
  join traps.question_views(array(select item_id from q)) qv on qv.item_id = q.item_id
 ), '[]'::jsonb);
end;
$$;

create or replace function traps.mock_review(p_session_id uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_session traps.mock_sessions;
 v_target_sec int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 select * into v_session from traps.mock_sessions ms
 where ms.id = p_session_id and ms.student_id = gate.actor();
 if not found or v_session.submitted_at is null then
  raise exception 'mock not submitted' using errcode='55000';
 end if;
 v_target_sec := case when v_session.profile_id = 'ini-cet' then 54 else 63 end;
 return coalesce((
  select jsonb_agg(jsonb_build_object(
   'itemIndex', g.item_index,
   'itemId', g.item_id,
   'versionId', g.version_id,
   'sectionIndex', g.section_index,
   'title', g.title,
   'subject', g.subject,
   'stem', g.body->>'stem',
   'options', (select jsonb_agg(jsonb_build_object('text', o.opt->>'text', 'rationale', o.opt->>'rationale') order by o.ord)
     from jsonb_array_elements(g.body->'options') with ordinality as o(opt, ord)),
   'selectedIndices', to_jsonb(g.selected_indices),
   'initialSelectedIndices', case
     when g.initial_selected_indices is not null then to_jsonb(g.initial_selected_indices)
     else null
   end,
   'changeCount', g.change_count,
   'answerChange', case
     when g.initial_selected_indices is null or cardinality(g.selected_indices) = 0
          or g.selected_indices = g.initial_selected_indices then null
     when g.initial_selected_indices = g.answer_indices and g.selected_indices <> g.answer_indices then 'right_to_wrong'
     when g.initial_selected_indices <> g.answer_indices and g.selected_indices = g.answer_indices then 'wrong_to_right'
     else 'wrong_to_wrong'
   end,
   'answerIndices', to_jsonb(g.answer_indices),
   'confidence', g.confidence,
   'marked', g.marked,
   'outcome', g.outcome,
   'elapsedMs', g.elapsed_ms,
   'targetSeconds', v_target_sec,
   'saved', g.saved,
   'note', g.note,
   'tags', g.tags
  ) order by (g.outcome = 'wrong' and g.confidence = 'sure') desc, (g.outcome = 'wrong') desc, g.item_index)
  from (
   select
    (u.ord - 1)::int as item_index,
    u.item_id,
    u.version_id,
    coalesce((
     select (sec->>'index')::int
     from jsonb_array_elements(coalesce(v_session.sections, '[]'::jsonb)) sec
     where (u.ord - 1)::int >= (sec->>'startIndex')::int
       and (u.ord - 1)::int < (sec->>'endIndex')::int
     limit 1
    ), 0) as section_index,
    v.body,
    coalesce(c.title, v.body->>'title', v.body->>'conceptId') as title,
    coalesce(c.subject, 'General') as subject,
    coalesce(ma.selected_indices, '{}'::int[]) as selected_indices,
    case
     when ma.initial_selected_indices is not null and cardinality(ma.initial_selected_indices) > 0
       then ma.initial_selected_indices
     else null
    end as initial_selected_indices,
    coalesce(ma.change_count, 0) as change_count,
    traps.question_answer_indices(v.body) as answer_indices,
    ma.confidence,
    coalesce(ma.marked, false) as marked,
    ma.elapsed_ms,
    case
     when cardinality(coalesce(ma.selected_indices, '{}'::int[])) = 0 then 'skipped'
     when coalesce(ma.selected_indices, '{}'::int[]) = traps.question_answer_indices(v.body) then 'correct'
     else 'wrong'
    end as outcome,
    (si.item_id is not null) as saved,
    qn.note,
    coalesce((
      select jsonb_agg(sit.tag_key order by (sit.custom_tag_id is not null), sit.created_at asc, sit.tag_key asc)
      from traps.saved_item_tags sit
      where sit.student_id = v_session.student_id and sit.item_id = u.item_id
    ), '[]'::jsonb) as tags
   from unnest(v_session.item_ids, v_session.version_ids) with ordinality as u(item_id, version_id, ord)
   join gate.versions v on v.id = u.version_id
   left join traps.concepts c on c.concept_id = v.body->>'conceptId'
   left join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int
   left join traps.saved_items si on si.student_id = v_session.student_id and si.item_id = u.item_id
   left join traps.question_notes qn on qn.student_id = v_session.student_id and qn.item_id = u.item_id
  ) g
 ), '[]'::jsonb);
end;
$$;

create or replace function traps.answer(
 p_item uuid,
 p_version uuid,
 p_choices int[],
 p_confidence text,
 p_mode text,
 p_key uuid,
 p_elapsed_ms int,
 p_custom_run_id uuid,
 p_resume_hash text,
 p_resume_item_id uuid
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_res record;
 v_contrast jsonb := null;
 v_custom_run_updated boolean := false;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;

 if p_custom_run_id is null then
  if p_resume_hash is not null or p_resume_item_id is not null then
   raise exception 'invalid resume cursor' using errcode='22023';
  end if;
 else
  if (p_resume_hash is null) <> (p_resume_item_id is null) then
   raise exception 'invalid resume cursor' using errcode='22023';
  end if;
  if p_resume_hash is not null and p_resume_hash !~ '^[0-9a-f]{32}$' then
   raise exception 'invalid resume cursor' using errcode='22023';
  end if;
 end if;

 v_student := gate.actor();
 perform traps.lock_student(v_student);

 select * into v_res
 from traps._grade_answer(v_student, p_item, p_version, p_choices, p_confidence, p_mode, p_key, p_elapsed_ms);

 if p_custom_run_id is not null then
  if v_res.o_inserted then
   update traps.custom_runs
   set resume_hash = coalesce(p_resume_hash, resume_hash),
       resume_item_id = coalesce(p_resume_item_id, resume_item_id),
       answered_count = answered_count + 1,
       correct_count = correct_count + case when v_res.o_correct then 1 else 0 end,
       updated_at = clock_timestamp()
   where id = p_custom_run_id
     and student_id = v_student
     and dismissed_at is null
     and status = 'active';
   v_custom_run_updated := found;
  else
   -- Idempotent requestKey replay: never double-count custom run progress.
   v_custom_run_updated := exists(
    select 1 from traps.custom_runs
    where id = p_custom_run_id
      and student_id = v_student
      and dismissed_at is null
      and status = 'active'
   );
  end if;
 end if;

 if not v_res.o_correct then
  v_contrast := traps.contrast_card_after_misses(v_res.o_concept_id);
 end if;

 return jsonb_build_object(
  'versionId', p_version,
  'correct', v_res.o_correct,
  'answerIndex', case when cardinality(v_res.o_answer_indices)=1 then v_res.o_answer_indices[1] end,
  'answerIndices', v_res.o_answer_indices,
  'dueOn', v_res.o_due_on,
  'cleared', v_res.o_cleared,
  'conceptId', v_res.o_concept_id,
  'leech', v_res.o_leech,
  'options', (select jsonb_agg(jsonb_build_object('text',o.opt->>'text','rationale',o.opt->>'rationale') order by o.ord)
   from jsonb_array_elements(v_res.o_pub_body->'options') with ordinality as o(opt,ord)),
  'sources', coalesce((select jsonb_agg(jsonb_build_object('label',s.a->>'label','url',s.a->>'url') order by s.ord)
   from (
    select a,ord from jsonb_array_elements(
      case when jsonb_typeof(v_res.o_pub_body->'anchors')='array' then v_res.o_pub_body->'anchors' else '[]'::jsonb end
    ) with ordinality x(a,ord)
    where jsonb_typeof(a->'url')='string' and a->>'url' like 'https://%' order by ord limit 8
   ) s),'[]'::jsonb),
  'optionShares', traps.version_option_shares(p_version),
  'findings', traps.version_findings(p_version),
  'saved', exists(select 1 from traps.saved_items si where si.student_id = v_student and si.item_id = p_item),
  'note', (select qn.note from traps.question_notes qn where qn.student_id = v_student and qn.item_id = p_item),
  'tags', coalesce((
    select jsonb_agg(sit.tag_key order by (sit.custom_tag_id is not null), sit.created_at asc, sit.tag_key asc)
    from traps.saved_item_tags sit
    where sit.student_id = v_student and sit.item_id = p_item
  ), '[]'::jsonb),
  'contrastCard', v_contrast,
  'customRunUpdated', v_custom_run_updated
 );
end
$$;

create or replace function traps.answer(p_item uuid,p_version uuid,p_choices int[],p_confidence text,p_mode text,p_key uuid,p_elapsed_ms int) returns jsonb
language sql security definer set search_path=pg_catalog,gate,traps as $$
 select traps.answer(p_item, p_version, p_choices, p_confidence, p_mode, p_key, p_elapsed_ms, null::uuid, null::text, null::uuid)
$$;

create or replace function traps.reminder_candidates(
  p_now timestamptz default null,
  p_window_minutes int default null,
  p_limit int default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_now timestamptz;
  v_today date;
  v_safe_window int;
  v_safe_limit int;
  v_has_eligible boolean := false;
  v_needs_bank_count boolean := false;
  v_total_published int := 0;
  v_result jsonb;
begin
  if nullif(current_setting('request.jwt.claims', true), '') is not null then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_now := coalesce(p_now, clock_timestamp());
  v_today := traps.today();
  v_safe_window := case
    when p_window_minutes is null then null
    else greatest(1, least(180, p_window_minutes))
  end;
  v_safe_limit := case
    when p_limit is null then null
    else greatest(1, least(1000, p_limit))
  end;

  with active_prefs as (
    select p.student_id, p.reminder, p.reminder_tz, p.last_reminded_on, p.target_sitting, p.weekly_schedule
    from traps.prefs p
    join gate.members m on m.user_id = p.student_id and m.role = 'student'
    where p.reminder_enabled = true
      and p.reminder is not null
  ),
  tz_windows as (
    select
      t.raw_tz,
      (v_now at time zone t.safe_tz)::date as local_date,
      extract(isodow from (v_now at time zone t.safe_tz)::date)::int as local_isodow,
      (extract(hour from (v_now at time zone t.safe_tz))::int * 60
        + extract(minute from (v_now at time zone t.safe_tz))::int) as local_minutes
    from (
      select distinct ap.reminder_tz as raw_tz, traps.safe_reminder_tz(ap.reminder_tz) as safe_tz
      from active_prefs ap
    ) t
  )
  select
    count(*) > 0,
    coalesce(bool_or(ap.target_sitting is not null), false)
  into v_has_eligible, v_needs_bank_count
  from active_prefs ap
  join tz_windows tz on tz.raw_tz = ap.reminder_tz
  where ap.last_reminded_on is distinct from tz.local_date
    and (ap.weekly_schedule is null or ap.weekly_schedule[tz.local_isodow] > 0)
    and (
      v_safe_window is null
      or (
        tz.local_minutes >= (split_part(ap.reminder, ':', 1)::int * 60 + split_part(ap.reminder, ':', 2)::int)
        and tz.local_minutes < (split_part(ap.reminder, ':', 1)::int * 60 + split_part(ap.reminder, ':', 2)::int) + v_safe_window
      )
    )
    and exists (
      select 1
      from traps.item_schedule s
      join traps.published pub on pub.item_id = s.item_id
      where s.student_id = ap.student_id
        and s.due_on <= v_today
    );

  if not v_has_eligible then
    return '[]'::jsonb;
  end if;

  if v_needs_bank_count then
    select count(*)::int
    into v_total_published
    from traps.published p
    join traps.concepts c on c.concept_id = p.concept_id
    where p.kind = 'question';
  end if;

  with active_prefs as (
    select p.student_id, p.exam, p.reminder, p.reminder_tz, p.reminder_channel,
           p.last_reminded_on, p.target_sitting, p.daily_minutes, p.weekly_schedule
    from traps.prefs p
    join gate.members m on m.user_id = p.student_id and m.role = 'student'
    where p.reminder_enabled = true
      and p.reminder is not null
  ),
  tz_windows as (
    select
      t.raw_tz,
      (v_now at time zone t.safe_tz)::date as local_date,
      extract(isodow from (v_now at time zone t.safe_tz)::date)::int as local_isodow,
      (extract(hour from (v_now at time zone t.safe_tz))::int * 60
        + extract(minute from (v_now at time zone t.safe_tz))::int) as local_minutes,
      ((v_now at time zone t.safe_tz)::date::timestamp at time zone t.safe_tz) as day_start_utc,
      (((v_now at time zone t.safe_tz)::date + 1)::timestamp at time zone t.safe_tz) as day_end_utc
    from (
      select distinct ap.reminder_tz as raw_tz, traps.safe_reminder_tz(ap.reminder_tz) as safe_tz
      from active_prefs ap
    ) t
  ),
  window_eligible as (
    select
      ap.student_id,
      ap.exam,
      ap.reminder,
      ap.reminder_tz,
      ap.reminder_channel,
      ap.last_reminded_on,
      ap.target_sitting,
      ap.daily_minutes,
      ap.weekly_schedule,
      tz.local_isodow,
      tz.day_start_utc,
      tz.day_end_utc
    from active_prefs ap
    join tz_windows tz on tz.raw_tz = ap.reminder_tz
    where ap.last_reminded_on is distinct from tz.local_date
      and (ap.weekly_schedule is null or ap.weekly_schedule[tz.local_isodow] > 0)
      and (
        v_safe_window is null
        or (
          tz.local_minutes >= (split_part(ap.reminder, ':', 1)::int * 60 + split_part(ap.reminder, ':', 2)::int)
          and tz.local_minutes < (split_part(ap.reminder, ':', 1)::int * 60 + split_part(ap.reminder, ':', 2)::int) + v_safe_window
        )
      )
      and exists (
        select 1
        from traps.item_schedule s
        join traps.published pub on pub.item_id = s.item_id
        where s.student_id = ap.student_id
          and s.due_on <= v_today
      )
  ),
  scored as (
    select
      we.student_id,
      we.exam,
      we.reminder,
      we.reminder_tz,
      we.reminder_channel,
      we.last_reminded_on,
      we.target_sitting,
      we.daily_minutes,
      we.weekly_schedule,
      case
        when we.weekly_schedule is not null
          and we.weekly_schedule[we.local_isodow] > 0
          and traps.student_daily_size_fast(
                we.student_id,
                we.target_sitting,
                we.daily_minutes,
                v_today,
                v_total_published
              ) = 0
        then greatest(1, round(we.weekly_schedule[we.local_isodow]::numeric / 1.5)::int)
        else traps.student_daily_size_fast(
               we.student_id,
               we.target_sitting,
               we.daily_minutes,
               v_today,
               v_total_published
             )
      end as daily_size,
      (
        select count(*)::int
        from traps.attempts a
        where a.student_id = we.student_id
          and a.mode = 'daily'
          and a.created_at >= we.day_start_utc
          and a.created_at < we.day_end_utc
      ) as daily_done_today,
      (
        select count(*)::int
        from traps.item_schedule s
        join traps.published pub on pub.item_id = s.item_id
        where s.student_id = we.student_id
          and s.due_on <= v_today
      ) as due_now
    from window_eligible we
  ),
  actionable as (
    select *
    from scored sc
    where sc.daily_size > 0
      and sc.daily_done_today < sc.daily_size
      and sc.due_now > 0
    order by sc.student_id
    limit coalesce(v_safe_limit, 1000000)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'studentId', a.student_id,
    'exam', a.exam,
    'reminder', a.reminder,
    'reminderTz', a.reminder_tz,
    'reminderChannel', a.reminder_channel,
    'lastRemindedOn', to_char(a.last_reminded_on, 'YYYY-MM-DD'),
    'targetSitting', to_char(a.target_sitting, 'YYYY-MM-DD'),
    'dailyMinutes', a.daily_minutes,
    'weeklySchedule', to_jsonb(a.weekly_schedule),
    'dailySize', a.daily_size,
    'dailyDoneToday', a.daily_done_today,
    'dueNow', a.due_now,
    'pushSubscriptions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'endpoint', ps.endpoint,
        'p256dh', ps.p256dh,
        'auth', ps.auth
      ))
      from (
        select ps.endpoint, ps.p256dh, ps.auth
        from traps.push_subscriptions ps
        where ps.student_id = a.student_id
        order by ps.created_at desc, ps.endpoint desc
        limit 5
      ) ps
    ), '[]'::jsonb)
  )), '[]'::jsonb)
  into v_result
  from actionable a;

  return v_result;
end;
$$;

create or replace function traps.merge_guest_into_student(p_target uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps, recall_auth as $$
declare
  v_guest uuid := gate.actor();
  v_attempts int := 0;
  v_gts int := 0;
  v_mocks int := 0;
  v_guest_prefs traps.prefs%rowtype;
  v_tag record;
  v_target_tag_id uuid;
  v_target_tag_count int := 0;
begin
  if v_guest is null or gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_target is null or p_target = v_guest then
    raise exception 'invalid target account' using errcode = '22023';
  end if;
  if not exists (
    select 1 from recall_auth."user" u
    where u.id = v_guest and u."isAnonymous" = true and u."disabledAt" is null
  ) then
    raise exception 'only active guest accounts can be merged' using errcode = '42501';
  end if;
  if not exists (
    select 1
    from recall_auth."user" u
    join gate.members m on m.user_id = u.id
    where u.id = p_target
      and u."isAnonymous" = false
      and u."disabledAt" is null
      and m.role = 'student'
  ) then
    raise exception 'target account is not an active student' using errcode = '42501';
  end if;

  perform traps.lock_student(least(v_guest, p_target));
  perform traps.lock_student(greatest(v_guest, p_target));

  -- 1. GT logs
  update traps.gt_logs g
  set student_id = p_target,
      request_key = case
        when g.request_key is not null and exists (
          select 1 from traps.gt_logs t
          where t.student_id = p_target and t.request_key = g.request_key
        ) then null
        else g.request_key
      end
  where g.student_id = v_guest;
  get diagnostics v_gts = row_count;

  -- 2. Trap entries
  update traps.entries e
  set student_id = p_target,
      request_key = case
        when e.request_key is not null and exists (
          select 1 from traps.entries t
          where t.student_id = p_target and t.request_key = e.request_key
        ) then null
        else e.request_key
      end
  where e.student_id = v_guest;

  -- 3. Student concepts
  insert into traps.student_concepts (student_id, concept_id, first_logged_at, times_logged, cleared_at)
  select p_target, concept_id, first_logged_at, times_logged, cleared_at
  from traps.student_concepts
  where student_id = v_guest
  on conflict (student_id, concept_id) do update set
    first_logged_at = least(traps.student_concepts.first_logged_at, excluded.first_logged_at),
    times_logged = traps.student_concepts.times_logged + excluded.times_logged,
    cleared_at = case
      when traps.student_concepts.cleared_at is null or excluded.cleared_at is null then null
      else greatest(traps.student_concepts.cleared_at, excluded.cleared_at)
    end;
  delete from traps.student_concepts where student_id = v_guest;

  -- 4. Attempts
  update traps.attempts a
  set student_id = p_target,
      request_key = case
        when a.request_key is not null and exists (
          select 1 from traps.attempts t
          where t.student_id = p_target and t.request_key = a.request_key
        ) then null
        else a.request_key
      end
  where a.student_id = v_guest;
  get diagnostics v_attempts = row_count;

  -- 5. Item schedule
  insert into traps.item_schedule (student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
  select p_target, item_id, concept_id, interval_days, due_on, reps, lapses, last_at
  from traps.item_schedule
  where student_id = v_guest
  on conflict (student_id, item_id) do update set
    interval_days = case when excluded.last_at > traps.item_schedule.last_at then excluded.interval_days else traps.item_schedule.interval_days end,
    due_on = case when excluded.last_at > traps.item_schedule.last_at then excluded.due_on else traps.item_schedule.due_on end,
    reps = case when excluded.last_at > traps.item_schedule.last_at then excluded.reps else traps.item_schedule.reps end,
    lapses = traps.item_schedule.lapses + excluded.lapses,
    last_at = greatest(traps.item_schedule.last_at, excluded.last_at);
  delete from traps.item_schedule where student_id = v_guest;

  -- 6. Diagnostics
  update traps.diagnostics d
  set student_id = p_target
  where d.student_id = v_guest
    and not exists (
      select 1 from traps.diagnostics t
      where t.student_id = p_target and t.kind = d.kind
    );
  delete from traps.diagnostics where student_id = v_guest;

  -- 7. Saved bookmarks and bookmark tags
  insert into traps.saved_items (student_id, item_id, saved_at)
  select p_target, item_id, saved_at
  from traps.saved_items
  where student_id = v_guest
  on conflict (student_id, item_id) do nothing;

  -- Copy preset tag links for guest bookmarks onto target account.
  insert into traps.saved_item_tags (student_id, item_id, tag_key, custom_tag_id, created_at)
  select p_target, sit.item_id, sit.tag_key, null, sit.created_at
  from traps.saved_item_tags sit
  where sit.student_id = v_guest and sit.custom_tag_id is null
  on conflict (student_id, item_id, tag_key) do nothing;

  -- Merge custom tags (deduplicating case-insensitively and respecting target's 20-tag cap).
  select count(*)::int into v_target_tag_count
  from traps.bookmark_tags bt
  where bt.student_id = p_target;

  for v_tag in
    select id, label, created_at, updated_at
    from traps.bookmark_tags
    where student_id = v_guest
    order by created_at asc, id asc
  loop
    select bt.id into v_target_tag_id
    from traps.bookmark_tags bt
    where bt.student_id = p_target
      and lower(btrim(bt.label)) = lower(btrim(v_tag.label))
    limit 1;

    if v_target_tag_id is null and v_target_tag_count < 20 then
      insert into traps.bookmark_tags (student_id, label, created_at, updated_at)
      values (p_target, v_tag.label, v_tag.created_at, v_tag.updated_at)
      returning id into v_target_tag_id;
      v_target_tag_count := v_target_tag_count + 1;
    end if;

    if v_target_tag_id is not null then
      insert into traps.saved_item_tags (student_id, item_id, tag_key, custom_tag_id, created_at)
      select p_target, sit.item_id, v_target_tag_id::text, v_target_tag_id, sit.created_at
      from traps.saved_item_tags sit
      where sit.student_id = v_guest and sit.custom_tag_id = v_tag.id
      on conflict (student_id, item_id, tag_key) do nothing;
    end if;
  end loop;

  delete from traps.saved_item_tags where student_id = v_guest;
  delete from traps.bookmark_tags where student_id = v_guest;
  delete from traps.saved_items where student_id = v_guest;

  -- 8. Question issues
  update traps.question_issues q
  set student_id = p_target
  where q.student_id = v_guest
    and not exists (
      select 1 from traps.question_issues t
      where t.student_id = p_target
        and t.version_id = q.version_id
        and t.kind = q.kind
    );
  delete from traps.question_issues where student_id = v_guest;

  -- 9. Bug reports
  update traps.bug_reports
  set student_id = p_target
  where student_id = v_guest;

  -- 10. Mock sessions
  update traps.mock_sessions
  set student_id = p_target
  where student_id = v_guest;
  get diagnostics v_mocks = row_count;

  -- 11. Preferences
  select * into v_guest_prefs from traps.prefs where student_id = v_guest;
  if found then
    if not exists (select 1 from traps.prefs where student_id = p_target) then
      update traps.prefs set student_id = p_target where student_id = v_guest;
    else
      update traps.prefs
      set reminder = coalesce(reminder, v_guest_prefs.reminder),
          target_sitting = coalesce(target_sitting, v_guest_prefs.target_sitting)
      where student_id = p_target;
      delete from traps.prefs where student_id = v_guest;
    end if;
  end if;

  return jsonb_build_object(
    'attempts', v_attempts,
    'gtLogs', v_gts,
    'mockSessions', v_mocks
  );
end;
$$;

create or replace function traps.delete_my_data() returns void
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  delete from traps.bug_reports where student_id = gate.actor();
  delete from traps.saved_item_tags where student_id = gate.actor();
  delete from traps.bookmark_tags where student_id = gate.actor();
  delete from traps.question_notes where student_id = gate.actor();
  delete from traps.saved_items where student_id = gate.actor();
  delete from traps.custom_runs where student_id = gate.actor();
  delete from traps.mock_sessions where student_id = gate.actor();
  delete from traps.question_issues where student_id = gate.actor();
  delete from traps.push_subscriptions where student_id = gate.actor();
  delete from traps.last_attempt_undo where student_id = gate.actor();
  delete from traps.item_deferrals where student_id = gate.actor();
  delete from traps.item_schedule where student_id = gate.actor();
  delete from traps.qbank_resets where student_id = gate.actor();
  delete from traps.diagnostics where student_id = gate.actor();
  delete from traps.attempts where student_id = gate.actor();
  delete from traps.entries where student_id = gate.actor();
  delete from traps.gt_logs where student_id = gate.actor();
  delete from traps.student_concepts where student_id = gate.actor();
  delete from traps.prefs where student_id = gate.actor();
end;
$$;

create or replace function traps.export_my_data() returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();

  return jsonb_build_object(
    'gtLogs', coalesce((
      select jsonb_agg(to_jsonb(g) order by g.created_at)
      from traps.gt_logs g where g.student_id = v_student
    ), '[]'::jsonb),
    'entries', coalesce((
      select jsonb_agg(to_jsonb(e) order by e.created_at)
      from traps.entries e where e.student_id = v_student
    ), '[]'::jsonb),
    'studentConcepts', coalesce((
      select jsonb_agg(to_jsonb(sc))
      from traps.student_concepts sc where sc.student_id = v_student
    ), '[]'::jsonb),
    'attempts', coalesce((
      select jsonb_agg(to_jsonb(a) order by a.id)
      from traps.attempts a where a.student_id = v_student
    ), '[]'::jsonb),
    'schedule', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.item_id)
      from traps.item_schedule s where s.student_id = v_student
    ), '[]'::jsonb),
    'diagnostics', coalesce((
      select jsonb_agg(to_jsonb(d) order by d.started_at)
      from traps.diagnostics d where d.student_id = v_student
    ), '[]'::jsonb),
    'questionNotes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'itemId', qn.item_id,
        'note', qn.note,
        'createdAt', qn.created_at,
        'updatedAt', qn.updated_at
      ) order by qn.updated_at desc, qn.item_id)
      from traps.question_notes qn where qn.student_id = v_student
    ), '[]'::jsonb),
    'bookmarkTags', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', bt.id,
        'label', bt.label,
        'createdAt', bt.created_at,
        'updatedAt', bt.updated_at
      ) order by bt.created_at asc, bt.id asc)
      from traps.bookmark_tags bt where bt.student_id = v_student
    ), '[]'::jsonb),
    'savedItemTags', coalesce((
      select jsonb_agg(jsonb_build_object(
        'itemId', sit.item_id,
        'tagKey', sit.tag_key,
        'createdAt', sit.created_at
      ) order by sit.created_at asc, sit.item_id asc, sit.tag_key asc)
      from traps.saved_item_tags sit where sit.student_id = v_student
    ), '[]'::jsonb),
    'prefs', coalesce((
      select jsonb_build_object(
        'exam', p.exam,
        'showMarks', p.show_marks,
        'reminder', p.reminder,
        'reminderTz', p.reminder_tz,
        'reminderEnabled', p.reminder_enabled,
        'reminderChannel', p.reminder_channel,
        'targetSitting', to_char(p.target_sitting, 'YYYY-MM-DD'),
        'dailyMinutes', p.daily_minutes,
        'weeklySchedule', to_jsonb(p.weekly_schedule),
        'dailyNewCap', p.daily_new_cap,
        'dailyReviewCap', p.daily_review_cap,
        'desiredRetention', p.desired_retention,
        'leechThreshold', p.leech_threshold,
        'leechAction', p.leech_action,
        'theme', p.theme,
        'textSize', p.text_size,
        'onboardingStartedAt', p.onboarding_started_at,
        'onboardingCompletedAt', p.onboarding_completed_at,
        'onboardingSkippedAt', p.onboarding_skipped_at
      )
      from traps.prefs p where p.student_id = v_student
    ), 'null'::jsonb)
  );
end;
$$;

revoke all on function
  traps.bank_pool_flags(uuid, text[], text, text),
  traps.bank_pool(uuid, text[], text, text[], text, text[])
from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

commit;
