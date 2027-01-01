-- Consolidate traps.progress_bundle() scans and invert traps.subject_readiness():
-- 1. Rewrite traps.subject_readiness() to aggregate traps.published question totals
--    by subject separately from traps.item_schedule (joined to traps.published and
--    traps.concepts), eliminating the O(N_bank) full-bank left join while preserving
--    double-precision 1.0 / sqrt(...) projection, 10-question minimum, rounding, and ordering.
-- 2. Consolidate traps.progress_bundle() into a single-pass SQL workflow that scans
--    traps.attempts once (my_attempts), traps.published totals once (totals), and
--    traps.item_schedule once (sched -> sched_by_subject) to derive progress, home,
--    activity (60-day IST), and readiness without changing any response payload.
begin;

create or replace function traps.subject_readiness() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_today date;
  v_target date;
  v_horizon int;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();
  v_today := traps.today();
  select p.target_sitting into v_target from traps.prefs p where p.student_id = v_student;
  v_horizon := case
    when v_target is not null and v_target > v_today then least((v_target - v_today)::int, 365)
    else 30
  end;

  return coalesce((
    with totals as (
      select c.subject, sum(t.n)::int as total
      from (
        select p.concept_id, count(*) as n
        from traps.published p
        where p.kind = 'question'
        group by p.concept_id
      ) t
      join traps.concepts c using (concept_id)
      group by c.subject
    ),
    sched_agg as (
      select
        c.subject,
        count(*)::int as studied,
        count(*) filter (where s.due_on is not null and s.due_on <= v_today)::int as due_now,
        -- FSRS-5 power-law retention curve projected to exam day: (1 + (19/81) * t / S)^(-0.5) = 1 / sqrt(1 + (19/81) * t / S)
        -- where stability S is approximated from interval_days (at 90% target retention, S ≈ interval_days)
        case when count(*) >= 10
          then round((avg(
            1.0::double precision / sqrt(
              1.0::double precision
              + (19.0::double precision / 81.0::double precision)
                * (greatest(0, (v_today - (s.last_at at time zone 'Asia/Kolkata')::date)) + v_horizon)::double precision
                / greatest(s.interval_days, 1)::double precision
            )
          ) * 100.0)::numeric)::int
          else null
        end as projected_recall
      from traps.item_schedule s
      join traps.published p on p.item_id = s.item_id and p.kind = 'question'
      join traps.concepts c on c.concept_id = p.concept_id
      where s.student_id = v_student
      group by c.subject
    ),
    agg as (
      select
        t.subject,
        t.total,
        coalesce(sa.studied, 0) as studied,
        coalesce(sa.due_now, 0) as due_now,
        sa.projected_recall
      from totals t
      left join sched_agg sa using (subject)
    )
    select jsonb_agg(jsonb_build_object(
      'subject', a.subject,
      'total', a.total,
      'studied', a.studied,
      'dueNow', a.due_now,
      'projectedRecall', a.projected_recall,
      'band', case
        when a.studied < 10 then 'insufficient'
        when a.projected_recall >= 80 then 'ready'
        when a.projected_recall >= 60 then 'close'
        else 'weak'
      end
    ) order by
      case
        when a.studied < 10 then 2
        when a.projected_recall < 60 then 0
        when a.projected_recall < 80 then 1
        else 3
      end,
      coalesce(a.projected_recall, 999) asc,
      a.subject asc
    )
    from agg a
  ), '[]'::jsonb);
end;
$$;

revoke all on function traps.subject_readiness() from public, authenticated, anon;
grant execute on function traps.subject_readiness() to recall_web;

create or replace function traps.progress_bundle() returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_plan record;
  v_base traps.diagnostics;
  v_re traps.diagnostics;
  v_today date;
  v_now timestamptz;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_activity_start timestamptz;
  v_exam text;
  v_target date;
  v_horizon int;
  v_target_sec int;
  v_target_ms int;
  v_rushed_ms constant int := 20000;
  v_days date[];
  v_streak int := 0;
  v_day date;
  v_answered int := 0;
  v_answered_today int := 0;
  v_daily_done_today int := 0;
  v_due_today int := 0;
  v_retention jsonb;
  v_subjects jsonb;
  v_pacing jsonb;
  v_answer_changes jsonb;
  v_progress jsonb;
  v_home jsonb;
  v_onboarding jsonb;
  v_concept_count int;
  v_activity jsonb;
  v_readiness jsonb;
  v_profile jsonb;
  v_recent_mocks jsonb;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();
  v_today := traps.today();
  v_now := clock_timestamp();
  v_day_start := v_today::timestamp at time zone 'Asia/Kolkata';
  v_day_end := (v_today + 1)::timestamp at time zone 'Asia/Kolkata';
  v_activity_start := (v_today - 59)::timestamp at time zone 'Asia/Kolkata';

  select * into v_plan from traps.adaptive_daily_plan(v_student);

  select * into v_base from traps.diagnostics d where d.student_id = v_student and d.kind = 'baseline';
  select * into v_re from traps.diagnostics d where d.student_id = v_student and d.kind = 'recheck';

  select p.exam, p.target_sitting into v_exam, v_target
  from traps.prefs p
  where p.student_id = v_student;
  v_exam := coalesce(v_exam, 'neetpg');
  v_target_sec := case when v_exam = 'inicet' then 54 else 63 end;
  v_target_ms := v_target_sec * 1000;
  v_horizon := case
    when v_target is not null and v_target > v_today then least((v_target - v_today)::int, 365)
    else 30
  end;

  with my_attempts as materialized (
    select
      a.id,
      a.item_id,
      a.concept_id,
      a.mode,
      a.correct,
      a.confidence,
      a.miss_reason,
      a.elapsed_ms,
      a.created_at,
      a.version_id
    from traps.attempts a
    where a.student_id = v_student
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
    where ms.student_id = v_student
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
  ),
  totals as materialized (
    select c.subject, sum(t.n)::int as total
    from (
      select p.concept_id, count(*) as n
      from traps.published p
      where p.kind = 'question'
      group by p.concept_id
    ) t
    join traps.concepts c using (concept_id)
    group by c.subject
  ),
  sched as (
    select
      c.subject,
      s.interval_days,
      s.due_on,
      greatest(0, (v_today - (s.last_at at time zone 'Asia/Kolkata')::date)) as elapsed_today,
      def.suspended_at,
      def.buried_until
    from traps.item_schedule s
    join traps.published p on p.item_id = s.item_id and p.kind = 'question'
    join traps.concepts c on c.concept_id = p.concept_id
    left join traps.item_deferrals def
      on def.student_id = s.student_id and def.item_id = s.item_id
    where s.student_id = v_student
  ),
  sched_by_subject as materialized (
    select
      subject,
      count(*)::int as seen,
      count(*) filter (where due_on is not null and due_on <= v_today)::int as due_today,
      count(*) filter (
        where due_on <= v_today
          and suspended_at is null
          and (buried_until is null or buried_until <= v_today)
      )::int as due_now_active,
      count(*) filter (where due_on <= v_today + 7)::int as slipping,
      count(*) filter (where due_on > v_today + 7 and interval_days >= 21)::int as solid,
      count(*) filter (where due_on > v_today + 7 and interval_days < 21)::int as holding,
      case when count(*) >= 10
        then round((avg(
          1.0::double precision / sqrt(
            1.0::double precision
            + (19.0::double precision / 81.0::double precision)
              * (elapsed_today + v_horizon)::double precision
              / greatest(interval_days, 1)::double precision
          )
        ) * 100.0)::numeric)::int
        else null
      end as projected_recall
    from sched
    group by subject
  ),
  sched_totals as (
    select
      coalesce(sum(due_today), 0)::int as due_today,
      coalesce(sum(due_now_active), 0)::int as due_now_active
    from sched_by_subject
  ),
  reg_val as (
    select coalesce(
      jsonb_agg(jsonb_build_object(
        'subject', t.subject,
        'total', t.total,
        'unseen', t.total - coalesce(s.seen, 0),
        'slipping', coalesce(s.slipping, 0),
        'solid', coalesce(s.solid, 0),
        'holding', coalesce(s.holding, 0)
      ) order by t.subject),
      '[]'::jsonb
    ) as val
    from totals t
    left join sched_by_subject s using (subject)
  ),
  readiness_val as (
    select coalesce(
      jsonb_agg(jsonb_build_object(
        'subject', a.subject,
        'total', a.total,
        'studied', a.studied,
        'dueNow', a.due_now,
        'projectedRecall', a.projected_recall,
        'band', case
          when a.studied < 10 then 'insufficient'
          when a.projected_recall >= 80 then 'ready'
          when a.projected_recall >= 60 then 'close'
          else 'weak'
        end
      ) order by
        case
          when a.studied < 10 then 2
          when a.projected_recall < 60 then 0
          when a.projected_recall < 80 then 1
          else 3
        end,
        coalesce(a.projected_recall, 999) asc,
        a.subject asc
      ),
      '[]'::jsonb
    ) as val
    from (
      select
        t.subject,
        t.total,
        coalesce(s.seen, 0) as studied,
        coalesce(s.due_today, 0) as due_now,
        s.projected_recall
      from totals t
      left join sched_by_subject s using (subject)
    ) a
  ),
  blind_agg as (
    select
      m.item_id,
      (array_agg(m.concept_id order by m.created_at desc, m.id desc))[1] as concept_id
    from my_attempts m
    group by m.item_id
    having not (array_agg(m.correct order by m.created_at desc, m.id desc))[1]
      and max(m.created_at) filter (where not m.correct and m.confidence = 'sure')
          > coalesce(max(m.created_at) filter (where m.correct), '-infinity'::timestamptz)
  ),
  blind as materialized (
    select b.item_id, c.subject
    from blind_agg b
    join traps.published p on p.item_id = b.item_id and p.kind = 'question'
    join traps.concepts c on c.concept_id = b.concept_id
    where not exists (
      select 1 from traps.item_deferrals def
      where def.student_id = v_student and def.item_id = b.item_id
        and (def.suspended_at is not null or def.buried_until > v_today)
    )
  ),
  blind_val as (
    select jsonb_build_object(
      'count', (select count(*)::int from blind),
      'subjects', coalesce((
        select jsonb_agg(jsonb_build_object('subject', subject, 'count', n) order by n desc, subject)
        from (select subject, count(*)::int as n from blind group by subject) x
      ), '[]'::jsonb)
    ) as val
  ),
  miss_reasons_val as (
    select coalesce(jsonb_object_agg(miss_reason, n), '{}'::jsonb) as val
    from (
      select m.miss_reason, count(*)::int as n
      from my_attempts m
      where m.miss_reason is not null
        and m.created_at > v_now - interval '30 days'
      group by m.miss_reason
    ) r
  ),
  activity_counts as (
    select
      (m.created_at at time zone 'Asia/Kolkata')::date as day,
      count(*)::int as answered,
      count(*) filter (where m.correct)::int as correct
    from my_attempts m
    where m.created_at >= v_activity_start
    group by 1
  ),
  activity_val as (
    select jsonb_agg(
      jsonb_build_object('day', d.day, 'answered', coalesce(a.answered, 0), 'correct', coalesce(a.correct, 0))
      order by d.day
    ) as val
    from (select (v_today - g)::date as day from generate_series(0, 59) g) d
    left join activity_counts a on a.day = d.day
  )
  select
    rd.days,
    s.answered,
    s.answered_today,
    s.daily_done_today,
    sct.due_today,
    r.val,
    subj.val,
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
    ),
    jsonb_build_object(
      'today', v_today,
      'dueNow', sct.due_now_active,
      'register', rv.val,
      'blindSpots', bv.val,
      'missReasons', mrv.val
    ),
    av.val,
    rdv.val
  into
    v_days,
    v_answered,
    v_answered_today,
    v_daily_done_today,
    v_due_today,
    v_retention,
    v_subjects,
    v_pacing,
    v_answer_changes,
    v_home,
    v_activity,
    v_readiness
  from recent_days rd,
    summary s,
    sched_totals sct,
    retention r,
    subjects subj,
    pacing_overall po,
    pacing_subjects ps,
    switch_totals st,
    reg_val rv,
    blind_val bv,
    miss_reasons_val mrv,
    activity_val av,
    readiness_val rdv;

  v_day := v_today;
  if v_days is not null and not (v_day = any(v_days)) then v_day := v_day - 1; end if;
  while v_days is not null and v_day = any(v_days) loop
    v_streak := v_streak + 1;
    v_day := v_day - 1;
  end loop;

  v_progress := jsonb_build_object(
    'streak', v_streak,
    'answered', v_answered,
    'answeredToday', v_answered_today,
    'dailyDoneToday', v_daily_done_today,
    'dueToday', v_due_today,
    'dailySize', v_plan.daily_target,
    'missedDays', v_plan.missed_days,
    'subjects', v_subjects,
    'retention', v_retention,
    'pacing', v_pacing,
    'answerChanges', v_answer_changes,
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

  v_onboarding := traps.onboarding_state_with_plan(v_student, v_plan.daily_target);
  select count(*)::int
  into v_concept_count
  from traps.student_concepts sc
  join traps.concepts c on c.concept_id = sc.concept_id
  where sc.student_id = v_student;
  v_profile := traps.study_profile_with_plan(
    v_student,
    v_plan.daily_target,
    v_plan.review_target,
    v_plan.new_target,
    v_plan.missed_days
  );
  v_recent_mocks := traps.recent_mocks(20);

  return jsonb_build_object(
    'progress', v_progress,
    'home', v_home,
    'onboarding', v_onboarding,
    'conceptCount', v_concept_count,
    'activity', v_activity,
    'readiness', v_readiness,
    'profile', v_profile,
    'recentMocks', v_recent_mocks
  );
end;
$$;

revoke all on function traps.progress_bundle()
  from public, authenticated, anon;
grant execute on function traps.progress_bundle()
  to recall_web, recall_student;

commit;
