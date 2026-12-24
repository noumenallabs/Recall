-- Replace full-bank MD5 WindowAgg sorts in traps.start_mock() and
-- traps.start_diagnostic('baseline') with bounded per-subject LATERAL top-K
-- selection using uuid_hash_extended() over existing partial covering indexes.
--
-- Previously:
--   * traps.start_mock() scanned every published question in traps.published,
--     ran a correlated NOT EXISTS anti-join against traps.diagnostics per row,
--     evaluated md5() twice per row, and ran an unbounded WindowAgg sort before
--     limiting to 180 or 200 items.
--   * traps.start_diagnostic('baseline') scanned every published question,
--     evaluated md5() twice per row, and ran an unbounded WindowAgg sort before
--     limiting to 20 items.
--
-- Now:
--   * Both functions set plan_cache_mode = force_custom_plan.
--   * traps.start_mock() preloads open diagnostic item IDs once into a uuid[]
--     variable via diagnostics_one_per_kind instead of a per-row NOT EXISTS.
--   * Both functions compute two 64-bit seeds via hashtextextended() and run a
--     bounded per-subject LATERAL query reading only p.item_id so Postgres uses
--     an Index Only Scan on published_question_concept_item_idx.
--   * traps.start_diagnostic('baseline') bounds each subject slice to 20.
--   * traps.start_mock() bounds each subject slice to ceil(v_target_total /
--     subject_count), falling back to v_target_total per subject only when
--     sparse subjects return fewer than v_target_total items.
--   * traps.published is joined (via published_question_pool_idx) only for the
--     picked items to fetch version_id.
begin;

create or replace function traps.start_mock(p_profile text default 'neet-pg') returns jsonb
language plpgsql security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_target_total int;
 v_section_count int;
 v_sec_duration_min int;
 v_reserved uuid[];
 v_seed text;
 v_s1 bigint;
 v_s2 bigint;
 v_subject_count int;
 v_per_subject int;
 v_ids uuid[];
 v_versions uuid[];
 v_total int;
 v_sections jsonb := '[]'::jsonb;
 v_s int;
 v_base int;
 v_rem int;
 v_cursor int := 0;
 v_cnt int;
 v_sec_dur_min int;
 v_sec_dur_sec int;
 v_total_duration_sec int := 0;
 v_now timestamptz;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_profile is null or p_profile not in ('neet-pg','ini-cet') then
  raise exception 'invalid mock profile' using errcode='22023';
 end if;
 v_student := gate.actor();
 perform traps.lock_student(v_student);

 -- Check for an unsubmitted session for this profile; sync expired sections / auto-submit if needed.
 select * into v_session
 from traps.mock_sessions ms
 where ms.student_id = v_student and ms.profile_id = p_profile and ms.submitted_at is null
 order by ms.started_at desc
 limit 1;

 if v_session.id is not null then
  v_session := traps.sync_mock_session(v_session.id);
  if v_session.submitted_at is not null then
   v_session := null;
  end if;
 end if;

 if v_session.id is null then
  if p_profile = 'neet-pg' then
   v_target_total := 180; v_section_count := 5; v_sec_duration_min := 42;
  else
   v_target_total := 200; v_section_count := 4; v_sec_duration_min := 45;
  end if;

  -- Preload open diagnostic item IDs once via diagnostics_one_per_kind instead of
  -- running a correlated NOT EXISTS anti-join per question.
  select coalesce(array_agg(distinct u.item_id), '{}'::uuid[])
  into v_reserved
  from traps.diagnostics d
  cross join lateral unnest(d.item_ids) as u(item_id)
  where d.student_id = v_student and d.finished_at is null;

  select count(distinct c.subject)::int into v_subject_count from traps.concepts c;
  if v_subject_count = 0 then
   raise exception 'no reviewed questions yet' using errcode='55000';
  end if;

  v_seed := v_student::text || ':' || clock_timestamp()::text;
  v_s1 := hashtextextended(v_seed, 1);
  v_s2 := hashtextextended(v_seed, 2);
  v_per_subject := ceil(v_target_total::numeric / v_subject_count)::int;

  loop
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
       and not (p.item_id = any(v_reserved))
     order by h1, h2, p.item_id
     limit v_per_subject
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
    limit v_target_total
   )
   select array_agg(k.item_id order by k.round, k.h1, k.h2, k.item_id),
          array_agg(p.version_id order by k.round, k.h1, k.h2, k.item_id)
   into v_ids, v_versions
   from pick k
   join traps.published p on p.item_id = k.item_id and p.kind = 'question';

   exit when coalesce(cardinality(v_ids), 0) = 0
     or cardinality(v_ids) >= v_target_total
     or v_per_subject >= v_target_total;
   v_per_subject := v_target_total;
  end loop;

  if v_ids is null or cardinality(v_ids) = 0 then
   raise exception 'no reviewed questions yet' using errcode='55000';
  end if;

  v_now := clock_timestamp();
  v_total := cardinality(v_ids);
  v_section_count := least(v_section_count, v_total);
  v_base := v_total / v_section_count;
  v_rem := v_total % v_section_count;

  for v_s in 0..(v_section_count - 1) loop
   v_cnt := v_base + case when v_s < v_rem then 1 else 0 end;
   v_sec_dur_min := greatest(1, round((v_cnt::numeric / (v_target_total::numeric / case when p_profile = 'neet-pg' then 5 else 4 end)) * v_sec_duration_min)::int);
   v_sec_dur_sec := v_sec_dur_min * 60;
   v_total_duration_sec := v_total_duration_sec + v_sec_dur_sec;
   v_sections := v_sections || jsonb_build_array(jsonb_build_object(
    'index', v_s,
    'label', 'Section ' || (v_s + 1),
    'startIndex', v_cursor,
    'endIndex', v_cursor + v_cnt,
    'durationSeconds', v_sec_dur_sec,
    'startedAt', case when v_s = 0 then v_now else null end,
    'deadlineAt', case when v_s = 0 then v_now + make_interval(secs => v_sec_dur_sec) else null end,
    'locked', false,
    'lockedAt', null
   ));
   v_cursor := v_cursor + v_cnt;
  end loop;

  insert into traps.mock_sessions(student_id, profile_id, started_at, deadline_at, item_ids, version_ids, sections, active_section_index)
  values (v_student, p_profile, v_now, v_now + make_interval(secs => greatest(300, v_total_duration_sec)), v_ids, v_versions, v_sections, 0)
  returning * into v_session;
 end if;

 set local plan_cache_mode = auto;
 return traps.mock_session_payload(v_session);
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
 select coalesce(jsonb_agg(traps.question_view(p.item_id,p.concept_id,p.body) order by t.ord),'[]'::jsonb)
 into v_items from traps.diagnostic_pending(v_diag) t join traps.published p on p.item_id=t.item_id;
 select count(*)::int into v_answered from traps.diagnostic_answers(v_diag);
 return jsonb_build_object('kind',v_diag.kind,'total',v_answered+jsonb_array_length(v_items),
  'items',v_items,'answeredBefore',v_answered);
end
$$;

commit;
