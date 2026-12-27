begin;

-- Answer-change analytics for timed mocks, custom blocks, mock review, and Mark sheet.
-- 1. Add nullable initial_selected_indices and non-negative change_count to traps.mock_answers.
--    Historical rows stay null / 0 and are excluded from cumulative switching counts.

alter table traps.mock_answers
 add column if not exists initial_selected_indices int[];

alter table traps.mock_answers
 add column if not exists change_count int not null default 0;

do $$
begin
 if not exists (
  select 1 from pg_constraint
  where conrelid = 'traps.mock_answers'::regclass
    and conname = 'mock_answers_change_count_check'
 ) then
  alter table traps.mock_answers
   add constraint mock_answers_change_count_check
   check (change_count >= 0 and change_count <= 1000);
 end if;
end;
$$;

-- 2. Extend traps.mock_session_payload (from 202612240200_reconcile_overlapping_functions.sql)
--    to hydrate initialSelectedIndices and changeCount across reloads.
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
  'totalItems', cardinality(p_session.item_ids),
  'activeSectionIndex', v_active_idx,
  'lastVisitedIndex', v_last_visited,
  'sections', p_session.sections,
  'items', v_items,
  'customBlock', p_session.custom_config
 );
end;
$$;

-- 3. Extend traps.save_mock_answers (from 202612210107_unified_timing_pacing.sql)
--    to persist initial_selected_indices (never overwriting a non-empty first pick)
--    and monotonic change_count across retries and batched flushes.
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
  -- Ticking options one by one on a multiple-answer question is not a change of answer,
  -- so only single-answer questions keep a first pick.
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

-- 4. Extend traps.submit_mock (from 202612240200_reconcile_overlapping_functions.sql)
--    to include answerChanges tallies and net mark impact using the mock's own scoring rules.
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
 set submitted_at = v_now, result = v_result, sections = v_locked_sections
 where id = v_session.id;

 return v_result;
end;
$$;

-- 5. Extend traps.mock_review (from 202612240200_reconcile_overlapping_functions.sql)
--    to expose initialSelectedIndices, changeCount, and answerChange per item.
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
   'note', g.note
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
    qn.note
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

-- 6. Extend traps.progress_with_plan (from 202612240200_reconcile_overlapping_functions.sql)
--    with cumulative answerChanges across submitted mocks that have initial_selected_indices.
create or replace function traps.progress_with_plan(
  p_student uuid,
  p_daily_target int,
  p_missed_days int
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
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
  v_answer_changes jsonb;
  v_exam text;
  v_target_sec int;
  v_target_ms int;
  v_rushed_ms constant int := 20000;
begin
  v_today := traps.today();
  v_now := clock_timestamp();
  v_day_start := v_today::timestamp at time zone 'Asia/Kolkata';
  v_day_end := (v_today + 1)::timestamp at time zone 'Asia/Kolkata';

  select * into v_base from traps.diagnostics d where d.student_id = p_student and d.kind = 'baseline';
  select * into v_re from traps.diagnostics d where d.student_id = p_student and d.kind = 'recheck';

  select coalesce((select p.exam from traps.prefs p where p.student_id = p_student), 'neetpg') into v_exam;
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
    where a.student_id = p_student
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
    where ms.student_id = p_student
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
  ),
  mock_switches as (
    select
      ms.id as session_id,
      case when ms.profile_id = 'neet-pg' then 5.0 else (4.0 / 3.0) end as flip_marks,
      ma.initial_selected_indices,
      ma.selected_indices,
      traps.question_answer_indices(v.body) as key_indices
    from traps.mock_sessions ms
    join traps.mock_answers ma on ma.session_id = ms.id
    join gate.versions v on v.id = ma.version_id
    where ms.student_id = p_student
      and ms.submitted_at is not null
      and ma.initial_selected_indices is not null
      and cardinality(ma.initial_selected_indices) > 0
      and cardinality(ma.selected_indices) > 0
  ),
  switch_totals as (
    select
      count(distinct session_id)::int as mocks_tracked,
      count(*)::int as tracked_count,
      count(*) filter (
        where selected_indices <> initial_selected_indices
          and initial_selected_indices = key_indices
          and selected_indices <> key_indices
      )::int as right_to_wrong,
      count(*) filter (
        where selected_indices <> initial_selected_indices
          and initial_selected_indices <> key_indices
          and selected_indices = key_indices
      )::int as wrong_to_right,
      count(*) filter (
        where selected_indices <> initial_selected_indices
          and initial_selected_indices <> key_indices
          and selected_indices <> key_indices
      )::int as wrong_to_wrong,
      round(coalesce(sum(
        case
          when selected_indices <> initial_selected_indices
               and initial_selected_indices = key_indices
               and selected_indices <> key_indices
            then -flip_marks
          when selected_indices <> initial_selected_indices
               and initial_selected_indices <> key_indices
               and selected_indices = key_indices
            then flip_marks
          else 0
        end
      ), 0)::numeric, 2) as net_marks
    from mock_switches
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
    ),
    jsonb_build_object(
      'mocksTracked', st.mocks_tracked,
      'trackedCount', st.tracked_count,
      'totalChanged', (st.right_to_wrong + st.wrong_to_right + st.wrong_to_wrong),
      'rightToWrong', st.right_to_wrong,
      'wrongToRight', st.wrong_to_right,
      'wrongToWrong', st.wrong_to_wrong,
      'netMarks', st.net_marks
    )
  into v_days, v_answered, v_answered_today, v_daily_done_today, v_retention, v_subjects, v_pacing, v_answer_changes
  from summary s, subjects subj, pacing_overall po, pacing_subjects ps, switch_totals st;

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
    'dueToday', (select count(*)::int from traps.item_schedule s where s.student_id = p_student and s.due_on <= v_today
      and s.item_id in (select item_id from traps.published_items())),
    'dailySize', p_daily_target,
    'missedDays', p_missed_days,
    'subjects', v_subjects,
    'retention', v_retention,
    'pacing', v_pacing,
    'answerChanges', v_answer_changes,
    'baseline', traps.diagnostic_result(p_student, v_base),
    'recheck', traps.diagnostic_result(p_student, v_re),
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

revoke all on function traps.progress_with_plan(uuid, int, int)
  from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

commit;
