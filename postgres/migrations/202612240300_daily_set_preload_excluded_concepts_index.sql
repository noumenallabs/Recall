-- Preload excluded item UUIDs and subject rankings once per traps.daily_set(boolean)
-- invocation and add a covering index on traps.concepts (subject, concept_id).
--
-- Previously, Stage 1 and Stage 2 each recomputed subject_rank and materialized the
-- 4-way UNION excluded CTE, and Stage 2 rescanned the unindexed excluded CTE plus
-- traps.concepts sequentially once per subject inside its CROSS JOIN LATERAL loop.
--
-- Now:
--   * concepts_subject_concept_idx on traps.concepts (subject, concept_id) lets
--     per-subject LATERAL lookups use an Index Only Scan without touching the heap.
--   * v_excluded uuid[] and v_subject_rank text[] are precomputed once in PL/pgSQL
--     before Stage 1 and reused across Stage 1 and Stage 2.
--   * With plan_cache_mode = force_custom_plan preserved, PostgreSQL hashes the
--     constant PL/pgSQL array parameter for p.item_id != all(v_excluded), eliminating
--     per-subject CTE Scan on excluded loops while keeping bounded LATERAL top-K.
begin;

create index if not exists concepts_subject_concept_idx
  on traps.concepts (subject, concept_id);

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
  v_excluded uuid[];
  v_subject_rank text[];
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

  select count(*)::int into v_done from traps.attempts a
  where a.student_id = v_student and a.mode = 'daily'
    and a.created_at >= v_start and a.created_at < v_end;

  v_left := case when p_extra then traps.daily_size() else greatest(v_daily_size - v_done, 0) end;
  if v_left = 0 then
    return jsonb_build_object('items', '[]'::jsonb, 'due', 0, 'fresh', 0, 'doneToday', v_done,
      'size', v_daily_size, 'extra', p_extra);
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
    when v_plan.explicit_review_cap is not null then least(v_left, v_plan.explicit_review_cap)
    when v_plan.has_plan then least(v_left, v_plan.review_target)
    else v_left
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
      coalesce(jsonb_agg(traps.question_view(k.item_id, k.concept_id, p.body) order by k.k1, k.h1, k.h2, k.item_id), '[]'::jsonb),
      count(*)::int
    into v_due_items, v_due
    from due_pick k
    join traps.published p on p.item_id = k.item_id;
  end if;

  if v_due = v_left then
    return jsonb_build_object('items', v_due_items, 'due', v_due, 'fresh', 0, 'doneToday', v_done,
      'size', v_daily_size, 'extra', p_extra);
  end if;

  v_need := v_left - v_due;
  if not p_extra and v_plan.explicit_new_cap is not null then
    v_need := least(v_need, v_plan.explicit_new_cap);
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

commit;
