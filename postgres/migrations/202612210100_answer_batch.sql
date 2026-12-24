begin;

-- Batched offline answer replay:
-- 1. Extract shared internal grading logic into traps._grade_answer(...)
-- 2. Keep traps.answer(...) return shape and behavior unchanged
-- 3. Add traps.answer_batch(p_answers jsonb) acquiring traps.lock_student once per batch,
--    isolating per-item 55000 business errors in subtransactions, stopping immediately on
--    the 3,000-attempt daily limit, and returning lightweight per-item sync summaries.

create or replace function traps._grade_answer(
 p_student uuid,
 p_item uuid,
 p_version uuid,
 p_choices int[],
 p_confidence text,
 p_mode text,
 p_key uuid,
 out o_correct boolean,
 out o_due_on date,
 out o_cleared boolean,
 out o_answer_indices int[],
 out o_concept_id text,
 out o_pub_body jsonb
) returns record
language plpgsql set search_path=pg_catalog,gate,traps as $$
declare
 v_pub traps.published; v_attempt traps.attempts; v_diag traps.diagnostics;
 v_choices int[]; v_key int[]; v_correct boolean; v_cleared boolean; v_due date;
 v_prev_sched traps.item_schedule; v_had_sched boolean; v_cleared_now boolean := false;
begin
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
  select * into v_attempt from traps.attempts a where a.student_id=p_student and a.request_key=p_key;
  if v_attempt.id is not null and (v_attempt.item_id is distinct from p_item or v_attempt.version_id is distinct from p_version
     or v_attempt.choice_indices is distinct from v_choices or v_attempt.confidence is distinct from p_confidence
     or v_attempt.mode is distinct from p_mode) then
   raise exception 'request key reused' using errcode='22023';
  end if;
 end if;

 if v_attempt.id is null then
  if p_mode in ('diagnostic','recheck') then
   select * into v_diag from traps.diagnostics d where d.student_id=p_student
    and d.kind=case p_mode when 'diagnostic' then 'baseline' else 'recheck' end and p_item=any(d.item_ids)
   for update;
   if v_diag.id is null then raise exception 'not part of an open diagnostic' using errcode='55000'; end if;
   select * into v_attempt from traps.attempts a where a.student_id=p_student and a.item_id=p_item
    and a.mode=p_mode and a.created_at>=v_diag.started_at
    order by a.created_at,a.id limit 1;
   if v_attempt.id is null then
    if v_diag.finished_at is not null then raise exception 'not part of an open diagnostic' using errcode='55000'; end if;
    if v_diag.version_ids[array_position(v_diag.item_ids,p_item)] is distinct from p_version then
     raise exception 'question version changed' using errcode='55000';
    end if;
   end if;
  elsif p_mode='daily' then
   select * into v_attempt from traps.attempts a where a.student_id=p_student and a.item_id=p_item
    and a.mode='daily' and (a.created_at at time zone 'Asia/Kolkata')::date=traps.today()
    order by a.created_at,a.id limit 1;
  end if;
 end if;

 if v_attempt.id is not null then
  if v_attempt.version_id is distinct from p_version or v_attempt.choice_indices is distinct from v_choices
     or v_attempt.confidence is distinct from p_confidence then
   raise exception 'answer already saved' using errcode='55000';
  end if;
  v_correct:=v_attempt.correct; v_due:=v_attempt.result_due_on; v_cleared:=v_attempt.result_cleared;
 else
  if (select count(*) from traps.attempts a where a.student_id=p_student
      and a.created_at>clock_timestamp()-interval '1 day')>=3000 then
   raise exception 'too many attempts today' using errcode='55000';
  end if;

  -- Snapshot pre-attempt schedule row before rescheduling.
  select * into v_prev_sched from traps.item_schedule where student_id=p_student and item_id=p_item;
  v_had_sched := found;

  v_correct:=v_choices=v_key;
  insert into traps.attempts(student_id,concept_id,item_id,version_id,chosen,choice_indices,correct,confidence,mode,request_key,result_cleared)
   values(p_student,v_pub.concept_id,p_item,p_version,v_choices[1],v_choices,v_correct,p_confidence,p_mode,p_key,false)
   returning * into v_attempt;
  perform traps.reschedule(p_student,p_item,v_pub.concept_id,v_correct,p_confidence);
  select s.due_on into v_due from traps.item_schedule s where s.student_id=p_student and s.item_id=p_item;

  if v_diag.id is not null then perform traps.finish_diagnostic_if_exhausted(v_diag); end if;

  if p_mode<>'hunt' and v_correct and p_confidence='sure'
   and exists(select 1 from traps.student_concepts sc where sc.student_id=p_student and sc.concept_id=v_pub.concept_id and sc.cleared_at is null)
   and exists(
    select 1 from traps.attempts a1
    where a1.student_id=p_student and a1.concept_id=v_pub.concept_id
     and a1.mode<>'hunt' and a1.correct and a1.confidence='sure' and a1.item_id<>p_item
     and a1.created_at<=v_attempt.created_at-interval '7 days'
     and a1.created_at>=coalesce((select max(e.created_at) from traps.entries e
       where e.student_id=p_student and e.concept_id=v_pub.concept_id),'-infinity'::timestamptz)
   ) then
   update traps.student_concepts set cleared_at=clock_timestamp() where student_id=p_student and concept_id=v_pub.concept_id;
   v_cleared_now := true;
  end if;
  select coalesce((select sc.cleared_at is not null from traps.student_concepts sc
     where sc.student_id=p_student and sc.concept_id=v_pub.concept_id),false) into v_cleared;
  update traps.attempts set result_due_on=v_due,result_cleared=v_cleared where id=v_attempt.id;

  -- Record single-step undo snapshot only for daily, practice, and retest modes.
  if p_mode in ('daily','practice','retest') then
   insert into traps.last_attempt_undo (
    student_id, attempt_id, item_id, concept_id, mode, had_schedule,
    prev_interval_days, prev_due_on, prev_reps, prev_lapses, prev_last_at,
    cleared_by_attempt, created_at
   ) values (
    p_student, v_attempt.id, p_item, v_pub.concept_id, p_mode, v_had_sched,
    case when v_had_sched then v_prev_sched.interval_days end,
    case when v_had_sched then v_prev_sched.due_on end,
    case when v_had_sched then v_prev_sched.reps end,
    case when v_had_sched then v_prev_sched.lapses end,
    case when v_had_sched then v_prev_sched.last_at end,
    v_cleared_now, clock_timestamp()
   )
   on conflict (student_id) do update set
    attempt_id = excluded.attempt_id,
    item_id = excluded.item_id,
    concept_id = excluded.concept_id,
    mode = excluded.mode,
    had_schedule = excluded.had_schedule,
    prev_interval_days = excluded.prev_interval_days,
    prev_due_on = excluded.prev_due_on,
    prev_reps = excluded.prev_reps,
    prev_lapses = excluded.prev_lapses,
    prev_last_at = excluded.prev_last_at,
    cleared_by_attempt = excluded.cleared_by_attempt,
    created_at = excluded.created_at;
  else
   delete from traps.last_attempt_undo where student_id = p_student;
  end if;
 end if;

 o_correct := v_correct;
 o_due_on := v_due;
 o_cleared := v_cleared;
 o_answer_indices := v_key;
 o_concept_id := v_pub.concept_id;
 o_pub_body := v_pub.body;
end
$$;

revoke all on function traps._grade_answer(uuid, uuid, uuid, int[], text, text, uuid)
 from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

create or replace function traps.answer(p_item uuid,p_version uuid,p_choices int[],p_confidence text,p_mode text,p_key uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_res record;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student:=gate.actor();
 perform traps.lock_student(v_student);

 select * into v_res from traps._grade_answer(v_student, p_item, p_version, p_choices, p_confidence, p_mode, p_key);

 return jsonb_build_object(
  'versionId',p_version,'correct',v_res.o_correct,'answerIndex',case when cardinality(v_res.o_answer_indices)=1 then v_res.o_answer_indices[1] end,
  'answerIndices',v_res.o_answer_indices,'dueOn',v_res.o_due_on,'cleared',v_res.o_cleared,'conceptId',v_res.o_concept_id,
  'options',(select jsonb_agg(jsonb_build_object('text',o.opt->>'text','rationale',o.opt->>'rationale') order by o.ord)
   from jsonb_array_elements(v_res.o_pub_body->'options') with ordinality as o(opt,ord)),
  'sources',coalesce((select jsonb_agg(jsonb_build_object('label',s.a->>'label','url',s.a->>'url') order by s.ord)
   from (
    select a,ord from jsonb_array_elements(
      case when jsonb_typeof(v_res.o_pub_body->'anchors')='array' then v_res.o_pub_body->'anchors' else '[]'::jsonb end
    ) with ordinality x(a,ord)
    where jsonb_typeof(a->'url')='string' and a->>'url' like 'https://%' order by ord limit 8
   ) s),'[]'::jsonb),
  'optionShares', traps.version_option_shares(p_version),
  'findings', traps.version_findings(p_version)
 );
end
$$;

create or replace function traps.answer_batch(p_answers jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 c_uuid_re constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
 v_student uuid;
 v_len int;
 v_elem jsonb;
 v_opt jsonb;
 v_item uuid;
 v_version uuid;
 v_choices int[];
 v_conf text;
 v_mode text;
 v_key uuid;
 v_seen_keys uuid[] := '{}'::uuid[];
 v_res record;
 v_results jsonb := '[]'::jsonb;
 v_err text;
begin
 if gate.role_of() is distinct from 'student' then
  raise exception 'not permitted' using errcode='42501';
 end if;

 if p_answers is null or jsonb_typeof(p_answers) <> 'array' then
  raise exception 'invalid answers batch' using errcode='22023';
 end if;
 v_len := jsonb_array_length(p_answers);
 if v_len < 1 or v_len > 100 then
  raise exception 'invalid answers batch size' using errcode='22023';
 end if;

 -- Validate entire batch structure and reject duplicate requestKeys before mutating any rows.
 for v_elem in select elem from jsonb_array_elements(p_answers) as e(elem) loop
  if v_elem is null or jsonb_typeof(v_elem) <> 'object' then
   raise exception 'invalid answer entry' using errcode='22023';
  end if;

  if v_elem->'itemId' is null or jsonb_typeof(v_elem->'itemId') <> 'string'
     or (v_elem->>'itemId') !~ c_uuid_re then
   raise exception 'invalid item id' using errcode='22023';
  end if;

  if v_elem->'versionId' is null or jsonb_typeof(v_elem->'versionId') <> 'string'
     or (v_elem->>'versionId') !~ c_uuid_re then
   raise exception 'invalid version id' using errcode='22023';
  end if;

  if v_elem->'mode' is null or jsonb_typeof(v_elem->'mode') <> 'string' then
   raise exception 'invalid mode' using errcode='22023';
  end if;
  v_mode := v_elem->>'mode';
  if v_mode not in ('practice','retest','hunt','daily','diagnostic','recheck') then
   raise exception 'invalid mode' using errcode='22023';
  end if;

  if v_elem->'confidence' is null or jsonb_typeof(v_elem->'confidence') = 'null' then
   v_conf := null;
  elsif jsonb_typeof(v_elem->'confidence') = 'string' then
   v_conf := v_elem->>'confidence';
  else
   raise exception 'invalid confidence' using errcode='22023';
  end if;
  if (v_conf is null and v_mode <> 'hunt') or (v_conf is not null and v_conf not in ('sure','unsure','guess')) then
   raise exception 'invalid confidence' using errcode='22023';
  end if;

  if v_elem->'selectedIndices' is null
     or jsonb_typeof(v_elem->'selectedIndices') <> 'array'
     or jsonb_array_length(v_elem->'selectedIndices') not between 1 and 12 then
   raise exception 'invalid choices' using errcode='22023';
  end if;
  v_choices := '{}'::int[];
  for v_opt in select opt from jsonb_array_elements(v_elem->'selectedIndices') as o(opt) loop
   if v_opt is null
      or jsonb_typeof(v_opt) <> 'number'
      or (v_opt #>> '{}') !~ '^\d{1,2}$'
      or (v_opt #>> '{}')::int < 0
      or (v_opt #>> '{}')::int >= 12 then
    raise exception 'invalid choices' using errcode='22023';
   end if;
   if (v_opt #>> '{}')::int = any(v_choices) then
    raise exception 'invalid choices' using errcode='22023';
   end if;
   v_choices := array_append(v_choices, (v_opt #>> '{}')::int);
  end loop;

  if v_elem->'requestKey' is not null and jsonb_typeof(v_elem->'requestKey') <> 'null' then
   if jsonb_typeof(v_elem->'requestKey') <> 'string'
      or (v_elem->>'requestKey') !~ c_uuid_re then
    raise exception 'invalid request key' using errcode='22023';
   end if;
   v_key := (v_elem->>'requestKey')::uuid;
   if v_key = any(v_seen_keys) then
    raise exception 'request key reused' using errcode='22023';
   end if;
   v_seen_keys := array_append(v_seen_keys, v_key);
  end if;
 end loop;

 v_student := gate.actor();
 perform traps.lock_student(v_student);

 for v_elem in select elem from jsonb_array_elements(p_answers) as e(elem) loop
  v_item := (v_elem->>'itemId')::uuid;
  v_version := (v_elem->>'versionId')::uuid;
  v_mode := v_elem->>'mode';
  v_conf := case
   when v_elem->'confidence' is null or jsonb_typeof(v_elem->'confidence') = 'null' then null
   else v_elem->>'confidence'
  end;
  v_key := case
   when v_elem->'requestKey' is null or jsonb_typeof(v_elem->'requestKey') = 'null' then null
   else (v_elem->>'requestKey')::uuid
  end;
  select array_agg((x.val)::int order by (x.val)::int)
   into v_choices
   from jsonb_array_elements_text(v_elem->'selectedIndices') as x(val);

  begin
   select * into v_res
    from traps._grade_answer(v_student, v_item, v_version, v_choices, v_conf, v_mode, v_key);

   v_results := v_results || jsonb_build_array(jsonb_build_object(
    'requestKey', v_key,
    'ok', true,
    'correct', v_res.o_correct,
    'dueOn', v_res.o_due_on
   ));
  exception
   when sqlstate '55000' then
    v_err := sqlerrm;
    if v_err = 'too many attempts today' then
     v_results := v_results || jsonb_build_array(jsonb_build_object(
      'requestKey', v_key,
      'ok', false,
      'stop', true,
      'error', v_err
     ));
     exit;
    end if;
    v_results := v_results || jsonb_build_array(jsonb_build_object(
     'requestKey', v_key,
     'ok', false,
     'versionChanged', v_err = 'question version changed',
     'skippable', v_err in ('item not available','question version changed','answer already saved'),
     'error', v_err
    ));
  end;
 end loop;

 return v_results;
end
$$;

revoke all on function traps.answer_batch(jsonb)
 from public, authenticated, anon;

grant execute on function traps.answer_batch(jsonb)
 to recall_web;

commit;
