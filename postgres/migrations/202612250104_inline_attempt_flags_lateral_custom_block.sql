-- Inline single-pass attempt flags in traps.bank_pool_flags and bounded per-subject
-- LATERAL selection for custom timed blocks in traps.start_mock.
--
-- 1. Covering index attempts_student_item_flags_idx lets single-pass attempt aggregation
--    over traps.attempts run as an Index Only Scan in (item_id, created_at desc, id desc)
--    order per student without heap fetches.
-- 2. traps.bank_pool_flags replaces traps.blind_spot_items(p_student) and latest with one
--    GROUP BY a.item_id CTE (attempt_flags) computing pass-scoped latest flags via
--    traps.qbank_resets watermarks and all-time is_confident_miss via max(created_at).
--    Because attempt_flags is unique on item_id and bank_pool_flags/bank_pool stay plain
--    LANGUAGE sql STABLE (inlinable), PostgreSQL eliminates the attempts join completely
--    when callers pass sources=['all'].
-- 3. traps.bank_pool_flags and traps.bank_pool expose subject from the existing concepts
--    join so traps.start_mock does not join traps.concepts a second time.
-- 4. traps.start_mock custom timed-block path preloads open diagnostic holds once and uses
--    bounded per-subject LATERAL ... LIMIT v_per_subject with a sparse-subject fallback
--    loop matching the standard mock path.
begin;

create index if not exists attempts_student_item_flags_idx
  on traps.attempts (student_id, item_id, created_at desc, id desc)
  include (concept_id, correct, confidence);

drop function traps.bank_pool(uuid, text[], text, text[], text);
drop function traps.bank_pool_flags(uuid, text[], text, text);

-- Keep traps.bank_pool_flags inlinable (plain SQL, stable, no SECURITY DEFINER, no SET clause).
create function traps.bank_pool_flags(
  p_student uuid,
  p_subjects text[],
  p_concept text,
  p_difficulty text
) returns table(
  item_id uuid, version_id uuid, concept_id text, subject text, held boolean,
  is_unseen boolean, is_wrong boolean, is_guessed_right boolean, is_confident_miss boolean,
  is_due_week boolean, is_saved boolean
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
    sv.item_id is not null
  from traps.published p
  join traps.concepts c on c.concept_id = p.concept_id
  left join holds h on h.item_id = p.item_id
  left join attempt_flags af on af.item_id = p.item_id
  left join traps.item_schedule s on s.student_id = p_student and s.item_id = p.item_id
  left join traps.saved_items sv on sv.student_id = p_student and sv.item_id = p.item_id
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

-- Keep traps.bank_pool inlinable (plain SQL, stable, no SECURITY DEFINER, no SET clause).
create function traps.bank_pool(
  p_student uuid,
  p_subjects text[],
  p_concept text,
  p_sources text[],
  p_difficulty text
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
      or ('saved' = any(p_sources) and f.is_saved)
    )
$$;

revoke all on function
  traps.bank_pool_flags(uuid, text[], text, text),
  traps.bank_pool(uuid, text[], text, text[], text)
from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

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

 -- Check for any unsubmitted mock session; sync expired sections / auto-submit if needed.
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

 -- Protect an active unsubmitted session from being silently overwritten.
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
     from traps.bank_pool(v_student, v_subjects, null, v_sources, v_difficulty) bp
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

 -- Preload open diagnostic item IDs once via diagnostics_one_per_kind instead of
 -- running a correlated NOT EXISTS anti-join per question.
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

commit;
