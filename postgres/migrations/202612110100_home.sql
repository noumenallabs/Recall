-- The redesigned Home, no daily cap, the reason behind a miss, and the blind-spot drill.
-- * traps.home(): what the Home screen shows. The forecast counts questions whose next review
--   falls in the next 7 days (the scheduler's estimate of when each would be forgotten), the
--   register counts each subject's released questions by memory state, blind spots are questions
--   whose latest answer was "sure" and wrong, and the paper is today's daily answers in order.
-- * Daily practice has no cap: traps.daily() always serves the next set, and traps.answer() no
--   longer refuses a daily answer past 20. The 600-answers-a-day rate limit stays.
-- * traps.tag_miss(): after a wrong answer the student may say why (did not know, mixed it up,
--   misread, fell for a trap). It is stored on that answer and summed on Home.
-- * traps.blind_spots(): the questions behind the blind-spot count, answered in practice mode.
-- Students still see only released, approved, rights-attested items, and keys only after answering.
begin;

alter table traps.attempts add column miss_reason text
 check (miss_reason in ('didnt_know','mixed_up','misread','trap'));

create or replace function traps.answer(p_item uuid, p_chosen int, p_confidence text, p_mode text, p_key uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_body jsonb;
 v_concept text;
 v_correct boolean;
 v_cleared boolean;
 v_diag traps.diagnostics;
 v_prev boolean;
 v_key_item uuid;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 -- One write at a time per student: copies of one request cannot both pass the checks below.
 perform traps.lock_student(v_student);

 select q.body, q.concept_id into v_body, v_concept
 from traps.published_items() q
 where q.item_id = p_item and q.kind = 'question';
 if not found then raise exception 'item not available' using errcode='55000'; end if;

 if p_mode is null or p_mode not in ('practice','retest','hunt','daily','diagnostic','recheck') then
  raise exception 'invalid mode' using errcode='22023';
 end if;
 if p_confidence is not null and p_confidence not in ('sure','unsure','guess') then
  raise exception 'invalid confidence' using errcode='22023';
 end if;
 if p_confidence is null and p_mode <> 'hunt' then
  raise exception 'confidence required' using errcode='22023';
 end if;
 if p_chosen is null or p_chosen < 0 or p_chosen >= jsonb_array_length(v_body->'options') then
  raise exception 'choice out of range' using errcode='22023';
 end if;
 -- The same request key again: report what was saved for it.
 if p_key is not null then
  select a.item_id, a.correct into v_key_item, v_prev from traps.attempts a
  where a.student_id = v_student and a.request_key = p_key;
  if v_key_item is not null and v_key_item <> p_item then
   raise exception 'request key reused' using errcode='22023';
  end if;
 end if;
 if v_prev is null and (select count(*) from traps.attempts a where a.student_id = v_student and a.created_at > clock_timestamp() - interval '1 day') >= 600 then
  raise exception 'too many attempts today' using errcode='55000';
 end if;

 if v_prev is not null then
  null;
 elsif p_mode in ('diagnostic','recheck') then
  -- Finished diagnostics count too: a resent last answer arrives after the close.
  select * into v_diag from traps.diagnostics d
  where d.student_id = v_student and d.kind = case when p_mode = 'diagnostic' then 'baseline' else 'recheck' end
   and p_item = any(d.item_ids)
  for update;
  if v_diag.id is null then raise exception 'not part of an open diagnostic' using errcode='55000'; end if;
  select a.correct into v_prev from traps.attempts a
  where a.student_id = v_student and a.item_id = p_item and a.mode = p_mode and a.created_at >= v_diag.started_at
  order by a.created_at limit 1;
  if v_prev is null and v_diag.finished_at is not null then
   raise exception 'not part of an open diagnostic' using errcode='55000';
  end if;
 elsif p_mode = 'daily' then
  select a.correct into v_prev from traps.attempts a
  where a.student_id = v_student and a.item_id = p_item and a.mode = 'daily'
   and (a.created_at at time zone 'Asia/Kolkata')::date = traps.today()
  order by a.created_at limit 1;
 end if;

 if v_prev is not null then
  -- A repeat: report the saved grading and write nothing.
  v_correct := v_prev;
 else
  v_correct := p_chosen = (v_body->>'answerIndex')::int;
  insert into traps.attempts (student_id, concept_id, item_id, chosen, correct, confidence, mode, request_key)
  values (v_student, v_concept, p_item, p_chosen, v_correct, p_confidence, p_mode, p_key);
  perform traps.reschedule(v_student, p_item, v_concept, v_correct, p_confidence);

  if v_diag.id is not null and not exists (
   select 1 from unnest(v_diag.item_ids) as u(i)
   where u.i in (select item_id from traps.published_items())
    and not exists (select 1 from traps.attempts a where a.student_id = v_student and a.item_id = u.i
     and a.mode = p_mode and a.created_at >= v_diag.started_at)) then
   update traps.diagnostics set finished_at = clock_timestamp() where id = v_diag.id;
  end if;

  -- Cleared: two sure-correct non-hunt answers on different items at least 7 days apart.
  if p_mode <> 'hunt'
   and exists (
    select 1 from traps.student_concepts sc
    where sc.student_id = v_student and sc.concept_id = v_concept and sc.cleared_at is null)
   and exists (
    select 1
    from traps.attempts a1
    join traps.attempts a2 on a2.student_id = a1.student_id and a2.concept_id = a1.concept_id
    where a1.student_id = v_student and a1.concept_id = v_concept
     and a1.mode <> 'hunt' and a1.correct and a1.confidence = 'sure'
     and a2.mode <> 'hunt' and a2.correct and a2.confidence = 'sure'
     and a2.item_id <> a1.item_id
     and a2.created_at >= a1.created_at + interval '7 days')
  then
   update traps.student_concepts
   set cleared_at = clock_timestamp()
   where student_id = v_student and concept_id = v_concept;
  end if;
 end if;

 select sc.cleared_at is not null into v_cleared
 from traps.student_concepts sc
 where sc.student_id = v_student and sc.concept_id = v_concept;

 return jsonb_build_object(
  'correct', v_correct,
  'answerIndex', (v_body->>'answerIndex')::int,
  'options', (select jsonb_agg(jsonb_build_object('text', o.opt->>'text', 'rationale', o.opt->>'rationale') order by o.ord)
   from jsonb_array_elements(v_body->'options') with ordinality as o(opt, ord)),
  'cleared', coalesce(v_cleared, false),
  'conceptId', v_concept);
end;
$$;

create or replace function traps.daily() returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_done int; v_left int; v_items jsonb; v_due int; v_new int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();

 select count(*)::int into v_done from traps.attempts a
 where a.student_id = v_student and a.mode = 'daily'
  and (a.created_at at time zone 'Asia/Kolkata')::date = traps.today();
 -- No daily cap: each call serves the next set of up to daily_size questions not answered today.
 v_left := traps.daily_size();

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

create function traps.tag_miss(p_item uuid, p_reason text) returns void
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_id bigint;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_reason is null or p_reason not in ('didnt_know','mixed_up','misread','trap') then
  raise exception 'invalid reason' using errcode='22023';
 end if;
 v_student := gate.actor();
 perform traps.lock_student(v_student);
 select a.id into v_id from traps.attempts a
 where a.student_id = v_student and a.item_id = p_item and not a.correct
  and a.created_at > clock_timestamp() - interval '1 day'
 order by a.created_at desc limit 1;
 if v_id is null then raise exception 'no recent wrong answer' using errcode='55000'; end if;
 update traps.attempts set miss_reason = p_reason where id = v_id;
end;
$$;

-- Questions whose most recent answer was sure and wrong.
create function traps.blind_spot_items(p_student uuid) returns table (item_id uuid, concept_id text)
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
 select l.item_id, l.concept_id from (
  select distinct on (a.item_id) a.item_id, a.concept_id, a.correct, a.confidence
  from traps.attempts a where a.student_id = p_student
  order by a.item_id, a.created_at desc, a.id desc
 ) l
 where not l.correct and l.confidence = 'sure'
  and l.item_id in (select p.item_id from traps.published_items() p where p.kind = 'question')
$$;
revoke execute on function traps.blind_spot_items(uuid) from public, authenticated, anon;

create function traps.blind_spots(p_limit int) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 return coalesce((
  select jsonb_agg(traps.question_view(p.item_id, p.concept_id, p.body) order by md5(v_student::text || p.item_id::text))
  from (select p.item_id, p.concept_id, p.body from traps.published_items() p
   join traps.blind_spot_items(v_student) b on b.item_id = p.item_id
   where p.kind = 'question'
   order by md5(v_student::text || p.item_id::text)
   limit least(greatest(coalesce(p_limit, 20), 1), 50)) p), '[]'::jsonb);
end;
$$;

create function traps.home() returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_today date;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 v_today := traps.today();
 return (
  with pub as (
   select p.item_id, c.subject from traps.published_items() p
   join traps.concepts c on c.concept_id = p.concept_id where p.kind = 'question'
  ),
  sched as (
   select s.item_id, s.interval_days, s.due_on from traps.item_schedule s
   join pub on pub.item_id = s.item_id where s.student_id = v_student
  ),
  reg as (
   select pub.subject,
    count(*)::int as total,
    count(*) filter (where s.item_id is null)::int as unseen,
    count(*) filter (where s.due_on <= v_today + 7)::int as slipping,
    count(*) filter (where s.due_on > v_today + 7 and s.interval_days >= 21)::int as solid,
    count(*) filter (where s.due_on > v_today + 7 and s.interval_days < 21)::int as holding
   from pub left join sched s on s.item_id = pub.item_id
   group by pub.subject
  ),
  -- Today's daily answers. The key is shown only for questions already answered.
  paper as (
   select a.correct, a.confidence, a.miss_reason, a.created_at, a.id, a.chosen,
    (p.body->>'answerIndex')::int as key, jsonb_array_length(p.body->'options') as n_options
   from traps.attempts a join traps.published_items() p on p.item_id = a.item_id
   where a.student_id = v_student and a.mode = 'daily'
    and (a.created_at at time zone 'Asia/Kolkata')::date = v_today
  ),
  blind as (
   select b.item_id, c.subject, c.title from traps.blind_spot_items(v_student) b
   join traps.concepts c on c.concept_id = b.concept_id
  )
  select jsonb_build_object(
   'today', v_today,
   'dueNow', (select count(*)::int from sched where due_on <= v_today),
   'forecast', (select jsonb_agg(jsonb_build_object('day', d::date, 'count',
      (select count(*)::int from sched where due_on = d::date)) order by d)
     from generate_series(v_today + 1, v_today + 7, interval '1 day') d),
   'register', coalesce((select jsonb_agg(jsonb_build_object('subject', subject, 'total', total, 'unseen', unseen,
      'slipping', slipping, 'solid', solid, 'holding', holding) order by subject) from reg), '[]'::jsonb),
   'paper', coalesce((select jsonb_agg(jsonb_build_object('correct', correct, 'sure', confidence = 'sure',
      'missReason', miss_reason, 'chosen', chosen, 'key', key, 'options', n_options) order by created_at, id) from paper), '[]'::jsonb),
   'blindSpots', jsonb_build_object('count', (select count(*)::int from blind),
     'subjects', coalesce((select jsonb_agg(jsonb_build_object('subject', subject, 'count', n) order by n desc, subject)
      from (select subject, count(*)::int as n from blind group by subject) x), '[]'::jsonb)),
   'missReasons', coalesce((select jsonb_object_agg(miss_reason, n) from (
      select a.miss_reason, count(*)::int as n from traps.attempts a
      where a.student_id = v_student and a.miss_reason is not null and a.created_at > clock_timestamp() - interval '30 days'
      group by a.miss_reason) r), '{}'::jsonb))
 );
end;
$$;

revoke execute on function traps.tag_miss(uuid,text), traps.blind_spots(int), traps.home() from public, authenticated, anon;
grant execute on function traps.tag_miss(uuid,text), traps.blind_spots(int), traps.home() to recall_web;

commit;
