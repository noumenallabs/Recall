-- Record exactly what the learner was served. Earlier attempts remain unversioned; we do not infer
-- their version from the current release. Apply this migration before switching the app revision.
-- Tabs on the older app fail closed until refreshed rather than submitting an unversioned answer.
begin;

alter table traps.attempts
 add column version_id uuid,
 add column choice_indices int[],
 add column result_due_on date,
 add column result_cleared boolean,
 drop constraint attempts_chosen_check,
 add constraint attempts_chosen_check check (chosen between 0 and 11),
 add constraint attempts_item_version_fk foreign key (item_id, version_id) references gate.versions(item_id,id),
 add constraint attempts_versioned_payload check (
  (version_id is null and choice_indices is null and result_cleared is null)
  or (version_id is not null and coalesce(cardinality(choice_indices),0) between 1 and 12 and result_cleared is not null)
 );
alter table traps.diagnostics add column version_ids uuid[],
 add constraint diagnostic_version_positions check (version_ids is null or cardinality(version_ids) = cardinality(item_ids));

-- Add the released version to the same transactional cache row as the body. Taking a share lock
-- on that exact row while grading serializes the answer with a change to release eligibility.
alter table traps.published add column version_id uuid;
update traps.published p set version_id = i.current_version_id from gate.items i where i.id = p.item_id;
alter table traps.published alter column version_id set not null;

create or replace function traps.refresh_published(p_ids uuid[])
returns void language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin
 if p_ids is not null and cardinality(p_ids) = 0 then return; end if;
 perform pg_advisory_xact_lock(hashtext('traps.published'));
 delete from traps.published p
  where (p_ids is null or p.item_id = any(p_ids))
   and not exists (select 1 from traps.compute_published(p_ids) c where c.item_id = p.item_id);
 insert into traps.published(item_id,kind,concept_id,body,version_id)
 select c.item_id,c.kind,c.concept_id,c.body,i.current_version_id
 from traps.compute_published(p_ids) c join gate.items i on i.id=c.item_id
 on conflict (item_id) do update
 set kind=excluded.kind,concept_id=excluded.concept_id,body=excluded.body,version_id=excluded.version_id
 where (traps.published.kind,traps.published.concept_id,traps.published.body,traps.published.version_id)
    is distinct from (excluded.kind,excluded.concept_id,excluded.body,excluded.version_id);
end
$$;

create or replace function traps.published_drift() returns bigint
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
with expected as (
 select c.item_id,c.kind,c.concept_id,c.body,i.current_version_id as version_id
 from traps.compute_published(null) c join gate.items i on i.id=c.item_id
)
select count(*) from (
 (select item_id,kind,concept_id,body,version_id from traps.published except select * from expected)
 union all
 (select * from expected except select item_id,kind,concept_id,body,version_id from traps.published)
) d
$$;

-- Version metadata, never keys or rationales, in every pre-answer payload.
create or replace function traps.question_view(p_item uuid, p_concept text, p_body jsonb) returns jsonb
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
select jsonb_build_object(
 'itemId', p.item_id, 'versionId', p.version_id, 'conceptId', p.concept_id,
 'title', coalesce(c.title,p.body->>'title'), 'subject', c.subject, 'stem', p.body->>'stem',
 'options', (select jsonb_agg(o.opt->'text' order by o.ord)
   from jsonb_array_elements(p.body->'options') with ordinality as o(opt,ord)),
 'selectionKind', traps.question_selection_kind(p.body),
 'reviewBasis', (select s.basis from gate.status s where s.id=p.item_id),
 'reviewedAt', (select max(r.created_at) from gate.reviews r where r.version_id=p.version_id and r.decision='approve'))
from traps.published p left join traps.concepts c using(concept_id)
where p.item_id=p_item and p.kind='question'
$$;

-- First recorded answer for each question in the diagnostic's time window. This also lets
-- historical, pre-version scores remain readable without making them eligible for comparisons.
create function traps.diagnostic_answers(p_diag traps.diagnostics)
returns table(item_id uuid, version_id uuid, concept_id text, correct boolean)
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
 select distinct on (a.item_id) a.item_id,a.version_id,a.concept_id,a.correct
 from traps.attempts a
 where a.student_id=p_diag.student_id and a.item_id=any(p_diag.item_ids)
  and a.mode=case p_diag.kind when 'baseline' then 'diagnostic' else 'recheck' end
  and a.created_at>=p_diag.started_at
  and (p_diag.finished_at is null or a.created_at<=p_diag.finished_at)
 order by a.item_id,a.created_at,a.id
$$;

create or replace function traps.diagnostic_result(p_student uuid,p_diag traps.diagnostics) returns jsonb
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
with a as (select * from traps.diagnostic_answers(p_diag))
select case when p_diag.id is null or p_diag.student_id<>p_student then null else jsonb_build_object(
 'startedAt',p_diag.started_at,'finishedAt',p_diag.finished_at,'total',cardinality(p_diag.item_ids),
 'answered',(select count(*)::int from a),
 'correct',(select count(*)::int from a where correct),
 'bySubject',coalesce((select jsonb_agg(jsonb_build_object('subject',s.subject,'answered',s.n,'correct',s.ok) order by s.subject)
  from (select c.subject,count(*)::int n,count(*) filter(where a.correct)::int ok
   from a join traps.concepts c using(concept_id) group by c.subject) s),'[]'::jsonb)) end
$$;

-- Exact paired attempts only, not a claim of causation, broad retention, or transfer.
-- Release eligibility is checked when each answer is recorded; later removals do not change the
-- historical score or cause an old key to be revealed again.
create function traps.diagnostic_comparison(p_base traps.diagnostics,p_recheck traps.diagnostics) returns jsonb
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
 select case when p_base.finished_at is null or p_recheck.finished_at is null
                   or p_base.student_id is distinct from p_recheck.student_id then null else (
  select jsonb_build_object(
    'matched',count(*)::int,'baselineCorrect',count(*) filter(where b.correct)::int,
    'recheckCorrect',count(*) filter(where r.correct)::int,
    'excluded',cardinality(p_base.item_ids)-count(*)::int)
  from traps.diagnostic_answers(p_base) b
  join traps.diagnostic_answers(p_recheck) r on r.item_id=b.item_id and r.version_id=b.version_id)
 end
$$;

create function traps.diagnostic_pending(p_diag traps.diagnostics)
returns table(item_id uuid,ord bigint)
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
 select p.item_id,u.ord
 from unnest(p_diag.item_ids,p_diag.version_ids) with ordinality as u(item_id,version_id,ord)
 join traps.published p on p.item_id=u.item_id and p.version_id=u.version_id and p.kind='question'
 where p_diag.finished_at is null
  and not exists(select 1 from traps.diagnostic_answers(p_diag) a where a.item_id=u.item_id)
$$;

-- Callers hold the per-student advisory lock. Exhaustion includes withdrawn or replaced items.
create function traps.finish_diagnostic_if_exhausted(p_diag traps.diagnostics) returns traps.diagnostics
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin
 if p_diag.id is not null and p_diag.finished_at is null and p_diag.version_ids is not null
    and not exists(select 1 from traps.diagnostic_pending(p_diag)) then
  update traps.diagnostics set finished_at=clock_timestamp() where id=p_diag.id returning * into p_diag;
 end if;
 return p_diag;
end
$$;

create or replace function traps.start_diagnostic(p_kind text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_diag traps.diagnostics; v_base traps.diagnostics; v_ids uuid[]; v_versions uuid[];
 v_items jsonb; v_answered int;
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
   select array_agg(x.item_id order by x.round,x.h,x.item_id),array_agg(x.version_id order by x.round,x.h,x.item_id)
   into v_ids,v_versions
   from (
    select p.item_id,p.version_id,md5(v_student::text||p.item_id::text) h,
      row_number() over(partition by c.subject order by md5(v_student::text||p.item_id::text),p.item_id) round
    from traps.published p join traps.concepts c on c.concept_id=p.concept_id
    where p.kind='question' order by round,h,p.item_id limit 20
   ) x;
   if v_ids is null then raise exception 'no reviewed questions yet' using errcode='55000'; end if;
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

 v_diag:=traps.finish_diagnostic_if_exhausted(v_diag);
 select coalesce(jsonb_agg(traps.question_view(p.item_id,p.concept_id,p.body) order by t.ord),'[]'::jsonb)
 into v_items from traps.diagnostic_pending(v_diag) t join traps.published p on p.item_id=t.item_id;
 select count(*)::int into v_answered from traps.diagnostic_answers(v_diag);
 return jsonb_build_object('kind',v_diag.kind,'total',v_answered+jsonb_array_length(v_items),
  'items',v_items,'answeredBefore',v_answered);
end
$$;

-- Lightweight completion view for a multi-sitting quiz, after the last screen or a withdrawn item.
create function traps.diagnostic_summary(p_kind text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_diag traps.diagnostics; v_base traps.diagnostics;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_kind is null or p_kind not in ('baseline','recheck') then raise exception 'invalid kind' using errcode='22023'; end if;
 v_student:=gate.actor();
 perform traps.lock_student(v_student);
 select * into v_diag from traps.diagnostics d where d.student_id=v_student and d.kind=p_kind;
 if v_diag.id is null then return jsonb_build_object('result',null,'comparison',null); end if;
 v_diag:=traps.finish_diagnostic_if_exhausted(v_diag);
 if p_kind='recheck' then
  select * into v_base from traps.diagnostics d where d.student_id=v_student and d.kind='baseline';
 end if;
 return jsonb_build_object('result',traps.diagnostic_result(v_student,v_diag),
  'comparison',traps.diagnostic_comparison(v_base,v_diag));
end
$$;

-- Old client actions must not interpret a displayed index against a later content version.
create or replace function traps.answer(p_item uuid,p_chosen int,p_confidence text,p_mode text,p_key uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 raise exception 'question version required' using errcode='55000';
end
$$;

create function traps.answer(p_item uuid,p_version uuid,p_choices int[],p_confidence text,p_mode text,p_key uuid) returns jsonb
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

  -- Existing trap clearance rule: two sure-correct answers on different items, at least 7 days apart.
  if p_mode<>'hunt'
   and exists(select 1 from traps.student_concepts sc where sc.student_id=v_student and sc.concept_id=v_pub.concept_id and sc.cleared_at is null)
   and exists(
    select 1 from traps.attempts a1 join traps.attempts a2 on a2.student_id=a1.student_id and a2.concept_id=a1.concept_id
    where a1.student_id=v_student and a1.concept_id=v_pub.concept_id
     and a1.mode<>'hunt' and a1.correct and a1.confidence='sure'
     and a2.mode<>'hunt' and a2.correct and a2.confidence='sure'
     and a2.item_id<>a1.item_id and a2.created_at>=a1.created_at+interval '7 days'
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

revoke all on function traps.answer(uuid,uuid,int[],text,text,uuid), traps.diagnostic_summary(text),
 traps.diagnostic_answers(traps.diagnostics), traps.diagnostic_comparison(traps.diagnostics,traps.diagnostics),
 traps.diagnostic_pending(traps.diagnostics), traps.finish_diagnostic_if_exhausted(traps.diagnostics)
 from public,authenticated,anon;
grant execute on function traps.answer(uuid,uuid,int[],text,text,uuid),traps.diagnostic_summary(text) to recall_web;

-- Mock-trap and subject practice share the same versioned learner projection.
create or replace function traps.next_card() returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_concept text;


 v_card jsonb;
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

 select n.body into v_card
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
  'card',jsonb_build_object('core',v_card->>'core','trap',v_card->>'trap'),
  'mode',v_mode,'askConfidence',v_ask,'queueRemaining',v_remaining);
end
$$;

create or replace function traps.hunt(p_subject text,p_limit int) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_limit is null or p_limit<1 then raise exception 'invalid limit' using errcode='22023'; end if;
 return coalesce((
  select jsonb_agg(h.q order by h.pick) from (
   select traps.question_view(p.item_id,p.concept_id,p.body) q,
    md5(gate.actor()::text||p.item_id::text||current_date::text) pick
   from traps.published p join traps.concepts c using(concept_id)
   where p.kind='question' and c.subject=p_subject
    and not exists(select 1 from traps.attempts a
      where a.student_id=gate.actor() and a.item_id=p.item_id
       and a.created_at>clock_timestamp()-interval '14 days')
   order by pick limit least(p_limit,10)
  ) h
 ),'[]'::jsonb);
end
$$;

-- The paper may show a key only for the same still-eligible version that was answered.
create or replace function traps.home() returns jsonb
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
    case when p.version_id is null then null when traps.question_selection_kind(p.body)='single'
      then (traps.question_answer_indices(p.body))[1] else null end as key,
    coalesce(jsonb_array_length(p.body->'options'),0) as n_options,
    case when p.version_id is not null then a.choice_indices else '{}'::int[] end as selected_indices,
    coalesce(traps.question_answer_indices(p.body),'{}'::int[]) as answer_indices
   from traps.attempts a left join traps.published p on p.item_id=a.item_id and p.version_id=a.version_id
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
      'missReason', miss_reason, 'chosen', chosen, 'key', key, 'options', n_options,
      'selectedIndices', selected_indices, 'answerIndices', answer_indices) order by created_at, id) from paper), '[]'::jsonb),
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

create or replace function traps.progress() returns jsonb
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
  -- Repeat-item performance: an earlier answer to the identical version, at least 7 days earlier.
  'retention', (select jsonb_build_object('answered', count(*)::int, 'correct', count(*) filter (where a.correct)::int)
    from traps.attempts a
    where a.student_id = v_student and exists (select 1 from traps.attempts f
     where f.student_id = v_student and f.item_id = a.item_id and f.version_id = a.version_id and f.created_at <= a.created_at - interval '7 days')),
  'baseline', traps.diagnostic_result(v_student, v_base),
  'recheck', traps.diagnostic_result(v_student, v_re),
  'comparison', traps.diagnostic_comparison(v_base,v_re),
  'recheckOpensOn', case when v_base.finished_at is null then null
    else ((v_base.finished_at + interval '30 days') at time zone 'Asia/Kolkata')::date end);
end;
$$;

commit;
