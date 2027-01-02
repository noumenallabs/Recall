begin;

-- Per-student claim leases for reminder dispatch so overlapping cron runs never
-- deliver duplicate reminders while remaining fully compatible with transaction
-- pooling (FOR UPDATE SKIP LOCKED, no session-level advisory locks).

-- 1. Add short-lived claim lease timestamp to traps.prefs
alter table traps.prefs
  add column if not exists reminder_claimed_until timestamptz;

-- 2. Rebuild active reminders partial index to include reminder_claimed_until
drop index if exists traps.prefs_active_reminders_idx;
create index prefs_active_reminders_idx
  on traps.prefs (student_id, last_reminded_on, reminder_claimed_until)
  where reminder_enabled = true and reminder is not null;

-- 3. Atomically claim eligible reminder candidates for a short lease duration.
-- Preserves read-only traps.reminder_candidates for existing callers and SQL tests.
create or replace function traps.claim_reminder_candidates(
  p_now timestamptz default null,
  p_window_minutes int default null,
  p_limit int default null,
  p_lease_seconds int default 300
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_now timestamptz;
  v_today date;
  v_safe_window int;
  v_safe_limit int;
  v_safe_lease_seconds int;
  v_claim_until timestamptz;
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
  v_safe_lease_seconds := greatest(1, least(3600, coalesce(p_lease_seconds, 300)));
  v_claim_until := v_now + make_interval(secs => v_safe_lease_seconds);

  -- Quick pre-check: avoid published-bank scans when no unclaimed eligible students exist
  with active_prefs as (
    select p.student_id, p.reminder, p.reminder_tz, p.last_reminded_on, p.target_sitting, p.weekly_schedule
    from traps.prefs p
    join gate.members m on m.user_id = p.student_id and m.role = 'student'
    where p.reminder_enabled = true
      and p.reminder is not null
      and (p.reminder_claimed_until is null or p.reminder_claimed_until <= v_now)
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
      and (p.reminder_claimed_until is null or p.reminder_claimed_until <= v_now)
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
      tz.local_date,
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
      we.local_date,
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
  ),
  locked as (
    select p.student_id
    from traps.prefs p
    join actionable a on a.student_id = p.student_id
    where p.reminder_enabled = true
      and p.reminder is not null
      and p.last_reminded_on is distinct from a.local_date
      and (p.reminder_claimed_until is null or p.reminder_claimed_until <= v_now)
    order by p.student_id
    for update of p skip locked
    limit coalesce(v_safe_limit, 1000000)
  ),
  claimed as (
    update traps.prefs p
    set reminder_claimed_until = v_claim_until
    from locked l
    where p.student_id = l.student_id
      and (p.reminder_claimed_until is null or p.reminder_claimed_until <= v_now)
    returning p.student_id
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
      from (
        select ps.endpoint, ps.p256dh, ps.auth
        from traps.push_subscriptions ps
        where ps.student_id = a.student_id
        order by ps.created_at desc, ps.endpoint desc
        limit 5
      ) ps
    ), '[]'::jsonb)
  ) order by a.student_id), '[]'::jsonb)
  into v_result
  from actionable a
  join claimed c on c.student_id = a.student_id;

  return v_result;
end;
$$;

-- 4. Release claim lease immediately when recording confirmed deliveries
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
    set last_reminded_on = i.local_date,
        reminder_claimed_until = null
    from items i
    where p.student_id = i.student_id
      and (p.last_reminded_on is null or p.last_reminded_on < i.local_date)
    returning 1
  )
  select count(*)::int into v_updated from updated;

  return v_updated;
end;
$$;

revoke all on function traps.claim_reminder_candidates(timestamptz, int, int, int)
  from public, authenticated, anon, recall_student;
grant execute on function traps.claim_reminder_candidates(timestamptz, int, int, int)
  to recall_web, recall_agent;

commit;
