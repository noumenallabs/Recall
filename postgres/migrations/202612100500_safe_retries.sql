-- Writes that are safe to send twice.
-- On a phone a dropped connection can deliver one request twice, and a student taps again after
-- a timeout. Before this, the second copy of a baseline answer raised 'already answered' and left
-- the baseline stuck; other second copies were saved twice.
--  * Each client write carries a request key, made once per action and reused on every retry.
--    A key already saved returns what was saved for it (answers, GT logs, trap entries).
--  * Baseline/recheck: an item already answered in that diagnostic (open, or just closed by
--    this answer) returns the saved grading, and nothing is written. Daily: likewise for an
--    item already answered in today's set. This covers a second tab without the same key.
--  * Writes for one student run one at a time, so concurrent copies cannot both pass the checks.
--  * start_diagnostic no longer fails when the baseline is opened twice at once.
-- The old signatures stay and forward with no key, for pages still open on the previous version.
begin;

alter table traps.attempts add column request_key uuid;
alter table traps.gt_logs add column request_key uuid;
alter table traps.entries add column request_key uuid;
create unique index attempts_request_key on traps.attempts (student_id, request_key) where request_key is not null;
create unique index gt_logs_request_key on traps.gt_logs (student_id, request_key) where request_key is not null;
create unique index entries_request_key on traps.entries (student_id, request_key) where request_key is not null;

create function traps.lock_student(p_student uuid) returns void
language sql security definer set search_path=pg_catalog,gate,traps as $$
select pg_advisory_xact_lock(hashtextextended('traps.student:' || p_student::text, 0));
$$;
revoke execute on function traps.lock_student(uuid) from public, authenticated, anon;

create function traps.answer(p_item uuid, p_chosen int, p_confidence text, p_mode text, p_key uuid) returns jsonb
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
  if v_prev is null and (select count(*) from traps.attempts a where a.student_id = v_student and a.mode = 'daily'
    and (a.created_at at time zone 'Asia/Kolkata')::date = traps.today()) >= traps.daily_size() then
   raise exception 'daily set done' using errcode='55000';
  end if;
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

create or replace function traps.answer(p_item uuid, p_chosen int, p_confidence text, p_mode text) returns jsonb
language sql security definer set search_path=pg_catalog,gate,traps as $$
select traps.answer(p_item, p_chosen, p_confidence, p_mode, null::uuid);
$$;

create function traps.log_gt(p_platform text, p_name text, p_taken_on date, p_next date, p_answered int, p_flagged int, p_key uuid) returns uuid
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_id uuid;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 perform traps.lock_student(gate.actor());
 if p_key is not null then
  select g.id into v_id from traps.gt_logs g where g.student_id = gate.actor() and g.request_key = p_key;
  if v_id is not null then return v_id; end if;
 end if;
 if p_taken_on is null or p_taken_on > current_date + 1 or p_taken_on < current_date - 400 then
  raise exception 'taken_on out of range' using errcode='22023';
 end if;
 if length(btrim(coalesce(p_platform, ''))) not between 1 and 40 or length(btrim(coalesce(p_name, ''))) not between 1 and 80 then
  raise exception 'platform or name invalid' using errcode='22023';
 end if;
 if p_flagged is not null and p_answered is not null and p_flagged > p_answered then
  raise exception 'flagged exceeds answered' using errcode='22023';
 end if;
 if (select count(*) from traps.gt_logs g where g.student_id = gate.actor() and g.created_at > clock_timestamp() - interval '1 day') >= 20 then
  raise exception 'too many GT logs today' using errcode='55000';
 end if;
 insert into traps.gt_logs (student_id, platform, name, taken_on, next_gt_on, answered, flagged, request_key)
 values (gate.actor(), btrim(p_platform), btrim(p_name), p_taken_on, p_next, p_answered, p_flagged, p_key)
 returning id into v_id;
 return v_id;
end;
$$;

create or replace function traps.log_gt(p_platform text, p_name text, p_taken_on date, p_next date, p_answered int, p_flagged int) returns uuid
language sql security definer set search_path=pg_catalog,gate,traps as $$
select traps.log_gt(p_platform, p_name, p_taken_on, p_next, p_answered, p_flagged, null::uuid);
$$;

create function traps.add_entry(p_gt uuid, p_concept text, p_not_listed_subject text, p_question_no text, p_key_disputed boolean, p_key uuid) returns uuid
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_id uuid;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if not exists (select 1 from traps.gt_logs g where g.id = p_gt and g.student_id = gate.actor()) then
  raise exception 'not permitted' using errcode='42501';
 end if;
 perform traps.lock_student(gate.actor());
 if p_key is not null then
  select e.id into v_id from traps.entries e where e.student_id = gate.actor() and e.request_key = p_key;
  if v_id is not null then return v_id; end if;
 end if;
 if (select count(*) from traps.entries e where e.gt_id = p_gt) >= 60 then
  raise exception 'too many entries for this GT' using errcode='55000';
 end if;
 if (p_concept is null) = (p_not_listed_subject is null) then
  raise exception 'give exactly one of concept or not-listed subject' using errcode='22023';
 end if;
 if p_not_listed_subject is not null and p_not_listed_subject <> all (array[
  'Anatomy','Physiology','Biochemistry','Pathology','Microbiology','Pharmacology','Forensic Medicine',
  'Community Medicine','ENT','Ophthalmology','Medicine','Surgery','Obstetrics & Gynaecology','Pediatrics',
  'Orthopaedics','Dermatology','Psychiatry','Anaesthesia','Radiology']) then
  raise exception 'unknown subject' using errcode='22023';
 end if;
 insert into traps.entries (gt_id, student_id, concept_id, not_listed_subject, question_no, key_disputed, request_key)
 values (p_gt, gate.actor(), p_concept, p_not_listed_subject, p_question_no, coalesce(p_key_disputed, false), p_key)
 returning id into v_id;
 if p_concept is not null then
  insert into traps.student_concepts (student_id, concept_id)
  values (gate.actor(), p_concept)
  on conflict (student_id, concept_id) do update set
   times_logged = traps.student_concepts.times_logged + 1,
   cleared_at = null;
 end if;
 return v_id;
end;
$$;

create or replace function traps.add_entry(p_gt uuid, p_concept text, p_not_listed_subject text, p_question_no text, p_key_disputed boolean) returns uuid
language sql security definer set search_path=pg_catalog,gate,traps as $$
select traps.add_entry(p_gt, p_concept, p_not_listed_subject, p_question_no, p_key_disputed, null::uuid);
$$;

create or replace function traps.start_diagnostic(p_kind text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_diag traps.diagnostics; v_base traps.diagnostics; v_ids uuid[];
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_kind is null or p_kind not in ('baseline','recheck') then raise exception 'invalid kind' using errcode='22023'; end if;
 v_student := gate.actor();
 -- Two first opens at once (two taps, two tabs) used to race to the insert and fail.
 perform traps.lock_student(v_student);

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

revoke execute on function traps.answer(uuid,int,text,text,uuid), traps.log_gt(text,text,date,date,int,int,uuid),
 traps.add_entry(uuid,text,text,text,boolean,uuid) from public, authenticated, anon;
grant execute on function traps.answer(uuid,int,text,text,uuid), traps.log_gt(text,text,date,date,int,int,uuid),
 traps.add_entry(uuid,text,text,text,boolean,uuid) to recall_web;

commit;
