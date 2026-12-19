-- Replace full-bank MD5 WindowAgg sort in traps.daily_set(boolean) with bounded
-- per-subject LATERAL top-K selection over a narrow partial covering index.
--
-- Previously, when fewer than daily_size() (20) reviews were due, traps.daily_set()
-- scanned all unseen questions in traps.published, computed md5() for every row,
-- and ran row_number() over the entire bank, spilling ~3.6 MB to disk at 38,000
-- questions (~445 ms).
--
-- Now:
--   * A partial covering index on traps.published (concept_id, item_id) where
--     kind = 'question' lets candidate selection use an index-only scan without
--     touching wide JSONB body heap rows.
--   * traps.daily_set(boolean) sets plan_cache_mode = force_custom_plan so pooled
--     connections always plan with the active student's filters.
--   * due_pick is computed once and reused when fewer than v_left reviews are due,
--     so traps.item_schedule is not queried twice for due items.
--   * Fresh selection runs in two bounded stages using uuid_hash_extended() with
--     two student-derived 64-bit seeds:
--       Stage 1: open-trap concepts only, bounded per subject via LATERAL LIMIT.
--       Stage 2: non-trap concepts only when Stage 1 yields fewer than v_need
--                items, bounded per subject via LATERAL LIMIT, then numbered
--                within each subject for round-robin merging (rn * 100 + r).
--   * Question bodies are joined from traps.published only for the final <= v_left
--     picked items.
begin;

create index if not exists published_question_concept_item_idx
  on traps.published (concept_id, item_id)
  where kind = 'question';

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
  v_due_items jsonb := '[]'::jsonb;
  v_due int := 0;
  v_need int;
  v_has_open_traps boolean := false;
  v_stage1_items jsonb := '[]'::jsonb;
  v_stage1_count int := 0;
  v_stage2_items jsonb := '[]'::jsonb;
  v_stage2_count int := 0;
  v_stage2_need int;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  v_day := traps.today();
  -- Local midnight boundaries permit the (student_id, created_at) index; capture one day
  -- for both candidates and attempt counts. Conversion is independent of the session TZ.
  v_start := v_day::timestamp at time zone 'Asia/Kolkata';
  v_end := (v_day + 1)::timestamp at time zone 'Asia/Kolkata';

  select count(*)::int into v_done from traps.attempts a
  where a.student_id = v_student and a.mode = 'daily'
    and a.created_at >= v_start and a.created_at < v_end;

  -- Today's paper is the rest of today's daily_size. Once it is done, more questions come
  -- only as an explicit extra set, so the count on Today never grows under the learner.
  v_left := case when p_extra then traps.daily_size() else greatest(traps.daily_size() - v_done, 0) end;
  if v_left = 0 then
    return jsonb_build_object('items', '[]'::jsonb, 'due', 0, 'fresh', 0, 'doneToday', v_done,
      'size', traps.daily_size(), 'extra', p_extra);
  end if;

  v_s1 := hashtextextended(v_student::text, 1);
  v_s2 := hashtextextended(v_student::text, 2);

  -- Capture unfinished baseline reservations once so candidate scans avoid repeated
  -- per-row lookups into traps.diagnostics.
  select d.item_ids into v_reserved
  from traps.diagnostics d
  where d.student_id = v_student and d.kind = 'baseline' and d.finished_at is null;
  if v_reserved is null then
    v_reserved := '{}'::uuid[];
  end if;

  -- Due-only fast path: pick up to v_left eligible due reviews once and reuse them if
  -- fresh items are also needed. Bodies are joined only for the picked due items.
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
    limit v_left
  )
  select
    coalesce(jsonb_agg(traps.question_view(k.item_id, k.concept_id, p.body) order by k.k1, k.h1, k.h2, k.item_id), '[]'::jsonb),
    count(*)::int
  into v_due_items, v_due
  from due_pick k
  join traps.published p on p.item_id = k.item_id;

  if v_due = v_left then
    return jsonb_build_object('items', v_due_items, 'due', v_due, 'fresh', 0, 'doneToday', v_done,
      'size', traps.daily_size(), 'extra', p_extra);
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

  return jsonb_build_object(
    'items', v_due_items || v_stage1_items || v_stage2_items,
    'due', v_due,
    'fresh', v_stage1_count + v_stage2_count,
    'doneToday', v_done,
    'size', traps.daily_size(),
    'extra', p_extra
  );
end;
$$;

commit;
