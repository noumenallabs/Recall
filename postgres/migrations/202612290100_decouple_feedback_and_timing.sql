begin;

-- Decouple feedback and timing across custom practice runs and custom mock blocks:
-- * Adds optional block_size, duration_minutes, and remaining_ms to traps.custom_runs for Timed Tutor runs.
-- * Updates traps.create_custom_run, traps.get_custom_run, traps.recent_custom_runs, and traps.update_custom_run
--   without leaving stale function overloads.
-- * Allows nullable deadline_at on traps.mock_sessions so Untimed Exam custom blocks store no hard deadline.
-- * Updates traps.start_mock, traps.sync_mock_session, traps.save_mock_answer, traps.save_mock_answers,
--   traps.pause_mock, and traps.resume_mock to support untimed custom blocks while keeping full-length mocks timed.

-- =============================================================================
-- 1. Custom runs: Timed Tutor metadata (block_size, duration_minutes, remaining_ms)
-- =============================================================================
alter table traps.custom_runs
  add column if not exists block_size int check (block_size is null or (block_size >= 1 and block_size <= 100)),
  add column if not exists duration_minutes int check (duration_minutes is null or (duration_minutes >= 1 and duration_minutes <= 240)),
  add column if not exists remaining_ms int check (remaining_ms is null or (remaining_ms >= 0 and remaining_ms <= 240 * 60000));

drop function if exists traps.create_custom_run(text[], text[], text, int, text, text[]);

create or replace function traps.create_custom_run(
  p_subjects text[] default null,
  p_sources text[] default array['all'],
  p_difficulty text default 'any',
  p_checkpoint_size int default 20,
  p_seed text default null,
  p_saved_tags text[] default null,
  p_block_size int default null,
  p_duration_minutes int default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_seed text;
  v_subjects text[];
  v_sources text[];
  v_saved_tags text[];
  v_remaining_ms int;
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

  if (p_block_size is null) <> (p_duration_minutes is null) then
    raise exception 'invalid timed tutor config' using errcode = '22023';
  end if;
  if p_block_size is not null and (p_block_size < 1 or p_block_size > 100) then
    raise exception 'invalid block size' using errcode = '22023';
  end if;
  if p_duration_minutes is not null and (p_duration_minutes < 1 or p_duration_minutes > 240) then
    raise exception 'invalid duration' using errcode = '22023';
  end if;
  v_remaining_ms := case when p_duration_minutes is not null then p_duration_minutes * 60000 else null end;

  if p_saved_tags is not null and cardinality(p_saved_tags) > 0 then
    perform traps.bank_check_saved_tags(p_saved_tags);
    select array_agg(distinct k order by k) into v_saved_tags from unnest(p_saved_tags) k;
  else
    v_saved_tags := null;
  end if;

  insert into traps.custom_runs (
    student_id, seed, subjects, sources, difficulty, checkpoint_size, saved_tags,
    block_size, duration_minutes, remaining_ms
  ) values (
    v_student, v_seed, v_subjects, v_sources, p_difficulty, p_checkpoint_size, v_saved_tags,
    p_block_size, p_duration_minutes, v_remaining_ms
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
    'blockSize', v_row.block_size,
    'durationMinutes', v_row.duration_minutes,
    'remainingMs', v_row.remaining_ms,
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

  return jsonb_build_object(
    'runId', v_row.id,
    'seed', v_row.seed,
    'subjects', to_jsonb(v_row.subjects),
    'sources', to_jsonb(v_row.sources),
    'savedTags', to_jsonb(v_row.saved_tags),
    'difficulty', v_row.difficulty,
    'checkpointSize', v_row.checkpoint_size,
    'blockSize', v_row.block_size,
    'durationMinutes', v_row.duration_minutes,
    'remainingMs', v_row.remaining_ms,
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
        'sources', to_jsonb(r.sources),
        'savedTags', to_jsonb(r.saved_tags),
        'difficulty', r.difficulty,
        'checkpointSize', r.checkpoint_size,
        'blockSize', r.block_size,
        'durationMinutes', r.duration_minutes,
        'remainingMs', r.remaining_ms,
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
      select *
      from traps.custom_runs
      where student_id = v_student
        and dismissed_at is null
      order by updated_at desc, id desc
      limit v_limit
    ) r
  ), '[]'::jsonb);
end;
$$;

drop function if exists traps.update_custom_run(uuid, text, uuid, int, int, text);

create or replace function traps.update_custom_run(
  p_run_id uuid,
  p_resume_hash text default null,
  p_resume_item_id uuid default null,
  p_answered_count int default 0,
  p_correct_count int default 0,
  p_status text default null,
  p_remaining_ms int default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_row traps.custom_runs;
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
  if p_remaining_ms is not null and (p_remaining_ms < 0 or p_remaining_ms > 240 * 60000) then
    raise exception 'invalid remaining time' using errcode = '22023';
  end if;

  v_student := gate.actor();

  update traps.custom_runs
  set resume_hash = p_resume_hash,
      resume_item_id = p_resume_item_id,
      answered_count = p_answered_count,
      correct_count = p_correct_count,
      remaining_ms = case when p_remaining_ms is not null then p_remaining_ms else remaining_ms end,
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

  return jsonb_build_object(
    'runId', v_row.id,
    'seed', v_row.seed,
    'subjects', to_jsonb(v_row.subjects),
    'sources', to_jsonb(v_row.sources),
    'savedTags', to_jsonb(v_row.saved_tags),
    'difficulty', v_row.difficulty,
    'checkpointSize', v_row.checkpoint_size,
    'blockSize', v_row.block_size,
    'durationMinutes', v_row.duration_minutes,
    'remainingMs', v_row.remaining_ms,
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

revoke all on function
  traps.create_custom_run(text[], text[], text, int, text, text[], int, int),
  traps.update_custom_run(uuid, text, uuid, int, int, text, int)
from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student, recall_auth_runtime;

grant execute on function
  traps.create_custom_run(text[], text[], text, int, text, text[], int, int),
  traps.update_custom_run(uuid, text, uuid, int, int, text, int)
to recall_web;

-- =============================================================================
-- 2. Mock sessions: nullable deadline_at for Untimed Exam custom blocks
-- =============================================================================
alter table traps.mock_sessions
  alter column deadline_at drop not null;

-- Update traps.sync_mock_session so untimed sessions (deadline_at is null) never expire or auto-submit.
create or replace function traps.sync_mock_session(p_session_id uuid) returns traps.mock_sessions
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_session traps.mock_sessions;
 v_sections jsonb;
 v_count int;
 v_active int;
 v_now timestamptz := clock_timestamp();
 v_sec jsonb;
 v_sec_deadline timestamptz;
 v_next_sec jsonb;
 v_next_dur int;
 v_changed boolean := false;
begin
 select * into v_session from traps.mock_sessions ms where ms.id = p_session_id for update;
 if not found
    or v_session.submitted_at is not null
    or v_session.abandoned_at is not null
    or v_session.paused_at is not null then
  return v_session;
 end if;

 v_sections := coalesce(v_session.sections, '[]'::jsonb);
 v_count := jsonb_array_length(v_sections);
 v_active := greatest(0, coalesce(v_session.active_section_index, 0));

 if v_count = 0 then
  if v_session.deadline_at is not null and v_now >= v_session.deadline_at then
   perform traps.submit_mock(v_session.id);
   select * into v_session from traps.mock_sessions ms where ms.id = p_session_id;
  end if;
  return v_session;
 end if;

 v_active := least(v_active, v_count - 1);

 while v_active < v_count loop
  v_sec := v_sections -> v_active;
  v_sec_deadline := (v_sec->>'deadlineAt')::timestamptz;

  if v_sec_deadline is null then
   if v_session.deadline_at is not null and v_now >= v_session.deadline_at then
    perform traps.submit_mock(v_session.id);
    select * into v_session from traps.mock_sessions ms where ms.id = p_session_id;
   end if;
   exit;
  end if;

  if v_now < v_sec_deadline then
   exit;
  end if;

  v_sections := jsonb_set(
   v_sections,
   array[v_active::text],
   v_sec || jsonb_build_object('locked', true, 'lockedAt', v_sec_deadline)
  );
  v_changed := true;

  if v_active + 1 < v_count then
   v_next_sec := v_sections -> (v_active + 1);
   v_next_dur := greatest(60, coalesce((v_next_sec->>'durationSeconds')::int, 60));
   v_sections := jsonb_set(
    v_sections,
    array[(v_active + 1)::text],
    v_next_sec || jsonb_build_object(
     'startedAt', v_sec_deadline,
     'deadlineAt', v_sec_deadline + make_interval(secs => v_next_dur),
     'locked', false,
     'lockedAt', null
    )
   );
   v_active := v_active + 1;
  else
   update traps.mock_sessions
   set sections = v_sections, active_section_index = v_active
   where id = v_session.id;
   perform traps.submit_mock(v_session.id);
   select * into v_session from traps.mock_sessions ms where ms.id = p_session_id;
   return v_session;
  end if;
 end loop;

 if v_changed then
  update traps.mock_sessions
  set sections = v_sections, active_section_index = v_active
  where id = v_session.id
  returning * into v_session;
 end if;

 return v_session;
end;
$$;

-- Update traps.start_mock so custom blocks allow nullable durationMinutes (Untimed Exam blocks)
-- while preserving mandatory section timers on full-length NEET-PG and INI-CET mocks.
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
 v_deadline_at timestamptz;
 v_reserved uuid[];
 v_seed text;
 v_s1 bigint;
 v_s2 bigint;
 v_scope_subjects text[];
 v_subject_count int;
 v_per_subject int;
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

 -- Custom exam block path (Timed or Untimed)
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

  if not (p_custom ? 'durationMinutes')
     or p_custom->'durationMinutes' is null
     or jsonb_typeof(p_custom->'durationMinutes') = 'null' then
   v_duration_min := null;
  else
   if jsonb_typeof(p_custom->'durationMinutes') <> 'number'
      or (p_custom->>'durationMinutes') !~ '^\d{1,3}$' then
    raise exception 'invalid duration' using errcode='22023';
   end if;
   v_duration_min := (p_custom->>'durationMinutes')::int;
   if v_duration_min < 1 or v_duration_min > 240 then
    raise exception 'invalid duration' using errcode='22023';
   end if;
  end if;

  perform traps.bank_check_scope(null, v_sources, v_difficulty);
  perform traps.bank_check_saved_tags(v_saved_tags);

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
  if v_duration_min is not null then
   v_sec_dur_sec := v_duration_min * 60;
   v_deadline_at := v_now + make_interval(secs => v_sec_dur_sec);
  else
   v_sec_dur_sec := null;
   v_deadline_at := null;
  end if;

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
   'deadlineAt', v_deadline_at,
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
   v_student, p_profile, v_now, v_deadline_at,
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
 v_sec_dur_min := greatest(1, ceil((v_sec_duration_min::numeric * v_total) / v_target_total)::int);
 v_sec_dur_sec := v_sec_dur_min * 60;
 v_total_duration_sec := v_sec_dur_sec * v_section_count;

 for v_s in 0..(v_section_count - 1) loop
  v_cnt := v_base + case when v_s < v_rem then 1 else 0 end;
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

-- Update traps.save_mock_answer so untimed custom blocks (deadline_at is null) can save answers indefinitely.
create or replace function traps.save_mock_answer(
 p_session_id uuid,
 p_item_index int,
 p_selected_indices int[],
 p_confidence text,
 p_marked boolean default false,
 p_visited boolean default true
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_active_idx int;
 v_active_sec jsonb;
 v_start_idx int;
 v_end_idx int;
 v_sec_deadline timestamptz;
 v_item_id uuid;
 v_version_id uuid;
 v_choices int[];
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 select * into v_session from traps.mock_sessions ms where ms.id = p_session_id and ms.student_id = v_student for update;
 if not found then raise exception 'mock session not found' using errcode='55000'; end if;
 if v_session.abandoned_at is not null then raise exception 'mock already discarded' using errcode='55000'; end if;
 if v_session.submitted_at is not null then raise exception 'mock already submitted' using errcode='55000'; end if;
 if v_session.paused_at is not null then raise exception 'mock is paused' using errcode='55000'; end if;

 if p_item_index is null or p_item_index < 0 or p_item_index >= cardinality(v_session.item_ids) then
  raise exception 'item index out of range' using errcode='22023';
 end if;
 if p_confidence is not null and p_confidence not in ('sure','unsure','guess') then
  raise exception 'invalid confidence' using errcode='22023';
 end if;

 if jsonb_array_length(coalesce(v_session.sections, '[]'::jsonb)) > 0 then
  v_active_idx := greatest(0, least(coalesce(v_session.active_section_index, 0), jsonb_array_length(v_session.sections) - 1));
  v_active_sec := v_session.sections -> v_active_idx;
  if coalesce((v_active_sec->>'locked')::boolean, false) then
   raise exception 'section is locked' using errcode='55000';
  end if;

  v_start_idx := coalesce((v_active_sec->>'startIndex')::int, 0);
  v_end_idx := coalesce((v_active_sec->>'endIndex')::int, cardinality(v_session.item_ids));
  if p_item_index < v_start_idx then
   raise exception 'section is locked' using errcode='55000';
  end if;
  if p_item_index >= v_end_idx then
   raise exception 'section not open yet' using errcode='55000';
  end if;

  v_sec_deadline := (v_active_sec->>'deadlineAt')::timestamptz;
  if v_sec_deadline is not null and clock_timestamp() > v_sec_deadline + interval '15 seconds' then
   raise exception 'section deadline passed' using errcode='55000';
  end if;
 end if;

 if v_session.deadline_at is not null and clock_timestamp() > v_session.deadline_at + interval '15 seconds' then
  raise exception 'mock deadline passed' using errcode='55000';
 end if;

 v_item_id := v_session.item_ids[p_item_index + 1];
 v_version_id := v_session.version_ids[p_item_index + 1];
 select coalesce(array_agg(distinct i order by i), '{}'::int[]) into v_choices
 from unnest(coalesce(p_selected_indices, '{}'::int[])) c(i) where i is not null and i >= 0 and i < 12;

 insert into traps.mock_answers(session_id, item_index, item_id, version_id, selected_indices, confidence, marked, visited, updated_at)
 values (v_session.id, p_item_index, v_item_id, v_version_id, v_choices, p_confidence, coalesce(p_marked, false), coalesce(p_visited, true), clock_timestamp())
 on conflict (session_id, item_index) do update set
  selected_indices = excluded.selected_indices,
  confidence = excluded.confidence,
  marked = excluded.marked,
  visited = excluded.visited,
  updated_at = excluded.updated_at;

 return jsonb_build_object('ok', true, 'savedAt', clock_timestamp());
end;
$$;

-- Update traps.save_mock_answers so untimed custom blocks (deadline_at is null) can save batches indefinitely.
create or replace function traps.save_mock_answers(
 p_session_id uuid,
 p_answers jsonb
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_total int;
 v_len int;
 v_elem jsonb;
 v_opt jsonb;
 v_idx int;
 v_conf text;
 v_elapsed_num numeric;
 v_change_num numeric;
 v_now timestamptz;
 v_saved int;
 v_has_sections boolean := false;
 v_active_idx int;
 v_active_sec jsonb;
 v_start_idx int;
 v_end_idx int;
 v_sec_deadline timestamptz;
begin
 if gate.role_of() is distinct from 'student' then
  raise exception 'not permitted' using errcode='42501';
 end if;

 if p_answers is null or jsonb_typeof(p_answers) <> 'array' then
  raise exception 'invalid answers batch' using errcode='22023';
 end if;
 v_len := jsonb_array_length(p_answers);
 if v_len < 1 or v_len > 200 then
  raise exception 'invalid answers batch size' using errcode='22023';
 end if;

 v_student := gate.actor();
 select * into v_session
 from traps.mock_sessions ms
 where ms.id = p_session_id and ms.student_id = v_student
 for update;
 if not found then
  raise exception 'mock session not found' using errcode='55000';
 end if;
 if v_session.abandoned_at is not null then
  raise exception 'mock already discarded' using errcode='55000';
 end if;
 if v_session.submitted_at is not null then
  raise exception 'mock already submitted' using errcode='55000';
 end if;
 if v_session.paused_at is not null then
  raise exception 'mock is paused' using errcode='55000';
 end if;
 if v_session.deadline_at is not null and clock_timestamp() > v_session.deadline_at + interval '60 seconds' then
  raise exception 'mock deadline passed' using errcode='55000';
 end if;

 v_total := cardinality(v_session.item_ids);

 if jsonb_array_length(coalesce(v_session.sections, '[]'::jsonb)) > 0 then
  v_has_sections := true;
  v_active_idx := greatest(0, least(coalesce(v_session.active_section_index, 0), jsonb_array_length(v_session.sections) - 1));
  v_active_sec := v_session.sections -> v_active_idx;
  if coalesce((v_active_sec->>'locked')::boolean, false) then
   raise exception 'section is locked' using errcode='55000';
  end if;
  v_start_idx := coalesce((v_active_sec->>'startIndex')::int, 0);
  v_end_idx := coalesce((v_active_sec->>'endIndex')::int, v_total);
  v_sec_deadline := (v_active_sec->>'deadlineAt')::timestamptz;
  if v_sec_deadline is not null and clock_timestamp() > v_sec_deadline + interval '15 seconds' then
   raise exception 'section deadline passed' using errcode='55000';
  end if;
 end if;

 for v_elem in select elem from jsonb_array_elements(p_answers) as e(elem) loop
  if v_elem is null or jsonb_typeof(v_elem) <> 'object' then
   raise exception 'invalid answer entry' using errcode='22023';
  end if;

  if v_elem->'itemIndex' is null
     or jsonb_typeof(v_elem->'itemIndex') <> 'number'
     or (v_elem->>'itemIndex') !~ '^\d{1,6}$' then
   raise exception 'item index out of range' using errcode='22023';
  end if;
  v_idx := (v_elem->>'itemIndex')::int;
  if v_idx < 0 or v_idx >= v_total then
   raise exception 'item index out of range' using errcode='22023';
  end if;

  if v_elem->'confidence' is not null and jsonb_typeof(v_elem->'confidence') <> 'null' then
   if jsonb_typeof(v_elem->'confidence') <> 'string' then
    raise exception 'invalid confidence' using errcode='22023';
   end if;
   v_conf := v_elem->>'confidence';
   if v_conf not in ('sure','unsure','guess') then
    raise exception 'invalid confidence' using errcode='22023';
   end if;
  end if;

  if v_elem->'selectedIndices' is null
     or jsonb_typeof(v_elem->'selectedIndices') <> 'array'
     or jsonb_array_length(v_elem->'selectedIndices') > 12 then
   raise exception 'invalid selected indices' using errcode='22023';
  end if;
  for v_opt in select opt from jsonb_array_elements(v_elem->'selectedIndices') as o(opt) loop
   if v_opt is null
      or jsonb_typeof(v_opt) <> 'number'
      or (v_opt #>> '{}') !~ '^\d{1,2}$'
      or (v_opt #>> '{}')::int < 0
      or (v_opt #>> '{}')::int >= 12 then
    raise exception 'invalid selected indices' using errcode='22023';
   end if;
  end loop;

  if v_elem ? 'initialSelectedIndices' and jsonb_typeof(v_elem->'initialSelectedIndices') <> 'null' then
   if jsonb_typeof(v_elem->'initialSelectedIndices') <> 'array'
      or jsonb_array_length(v_elem->'initialSelectedIndices') > 12 then
    raise exception 'invalid initial selected indices' using errcode='22023';
   end if;
   for v_opt in select opt from jsonb_array_elements(v_elem->'initialSelectedIndices') as o(opt) loop
    if v_opt is null
       or jsonb_typeof(v_opt) <> 'number'
       or (v_opt #>> '{}') !~ '^\d{1,2}$'
       or (v_opt #>> '{}')::int < 0
       or (v_opt #>> '{}')::int >= 12 then
     raise exception 'invalid initial selected indices' using errcode='22023';
    end if;
   end loop;
  end if;

  if v_elem ? 'changeCount' and jsonb_typeof(v_elem->'changeCount') <> 'null' then
   if jsonb_typeof(v_elem->'changeCount') <> 'number' then
    raise exception 'invalid change_count' using errcode='22023';
   end if;
   v_change_num := (v_elem->>'changeCount')::numeric;
   if v_change_num < 0 or v_change_num <> trunc(v_change_num) then
    raise exception 'invalid change_count' using errcode='22023';
   end if;
  end if;

  if v_elem->'marked' is null or jsonb_typeof(v_elem->'marked') <> 'boolean' then
   raise exception 'invalid marked flag' using errcode='22023';
  end if;
  if v_elem->'visited' is null or jsonb_typeof(v_elem->'visited') <> 'boolean' then
   raise exception 'invalid visited flag' using errcode='22023';
  end if;

  if v_elem ? 'elapsedMs' and jsonb_typeof(v_elem->'elapsedMs') <> 'null' then
   if jsonb_typeof(v_elem->'elapsedMs') <> 'number' then
    raise exception 'invalid elapsed_ms' using errcode='22023';
   end if;
   v_elapsed_num := (v_elem->>'elapsedMs')::numeric;
   if v_elapsed_num < 0 then
    raise exception 'invalid elapsed_ms' using errcode='22023';
   end if;
  end if;

  if v_has_sections then
   if v_idx < v_start_idx then
    raise exception 'section is locked' using errcode='55000';
   end if;
   if v_idx >= v_end_idx then
    raise exception 'section not open yet' using errcode='55000';
   end if;
  end if;
 end loop;

 v_now := clock_timestamp();

 with parsed as (
  select
   e.ord,
   (e.elem->>'itemIndex')::int as item_index,
   coalesce((
    select array_agg(distinct (x.val)::int order by (x.val)::int)
    from jsonb_array_elements_text(e.elem->'selectedIndices') as x(val)
   ), '{}'::int[]) as selected_indices,
   case
    when not (e.elem ? 'initialSelectedIndices') or jsonb_typeof(e.elem->'initialSelectedIndices') = 'null' then null::int[]
    else nullif(coalesce((
     select array_agg(distinct (x.val)::int order by (x.val)::int)
     from jsonb_array_elements_text(e.elem->'initialSelectedIndices') as x(val)
    ), '{}'::int[]), '{}'::int[])
   end as initial_selected_indices,
   case
    when not (e.elem ? 'changeCount') or jsonb_typeof(e.elem->'changeCount') = 'null' then null::int
    else least(1000, greatest(0, (e.elem->>'changeCount')::int))
   end as change_count,
   case
    when e.elem->'confidence' is null or jsonb_typeof(e.elem->'confidence') = 'null' then null
    else e.elem->>'confidence'
   end as confidence,
   (e.elem->>'marked')::boolean as marked,
   (e.elem->>'visited')::boolean as visited,
   case
    when not (e.elem ? 'elapsedMs') or jsonb_typeof(e.elem->'elapsedMs') = 'null' then null::int
    else least(600000, greatest(0, round((e.elem->>'elapsedMs')::numeric)::int))
   end as elapsed_ms
  from jsonb_array_elements(p_answers) with ordinality as e(elem, ord)
 ),
 first_initial as (
  select distinct on (item_index)
   item_index,
   coalesce(initial_selected_indices, nullif(selected_indices, '{}'::int[])) as initial_selected_indices
  from parsed
  where initial_selected_indices is not null or cardinality(selected_indices) > 0
  order by item_index, ord asc
 ),
 max_changes as (
  select
   item_index,
   max(change_count) as max_change_count
  from parsed
  group by item_index
 ),
 deduped as (
  select distinct on (p.item_index)
   p.item_index,
   p.selected_indices,
   fi.initial_selected_indices,
   mc.max_change_count as change_count,
   p.confidence,
   p.marked,
   p.visited,
   p.elapsed_ms
  from parsed p
  left join first_initial fi on fi.item_index = p.item_index
  left join max_changes mc on mc.item_index = p.item_index
  order by p.item_index, p.ord desc
 )
 insert into traps.mock_answers(
  session_id, item_index, item_id, version_id,
  selected_indices, initial_selected_indices, change_count,
  confidence, marked, visited, elapsed_ms, updated_at
 )
 select
  v_session.id,
  d.item_index,
  v_session.item_ids[d.item_index + 1],
  v_session.version_ids[d.item_index + 1],
  d.selected_indices,
  case when traps.question_selection_kind(v.body) = 'single'
   then coalesce(d.initial_selected_indices, nullif(d.selected_indices, '{}'::int[]))
  end,
  coalesce(d.change_count, 0),
  d.confidence,
  d.marked,
  d.visited,
  d.elapsed_ms,
  v_now
 from deduped d
 join gate.versions v on v.id = v_session.version_ids[d.item_index + 1]
 on conflict (session_id, item_index) do update set
  selected_indices = excluded.selected_indices,
  initial_selected_indices = case
   when traps.mock_answers.initial_selected_indices is not null
        and cardinality(traps.mock_answers.initial_selected_indices) > 0
     then traps.mock_answers.initial_selected_indices
   when excluded.initial_selected_indices is not null
        and cardinality(excluded.initial_selected_indices) > 0
     then excluded.initial_selected_indices
   else null
  end,
  change_count = least(
   1000,
   greatest(
    traps.mock_answers.change_count,
    excluded.change_count,
    case
     when excluded.change_count = 0
          and cardinality(traps.mock_answers.selected_indices) > 0
          and cardinality(excluded.selected_indices) > 0
          and excluded.selected_indices <> traps.mock_answers.selected_indices
       then traps.mock_answers.change_count + 1
     else 0
    end
   )
  ),
  confidence = excluded.confidence,
  marked = excluded.marked,
  visited = excluded.visited,
  elapsed_ms = case
   when excluded.elapsed_ms is null then traps.mock_answers.elapsed_ms
   else least(600000, greatest(coalesce(traps.mock_answers.elapsed_ms, 0), excluded.elapsed_ms))
  end,
  updated_at = excluded.updated_at;

 get diagnostics v_saved = row_count;
 return jsonb_build_object('ok', true, 'savedCount', v_saved, 'savedAt', v_now);
end;
$$;

-- Update traps.pause_mock and traps.resume_mock so untimed custom blocks (deadline_at is null)
-- can be suspended and resumed cleanly without requiring or fabricating a deadline.
create or replace function traps.pause_mock(p_session_id uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_prev_active int;
 v_sections jsonb;
 v_count int;
 v_active_idx int;
 v_effective_deadline timestamptz;
 v_now timestamptz;
 v_remaining_ms bigint;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();

 select * into v_session
 from traps.mock_sessions ms
 where ms.id = p_session_id and ms.student_id = v_student
 for update;
 if not found then raise exception 'mock session not found' using errcode='55000'; end if;
 if v_session.abandoned_at is not null then raise exception 'mock already discarded' using errcode='55000'; end if;
 if v_session.submitted_at is not null then raise exception 'mock already submitted' using errcode='55000'; end if;
 if v_session.paused_at is not null then
  return traps.mock_session_payload(v_session);
 end if;

 v_prev_active := greatest(0, coalesce(v_session.active_section_index, 0));
 v_session := traps.sync_mock_session(v_session.id);
 if v_session.submitted_at is not null then
  raise exception 'mock deadline passed' using errcode='55000';
 end if;
 if greatest(0, coalesce(v_session.active_section_index, 0)) <> v_prev_active then
  raise exception 'section deadline passed' using errcode='55000';
 end if;

 v_now := clock_timestamp();
 v_sections := coalesce(v_session.sections, '[]'::jsonb);
 v_count := jsonb_array_length(v_sections);
 if v_count > 0 then
  v_active_idx := greatest(0, least(coalesce(v_session.active_section_index, 0), v_count - 1));
  v_effective_deadline := coalesce((v_sections -> v_active_idx ->> 'deadlineAt')::timestamptz, v_session.deadline_at);
 else
  v_effective_deadline := v_session.deadline_at;
 end if;

 if v_effective_deadline is not null then
  v_remaining_ms := floor(extract(epoch from (v_effective_deadline - v_now)) * 1000)::bigint;
  if v_remaining_ms <= 0 then
   if v_count > 1 then
    raise exception 'section deadline passed' using errcode='55000';
   end if;
   raise exception 'mock deadline passed' using errcode='55000';
  end if;
 else
  v_remaining_ms := null;
 end if;

 update traps.mock_sessions
 set paused_at = v_now,
     paused_remaining_ms = v_remaining_ms
 where id = v_session.id
 returning * into v_session;

 return traps.mock_session_payload(v_session);
end;
$$;

create or replace function traps.resume_mock(p_session_id uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_now timestamptz;
 v_remaining_ms bigint;
 v_sections jsonb;
 v_count int;
 v_active_idx int;
 v_active_sec jsonb;
 v_new_sec_deadline timestamptz;
 v_future_sec int := 0;
 v_s int;
 v_new_session_deadline timestamptz;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();

 select * into v_session
 from traps.mock_sessions ms
 where ms.id = p_session_id and ms.student_id = v_student
 for update;
 if not found then raise exception 'mock session not found' using errcode='55000'; end if;
 if v_session.abandoned_at is not null then raise exception 'mock already discarded' using errcode='55000'; end if;
 if v_session.submitted_at is not null then raise exception 'mock already submitted' using errcode='55000'; end if;

 if v_session.paused_at is null then
  v_session := traps.sync_mock_session(v_session.id);
  if v_session.submitted_at is not null then
   raise exception 'mock deadline passed' using errcode='55000';
  end if;
  return traps.mock_session_payload(v_session);
 end if;

 -- Untimed custom block: clear paused_at without setting any deadline.
 if v_session.deadline_at is null then
  update traps.mock_sessions
  set paused_at = null,
      paused_remaining_ms = null
  where id = v_session.id
  returning * into v_session;

  return traps.mock_session_payload(v_session);
 end if;

 v_now := clock_timestamp();
 v_remaining_ms := greatest(1::bigint, coalesce(v_session.paused_remaining_ms, 0));
 v_new_sec_deadline := v_now + ((v_remaining_ms::numeric / 1000.0) * interval '1 second');

 v_sections := coalesce(v_session.sections, '[]'::jsonb);
 v_count := jsonb_array_length(v_sections);
 if v_count > 0 then
  v_active_idx := greatest(0, least(coalesce(v_session.active_section_index, 0), v_count - 1));
  v_active_sec := v_sections -> v_active_idx;
  v_sections := jsonb_set(
   v_sections,
   array[v_active_idx::text],
   v_active_sec || jsonb_build_object('deadlineAt', v_new_sec_deadline)
  );
  if v_active_idx + 1 < v_count then
   for v_s in (v_active_idx + 1)..(v_count - 1) loop
    v_future_sec := v_future_sec + greatest(60, coalesce(((v_sections -> v_s)->>'durationSeconds')::int, 60));
   end loop;
  end if;
  v_new_session_deadline := v_new_sec_deadline + make_interval(secs => v_future_sec);
 else
  v_new_session_deadline := v_new_sec_deadline;
 end if;

 update traps.mock_sessions
 set sections = v_sections,
     deadline_at = v_new_session_deadline,
     paused_at = null,
     paused_remaining_ms = null
 where id = v_session.id
 returning * into v_session;

 return traps.mock_session_payload(v_session);
end;
$$;

commit;
