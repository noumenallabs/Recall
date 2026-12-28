-- Optimize traps.progress_with_plan(uuid, int, int):
-- 1. Remove the lifetime window sort (min(created_at) over (partition by item_id, version_id))
--    from my_attempts and compute earliest version timestamps in a hash-aggregated CTE
--    filtered to 7-day revisits only.
-- 2. Consolidate the duplicate submitted mock scans and traps.question_answer_indices(v.body)
--    calls from timed_events and mock_switches into a single materialized CTE
--    submitted_mock_answers.
-- 3. Aggregate practice attempts by subject once (feeding both subjects and pacing) and
--    roll up pacing_overall from per-subject totals instead of materializing all timed_events.
begin;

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
      a.item_id,
      a.concept_id,
      a.mode,
      a.correct,
      a.elapsed_ms,
      a.created_at,
      a.version_id
    from traps.attempts a
    where a.student_id = p_student
  ),
  version_first as (
    select
      m.item_id,
      m.version_id,
      min(m.created_at) + interval '7 days' as retention_cutoff
    from my_attempts m
    where m.version_id is not null
    group by m.item_id, m.version_id
    having max(m.created_at) >= min(m.created_at) + interval '7 days'
  ),
  retention as (
    select
      jsonb_build_object(
        'answered', count(*)::int,
        'correct', count(*) filter (where m.correct)::int
      ) as val
    from my_attempts m
    join version_first vf
      on vf.item_id = m.item_id
     and vf.version_id = m.version_id
     and m.created_at >= vf.retention_cutoff
  ),
  recent_days as (
    select array_agg(d) as days
    from (
      select (m.created_at at time zone 'Asia/Kolkata')::date as d
      from my_attempts m
      where m.created_at > v_now - interval '400 days'
      group by 1
    ) x
  ),
  attempt_by_subject as materialized (
    select
      c.subject,
      count(*)::int as answered,
      count(*) filter (where m.correct)::int as correct,
      count(*) filter (where m.created_at >= v_day_start and m.created_at < v_day_end)::int as answered_today,
      count(*) filter (where m.mode = 'daily' and m.created_at >= v_day_start and m.created_at < v_day_end)::int as daily_done_today,
      count(m.elapsed_ms)::int as measured_count,
      coalesce(sum(m.elapsed_ms), 0)::bigint as total_elapsed_ms,
      count(*) filter (where m.elapsed_ms < v_rushed_ms)::int as rushed_count,
      count(*) filter (where m.elapsed_ms < v_rushed_ms and m.correct)::int as rushed_correct,
      count(*) filter (where m.elapsed_ms < v_rushed_ms and not m.correct)::int as rushed_wrong,
      count(*) filter (where m.elapsed_ms >= v_rushed_ms and m.elapsed_ms <= v_target_ms)::int as on_pace_count,
      count(*) filter (where m.elapsed_ms >= v_rushed_ms and m.elapsed_ms <= v_target_ms and m.correct)::int as on_pace_correct,
      count(*) filter (where m.elapsed_ms >= v_rushed_ms and m.elapsed_ms <= v_target_ms and not m.correct)::int as on_pace_wrong,
      count(*) filter (where m.elapsed_ms > v_target_ms)::int as overtime_count,
      count(*) filter (where m.elapsed_ms > v_target_ms and m.correct)::int as overtime_correct,
      count(*) filter (where m.elapsed_ms > v_target_ms and not m.correct)::int as overtime_wrong
    from my_attempts m
    join traps.concepts c on c.concept_id = m.concept_id
    group by c.subject
  ),
  summary as (
    select
      coalesce(sum(answered), 0)::int as answered,
      coalesce(sum(answered_today), 0)::int as answered_today,
      coalesce(sum(daily_done_today), 0)::int as daily_done_today
    from attempt_by_subject
  ),
  subjects as (
    select coalesce(
      jsonb_agg(jsonb_build_object('subject', x.subject, 'answered', x.answered, 'correct', x.correct) order by x.subject),
      '[]'::jsonb
    ) as val
    from attempt_by_subject x
  ),
  submitted_mock_answers as materialized (
    select
      ms.id as session_id,
      case when ms.profile_id = 'neet-pg' then 5.0 else (4.0 / 3.0) end as flip_marks,
      coalesce(c.subject, 'General') as subject,
      ma.elapsed_ms,
      ma.initial_selected_indices,
      ma.selected_indices,
      traps.question_answer_indices(v.body) as key_indices
    from traps.mock_sessions ms
    join traps.mock_answers ma on ma.session_id = ms.id
    join gate.versions v on v.id = ma.version_id
    left join traps.concepts c on c.concept_id = v.body->>'conceptId'
    where ms.student_id = p_student
      and ms.submitted_at is not null
      and cardinality(ma.selected_indices) > 0
      and (
        ma.elapsed_ms is not null
        or cardinality(coalesce(ma.initial_selected_indices, '{}'::int[])) > 0
      )
  ),
  pacing_by_subject as materialized (
    select
      p.subject,
      sum(p.measured_count)::int as measured_count,
      sum(p.total_elapsed_ms)::bigint as total_elapsed_ms,
      sum(p.rushed_count)::int as rushed_count,
      sum(p.rushed_correct)::int as rushed_correct,
      sum(p.rushed_wrong)::int as rushed_wrong,
      sum(p.on_pace_count)::int as on_pace_count,
      sum(p.on_pace_correct)::int as on_pace_correct,
      sum(p.on_pace_wrong)::int as on_pace_wrong,
      sum(p.overtime_count)::int as overtime_count,
      sum(p.overtime_correct)::int as overtime_correct,
      sum(p.overtime_wrong)::int as overtime_wrong
    from (
      select
        a.subject,
        a.measured_count,
        a.total_elapsed_ms,
        a.rushed_count,
        a.rushed_correct,
        a.rushed_wrong,
        a.on_pace_count,
        a.on_pace_correct,
        a.on_pace_wrong,
        a.overtime_count,
        a.overtime_correct,
        a.overtime_wrong
      from attempt_by_subject a
      where a.measured_count > 0
      union all
      select
        sma.subject,
        count(*)::int as measured_count,
        sum(sma.elapsed_ms)::bigint as total_elapsed_ms,
        count(*) filter (where sma.elapsed_ms < v_rushed_ms)::int as rushed_count,
        count(*) filter (where sma.elapsed_ms < v_rushed_ms and (sma.selected_indices = sma.key_indices))::int as rushed_correct,
        count(*) filter (where sma.elapsed_ms < v_rushed_ms and not (sma.selected_indices = sma.key_indices))::int as rushed_wrong,
        count(*) filter (where sma.elapsed_ms >= v_rushed_ms and sma.elapsed_ms <= v_target_ms)::int as on_pace_count,
        count(*) filter (where sma.elapsed_ms >= v_rushed_ms and sma.elapsed_ms <= v_target_ms and (sma.selected_indices = sma.key_indices))::int as on_pace_correct,
        count(*) filter (where sma.elapsed_ms >= v_rushed_ms and sma.elapsed_ms <= v_target_ms and not (sma.selected_indices = sma.key_indices))::int as on_pace_wrong,
        count(*) filter (where sma.elapsed_ms > v_target_ms)::int as overtime_count,
        count(*) filter (where sma.elapsed_ms > v_target_ms and (sma.selected_indices = sma.key_indices))::int as overtime_correct,
        count(*) filter (where sma.elapsed_ms > v_target_ms and not (sma.selected_indices = sma.key_indices))::int as overtime_wrong
      from submitted_mock_answers sma
      where sma.elapsed_ms is not null
      group by sma.subject
    ) p
    group by p.subject
  ),
  pacing_overall as (
    select
      coalesce(sum(measured_count), 0)::int as measured_count,
      case
        when coalesce(sum(measured_count), 0) > 0
          then round((sum(total_elapsed_ms)::numeric / sum(measured_count)::numeric) / 1000.0, 1)
        else null
      end as avg_sec,
      coalesce(sum(rushed_count), 0)::int as rushed_count,
      coalesce(sum(rushed_correct), 0)::int as rushed_correct,
      coalesce(sum(rushed_wrong), 0)::int as rushed_wrong,
      coalesce(sum(on_pace_count), 0)::int as on_pace_count,
      coalesce(sum(on_pace_correct), 0)::int as on_pace_correct,
      coalesce(sum(on_pace_wrong), 0)::int as on_pace_wrong,
      coalesce(sum(overtime_count), 0)::int as overtime_count,
      coalesce(sum(overtime_correct), 0)::int as overtime_correct,
      coalesce(sum(overtime_wrong), 0)::int as overtime_wrong
    from pacing_by_subject
  ),
  pacing_subjects as (
    select coalesce(
      jsonb_agg(jsonb_build_object(
        'subject', x.subject,
        'measuredCount', x.measured_count,
        'avgSec', x.avg_sec,
        'overtimeCount', x.overtime_count,
        'rushedWrongCount', x.rushed_wrong
      ) order by x.avg_sec desc, x.subject asc),
      '[]'::jsonb
    ) as val
    from (
      select
        subject,
        measured_count,
        round((total_elapsed_ms::numeric / measured_count::numeric) / 1000.0, 1) as avg_sec,
        overtime_count,
        rushed_wrong
      from pacing_by_subject
    ) x
  ),
  switch_by_session as (
    select
      session_id,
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
      coalesce(sum(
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
      ), 0)::numeric as net_marks
    from submitted_mock_answers
    where initial_selected_indices is not null
      and cardinality(initial_selected_indices) > 0
    group by session_id
  ),
  switch_totals as (
    select
      count(*)::int as mocks_tracked,
      coalesce(sum(tracked_count), 0)::int as tracked_count,
      coalesce(sum(right_to_wrong), 0)::int as right_to_wrong,
      coalesce(sum(wrong_to_right), 0)::int as wrong_to_right,
      coalesce(sum(wrong_to_wrong), 0)::int as wrong_to_wrong,
      round(coalesce(sum(net_marks), 0)::numeric, 2) as net_marks
    from switch_by_session
  )
  select
    rd.days, s.answered, s.answered_today, s.daily_done_today, r.val, subj.val,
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
  from recent_days rd, summary s, retention r, subjects subj, pacing_overall po, pacing_subjects ps, switch_totals st;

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
