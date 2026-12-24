begin;

-- Invert adaptive planner queries to use existing indexes instead of full-bank scans,
-- hoist scalar daily target lookup out of onboarding_state() HAVING, and share one
-- adaptive_daily_plan() computation across composite Home and Progress page bundles.

-- 1. Sargable index-backed traps.recent_missed_days() using attempts_student_created_idx
create or replace function traps.recent_missed_days(p_student uuid) returns int
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_today date;
  v_today_start timestamptz;
  v_window_start timestamptz;
  v_last_day date;
begin
  v_today := traps.today();
  v_today_start := v_today::timestamp at time zone 'Asia/Kolkata';
  v_window_start := clock_timestamp() - interval '60 days';

  select (a.created_at at time zone 'Asia/Kolkata')::date
  into v_last_day
  from traps.attempts a
  where a.student_id = p_student
    and a.created_at < v_today_start
    and a.created_at > v_window_start
  order by a.created_at desc
  limit 1;

  if v_last_day is null or v_last_day >= v_today - 1 then
    return 0;
  end if;

  return least(greatest((v_today - 1 - v_last_day)::int, 0), 14);
end;
$$;

-- 2. Inverted traps.adaptive_daily_plan() aggregating student schedules/attempts + index-only bank count
create or replace function traps.adaptive_daily_plan(
  p_student uuid,
  out daily_target int,
  out review_target int,
  out new_target int,
  out missed_days int,
  out has_plan boolean
) returns record
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_target date;
  v_daily_minutes int;
  v_today date;
  v_days_left int;
  v_buffer_days int := 7;
  v_in_buffer boolean;
  v_base_study_days int;
  v_effective_days int;
  v_budget int;
  v_due_now int;
  v_total_unseen int;
  v_total_holding int;
  v_total_solid int;
  v_scheduled_pub int;
  v_unscheduled_attempted int;
  v_total_published int;
  v_is_maint boolean;
  v_review_cap int;
  v_maint_need int;
  v_fallback_solid int;
  v_remaining_budget int;
  v_required_new int;
begin
  missed_days := traps.recent_missed_days(p_student);

  select p.target_sitting, coalesce(p.daily_minutes, 60)
  into v_target, v_daily_minutes
  from traps.prefs p
  where p.student_id = p_student;

  if v_target is null then
    has_plan := false;
    daily_target := traps.daily_size();
    review_target := traps.daily_size();
    new_target := traps.daily_size();
    return;
  end if;

  has_plan := true;
  v_today := traps.today();
  v_days_left := greatest(0, (v_target - v_today)::int);
  v_in_buffer := v_days_left <= v_buffer_days;
  v_base_study_days := case
    when v_days_left > v_buffer_days then greatest(1, v_days_left - v_buffer_days)
    else greatest(1, v_days_left)
  end;
  v_effective_days := greatest(1, v_base_study_days - missed_days);
  v_budget := greatest(5, least(100, floor(v_daily_minutes::numeric / 1.5)::int));

  -- Aggregate scheduled coverage counts and unscheduled attempted published items
  -- in one pass over the student's item_schedule (joined to traps.published by PK)
  with sched as materialized (
    select s.item_id, s.due_on, s.interval_days
    from traps.item_schedule s
    where s.student_id = p_student
  ),
  sched_pub as (
    select
      count(*) filter (where s.due_on <= v_today)::int as due_now,
      count(*) filter (where s.due_on > v_today and s.interval_days < 14)::int as holding,
      count(*) filter (where s.due_on > v_today and s.interval_days >= 14)::int as solid,
      count(*)::int as scheduled_pub
    from sched s
    join traps.published p on p.item_id = s.item_id and p.kind = 'question'
    join traps.concepts c on c.concept_id = p.concept_id
  ),
  unsched_pub as (
    select count(*)::int as unsched_attempted
    from (
      select distinct a.item_id
      from traps.attempts a
      where a.student_id = p_student
        and not exists (select 1 from sched s where s.item_id = a.item_id)
    ) at
    join traps.published p on p.item_id = at.item_id and p.kind = 'question'
    join traps.concepts c on c.concept_id = p.concept_id
  )
  select sp.due_now, sp.holding, sp.solid, sp.scheduled_pub, up.unsched_attempted
  into v_due_now, v_total_holding, v_total_solid, v_scheduled_pub, v_unscheduled_attempted
  from sched_pub sp, unsched_pub up;

  -- Total published questions via index-only scan on published_question_concept_item_idx
  select count(*)::int
  into v_total_published
  from traps.published p
  join traps.concepts c on c.concept_id = p.concept_id
  where p.kind = 'question';

  v_total_unseen := greatest(0, v_total_published - v_scheduled_pub - v_unscheduled_attempted);

  v_is_maint := v_total_unseen = 0;
  v_review_cap := case
    when v_in_buffer or v_is_maint then v_budget
    else floor(v_budget * 0.6)::int
  end;

  if v_is_maint then
    v_maint_need := v_due_now + ceil(v_total_holding::numeric / v_effective_days)::int;
    v_fallback_solid := case
      when v_maint_need = 0 and v_total_solid > 0 then ceil(v_total_solid::numeric / v_effective_days)::int
      else 0
    end;
    review_target := least(v_budget, case when v_maint_need > 0 then v_maint_need else v_fallback_solid end);
  else
    review_target := least(v_due_now, v_review_cap);
  end if;

  v_remaining_budget := greatest(0, v_budget - review_target);
  v_required_new := case
    when v_total_unseen > 0 then ceil(v_total_unseen::numeric / v_effective_days)::int
    else 0
  end;
  new_target := least(v_required_new, v_remaining_budget);
  daily_target := greatest(1, least(100, review_target + new_target));
  if review_target + new_target = 0 then
    daily_target := least(v_budget, traps.daily_size());
  end if;
end;
$$;

-- 3. Shared internal helpers accepting precomputed adaptive plan fields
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
begin
  v_today := traps.today();
  v_now := clock_timestamp();
  v_day_start := v_today::timestamp at time zone 'Asia/Kolkata';
  v_day_end := (v_today + 1)::timestamp at time zone 'Asia/Kolkata';

  select * into v_base from traps.diagnostics d where d.student_id = p_student and d.kind = 'baseline';
  select * into v_re from traps.diagnostics d where d.student_id = p_student and d.kind = 'recheck';

  with my_attempts as materialized (
    select
      a.concept_id,
      a.mode,
      a.correct,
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
  )
  select s.days, s.answered, s.answered_today, s.daily_done_today, s.retention, subj.val
  into v_days, v_answered, v_answered_today, v_daily_done_today, v_retention, v_subjects
  from summary s, subjects subj;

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

create or replace function traps.study_profile_with_plan(
  p_student uuid,
  p_daily_target int,
  p_review_target int,
  p_new_target int,
  p_missed_days int
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_has_push boolean;
begin
  v_has_push := exists (select 1 from traps.push_subscriptions ps where ps.student_id = p_student);

  return coalesce((
    select jsonb_build_object(
      'exam', p.exam,
      'showMarks', p.show_marks,
      'reminder', p.reminder,
      'targetSitting', to_char(p.target_sitting, 'YYYY-MM-DD'),
      'dailyMinutes', p.daily_minutes,
      'reminderTz', p.reminder_tz,
      'reminderEnabled', p.reminder_enabled,
      'reminderChannel', p.reminder_channel,
      'hasPushSubscription', v_has_push,
      'dailyTarget', p_daily_target,
      'reviewTarget', p_review_target,
      'newTarget', p_new_target,
      'missedDays', p_missed_days
    )
    from traps.prefs p where p.student_id = p_student
  ), jsonb_build_object(
    'exam', 'neetpg',
    'showMarks', false,
    'reminder', null,
    'targetSitting', null,
    'dailyMinutes', 60,
    'reminderTz', 'Asia/Kolkata',
    'reminderEnabled', false,
    'reminderChannel', 'email',
    'hasPushSubscription', v_has_push,
    'dailyTarget', p_daily_target,
    'reviewTarget', p_review_target,
    'newTarget', p_new_target,
    'missedDays', p_missed_days
  ));
end;
$$;

create or replace function traps.onboarding_state_with_plan(
  p_student uuid,
  p_daily_target int default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_pref traps.prefs%rowtype;
  v_has_activity boolean;
  v_baseline_done boolean;
  v_daily_done boolean := false;
  v_daily_size int;
  v_blind_spot_redone boolean;
  v_gt_logged boolean;
begin
  insert into traps.prefs (student_id, onboarding_started_at)
  values (p_student, clock_timestamp())
  on conflict (student_id) do update
    set onboarding_started_at = coalesce(traps.prefs.onboarding_started_at, excluded.onboarding_started_at)
  returning * into v_pref;

  v_has_activity :=
    exists (select 1 from traps.attempts where student_id = p_student)
    or exists (select 1 from traps.diagnostics where student_id = p_student)
    or exists (select 1 from traps.gt_logs where student_id = p_student);

  v_baseline_done := exists (
    select 1 from traps.diagnostics d
    where d.student_id = p_student and d.kind = 'baseline' and d.finished_at is not null
  );

  -- Skip planner lookup when student has no daily attempts; otherwise hoist scalar threshold out of HAVING
  if exists (
    select 1 from traps.attempts a
    where a.student_id = p_student and a.mode = 'daily'
  ) then
    if p_daily_target is not null then
      v_daily_size := p_daily_target;
    else
      v_daily_size := traps.student_daily_size(p_student);
    end if;

    v_daily_done := exists (
      select 1 from traps.attempts a
      where a.student_id = p_student and a.mode = 'daily'
      group by (a.created_at at time zone 'Asia/Kolkata')::date
      having count(*) >= v_daily_size
    );
  end if;

  v_blind_spot_redone := exists (
    select 1 from traps.attempts p
    where p.student_id = p_student and p.mode = 'practice'
      and exists (
        select 1 from traps.attempts b
        where b.student_id = p_student and b.concept_id = p.concept_id
          and b.confidence = 'sure' and b.correct = false
          and (b.created_at < p.created_at or (b.created_at = p.created_at and b.id < p.id))
      )
  );

  v_gt_logged := exists (select 1 from traps.gt_logs g where g.student_id = p_student);

  return jsonb_build_object(
    'exam', v_pref.exam,
    'targetSitting', to_char(v_pref.target_sitting, 'YYYY-MM-DD'),
    'dailyMinutes', v_pref.daily_minutes,
    'step', v_pref.onboarding_step,
    'version', v_pref.onboarding_version,
    'startedAt', v_pref.onboarding_started_at,
    'completedAt', v_pref.onboarding_completed_at,
    'skippedAt', v_pref.onboarding_skipped_at,
    'seenTips', to_jsonb(v_pref.seen_tips),
    'tipsMuted', v_pref.tips_muted,
    'firstWeekDismissedAt', v_pref.first_week_dismissed_at,
    'hasActivity', v_has_activity,
    'firstWeek', jsonb_build_object(
      'baselineDone', v_baseline_done,
      'dailyDone', v_daily_done,
      'blindSpotRedone', v_blind_spot_redone,
      'gtLogged', v_gt_logged
    )
  );
end;
$$;

revoke all on function
  traps.progress_with_plan(uuid, int, int),
  traps.study_profile_with_plan(uuid, int, int, int, int),
  traps.onboarding_state_with_plan(uuid, int)
  from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

-- 4. Keep standalone RPCs backward-compatible by delegating to the shared helpers
create or replace function traps.progress() returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_plan record;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  select * into v_plan from traps.adaptive_daily_plan(v_student);
  return traps.progress_with_plan(v_student, v_plan.daily_target, v_plan.missed_days);
end;
$$;

create or replace function traps.study_profile() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_plan record;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  select * into v_plan from traps.adaptive_daily_plan(v_student);
  return traps.study_profile_with_plan(
    v_student,
    v_plan.daily_target,
    v_plan.review_target,
    v_plan.new_target,
    v_plan.missed_days
  );
end;
$$;

create or replace function traps.onboarding_state() returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  return traps.onboarding_state_with_plan(gate.actor(), null);
end;
$$;

-- 5. Composite bundle RPCs computing traps.adaptive_daily_plan() once per page load
create or replace function traps.home_bundle(p_include_onboarding boolean default true) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_plan record;
  v_trap_summary jsonb;
  v_progress jsonb;
  v_home jsonb;
  v_activity jsonb;
  v_onboarding jsonb := null;
  v_queues jsonb;
  v_resolved_issues int;
  v_profile jsonb;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();
  select * into v_plan from traps.adaptive_daily_plan(v_student);

  v_trap_summary := traps.today_trap_summary();
  v_progress := traps.progress_with_plan(v_student, v_plan.daily_target, v_plan.missed_days);
  v_home := traps.home();
  v_activity := traps.activity(7);
  if coalesce(p_include_onboarding, false) then
    v_onboarding := traps.onboarding_state_with_plan(v_student, v_plan.daily_target);
  end if;
  v_queues := traps.queue_counts();
  v_resolved_issues := traps.resolved_issues_count();
  v_profile := traps.study_profile_with_plan(
    v_student,
    v_plan.daily_target,
    v_plan.review_target,
    v_plan.new_target,
    v_plan.missed_days
  );

  return jsonb_build_object(
    'trapSummary', v_trap_summary,
    'progress', v_progress,
    'home', v_home,
    'activity', v_activity,
    'onboarding', v_onboarding,
    'queues', v_queues,
    'resolvedIssues', v_resolved_issues,
    'profile', v_profile
  );
end;
$$;

create or replace function traps.progress_bundle() returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_plan record;
  v_progress jsonb;
  v_home jsonb;
  v_onboarding jsonb;
  v_overview jsonb;
  v_activity jsonb;
  v_readiness jsonb;
  v_profile jsonb;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();
  select * into v_plan from traps.adaptive_daily_plan(v_student);

  v_progress := traps.progress_with_plan(v_student, v_plan.daily_target, v_plan.missed_days);
  v_home := traps.home();
  v_onboarding := traps.onboarding_state_with_plan(v_student, v_plan.daily_target);
  v_overview := traps.overview();
  v_activity := traps.activity(60);
  v_readiness := traps.subject_readiness();
  v_profile := traps.study_profile_with_plan(
    v_student,
    v_plan.daily_target,
    v_plan.review_target,
    v_plan.new_target,
    v_plan.missed_days
  );

  return jsonb_build_object(
    'progress', v_progress,
    'home', v_home,
    'onboarding', v_onboarding,
    'overview', v_overview,
    'activity', v_activity,
    'readiness', v_readiness,
    'profile', v_profile
  );
end;
$$;

revoke all on function traps.home_bundle(boolean), traps.progress_bundle()
  from public, authenticated, anon;
grant execute on function traps.home_bundle(boolean), traps.progress_bundle()
  to recall_web, recall_student;

commit;
