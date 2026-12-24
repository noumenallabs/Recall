begin;

-- Server-graded custom timed blocks via the existing mock engine:
-- * Adds custom_config jsonb to traps.mock_sessions (null for full-length mocks).
-- * Extends traps.start_mock(p_profile, p_custom) with a custom-block path that
--   filters via traps.bank_pool (same rules as traps.bank_page), creates a single-section
--   session with a server-computed deadline, and refuses to overwrite an active unsubmitted mock.
-- * Threads customBlock metadata through mock_session_payload, submit_mock, and recent_mocks.

alter table traps.mock_sessions
 add column if not exists custom_config jsonb;

-- Update key-free session payload to include customBlock metadata when present.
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

 -- Key-free items with any saved mock_answers state merged.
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
   'confidence', ma.confidence,
   'marked', coalesce(ma.marked, false),
   'visited', coalesce(ma.visited, (u.ord - 1)::int = v_active_start)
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
  'totalItems', cardinality(p_session.item_ids),
  'activeSectionIndex', v_active_idx,
  'lastVisitedIndex', v_last_visited,
  'sections', p_session.sections,
  'items', v_items,
  'customBlock', p_session.custom_config
 );
end;
$$;

-- Replace 1-arg start_mock with 2-arg version (p_custom defaults to null) to avoid overload ambiguity.
drop function if exists traps.start_mock(text);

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

  select array_agg(x.item_id order by x.round, x.h, x.item_id),
         array_agg(x.version_id order by x.round, x.h, x.item_id)
  into v_ids, v_versions
  from (
   select bp.item_id, bp.version_id,
    md5(v_student::text || bp.item_id::text || clock_timestamp()::text) as h,
    row_number() over (
     partition by coalesce(c.subject, 'General')
     order by md5(v_student::text || bp.item_id::text || clock_timestamp()::text), bp.item_id
    ) as round
   from traps.bank_pool(v_student, v_subjects, null, v_sources, v_difficulty) bp
   left join traps.concepts c on c.concept_id = bp.concept_id
   order by round, h, bp.item_id
   limit v_requested_count
  ) x;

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

  return traps.mock_session_payload(v_session);
 end if;

 -- Standard full-length mock path (NEET-PG / INI-CET)
 if p_profile = 'neet-pg' then
  v_target_total := 180; v_section_count := 5; v_sec_duration_min := 42;
 else
  v_target_total := 200; v_section_count := 4; v_sec_duration_min := 45;
 end if;

 select array_agg(x.item_id order by x.round, x.h, x.item_id),
        array_agg(x.version_id order by x.round, x.h, x.item_id)
 into v_ids, v_versions
 from (
  select p.item_id, p.version_id,
   md5(v_student::text || p.item_id::text || clock_timestamp()::text) as h,
   row_number() over (partition by c.subject order by md5(v_student::text || p.item_id::text || clock_timestamp()::text), p.item_id) as round
  from traps.published p
  join traps.concepts c on c.concept_id = p.concept_id
  where p.kind = 'question'
    and not exists (
     select 1 from traps.diagnostics d
     where d.student_id = v_student and d.finished_at is null and p.item_id = any(d.item_ids)
    )
  order by round, h, p.item_id
  limit v_target_total
 ) x;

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

 return traps.mock_session_payload(v_session);
end;
$$;

-- Include customBlock metadata in submit_mock result payload.
create or replace function traps.submit_mock(p_session_id uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_mark_right numeric;
 v_mark_wrong numeric;
 v_break_even numeric;
 v_result jsonb;
 v_now timestamptz := clock_timestamp();
 v_locked_sections jsonb;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 select * into v_session from traps.mock_sessions ms where ms.id = p_session_id and ms.student_id = v_student for update;
 if not found then raise exception 'mock session not found' using errcode='55000'; end if;
 if v_session.submitted_at is not null and v_session.result is not null then
  return v_session.result;
 end if;

 if v_session.profile_id = 'neet-pg' then
  v_mark_right := 4; v_mark_wrong := -1; v_break_even := 20.0;
 else
  v_mark_right := 1; v_mark_wrong := -1.0 / 3.0; v_break_even := 25.0;
 end if;

 with graded as (
  select
   (u.ord - 1)::int as item_index,
   u.item_id,
   u.version_id,
   v.body->>'conceptId' as concept_id,
   coalesce(c.title, v.body->>'title', v.body->>'conceptId') as title,
   coalesce(c.subject, 'General') as subject,
   coalesce(ma.selected_indices, '{}'::int[]) as selected_indices,
   ma.confidence,
   traps.question_answer_indices(v.body) as key_indices,
   cardinality(coalesce(ma.selected_indices, '{}'::int[])) > 0 as is_answered,
   (cardinality(coalesce(ma.selected_indices, '{}'::int[])) > 0
     and coalesce(ma.selected_indices, '{}'::int[]) = traps.question_answer_indices(v.body)) as is_correct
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
   count(*) filter (where not is_answered)::int as skipped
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
 past_misses as (
  select ms.id as sid, (elem->>'conceptId') as concept_id, (elem->>'title') as title, (elem->>'subject') as subject
  from traps.mock_sessions ms,
   lateral jsonb_array_elements(coalesce(ms.result->'missedConcepts', '[]'::jsonb)) elem
  where ms.student_id = v_student and ms.submitted_at is not null and ms.id <> v_session.id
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
   'subject', s.subject, 'total', s.total, 'correct', s.correct, 'wrong', s.wrong, 'skipped', s.skipped
  ) order by s.subject) from (
   select subject, count(*)::int as total, count(*) filter (where is_correct)::int as correct,
    count(*) filter (where is_answered and not is_correct)::int as wrong,
    count(*) filter (where not is_answered)::int as skipped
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
 set submitted_at = v_now, result = v_result, sections = v_locked_sections
 where id = v_session.id;

 return v_result;
end;
$$;

-- Include customBlock metadata in recent_mocks rows.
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
   where student_id = gate.actor() and submitted_at is not null
   order by submitted_at desc
   limit least(greatest(coalesce(p_limit, 10), 1), 20)
  ) ms
 ), '[]'::jsonb);
end;
$$;

revoke all on function
 traps.start_mock(text, jsonb)
from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student, recall_auth_runtime;

grant execute on function
 traps.start_mock(text, jsonb)
to recall_web;

commit;
