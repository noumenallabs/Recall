begin;

-- Honest GT receipts (docs/UX-AUDIT-FIXES.md, P1 "Receipt").
--
-- 1. traps.rate returns no rate when the logged misses exceed the unflagged answers, instead of
--    a figure over 100% (the audit's fixture reached 200%).
-- 2. traps.receipt reports this test's own concepts as they stand now: ready to study, back
--    after a recent right answer, waiting for released material, cleared, and logged only as
--    'key looks wrong'. It used to report an account-wide count capped at ten, which changed
--    when a different test was logged. Body copied from 202612080100_traps.sql.

create or replace function traps.rate(p_traps int, p_answered int, p_flagged int) returns numeric
language sql immutable security definer set search_path=pg_catalog,gate,traps as $$
select case when p_answered is null or p_answered - coalesce(p_flagged, 0) <= 0 then null
 when p_traps > p_answered - coalesce(p_flagged, 0) then null
 else round(p_traps * 100.0 / (p_answered - coalesce(p_flagged, 0)), 1) end
$$;

create or replace function traps.receipt(p_gt uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 g traps.gt_logs;
 v_traps int;
 v_not_listed int;
 v_disputed int;
 v_ready int; v_later int; v_waiting int; v_cleared int; v_disputed_only int;
 v_by_subject jsonb;
 v_repeats jsonb;
 v_prev uuid;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 select * into g from traps.gt_logs where id = p_gt and student_id = gate.actor();
 if not found then raise exception 'not permitted' using errcode='42501'; end if;

 select count(*)::int,
  count(*) filter (where e.not_listed_subject is not null)::int,
  count(*) filter (where e.key_disputed)::int
 into v_traps, v_not_listed, v_disputed
 from traps.entries e
 where e.gt_id = g.id;

 select coalesce(jsonb_agg(jsonb_build_object('subject', s.subject, 'count', s.n) order by s.n desc, s.subject), '[]'::jsonb)
 into v_by_subject
 from (
  select coalesce(c.subject, e.not_listed_subject) as subject, count(*)::int as n
  from traps.entries e
  left join traps.concepts c on c.concept_id = e.concept_id
  where e.gt_id = g.id
  group by 1
 ) s;

 select coalesce(jsonb_agg(jsonb_build_object('conceptId', r.concept_id, 'title', r.title, 'timesLogged', r.times_logged)
  order by r.times_logged desc, r.title), '[]'::jsonb)
 into v_repeats
 from (
  select distinct sc.concept_id, c.title, sc.times_logged
  from traps.entries e
  join traps.student_concepts sc on sc.student_id = e.student_id and sc.concept_id = e.concept_id
  join traps.concepts c on c.concept_id = sc.concept_id
  where e.gt_id = g.id and sc.times_logged >= 2
 ) r;

 select p.id into v_prev
 from traps.gt_logs p
 where p.student_id = g.student_id and (p.taken_on, p.created_at) < (g.taken_on, g.created_at)
 order by p.taken_on desc, p.created_at desc
 limit 1;

 -- Counts for this test's concepts only, as they stand now. Another test's log never changes them.
 with mine as (
  select distinct e.concept_id from traps.entries e
  where e.gt_id = g.id and e.concept_id is not null and not e.key_disputed
 ), st as (
  select m.concept_id, sc.cleared_at,
   m.concept_id in (select * from traps.studyable_concepts()) as studyable,
   traps.held_back(g.student_id, m.concept_id) as held
  from mine m
  join traps.student_concepts sc on sc.student_id = g.student_id and sc.concept_id = m.concept_id
 )
 select count(*) filter (where cleared_at is null and studyable and not held)::int,
  count(*) filter (where cleared_at is null and studyable and held)::int,
  count(*) filter (where cleared_at is null and not studyable)::int,
  count(*) filter (where cleared_at is not null)::int
 into v_ready, v_later, v_waiting, v_cleared
 from st;

 -- Concepts logged in this test only as 'key looks wrong': they never enter study.
 select count(*)::int into v_disputed_only from (
  select e.concept_id from traps.entries e
  where e.gt_id = g.id and e.concept_id is not null
  group by e.concept_id having bool_and(e.key_disputed)
 ) d;

 return jsonb_build_object(
  'gtId', g.id,
  'name', g.name,
  'platform', g.platform,
  'takenOn', g.taken_on,
  'traps', v_traps,
  'notListed', v_not_listed,
  'disputed', v_disputed,
  'bySubject', v_by_subject,
  'repeats', v_repeats,
  'rate', traps.rate(v_traps, g.answered, g.flagged),
  'previousRate', case when v_prev is null then null else traps.gt_rate(v_prev) end,
  'readyNow', v_ready,
  'later', v_later,
  'waiting', v_waiting,
  'cleared', v_cleared,
  'disputedOnly', v_disputed_only,
  -- Kept for older clients: now this test's ready concepts, not an account-wide count.
  'tomorrow', v_ready);
end;
$$;

commit;
