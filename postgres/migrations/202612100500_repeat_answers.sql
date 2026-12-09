-- traps.answer(): a repeat of an answer already saved returns the saved result instead of an error.
-- On a phone a dropped connection can deliver the same answer twice (or the student taps Check
-- again after a timeout). The first copy is saved; the second used to raise 'already answered',
-- which left the baseline stuck on that question. Now:
--  * baseline/recheck: an item already answered in that diagnostic (open or just finished)
--    returns the saved grading, and nothing is written;
--  * daily: an item already answered in today's daily set returns the saved grading.
begin;

create or replace function traps.answer(p_item uuid, p_chosen int, p_confidence text, p_mode text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_body jsonb;
 v_concept text;
 v_correct boolean;
 v_cleared boolean;
 v_diag traps.diagnostics;
 v_prev boolean;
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
  -- Serialise this student's daily answers so two copies of one answer cannot both be saved.
  perform pg_advisory_xact_lock(hashtextextended('traps.daily:' || v_student::text, 0));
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

commit;
