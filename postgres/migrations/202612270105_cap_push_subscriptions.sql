begin;

-- Cap push subscriptions per student (at most 5 active endpoints) at both write time
-- and reminder query time to prevent per-student storage growth and webhook fan-out DoS.

-- 1. Support fast per-student newest-first eviction and bounded candidate aggregation
create index if not exists push_subscriptions_student_created_idx
  on traps.push_subscriptions (student_id, created_at desc, endpoint desc);

-- 2. Cap traps.save_push_subscription to 5 active endpoints per student, evicting oldest rows
create or replace function traps.save_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text
) returns boolean
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if p_endpoint is null or p_endpoint !~ '^https://' or length(p_endpoint) > 2048
    or p_p256dh is null or length(trim(p_p256dh)) < 8 or length(p_p256dh) > 512
    or p_auth is null or length(trim(p_auth)) < 8 or length(p_auth) > 256 then
    raise exception 'invalid push subscription' using errcode = '22023';
  end if;

  v_student := gate.actor();

  -- Serialize concurrent registrations for the same student so the cap cannot be raced
  perform pg_advisory_xact_lock(hashtextextended('traps.push_subscriptions:' || v_student::text, 0));

  insert into traps.push_subscriptions (student_id, endpoint, p256dh, auth, created_at)
  values (v_student, p_endpoint, p_p256dh, p_auth, clock_timestamp())
  on conflict (student_id, endpoint) do update
    set p256dh = excluded.p256dh,
        auth = excluded.auth,
        created_at = clock_timestamp();

  -- Retain the newly saved endpoint plus the 4 most recently updated other endpoints (max 5 total)
  delete from traps.push_subscriptions
  where student_id = v_student
    and endpoint in (
      select ps.endpoint
      from traps.push_subscriptions ps
      where ps.student_id = v_student
      order by (ps.endpoint = p_endpoint) desc, ps.created_at desc, ps.endpoint desc
      offset 5
    );

  return true;
end;
$$;

revoke all on function traps.save_push_subscription(text, text, text) from public, authenticated, anon;
grant execute on function traps.save_push_subscription(text, text, text) to recall_web, recall_student;

-- 3. Bound pushSubscriptions per student in traps.reminder_candidates (newest 5)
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
      from (
        select ps.endpoint, ps.p256dh, ps.auth
        from traps.push_subscriptions ps
        where ps.student_id = a.student_id
        order by ps.created_at desc, ps.endpoint desc
        limit 5
      ) ps
    ), '[]'::jsonb)
  )), '[]'::jsonb)
  into v_result
  from actionable a;

  return v_result;
end;
$$;

revoke all on function traps.reminder_candidates(timestamptz, int, int)
  from public, authenticated, anon, recall_student;
grant execute on function traps.reminder_candidates(timestamptz, int, int)
  to recall_web, recall_agent;

commit;
