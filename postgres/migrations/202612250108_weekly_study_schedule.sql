begin;

-- Weekly rest days and per-weekday study budgets:
-- Adds nullable weekly_schedule (smallint[7], 1=Mon .. 7=Sun matching ISODOW) to traps.prefs,
-- aligns traps.recent_missed_days, traps.adaptive_plan_core, traps.save_planner,
-- traps.study_profile_with_plan, traps.export_my_data, and traps.reminder_candidates.

alter table traps.prefs
  add column if not exists weekly_schedule smallint[] default null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'prefs_weekly_schedule_check'
      and conrelid = 'traps.prefs'::regclass
  ) then
    alter table traps.prefs
      add constraint prefs_weekly_schedule_check check (
        weekly_schedule is null
        or (
          array_length(weekly_schedule, 1) = 7
          and array_lower(weekly_schedule, 1) = 1
          and weekly_schedule[1] is not null and (weekly_schedule[1] = 0 or weekly_schedule[1] between 15 and 360)
          and weekly_schedule[2] is not null and (weekly_schedule[2] = 0 or weekly_schedule[2] between 15 and 360)
          and weekly_schedule[3] is not null and (weekly_schedule[3] = 0 or weekly_schedule[3] between 15 and 360)
          and weekly_schedule[4] is not null and (weekly_schedule[4] = 0 or weekly_schedule[4] between 15 and 360)
          and weekly_schedule[5] is not null and (weekly_schedule[5] = 0 or weekly_schedule[5] between 15 and 360)
          and weekly_schedule[6] is not null and (weekly_schedule[6] = 0 or weekly_schedule[6] between 15 and 360)
          and weekly_schedule[7] is not null and (weekly_schedule[7] = 0 or weekly_schedule[7] between 15 and 360)
          and (
            weekly_schedule[1] + weekly_schedule[2] + weekly_schedule[3] +
            weekly_schedule[4] + weekly_schedule[5] + weekly_schedule[6] +
            weekly_schedule[7]
          ) > 0
        )
      );
  end if;
end;
$$;

-- 1. Rest-day-aware traps.recent_missed_days() evaluated in learner's reminder_tz (default Asia/Kolkata)
create or replace function traps.recent_missed_days(p_student uuid) returns int
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_tz text;
  v_weekly smallint[];
  v_today date;
  v_today_start timestamptz;
  v_window_start timestamptz;
  v_last_day date;
  v_missed int := 0;
begin
  select traps.safe_reminder_tz(p.reminder_tz), p.weekly_schedule
  into v_tz, v_weekly
  from traps.prefs p
  where p.student_id = p_student;

  v_tz := coalesce(v_tz, 'Asia/Kolkata');
  v_today := (clock_timestamp() at time zone v_tz)::date;
  v_today_start := v_today::timestamp at time zone v_tz;
  v_window_start := clock_timestamp() - interval '60 days';

  select (a.created_at at time zone v_tz)::date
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

  if v_weekly is null then
    return least(greatest((v_today - 1 - v_last_day)::int, 0), 14);
  end if;

  select least(count(*)::int, 14)
  into v_missed
  from generate_series(greatest(v_last_day + 1, v_today - 60), v_today - 1, interval '1 day') as gs(d)
  where v_weekly[extract(isodow from gs.d::date)::int] > 0;

  return coalesce(v_missed, 0);
end;
$$;

-- 2. Weekly-schedule-aware traps.adaptive_plan_core() keeping strict parity with buildCountdownPlan
create or replace function traps.adaptive_plan_core(
  p_student uuid,
  p_total_published int,
  out daily_target int,
  out review_target int,
  out new_target int,
  out missed_days int,
  out has_plan boolean,
  out explicit_review_cap int,
  out explicit_new_cap int
) returns record
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_target date;
  v_daily_minutes int;
  v_weekly smallint[];
  v_tz text;
  v_new_cap int;
  v_rev_cap int;
  v_today date;
  v_local_today date;
  v_today_dow int;
  v_today_minutes int;
  v_days_left int;
  v_buffer_days int := 7;
  v_in_buffer boolean;
  v_span_days int;
  v_full_weeks int;
  v_rem_days int;
  v_active_per_week int := 7;
  v_rem_active int := 0;
  v_i int;
  v_dow int;
  v_scheduled_study_days int;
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
  v_default_size int;
  v_actual_due int;
  v_max_target int;
begin
  missed_days := traps.recent_missed_days(p_student);
  v_today := traps.today();

  select
    p.target_sitting,
    coalesce(p.daily_minutes, 60),
    p.weekly_schedule,
    traps.safe_reminder_tz(p.reminder_tz),
    p.daily_new_cap,
    p.daily_review_cap
  into v_target, v_daily_minutes, v_weekly, v_tz, v_new_cap, v_rev_cap
  from traps.prefs p
  where p.student_id = p_student;

  v_daily_minutes := coalesce(v_daily_minutes, 60);
  v_tz := coalesce(v_tz, 'Asia/Kolkata');
  v_local_today := (clock_timestamp() at time zone v_tz)::date;
  v_today_dow := extract(isodow from v_local_today)::int;
  v_today_minutes := case
    when v_weekly is not null then v_weekly[v_today_dow]::int
    else v_daily_minutes
  end;

  explicit_review_cap := v_rev_cap;
  explicit_new_cap := v_new_cap;

  -- Scheduled rest day: zero mandatory target while preserving manual extra practice.
  if v_today_minutes = 0 then
    has_plan := v_target is not null;
    daily_target := 0;
    review_target := 0;
    new_target := 0;
    return;
  end if;

  -- Without an exam date: preserve 20-question default when no explicit caps are set,
  -- or apply explicit caps when either cap is configured.
  if v_target is null then
    has_plan := false;
    v_default_size := traps.daily_size();

    if v_rev_cap is null and v_new_cap is null then
      daily_target := v_default_size;
      review_target := v_default_size;
      new_target := v_default_size;
      return;
    end if;

    if v_rev_cap is not null and v_new_cap is not null then
      review_target := v_rev_cap;
      new_target := v_new_cap;
      daily_target := greatest(1, v_rev_cap + v_new_cap);
      return;
    end if;

    select count(*)::int into v_due_now
    from traps.item_schedule s
    join traps.published p on p.item_id = s.item_id and p.kind = 'question'
    join traps.concepts c on c.concept_id = p.concept_id
    where s.student_id = p_student and s.due_on <= v_today
      and not exists (
        select 1 from traps.item_deferrals def
        where def.student_id = p_student and def.item_id = s.item_id
          and (def.suspended_at is not null or def.buried_until > v_today)
      );

    if v_rev_cap is not null then
      v_actual_due := least(v_due_now, v_rev_cap);
      review_target := v_rev_cap;
      new_target := greatest(0, v_default_size - v_actual_due);
      daily_target := greatest(1, v_actual_due + new_target);
    else
      v_actual_due := least(v_due_now, v_default_size);
      review_target := v_default_size;
      new_target := v_new_cap;
      daily_target := greatest(1, v_actual_due + v_new_cap);
    end if;
    return;
  end if;

  has_plan := true;
  v_days_left := greatest(0, (v_target - v_local_today)::int);
  v_in_buffer := v_days_left <= v_buffer_days;
  v_span_days := case
    when v_days_left > v_buffer_days then v_days_left - v_buffer_days
    else v_days_left
  end;

  if v_weekly is null then
    v_scheduled_study_days := v_span_days;
  else
    v_active_per_week := 0;
    for v_i in 1..7 loop
      if v_weekly[v_i] > 0 then
        v_active_per_week := v_active_per_week + 1;
      end if;
    end loop;

    v_full_weeks := v_span_days / 7;
    v_rem_days := v_span_days % 7;
    v_rem_active := 0;
    for v_i in 0..(v_rem_days - 1) loop
      v_dow := ((v_today_dow - 1 + v_i) % 7) + 1;
      if v_weekly[v_dow] > 0 then
        v_rem_active := v_rem_active + 1;
      end if;
    end loop;
    v_scheduled_study_days := v_full_weeks * v_active_per_week + v_rem_active;
  end if;

  v_base_study_days := greatest(1, v_scheduled_study_days);
  v_effective_days := greatest(1, v_base_study_days - missed_days);
  v_budget := greatest(5, least(100, floor(v_today_minutes::numeric / 1.5)::int));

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

  -- Total published questions via index-only scan on published_question_concept_item_idx, unless a
  -- caller working through many students already counted them.
  v_total_published := p_total_published;
  if v_total_published is null then
    select count(*)::int
    into v_total_published
    from traps.published p
    join traps.concepts c on c.concept_id = p.concept_id
    where p.kind = 'question';
  end if;

  v_total_unseen := greatest(0, v_total_published - v_scheduled_pub - v_unscheduled_attempted);

  v_is_maint := v_total_unseen = 0;
  v_review_cap := case
    when v_rev_cap is not null then v_rev_cap
    when v_in_buffer or v_is_maint then v_budget
    else floor(v_budget * 0.6)::int
  end;

  if v_is_maint then
    v_maint_need := v_due_now + ceil(v_total_holding::numeric / v_effective_days)::int;
    v_fallback_solid := case
      when v_maint_need = 0 and v_total_solid > 0 then ceil(v_total_solid::numeric / v_effective_days)::int
      else 0
    end;
    review_target := least(
      case when v_rev_cap is not null then v_rev_cap else v_budget end,
      case when v_maint_need > 0 then v_maint_need else v_fallback_solid end
    );
  else
    review_target := least(v_due_now, v_review_cap);
  end if;

  v_remaining_budget := greatest(0, v_budget - review_target);
  v_required_new := case
    when v_total_unseen > 0 then ceil(v_total_unseen::numeric / v_effective_days)::int
    else 0
  end;

  if v_new_cap is not null then
    if v_rev_cap is not null then
      new_target := least(v_required_new, v_new_cap);
    else
      new_target := least(v_required_new, v_remaining_budget, v_new_cap);
    end if;
  else
    new_target := least(v_required_new, v_remaining_budget);
  end if;

  v_max_target := case when v_rev_cap is not null or v_new_cap is not null then 700 else 100 end;
  daily_target := greatest(1, least(v_max_target, review_target + new_target));
  if review_target + new_target = 0 then
    if v_rev_cap is null and v_new_cap is null then
      daily_target := least(v_budget, traps.daily_size());
    else
      daily_target := greatest(1, least(v_max_target, coalesce(v_rev_cap, v_budget) + coalesce(v_new_cap, 0)));
    end if;
  end if;
end;
$$;

-- 3. Extend traps.save_planner with optional weekly_schedule (backward compatible with 2-arg calls)
drop function if exists traps.save_planner(date, int);

create or replace function traps.save_planner(
  p_target_sitting date,
  p_daily_minutes int,
  p_weekly_schedule smallint[] default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_min_date date;
  v_max_date date;
  v_plan record;
  v_active_days int := 0;
  v_i int;
  v_val int;
  v_saved_weekly smallint[];
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if p_daily_minutes is null or p_daily_minutes < 15 or p_daily_minutes > 360 then
    raise exception 'invalid daily minutes' using errcode = '22023';
  end if;

  if p_weekly_schedule is not null then
    if array_length(p_weekly_schedule, 1) is distinct from 7
      or array_lower(p_weekly_schedule, 1) is distinct from 1 then
      raise exception 'invalid weekly schedule' using errcode = '22023';
    end if;

    for v_i in 1..7 loop
      v_val := p_weekly_schedule[v_i];
      if v_val is null or (v_val <> 0 and (v_val < 15 or v_val > 360)) then
        raise exception 'invalid weekly schedule' using errcode = '22023';
      end if;
      if v_val > 0 then
        v_active_days := v_active_days + 1;
      end if;
    end loop;

    if v_active_days < 1 then
      raise exception 'at least one active study day is required' using errcode = '22023';
    end if;
  end if;

  v_min_date := date_trunc('month', traps.today())::date;
  v_max_date := date '2100-12-31';

  if p_target_sitting is not null and (p_target_sitting < v_min_date or p_target_sitting > v_max_date) then
    raise exception 'target sitting out of range' using errcode = '22023';
  end if;

  v_student := gate.actor();

  insert into traps.prefs (student_id, target_sitting, daily_minutes, weekly_schedule)
  values (v_student, p_target_sitting, p_daily_minutes::smallint, p_weekly_schedule)
  on conflict (student_id) do update
    set target_sitting = excluded.target_sitting,
        daily_minutes = excluded.daily_minutes,
        weekly_schedule = coalesce(excluded.weekly_schedule, traps.prefs.weekly_schedule)
  returning weekly_schedule into v_saved_weekly;

  select * into v_plan from traps.adaptive_daily_plan(v_student);

  return jsonb_build_object(
    'targetSitting', to_char(p_target_sitting, 'YYYY-MM-DD'),
    'dailyMinutes', p_daily_minutes,
    'weeklySchedule', to_jsonb(v_saved_weekly),
    'dailyTarget', v_plan.daily_target,
    'missedDays', v_plan.missed_days
  );
end;
$$;

revoke all on function traps.save_planner(date, int, smallint[]) from public, authenticated, anon;
grant execute on function traps.save_planner(date, int, smallint[]) to recall_web, recall_student;

-- 4. Expose weeklySchedule in study_profile_with_plan and export_my_data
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
      'theme', p.theme,
      'textSize', p.text_size,
      'targetSitting', to_char(p.target_sitting, 'YYYY-MM-DD'),
      'dailyMinutes', p.daily_minutes,
      'weeklySchedule', to_jsonb(p.weekly_schedule),
      'reminderTz', p.reminder_tz,
      'reminderEnabled', p.reminder_enabled,
      'reminderChannel', p.reminder_channel,
      'hasPushSubscription', v_has_push,
      'dailyTarget', p_daily_target,
      'reviewTarget', p_review_target,
      'newTarget', p_new_target,
      'missedDays', p_missed_days,
      'dailyNewCap', p.daily_new_cap,
      'dailyReviewCap', p.daily_review_cap,
      'desiredRetention', p.desired_retention,
      'leechThreshold', p.leech_threshold,
      'leechAction', p.leech_action
    )
    from traps.prefs p where p.student_id = p_student
  ), jsonb_build_object(
    'exam', 'neetpg',
    'showMarks', false,
    'reminder', null,
    'theme', 'system',
    'textSize', 'm',
    'targetSitting', null,
    'dailyMinutes', 60,
    'weeklySchedule', null,
    'reminderTz', 'Asia/Kolkata',
    'reminderEnabled', false,
    'reminderChannel', 'email',
    'hasPushSubscription', v_has_push,
    'dailyTarget', p_daily_target,
    'reviewTarget', p_review_target,
    'newTarget', p_new_target,
    'missedDays', p_missed_days,
    'dailyNewCap', null,
    'dailyReviewCap', null,
    'desiredRetention', 90,
    'leechThreshold', 8,
    'leechAction', 'suspend'
  ));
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

-- 5. Suppress reminder candidates on scheduled rest days in learner's local reminder_tz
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
      from traps.push_subscriptions ps
      where ps.student_id = a.student_id
    ), '[]'::jsonb)
  )), '[]'::jsonb)
  into v_result
  from actionable a;

  return v_result;
end;
$$;

commit;
