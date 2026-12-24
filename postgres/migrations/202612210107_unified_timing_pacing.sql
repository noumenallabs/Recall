begin;

-- Unified mock and practice timing with pacing diagnostics.
-- 1. Nullable elapsed_ms columns (0..600000 ms) on traps.mock_answers and traps.attempts.
--    Historical rows stay null and are excluded from timing averages.

alter table traps.mock_answers
 add column if not exists elapsed_ms int;

do $$
begin
 if not exists (
  select 1 from pg_constraint
  where conrelid = 'traps.mock_answers'::regclass
    and conname = 'mock_answers_elapsed_ms_check'
 ) then
  alter table traps.mock_answers
   add constraint mock_answers_elapsed_ms_check
   check (elapsed_ms is null or (elapsed_ms >= 0 and elapsed_ms <= 600000));
 end if;
end;
$$;

alter table traps.attempts
 add column if not exists elapsed_ms int;

do $$
begin
 if not exists (
  select 1 from pg_constraint
  where conrelid = 'traps.attempts'::regclass
    and conname = 'attempts_elapsed_ms_check'
 ) then
  alter table traps.attempts
   add constraint attempts_elapsed_ms_check
   check (elapsed_ms is null or (elapsed_ms >= 0 and elapsed_ms <= 600000));
 end if;
end;
$$;

-- 2. Extend traps.mock_session_payload (from 202612190205_mock_section_timers.sql)
--    to include saved elapsedMs per item so refreshes preserve accumulated time.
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
  'totalItems', cardinality(p_session.item_ids),
  'activeSectionIndex', v_active_idx,
  'lastVisitedIndex', v_last_visited,
  'sections', p_session.sections,
  'items', v_items
 );
end;
$$;

-- 3. Extend traps.save_mock_answers (from 202612190205_mock_section_timers.sql)
--    to accept optional elapsedMs per item, clamping to [0, 600000] and preserving
--    monotonic accumulation across flushes.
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
 if v_session.submitted_at is not null then
  raise exception 'mock already submitted' using errcode='55000';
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
 deduped as (
  select distinct on (item_index)
   item_index, selected_indices, confidence, marked, visited, elapsed_ms
  from parsed
  order by item_index, ord desc
 )
 insert into traps.mock_answers(
  session_id, item_index, item_id, version_id,
  selected_indices, confidence, marked, visited, elapsed_ms, updated_at
 )
 select
  v_session.id,
  d.item_index,
  v_session.item_ids[d.item_index + 1],
  v_session.version_ids[d.item_index + 1],
  d.selected_indices,
  d.confidence,
  d.marked,
  d.visited,
  d.elapsed_ms,
  v_now
 from deduped d
 on conflict (session_id, item_index) do update set
  selected_indices = excluded.selected_indices,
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

-- 4. Extend traps.submit_mock (from 202612190205_mock_section_timers.sql)
--    to return overall timing, per-section pacing, overtime/rushed-wrong counts,
--    and per-subject average time (excluding null elapsed_ms).
create or replace function traps.submit_mock(p_session_id uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_mark_right numeric;
 v_mark_wrong numeric;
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
 if v_session.submitted_at is not null and v_session.result is not null then
  return v_session.result;
 end if;

 if v_session.profile_id = 'neet-pg' then
  v_mark_right := 4; v_mark_wrong := -1; v_break_even := 20.0; v_target_sec := 63;
 else
  v_mark_right := 1; v_mark_wrong := -1.0 / 3.0; v_break_even := 25.0; v_target_sec := 54;
 end if;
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
   ma.confidence,
   ma.elapsed_ms,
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
   count(*) filter (where not is_answered)::int as skipped,
   count(*) filter (where elapsed_ms is not null)::int as measured_count,
   sum(elapsed_ms)::bigint as total_elapsed_ms,
   count(*) filter (where elapsed_ms is not null and elapsed_ms > v_target_ms)::int as overtime_count,
   count(*) filter (where elapsed_ms is not null and elapsed_ms < v_rushed_ms and is_answered and not is_correct)::int as rushed_wrong_count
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
 set submitted_at = v_now, result = v_result, sections = v_locked_sections
 where id = v_session.id;

 return v_result;
end;
$$;

-- 5. Extend main's traps.mock_review (from 202612200210_offline_and_recovery.sql)
--    with elapsedMs and targetSeconds while preserving versionId and ordering.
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
   'answerIndices', to_jsonb(g.answer_indices),
   'confidence', g.confidence,
   'marked', g.marked,
   'outcome', g.outcome,
   'elapsedMs', g.elapsed_ms,
   'targetSeconds', v_target_sec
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
    traps.question_answer_indices(v.body) as answer_indices,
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
   left join traps.concepts c on c.concept_id = v.body->>'conceptId'
   left join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int
  ) g
 ), '[]'::jsonb);
end;
$$;

-- 6. Add 7-arg traps.answer(..., p_elapsed_ms int) built on main's 202612200200_undo_bury_suspend.sql
--    and keep the 6-arg overload delegating with null::int for backwards compatibility.
create or replace function traps.answer(
 p_item uuid,
 p_version uuid,
 p_choices int[],
 p_confidence text,
 p_mode text,
 p_key uuid,
 p_elapsed_ms int
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid; v_pub traps.published; v_attempt traps.attempts; v_diag traps.diagnostics;
 v_choices int[]; v_key int[]; v_correct boolean; v_cleared boolean; v_due date;
 v_prev_sched traps.item_schedule; v_had_sched boolean; v_cleared_now boolean := false;
 v_elapsed_ms int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student:=gate.actor();
 perform traps.lock_student(v_student);
 if p_version is null then raise exception 'question version required' using errcode='55000'; end if;
 select * into v_pub from traps.published p where p.item_id=p_item and p.kind='question' for share;
 if not found then raise exception 'item not available' using errcode='55000'; end if;
 if v_pub.version_id<>p_version then raise exception 'question version changed' using errcode='55000'; end if;

 if p_mode is null or p_mode not in ('practice','retest','hunt','daily','diagnostic','recheck') then
  raise exception 'invalid mode' using errcode='22023';
 end if;
 if (p_confidence is null and p_mode<>'hunt') or (p_confidence is not null and p_confidence not in ('sure','unsure','guess')) then
  raise exception 'invalid confidence' using errcode='22023';
 end if;
 if p_elapsed_ms is not null and p_elapsed_ms < 0 then
  raise exception 'invalid elapsed_ms' using errcode='22023';
 end if;
 v_elapsed_ms := case when p_elapsed_ms is null then null else least(600000, greatest(0, p_elapsed_ms)) end;

 v_key:=traps.question_answer_indices(v_pub.body);
 if v_key is null then raise exception 'item not available' using errcode='55000'; end if;
 if coalesce(cardinality(p_choices),0) not between 1 and 12
    or (traps.question_selection_kind(v_pub.body)='single' and cardinality(p_choices)<>1)
    or exists(select 1 from unnest(p_choices) c(i) where i is null or i<0 or i>=jsonb_array_length(v_pub.body->'options'))
    or (select count(distinct i) from unnest(p_choices) c(i))<>cardinality(p_choices) then
  raise exception 'invalid choices' using errcode='22023';
 end if;
 select array_agg(i order by i) into v_choices from unnest(p_choices) c(i);

 if p_key is not null then
  select * into v_attempt from traps.attempts a where a.student_id=v_student and a.request_key=p_key;
  if v_attempt.id is not null and (v_attempt.item_id is distinct from p_item or v_attempt.version_id is distinct from p_version
     or v_attempt.choice_indices is distinct from v_choices or v_attempt.confidence is distinct from p_confidence
     or v_attempt.mode is distinct from p_mode) then
   raise exception 'request key reused' using errcode='22023';
  end if;
 end if;

 if v_attempt.id is null then
  if p_mode in ('diagnostic','recheck') then
   select * into v_diag from traps.diagnostics d where d.student_id=v_student
    and d.kind=case p_mode when 'diagnostic' then 'baseline' else 'recheck' end and p_item=any(d.item_ids)
   for update;
   if v_diag.id is null then raise exception 'not part of an open diagnostic' using errcode='55000'; end if;
   select * into v_attempt from traps.attempts a where a.student_id=v_student and a.item_id=p_item
    and a.mode=p_mode and a.created_at>=v_diag.started_at
    order by a.created_at,a.id limit 1;
   if v_attempt.id is null then
    if v_diag.finished_at is not null then raise exception 'not part of an open diagnostic' using errcode='55000'; end if;
    if v_diag.version_ids[array_position(v_diag.item_ids,p_item)] is distinct from p_version then
     raise exception 'question version changed' using errcode='55000';
    end if;
   end if;
  elsif p_mode='daily' then
   select * into v_attempt from traps.attempts a where a.student_id=v_student and a.item_id=p_item
    and a.mode='daily' and (a.created_at at time zone 'Asia/Kolkata')::date=traps.today()
    order by a.created_at,a.id limit 1;
  end if;
 end if;

 if v_attempt.id is not null then
  if v_attempt.version_id is distinct from p_version or v_attempt.choice_indices is distinct from v_choices
     or v_attempt.confidence is distinct from p_confidence then
   raise exception 'answer already saved' using errcode='55000';
  end if;
  v_correct:=v_attempt.correct; v_due:=v_attempt.result_due_on; v_cleared:=v_attempt.result_cleared;
 else
  if (select count(*) from traps.attempts a where a.student_id=v_student
      and a.created_at>clock_timestamp()-interval '1 day')>=3000 then
   raise exception 'too many attempts today' using errcode='55000';
  end if;

  select * into v_prev_sched from traps.item_schedule where student_id=v_student and item_id=p_item;
  v_had_sched := found;

  v_correct:=v_choices=v_key;
  insert into traps.attempts(student_id,concept_id,item_id,version_id,chosen,choice_indices,correct,confidence,mode,request_key,elapsed_ms,result_cleared)
   values(v_student,v_pub.concept_id,p_item,p_version,v_choices[1],v_choices,v_correct,p_confidence,p_mode,p_key,v_elapsed_ms,false)
   returning * into v_attempt;
  perform traps.reschedule(v_student,p_item,v_pub.concept_id,v_correct,p_confidence);
  select s.due_on into v_due from traps.item_schedule s where s.student_id=v_student and s.item_id=p_item;

  if v_diag.id is not null then perform traps.finish_diagnostic_if_exhausted(v_diag); end if;

  if p_mode<>'hunt' and v_correct and p_confidence='sure'
   and exists(select 1 from traps.student_concepts sc where sc.student_id=v_student and sc.concept_id=v_pub.concept_id and sc.cleared_at is null)
   and exists(
    select 1 from traps.attempts a1
    where a1.student_id=v_student and a1.concept_id=v_pub.concept_id
     and a1.mode<>'hunt' and a1.correct and a1.confidence='sure' and a1.item_id<>p_item
     and a1.created_at<=v_attempt.created_at-interval '7 days'
     and a1.created_at>=coalesce((select max(e.created_at) from traps.entries e
       where e.student_id=v_student and e.concept_id=v_pub.concept_id),'-infinity'::timestamptz)
   ) then
   update traps.student_concepts set cleared_at=clock_timestamp() where student_id=v_student and concept_id=v_pub.concept_id;
   v_cleared_now := true;
  end if;
  select coalesce((select sc.cleared_at is not null from traps.student_concepts sc
     where sc.student_id=v_student and sc.concept_id=v_pub.concept_id),false) into v_cleared;
  update traps.attempts set result_due_on=v_due,result_cleared=v_cleared where id=v_attempt.id;

  if p_mode in ('daily','practice','retest') then
   insert into traps.last_attempt_undo (
    student_id, attempt_id, item_id, concept_id, mode, had_schedule,
    prev_interval_days, prev_due_on, prev_reps, prev_lapses, prev_last_at,
    cleared_by_attempt, created_at
   ) values (
    v_student, v_attempt.id, p_item, v_pub.concept_id, p_mode, v_had_sched,
    case when v_had_sched then v_prev_sched.interval_days end,
    case when v_had_sched then v_prev_sched.due_on end,
    case when v_had_sched then v_prev_sched.reps end,
    case when v_had_sched then v_prev_sched.lapses end,
    case when v_had_sched then v_prev_sched.last_at end,
    v_cleared_now, clock_timestamp()
   )
   on conflict (student_id) do update set
    attempt_id = excluded.attempt_id,
    item_id = excluded.item_id,
    concept_id = excluded.concept_id,
    mode = excluded.mode,
    had_schedule = excluded.had_schedule,
    prev_interval_days = excluded.prev_interval_days,
    prev_due_on = excluded.prev_due_on,
    prev_reps = excluded.prev_reps,
    prev_lapses = excluded.prev_lapses,
    prev_last_at = excluded.prev_last_at,
    cleared_by_attempt = excluded.cleared_by_attempt,
    created_at = excluded.created_at;
  else
   delete from traps.last_attempt_undo where student_id = v_student;
  end if;
 end if;

 return jsonb_build_object(
  'versionId',p_version,'correct',v_correct,'answerIndex',case when cardinality(v_key)=1 then v_key[1] end,
  'answerIndices',v_key,'dueOn',v_due,'cleared',v_cleared,'conceptId',v_pub.concept_id,
  'options',(select jsonb_agg(jsonb_build_object('text',o.opt->>'text','rationale',o.opt->>'rationale') order by o.ord)
   from jsonb_array_elements(v_pub.body->'options') with ordinality as o(opt,ord)),
  'sources',coalesce((select jsonb_agg(jsonb_build_object('label',s.a->>'label','url',s.a->>'url') order by s.ord)
   from (
    select a,ord from jsonb_array_elements(
      case when jsonb_typeof(v_pub.body->'anchors')='array' then v_pub.body->'anchors' else '[]'::jsonb end
    ) with ordinality x(a,ord)
    where jsonb_typeof(a->'url')='string' and a->>'url' like 'https://%' order by ord limit 8
   ) s),'[]'::jsonb),
  'optionShares', traps.version_option_shares(p_version),
  'findings', traps.version_findings(p_version)
 );
end
$$;

create or replace function traps.answer(p_item uuid,p_version uuid,p_choices int[],p_confidence text,p_mode text,p_key uuid) returns jsonb
language sql security definer set search_path=pg_catalog,gate,traps as $$
 select traps.answer(p_item, p_version, p_choices, p_confidence, p_mode, p_key, null::int);
$$;

revoke all on function traps.answer(uuid, uuid, int[], text, text, uuid, int)
 from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student, recall_auth_runtime;
grant execute on function traps.answer(uuid, uuid, int[], text, text, uuid, int) to recall_web;

-- 7. Extend main's traps.progress() (from 202612200100_adaptive_study_planner.sql)
--    with cross-session pacing diagnostics (practice attempts + submitted mocks),
--    excluding null elapsed_ms rows from averages.
create or replace function traps.progress() returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_base traps.diagnostics;
  v_re traps.diagnostics;
  v_today date;
  v_now timestamptz;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_days date[];
  v_streak int := 0;
  v_day date;
  v_answered int := 0;
  v_answered_today int := 0;
  v_daily_done_today int := 0;
  v_retention jsonb;
  v_subjects jsonb;
  v_pacing jsonb;
  v_plan record;
  v_exam text;
  v_target_sec int;
  v_target_ms int;
  v_rushed_ms constant int := 20000;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  v_today := traps.today();
  v_now := clock_timestamp();
  v_day_start := v_today::timestamp at time zone 'Asia/Kolkata';
  v_day_end := (v_today + 1)::timestamp at time zone 'Asia/Kolkata';

  select * into v_base from traps.diagnostics d where d.student_id = v_student and d.kind = 'baseline';
  select * into v_re from traps.diagnostics d where d.student_id = v_student and d.kind = 'recheck';
  select * into v_plan from traps.adaptive_daily_plan(v_student);
  select coalesce((select p.exam from traps.prefs p where p.student_id = v_student), 'neetpg') into v_exam;
  v_target_sec := case when v_exam = 'inicet' then 54 else 63 end;
  v_target_ms := v_target_sec * 1000;

  with my_attempts as materialized (
    select
      a.concept_id,
      a.mode,
      a.correct,
      a.elapsed_ms,
      a.created_at,
      a.version_id,
      min(a.created_at) over (partition by a.item_id, a.version_id) as first_version_at
    from traps.attempts a
    where a.student_id = v_student
  ),
  summary as (
    select
      array_agg(distinct (m.created_at at time zone 'Asia/Kolkata')::date)
        filter (where m.created_at > v_now - interval '400 days') as days,
      count(*)::int as answered,
      count(*) filter (where m.created_at >= v_day_start and m.created_at < v_day_end)::int as answered_today,
      count(*) filter (where m.mode = 'daily' and m.created_at >= v_day_start and m.created_at < v_day_end)::int as daily_done_today,
      jsonb_build_object(
        'answered', count(*) filter (where m.version_id is not null and m.first_version_at <= m.created_at - interval '7 days')::int,
        'correct', count(*) filter (where m.version_id is not null and m.first_version_at <= m.created_at - interval '7 days' and m.correct)::int
      ) as retention
    from my_attempts m
  ),
  subjects as (
    select coalesce(
      jsonb_agg(jsonb_build_object('subject', x.subject, 'answered', x.n, 'correct', x.ok) order by x.subject),
      '[]'::jsonb
    ) as val
    from (
      select c.subject, count(*)::int as n, count(*) filter (where m.correct)::int as ok
      from my_attempts m
      join traps.concepts c on c.concept_id = m.concept_id
      group by c.subject
    ) x
  ),
  timed_events as materialized (
    select
      c.subject,
      m.correct as is_correct,
      m.elapsed_ms
    from my_attempts m
    join traps.concepts c on c.concept_id = m.concept_id
    where m.elapsed_ms is not null
    union all
    select
      coalesce(c.subject, 'General') as subject,
      (ma.selected_indices = traps.question_answer_indices(v.body)) as is_correct,
      ma.elapsed_ms
    from traps.mock_sessions ms
    join traps.mock_answers ma on ma.session_id = ms.id
    join gate.versions v on v.id = ma.version_id
    left join traps.concepts c on c.concept_id = v.body->>'conceptId'
    where ms.student_id = v_student
      and ms.submitted_at is not null
      and ma.elapsed_ms is not null
      and cardinality(ma.selected_indices) > 0
  ),
  pacing_overall as (
    select
      count(*)::int as measured_count,
      case when count(*) > 0 then round((sum(elapsed_ms)::numeric / count(*)::numeric) / 1000.0, 1) else null end as avg_sec,
      count(*) filter (where elapsed_ms < v_rushed_ms)::int as rushed_count,
      count(*) filter (where elapsed_ms < v_rushed_ms and is_correct)::int as rushed_correct,
      count(*) filter (where elapsed_ms < v_rushed_ms and not is_correct)::int as rushed_wrong,
      count(*) filter (where elapsed_ms >= v_rushed_ms and elapsed_ms <= v_target_ms)::int as on_pace_count,
      count(*) filter (where elapsed_ms >= v_rushed_ms and elapsed_ms <= v_target_ms and is_correct)::int as on_pace_correct,
      count(*) filter (where elapsed_ms >= v_rushed_ms and elapsed_ms <= v_target_ms and not is_correct)::int as on_pace_wrong,
      count(*) filter (where elapsed_ms > v_target_ms)::int as overtime_count,
      count(*) filter (where elapsed_ms > v_target_ms and is_correct)::int as overtime_correct,
      count(*) filter (where elapsed_ms > v_target_ms and not is_correct)::int as overtime_wrong
    from timed_events
  ),
  pacing_subjects as (
    select coalesce(
      jsonb_agg(jsonb_build_object(
        'subject', x.subject,
        'measuredCount', x.measured_count,
        'avgSec', x.avg_sec,
        'overtimeCount', x.overtime_count,
        'rushedWrongCount', x.rushed_wrong_count
      ) order by x.avg_sec desc, x.subject asc),
      '[]'::jsonb
    ) as val
    from (
      select
        subject,
        count(*)::int as measured_count,
        round((sum(elapsed_ms)::numeric / count(*)::numeric) / 1000.0, 1) as avg_sec,
        count(*) filter (where elapsed_ms > v_target_ms)::int as overtime_count,
        count(*) filter (where elapsed_ms < v_rushed_ms and not is_correct)::int as rushed_wrong_count
      from timed_events
      group by subject
    ) x
  )
  select
    s.days, s.answered, s.answered_today, s.daily_done_today, s.retention, subj.val,
    jsonb_build_object(
      'targetSec', v_target_sec,
      'measuredCount', po.measured_count,
      'avgSecPerQuestion', po.avg_sec,
      'buckets', jsonb_build_object(
        'rushed', jsonb_build_object('count', po.rushed_count, 'correct', po.rushed_correct, 'wrong', po.rushed_wrong),
        'onPace', jsonb_build_object('count', po.on_pace_count, 'correct', po.on_pace_correct, 'wrong', po.on_pace_wrong),
        'overtime', jsonb_build_object('count', po.overtime_count, 'correct', po.overtime_correct, 'wrong', po.overtime_wrong)
      ),
      'bySubject', ps.val
    )
  into v_days, v_answered, v_answered_today, v_daily_done_today, v_retention, v_subjects, v_pacing
  from summary s, subjects subj, pacing_overall po, pacing_subjects ps;

  v_day := v_today;
  if v_days is not null and not (v_day = any(v_days)) then v_day := v_day - 1; end if;
  while v_days is not null and v_day = any(v_days) loop
    v_streak := v_streak + 1;
    v_day := v_day - 1;
  end loop;

  return jsonb_build_object(
    'streak', v_streak,
    'answered', v_answered,
    'answeredToday', v_answered_today,
    'dailyDoneToday', v_daily_done_today,
    'dueToday', (select count(*)::int from traps.item_schedule s where s.student_id = v_student and s.due_on <= v_today
      and s.item_id in (select item_id from traps.published_items())),
    'dailySize', v_plan.daily_target,
    'missedDays', v_plan.missed_days,
    'subjects', v_subjects,
    'retention', v_retention,
    'pacing', v_pacing,
    'baseline', traps.diagnostic_result(v_student, v_base),
    'recheck', traps.diagnostic_result(v_student, v_re),
    'comparison', traps.diagnostic_comparison(v_base, v_re),
    'recheckOpensOn', case when v_base.finished_at is null then null
      else ((v_base.finished_at + interval '30 days') at time zone 'Asia/Kolkata')::date end,
    'recheckOpensAt', case when v_base.finished_at is null then null
      else v_base.finished_at + interval '30 days' end,
    'recheckOpen', v_base.finished_at is not null
      and v_now >= v_base.finished_at + interval '30 days'
      and v_re.finished_at is null
  );
end;
$$;

commit;
