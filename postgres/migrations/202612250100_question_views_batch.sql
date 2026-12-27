-- Add a set-based traps.question_views(uuid[]) SQL helper and switch multi-item
-- question-serving RPCs to render each returned batch in a single pass.
--
-- Previously traps.question_view(uuid, text, jsonb) ran once per returned row,
-- repeating SECURITY DEFINER setup, gate.actor()/traps.today()/traps.prefs reads,
-- gate.status joins, gate.reviews aggregations, and four traps.next_interval()
-- evaluations per item. Keeping traps.question_view intact preserves single-item
-- callers (traps.next_card, traps.practice_item) and existing pg_proc contracts.
begin;

create or replace function traps.question_views(p_item_ids uuid[])
returns table(item_id uuid, view jsonb)
language sql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = auto as $$
with ctx as materialized (
 select
  me.student_id,
  traps.today() as today,
  r.r as retention,
  (power(r.r / 100.0::double precision, -2.0) - 1.0) / (power(0.9::double precision, -2.0) - 1.0) as scale
 from (select gate.actor() as student_id) me
 left join traps.prefs pr on pr.student_id = me.student_id
 cross join lateral (
  select least(greatest(coalesce(pr.desired_retention, 90), 75), 95)::int as r
 ) r
),
pubs as materialized (
 select p.item_id, p.version_id, p.concept_id, p.body
 from traps.published p
 where p.item_id = any(p_item_ids)
   and p.kind = 'question'
),
approved_at as (
 select r.version_id, max(r.created_at) as reviewed_at
 from gate.reviews r
 where r.version_id = any(array(select pubs.version_id from pubs))
   and r.decision = 'approve'
 group by r.version_id
),
statuses as (
 select s.id, s.basis
 from gate.status s
 where s.id = any(p_item_ids)
)
select
 p.item_id,
 jsonb_build_object(
  'itemId', p.item_id,
  'versionId', p.version_id,
  'conceptId', p.concept_id,
  'title', coalesce(c.title, p.body->>'title'),
  'subject', c.subject,
  'stem', p.body->>'stem',
  'options', (
   select jsonb_agg(o.opt->'text' order by o.ord)
   from jsonb_array_elements(p.body->'options') with ordinality as o(opt, ord)
  ),
  'selectionKind', traps.question_selection_kind(p.body),
  'reviewBasis', st.basis,
  'reviewedAt', ra.reviewed_at,
  'intervalPreview', case
   when ctx.student_id is null then null
   else jsonb_build_object(
    'sure', iv.sure_iv,
    'unsure', iv.unsure_iv,
    'guess', 1,
    'wrong', 1,
    'sameDay', iv.same_day
   )
  end
 ) as view
from pubs p
cross join ctx
left join traps.concepts c on c.concept_id = p.concept_id
left join traps.item_schedule sched
  on sched.student_id = ctx.student_id and sched.item_id = p.item_id
left join statuses st on st.id = p.item_id
left join approved_at ra on ra.version_id = p.version_id
cross join lateral (
 select
  base.same_day,
  case
   when base.same_day then sched.interval_days
   when ctx.retention = 90 then least(base.raw_sure, 180)
   else least(greatest(1, round(base.raw_sure * ctx.scale)::int), 180)
  end as sure_iv,
  case
   when base.same_day then sched.interval_days
   when ctx.retention = 90 then least(base.raw_unsure, 180)
   else least(greatest(1, round(base.raw_unsure * ctx.scale)::int), 180)
  end as unsure_iv
 from (
  select
   coalesce(
    sched.student_id is not null
    and (sched.last_at at time zone 'Asia/Kolkata')::date = ctx.today,
    false
   ) as same_day,
   case
    when sched.student_id is null or sched.reps = 0 then 3
    else greatest(sched.interval_days + 1, ceil(sched.interval_days * 2.5)::int)
   end as raw_sure,
   case
    when sched.student_id is null or sched.reps = 0 then 2
    else greatest(sched.interval_days + 1, ceil(sched.interval_days * 1.5)::int)
   end as raw_unsure
 ) base
) iv
$$;

revoke all on function traps.question_views(uuid[])
 from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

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
        select def.item_id from traps.item_deferrals def
        where def.student_id = v_student
          and (def.suspended_at is not null or def.buried_until > v_day)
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
        select def.item_id from traps.item_deferrals def
        where def.student_id = v_student
          and (def.suspended_at is not null or def.buried_until > v_day)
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

create or replace function traps.bank_page(
  p_subjects text[] default null,
  p_concept text default null,
  p_sources text[] default array['all'],
  p_difficulty text default 'any',
  p_seed text default null,
  p_after_hash text default null,
  p_after_id uuid default null,
  p_limit int default 10
) returns jsonb
language plpgsql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
  v_items jsonb;
  v_remaining int;
  v_next_cursor text;
  v_count int;
  v_held int := 0;
  v_s1 bigint;
  v_s2 bigint;
  v_a1 bigint;
  v_a2 bigint;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_seed is null or p_seed !~ '^[0-9a-f]{32}$' then
    raise exception 'invalid seed' using errcode = '22023';
  end if;
  if (p_after_hash is null) <> (p_after_id is null) then
    raise exception 'invalid position' using errcode = '22023';
  end if;
  if p_after_hash is not null and p_after_hash !~ '^[0-9a-f]{32}$' then
    raise exception 'invalid position' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 10 then
    raise exception 'invalid page size' using errcode = '22023';
  end if;
  perform traps.bank_check_scope(p_concept, p_sources, p_difficulty);

  v_student := gate.actor();

  v_s1 := hashtextextended(p_seed, 1);
  v_s2 := hashtextextended(p_seed, 2);
  if p_after_hash is not null then
    v_a1 := traps.bank_hex_key(substr(p_after_hash, 1, 16));
    v_a2 := traps.bank_hex_key(substr(p_after_hash, 17, 16));
  end if;

  -- after_pos holds every remaining question of the run, so it carries only the id and the two
  -- keys (kept small enough to stay in memory); the page's rows are rendered in one batch.
  with after_pos as (
    select k.item_id, k.k1, k.k2
    from (
      select bp.item_id,
        uuid_hash_extended(bp.item_id, v_s1) as k1,
        uuid_hash_extended(bp.item_id, v_s2) as k2
      from traps.bank_pool(v_student, p_subjects, p_concept, p_sources, p_difficulty) bp
    ) k
    where p_after_hash is null or (k.k1, k.k2, k.item_id) > (v_a1, v_a2, p_after_id)
  ),
  page_rows as materialized (
    select a.item_id, a.k1, a.k2,
      traps.bank_key_hex(a.k1) || traps.bank_key_hex(a.k2) as h
    from after_pos a
    order by a.k1, a.k2, a.item_id
    limit p_limit
  )
  select
    coalesce((
      select jsonb_agg(
        qv.view || jsonb_build_object('posHash', pr.h)
        order by pr.k1, pr.k2, pr.item_id
      )
      from page_rows pr
      join traps.question_views(array(select item_id from page_rows)) qv on qv.item_id = pr.item_id
    ), '[]'::jsonb),
    (select count(*)::int from after_pos),
    (select pr.h || '.' || pr.item_id::text from page_rows pr order by pr.k1 desc, pr.k2 desc, pr.item_id desc limit 1)
  into v_items, v_remaining, v_next_cursor;

  v_count := jsonb_array_length(v_items);

  -- Only worth computing when nothing is left: it explains an empty run ("finish your baseline").
  if v_remaining = 0 then
    select count(*)::int into v_held
    from traps.bank_pool_flags(v_student, p_subjects, p_concept, p_difficulty) f
    where f.held;
  end if;

  return jsonb_build_object(
    'seed', p_seed,
    'items', v_items,
    'remainingFromPosition', v_remaining,
    'nextCursor', v_next_cursor,
    'hasMore', v_remaining > v_count,
    'heldInScope', v_held
  );
end;
$$;

create or replace function traps.queue_set(p_queue text, p_limit int default 10) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_limit int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 v_limit := least(greatest(coalesce(p_limit, 10), 1), 50);
 return coalesce((
  with q as materialized (
   select qi.item_id, row_number() over () as ord
   from traps.queue_items(v_student, p_queue) qi
   limit v_limit
  )
  select jsonb_agg(qv.view order by q.ord)
  from q
  join traps.question_views(array(select item_id from q)) qv on qv.item_id = q.item_id
 ), '[]'::jsonb);
end;
$$;

create or replace function traps.mock_misses_set(p_session_id uuid, p_limit int default 20) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare v_session traps.mock_sessions; v_limit int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 select * into v_session from traps.mock_sessions ms
 where ms.id = p_session_id and ms.student_id = gate.actor();
 if not found or v_session.submitted_at is null then
  raise exception 'mock not submitted' using errcode='55000';
 end if;
 v_limit := least(greatest(coalesce(p_limit, 20), 1), 50);
 return coalesce((
  with q as materialized (
   select (u.ord - 1)::int as item_index, u.item_id
   from unnest(v_session.item_ids, v_session.version_ids) with ordinality as u(item_id, version_id, ord)
   join gate.versions v on v.id = u.version_id
   join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int
   where ma.confidence = 'sure'
     and cardinality(ma.selected_indices) > 0
     and ma.selected_indices is distinct from traps.question_answer_indices(v.body)
   order by (u.ord - 1)
   limit v_limit
  )
  select jsonb_agg(qv.view order by q.item_index)
  from q
  join traps.question_views(array(select item_id from q)) qv on qv.item_id = q.item_id
 ), '[]'::jsonb);
end;
$$;

create or replace function traps.recheck_dropped_set(p_limit int default 20) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_base traps.diagnostics; v_recheck traps.diagnostics; v_limit int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 select * into v_base from traps.diagnostics d where d.student_id = v_student and d.kind = 'baseline';
 select * into v_recheck from traps.diagnostics d where d.student_id = v_student and d.kind = 'recheck';
 if v_base.finished_at is null or v_recheck.finished_at is null then return '[]'::jsonb; end if;
 v_limit := least(greatest(coalesce(p_limit, 20), 1), 50);
 return coalesce((
  with q as materialized (
   select p.item_id, u.ord
   from unnest(v_base.item_ids) with ordinality u(item_id, ord)
   join traps.diagnostic_answers_with_conf(v_base) b on b.item_id = u.item_id
   join traps.diagnostic_answers_with_conf(v_recheck) r on r.item_id = b.item_id and r.version_id = b.version_id
   join traps.published p on p.item_id = b.item_id and p.kind = 'question'
   where b.confidence = 'sure' and not r.correct
   order by u.ord
   limit v_limit
  )
  select jsonb_agg(qv.view order by q.ord)
  from q
  join traps.question_views(array(select item_id from q)) qv on qv.item_id = q.item_id
 ), '[]'::jsonb);
end;
$$;

create or replace function traps.start_diagnostic(p_kind text) returns jsonb
language plpgsql security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
 v_student uuid;
 v_diag traps.diagnostics;
 v_base traps.diagnostics;
 v_s1 bigint;
 v_s2 bigint;
 v_ids uuid[];
 v_versions uuid[];
 v_items jsonb;
 v_answered int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_kind is null or p_kind not in ('baseline','recheck') then raise exception 'invalid kind' using errcode='22023'; end if;
 v_student:=gate.actor();
 perform traps.lock_student(v_student);

 select * into v_diag from traps.diagnostics d where d.student_id=v_student and d.kind=p_kind;
 if v_diag.finished_at is not null then raise exception 'already finished' using errcode='55000'; end if;
 if p_kind='recheck' then
  select * into v_base from traps.diagnostics d where d.student_id=v_student and d.kind='baseline';
  if v_base.finished_at is null or v_base.finished_at>clock_timestamp()-interval '30 days' then
   raise exception 'recheck not open yet' using errcode='55000';
  end if;
 end if;

 if v_diag.id is null then
  if p_kind='baseline' then
   v_s1 := hashtextextended(v_student::text, 1);
   v_s2 := hashtextextended(v_student::text, 2);

   with subjects as (
    select distinct c.subject
    from traps.concepts c
   ),
   bounded as (
    select t.item_id, s.subject, t.h1, t.h2
    from subjects s
    cross join lateral (
     select p.item_id,
       uuid_hash_extended(p.item_id, v_s1) as h1,
       uuid_hash_extended(p.item_id, v_s2) as h2
     from traps.concepts c
     join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
     where c.subject = s.subject
     order by h1, h2, p.item_id
     limit 20
    ) t
   ),
   ranked as (
    select b.item_id, b.h1, b.h2,
      row_number() over (partition by b.subject order by b.h1, b.h2, b.item_id) as round
    from bounded b
   ),
   pick as (
    select r.item_id, r.round, r.h1, r.h2
    from ranked r
    order by r.round, r.h1, r.h2, r.item_id
    limit 20
   )
   select array_agg(k.item_id order by k.round, k.h1, k.h2, k.item_id),
          array_agg(p.version_id order by k.round, k.h1, k.h2, k.item_id)
   into v_ids, v_versions
   from pick k
   join traps.published p on p.item_id = k.item_id and p.kind = 'question';

   if v_ids is null or cardinality(v_ids) = 0 then raise exception 'no reviewed questions yet' using errcode='55000'; end if;
  else
   v_ids:=v_base.item_ids;
   select array_agg(p.version_id order by u.ord) into v_versions
   from unnest(v_ids) with ordinality u(item_id,ord)
   left join traps.diagnostic_answers(v_base) a on a.item_id=u.item_id
   left join traps.published p on p.item_id=u.item_id and p.version_id=a.version_id and p.kind='question';
  end if;
  insert into traps.diagnostics(student_id,kind,item_ids,version_ids) values(v_student,p_kind,v_ids,v_versions)
   returning * into v_diag;
 elsif v_diag.version_ids is null then
  -- A legacy open set already has an item order. Preserve recorded answers as-is.
  -- Pin ungraded baseline items on first reload, and for a legacy recheck use only verified baseline pairs.
  update traps.diagnostics set version_ids=(
   select array_agg(case when old.item_id is not null then old.version_id else p.version_id end order by u.ord)
   from unnest(v_diag.item_ids) with ordinality u(item_id,ord)
   left join traps.diagnostic_answers(v_diag) old on old.item_id=u.item_id
   left join traps.diagnostic_answers(v_base) b on b.item_id=u.item_id
   left join traps.published p on p.item_id=u.item_id and p.kind='question'
    and (p_kind='baseline' or p.version_id=b.version_id)
  ) where id=v_diag.id returning * into v_diag;
 end if;

 set local plan_cache_mode = auto;
 v_diag:=traps.finish_diagnostic_if_exhausted(v_diag);
 with pending as materialized (
  select t.item_id, t.ord
  from traps.diagnostic_pending(v_diag) t
 )
 select coalesce(jsonb_agg(qv.view order by t.ord),'[]'::jsonb)
 into v_items
 from pending t
 join traps.question_views(array(select item_id from pending)) qv on qv.item_id = t.item_id;
 select count(*)::int into v_answered from traps.diagnostic_answers(v_diag);
 return jsonb_build_object('kind',v_diag.kind,'total',v_answered+jsonb_array_length(v_items),
  'items',v_items,'answeredBefore',v_answered);
end
$$;

commit;
