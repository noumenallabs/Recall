begin;

-- Today's paper has a finish line (docs/UX-AUDIT-FIXES.md, P1 "Today").
--
-- traps.daily() used to serve up to 20 more questions on every call, so returning after 3
-- answers grew the paper from 20 to 23. It now serves only the rest of today's 20.
-- traps.daily_set(true) is the explicit "extra practice" set, labelled extra.
-- Body copied from 202612120600_daily_due_fast_path.sql; only the size and the label change.
create function traps.daily_set(p_extra boolean) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_done int; v_left int; v_items jsonb; v_due int; v_new int;
 v_day date; v_start timestamptz; v_end timestamptz;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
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

 -- A full due-only set needs no fresh-subject ranking. Keep the same date text and
 -- MD5 tie ordering; only released questions with valid concepts can fill the set.
 with due_pick as materialized (
  select p.item_id, p.concept_id, s.due_on::text as k1, md5(v_student::text || p.item_id::text) as k3
  from traps.item_schedule s
  join traps.published p on p.item_id = s.item_id and p.kind = 'question'
  join traps.concepts c on c.concept_id = p.concept_id
  where s.student_id = v_student and s.due_on <= v_day
   and not exists (select 1 from traps.attempts a
    where a.student_id = v_student and a.created_at >= v_start and a.created_at < v_end
     and a.item_id = s.item_id)
  order by k1, k3
  limit v_left
 )
 select jsonb_agg(traps.question_view(k.item_id, k.concept_id, p.body) order by k.k1, k.k3)
 into v_items
 from due_pick k join traps.published p on p.item_id = k.item_id
 where (select count(*) from due_pick) = v_left;

 if v_items is not null then
  return jsonb_build_object('items', v_items, 'due', v_left, 'fresh', 0, 'doneToday', v_done,
   'size', traps.daily_size(), 'extra', p_extra);
 end if;

 -- Fewer than one set is due. The mixed picker still fills with the existing
 -- weak-subject rotation and open-trap priority.
 with pub as (
  select p.item_id, p.concept_id from traps.published_items() p
  join traps.concepts c on c.concept_id = p.concept_id
  where p.kind = 'question'
 ),
 answered_today as (
  select distinct a.item_id from traps.attempts a
  where a.student_id = v_student and a.created_at >= v_start and a.created_at < v_end
 ),
 due as (
  select p.item_id, p.concept_id, 0 as bucket, s.due_on::text as k1, 0 as k2, md5(v_student::text || p.item_id::text) as k3
  from traps.item_schedule s join pub p on p.item_id = s.item_id
  where s.student_id = v_student and s.due_on <= v_day
   and s.item_id not in (select item_id from answered_today)
 ),
 subject_rank as (
  select c.subject,
   row_number() over (order by
    coalesce(avg(case when a.correct then 1.0 else 0.0 end), 0.5),
    count(a.id), c.subject) as r
  from traps.concepts c
  left join traps.attempts a on a.student_id = v_student and a.concept_id = c.concept_id
  group by c.subject
 ),
 fresh as (
  select t.item_id, t.concept_id, 1 as bucket, t.k1,
   row_number() over (partition by t.k1, t.subject order by t.k3)::int * 100 + t.r::int as k2,
   t.k3
  from (
  select p.item_id, p.concept_id, c.subject, sr.r,
   case when exists (select 1 from traps.student_concepts sc
     where sc.student_id = v_student and sc.concept_id = p.concept_id and sc.cleared_at is null) then '0' else '1' end as k1,
   md5(v_student::text || p.item_id::text) as k3
  from pub p
  join traps.concepts c on c.concept_id = p.concept_id
  join subject_rank sr on sr.subject = c.subject
  where not exists (select 1 from traps.item_schedule s where s.student_id = v_student and s.item_id = p.item_id)
   and not exists (select 1 from traps.attempts a where a.student_id = v_student and a.item_id = p.item_id)
  ) t
 ),
 pick as (
  select * from (select * from due union all select * from fresh) x
  order by bucket, k1, k2, k3
  limit v_left
 )
 -- Bodies are fetched only for the questions picked, not carried through the sort.
 select coalesce(jsonb_agg(traps.question_view(k.item_id, k.concept_id, p.body) order by k.bucket, k.k1, k.k2, k.k3), '[]'::jsonb),
  count(*) filter (where k.bucket = 0)::int, count(*) filter (where k.bucket = 1)::int
 into v_items, v_due, v_new
 from pick k join traps.published p on p.item_id = k.item_id;

 return jsonb_build_object('items', v_items, 'due', v_due, 'fresh', v_new,
  'doneToday', v_done, 'size', traps.daily_size(), 'extra', p_extra);
end;
$$;

create or replace function traps.daily() returns jsonb
language sql security definer set search_path=pg_catalog,gate,traps as $$ select traps.daily_set(false) $$;

revoke all on function traps.daily_set(boolean) from public, authenticated, anon;
grant execute on function traps.daily_set(boolean) to recall_web;

commit;
