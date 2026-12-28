begin;

-- Server-backed suspend, resume, and discard for timed mocks and custom blocks:
-- * Adds paused_at, paused_remaining_ms, and abandoned_at to traps.mock_sessions.
-- * Updates traps.sync_mock_session so paused or discarded sessions never expire or auto-submit.
-- * Updates traps.active_mock, traps.start_mock, and traps.recent_mocks to exclude abandoned sessions.
-- * Updates traps.save_mock_answer, traps.save_mock_answers, traps.advance_mock_section, and
--   traps.submit_mock to reject paused/discarded mutations and exclude abandoned runs from past misses.
-- * Adds traps.pause_mock, traps.resume_mock, and traps.discard_mock RPCs with FOR UPDATE locking.

alter table traps.mock_sessions
 add column if not exists paused_at timestamptz,
 add column if not exists paused_remaining_ms bigint check (paused_remaining_ms is null or paused_remaining_ms >= 0),
 add column if not exists abandoned_at timestamptz;

-- 1. Extend traps.mock_session_payload (preserving answer-change and timing fields from 202612270101)
--    to include pausedAt and pausedRemainingMs without ever exposing answer keys.
create or replace function traps.mock_session_payload(p_session traps.mock_sessions) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_items jsonb;
 v_active_idx int;
 v_active_sec jsonb;
 v_active_start int := 0;
 v_active_end int := 0;
 v_last_visited int;
begin
 v_active_idx := greatest(0, coalesce(p_session.active_section_index, 0));
 if jsonb_array_length(coalesce(p_session.sections, '[]'::jsonb)) > 0 then
  v_active_idx := least(v_active_idx, jsonb_array_length(p_session.sections) - 1);
  v_active_sec := p_session.sections -> v_active_idx;
  v_active_start := coalesce((v_active_sec->>'startIndex')::int, 0);
  v_active_end := coalesce((v_active_sec->>'endIndex')::int, cardinality(p_session.item_ids));
 else
  v_active_start := 0;
  v_active_end := cardinality(p_session.item_ids);
 end if;

 select ma.item_index into v_last_visited
 from traps.mock_answers ma
 where ma.session_id = p_session.id
   and ma.visited = true
   and ma.item_index >= v_active_start
   and ma.item_index < v_active_end
 order by ma.updated_at desc, ma.item_index asc
 limit 1;

 if v_last_visited is null then
  v_last_visited := v_active_start;
 end if;

 select coalesce(jsonb_agg(
  jsonb_build_object(
   'itemIndex', (u.ord - 1)::int,
   'itemId', u.item_id,
   'versionId', u.version_id,
   'subject', c.subject,
   'selectionKind', traps.question_selection_kind(v.body),
   'stem', v.body->>'stem',
   'options', (select jsonb_agg(o.opt->'text' order by o.ord)
     from jsonb_array_elements(v.body->'options') with ordinality as o(opt, ord)),
   'selectedIndices', coalesce(ma.selected_indices, '{}'::int[]),
   'initialSelectedIndices', case
     when ma.initial_selected_indices is not null and cardinality(ma.initial_selected_indices) > 0
       then to_jsonb(ma.initial_selected_indices)
     else null
   end,
   'changeCount', coalesce(ma.change_count, 0),
   'confidence', ma.confidence,
   'marked', coalesce(ma.marked, false),
   'visited', coalesce(ma.visited, (u.ord - 1)::int = v_active_start),
   'elapsedMs', ma.elapsed_ms
  ) order by u.ord
 ), '[]'::jsonb)
 into v_items
 from unnest(p_session.item_ids, p_session.version_ids) with ordinality as u(item_id, version_id, ord)
 join gate.versions v on v.id = u.version_id
 left join traps.concepts c on c.concept_id = v.body->>'conceptId'
 left join traps.mock_answers ma on ma.session_id = p_session.id and ma.item_index = (u.ord - 1)::int;

 return jsonb_build_object(
  'sessionId', p_session.id,
  'profileId', p_session.profile_id,
  'startedAt', p_session.started_at,
  'deadlineAt', p_session.deadline_at,
  'serverNow', clock_timestamp(),
  'pausedAt', p_session.paused_at,
  'pausedRemainingMs', p_session.paused_remaining_ms,
  'totalItems', cardinality(p_session.item_ids),
  'activeSectionIndex', v_active_idx,
  'lastVisitedIndex', v_last_visited,
  'sections', p_session.sections,
  'items', v_items,
  'customBlock', p_session.custom_config
 );
end;
$$;

-- 2. Update traps.sync_mock_session so paused or discarded sessions do not expire or auto-submit.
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
  if v_now >= v_session.deadline_at then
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
   if v_now >= v_session.deadline_at then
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

-- 3. Update traps.active_mock to exclude abandoned sessions.
create or replace function traps.active_mock() returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();

 select * into v_session
 from traps.mock_sessions ms
 where ms.student_id = v_student
   and ms.submitted_at is null
   and ms.abandoned_at is null
 order by ms.started_at desc
 limit 1;

 if v_session.id is null then
  return null;
 end if;

 v_session := traps.sync_mock_session(v_session.id);
 if v_session.submitted_at is not null or v_session.abandoned_at is not null then
  return null;
 end if;

 return traps.mock_session_payload(v_session);
end;
$$;

-- 4. Update traps.start_mock (preserving bounded lateral + savedTags from 202612270200)
--    to ignore abandoned sessions when checking for an active mock in progress.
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

-- 5. Guard save_mock_answer, save_mock_answers, advance_mock_section, and submit_mock
--    against paused or discarded sessions.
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

 if clock_timestamp() > v_session.deadline_at + interval '15 seconds' then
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
 if clock_timestamp() > v_session.deadline_at + interval '60 seconds' then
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

create or replace function traps.advance_mock_section(
 p_session_id uuid,
 p_expected_section int default null
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_sections jsonb;
 v_count int;
 v_active int;
 v_next int;
 v_now timestamptz := clock_timestamp();
 v_cur_sec jsonb;
 v_next_sec jsonb;
 v_next_dur int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 select * into v_session from traps.mock_sessions ms where ms.id = p_session_id and ms.student_id = v_student for update;
 if not found then raise exception 'mock session not found' using errcode='55000'; end if;
 if v_session.abandoned_at is not null then raise exception 'mock already discarded' using errcode='55000'; end if;
 if v_session.submitted_at is not null then raise exception 'mock already submitted' using errcode='55000'; end if;
 if v_session.paused_at is not null then raise exception 'mock is paused' using errcode='55000'; end if;

 v_sections := coalesce(v_session.sections, '[]'::jsonb);
 v_count := jsonb_array_length(v_sections);
 v_active := greatest(0, coalesce(v_session.active_section_index, 0));

 if p_expected_section is not null and v_active <> p_expected_section then
  return traps.mock_session_payload(v_session);
 end if;

 if v_count = 0 or v_active >= v_count - 1 then
  raise exception 'no next section' using errcode='55000';
 end if;

 v_cur_sec := v_sections -> v_active;
 v_next := v_active + 1;
 v_next_sec := v_sections -> v_next;
 v_next_dur := greatest(60, coalesce((v_next_sec->>'durationSeconds')::int, 60));

 v_sections := jsonb_set(
  v_sections,
  array[v_active::text],
  v_cur_sec || jsonb_build_object('locked', true, 'lockedAt', v_now)
 );
 v_sections := jsonb_set(
  v_sections,
  array[v_next::text],
  v_next_sec || jsonb_build_object(
   'startedAt', v_now,
   'deadlineAt', v_now + make_interval(secs => v_next_dur),
   'locked', false,
   'lockedAt', null
  )
 );

 update traps.mock_sessions
 set sections = v_sections, active_section_index = v_next
 where id = v_session.id
 returning * into v_session;

 return traps.mock_session_payload(v_session);
end;
$$;

create or replace function traps.submit_mock(p_session_id uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_mark_right numeric;
 v_mark_wrong numeric;
 v_mark_flip numeric;
 v_break_even numeric;
 v_target_sec int;
 v_target_ms int;
 v_rushed_ms constant int := 20000;
 v_result jsonb;
 v_now timestamptz := clock_timestamp();
 v_locked_sections jsonb;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 select * into v_session from traps.mock_sessions ms where ms.id = p_session_id and ms.student_id = v_student for update;
 if not found then raise exception 'mock session not found' using errcode='55000'; end if;
 if v_session.abandoned_at is not null then raise exception 'mock already discarded' using errcode='55000'; end if;
 if v_session.submitted_at is not null and v_session.result is not null then
  return v_session.result;
 end if;

 if v_session.profile_id = 'neet-pg' then
  v_mark_right := 4; v_mark_wrong := -1; v_break_even := 20.0; v_target_sec := 63;
 else
  v_mark_right := 1; v_mark_wrong := -1.0 / 3.0; v_break_even := 25.0; v_target_sec := 54;
 end if;
 v_mark_flip := v_mark_right - v_mark_wrong;
 v_target_ms := v_target_sec * 1000;

 with sections_meta as (
  select
   (sec->>'index')::int as sec_index,
   coalesce(sec->>'label', 'Section ' || (((sec->>'index')::int) + 1)) as sec_label,
   (sec->>'startIndex')::int as start_index,
   (sec->>'endIndex')::int as end_index,
   (sec->>'durationSeconds')::int as allotted_seconds
  from jsonb_array_elements(coalesce(v_session.sections, '[]'::jsonb)) as sec
 ),
 graded as (
  select
   (u.ord - 1)::int as item_index,
   u.item_id,
   u.version_id,
   coalesce((
    select sm.sec_index
    from sections_meta sm
    where (u.ord - 1)::int >= sm.start_index and (u.ord - 1)::int < sm.end_index
    limit 1
   ), 0) as section_index,
   v.body->>'conceptId' as concept_id,
   coalesce(c.title, v.body->>'title', v.body->>'conceptId') as title,
   coalesce(c.subject, 'General') as subject,
   coalesce(ma.selected_indices, '{}'::int[]) as selected_indices,
   case
    when ma.initial_selected_indices is not null and cardinality(ma.initial_selected_indices) > 0
      then ma.initial_selected_indices
    else null
   end as initial_selected_indices,
   coalesce(ma.change_count, 0) as change_count,
   ma.confidence,
   ma.elapsed_ms,
   traps.question_answer_indices(v.body) as key_indices,
   cardinality(coalesce(ma.selected_indices, '{}'::int[])) > 0 as is_answered,
   (cardinality(coalesce(ma.selected_indices, '{}'::int[])) > 0
     and coalesce(ma.selected_indices, '{}'::int[]) = traps.question_answer_indices(v.body)) as is_correct,
   (ma.initial_selected_indices is not null
     and cardinality(ma.initial_selected_indices) > 0
     and ma.initial_selected_indices = traps.question_answer_indices(v.body)) as initial_is_correct
  from unnest(v_session.item_ids, v_session.version_ids) with ordinality as u(item_id, version_id, ord)
  join gate.versions v on v.id = u.version_id
  left join traps.concepts c on c.concept_id = v.body->>'conceptId'
  left join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int
 ),
 totals as (
  select
   count(*)::int as total_items,
   count(*) filter (where is_answered)::int as answered,
   count(*) filter (where is_correct)::int as correct,
   count(*) filter (where is_answered and not is_correct)::int as wrong,
   count(*) filter (where not is_answered)::int as skipped,
   count(*) filter (where elapsed_ms is not null)::int as measured_count,
   sum(elapsed_ms)::bigint as total_elapsed_ms,
   count(*) filter (where elapsed_ms is not null and elapsed_ms > v_target_ms)::int as overtime_count,
   count(*) filter (where elapsed_ms is not null and elapsed_ms < v_rushed_ms and is_answered and not is_correct)::int as rushed_wrong_count,
   count(*) filter (where is_answered and initial_selected_indices is not null)::int as tracked_change_count,
   count(*) filter (where is_answered and initial_selected_indices is not null and selected_indices <> initial_selected_indices and initial_is_correct and not is_correct)::int as right_to_wrong,
   count(*) filter (where is_answered and initial_selected_indices is not null and selected_indices <> initial_selected_indices and not initial_is_correct and is_correct)::int as wrong_to_right,
   count(*) filter (where is_answered and initial_selected_indices is not null and selected_indices <> initial_selected_indices and not initial_is_correct and not is_correct)::int as wrong_to_wrong
  from graded
 ),
 conf_rows as (
  select
   coalesce(confidence, 'unmarked') as conf,
   count(*) filter (where is_correct)::int as r_cnt,
   count(*) filter (where is_answered and not is_correct)::int as w_cnt
  from graded
  where is_answered
  group by coalesce(confidence, 'unmarked')
 ),
 section_timing as (
  select
   sm.sec_index,
   sm.sec_label,
   sm.allotted_seconds,
   count(g.item_index)::int as total_items,
   count(g.item_index) filter (where g.is_answered)::int as answered,
   count(g.item_index) filter (where g.elapsed_ms is not null)::int as measured_count,
   sum(g.elapsed_ms)::bigint as elapsed_ms,
   count(g.item_index) filter (where g.elapsed_ms is not null and g.elapsed_ms > v_target_ms)::int as overtime_count,
   count(g.item_index) filter (where g.elapsed_ms is not null and g.elapsed_ms < v_rushed_ms and g.is_answered and not g.is_correct)::int as rushed_wrong_count
  from sections_meta sm
  left join graded g on g.section_index = sm.sec_index
  group by sm.sec_index, sm.sec_label, sm.allotted_seconds
  order by sm.sec_index
 ),
 past_misses as (
  select ms.id as sid, (elem->>'conceptId') as concept_id, (elem->>'title') as title, (elem->>'subject') as subject
  from traps.mock_sessions ms,
   lateral jsonb_array_elements(coalesce(ms.result->'missedConcepts', '[]'::jsonb)) elem
  where ms.student_id = v_student
    and ms.submitted_at is not null
    and ms.abandoned_at is null
    and ms.id <> v_session.id
  union all
  select distinct v_session.id, g.concept_id, g.title, g.subject
  from graded g where g.is_answered and not g.is_correct and g.concept_id is not null
 ),
 recurring as (
  select concept_id, max(title) as title, max(subject) as subject, count(distinct sid)::int as mocks_missed
  from past_misses
  group by concept_id
  having count(distinct sid) >= 2
  order by mocks_missed desc, max(title)
  limit 10
 )
 select jsonb_build_object(
  'sessionId', v_session.id,
  'profileId', v_session.profile_id,
  'customBlock', v_session.custom_config,
  'submittedAt', v_now,
  'totalItems', t.total_items,
  'answered', t.answered,
  'correct', t.correct,
  'wrong', t.wrong,
  'skipped', t.skipped,
  'score', round((t.correct * v_mark_right + t.wrong * v_mark_wrong)::numeric, 2),
  'maxScore', round((t.total_items * v_mark_right)::numeric, 2),
  'markCorrect', v_mark_right,
  'markWrong', round(v_mark_wrong::numeric, 2),
  'timing', jsonb_build_object(
   'measuredCount', t.measured_count,
   'totalElapsedMs', case when t.measured_count > 0 then t.total_elapsed_ms else null end,
   'avgSecPerQuestion', case when t.measured_count > 0 then round((t.total_elapsed_ms::numeric / t.measured_count::numeric) / 1000.0, 1) else null end,
   'targetSecPerQuestion', v_target_sec,
   'overtimeCount', t.overtime_count,
   'rushedWrongCount', t.rushed_wrong_count,
   'bySection', coalesce((
    select jsonb_agg(jsonb_build_object(
     'index', st.sec_index,
     'label', st.sec_label,
     'totalItems', st.total_items,
     'answered', st.answered,
     'measuredCount', st.measured_count,
     'elapsedMs', case when st.measured_count > 0 then st.elapsed_ms else null end,
     'allottedSeconds', st.allotted_seconds,
     'avgSecPerQuestion', case when st.measured_count > 0 then round((st.elapsed_ms::numeric / st.measured_count::numeric) / 1000.0, 1) else null end,
     'overtimeCount', st.overtime_count,
     'rushedWrongCount', st.rushed_wrong_count
    ) order by st.sec_index)
    from section_timing st
   ), '[]'::jsonb)
  ),
  'answerChanges', jsonb_build_object(
   'trackedCount', t.tracked_change_count,
   'totalChanged', (t.right_to_wrong + t.wrong_to_right + t.wrong_to_wrong),
   'rightToWrong', t.right_to_wrong,
   'wrongToRight', t.wrong_to_right,
   'wrongToWrong', t.wrong_to_wrong,
   'rightToWrongMarks', round((-t.right_to_wrong * v_mark_flip)::numeric, 2),
   'wrongToRightMarks', round((t.wrong_to_right * v_mark_flip)::numeric, 2),
   'netMarks', round(((t.wrong_to_right - t.right_to_wrong) * v_mark_flip)::numeric, 2)
  ),
  'byConfidence', jsonb_build_object(
   'sure', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'sure'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0)),
   'unsure', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'unsure'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0)),
   'guess', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'guess'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0)),
   'unmarked', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'unmarked'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0))
  ),
  'confidentMisses', jsonb_build_object(
   'count', (select count(*)::int from graded where is_answered and not is_correct and confidence = 'sure'),
   'marksLost', round(((select count(*) from graded where is_answered and not is_correct and confidence = 'sure') * abs(v_mark_wrong))::numeric, 2),
   'items', coalesce((select jsonb_agg(jsonb_build_object('itemId', item_id, 'conceptId', concept_id, 'title', title, 'subject', subject) order by item_index)
     from graded where is_answered and not is_correct and confidence = 'sure'), '[]'::jsonb)
  ),
  'guessAccuracy', (
   select jsonb_build_object(
    'answered', count(*)::int,
    'correct', count(*) filter (where is_correct)::int,
    'rate', case when count(*) > 0 then round((count(*) filter (where is_correct)::numeric / count(*)::numeric) * 100, 1) else null end,
    'breakEvenRate', v_break_even
   )
   from graded where is_answered and confidence = 'guess'
  ),
  'recurringTopics', coalesce((select jsonb_agg(jsonb_build_object('conceptId', concept_id, 'title', title, 'subject', subject, 'mocksMissed', mocks_missed)) from recurring), '[]'::jsonb),
  'missedConcepts', coalesce((select jsonb_agg(distinct jsonb_build_object('conceptId', concept_id, 'title', title, 'subject', subject)) from graded where is_answered and not is_correct and concept_id is not null), '[]'::jsonb),
  'bySubject', coalesce((select jsonb_agg(jsonb_build_object(
   'subject', s.subject,
   'total', s.total,
   'correct', s.correct,
   'wrong', s.wrong,
   'skipped', s.skipped,
   'measuredCount', s.measured_count,
   'avgSecPerQuestion', case when s.measured_count > 0 then round((s.total_elapsed_ms::numeric / s.measured_count::numeric) / 1000.0, 1) else null end,
   'overtimeCount', s.overtime_count
  ) order by s.subject) from (
   select
    subject,
    count(*)::int as total,
    count(*) filter (where is_correct)::int as correct,
    count(*) filter (where is_answered and not is_correct)::int as wrong,
    count(*) filter (where not is_answered)::int as skipped,
    count(*) filter (where elapsed_ms is not null)::int as measured_count,
    sum(elapsed_ms)::bigint as total_elapsed_ms,
    count(*) filter (where elapsed_ms is not null and elapsed_ms > v_target_ms)::int as overtime_count
   from graded group by subject
  ) s), '[]'::jsonb)
 )
 into v_result
 from totals t;

 select coalesce(jsonb_agg(
  sec || jsonb_build_object(
   'locked', true,
   'lockedAt', coalesce(sec->'lockedAt', to_jsonb(v_now))
  ) order by ord
 ), '[]'::jsonb)
 into v_locked_sections
 from jsonb_array_elements(coalesce(v_session.sections, '[]'::jsonb)) with ordinality as s(sec, ord);

 update traps.mock_sessions
 set submitted_at = v_now,
     paused_at = null,
     paused_remaining_ms = null,
     result = v_result,
     sections = v_locked_sections
 where id = v_session.id;

 return v_result;
end;
$$;

-- 6. Exclude abandoned sessions from traps.recent_mocks.
create or replace function traps.recent_mocks(p_limit int default 10) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 return coalesce((
  select jsonb_agg(jsonb_build_object(
   'sessionId', ms.id,
   'profileId', ms.profile_id,
   'customBlock', ms.custom_config,
   'startedAt', ms.started_at,
   'submittedAt', ms.submitted_at,
   'score', ms.result->'score',
   'maxScore', ms.result->'maxScore',
   'correct', ms.result->'correct',
   'wrong', ms.result->'wrong',
   'skipped', ms.result->'skipped',
   'totalItems', ms.result->'totalItems'
  ) order by ms.submitted_at desc)
  from (
   select * from traps.mock_sessions
   where student_id = gate.actor()
     and submitted_at is not null
     and abandoned_at is null
   order by submitted_at desc
   limit least(greatest(coalesce(p_limit, 10), 1), 20)
  ) ms
 ), '[]'::jsonb);
end;
$$;

-- 7. Server-authoritative pause: syncs expired sections first, computes remaining ms from
--    clock_timestamp(), locks the session in a paused state, and returns key-free payload.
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

 v_remaining_ms := floor(extract(epoch from (v_effective_deadline - v_now)) * 1000)::bigint;
 if v_remaining_ms <= 0 then
  if v_count > 1 then
   raise exception 'section deadline passed' using errcode='55000';
  end if;
  raise exception 'mock deadline passed' using errcode='55000';
 end if;

 update traps.mock_sessions
 set paused_at = v_now,
     paused_remaining_ms = v_remaining_ms
 where id = v_session.id
 returning * into v_session;

 return traps.mock_session_payload(v_session);
end;
$$;

-- 8. Server-authoritative resume: shifts active section deadlineAt and session deadline_at
--    forward from clock_timestamp() by paused_remaining_ms (+ future sections) and clears paused_at.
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

-- 9. Discard an active or paused session (by explicit sessionId or latest open session when null)
--    without creating a Recent mocks or MockScoreTrend entry.
create or replace function traps.discard_mock(p_session_id uuid default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_now timestamptz := clock_timestamp();
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();

 if p_session_id is not null then
  select * into v_session
  from traps.mock_sessions ms
  where ms.id = p_session_id and ms.student_id = v_student
  for update;
  if not found then raise exception 'mock session not found' using errcode='55000'; end if;
  if v_session.submitted_at is not null then raise exception 'mock already submitted' using errcode='55000'; end if;
  if v_session.abandoned_at is not null then
   return jsonb_build_object('discarded', true, 'sessionId', v_session.id);
  end if;
 else
  select * into v_session
  from traps.mock_sessions ms
  where ms.student_id = v_student
    and ms.submitted_at is null
    and ms.abandoned_at is null
  order by ms.started_at desc
  limit 1
  for update;
  if not found then
   return jsonb_build_object('discarded', false, 'sessionId', null);
  end if;
 end if;

 update traps.mock_sessions
 set abandoned_at = v_now,
     paused_at = null,
     paused_remaining_ms = null
 where id = v_session.id;

 return jsonb_build_object('discarded', true, 'sessionId', v_session.id);
end;
$$;

revoke all on function
 traps.pause_mock(uuid),
 traps.resume_mock(uuid),
 traps.discard_mock(uuid)
from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student, recall_auth_runtime;

grant execute on function
 traps.pause_mock(uuid),
 traps.resume_mock(uuid),
 traps.discard_mock(uuid)
to recall_web;

commit;
