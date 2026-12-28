begin;

-- Explicit rest-day state across adaptive planner RPCs, daily_set, home_progress_with_plan,
-- and home_bundle so Home and Practice distinguish scheduled rest days (0 configured minutes
-- in reminder_tz) from completed daily papers.

-- 1. Extend traps.adaptive_plan_core and traps.adaptive_daily_plan with out is_rest_day boolean
drop function if exists traps.adaptive_daily_plan(uuid);
drop function if exists traps.adaptive_plan_core(uuid, int);

create or replace function traps.adaptive_plan_core(
  p_student uuid,
  p_total_published int,
  out daily_target int,
  out review_target int,
  out new_target int,
  out missed_days int,
  out has_plan boolean,
  out explicit_review_cap int,
  out explicit_new_cap int,
  out is_rest_day boolean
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
  is_rest_day := (v_today_minutes = 0);

  -- Scheduled rest day: zero mandatory target while preserving manual extra practice.
  if is_rest_day then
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

create or replace function traps.adaptive_daily_plan(
  p_student uuid,
  out daily_target int,
  out review_target int,
  out new_target int,
  out missed_days int,
  out has_plan boolean,
  out explicit_review_cap int,
  out explicit_new_cap int,
  out is_rest_day boolean
) returns record
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
begin
  select
    c.daily_target,
    c.review_target,
    c.new_target,
    c.missed_days,
    c.has_plan,
    c.explicit_review_cap,
    c.explicit_new_cap,
    c.is_rest_day
  into
    daily_target,
    review_target,
    new_target,
    missed_days,
    has_plan,
    explicit_review_cap,
    explicit_new_cap,
    is_rest_day
  from traps.adaptive_plan_core(p_student, null) c;
end;
$$;

-- 2. Return emptyReason = 'rest_day' from traps.daily_set(false) on scheduled rest days
create or replace function traps.daily_set(p_extra boolean) returns jsonb
language plpgsql security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
  v_done int;
  v_done_reviews int;
  v_done_new int;
  v_left int;
  v_day date;
  v_start timestamptz;
  v_end timestamptz;
  v_s1 bigint;
  v_s2 bigint;
  v_reserved uuid[];
  v_excluded uuid[];
  v_subject_rank text[];
  v_plan record;
  v_daily_size int;
  v_review_cap int;
  v_review_cap_hit boolean := false;
  v_new_cap_hit boolean := false;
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
  v_total_items int := 0;
  v_empty_reason text := null;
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

  -- Split today's daily attempts into reviews vs new items using index-backed lookups.
  -- An attempt is a review if the student had an earlier attempt on the same item, or
  -- (for directly seeded schedule fixtures without prior attempt rows) the schedule shows
  -- prior history with no later attempt on that item.
  select
    count(*)::int,
    count(*) filter (
      where exists (
        select 1 from traps.attempts prev
        where prev.student_id = v_student
          and prev.item_id = a.item_id
          and (prev.created_at < a.created_at or (prev.created_at = a.created_at and prev.id < a.id))
      )
      or (
        coalesce(s.reps, 0) + coalesce(s.lapses, 0) > 1
        and not exists (
          select 1 from traps.attempts later
          where later.student_id = v_student
            and later.item_id = a.item_id
            and (later.created_at > a.created_at or (later.created_at = a.created_at and later.id > a.id))
        )
      )
    )::int
  into v_done, v_done_reviews
  from traps.attempts a
  left join traps.item_schedule s
    on s.student_id = v_student and s.item_id = a.item_id
  where a.student_id = v_student and a.mode = 'daily'
    and a.created_at >= v_start and a.created_at < v_end;

  v_done_new := v_done - v_done_reviews;
  v_review_cap_hit := not p_extra
    and v_plan.explicit_review_cap is not null
    and v_done_reviews >= v_plan.explicit_review_cap;
  v_new_cap_hit := not p_extra
    and v_plan.explicit_new_cap is not null
    and v_done_new >= v_plan.explicit_new_cap;

  v_left := case when p_extra then traps.daily_size() else greatest(v_daily_size - v_done, 0) end;
  if v_left = 0 then
    v_empty_reason := case
      when not p_extra and coalesce(v_plan.is_rest_day, false) then 'rest_day'
      when v_review_cap_hit or v_new_cap_hit then 'cap_reached'
      else 'daily_target_done'
    end;
    return jsonb_build_object(
      'items', '[]'::jsonb,
      'due', 0,
      'fresh', 0,
      'doneToday', v_done,
      'doneReviewsToday', v_done_reviews,
      'doneNewToday', v_done_new,
      'size', v_daily_size,
      'extra', p_extra,
      'emptyReason', v_empty_reason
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
    when p_extra then v_left
    when v_plan.explicit_review_cap is not null then least(v_left, greatest(0, v_plan.explicit_review_cap - v_done_reviews))
    when v_plan.has_plan then least(v_left, v_plan.review_target)
    else v_left
  end;

  -- Due-only fast path: pick up to v_review_cap eligible due reviews once and reuse them if
  -- fresh items are also needed. Views are rendered in one set-based batch.
  if v_review_cap > 0 then
    with due_pick as materialized (
      select p.item_id, p.concept_id, s.due_on::text as k1,
        uuid_hash_extended(p.item_id, v_s1) as h1,
        uuid_hash_extended(p.item_id, v_s2) as h2
      from traps.item_schedule s
      join traps.published p on p.item_id = s.item_id and p.kind = 'question'
      join traps.concepts c on c.concept_id = p.concept_id
      where s.student_id = v_student and s.due_on <= v_day
        and not exists (select 1 from traps.item_deferrals def
          where def.student_id = v_student and def.item_id = s.item_id
            and (def.suspended_at is not null or def.buried_until > v_day))
        and not exists (select 1 from traps.attempts a
          where a.student_id = v_student and a.created_at >= v_start and a.created_at < v_end
            and a.item_id = s.item_id)
        and not (s.item_id = any(v_reserved))
      order by k1, h1, h2, p.item_id
      limit v_review_cap
    )
    select
      coalesce(jsonb_agg(qv.view order by k.k1, k.h1, k.h2, k.item_id), '[]'::jsonb),
      count(*)::int
    into v_due_items, v_due
    from due_pick k
    join traps.question_views(array(select item_id from due_pick)) qv on qv.item_id = k.item_id;
  end if;

  if v_due = v_left then
    return jsonb_build_object(
      'items', v_due_items,
      'due', v_due,
      'fresh', 0,
      'doneToday', v_done,
      'doneReviewsToday', v_done_reviews,
      'doneNewToday', v_done_new,
      'size', v_daily_size,
      'extra', p_extra,
      'emptyReason', null
    );
  end if;

  v_need := v_left - v_due;
  if not p_extra and v_plan.explicit_new_cap is not null then
    v_need := least(v_need, greatest(0, v_plan.explicit_new_cap - v_done_new));
  end if;

  if v_need > 0 then
    select exists (
      select 1 from traps.student_concepts sc
      where sc.student_id = v_student and sc.cleared_at is null
    ) into v_has_open_traps;

    -- Preload distinct excluded item_ids once as a PL/pgSQL array parameter so
    -- PostgreSQL hashes p.item_id != all(v_excluded) across both Stage 1 and Stage 2.
    select coalesce(array_agg(ex.item_id), '{}'::uuid[])
    into v_excluded
    from (
      select s.item_id from traps.item_schedule s where s.student_id = v_student
      union
      select a.item_id from traps.attempts a where a.student_id = v_student
      union
      select def.item_id from traps.item_deferrals def
      where def.student_id = v_student
        and (def.suspended_at is not null or def.buried_until > v_day)
      union
      select u.item_id from unnest(v_reserved) as u(item_id) where u.item_id is not null
    ) ex;

    -- Precompute subject_rank once so Stage 1 and Stage 2 share the exact same ordering
    -- via unnest(v_subject_rank) with ordinality as sr(subject, r).
    select coalesce(
      array_agg(sr.subject order by sr.acc, sr.attempts, sr.subject),
      '{}'::text[]
    )
    into v_subject_rank
    from (
      select c.subject,
        coalesce(avg(case when a.correct then 1.0 else 0.0 end), 0.5) as acc,
        count(a.id) as attempts
      from traps.concepts c
      left join traps.attempts a on a.student_id = v_student and a.concept_id = c.concept_id
      group by c.subject
    ) sr;

    -- Stage 1: open-trap concepts only, bounded to at most v_need items per subject.
    if v_has_open_traps then
      with trap_subjects as (
        select distinct sr.subject, sr.r
        from traps.student_concepts sc
        join traps.concepts c on c.concept_id = sc.concept_id
        join unnest(v_subject_rank) with ordinality as sr(subject, r) on sr.subject = c.subject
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
            and p.item_id != all(v_excluded)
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
      pick as materialized (
        select r.item_id, r.concept_id, r.k2, r.h1, r.h2
        from ranked r
        order by r.k2, r.h1, r.h2, r.item_id
        limit v_need
      )
      select
        coalesce(jsonb_agg(qv.view order by k.k2, k.h1, k.h2, k.item_id), '[]'::jsonb),
        count(*)::int
      into v_stage1_items, v_stage1_count
      from pick k
      join traps.question_views(array(select item_id from pick)) qv on qv.item_id = k.item_id;
    end if;

    -- Stage 2: non-trap concepts only when Stage 1 yields fewer than v_need items,
    -- bounded to at most v_stage2_need items per subject in subject_rank order.
    if v_stage1_count < v_need then
      v_stage2_need := v_need - v_stage1_count;

      with bounded as (
        select t.item_id, t.concept_id, sr.subject, sr.r, t.h1, t.h2
        from unnest(v_subject_rank) with ordinality as sr(subject, r)
        cross join lateral (
          select p.item_id, p.concept_id,
            uuid_hash_extended(p.item_id, v_s1) as h1,
            uuid_hash_extended(p.item_id, v_s2) as h2
          from traps.concepts c
          join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
          where c.subject = sr.subject
            and not exists (select 1 from traps.student_concepts sc
              where sc.student_id = v_student and sc.concept_id = c.concept_id and sc.cleared_at is null)
            and p.item_id != all(v_excluded)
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
      pick as materialized (
        select r.item_id, r.concept_id, r.k2, r.h1, r.h2
        from ranked r
        order by r.k2, r.h1, r.h2, r.item_id
        limit v_stage2_need
      )
      select
        coalesce(jsonb_agg(qv.view order by k.k2, k.h1, k.h2, k.item_id), '[]'::jsonb),
        count(*)::int
      into v_stage2_items, v_stage2_count
      from pick k
      join traps.question_views(array(select item_id from pick)) qv on qv.item_id = k.item_id;
    end if;
  end if;

  -- Overflow due reviews: only backfill when no explicit review cap is set, so an explicit
  -- review cap is never exceeded even when fresh items run short.
  v_overflow_need := v_left - v_due - v_stage1_count - v_stage2_count;
  if v_overflow_need > 0
     and (p_extra or v_plan.explicit_review_cap is null)
     and v_review_cap < v_left
     and v_due = v_review_cap then
    with due_overflow as materialized (
      select p.item_id, p.concept_id, s.due_on::text as k1,
        uuid_hash_extended(p.item_id, v_s1) as h1,
        uuid_hash_extended(p.item_id, v_s2) as h2
      from traps.item_schedule s
      join traps.published p on p.item_id = s.item_id and p.kind = 'question'
      join traps.concepts c on c.concept_id = p.concept_id
      where s.student_id = v_student and s.due_on <= v_day
        and not exists (select 1 from traps.item_deferrals def
          where def.student_id = v_student and def.item_id = s.item_id
            and (def.suspended_at is not null or def.buried_until > v_day))
        and not exists (select 1 from traps.attempts a
          where a.student_id = v_student and a.created_at >= v_start and a.created_at < v_end
            and a.item_id = s.item_id)
        and not (s.item_id = any(v_reserved))
      order by k1, h1, h2, p.item_id
      offset v_review_cap
      limit v_overflow_need
    )
    select
      coalesce(jsonb_agg(qv.view order by k.k1, k.h1, k.h2, k.item_id), '[]'::jsonb),
      count(*)::int
    into v_overflow_items, v_overflow_count
    from due_overflow k
    join traps.question_views(array(select item_id from due_overflow)) qv on qv.item_id = k.item_id;
  end if;

  v_total_items := v_due + v_overflow_count + v_stage1_count + v_stage2_count;
  if v_total_items = 0 then
    v_empty_reason := case
      when v_review_cap_hit or v_new_cap_hit then 'cap_reached'
      else 'no_items_available'
    end;
  end if;

  return jsonb_build_object(
    'items', v_due_items || v_overflow_items || v_stage1_items || v_stage2_items,
    'due', v_due + v_overflow_count,
    'fresh', v_stage1_count + v_stage2_count,
    'doneToday', v_done,
    'doneReviewsToday', v_done_reviews,
    'doneNewToday', v_done_new,
    'size', v_daily_size,
    'extra', p_extra,
    'emptyReason', v_empty_reason
  );
end;
$$;

-- 3. Include isRestDay in traps.home_progress_with_plan and traps.home_bundle
drop function if exists traps.home_progress_with_plan(uuid, int);

create or replace function traps.home_progress_with_plan(
  p_student uuid,
  p_daily_target int,
  p_is_rest_day boolean default false
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_base traps.diagnostics;
  v_re traps.diagnostics;
  v_now timestamptz := clock_timestamp();
  v_has_answered boolean;
  v_base_answered int;
  v_baseline jsonb := null;
  v_recheck_open boolean := false;
begin
  -- Indexed existence probe via attempts_student_created_idx; stops at first match.
  v_has_answered := exists (
    select 1 from traps.attempts a where a.student_id = p_student
  );

  -- Unique-indexed lookup via diagnostics_one_per_kind (student_id, kind).
  select * into v_base
  from traps.diagnostics d
  where d.student_id = p_student and d.kind = 'baseline';

  if v_base.id is not null then
    if v_base.finished_at is not null then
      v_base_answered := cardinality(v_base.item_ids);
      if v_now >= v_base.finished_at + interval '30 days' then
        select * into v_re
        from traps.diagnostics d
        where d.student_id = p_student and d.kind = 'recheck';
        v_recheck_open := v_re.finished_at is null;
      end if;
    else
      select count(distinct a.item_id)::int
      into v_base_answered
      from traps.attempts a
      where a.student_id = p_student
        and a.item_id = any(v_base.item_ids)
        and a.mode = 'diagnostic'
        and a.created_at >= v_base.started_at;
    end if;

    v_baseline := jsonb_build_object(
      'finishedAt', v_base.finished_at,
      'total', cardinality(v_base.item_ids),
      'answered', v_base_answered
    );
  end if;

  return jsonb_build_object(
    'dailySize', p_daily_target,
    'answered', case when v_has_answered then 1 else 0 end,
    'recheckOpen', v_recheck_open,
    'baseline', v_baseline,
    'isRestDay', coalesce(p_is_rest_day, false)
  );
end;
$$;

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
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();
  select * into v_plan from traps.adaptive_daily_plan(v_student);

  v_trap_summary := traps.today_trap_summary();
  v_progress := traps.home_progress_with_plan(v_student, v_plan.daily_target, v_plan.is_rest_day);
  v_home := traps.home();
  v_activity := traps.activity(7);
  if coalesce(p_include_onboarding, false) then
    v_onboarding := traps.onboarding_state_with_plan(v_student, v_plan.daily_target);
  end if;
  v_queues := traps.queue_counts();
  v_resolved_issues := traps.resolved_issues_count();

  return jsonb_build_object(
    'trapSummary', v_trap_summary,
    'progress', v_progress,
    'home', v_home,
    'activity', v_activity,
    'onboarding', v_onboarding,
    'queues', v_queues,
    'resolvedIssues', v_resolved_issues,
    'profile', traps.study_profile_with_plan(
      v_student, v_plan.daily_target, v_plan.review_target, v_plan.new_target, v_plan.missed_days
    )
  );
end;
$$;

-- Keep internal helpers closed to every application role.
revoke all on function
  traps.adaptive_plan_core(uuid, int),
  traps.adaptive_daily_plan(uuid),
  traps.home_progress_with_plan(uuid, int, boolean)
  from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

commit;
