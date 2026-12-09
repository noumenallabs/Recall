-- Daily practice, the baseline diagnostic, its day-30 recheck, and progress.
-- The study app's main loop: a short daily set of released questions, scheduled by spaced
-- repetition from each student's own answers. Mock-test traps feed the same loop: questions
-- on a student's open traps come first among new questions.
-- Students still see only released, approved, rights-attested items (traps.published_items()),
-- and answer keys are returned only after an answer is recorded.
begin;

alter table traps.attempts drop constraint attempts_mode_check;
alter table traps.attempts add constraint attempts_mode_check
 check (mode in ('practice','retest','hunt','daily','diagnostic','recheck'));

-- One row per question a student has answered: when it is next due.
create table traps.item_schedule (
 student_id uuid not null references gate.members,
 item_id uuid not null references gate.items,
 concept_id text not null references traps.concepts,
 interval_days int not null check (interval_days between 1 and 180),
 due_on date not null,
 reps int not null default 0,
 lapses int not null default 0,
 last_at timestamptz not null,
 primary key (student_id, item_id)
);
create index item_schedule_due_idx on traps.item_schedule (student_id, due_on);

-- The baseline diagnostic and its day-30 recheck (the same questions, asked again).
create table traps.diagnostics (
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references gate.members,
 kind text not null check (kind in ('baseline','recheck')),
 item_ids uuid[] not null check (cardinality(item_ids) between 1 and 40),
 started_at timestamptz not null default clock_timestamp(),
 finished_at timestamptz
);
create unique index diagnostics_one_per_kind on traps.diagnostics (student_id, kind);

revoke all on traps.item_schedule, traps.diagnostics
 from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

-- The student's calendar day. The pilot is in India.
create function traps.today() returns date
language sql stable set search_path=pg_catalog as $$
select (clock_timestamp() at time zone 'Asia/Kolkata')::date
$$;

create function traps.daily_size() returns int
language sql immutable set search_path=pg_catalog as $$ select 20 $$;

-- A question as a student sees it before answering: no key, no rationales.
create function traps.question_view(p_item uuid, p_concept text, p_body jsonb) returns jsonb
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
select jsonb_build_object(
 'itemId', p_item,
 'conceptId', p_concept,
 'title', coalesce((select c.title from traps.concepts c where c.concept_id = p_concept), p_body->>'title'),
 'subject', (select c.subject from traps.concepts c where c.concept_id = p_concept),
 'stem', p_body->>'stem',
 'options', (select jsonb_agg(o.opt->'text' order by o.ord)
   from jsonb_array_elements(p_body->'options') with ordinality as o(opt, ord)),
 'reviewBasis', (select s.basis from gate.status s where s.id = p_item))
$$;

-- Spaced repetition, a small SM-2: wrong or guessed answers come back tomorrow;
-- sure answers stretch the gap most.
create function traps.reschedule(p_student uuid, p_item uuid, p_concept text, p_correct boolean, p_confidence text)
returns void
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_row traps.item_schedule; v_interval int;
begin
 select * into v_row from traps.item_schedule where student_id = p_student and item_id = p_item for update;
 if not p_correct or p_confidence = 'guess' then
  v_interval := 1;
 elsif v_row.student_id is null or v_row.reps = 0 then
  v_interval := case when p_confidence = 'sure' then 3 else 2 end;
 else
  v_interval := greatest(v_row.interval_days + 1,
   ceil(v_row.interval_days * case when p_confidence = 'sure' then 2.5 else 1.5 end)::int);
 end if;
 v_interval := least(v_interval, 180);
 insert into traps.item_schedule (student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
 values (p_student, p_item, p_concept, v_interval, traps.today() + v_interval,
  case when p_correct and p_confidence is distinct from 'guess' then 1 else 0 end,
  case when p_correct then 0 else 1 end, clock_timestamp())
 on conflict (student_id, item_id) do update set
  interval_days = excluded.interval_days,
  due_on = excluded.due_on,
  reps = case when p_correct and p_confidence is distinct from 'guess' then traps.item_schedule.reps + 1 else 0 end,
  lapses = traps.item_schedule.lapses + case when p_correct then 0 else 1 end,
  last_at = excluded.last_at;
end;
$$;

-- Today's set: questions due for review first, then new ones. Among new questions, those on
-- the student's open traps come first, then one per subject in turn, weakest subject first.
create function traps.daily() returns jsonb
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
  select p.item_id, p.concept_id, p.body, 1 as bucket,
   case when exists (select 1 from traps.student_concepts sc
     where sc.student_id = v_student and sc.concept_id = p.concept_id and sc.cleared_at is null) then '0' else '1' end as k1,
   row_number() over (partition by c.subject order by md5(v_student::text || p.item_id::text))::int * 100 + sr.r::int as k2,
   md5(v_student::text || p.item_id::text) as k3
  from pub p
  join traps.concepts c on c.concept_id = p.concept_id
  join subject_rank sr on sr.subject = c.subject
  where not exists (select 1 from traps.item_schedule s where s.student_id = v_student and s.item_id = p.item_id)
   and not exists (select 1 from traps.attempts a where a.student_id = v_student and a.item_id = p.item_id)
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

-- The baseline: 20 questions, one per subject first, so the first look covers the syllabus.
-- The recheck asks the baseline's questions again, 30 days after the baseline was finished.
-- Calling it again resumes: it returns the questions not yet answered.
create function traps.start_diagnostic(p_kind text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_diag traps.diagnostics; v_base traps.diagnostics; v_ids uuid[];
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_kind is null or p_kind not in ('baseline','recheck') then raise exception 'invalid kind' using errcode='22023'; end if;
 v_student := gate.actor();

 select * into v_diag from traps.diagnostics d where d.student_id = v_student and d.kind = p_kind;
 if v_diag.id is not null and v_diag.finished_at is not null then
  raise exception 'already finished' using errcode='55000';
 end if;

 if v_diag.id is null then
  if p_kind = 'baseline' then
   select array_agg(x.item_id order by x.round, x.h) into v_ids from (
    select p.item_id, md5(v_student::text || p.item_id::text) as h,
     row_number() over (partition by c.subject order by md5(v_student::text || p.item_id::text)) as round
    from traps.published_items() p
    join traps.concepts c on c.concept_id = p.concept_id
    where p.kind = 'question'
    order by round, h
    limit 20
   ) x;
  else
   select * into v_base from traps.diagnostics d where d.student_id = v_student and d.kind = 'baseline';
   if v_base.finished_at is null or v_base.finished_at > clock_timestamp() - interval '30 days' then
    raise exception 'recheck not open yet' using errcode='55000';
   end if;
   select array_agg(i order by ord) into v_ids
   from unnest(v_base.item_ids) with ordinality as u(i, ord)
   where i in (select item_id from traps.published_items());
  end if;
  if v_ids is null then raise exception 'no reviewed questions yet' using errcode='55000'; end if;
  insert into traps.diagnostics (student_id, kind, item_ids) values (v_student, p_kind, v_ids)
  returning * into v_diag;
 end if;

 return jsonb_build_object(
  'kind', v_diag.kind,
  'total', cardinality(v_diag.item_ids),
  'items', coalesce((
   select jsonb_agg(traps.question_view(p.item_id, p.concept_id, p.body) order by u.ord)
   from unnest(v_diag.item_ids) with ordinality as u(i, ord)
   join traps.published_items() p on p.item_id = u.i
   where not exists (select 1 from traps.attempts a
     where a.student_id = v_student and a.item_id = u.i
      and a.mode = case when p_kind = 'baseline' then 'diagnostic' else 'recheck' end
      and a.created_at >= v_diag.started_at)
  ), '[]'::jsonb));
end;
$$;

-- answer(): as before, plus the new modes. Every answer reschedules its question;
-- diagnostic answers must belong to the student's open diagnostic, which closes itself
-- when its last question is answered.
create or replace function traps.answer(p_item uuid, p_chosen int, p_confidence text, p_mode text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_body jsonb;
 v_concept text;
 v_correct boolean;
 v_cleared boolean;
 v_diag traps.diagnostics;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();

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
 if (select count(*) from traps.attempts a where a.student_id = v_student and a.created_at > clock_timestamp() - interval '1 day') >= 600 then
  raise exception 'too many attempts today' using errcode='55000';
 end if;

 if p_mode in ('diagnostic','recheck') then
  select * into v_diag from traps.diagnostics d
  where d.student_id = v_student and d.kind = case when p_mode = 'diagnostic' then 'baseline' else 'recheck' end
   and d.finished_at is null and p_item = any(d.item_ids)
  for update;
  if v_diag.id is null then raise exception 'not part of an open diagnostic' using errcode='55000'; end if;
  if exists (select 1 from traps.attempts a where a.student_id = v_student and a.item_id = p_item
    and a.mode = p_mode and a.created_at >= v_diag.started_at) then
   raise exception 'already answered' using errcode='55000';
  end if;
 end if;
 if p_mode = 'daily' and (select count(*) from traps.attempts a where a.student_id = v_student and a.mode = 'daily'
   and (a.created_at at time zone 'Asia/Kolkata')::date = traps.today()) >= traps.daily_size() then
  raise exception 'daily set done' using errcode='55000';
 end if;

 v_correct := p_chosen = (v_body->>'answerIndex')::int;
 insert into traps.attempts (student_id, concept_id, item_id, chosen, correct, confidence, mode)
 values (v_student, v_concept, p_item, p_chosen, v_correct, p_confidence, p_mode);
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

-- Diagnostic result: right answers overall and by subject, from that diagnostic's own answers.
create function traps.diagnostic_result(p_student uuid, p_diag traps.diagnostics) returns jsonb
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
select case when p_diag.id is null then null else jsonb_build_object(
 'startedAt', p_diag.started_at,
 'finishedAt', p_diag.finished_at,
 'total', cardinality(p_diag.item_ids),
 'answered', (select count(*)::int from traps.attempts a where a.student_id = p_student and a.item_id = any(p_diag.item_ids)
   and a.mode = case when p_diag.kind = 'baseline' then 'diagnostic' else 'recheck' end and a.created_at >= p_diag.started_at),
 'correct', (select count(*)::int from traps.attempts a where a.student_id = p_student and a.item_id = any(p_diag.item_ids)
   and a.mode = case when p_diag.kind = 'baseline' then 'diagnostic' else 'recheck' end and a.created_at >= p_diag.started_at and a.correct),
 'bySubject', coalesce((select jsonb_agg(jsonb_build_object('subject', x.subject, 'answered', x.n, 'correct', x.ok) order by x.subject)
   from (select c.subject, count(*)::int as n, count(*) filter (where a.correct)::int as ok
    from traps.attempts a join traps.concepts c on c.concept_id = a.concept_id
    where a.student_id = p_student and a.item_id = any(p_diag.item_ids)
     and a.mode = case when p_diag.kind = 'baseline' then 'diagnostic' else 'recheck' end and a.created_at >= p_diag.started_at
    group by c.subject) x), '[]'::jsonb)) end
$$;

create function traps.progress() returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_base traps.diagnostics; v_re traps.diagnostics; v_days date[]; v_streak int := 0; v_day date;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 select * into v_base from traps.diagnostics d where d.student_id = v_student and d.kind = 'baseline';
 select * into v_re from traps.diagnostics d where d.student_id = v_student and d.kind = 'recheck';

 -- Streak: consecutive days with at least one answer, ending today (or yesterday, if today is still open).
 select array_agg(distinct (a.created_at at time zone 'Asia/Kolkata')::date) into v_days
 from traps.attempts a where a.student_id = v_student and a.created_at > clock_timestamp() - interval '400 days';
 v_day := traps.today();
 if v_days is not null and not (v_day = any(v_days)) then v_day := v_day - 1; end if;
 while v_days is not null and v_day = any(v_days) loop
  v_streak := v_streak + 1; v_day := v_day - 1;
 end loop;

 return jsonb_build_object(
  'streak', v_streak,
  'answered', (select count(*)::int from traps.attempts a where a.student_id = v_student),
  'answeredToday', (select count(*)::int from traps.attempts a where a.student_id = v_student
    and (a.created_at at time zone 'Asia/Kolkata')::date = traps.today()),
  'dailyDoneToday', (select count(*)::int from traps.attempts a where a.student_id = v_student and a.mode = 'daily'
    and (a.created_at at time zone 'Asia/Kolkata')::date = traps.today()),
  'dueToday', (select count(*)::int from traps.item_schedule s where s.student_id = v_student and s.due_on <= traps.today()
    and s.item_id in (select item_id from traps.published_items())),
  'dailySize', traps.daily_size(),
  'subjects', coalesce((select jsonb_agg(jsonb_build_object('subject', x.subject, 'answered', x.n, 'correct', x.ok) order by x.subject)
    from (select c.subject, count(*)::int as n, count(*) filter (where a.correct)::int as ok
     from traps.attempts a join traps.concepts c on c.concept_id = a.concept_id
     where a.student_id = v_student group by c.subject) x), '[]'::jsonb),
  -- Retention: answers to questions first answered at least 7 days earlier.
  'retention', (select jsonb_build_object('answered', count(*)::int, 'correct', count(*) filter (where a.correct)::int)
    from traps.attempts a
    where a.student_id = v_student and exists (select 1 from traps.attempts f
     where f.student_id = v_student and f.item_id = a.item_id and f.created_at <= a.created_at - interval '7 days')),
  'baseline', traps.diagnostic_result(v_student, v_base),
  'recheck', traps.diagnostic_result(v_student, v_re),
  'recheckOpensOn', case when v_base.finished_at is null then null
    else ((v_base.finished_at + interval '30 days') at time zone 'Asia/Kolkata')::date end);
end;
$$;

create or replace function traps.delete_my_data() returns void
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 delete from traps.item_schedule where student_id = gate.actor();
 delete from traps.diagnostics where student_id = gate.actor();
 delete from traps.attempts where student_id = gate.actor();
 delete from traps.entries where student_id = gate.actor();
 delete from traps.gt_logs where student_id = gate.actor();
 delete from traps.student_concepts where student_id = gate.actor();
 delete from traps.prefs where student_id = gate.actor();
end;
$$;

create or replace function traps.export_my_data() returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 return jsonb_build_object(
  'gtLogs', coalesce((select jsonb_agg(to_jsonb(g) order by g.created_at) from traps.gt_logs g where g.student_id = gate.actor()), '[]'::jsonb),
  'entries', coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at) from traps.entries e where e.student_id = gate.actor()), '[]'::jsonb),
  'studentConcepts', coalesce((select jsonb_agg(to_jsonb(sc)) from traps.student_concepts sc where sc.student_id = gate.actor()), '[]'::jsonb),
  'attempts', coalesce((select jsonb_agg(to_jsonb(a) order by a.id) from traps.attempts a where a.student_id = gate.actor()), '[]'::jsonb),
  'schedule', coalesce((select jsonb_agg(to_jsonb(s) order by s.item_id) from traps.item_schedule s where s.student_id = gate.actor()), '[]'::jsonb),
  'diagnostics', coalesce((select jsonb_agg(to_jsonb(d) order by d.started_at) from traps.diagnostics d where d.student_id = gate.actor()), '[]'::jsonb),
  'prefs', coalesce((select to_jsonb(p) from traps.prefs p where p.student_id = gate.actor()), 'null'::jsonb));
end;
$$;

revoke execute on function traps.today(), traps.daily_size(), traps.question_view(uuid,text,jsonb),
 traps.reschedule(uuid,uuid,text,boolean,text), traps.daily(), traps.start_diagnostic(text),
 traps.diagnostic_result(uuid,traps.diagnostics), traps.progress()
 from public, authenticated, anon;
grant execute on function traps.daily(), traps.start_diagnostic(text), traps.progress() to recall_web;

commit;
