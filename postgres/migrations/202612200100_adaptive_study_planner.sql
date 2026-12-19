begin;

-- Unified server-backed exam target, adaptive study planner, and study-time reminders.
-- Additive migration: preserves compatibility with existing 3-arg set_prefs and 2-arg save_onboarding_paper callers.

-- 1. Extend traps.prefs with daily study budget and active reminder settings
alter table traps.prefs
  add column if not exists daily_minutes smallint not null default 60
    check (daily_minutes between 15 and 360),
  add column if not exists reminder_tz text not null default 'Asia/Kolkata'
    check (length(reminder_tz) between 1 and 64),
  add column if not exists reminder_enabled boolean not null default false,
  add column if not exists reminder_channel text not null default 'email'
    check (reminder_channel in ('email', 'push')),
  add column if not exists last_reminded_on date;

-- 2. Web push subscriptions per student (private table; accessed only through security-definer RPCs)
create table if not exists traps.push_subscriptions (
  student_id uuid not null references gate.members on delete cascade,
  endpoint text not null check (length(endpoint) between 1 and 2048),
  p256dh text not null check (length(p256dh) between 1 and 512),
  auth text not null check (length(auth) between 1 and 256),
  created_at timestamptz not null default clock_timestamp(),
  primary key (student_id, endpoint)
);

revoke all on table traps.push_subscriptions from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

-- 3. Internal helper: consecutive missed days strictly before today since last active day (0..14)
create or replace function traps.recent_missed_days(p_student uuid) returns int
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_today date;
  v_last_day date;
begin
  v_today := traps.today();
  select max((a.created_at at time zone 'Asia/Kolkata')::date)
  into v_last_day
  from traps.attempts a
  where a.student_id = p_student
    and (a.created_at at time zone 'Asia/Kolkata')::date < v_today
    and a.created_at > clock_timestamp() - interval '60 days';

  if v_last_day is null or v_last_day >= v_today - 1 then
    return 0;
  end if;

  return least(greatest((v_today - 1 - v_last_day)::int, 0), 14);
end;
$$;

-- 4. Internal helper: server-side adaptive daily quota matching lib/countdown-planner.mjs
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

  -- Counts over currently published questions (excluding unfinished baseline items)
  with pub as (
    select p.item_id
    from traps.published p
    join traps.concepts c on c.concept_id = p.concept_id
    where p.kind = 'question'
  ),
  sched as (
    select s.item_id, s.due_on, s.interval_days
    from traps.item_schedule s
    where s.student_id = p_student
  ),
  attempted as (
    select distinct a.item_id
    from traps.attempts a
    where a.student_id = p_student
  )
  select
    count(*) filter (where s.item_id is not null and s.due_on <= v_today)::int,
    count(*) filter (where s.item_id is null and at.item_id is null)::int,
    count(*) filter (where s.item_id is not null and s.due_on > v_today and s.interval_days < 14)::int,
    count(*) filter (where s.item_id is not null and s.due_on > v_today and s.interval_days >= 14)::int
  into v_due_now, v_total_unseen, v_total_holding, v_total_solid
  from pub p
  left join sched s on s.item_id = p.item_id
  left join attempted at on at.item_id = p.item_id;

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

create or replace function traps.student_daily_size(p_student uuid) returns int
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_plan record;
begin
  select * into v_plan from traps.adaptive_daily_plan(p_student);
  return v_plan.daily_target;
end;
$$;

revoke all on function traps.recent_missed_days(uuid), traps.adaptive_daily_plan(uuid), traps.student_daily_size(uuid)
  from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

-- 5. Update traps.daily_set(p_extra boolean) to honor adaptive daily quota and review/new split
-- while preserving the bounded per-subject LATERAL top-K optimization from 202612190200_daily_set_bounded_lateral.sql.
create or replace function traps.daily_set(p_extra boolean) returns jsonb
language plpgsql security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
  v_done int;
  v_left int;
  v_day date;
  v_start timestamptz;
  v_end timestamptz;
  v_s1 bigint;
  v_s2 bigint;
  v_reserved uuid[];
  v_plan record;
  v_daily_size int;
  v_review_cap int;
  v_due_items jsonb := '[]'::jsonb;
  v_due int := 0;
  v_need int;
  v_has_open_traps boolean := false;
  v_stage1_items jsonb := '[]'::jsonb;
  v_stage1_count int := 0;
  v_stage2_items jsonb := '[]'::jsonb;
  v_stage2_count int := 0;
  v_stage2_need int;
  v_overflow_need int;
  v_overflow_items jsonb := '[]'::jsonb;
  v_overflow_count int := 0;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  v_day := traps.today();
  v_start := v_day::timestamp at time zone 'Asia/Kolkata';
  v_end := (v_day + 1)::timestamp at time zone 'Asia/Kolkata';

  select * into v_plan from traps.adaptive_daily_plan(v_student);
  v_daily_size := v_plan.daily_target;

  select count(*)::int into v_done
  from traps.attempts a
  where a.student_id = v_student
    and a.mode = 'daily'
    and a.created_at >= v_start
    and a.created_at < v_end;

  v_left := case when p_extra then traps.daily_size() else greatest(v_daily_size - v_done, 0) end;
  if v_left = 0 then
    return jsonb_build_object(
      'items', '[]'::jsonb,
      'due', 0,
      'fresh', 0,
      'doneToday', v_done,
      'size', v_daily_size,
      'extra', p_extra
    );
  end if;

  v_s1 := hashtextextended(v_student::text, 1);
  v_s2 := hashtextextended(v_student::text, 2);

  select d.item_ids into v_reserved
  from traps.diagnostics d
  where d.student_id = v_student and d.kind = 'baseline' and d.finished_at is null;
  if v_reserved is null then
    v_reserved := '{}'::uuid[];
  end if;

  v_review_cap := case
    when p_extra or not v_plan.has_plan then v_left
    else least(v_left, v_plan.review_target)
  end;

  -- Due-only fast path: pick up to v_review_cap eligible due reviews once and reuse them if
  -- fresh items are also needed. Bodies are joined only for the picked due items.
  if v_review_cap > 0 then
    with due_pick as materialized (
      select p.item_id, p.concept_id, s.due_on::text as k1,
        uuid_hash_extended(p.item_id, v_s1) as h1,
        uuid_hash_extended(p.item_id, v_s2) as h2
      from traps.item_schedule s
      join traps.published p on p.item_id = s.item_id and p.kind = 'question'
      join traps.concepts c on c.concept_id = p.concept_id
      where s.student_id = v_student and s.due_on <= v_day
        and not exists (select 1 from traps.attempts a
          where a.student_id = v_student and a.created_at >= v_start and a.created_at < v_end
            and a.item_id = s.item_id)
        and not (s.item_id = any(v_reserved))
      order by k1, h1, h2, p.item_id
      limit v_review_cap
    )
    select
      coalesce(jsonb_agg(traps.question_view(k.item_id, k.concept_id, p.body) order by k.k1, k.h1, k.h2, k.item_id), '[]'::jsonb),
      count(*)::int
    into v_due_items, v_due
    from due_pick k
    join traps.published p on p.item_id = k.item_id;
  end if;

  if v_due = v_left then
    return jsonb_build_object(
      'items', v_due_items,
      'due', v_due,
      'fresh', 0,
      'doneToday', v_done,
      'size', v_daily_size,
      'extra', p_extra
    );
  end if;

  v_need := v_left - v_due;

  select exists (
    select 1 from traps.student_concepts sc
    where sc.student_id = v_student and sc.cleared_at is null
  ) into v_has_open_traps;

  -- Stage 1: open-trap concepts only, bounded to at most v_need items per subject.
  if v_has_open_traps then
    with subject_rank as (
      select c.subject,
        row_number() over (order by
          coalesce(avg(case when a.correct then 1.0 else 0.0 end), 0.5),
          count(a.id), c.subject) as r
      from traps.concepts c
      left join traps.attempts a on a.student_id = v_student and a.concept_id = c.concept_id
      group by c.subject
    ),
    excluded as materialized (
      select s.item_id from traps.item_schedule s where s.student_id = v_student
      union
      select a.item_id from traps.attempts a where a.student_id = v_student
      union
      select unnest(v_reserved) as item_id
    ),
    trap_subjects as (
      select distinct sr.subject, sr.r
      from traps.student_concepts sc
      join traps.concepts c on c.concept_id = sc.concept_id
      join subject_rank sr on sr.subject = c.subject
      where sc.student_id = v_student and sc.cleared_at is null
    ),
    bounded as (
      select t.item_id, t.concept_id, ts.subject, ts.r, t.h1, t.h2
      from trap_subjects ts
      cross join lateral (
        select p.item_id, p.concept_id,
          uuid_hash_extended(p.item_id, v_s1) as h1,
          uuid_hash_extended(p.item_id, v_s2) as h2
        from traps.student_concepts sc
        join traps.concepts c on c.concept_id = sc.concept_id
        join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
        where sc.student_id = v_student
          and sc.cleared_at is null
          and c.subject = ts.subject
          and not exists (select 1 from excluded ex where ex.item_id = p.item_id)
        order by h1, h2, p.item_id
        limit v_need
      ) t
    ),
    ranked as (
      select b.item_id, b.concept_id,
        row_number() over (partition by b.subject order by b.h1, b.h2, b.item_id)::int * 100 + b.r::int as k2,
        b.h1, b.h2
      from bounded b
    ),
    pick as (
      select r.item_id, r.concept_id, r.k2, r.h1, r.h2
      from ranked r
      order by r.k2, r.h1, r.h2, r.item_id
      limit v_need
    )
    select
      coalesce(jsonb_agg(traps.question_view(k.item_id, k.concept_id, p.body) order by k.k2, k.h1, k.h2, k.item_id), '[]'::jsonb),
      count(*)::int
    into v_stage1_items, v_stage1_count
    from pick k
    join traps.published p on p.item_id = k.item_id;
  end if;

  -- Stage 2: non-trap concepts only when Stage 1 yields fewer than v_need items,
  -- bounded to at most v_stage2_need items per subject in subject_rank order.
  if v_stage1_count < v_need then
    v_stage2_need := v_need - v_stage1_count;

    with subject_rank as (
      select c.subject,
        row_number() over (order by
          coalesce(avg(case when a.correct then 1.0 else 0.0 end), 0.5),
          count(a.id), c.subject) as r
      from traps.concepts c
      left join traps.attempts a on a.student_id = v_student and a.concept_id = c.concept_id
      group by c.subject
    ),
    excluded as materialized (
      select s.item_id from traps.item_schedule s where s.student_id = v_student
      union
      select a.item_id from traps.attempts a where a.student_id = v_student
      union
      select unnest(v_reserved) as item_id
    ),
    bounded as (
      select t.item_id, t.concept_id, sr.subject, sr.r, t.h1, t.h2
      from subject_rank sr
      cross join lateral (
        select p.item_id, p.concept_id,
          uuid_hash_extended(p.item_id, v_s1) as h1,
          uuid_hash_extended(p.item_id, v_s2) as h2
        from traps.concepts c
        join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
        where c.subject = sr.subject
          and not exists (select 1 from traps.student_concepts sc
            where sc.student_id = v_student and sc.concept_id = c.concept_id and sc.cleared_at is null)
          and not exists (select 1 from excluded ex where ex.item_id = p.item_id)
        order by h1, h2, p.item_id
        limit v_stage2_need
      ) t
    ),
    ranked as (
      select b.item_id, b.concept_id,
        row_number() over (partition by b.subject order by b.h1, b.h2, b.item_id)::int * 100 + b.r::int as k2,
        b.h1, b.h2
      from bounded b
    ),
    pick as (
      select r.item_id, r.concept_id, r.k2, r.h1, r.h2
      from ranked r
      order by r.k2, r.h1, r.h2, r.item_id
      limit v_stage2_need
    )
    select
      coalesce(jsonb_agg(traps.question_view(k.item_id, k.concept_id, p.body) order by k.k2, k.h1, k.h2, k.item_id), '[]'::jsonb),
      count(*)::int
    into v_stage2_items, v_stage2_count
    from pick k
    join traps.published p on p.item_id = k.item_id;
  end if;

  -- Overflow due reviews: if the adaptive review cap left spare slots that fresh items could not fill,
  -- backfill with remaining due reviews so the learner still receives a full paper when due items exist.
  v_overflow_need := v_left - v_due - v_stage1_count - v_stage2_count;
  if v_overflow_need > 0 and v_review_cap < v_left and v_due = v_review_cap then
    with due_overflow as materialized (
      select p.item_id, p.concept_id, s.due_on::text as k1,
        uuid_hash_extended(p.item_id, v_s1) as h1,
        uuid_hash_extended(p.item_id, v_s2) as h2
      from traps.item_schedule s
      join traps.published p on p.item_id = s.item_id and p.kind = 'question'
      join traps.concepts c on c.concept_id = p.concept_id
      where s.student_id = v_student and s.due_on <= v_day
        and not exists (select 1 from traps.attempts a
          where a.student_id = v_student and a.created_at >= v_start and a.created_at < v_end
            and a.item_id = s.item_id)
        and not (s.item_id = any(v_reserved))
      order by k1, h1, h2, p.item_id
      offset v_review_cap
      limit v_overflow_need
    )
    select
      coalesce(jsonb_agg(traps.question_view(k.item_id, k.concept_id, p.body) order by k.k1, k.h1, k.h2, k.item_id), '[]'::jsonb),
      count(*)::int
    into v_overflow_items, v_overflow_count
    from due_overflow k
    join traps.published p on p.item_id = k.item_id;
  end if;

  return jsonb_build_object(
    'items', v_due_items || v_overflow_items || v_stage1_items || v_stage2_items,
    'due', v_due + v_overflow_count,
    'fresh', v_stage1_count + v_stage2_count,
    'doneToday', v_done,
    'size', v_daily_size,
    'extra', p_extra
  );
end;
$$;

-- 6. Update traps.progress() to report adaptive dailySize and missedDays
-- while preserving the single-pass materialized CTE optimization from 202612190200_progress_single_pass.sql.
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
  v_plan record;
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

  with my_attempts as materialized (
    select
      a.concept_id,
      a.mode,
      a.correct,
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
    'dueToday', (select count(*)::int from traps.item_schedule s where s.student_id = v_student and s.due_on <= v_today
      and s.item_id in (select item_id from traps.published_items())),
    'dailySize', v_plan.daily_target,
    'missedDays', v_plan.missed_days,
    'subjects', v_subjects,
    'retention', v_retention,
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

-- 7. Unified student study profile RPC (keeps traps.overview().prefs backward-compatible)
create or replace function traps.study_profile() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_has_push boolean;
  v_plan record;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  v_has_push := exists (select 1 from traps.push_subscriptions ps where ps.student_id = v_student);
  select * into v_plan from traps.adaptive_daily_plan(v_student);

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
      'dailyTarget', v_plan.daily_target,
      'reviewTarget', v_plan.review_target,
      'newTarget', v_plan.new_target,
      'missedDays', v_plan.missed_days
    )
    from traps.prefs p where p.student_id = v_student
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
    'dailyTarget', v_plan.daily_target,
    'reviewTarget', v_plan.review_target,
    'newTarget', v_plan.new_target,
    'missedDays', v_plan.missed_days
  ));
end;
$$;

revoke all on function traps.study_profile() from public, authenticated, anon;
grant execute on function traps.study_profile() to recall_web, recall_student;

-- 8. Update traps.onboarding_state() to include dailyMinutes
create or replace function traps.onboarding_state() returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_pref traps.prefs%rowtype;
  v_has_activity boolean;
  v_baseline_done boolean;
  v_daily_done boolean;
  v_blind_spot_redone boolean;
  v_gt_logged boolean;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();

  insert into traps.prefs (student_id, onboarding_started_at)
  values (v_student, clock_timestamp())
  on conflict (student_id) do update
    set onboarding_started_at = coalesce(traps.prefs.onboarding_started_at, excluded.onboarding_started_at)
  returning * into v_pref;

  v_has_activity :=
    exists (select 1 from traps.attempts where student_id = v_student)
    or exists (select 1 from traps.diagnostics where student_id = v_student)
    or exists (select 1 from traps.gt_logs where student_id = v_student);

  v_baseline_done := exists (
    select 1 from traps.diagnostics d
    where d.student_id = v_student and d.kind = 'baseline' and d.finished_at is not null
  );

  v_daily_done := exists (
    select 1 from traps.attempts a
    where a.student_id = v_student and a.mode = 'daily'
    group by (a.created_at at time zone 'Asia/Kolkata')::date
    having count(*) >= traps.student_daily_size(v_student)
  );

  v_blind_spot_redone := exists (
    select 1 from traps.attempts p
    where p.student_id = v_student and p.mode = 'practice'
      and exists (
        select 1 from traps.attempts b
        where b.student_id = v_student and b.concept_id = p.concept_id
          and b.confidence = 'sure' and b.correct = false
          and (b.created_at < p.created_at or (b.created_at = p.created_at and b.id < p.id))
      )
  );

  v_gt_logged := exists (select 1 from traps.gt_logs g where g.student_id = v_student);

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

-- 9. Update traps.save_onboarding_paper to accept optional daily_minutes
drop function if exists traps.save_onboarding_paper(text, date);

create or replace function traps.save_onboarding_paper(
  p_exam text,
  p_target_sitting date default null,
  p_daily_minutes int default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_min_date date;
  v_max_date date;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if p_exam is null or p_exam not in ('neetpg', 'inicet') then
    raise exception 'invalid exam' using errcode = '22023';
  end if;

  if p_daily_minutes is not null and (p_daily_minutes < 15 or p_daily_minutes > 360) then
    raise exception 'invalid daily minutes' using errcode = '22023';
  end if;

  v_min_date := date_trunc('month', traps.today())::date;
  v_max_date := (date_trunc('month', traps.today()) + interval '2 years')::date;

  if p_target_sitting is not null and (p_target_sitting < v_min_date or p_target_sitting > v_max_date) then
    raise exception 'target sitting out of range' using errcode = '22023';
  end if;

  v_student := gate.actor();

  insert into traps.prefs (
    student_id,
    exam,
    target_sitting,
    daily_minutes,
    onboarding_step,
    onboarding_started_at
  )
  values (
    v_student,
    p_exam,
    p_target_sitting,
    coalesce(p_daily_minutes, 60)::smallint,
    2,
    clock_timestamp()
  )
  on conflict (student_id) do update
    set exam = excluded.exam,
        target_sitting = excluded.target_sitting,
        daily_minutes = coalesce(p_daily_minutes::smallint, traps.prefs.daily_minutes),
        onboarding_step = 2,
        onboarding_started_at = coalesce(traps.prefs.onboarding_started_at, excluded.onboarding_started_at);

  return traps.onboarding_state();
end;
$$;

revoke all on function traps.save_onboarding_paper(text, date, int) from public, authenticated, anon;
grant execute on function traps.save_onboarding_paper(text, date, int) to recall_web, recall_student;

-- 10. Dedicated planner save RPC for CountdownPlanner edits
create or replace function traps.save_planner(
  p_target_sitting date,
  p_daily_minutes int
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_min_date date;
  v_max_date date;
  v_plan record;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if p_daily_minutes is null or p_daily_minutes < 15 or p_daily_minutes > 360 then
    raise exception 'invalid daily minutes' using errcode = '22023';
  end if;

  v_min_date := date_trunc('month', traps.today())::date;
  v_max_date := date '2100-12-31';

  if p_target_sitting is not null and (p_target_sitting < v_min_date or p_target_sitting > v_max_date) then
    raise exception 'target sitting out of range' using errcode = '22023';
  end if;

  v_student := gate.actor();

  insert into traps.prefs (student_id, target_sitting, daily_minutes)
  values (v_student, p_target_sitting, p_daily_minutes::smallint)
  on conflict (student_id) do update
    set target_sitting = excluded.target_sitting,
        daily_minutes = excluded.daily_minutes;

  select * into v_plan from traps.adaptive_daily_plan(v_student);

  return jsonb_build_object(
    'targetSitting', to_char(p_target_sitting, 'YYYY-MM-DD'),
    'dailyMinutes', p_daily_minutes,
    'dailyTarget', v_plan.daily_target,
    'missedDays', v_plan.missed_days
  );
end;
$$;

revoke all on function traps.save_planner(date, int) from public, authenticated, anon;
grant execute on function traps.save_planner(date, int) to recall_web, recall_student;

-- 11. Extend traps.set_prefs with reminder timezone, enabled flag, and channel (backward compatible with 3 args)
drop function if exists traps.set_prefs(text, boolean, text);

create or replace function traps.set_prefs(
  p_exam text,
  p_show_marks boolean,
  p_reminder text,
  p_reminder_tz text default null,
  p_reminder_enabled boolean default null,
  p_reminder_channel text default null
) returns void
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_enabled boolean;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if p_exam is null or p_exam not in ('neetpg', 'inicet') or p_show_marks is null
    or (p_reminder is not null and p_reminder !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
    or (p_reminder_tz is not null and (length(trim(p_reminder_tz)) < 1 or length(trim(p_reminder_tz)) > 64))
    or (p_reminder_channel is not null and p_reminder_channel not in ('email', 'push')) then
    raise exception 'invalid preferences' using errcode = '22023';
  end if;

  v_enabled := case
    when p_reminder is null then false
    else p_reminder_enabled
  end;

  insert into traps.prefs (
    student_id, exam, show_marks, reminder, reminder_tz, reminder_enabled, reminder_channel
  )
  values (
    gate.actor(),
    p_exam,
    p_show_marks,
    p_reminder,
    coalesce(nullif(trim(p_reminder_tz), ''), 'Asia/Kolkata'),
    coalesce(v_enabled, false),
    coalesce(p_reminder_channel, 'email')
  )
  on conflict (student_id) do update set
    exam = excluded.exam,
    show_marks = excluded.show_marks,
    reminder = excluded.reminder,
    reminder_tz = coalesce(nullif(trim(p_reminder_tz), ''), traps.prefs.reminder_tz),
    reminder_enabled = case
      when excluded.reminder is null then false
      when p_reminder_enabled is not null then p_reminder_enabled
      else traps.prefs.reminder_enabled
    end,
    reminder_channel = coalesce(p_reminder_channel, traps.prefs.reminder_channel);
end;
$$;

revoke all on function traps.set_prefs(text, boolean, text, text, boolean, text) from public, authenticated, anon;
grant execute on function traps.set_prefs(text, boolean, text, text, boolean, text) to recall_web, recall_student;

-- 12. Push subscription RPCs for web push reminders
create or replace function traps.save_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text
) returns boolean
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if p_endpoint is null or p_endpoint !~ '^https://' or length(p_endpoint) > 2048
    or p_p256dh is null or length(trim(p_p256dh)) < 8 or length(p_p256dh) > 512
    or p_auth is null or length(trim(p_auth)) < 8 or length(p_auth) > 256 then
    raise exception 'invalid push subscription' using errcode = '22023';
  end if;

  insert into traps.push_subscriptions (student_id, endpoint, p256dh, auth)
  values (gate.actor(), p_endpoint, p_p256dh, p_auth)
  on conflict (student_id, endpoint) do update
    set p256dh = excluded.p256dh,
        auth = excluded.auth,
        created_at = clock_timestamp();

  return true;
end;
$$;

create or replace function traps.delete_push_subscription(p_endpoint text default null) returns boolean
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if p_endpoint is null then
    delete from traps.push_subscriptions where student_id = gate.actor();
  else
    delete from traps.push_subscriptions where student_id = gate.actor() and endpoint = p_endpoint;
  end if;

  return true;
end;
$$;

revoke all on function traps.save_push_subscription(text, text, text), traps.delete_push_subscription(text)
  from public, authenticated, anon;
grant execute on function traps.save_push_subscription(text, text, text), traps.delete_push_subscription(text)
  to recall_web, recall_student;

-- 13. Update traps.delete_my_data() to also clear push subscriptions & reminder state
create or replace function traps.delete_my_data() returns void
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  delete from traps.push_subscriptions where student_id = gate.actor();
  delete from traps.item_schedule where student_id = gate.actor();
  delete from traps.diagnostics where student_id = gate.actor();
  delete from traps.attempts where student_id = gate.actor();
  delete from traps.entries where student_id = gate.actor();
  delete from traps.gt_logs where student_id = gate.actor();
  delete from traps.student_concepts where student_id = gate.actor();
  delete from traps.prefs where student_id = gate.actor();
end;
$$;

-- 14. Update traps.export_my_data() to include planner & reminder prefs while preserving projection rules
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
        'onboardingStartedAt', p.onboarding_started_at,
        'onboardingCompletedAt', p.onboarding_completed_at,
        'onboardingSkippedAt', p.onboarding_skipped_at
      )
      from traps.prefs p where p.student_id = v_student
    ), 'null'::jsonb)
  );
end;
$$;

-- 15. Server-only reminder dispatcher RPCs (refuse any request carrying user JWT claims)
create or replace function traps.reminder_candidates() returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_today date;
begin
  if nullif(current_setting('request.jwt.claims', true), '') is not null then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_today := traps.today();

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'studentId', p.student_id,
      'exam', p.exam,
      'reminder', p.reminder,
      'reminderTz', p.reminder_tz,
      'reminderChannel', p.reminder_channel,
      'lastRemindedOn', to_char(p.last_reminded_on, 'YYYY-MM-DD'),
      'targetSitting', to_char(p.target_sitting, 'YYYY-MM-DD'),
      'dailyMinutes', p.daily_minutes,
      'dailySize', traps.student_daily_size(p.student_id),
      'dailyDoneToday', (
        select count(*)::int from traps.attempts a
        where a.student_id = p.student_id and a.mode = 'daily'
          and (a.created_at at time zone p.reminder_tz)::date = (clock_timestamp() at time zone p.reminder_tz)::date
      ),
      'dueNow', (
        select count(*)::int from traps.item_schedule s
        where s.student_id = p.student_id and s.due_on <= v_today
          and s.item_id in (select item_id from traps.published_items())
      ),
      'pushSubscriptions', coalesce((
        select jsonb_agg(jsonb_build_object(
          'endpoint', ps.endpoint,
          'p256dh', ps.p256dh,
          'auth', ps.auth
        ))
        from traps.push_subscriptions ps
        where ps.student_id = p.student_id
      ), '[]'::jsonb)
    ))
    from traps.prefs p
    join gate.members m on m.user_id = p.student_id and m.role = 'student'
    where p.reminder_enabled = true
      and p.reminder is not null
  ), '[]'::jsonb);
end;
$$;

create or replace function traps.mark_reminded(p_student uuid, p_local_date date) returns boolean
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
begin
  if nullif(current_setting('request.jwt.claims', true), '') is not null then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if p_student is null or p_local_date is null then
    raise exception 'invalid reminder mark' using errcode = '22023';
  end if;

  update traps.prefs
  set last_reminded_on = p_local_date
  where student_id = p_student
    and (last_reminded_on is null or last_reminded_on < p_local_date);

  return found;
end;
$$;

revoke all on function traps.reminder_candidates(), traps.mark_reminded(uuid, date)
  from public, authenticated, anon, recall_student;
grant execute on function traps.reminder_candidates(), traps.mark_reminded(uuid, date)
  to recall_web, recall_agent;

commit;
