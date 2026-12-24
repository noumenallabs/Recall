begin;

-- Filter reminder candidates in SQL before per-student calculations, make dailyDoneToday
-- sargable on attempts_student_created_idx, eliminate per-student full-bank scans of
-- traps.published, and add batched mark_reminded_batch RPC.

-- 1. Partial index on traps.prefs for active reminder rows only
create index if not exists prefs_active_reminders_idx
  on traps.prefs (student_id, last_reminded_on)
  where reminder_enabled = true and reminder is not null;

-- 2. Internal helper: validate IANA timezone name once per distinct timezone, falling back to Asia/Kolkata
create or replace function traps.safe_reminder_tz(p_tz text) returns text
language plpgsql stable set search_path = pg_catalog as $$
declare
  v_tz text := coalesce(nullif(trim(p_tz), ''), 'Asia/Kolkata');
begin
  perform clock_timestamp() at time zone v_tz;
  return v_tz;
exception when invalid_parameter_value then
  return 'Asia/Kolkata';
end;
$$;

-- 3. Internal helper: compute a student's adaptive daily size without scanning traps.published.
-- Uses precomputed p_total_published and PK lookups into traps.published for only this student's
-- scheduled/attempted items, preserving exact parity with traps.adaptive_daily_plan.
create or replace function traps.student_daily_size_fast(
  p_student uuid,
  p_target_sitting date,
  p_daily_minutes int,
  p_today date,
  p_total_published int
) returns int
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_daily_minutes int;
  v_today_start_ist timestamptz;
  v_last_day date;
  v_missed_days int := 0;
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
  v_total_seen int;
  v_is_maint boolean;
  v_review_cap int;
  v_maint_need int;
  v_fallback_solid int;
  v_review_target int;
  v_remaining_budget int;
  v_required_new int;
  v_new_target int;
  v_daily_target int;
begin
  if p_target_sitting is null then
    return traps.daily_size();
  end if;

  v_daily_minutes := coalesce(p_daily_minutes, 60);
  v_today_start_ist := (p_today::timestamp at time zone 'Asia/Kolkata');

  -- Sargable lookup on attempts_student_created_idx for recent missed days strictly before v_today
  select (max(a.created_at) at time zone 'Asia/Kolkata')::date
  into v_last_day
  from traps.attempts a
  where a.student_id = p_student
    and a.created_at < v_today_start_ist
    and a.created_at > clock_timestamp() - interval '60 days';

  if v_last_day is not null and v_last_day < p_today - 1 then
    v_missed_days := least(greatest((p_today - 1 - v_last_day)::int, 0), 14);
  end if;

  v_days_left := greatest(0, (p_target_sitting - p_today)::int);
  v_in_buffer := v_days_left <= v_buffer_days;
  v_base_study_days := case
    when v_days_left > v_buffer_days then greatest(1, v_days_left - v_buffer_days)
    else greatest(1, v_days_left)
  end;
  v_effective_days := greatest(1, v_base_study_days - v_missed_days);
  v_budget := greatest(5, least(100, floor(v_daily_minutes::numeric / 1.5)::int));

  -- Count student's scheduled and seen published questions via PK lookups into traps.published
  with sched as (
    select s.item_id, s.due_on, s.interval_days
    from traps.item_schedule s
    join traps.published pub on pub.item_id = s.item_id and pub.kind = 'question'
    join traps.concepts c on c.concept_id = pub.concept_id
    where s.student_id = p_student
  ),
  attempted_only as (
    select distinct a.item_id
    from traps.attempts a
    join traps.published pub on pub.item_id = a.item_id and pub.kind = 'question'
    join traps.concepts c on c.concept_id = pub.concept_id
    where a.student_id = p_student
      and not exists (select 1 from sched s where s.item_id = a.item_id)
  )
  select
    count(*) filter (where s.due_on <= p_today)::int,
    count(*) filter (where s.due_on > p_today and s.interval_days < 14)::int,
    count(*) filter (where s.due_on > p_today and s.interval_days >= 14)::int,
    count(*)::int + (select count(*)::int from attempted_only)
  into v_due_now, v_total_holding, v_total_solid, v_total_seen
  from sched s;

  v_total_unseen := greatest(0, coalesce(p_total_published, 0) - coalesce(v_total_seen, 0));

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
    v_review_target := least(v_budget, case when v_maint_need > 0 then v_maint_need else v_fallback_solid end);
  else
    v_review_target := least(v_due_now, v_review_cap);
  end if;

  v_remaining_budget := greatest(0, v_budget - v_review_target);
  v_required_new := case
    when v_total_unseen > 0 then ceil(v_total_unseen::numeric / v_effective_days)::int
    else 0
  end;
  v_new_target := least(v_required_new, v_remaining_budget);
  v_daily_target := greatest(1, least(100, v_review_target + v_new_target));
  if v_review_target + v_new_target = 0 then
    v_daily_target := least(v_budget, traps.daily_size());
  end if;

  return v_daily_target;
end;
$$;

revoke all on function traps.safe_reminder_tz(text),
  traps.student_daily_size_fast(uuid, date, int, date, int)
  from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

-- 4. Replace traps.reminder_candidates with optional window and limit parameters
-- Preserves 0-argument traps.reminder_candidates() calls while filtering by last_reminded_on,
-- local time window (when p_window_minutes is provided), and due published items before
-- computing dailySize, dailyDoneToday, dueNow, or pushSubscriptions.
drop function if exists traps.reminder_candidates();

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

  -- Quick pre-check: are there any eligible students in window with due published items,
  -- and do any of them have a target_sitting requiring the published bank count?
  with active_prefs as (
    select p.student_id, p.reminder, p.reminder_tz, p.last_reminded_on, p.target_sitting
    from traps.prefs p
    join gate.members m on m.user_id = p.student_id and m.role = 'student'
    where p.reminder_enabled = true
      and p.reminder is not null
  ),
  tz_windows as (
    select
      t.raw_tz,
      (v_now at time zone t.safe_tz)::date as local_date,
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

  -- Compute published question count once per call, only when needed by an eligible student's planner
  if v_needs_bank_count then
    select count(*)::int
    into v_total_published
    from traps.published p
    join traps.concepts c on c.concept_id = p.concept_id
    where p.kind = 'question';
  end if;

  with active_prefs as (
    select p.student_id, p.exam, p.reminder, p.reminder_tz, p.reminder_channel,
           p.last_reminded_on, p.target_sitting, p.daily_minutes
    from traps.prefs p
    join gate.members m on m.user_id = p.student_id and m.role = 'student'
    where p.reminder_enabled = true
      and p.reminder is not null
  ),
  tz_windows as (
    select
      t.raw_tz,
      (v_now at time zone t.safe_tz)::date as local_date,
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
      tz.day_start_utc,
      tz.day_end_utc
    from active_prefs ap
    join tz_windows tz on tz.raw_tz = ap.reminder_tz
    where ap.last_reminded_on is distinct from tz.local_date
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
      traps.student_daily_size_fast(
        we.student_id,
        we.target_sitting,
        we.daily_minutes,
        v_today,
        v_total_published
      ) as daily_size,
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
    where sc.daily_done_today < sc.daily_size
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

-- 5. Batch RPC for recording reminder deliveries in one round trip
create or replace function traps.mark_reminded_batch(
  p_students uuid[],
  p_local_dates date[]
) returns int
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_updated int;
begin
  if nullif(current_setting('request.jwt.claims', true), '') is not null then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if p_students is null or p_local_dates is null
    or cardinality(p_students) <> cardinality(p_local_dates) then
    raise exception 'invalid reminder mark batch' using errcode = '22023';
  end if;

  if cardinality(p_students) = 0 then
    return 0;
  end if;

  with items as (
    select student_id, max(local_date) as local_date
    from unnest(p_students, p_local_dates) as u(student_id, local_date)
    where student_id is not null and local_date is not null
    group by student_id
  ),
  updated as (
    update traps.prefs p
    set last_reminded_on = i.local_date
    from items i
    where p.student_id = i.student_id
      and (p.last_reminded_on is null or p.last_reminded_on < i.local_date)
    returning 1
  )
  select count(*)::int into v_updated from updated;

  return v_updated;
end;
$$;

revoke all on function traps.reminder_candidates(timestamptz, int, int),
  traps.mark_reminded_batch(uuid[], date[])
  from public, authenticated, anon, recall_student;
grant execute on function traps.reminder_candidates(timestamptz, int, int),
  traps.mark_reminded_batch(uuid[], date[])
  to recall_web, recall_agent;

commit;
