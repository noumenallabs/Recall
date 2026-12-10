-- All questions: browse and practise every released question, by subject or concept,
-- with no set size cap and no cool-down. Students still see only released (AI-approved,
-- rights-attested) questions, and keys only after answering.
--
-- * traps.bank_subjects(): every subject with its released questions and this student's progress.
-- * traps.bank_concepts(subject): the same per concept.
-- * traps.bank_set(subject, concept, filter): the next 20 questions (unseen | wrong | all),
--   answered in practice mode. Call it again for the next 20; there is no end until the bank runs out.
-- * traps.answer(): unchanged except the abuse guard, raised from 600 to 3,000 answers a day.
begin;

create index if not exists attempts_student_item_idx on traps.attempts (student_id, item_id, created_at desc);

-- This student's latest answer per question.
create function traps.my_latest() returns table(item_id uuid, correct boolean)
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
 select distinct on (a.item_id) a.item_id, a.correct
 from traps.attempts a where a.student_id = gate.actor()
 order by a.item_id, a.created_at desc
$$;
revoke all on function traps.my_latest() from public;

create function traps.bank_subjects() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 return coalesce((
  select jsonb_agg(jsonb_build_object('subject', s.subject, 'total', s.total, 'answered', s.answered,
    'correct', s.correct, 'wrong', s.answered - s.correct, 'concepts', s.concepts) order by s.subject)
  from (
   select c.subject, count(*)::int as total, count(l.item_id)::int as answered,
    count(*) filter (where l.correct)::int as correct, count(distinct c.concept_id)::int as concepts
   from traps.published p
   join traps.concepts c on c.concept_id = p.concept_id
   left join traps.my_latest() l on l.item_id = p.item_id
   where p.kind = 'question'
   group by c.subject
  ) s), '[]'::jsonb);
end;
$$;

create function traps.bank_concepts(p_subject text) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 return coalesce((
  select jsonb_agg(jsonb_build_object('conceptId', s.concept_id, 'title', s.title, 'total', s.total,
    'answered', s.answered, 'correct', s.correct, 'wrong', s.answered - s.correct) order by s.title)
  from (
   select c.concept_id, c.title, count(*)::int as total, count(l.item_id)::int as answered,
    count(*) filter (where l.correct)::int as correct
   from traps.published p
   join traps.concepts c on c.concept_id = p.concept_id
   left join traps.my_latest() l on l.item_id = p.item_id
   where p.kind = 'question' and c.subject = p_subject
   group by c.concept_id, c.title
  ) s), '[]'::jsonb);
end;
$$;

create function traps.bank_set(p_subject text, p_concept text, p_filter text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_filter is null or p_filter not in ('unseen','wrong','all') then raise exception 'invalid filter' using errcode='22023'; end if;
 if p_subject is null and p_concept is null then raise exception 'choose a subject or a concept' using errcode='22023'; end if;
 return coalesce((
  select jsonb_agg(traps.question_view(k.item_id, k.concept_id, p.body) order by k.pick)
  from (
   select p.item_id, p.concept_id, random() as pick
   from traps.published p
   join traps.concepts c on c.concept_id = p.concept_id
   left join traps.my_latest() l on l.item_id = p.item_id
   where p.kind = 'question'
    and (p_subject is null or c.subject = p_subject)
    and (p_concept is null or p.concept_id = p_concept)
    and case p_filter when 'unseen' then l.item_id is null
                      when 'wrong' then l.item_id is not null and not l.correct
                      else true end
   order by pick
   limit 20
  ) k join traps.published p on p.item_id = k.item_id), '[]'::jsonb);
end;
$$;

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
 if v_prev is null and (select count(*) from traps.attempts a where a.student_id = v_student and a.created_at > clock_timestamp() - interval '1 day') >= 3000 then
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

revoke all on function traps.bank_subjects(), traps.bank_concepts(text), traps.bank_set(text,text,text) from public;
grant execute on function traps.bank_subjects(), traps.bank_concepts(text), traps.bank_set(text,text,text) to recall_web;

commit;
