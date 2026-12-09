-- traps.daily(): number the subject rotation separately for trap and non-trap questions.
-- Numbering both together let a subject whose first question in rotation sat on an open trap
-- drop out of the first round of the regular rotation.
begin;

create or replace function traps.daily() returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_done int; v_left int; v_items jsonb; v_due int; v_new int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();

 select count(*)::int into v_done from traps.attempts a
 where a.student_id = v_student and a.mode = 'daily'
  and (a.created_at at time zone 'Asia/Kolkata')::date = traps.today();
 v_left := greatest(traps.daily_size() - v_done, 0);

 with pub as (
  select p.item_id, p.concept_id, p.body from traps.published_items() p
  join traps.concepts c on c.concept_id = p.concept_id
  where p.kind = 'question'
 ),
 answered_today as (
  select distinct a.item_id from traps.attempts a
  where a.student_id = v_student and (a.created_at at time zone 'Asia/Kolkata')::date = traps.today()
 ),
 due as (
  select p.item_id, p.concept_id, p.body, 0 as bucket, s.due_on::text as k1, 0 as k2, md5(v_student::text || p.item_id::text) as k3
  from traps.item_schedule s join pub p on p.item_id = s.item_id
  where s.student_id = v_student and s.due_on <= traps.today()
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
  select t.item_id, t.concept_id, t.body, 1 as bucket, t.k1,
   row_number() over (partition by t.k1, t.subject order by t.k3)::int * 100 + t.r::int as k2,
   t.k3
  from (
  select p.item_id, p.concept_id, p.body, c.subject, sr.r,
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
 select coalesce(jsonb_agg(traps.question_view(item_id, concept_id, body) order by bucket, k1, k2, k3), '[]'::jsonb),
  count(*) filter (where bucket = 0)::int, count(*) filter (where bucket = 1)::int
 into v_items, v_due, v_new
 from pick;

 return jsonb_build_object('items', v_items, 'due', v_due, 'fresh', v_new,
  'doneToday', v_done, 'size', traps.daily_size());
end;
$$;

commit;
