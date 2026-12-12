begin;

-- UX audit containment (docs/UX-AUDIT-FIXES.md).
--
-- 1. Same-day repeats do not advance the schedule. A correct answer on a question already answered today
--    (Asia/Kolkata day) leaves its interval and due date alone, so rehearsal cannot postpone the next
--    independent check. A wrong answer still brings the review forward.
-- 2. A concept clears only on a sure-correct answer now, paired with an earlier sure-correct answer on a
--    different question at least 7 days before, both since the concept was last logged.
-- 3. A blind spot is a question whose latest answer is wrong and that was answered wrong with Sure since it
--    was last answered correctly. A later unsure miss no longer hides an earlier sure miss.
-- 4. traps.next_card returns the note's own id and review basis, so the study card's label never comes
--    from the question it is paired with.

create or replace function traps.reschedule(p_student uuid, p_item uuid, p_concept text, p_correct boolean, p_confidence text)
returns void
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_row traps.item_schedule; v_interval int;
begin
 select * into v_row from traps.item_schedule where student_id = p_student and item_id = p_item for update;
 -- The attempt being graded is already inserted; last_at is the previous graded answer.
 if v_row.student_id is not null and p_correct and p_confidence is distinct from 'guess'
    and (v_row.last_at at time zone 'Asia/Kolkata')::date = traps.today() then
  return;
 end if;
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

create or replace function traps.blind_spot_items(p_student uuid) returns table (item_id uuid, concept_id text)
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
 select l.item_id, l.concept_id from (
  select distinct on (a.item_id) a.item_id, a.concept_id, a.correct
  from traps.attempts a where a.student_id = p_student
  order by a.item_id, a.created_at desc, a.id desc
 ) l
 where not l.correct
  and exists(select 1 from traps.attempts s where s.student_id = p_student and s.item_id = l.item_id
   and not s.correct and s.confidence = 'sure'
   and s.created_at > coalesce((select max(c.created_at) from traps.attempts c
     where c.student_id = p_student and c.item_id = l.item_id and c.correct), '-infinity'::timestamptz))
  and l.item_id in (select p.item_id from traps.published_items() p where p.kind = 'question')
$$;

create or replace function traps.answer(p_item uuid,p_version uuid,p_choices int[],p_confidence text,p_mode text,p_key uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid; v_pub traps.published; v_attempt traps.attempts; v_diag traps.diagnostics;
 v_choices int[]; v_key int[]; v_correct boolean; v_cleared boolean; v_due date;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student:=gate.actor();
 perform traps.lock_student(v_student);
 if p_version is null then raise exception 'question version required' using errcode='55000'; end if;
 select * into v_pub from traps.published p where p.item_id=p_item and p.kind='question' for share;
 if not found then raise exception 'item not available' using errcode='55000'; end if;
 if v_pub.version_id<>p_version then raise exception 'question version changed' using errcode='55000'; end if;

 if p_mode is null or p_mode not in ('practice','retest','hunt','daily','diagnostic','recheck') then
  raise exception 'invalid mode' using errcode='22023';
 end if;
 if (p_confidence is null and p_mode<>'hunt') or (p_confidence is not null and p_confidence not in ('sure','unsure','guess')) then
  raise exception 'invalid confidence' using errcode='22023';
 end if;
 v_key:=traps.question_answer_indices(v_pub.body);
 if v_key is null then raise exception 'item not available' using errcode='55000'; end if;
 if coalesce(cardinality(p_choices),0) not between 1 and 12
    or (traps.question_selection_kind(v_pub.body)='single' and cardinality(p_choices)<>1)
    or exists(select 1 from unnest(p_choices) c(i) where i is null or i<0 or i>=jsonb_array_length(v_pub.body->'options'))
    or (select count(distinct i) from unnest(p_choices) c(i))<>cardinality(p_choices) then
  raise exception 'invalid choices' using errcode='22023';
 end if;
 select array_agg(i order by i) into v_choices from unnest(p_choices) c(i);

 if p_key is not null then
  select * into v_attempt from traps.attempts a where a.student_id=v_student and a.request_key=p_key;
  if v_attempt.id is not null and (v_attempt.item_id is distinct from p_item or v_attempt.version_id is distinct from p_version
     or v_attempt.choice_indices is distinct from v_choices or v_attempt.confidence is distinct from p_confidence
     or v_attempt.mode is distinct from p_mode) then
   raise exception 'request key reused' using errcode='22023';
  end if;
 end if;

 if v_attempt.id is null then
  if p_mode in ('diagnostic','recheck') then
   select * into v_diag from traps.diagnostics d where d.student_id=v_student
    and d.kind=case p_mode when 'diagnostic' then 'baseline' else 'recheck' end and p_item=any(d.item_ids)
   for update;
   if v_diag.id is null then raise exception 'not part of an open diagnostic' using errcode='55000'; end if;
   select * into v_attempt from traps.attempts a where a.student_id=v_student and a.item_id=p_item
    and a.mode=p_mode and a.created_at>=v_diag.started_at
    order by a.created_at,a.id limit 1;
   if v_attempt.id is null then
    if v_diag.finished_at is not null then raise exception 'not part of an open diagnostic' using errcode='55000'; end if;
    if v_diag.version_ids[array_position(v_diag.item_ids,p_item)] is distinct from p_version then
     raise exception 'question version changed' using errcode='55000';
    end if;
   end if;
  elsif p_mode='daily' then
   select * into v_attempt from traps.attempts a where a.student_id=v_student and a.item_id=p_item
    and a.mode='daily' and (a.created_at at time zone 'Asia/Kolkata')::date=traps.today()
    order by a.created_at,a.id limit 1;
  end if;
 end if;

 if v_attempt.id is not null then
  -- A second tab may have chosen differently. Do not present that score as this tab's grade.
  if v_attempt.version_id is distinct from p_version or v_attempt.choice_indices is distinct from v_choices
     or v_attempt.confidence is distinct from p_confidence then
   raise exception 'answer already saved' using errcode='55000';
  end if;
  v_correct:=v_attempt.correct; v_due:=v_attempt.result_due_on; v_cleared:=v_attempt.result_cleared;
 else
  if (select count(*) from traps.attempts a where a.student_id=v_student
      and a.created_at>clock_timestamp()-interval '1 day')>=3000 then
   raise exception 'too many attempts today' using errcode='55000';
  end if;
  v_correct:=v_choices=v_key;
  insert into traps.attempts(student_id,concept_id,item_id,version_id,chosen,choice_indices,correct,confidence,mode,request_key,result_cleared)
   values(v_student,v_pub.concept_id,p_item,p_version,v_choices[1],v_choices,v_correct,p_confidence,p_mode,p_key,false)
   returning * into v_attempt;
  perform traps.reschedule(v_student,p_item,v_pub.concept_id,v_correct,p_confidence);
  select s.due_on into v_due from traps.item_schedule s where s.student_id=v_student and s.item_id=p_item;

  if v_diag.id is not null then perform traps.finish_diagnostic_if_exhausted(v_diag); end if;

  -- Clearance: this answer and an earlier one, both sure-correct outside Hunt, on different questions at
  -- least 7 days apart, both inside the current episode (since the concept was last logged). A wrong
  -- answer can never clear, and evidence from before a re-log does not count.
  if p_mode<>'hunt' and v_correct and p_confidence='sure'
   and exists(select 1 from traps.student_concepts sc where sc.student_id=v_student and sc.concept_id=v_pub.concept_id and sc.cleared_at is null)
   and exists(
    select 1 from traps.attempts a1
    where a1.student_id=v_student and a1.concept_id=v_pub.concept_id
     and a1.mode<>'hunt' and a1.correct and a1.confidence='sure' and a1.item_id<>p_item
     and a1.created_at<=v_attempt.created_at-interval '7 days'
     and a1.created_at>=coalesce((select max(e.created_at) from traps.entries e
       where e.student_id=v_student and e.concept_id=v_pub.concept_id),'-infinity'::timestamptz)
   ) then
   update traps.student_concepts set cleared_at=clock_timestamp() where student_id=v_student and concept_id=v_pub.concept_id;
  end if;
  select coalesce((select sc.cleared_at is not null from traps.student_concepts sc
     where sc.student_id=v_student and sc.concept_id=v_pub.concept_id),false) into v_cleared;
  update traps.attempts set result_due_on=v_due,result_cleared=v_cleared where id=v_attempt.id;
 end if;

 return jsonb_build_object(
  'versionId',p_version,'correct',v_correct,'answerIndex',case when cardinality(v_key)=1 then v_key[1] end,
  'answerIndices',v_key,'dueOn',v_due,'cleared',v_cleared,'conceptId',v_pub.concept_id,
  'options',(select jsonb_agg(jsonb_build_object('text',o.opt->>'text','rationale',o.opt->>'rationale') order by o.ord)
   from jsonb_array_elements(v_pub.body->'options') with ordinality as o(opt,ord)),
  'sources',coalesce((select jsonb_agg(jsonb_build_object('label',s.a->>'label','url',s.a->>'url') order by s.ord)
   from (
    select a,ord from jsonb_array_elements(
      case when jsonb_typeof(v_pub.body->'anchors')='array' then v_pub.body->'anchors' else '[]'::jsonb end
    ) with ordinality x(a,ord)
    where jsonb_typeof(a->'url')='string' and a->>'url' like 'https://%' order by ord limit 8
   ) s),'[]'::jsonb));
end
$$;

-- 4. The study card's note reports its own review basis (audit section 08). Body copied
-- from 202612120300_versioned_attempts.sql; only the note id and basis are added.
create or replace function traps.next_card() returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_concept text;
 v_card jsonb;
 v_note uuid;
 v_question jsonb;
 v_mode text;
 v_aged_sure boolean;
 v_ask boolean;
 v_remaining int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();

 select count(*)::int into v_remaining
 from traps.student_concepts sc
 where sc.student_id = v_student
  and sc.cleared_at is null
  and sc.concept_id in (select * from traps.studyable_concepts())
  and not traps.held_back(v_student, sc.concept_id)
  -- A trap logged only as 'key looks wrong' waits for a clinician, not the queue.
  and exists (select 1 from traps.entries e where e.student_id = v_student and e.concept_id = sc.concept_id and not e.key_disputed);

 select sc.concept_id
 into v_concept
 from traps.student_concepts sc
 join traps.concepts c on c.concept_id = sc.concept_id
 where sc.student_id = v_student
  and sc.cleared_at is null
  and sc.concept_id in (select * from traps.studyable_concepts())
  and not traps.held_back(v_student, sc.concept_id)
  -- A trap logged only as 'key looks wrong' waits for a clinician, not the queue.
  and exists (select 1 from traps.entries e where e.student_id = v_student and e.concept_id = sc.concept_id and not e.key_disputed)
 order by (select max(a.created_at) from traps.attempts a
   where a.student_id = v_student and a.concept_id = sc.concept_id) asc nulls first,
  sc.first_logged_at,
  sc.concept_id
 limit 1;
 if not found then return null; end if;

 select n.body, n.item_id into v_card, v_note
 from traps.published_items() n
 where n.kind = 'note' and n.concept_id = v_concept
 order by n.item_id
 limit 1;

 v_aged_sure := exists (
  select 1 from traps.attempts a
  where a.student_id = v_student and a.concept_id = v_concept and a.mode <> 'hunt'
   and a.correct and a.confidence = 'sure'
   and a.created_at <= clock_timestamp() - interval '7 days');
 -- Confidence is asked on every card: clearance needs two sure-correct answers.
 v_ask := true;

 -- Retest pool: the two smallest hashes, only when the concept has at least 5 questions.
 with questions as (
  select q.item_id, q.body, md5(v_student::text || q.item_id::text) as h
  from traps.published_items() q
  where q.kind = 'question' and q.concept_id = v_concept
 ),
 ranked as (
  select qs.item_id, qs.body, qs.h, row_number() over (order by qs.h) as rn, count(*) over () as total
  from questions qs
 ),
 scored as (
  select r.item_id, r.body, r.h,
   (r.total >= 5 and r.rn <= 2) as is_retest,
   (select max(a.created_at) from traps.attempts a
     where a.student_id = v_student and a.item_id = r.item_id) as last_at
  from ranked r
 ),
 choice as (
  select s.item_id, s.body, s.h, s.last_at,
   case
    when not s.is_retest and s.last_at is null then 1
    when s.is_retest and s.last_at is null and v_aged_sure then 2
    when not s.is_retest then 3
   end as step
  from scored s
 )
 select traps.question_view(c.item_id,v_concept,c.body),case when c.step=2 then 'retest' else 'practice' end
 into v_question,v_mode
 from choice c
 where c.step is not null
 order by c.step, c.last_at asc nulls first, c.h
 limit 1;

 if v_question is null then return null; end if;
 return v_question || jsonb_build_object(
  -- The note carries its own review basis: it never borrows the question's label.
  'card',jsonb_build_object('core',v_card->>'core','trap',v_card->>'trap','itemId',v_note,
   'reviewBasis',(select s.basis from gate.status s where s.id=v_note)),
  'mode',v_mode,'askConfidence',v_ask,'queueRemaining',v_remaining);
end
$$;

commit;
