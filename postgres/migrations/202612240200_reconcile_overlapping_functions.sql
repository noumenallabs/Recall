-- Combine the overlapping function changes from the 202612200220..202612240100 migrations.
--
-- Those migrations were written side by side, so where two of them replace the same function the
-- later file drops what the earlier one added. This migration defines every shared function once,
-- with all of the changes, and removes the leftover overloads. It adds no tables or columns.
begin;

-- 1. Spaced-repetition intervals: single-statement SQL (inlinable) with the student's desired retention.

create or replace function traps.next_interval(
 p_row traps.item_schedule,
 p_correct boolean,
 p_confidence text,
 p_today date default traps.today(),
 p_desired_retention int default 90
)
returns table(interval_days int, due_on date, reps int, lapses int, same_day boolean)
language sql immutable as $$
 select
  case when s.is_same_day then p_row.interval_days else s.next_iv end as interval_days,
  case when s.is_same_day then p_row.due_on else (p_today + s.next_iv)::date end as due_on,
  case when s.is_same_day then p_row.reps
       when p_correct and p_confidence is distinct from 'guess' then coalesce(p_row.reps, 0) + 1
       else 0 end as reps,
  case when s.is_same_day then p_row.lapses
       else coalesce(p_row.lapses, 0) + case when p_correct then 0 else 1 end end as lapses,
  s.is_same_day as same_day
 from (
  select
   coalesce(
    p_row.student_id is not null
    and p_correct
    and p_confidence is distinct from 'guess'
    and (p_row.last_at at time zone 'Asia/Kolkata')::date = p_today,
    false
   ) as is_same_day,
   least(
    case
     when not p_correct or p_confidence = 'guess' then 1
     when p_row.student_id is null or p_row.reps = 0 then
      case when ret.r = 90 then b.first_iv else greatest(1, round(b.first_iv * ret.scale)::int) end
     else
      case when ret.r = 90 then b.grown_iv else greatest(1, round(b.grown_iv * ret.scale)::int) end
    end,
    180
   ) as next_iv
  from (
   select
    case when p_confidence = 'sure' then 3 else 2 end as first_iv,
    greatest(
     p_row.interval_days + 1,
     ceil(p_row.interval_days * case when p_confidence = 'sure' then 2.5 else 1.5 end)::int
    ) as grown_iv
  ) b
  cross join (
   select c.r,
    (power(c.r / 100.0::double precision, -2.0) - 1.0) / (power(0.9::double precision, -2.0) - 1.0) as scale
   from (select least(greatest(coalesce(p_desired_retention, 90), 75), 95) as r) c
  ) ret
 ) s
$$;

revoke all on function traps.next_interval(traps.item_schedule, boolean, text, date, int)
 from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

create or replace function traps.question_view(p_item uuid, p_concept text, p_body jsonb) returns jsonb
language sql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = auto as $$
select jsonb_build_object(
 'itemId', p.item_id,
 'versionId', p.version_id,
 'conceptId', p.concept_id,
 'title', coalesce(c.title, p.body->>'title'),
 'subject', c.subject,
 'stem', p.body->>'stem',
 'options', (
  select jsonb_agg(o.opt->'text' order by o.ord)
  from jsonb_array_elements(p.body->'options') with ordinality as o(opt, ord)
 ),
 'selectionKind', traps.question_selection_kind(p.body),
 'reviewBasis', (select s.basis from gate.status s where s.id = p.item_id),
 'reviewedAt', (select max(r.created_at) from gate.reviews r where r.version_id = p.version_id and r.decision = 'approve'),
 'intervalPreview', case
  when ctx.student_id is null then null
  else (
   select jsonb_build_object(
    'sure', ni_sure.interval_days,
    'unsure', ni_unsure.interval_days,
    'guess', ni_guess.interval_days,
    'wrong', ni_wrong.interval_days,
    'sameDay', ni_sure.same_day
   )
   from traps.next_interval(sched, true, 'sure', ctx.today, ctx.retention) ni_sure,
        traps.next_interval(sched, true, 'unsure', ctx.today, ctx.retention) ni_unsure,
        traps.next_interval(sched, true, 'guess', ctx.today, ctx.retention) ni_guess,
        traps.next_interval(sched, false, 'sure', ctx.today, ctx.retention) ni_wrong
  )
 end
)
from traps.published p
cross join (
 select me.student_id, traps.today() as today, coalesce(pr.desired_retention, 90)::int as retention
 from (select gate.actor() as student_id) me
 left join traps.prefs pr on pr.student_id = me.student_id
) ctx
left join traps.concepts c using (concept_id)
left join traps.item_schedule sched
  on sched.student_id = ctx.student_id and sched.item_id = p.item_id
where p.item_id = p_item and p.kind = 'question'
$$;

-- 2. One grading path: elapsed time, leech rules, and undo state for both single and batched answers.
drop function if exists traps._grade_answer(uuid, uuid, uuid, int[], text, text, uuid);

create or replace function traps._grade_answer(
 p_student uuid,
 p_item uuid,
 p_version uuid,
 p_choices int[],
 p_confidence text,
 p_mode text,
 p_key uuid,
 p_elapsed_ms int,
 out o_correct boolean,
 out o_due_on date,
 out o_cleared boolean,
 out o_answer_indices int[],
 out o_concept_id text,
 out o_pub_body jsonb,
 out o_leech jsonb
) returns record
language plpgsql set search_path=pg_catalog,gate,traps as $$
declare
 v_pub traps.published; v_attempt traps.attempts; v_diag traps.diagnostics;
 v_choices int[]; v_key int[]; v_correct boolean; v_cleared boolean; v_due date;
 v_prev_sched traps.item_schedule; v_had_sched boolean; v_cleared_now boolean := false;
 v_leech jsonb;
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
 if p_elapsed_ms is not null and p_elapsed_ms < 0 then
  raise exception 'invalid elapsed_ms' using errcode='22023';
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
  insert into traps.attempts(student_id,concept_id,item_id,version_id,chosen,choice_indices,correct,confidence,mode,request_key,elapsed_ms,result_cleared)
   values(p_student,v_pub.concept_id,p_item,p_version,v_choices[1],v_choices,v_correct,p_confidence,p_mode,p_key,case when p_elapsed_ms is not null then least(600000,p_elapsed_ms) end,false)
   returning * into v_attempt;
  v_leech:=traps.reschedule(p_student,p_item,v_pub.concept_id,v_correct,p_confidence,p_mode not in ('diagnostic','recheck'));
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
    cleared_by_attempt, leech_suspended_by_attempt, created_at
   ) values (
    p_student, v_attempt.id, p_item, v_pub.concept_id, p_mode, v_had_sched,
    case when v_had_sched then v_prev_sched.interval_days end,
    case when v_had_sched then v_prev_sched.due_on end,
    case when v_had_sched then v_prev_sched.reps end,
    case when v_had_sched then v_prev_sched.lapses end,
    case when v_had_sched then v_prev_sched.last_at end,
    v_cleared_now, coalesce(v_leech->>'status' = 'suspended', false), clock_timestamp()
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
    leech_suspended_by_attempt = excluded.leech_suspended_by_attempt,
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
 o_leech := v_leech;
end
$$;

revoke all on function traps._grade_answer(uuid, uuid, uuid, int[], text, text, uuid, int)
 from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

create or replace function traps.answer(p_item uuid,p_version uuid,p_choices int[],p_confidence text,p_mode text,p_key uuid,p_elapsed_ms int) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_res record;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student:=gate.actor();
 perform traps.lock_student(v_student);

 select * into v_res from traps._grade_answer(v_student, p_item, p_version, p_choices, p_confidence, p_mode, p_key, p_elapsed_ms);

 return jsonb_build_object(
  'versionId',p_version,'correct',v_res.o_correct,'answerIndex',case when cardinality(v_res.o_answer_indices)=1 then v_res.o_answer_indices[1] end,
  'answerIndices',v_res.o_answer_indices,'dueOn',v_res.o_due_on,'cleared',v_res.o_cleared,'conceptId',v_res.o_concept_id,
  'leech',v_res.o_leech,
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
  'findings', traps.version_findings(p_version),
  'saved', exists(select 1 from traps.saved_items si where si.student_id = v_student and si.item_id = p_item),
  'note', (select qn.note from traps.question_notes qn where qn.student_id = v_student and qn.item_id = p_item)
 );
end
$$;

create or replace function traps.answer(p_item uuid,p_version uuid,p_choices int[],p_confidence text,p_mode text,p_key uuid) returns jsonb
language sql security definer set search_path=pg_catalog,gate,traps as $$
 select traps.answer(p_item, p_version, p_choices, p_confidence, p_mode, p_key, null::int)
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
 v_elapsed int;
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

  if v_elem->'elapsedMs' is not null and jsonb_typeof(v_elem->'elapsedMs') <> 'null'
     and (jsonb_typeof(v_elem->'elapsedMs') <> 'number' or (v_elem->>'elapsedMs')::numeric < 0) then
   raise exception 'invalid elapsed_ms' using errcode='22023';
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
  v_elapsed := case when v_elem->>'elapsedMs' is not null then least(600000, round((v_elem->>'elapsedMs')::numeric))::int end;
  select array_agg((x.val)::int order by (x.val)::int)
   into v_choices
   from jsonb_array_elements_text(v_elem->'selectedIndices') as x(val);

  begin
   select * into v_res
    from traps._grade_answer(v_student, v_item, v_version, v_choices, v_conf, v_mode, v_key, v_elapsed);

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

-- 3. Daily planner: index-backed counting plus explicit daily caps, shared with the reminder job.

create or replace function traps.adaptive_plan_core(
  p_student uuid,
  p_total_published int,
  out daily_target int,
  out review_target int,
  out new_target int,
  out missed_days int,
  out has_plan boolean,
  out explicit_review_cap int,
  out explicit_new_cap int
) returns record
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_target date;
  v_daily_minutes int;
  v_new_cap int;
  v_rev_cap int;
  v_today date;
  v_days_left int;
  v_buffer_days int := 7;
  v_in_buffer boolean;
  v_base_study_days int;
  v_effective_days int;
  v_budget int;
  v_due_now int;
  v_total_unseen int;
  v_total_holding int;
  v_total_solid int;
  v_scheduled_pub int;
  v_unscheduled_attempted int;
  v_total_published int;
  v_is_maint boolean;
  v_review_cap int;
  v_maint_need int;
  v_fallback_solid int;
  v_remaining_budget int;
  v_required_new int;
  v_default_size int;
  v_actual_due int;
  v_max_target int;
begin
  missed_days := traps.recent_missed_days(p_student);
  v_today := traps.today();

  select p.target_sitting, coalesce(p.daily_minutes, 60), p.daily_new_cap, p.daily_review_cap
  into v_target, v_daily_minutes, v_new_cap, v_rev_cap
  from traps.prefs p
  where p.student_id = p_student;

  v_daily_minutes := coalesce(v_daily_minutes, 60);
  explicit_review_cap := v_rev_cap;
  explicit_new_cap := v_new_cap;

  -- Without an exam date: preserve 20-question default when no explicit caps are set,
  -- or apply explicit caps when either cap is configured.
  if v_target is null then
    has_plan := false;
    v_default_size := traps.daily_size();

    if v_rev_cap is null and v_new_cap is null then
      daily_target := v_default_size;
      review_target := v_default_size;
      new_target := v_default_size;
      return;
    end if;

    if v_rev_cap is not null and v_new_cap is not null then
      review_target := v_rev_cap;
      new_target := v_new_cap;
      daily_target := greatest(1, v_rev_cap + v_new_cap);
      return;
    end if;

    select count(*)::int into v_due_now
    from traps.item_schedule s
    join traps.published p on p.item_id = s.item_id and p.kind = 'question'
    join traps.concepts c on c.concept_id = p.concept_id
    where s.student_id = p_student and s.due_on <= v_today
      and not exists (
        select 1 from traps.item_deferrals def
        where def.student_id = p_student and def.item_id = s.item_id
          and (def.suspended_at is not null or def.buried_until > v_today)
      );

    if v_rev_cap is not null then
      v_actual_due := least(v_due_now, v_rev_cap);
      review_target := v_rev_cap;
      new_target := greatest(0, v_default_size - v_actual_due);
      daily_target := greatest(1, v_actual_due + new_target);
    else
      v_actual_due := least(v_due_now, v_default_size);
      review_target := v_default_size;
      new_target := v_new_cap;
      daily_target := greatest(1, v_actual_due + v_new_cap);
    end if;
    return;
  end if;

  has_plan := true;
  v_days_left := greatest(0, (v_target - v_today)::int);
  v_in_buffer := v_days_left <= v_buffer_days;
  v_base_study_days := case
    when v_days_left > v_buffer_days then greatest(1, v_days_left - v_buffer_days)
    else greatest(1, v_days_left)
  end;
  v_effective_days := greatest(1, v_base_study_days - missed_days);
  v_budget := greatest(5, least(100, floor(v_daily_minutes::numeric / 1.5)::int));

  -- Aggregate scheduled coverage counts and unscheduled attempted published items
  -- in one pass over the student's item_schedule (joined to traps.published by PK)
  with sched as materialized (
    select s.item_id, s.due_on, s.interval_days
    from traps.item_schedule s
    where s.student_id = p_student
  ),
  sched_pub as (
    select
      count(*) filter (where s.due_on <= v_today)::int as due_now,
      count(*) filter (where s.due_on > v_today and s.interval_days < 14)::int as holding,
      count(*) filter (where s.due_on > v_today and s.interval_days >= 14)::int as solid,
      count(*)::int as scheduled_pub
    from sched s
    join traps.published p on p.item_id = s.item_id and p.kind = 'question'
    join traps.concepts c on c.concept_id = p.concept_id
  ),
  unsched_pub as (
    select count(*)::int as unsched_attempted
    from (
      select distinct a.item_id
      from traps.attempts a
      where a.student_id = p_student
        and not exists (select 1 from sched s where s.item_id = a.item_id)
    ) at
    join traps.published p on p.item_id = at.item_id and p.kind = 'question'
    join traps.concepts c on c.concept_id = p.concept_id
  )
  select sp.due_now, sp.holding, sp.solid, sp.scheduled_pub, up.unsched_attempted
  into v_due_now, v_total_holding, v_total_solid, v_scheduled_pub, v_unscheduled_attempted
  from sched_pub sp, unsched_pub up;

  -- Total published questions via index-only scan on published_question_concept_item_idx, unless a
  -- caller working through many students already counted them.
  v_total_published := p_total_published;
  if v_total_published is null then
    select count(*)::int
    into v_total_published
    from traps.published p
    join traps.concepts c on c.concept_id = p.concept_id
    where p.kind = 'question';
  end if;

  v_total_unseen := greatest(0, v_total_published - v_scheduled_pub - v_unscheduled_attempted);

  v_is_maint := v_total_unseen = 0;
  v_review_cap := case
    when v_rev_cap is not null then v_rev_cap
    when v_in_buffer or v_is_maint then v_budget
    else floor(v_budget * 0.6)::int
  end;

  if v_is_maint then
    v_maint_need := v_due_now + ceil(v_total_holding::numeric / v_effective_days)::int;
    v_fallback_solid := case
      when v_maint_need = 0 and v_total_solid > 0 then ceil(v_total_solid::numeric / v_effective_days)::int
      else 0
    end;
    review_target := least(
      case when v_rev_cap is not null then v_rev_cap else v_budget end,
      case when v_maint_need > 0 then v_maint_need else v_fallback_solid end
    );
  else
    review_target := least(v_due_now, v_review_cap);
  end if;

  v_remaining_budget := greatest(0, v_budget - review_target);
  v_required_new := case
    when v_total_unseen > 0 then ceil(v_total_unseen::numeric / v_effective_days)::int
    else 0
  end;

  if v_new_cap is not null then
    if v_rev_cap is not null then
      new_target := least(v_required_new, v_new_cap);
    else
      new_target := least(v_required_new, v_remaining_budget, v_new_cap);
    end if;
  else
    new_target := least(v_required_new, v_remaining_budget);
  end if;

  v_max_target := case when v_rev_cap is not null or v_new_cap is not null then 700 else 100 end;
  daily_target := greatest(1, least(v_max_target, review_target + new_target));
  if review_target + new_target = 0 then
    if v_rev_cap is null and v_new_cap is null then
      daily_target := least(v_budget, traps.daily_size());
    else
      daily_target := greatest(1, least(v_max_target, coalesce(v_rev_cap, v_budget) + coalesce(v_new_cap, 0)));
    end if;
  end if;
end;
$$;

create or replace function traps.adaptive_daily_plan(
  p_student uuid,
  out daily_target int,
  out review_target int,
  out new_target int,
  out missed_days int,
  out has_plan boolean,
  out explicit_review_cap int,
  out explicit_new_cap int
) returns record
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
begin
  select c.daily_target, c.review_target, c.new_target, c.missed_days, c.has_plan, c.explicit_review_cap, c.explicit_new_cap
  into daily_target, review_target, new_target, missed_days, has_plan, explicit_review_cap, explicit_new_cap
  from traps.adaptive_plan_core(p_student, null) c;
end;
$$;

-- The reminder job counts published questions once per run and passes the total in.
create or replace function traps.student_daily_size_fast(
  p_student uuid,
  p_target_sitting date,
  p_daily_minutes int,
  p_today date,
  p_total_published int
) returns int
language sql stable security definer set search_path = pg_catalog, gate, traps as $$
  select c.daily_target from traps.adaptive_plan_core(p_student, p_total_published) c
$$;

revoke all on function traps.adaptive_plan_core(uuid, int), traps.adaptive_daily_plan(uuid),
  traps.student_daily_size_fast(uuid, date, int, date, int)
  from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

-- 4. Progress, profile, and Home bundle on one shared plan, with pacing and every preference.

create or replace function traps.progress_with_plan(
  p_student uuid,
  p_daily_target int,
  p_missed_days int
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_base traps.diagnostics;
  v_re traps.diagnostics;
  v_today date;
  v_now timestamptz;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_days date[];
  v_streak int := 0;
  v_day date;
  v_answered int := 0;
  v_answered_today int := 0;
  v_daily_done_today int := 0;
  v_retention jsonb;
  v_subjects jsonb;
  v_pacing jsonb;
  v_exam text;
  v_target_sec int;
  v_target_ms int;
  v_rushed_ms constant int := 20000;
begin
  v_today := traps.today();
  v_now := clock_timestamp();
  v_day_start := v_today::timestamp at time zone 'Asia/Kolkata';
  v_day_end := (v_today + 1)::timestamp at time zone 'Asia/Kolkata';

  select * into v_base from traps.diagnostics d where d.student_id = p_student and d.kind = 'baseline';
  select * into v_re from traps.diagnostics d where d.student_id = p_student and d.kind = 'recheck';

  select coalesce((select p.exam from traps.prefs p where p.student_id = p_student), 'neetpg') into v_exam;
  v_target_sec := case when v_exam = 'inicet' then 54 else 63 end;
  v_target_ms := v_target_sec * 1000;

  with my_attempts as materialized (
    select
      a.concept_id,
      a.mode,
      a.correct,
      a.elapsed_ms,
      a.created_at,
      a.version_id,
      min(a.created_at) over (partition by a.item_id, a.version_id) as first_version_at
    from traps.attempts a
    where a.student_id = p_student
  ),
  summary as (
    select
      array_agg(distinct (m.created_at at time zone 'Asia/Kolkata')::date)
        filter (where m.created_at > v_now - interval '400 days') as days,
      count(*)::int as answered,
      count(*) filter (where m.created_at >= v_day_start and m.created_at < v_day_end)::int as answered_today,
      count(*) filter (where m.mode = 'daily' and m.created_at >= v_day_start and m.created_at < v_day_end)::int as daily_done_today,
      jsonb_build_object(
        'answered', count(*) filter (where m.version_id is not null and m.first_version_at <= m.created_at - interval '7 days')::int,
        'correct', count(*) filter (where m.version_id is not null and m.first_version_at <= m.created_at - interval '7 days' and m.correct)::int
      ) as retention
    from my_attempts m
  ),
  subjects as (
    select coalesce(
      jsonb_agg(jsonb_build_object('subject', x.subject, 'answered', x.n, 'correct', x.ok) order by x.subject),
      '[]'::jsonb
    ) as val
    from (
      select c.subject, count(*)::int as n, count(*) filter (where m.correct)::int as ok
      from my_attempts m
      join traps.concepts c on c.concept_id = m.concept_id
      group by c.subject
    ) x
  ),
  timed_events as materialized (
    select
      c.subject,
      m.correct as is_correct,
      m.elapsed_ms
    from my_attempts m
    join traps.concepts c on c.concept_id = m.concept_id
    where m.elapsed_ms is not null
    union all
    select
      coalesce(c.subject, 'General') as subject,
      (ma.selected_indices = traps.question_answer_indices(v.body)) as is_correct,
      ma.elapsed_ms
    from traps.mock_sessions ms
    join traps.mock_answers ma on ma.session_id = ms.id
    join gate.versions v on v.id = ma.version_id
    left join traps.concepts c on c.concept_id = v.body->>'conceptId'
    where ms.student_id = p_student
      and ms.submitted_at is not null
      and ma.elapsed_ms is not null
      and cardinality(ma.selected_indices) > 0
  ),
  pacing_overall as (
    select
      count(*)::int as measured_count,
      case when count(*) > 0 then round((sum(elapsed_ms)::numeric / count(*)::numeric) / 1000.0, 1) else null end as avg_sec,
      count(*) filter (where elapsed_ms < v_rushed_ms)::int as rushed_count,
      count(*) filter (where elapsed_ms < v_rushed_ms and is_correct)::int as rushed_correct,
      count(*) filter (where elapsed_ms < v_rushed_ms and not is_correct)::int as rushed_wrong,
      count(*) filter (where elapsed_ms >= v_rushed_ms and elapsed_ms <= v_target_ms)::int as on_pace_count,
      count(*) filter (where elapsed_ms >= v_rushed_ms and elapsed_ms <= v_target_ms and is_correct)::int as on_pace_correct,
      count(*) filter (where elapsed_ms >= v_rushed_ms and elapsed_ms <= v_target_ms and not is_correct)::int as on_pace_wrong,
      count(*) filter (where elapsed_ms > v_target_ms)::int as overtime_count,
      count(*) filter (where elapsed_ms > v_target_ms and is_correct)::int as overtime_correct,
      count(*) filter (where elapsed_ms > v_target_ms and not is_correct)::int as overtime_wrong
    from timed_events
  ),
  pacing_subjects as (
    select coalesce(
      jsonb_agg(jsonb_build_object(
        'subject', x.subject,
        'measuredCount', x.measured_count,
        'avgSec', x.avg_sec,
        'overtimeCount', x.overtime_count,
        'rushedWrongCount', x.rushed_wrong_count
      ) order by x.avg_sec desc, x.subject asc),
      '[]'::jsonb
    ) as val
    from (
      select
        subject,
        count(*)::int as measured_count,
        round((sum(elapsed_ms)::numeric / count(*)::numeric) / 1000.0, 1) as avg_sec,
        count(*) filter (where elapsed_ms > v_target_ms)::int as overtime_count,
        count(*) filter (where elapsed_ms < v_rushed_ms and not is_correct)::int as rushed_wrong_count
      from timed_events
      group by subject
    ) x
  )
  select
    s.days, s.answered, s.answered_today, s.daily_done_today, s.retention, subj.val,
    jsonb_build_object(
      'targetSec', v_target_sec,
      'measuredCount', po.measured_count,
      'avgSecPerQuestion', po.avg_sec,
      'buckets', jsonb_build_object(
        'rushed', jsonb_build_object('count', po.rushed_count, 'correct', po.rushed_correct, 'wrong', po.rushed_wrong),
        'onPace', jsonb_build_object('count', po.on_pace_count, 'correct', po.on_pace_correct, 'wrong', po.on_pace_wrong),
        'overtime', jsonb_build_object('count', po.overtime_count, 'correct', po.overtime_correct, 'wrong', po.overtime_wrong)
      ),
      'bySubject', ps.val
    )
  into v_days, v_answered, v_answered_today, v_daily_done_today, v_retention, v_subjects, v_pacing
  from summary s, subjects subj, pacing_overall po, pacing_subjects ps;

  v_day := v_today;
  if v_days is not null and not (v_day = any(v_days)) then v_day := v_day - 1; end if;
  while v_days is not null and v_day = any(v_days) loop
    v_streak := v_streak + 1;
    v_day := v_day - 1;
  end loop;

  return jsonb_build_object(
    'streak', v_streak,
    'answered', v_answered,
    'answeredToday', v_answered_today,
    'dailyDoneToday', v_daily_done_today,
    'dueToday', (select count(*)::int from traps.item_schedule s where s.student_id = p_student and s.due_on <= v_today
      and s.item_id in (select item_id from traps.published_items())),
    'dailySize', p_daily_target,
    'missedDays', p_missed_days,
    'subjects', v_subjects,
    'retention', v_retention,
    'pacing', v_pacing,
    'baseline', traps.diagnostic_result(p_student, v_base),
    'recheck', traps.diagnostic_result(p_student, v_re),
    'comparison', traps.diagnostic_comparison(v_base, v_re),
    'recheckOpensOn', case when v_base.finished_at is null then null
      else ((v_base.finished_at + interval '30 days') at time zone 'Asia/Kolkata')::date end,
    'recheckOpensAt', case when v_base.finished_at is null then null
      else v_base.finished_at + interval '30 days' end,
    'recheckOpen', v_base.finished_at is not null
      and v_now >= v_base.finished_at + interval '30 days'
      and v_re.finished_at is null
  );
end;
$$;

create or replace function traps.progress() returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_plan record;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  select * into v_plan from traps.adaptive_daily_plan(v_student);
  return traps.progress_with_plan(v_student, v_plan.daily_target, v_plan.missed_days);
end;
$$;

create or replace function traps.study_profile_with_plan(
  p_student uuid,
  p_daily_target int,
  p_review_target int,
  p_new_target int,
  p_missed_days int
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_has_push boolean;
begin
  v_has_push := exists (select 1 from traps.push_subscriptions ps where ps.student_id = p_student);

  return coalesce((
    select jsonb_build_object(
      'exam', p.exam,
      'showMarks', p.show_marks,
      'reminder', p.reminder,
      'theme', p.theme,
      'textSize', p.text_size,
      'targetSitting', to_char(p.target_sitting, 'YYYY-MM-DD'),
      'dailyMinutes', p.daily_minutes,
      'reminderTz', p.reminder_tz,
      'reminderEnabled', p.reminder_enabled,
      'reminderChannel', p.reminder_channel,
      'hasPushSubscription', v_has_push,
      'dailyTarget', p_daily_target,
      'reviewTarget', p_review_target,
      'newTarget', p_new_target,
      'missedDays', p_missed_days,
      'dailyNewCap', p.daily_new_cap,
      'dailyReviewCap', p.daily_review_cap,
      'desiredRetention', p.desired_retention,
      'leechThreshold', p.leech_threshold,
      'leechAction', p.leech_action
    )
    from traps.prefs p where p.student_id = p_student
  ), jsonb_build_object(
    'exam', 'neetpg',
    'showMarks', false,
    'reminder', null,
    'theme', 'system',
    'textSize', 'm',
    'targetSitting', null,
    'dailyMinutes', 60,
    'reminderTz', 'Asia/Kolkata',
    'reminderEnabled', false,
    'reminderChannel', 'email',
    'hasPushSubscription', v_has_push,
    'dailyTarget', p_daily_target,
    'reviewTarget', p_review_target,
    'newTarget', p_new_target,
    'missedDays', p_missed_days,
    'dailyNewCap', null,
    'dailyReviewCap', null,
    'desiredRetention', 90,
    'leechThreshold', 8,
    'leechAction', 'suspend'
  ));
end;
$$;

create or replace function traps.study_profile() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_plan record;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  select * into v_plan from traps.adaptive_daily_plan(v_student);
  return traps.study_profile_with_plan(
    v_student,
    v_plan.daily_target,
    v_plan.review_target,
    v_plan.new_target,
    v_plan.missed_days
  );
end;
$$;

create or replace function traps.home_bundle(p_include_onboarding boolean default true) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_plan record;
  v_trap_summary jsonb;
  v_progress jsonb;
  v_home jsonb;
  v_activity jsonb;
  v_onboarding jsonb := null;
  v_queues jsonb;
  v_resolved_issues int;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();
  select * into v_plan from traps.adaptive_daily_plan(v_student);

  v_trap_summary := traps.today_trap_summary();
  v_progress := traps.progress_with_plan(v_student, v_plan.daily_target, v_plan.missed_days);
  v_home := traps.home();
  v_activity := traps.activity(7);
  if coalesce(p_include_onboarding, false) then
    v_onboarding := traps.onboarding_state_with_plan(v_student, v_plan.daily_target);
  end if;
  v_queues := traps.queue_counts();
  v_resolved_issues := traps.resolved_issues_count();

  return jsonb_build_object(
    'trapSummary', v_trap_summary,
    'progress', v_progress,
    'home', v_home,
    'activity', v_activity,
    'onboarding', v_onboarding,
    'queues', v_queues,
    'resolvedIssues', v_resolved_issues,
    'profile', traps.study_profile_with_plan(
      v_student, v_plan.daily_target, v_plan.review_target, v_plan.new_target, v_plan.missed_days
    )
  );
end;
$$;

-- 5. One set_prefs covering reminders, caps, retention, leech rules, theme, and text size.
drop function if exists traps.set_prefs(text, boolean, text, text, boolean, text, text, text);
drop function if exists traps.set_prefs(text, boolean, text, text, boolean, text, int, int, int, int, text, boolean);

create or replace function traps.set_prefs(
  p_exam text,
  p_show_marks boolean,
  p_reminder text,
  p_reminder_tz text default null,
  p_reminder_enabled boolean default null,
  p_reminder_channel text default null,
  p_daily_new_cap int default null,
  p_daily_review_cap int default null,
  p_desired_retention int default null,
  p_leech_threshold int default null,
  p_leech_action text default null,
  p_update_caps boolean default false,
  p_theme text default null,
  p_text_size text default null
) returns void
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_enabled boolean;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if p_exam is null or p_exam not in ('neetpg', 'inicet') or p_show_marks is null
    or (p_reminder is not null and p_reminder !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
    or (p_reminder_tz is not null and (length(trim(p_reminder_tz)) < 1 or length(trim(p_reminder_tz)) > 64))
    or (p_reminder_channel is not null and p_reminder_channel not in ('email', 'push'))
    or (p_daily_new_cap is not null and (p_daily_new_cap < 0 or p_daily_new_cap > 200))
    or (p_daily_review_cap is not null and (p_daily_review_cap < 1 or p_daily_review_cap > 500))
    or (p_desired_retention is not null and (p_desired_retention < 75 or p_desired_retention > 95))
    or (p_leech_threshold is not null and (p_leech_threshold < 2 or p_leech_threshold > 20))
    or (p_leech_action is not null and p_leech_action not in ('warn', 'suspend', 'off'))
    or (p_theme is not null and p_theme not in ('system', 'light', 'dark'))
    or (p_text_size is not null and p_text_size not in ('s', 'm', 'l')) then
    raise exception 'invalid preferences' using errcode = '22023';
  end if;

  v_enabled := case
    when p_reminder is null then false
    else p_reminder_enabled
  end;

  insert into traps.prefs (
    student_id, exam, show_marks, reminder, reminder_tz, reminder_enabled, reminder_channel,
    daily_new_cap, daily_review_cap, desired_retention, leech_threshold, leech_action,
    theme, text_size
  )
  values (
    gate.actor(),
    p_exam,
    p_show_marks,
    p_reminder,
    coalesce(nullif(trim(p_reminder_tz), ''), 'Asia/Kolkata'),
    coalesce(v_enabled, false),
    coalesce(p_reminder_channel, 'email'),
    p_daily_new_cap::smallint,
    p_daily_review_cap::smallint,
    coalesce(p_desired_retention, 90)::smallint,
    coalesce(p_leech_threshold, 8)::smallint,
    coalesce(p_leech_action, 'suspend'),
    coalesce(p_theme, 'system'),
    coalesce(p_text_size, 'm')
  )
  on conflict (student_id) do update set
    exam = excluded.exam,
    show_marks = excluded.show_marks,
    reminder = excluded.reminder,
    reminder_tz = coalesce(nullif(trim(p_reminder_tz), ''), traps.prefs.reminder_tz),
    reminder_enabled = case
      when excluded.reminder is null then false
      when p_reminder_enabled is not null then p_reminder_enabled
      else traps.prefs.reminder_enabled
    end,
    reminder_channel = coalesce(p_reminder_channel, traps.prefs.reminder_channel),
    daily_new_cap = case
      when p_update_caps then p_daily_new_cap::smallint
      else coalesce(p_daily_new_cap::smallint, traps.prefs.daily_new_cap)
    end,
    daily_review_cap = case
      when p_update_caps then p_daily_review_cap::smallint
      else coalesce(p_daily_review_cap::smallint, traps.prefs.daily_review_cap)
    end,
    desired_retention = coalesce(p_desired_retention::smallint, traps.prefs.desired_retention),
    leech_threshold = coalesce(p_leech_threshold::smallint, traps.prefs.leech_threshold),
    leech_action = coalesce(p_leech_action, traps.prefs.leech_action),
    theme = coalesce(p_theme, traps.prefs.theme),
    text_size = coalesce(p_text_size, traps.prefs.text_size);
end;
$$;

revoke all on function traps.set_prefs(text, boolean, text, text, boolean, text, int, int, int, int, text, boolean, text, text)
  from public, authenticated, anon;
grant execute on function traps.set_prefs(text, boolean, text, text, boolean, text, int, int, int, int, text, boolean, text, text)
  to recall_web, recall_student;

-- 6. Timed mocks: custom blocks, per-question timing, saved flags, notes, and bounded question selection.

create or replace function traps.mock_session_payload(p_session traps.mock_sessions) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_items jsonb;
 v_active_idx int;
 v_active_sec jsonb;
 v_active_start int := 0;
 v_active_end int := 0;
 v_last_visited int;
begin
 v_active_idx := greatest(0, coalesce(p_session.active_section_index, 0));
 if jsonb_array_length(coalesce(p_session.sections, '[]'::jsonb)) > 0 then
  v_active_idx := least(v_active_idx, jsonb_array_length(p_session.sections) - 1);
  v_active_sec := p_session.sections -> v_active_idx;
  v_active_start := coalesce((v_active_sec->>'startIndex')::int, 0);
  v_active_end := coalesce((v_active_sec->>'endIndex')::int, cardinality(p_session.item_ids));
 else
  v_active_start := 0;
  v_active_end := cardinality(p_session.item_ids);
 end if;

 select ma.item_index into v_last_visited
 from traps.mock_answers ma
 where ma.session_id = p_session.id
   and ma.visited = true
   and ma.item_index >= v_active_start
   and ma.item_index < v_active_end
 order by ma.updated_at desc, ma.item_index asc
 limit 1;

 if v_last_visited is null then
  v_last_visited := v_active_start;
 end if;

 select coalesce(jsonb_agg(
  jsonb_build_object(
   'itemIndex', (u.ord - 1)::int,
   'itemId', u.item_id,
   'versionId', u.version_id,
   'subject', c.subject,
   'selectionKind', traps.question_selection_kind(v.body),
   'stem', v.body->>'stem',
   'options', (select jsonb_agg(o.opt->'text' order by o.ord)
     from jsonb_array_elements(v.body->'options') with ordinality as o(opt, ord)),
   'selectedIndices', coalesce(ma.selected_indices, '{}'::int[]),
   'confidence', ma.confidence,
   'marked', coalesce(ma.marked, false),
   'visited', coalesce(ma.visited, (u.ord - 1)::int = v_active_start),
   'elapsedMs', ma.elapsed_ms
  ) order by u.ord
 ), '[]'::jsonb)
 into v_items
 from unnest(p_session.item_ids, p_session.version_ids) with ordinality as u(item_id, version_id, ord)
 join gate.versions v on v.id = u.version_id
 left join traps.concepts c on c.concept_id = v.body->>'conceptId'
 left join traps.mock_answers ma on ma.session_id = p_session.id and ma.item_index = (u.ord - 1)::int;

 return jsonb_build_object(
  'sessionId', p_session.id,
  'profileId', p_session.profile_id,
  'startedAt', p_session.started_at,
  'deadlineAt', p_session.deadline_at,
  'serverNow', clock_timestamp(),
  'totalItems', cardinality(p_session.item_ids),
  'activeSectionIndex', v_active_idx,
  'lastVisitedIndex', v_last_visited,
  'sections', p_session.sections,
  'items', v_items,
  'customBlock', p_session.custom_config
 );
end;
$$;

create or replace function traps.start_mock(
 p_profile text default 'neet-pg',
 p_custom jsonb default null
) returns jsonb
language plpgsql security definer
 set search_path=pg_catalog,gate,traps
 set plan_cache_mode=force_custom_plan as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_target_total int;
 v_section_count int;
 v_sec_duration_min int;
 v_ids uuid[];
 v_versions uuid[];
 v_total int;
 v_sections jsonb := '[]'::jsonb;
 v_s int;
 v_base int;
 v_rem int;
 v_cursor int := 0;
 v_cnt int;
 v_sec_dur_min int;
 v_sec_dur_sec int;
 v_total_duration_sec int := 0;
 v_now timestamptz;
 -- Full-length selection
 v_reserved uuid[];
 v_seed text;
 v_s1 bigint;
 v_s2 bigint;
 v_subject_count int;
 v_per_subject int;
 -- Custom-block parameters
 v_subjects text[];
 v_sources text[];
 v_difficulty text;
 v_requested_count int;
 v_duration_min int;
 v_subject_summary text;
 v_custom_config jsonb;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_profile is null or p_profile not in ('neet-pg','ini-cet') then
  raise exception 'invalid mock profile' using errcode='22023';
 end if;
 if p_custom is not null and jsonb_typeof(p_custom) <> 'object' then
  raise exception 'invalid custom block config' using errcode='22023';
 end if;

 v_student := gate.actor();
 perform traps.lock_student(v_student);

 -- Check for any unsubmitted mock session; sync expired sections / auto-submit if needed.
 select * into v_session
 from traps.mock_sessions ms
 where ms.student_id = v_student and ms.submitted_at is null
 order by ms.started_at desc
 limit 1;

 if v_session.id is not null then
  v_session := traps.sync_mock_session(v_session.id);
  if v_session.submitted_at is not null then
   v_session := null;
  end if;
 end if;

 -- Protect an active unsubmitted session from being silently overwritten.
 if v_session.id is not null then
  if p_custom is not null then
   raise exception 'active mock in progress' using errcode='55000';
  end if;
  if v_session.custom_config is null and v_session.profile_id = p_profile then
   set local plan_cache_mode = auto;
  return traps.mock_session_payload(v_session);
  end if;
  raise exception 'active mock in progress' using errcode='55000';
 end if;

 -- Custom timed block path
 if p_custom is not null then
  if p_custom->'subjects' is not null and jsonb_typeof(p_custom->'subjects') <> 'null' then
   if jsonb_typeof(p_custom->'subjects') <> 'array' then
    raise exception 'invalid subjects' using errcode='22023';
   end if;
   select array_agg(distinct s) into v_subjects
   from jsonb_array_elements_text(p_custom->'subjects') as s
   where length(trim(s)) > 0;
   if v_subjects is not null and cardinality(v_subjects) = 0 then
    v_subjects := null;
   end if;
  else
   v_subjects := null;
  end if;

  if p_custom->'sources' is not null and jsonb_typeof(p_custom->'sources') <> 'null' then
   if jsonb_typeof(p_custom->'sources') <> 'array' then
    raise exception 'invalid sources' using errcode='22023';
   end if;
   select array_agg(distinct s) into v_sources
   from jsonb_array_elements_text(p_custom->'sources') as s;
  end if;
  if v_sources is null or cardinality(v_sources) = 0 then
   v_sources := array['all'];
  end if;

  v_difficulty := coalesce(nullif(p_custom->>'difficulty', ''), 'any');

  if p_custom->'count' is null
     or jsonb_typeof(p_custom->'count') <> 'number'
     or (p_custom->>'count') !~ '^\d{1,3}$' then
   raise exception 'invalid block size' using errcode='22023';
  end if;
  v_requested_count := (p_custom->>'count')::int;
  if v_requested_count < 1 or v_requested_count > 100 then
   raise exception 'invalid block size' using errcode='22023';
  end if;

  if p_custom->'durationMinutes' is null
     or jsonb_typeof(p_custom->'durationMinutes') <> 'number'
     or (p_custom->>'durationMinutes') !~ '^\d{1,3}$' then
   raise exception 'invalid duration' using errcode='22023';
  end if;
  v_duration_min := (p_custom->>'durationMinutes')::int;
  if v_duration_min < 1 or v_duration_min > 240 then
   raise exception 'invalid duration' using errcode='22023';
  end if;

  perform traps.bank_check_scope(null, v_sources, v_difficulty);

  v_seed := v_student::text || ':' || clock_timestamp()::text;
  v_s1 := hashtextextended(v_seed, 1);
  v_s2 := hashtextextended(v_seed, 2);
  select array_agg(x.item_id order by x.round, x.h1, x.h2, x.item_id),
         array_agg(x.version_id order by x.round, x.h1, x.h2, x.item_id)
  into v_ids, v_versions
  from (
   select bp.item_id, bp.version_id,
    uuid_hash_extended(bp.item_id, v_s1) as h1,
    uuid_hash_extended(bp.item_id, v_s2) as h2,
    row_number() over (
     partition by coalesce(c.subject, 'General')
     order by uuid_hash_extended(bp.item_id, v_s1), uuid_hash_extended(bp.item_id, v_s2), bp.item_id
    ) as round
   from traps.bank_pool(v_student, v_subjects, null, v_sources, v_difficulty) bp
   left join traps.concepts c on c.concept_id = bp.concept_id
   order by round, h1, h2, bp.item_id
   limit v_requested_count
  ) x;

  if v_ids is null or cardinality(v_ids) = 0 then
   raise exception 'no matching questions' using errcode='55000';
  end if;

  v_now := clock_timestamp();
  v_total := cardinality(v_ids);
  v_sec_dur_sec := v_duration_min * 60;

  if v_subjects is null then
   v_subject_summary := 'All subjects';
  elsif cardinality(v_subjects) <= 2 then
   select string_agg(s, ', ' order by s) into v_subject_summary from unnest(v_subjects) as s;
  else
   select string_agg(s, ', ' order by s) || ' +' || (cardinality(v_subjects) - 2)::text || ' more'
   into v_subject_summary
   from (select s from unnest(v_subjects) as s order by s limit 2) top2;
  end if;

  v_sections := jsonb_build_array(jsonb_build_object(
   'index', 0,
   'label', 'Custom block',
   'startIndex', 0,
   'endIndex', v_total,
   'durationSeconds', v_sec_dur_sec,
   'startedAt', v_now,
   'deadlineAt', v_now + make_interval(secs => v_sec_dur_sec),
   'locked', false,
   'lockedAt', null
  ));

  v_custom_config := jsonb_build_object(
   'subjects', case when v_subjects is null then null else to_jsonb(v_subjects) end,
   'subjectSummary', v_subject_summary,
   'sources', to_jsonb(v_sources),
   'difficulty', v_difficulty,
   'requestedCount', v_requested_count,
   'durationMinutes', v_duration_min
  );

  insert into traps.mock_sessions(
   student_id, profile_id, started_at, deadline_at,
   item_ids, version_ids, sections, active_section_index, custom_config
  )
  values (
   v_student, p_profile, v_now, v_now + make_interval(secs => v_sec_dur_sec),
   v_ids, v_versions, v_sections, 0, v_custom_config
  )
  returning * into v_session;

  set local plan_cache_mode = auto;
  return traps.mock_session_payload(v_session);
 end if;

 -- Standard full-length mock path (NEET-PG / INI-CET)
 if p_profile = 'neet-pg' then
  v_target_total := 180; v_section_count := 5; v_sec_duration_min := 42;
 else
  v_target_total := 200; v_section_count := 4; v_sec_duration_min := 45;
 end if;

 -- Preload open diagnostic item IDs once via diagnostics_one_per_kind instead of
 -- running a correlated NOT EXISTS anti-join per question.
 select coalesce(array_agg(distinct u.item_id), '{}'::uuid[])
 into v_reserved
 from traps.diagnostics d
 cross join lateral unnest(d.item_ids) as u(item_id)
 where d.student_id = v_student and d.finished_at is null;

 select count(distinct c.subject)::int into v_subject_count from traps.concepts c;
 if v_subject_count = 0 then
  raise exception 'no reviewed questions yet' using errcode='55000';
 end if;

 v_seed := v_student::text || ':' || clock_timestamp()::text;
 v_s1 := hashtextextended(v_seed, 1);
 v_s2 := hashtextextended(v_seed, 2);
 v_per_subject := ceil(v_target_total::numeric / v_subject_count)::int;

 loop
  with subjects as (
   select distinct c.subject
   from traps.concepts c
  ),
  bounded as (
   select t.item_id, s.subject, t.h1, t.h2
   from subjects s
   cross join lateral (
    select p.item_id,
      uuid_hash_extended(p.item_id, v_s1) as h1,
      uuid_hash_extended(p.item_id, v_s2) as h2
    from traps.concepts c
    join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
    where c.subject = s.subject
      and not (p.item_id = any(v_reserved))
    order by h1, h2, p.item_id
    limit v_per_subject
   ) t
  ),
  ranked as (
   select b.item_id, b.h1, b.h2,
     row_number() over (partition by b.subject order by b.h1, b.h2, b.item_id) as round
   from bounded b
  ),
  pick as (
   select r.item_id, r.round, r.h1, r.h2
   from ranked r
   order by r.round, r.h1, r.h2, r.item_id
   limit v_target_total
  )
  select array_agg(k.item_id order by k.round, k.h1, k.h2, k.item_id),
         array_agg(p.version_id order by k.round, k.h1, k.h2, k.item_id)
  into v_ids, v_versions
  from pick k
  join traps.published p on p.item_id = k.item_id and p.kind = 'question';

  exit when coalesce(cardinality(v_ids), 0) = 0
    or cardinality(v_ids) >= v_target_total
    or v_per_subject >= v_target_total;
  v_per_subject := v_target_total;
 end loop;

 if v_ids is null or cardinality(v_ids) = 0 then
  raise exception 'no reviewed questions yet' using errcode='55000';
 end if;

 v_now := clock_timestamp();
 v_total := cardinality(v_ids);
 v_section_count := least(v_section_count, v_total);
 v_base := v_total / v_section_count;
 v_rem := v_total % v_section_count;

 for v_s in 0..(v_section_count - 1) loop
  v_cnt := v_base + case when v_s < v_rem then 1 else 0 end;
  v_sec_dur_min := greatest(1, round((v_cnt::numeric / (v_target_total::numeric / case when p_profile = 'neet-pg' then 5 else 4 end)) * v_sec_duration_min)::int);
  v_sec_dur_sec := v_sec_dur_min * 60;
  v_total_duration_sec := v_total_duration_sec + v_sec_dur_sec;
  v_sections := v_sections || jsonb_build_array(jsonb_build_object(
   'index', v_s,
   'label', 'Section ' || (v_s + 1),
   'startIndex', v_cursor,
   'endIndex', v_cursor + v_cnt,
   'durationSeconds', v_sec_dur_sec,
   'startedAt', case when v_s = 0 then v_now else null end,
   'deadlineAt', case when v_s = 0 then v_now + make_interval(secs => v_sec_dur_sec) else null end,
   'locked', false,
   'lockedAt', null
  ));
  v_cursor := v_cursor + v_cnt;
 end loop;

 insert into traps.mock_sessions(student_id, profile_id, started_at, deadline_at, item_ids, version_ids, sections, active_section_index)
 values (v_student, p_profile, v_now, v_now + make_interval(secs => greatest(300, v_total_duration_sec)), v_ids, v_versions, v_sections, 0)
 returning * into v_session;

 set local plan_cache_mode = auto;
 return traps.mock_session_payload(v_session);
end;
$$;

create or replace function traps.submit_mock(p_session_id uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_mark_right numeric;
 v_mark_wrong numeric;
 v_break_even numeric;
 v_target_sec int;
 v_target_ms int;
 v_rushed_ms constant int := 20000;
 v_result jsonb;
 v_now timestamptz := clock_timestamp();
 v_locked_sections jsonb;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 select * into v_session from traps.mock_sessions ms where ms.id = p_session_id and ms.student_id = v_student for update;
 if not found then raise exception 'mock session not found' using errcode='55000'; end if;
 if v_session.submitted_at is not null and v_session.result is not null then
  return v_session.result;
 end if;

 if v_session.profile_id = 'neet-pg' then
  v_mark_right := 4; v_mark_wrong := -1; v_break_even := 20.0; v_target_sec := 63;
 else
  v_mark_right := 1; v_mark_wrong := -1.0 / 3.0; v_break_even := 25.0; v_target_sec := 54;
 end if;
 v_target_ms := v_target_sec * 1000;

 with sections_meta as (
  select
   (sec->>'index')::int as sec_index,
   coalesce(sec->>'label', 'Section ' || (((sec->>'index')::int) + 1)) as sec_label,
   (sec->>'startIndex')::int as start_index,
   (sec->>'endIndex')::int as end_index,
   (sec->>'durationSeconds')::int as allotted_seconds
  from jsonb_array_elements(coalesce(v_session.sections, '[]'::jsonb)) as sec
 ),
 graded as (
  select
   (u.ord - 1)::int as item_index,
   u.item_id,
   u.version_id,
   coalesce((
    select sm.sec_index
    from sections_meta sm
    where (u.ord - 1)::int >= sm.start_index and (u.ord - 1)::int < sm.end_index
    limit 1
   ), 0) as section_index,
   v.body->>'conceptId' as concept_id,
   coalesce(c.title, v.body->>'title', v.body->>'conceptId') as title,
   coalesce(c.subject, 'General') as subject,
   coalesce(ma.selected_indices, '{}'::int[]) as selected_indices,
   ma.confidence,
   ma.elapsed_ms,
   traps.question_answer_indices(v.body) as key_indices,
   cardinality(coalesce(ma.selected_indices, '{}'::int[])) > 0 as is_answered,
   (cardinality(coalesce(ma.selected_indices, '{}'::int[])) > 0
     and coalesce(ma.selected_indices, '{}'::int[]) = traps.question_answer_indices(v.body)) as is_correct
  from unnest(v_session.item_ids, v_session.version_ids) with ordinality as u(item_id, version_id, ord)
  join gate.versions v on v.id = u.version_id
  left join traps.concepts c on c.concept_id = v.body->>'conceptId'
  left join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int
 ),
 totals as (
  select
   count(*)::int as total_items,
   count(*) filter (where is_answered)::int as answered,
   count(*) filter (where is_correct)::int as correct,
   count(*) filter (where is_answered and not is_correct)::int as wrong,
   count(*) filter (where not is_answered)::int as skipped,
   count(*) filter (where elapsed_ms is not null)::int as measured_count,
   sum(elapsed_ms)::bigint as total_elapsed_ms,
   count(*) filter (where elapsed_ms is not null and elapsed_ms > v_target_ms)::int as overtime_count,
   count(*) filter (where elapsed_ms is not null and elapsed_ms < v_rushed_ms and is_answered and not is_correct)::int as rushed_wrong_count
  from graded
 ),
 conf_rows as (
  select
   coalesce(confidence, 'unmarked') as conf,
   count(*) filter (where is_correct)::int as r_cnt,
   count(*) filter (where is_answered and not is_correct)::int as w_cnt
  from graded
  where is_answered
  group by coalesce(confidence, 'unmarked')
 ),
 section_timing as (
  select
   sm.sec_index,
   sm.sec_label,
   sm.allotted_seconds,
   count(g.item_index)::int as total_items,
   count(g.item_index) filter (where g.is_answered)::int as answered,
   count(g.item_index) filter (where g.elapsed_ms is not null)::int as measured_count,
   sum(g.elapsed_ms)::bigint as elapsed_ms,
   count(g.item_index) filter (where g.elapsed_ms is not null and g.elapsed_ms > v_target_ms)::int as overtime_count,
   count(g.item_index) filter (where g.elapsed_ms is not null and g.elapsed_ms < v_rushed_ms and g.is_answered and not g.is_correct)::int as rushed_wrong_count
  from sections_meta sm
  left join graded g on g.section_index = sm.sec_index
  group by sm.sec_index, sm.sec_label, sm.allotted_seconds
  order by sm.sec_index
 ),
 past_misses as (
  select ms.id as sid, (elem->>'conceptId') as concept_id, (elem->>'title') as title, (elem->>'subject') as subject
  from traps.mock_sessions ms,
   lateral jsonb_array_elements(coalesce(ms.result->'missedConcepts', '[]'::jsonb)) elem
  where ms.student_id = v_student and ms.submitted_at is not null and ms.id <> v_session.id
  union all
  select distinct v_session.id, g.concept_id, g.title, g.subject
  from graded g where g.is_answered and not g.is_correct and g.concept_id is not null
 ),
 recurring as (
  select concept_id, max(title) as title, max(subject) as subject, count(distinct sid)::int as mocks_missed
  from past_misses
  group by concept_id
  having count(distinct sid) >= 2
  order by mocks_missed desc, max(title)
  limit 10
 )
 select jsonb_build_object(
  'sessionId', v_session.id,
  'profileId', v_session.profile_id,
  'customBlock', v_session.custom_config,
  'submittedAt', v_now,
  'totalItems', t.total_items,
  'answered', t.answered,
  'correct', t.correct,
  'wrong', t.wrong,
  'skipped', t.skipped,
  'score', round((t.correct * v_mark_right + t.wrong * v_mark_wrong)::numeric, 2),
  'maxScore', round((t.total_items * v_mark_right)::numeric, 2),
  'markCorrect', v_mark_right,
  'markWrong', round(v_mark_wrong::numeric, 2),
  'timing', jsonb_build_object(
   'measuredCount', t.measured_count,
   'totalElapsedMs', case when t.measured_count > 0 then t.total_elapsed_ms else null end,
   'avgSecPerQuestion', case when t.measured_count > 0 then round((t.total_elapsed_ms::numeric / t.measured_count::numeric) / 1000.0, 1) else null end,
   'targetSecPerQuestion', v_target_sec,
   'overtimeCount', t.overtime_count,
   'rushedWrongCount', t.rushed_wrong_count,
   'bySection', coalesce((
    select jsonb_agg(jsonb_build_object(
     'index', st.sec_index,
     'label', st.sec_label,
     'totalItems', st.total_items,
     'answered', st.answered,
     'measuredCount', st.measured_count,
     'elapsedMs', case when st.measured_count > 0 then st.elapsed_ms else null end,
     'allottedSeconds', st.allotted_seconds,
     'avgSecPerQuestion', case when st.measured_count > 0 then round((st.elapsed_ms::numeric / st.measured_count::numeric) / 1000.0, 1) else null end,
     'overtimeCount', st.overtime_count,
     'rushedWrongCount', st.rushed_wrong_count
    ) order by st.sec_index)
    from section_timing st
   ), '[]'::jsonb)
  ),
  'byConfidence', jsonb_build_object(
   'sure', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'sure'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0)),
   'unsure', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'unsure'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0)),
   'guess', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'guess'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0)),
   'unmarked', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'unmarked'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0))
  ),
  'confidentMisses', jsonb_build_object(
   'count', (select count(*)::int from graded where is_answered and not is_correct and confidence = 'sure'),
   'marksLost', round(((select count(*) from graded where is_answered and not is_correct and confidence = 'sure') * abs(v_mark_wrong))::numeric, 2),
   'items', coalesce((select jsonb_agg(jsonb_build_object('itemId', item_id, 'conceptId', concept_id, 'title', title, 'subject', subject) order by item_index)
     from graded where is_answered and not is_correct and confidence = 'sure'), '[]'::jsonb)
  ),
  'guessAccuracy', (
   select jsonb_build_object(
    'answered', count(*)::int,
    'correct', count(*) filter (where is_correct)::int,
    'rate', case when count(*) > 0 then round((count(*) filter (where is_correct)::numeric / count(*)::numeric) * 100, 1) else null end,
    'breakEvenRate', v_break_even
   )
   from graded where is_answered and confidence = 'guess'
  ),
  'recurringTopics', coalesce((select jsonb_agg(jsonb_build_object('conceptId', concept_id, 'title', title, 'subject', subject, 'mocksMissed', mocks_missed)) from recurring), '[]'::jsonb),
  'missedConcepts', coalesce((select jsonb_agg(distinct jsonb_build_object('conceptId', concept_id, 'title', title, 'subject', subject)) from graded where is_answered and not is_correct and concept_id is not null), '[]'::jsonb),
  'bySubject', coalesce((select jsonb_agg(jsonb_build_object(
   'subject', s.subject,
   'total', s.total,
   'correct', s.correct,
   'wrong', s.wrong,
   'skipped', s.skipped,
   'measuredCount', s.measured_count,
   'avgSecPerQuestion', case when s.measured_count > 0 then round((s.total_elapsed_ms::numeric / s.measured_count::numeric) / 1000.0, 1) else null end,
   'overtimeCount', s.overtime_count
  ) order by s.subject) from (
   select
    subject,
    count(*)::int as total,
    count(*) filter (where is_correct)::int as correct,
    count(*) filter (where is_answered and not is_correct)::int as wrong,
    count(*) filter (where not is_answered)::int as skipped,
    count(*) filter (where elapsed_ms is not null)::int as measured_count,
    sum(elapsed_ms)::bigint as total_elapsed_ms,
    count(*) filter (where elapsed_ms is not null and elapsed_ms > v_target_ms)::int as overtime_count
   from graded group by subject
  ) s), '[]'::jsonb)
 )
 into v_result
 from totals t;

 select coalesce(jsonb_agg(
  sec || jsonb_build_object(
   'locked', true,
   'lockedAt', coalesce(sec->'lockedAt', to_jsonb(v_now))
  ) order by ord
 ), '[]'::jsonb)
 into v_locked_sections
 from jsonb_array_elements(coalesce(v_session.sections, '[]'::jsonb)) with ordinality as s(sec, ord);

 update traps.mock_sessions
 set submitted_at = v_now, result = v_result, sections = v_locked_sections
 where id = v_session.id;

 return v_result;
end;
$$;

create or replace function traps.mock_review(p_session_id uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_session traps.mock_sessions;
 v_target_sec int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 select * into v_session from traps.mock_sessions ms
 where ms.id = p_session_id and ms.student_id = gate.actor();
 if not found or v_session.submitted_at is null then
  raise exception 'mock not submitted' using errcode='55000';
 end if;
 v_target_sec := case when v_session.profile_id = 'ini-cet' then 54 else 63 end;
 return coalesce((
  select jsonb_agg(jsonb_build_object(
   'itemIndex', g.item_index,
   'itemId', g.item_id,
   'versionId', g.version_id,
   'sectionIndex', g.section_index,
   'title', g.title,
   'subject', g.subject,
   'stem', g.body->>'stem',
   'options', (select jsonb_agg(jsonb_build_object('text', o.opt->>'text', 'rationale', o.opt->>'rationale') order by o.ord)
     from jsonb_array_elements(g.body->'options') with ordinality as o(opt, ord)),
   'selectedIndices', to_jsonb(g.selected_indices),
   'answerIndices', to_jsonb(g.answer_indices),
   'confidence', g.confidence,
   'marked', g.marked,
   'outcome', g.outcome,
   'elapsedMs', g.elapsed_ms,
   'targetSeconds', v_target_sec,
   'saved', g.saved,
   'note', g.note
  ) order by (g.outcome = 'wrong' and g.confidence = 'sure') desc, (g.outcome = 'wrong') desc, g.item_index)
  from (
   select
    (u.ord - 1)::int as item_index,
    u.item_id,
    u.version_id,
    coalesce((
     select (sec->>'index')::int
     from jsonb_array_elements(coalesce(v_session.sections, '[]'::jsonb)) sec
     where (u.ord - 1)::int >= (sec->>'startIndex')::int
       and (u.ord - 1)::int < (sec->>'endIndex')::int
     limit 1
    ), 0) as section_index,
    v.body,
    coalesce(c.title, v.body->>'title', v.body->>'conceptId') as title,
    coalesce(c.subject, 'General') as subject,
    coalesce(ma.selected_indices, '{}'::int[]) as selected_indices,
    traps.question_answer_indices(v.body) as answer_indices,
    ma.confidence,
    coalesce(ma.marked, false) as marked,
    ma.elapsed_ms,
    case
     when cardinality(coalesce(ma.selected_indices, '{}'::int[])) = 0 then 'skipped'
     when coalesce(ma.selected_indices, '{}'::int[]) = traps.question_answer_indices(v.body) then 'correct'
     else 'wrong'
    end as outcome,
    (si.item_id is not null) as saved,
    qn.note
   from unnest(v_session.item_ids, v_session.version_ids) with ordinality as u(item_id, version_id, ord)
   join gate.versions v on v.id = u.version_id
   left join traps.concepts c on c.concept_id = v.body->>'conceptId'
   left join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int
   left join traps.saved_items si on si.student_id = v_session.student_id and si.item_id = u.item_id
   left join traps.question_notes qn on qn.student_id = v_session.student_id and qn.item_id = u.item_id
  ) g
 ), '[]'::jsonb);
end;
$$;

-- 7. Export and account wipe cover every per-student table.

create or replace function traps.export_my_data() returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();

  return jsonb_build_object(
    'gtLogs', coalesce((
      select jsonb_agg(to_jsonb(g) order by g.created_at)
      from traps.gt_logs g where g.student_id = v_student
    ), '[]'::jsonb),
    'entries', coalesce((
      select jsonb_agg(to_jsonb(e) order by e.created_at)
      from traps.entries e where e.student_id = v_student
    ), '[]'::jsonb),
    'studentConcepts', coalesce((
      select jsonb_agg(to_jsonb(sc))
      from traps.student_concepts sc where sc.student_id = v_student
    ), '[]'::jsonb),
    'attempts', coalesce((
      select jsonb_agg(to_jsonb(a) order by a.id)
      from traps.attempts a where a.student_id = v_student
    ), '[]'::jsonb),
    'schedule', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.item_id)
      from traps.item_schedule s where s.student_id = v_student
    ), '[]'::jsonb),
    'diagnostics', coalesce((
      select jsonb_agg(to_jsonb(d) order by d.started_at)
      from traps.diagnostics d where d.student_id = v_student
    ), '[]'::jsonb),
    'questionNotes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'itemId', qn.item_id,
        'note', qn.note,
        'createdAt', qn.created_at,
        'updatedAt', qn.updated_at
      ) order by qn.updated_at desc, qn.item_id)
      from traps.question_notes qn where qn.student_id = v_student
    ), '[]'::jsonb),
    'prefs', coalesce((
      select jsonb_build_object(
        'exam', p.exam,
        'showMarks', p.show_marks,
        'reminder', p.reminder,
        'reminderTz', p.reminder_tz,
        'reminderEnabled', p.reminder_enabled,
        'reminderChannel', p.reminder_channel,
        'targetSitting', to_char(p.target_sitting, 'YYYY-MM-DD'),
        'dailyMinutes', p.daily_minutes,
        'dailyNewCap', p.daily_new_cap,
        'dailyReviewCap', p.daily_review_cap,
        'desiredRetention', p.desired_retention,
        'leechThreshold', p.leech_threshold,
        'leechAction', p.leech_action,
        'theme', p.theme,
        'textSize', p.text_size,
        'onboardingStartedAt', p.onboarding_started_at,
        'onboardingCompletedAt', p.onboarding_completed_at,
        'onboardingSkippedAt', p.onboarding_skipped_at
      )
      from traps.prefs p where p.student_id = v_student
    ), 'null'::jsonb)
  );
end;
$$;

create or replace function traps.delete_my_data() returns void
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  delete from traps.question_notes where student_id = gate.actor();
  delete from traps.saved_items where student_id = gate.actor();
  delete from traps.custom_runs where student_id = gate.actor();
  delete from traps.mock_sessions where student_id = gate.actor();
  delete from traps.question_issues where student_id = gate.actor();
  delete from traps.push_subscriptions where student_id = gate.actor();
  delete from traps.last_attempt_undo where student_id = gate.actor();
  delete from traps.item_deferrals where student_id = gate.actor();
  delete from traps.item_schedule where student_id = gate.actor();
  delete from traps.qbank_resets where student_id = gate.actor();
  delete from traps.diagnostics where student_id = gate.actor();
  delete from traps.attempts where student_id = gate.actor();
  delete from traps.entries where student_id = gate.actor();
  delete from traps.gt_logs where student_id = gate.actor();
  delete from traps.student_concepts where student_id = gate.actor();
  delete from traps.prefs where student_id = gate.actor();
end;
$$;

-- 8. Question bank: check pass resets on the student's own answers, not on every published question.
-- Stays inlinable (plain SQL, stable, no SECURITY DEFINER, no SET clause).

create or replace function traps.bank_pool_flags(
  p_student uuid,
  p_subjects text[],
  p_concept text,
  p_difficulty text
) returns table(
  item_id uuid, version_id uuid, concept_id text, held boolean,
  is_unseen boolean, is_wrong boolean, is_guessed_right boolean, is_confident_miss boolean,
  is_due_week boolean, is_saved boolean
)
language sql stable as $$
  with latest as (
    select distinct on (a.item_id) a.item_id, a.correct, a.confidence
    from traps.attempts a
    left join traps.concepts ac on ac.concept_id = a.concept_id
    left join traps.qbank_resets ar on ar.student_id = p_student and ar.subject = ''
    left join traps.qbank_resets sr on sr.student_id = p_student and sr.subject = ac.subject
    where a.student_id = p_student
      and (greatest(ar.reset_at, sr.reset_at) is null or a.created_at >= greatest(ar.reset_at, sr.reset_at))
    order by a.item_id, a.created_at desc, a.id desc
  ),
  blind as (
    select b.item_id from traps.blind_spot_items(p_student) b
  ),
  holds as (
    select distinct u.item_id
    from traps.diagnostics dg, unnest(dg.item_ids) u(item_id)
    where dg.student_id = p_student and dg.finished_at is null
  )
  select p.item_id, p.version_id, p.concept_id,
    h.item_id is not null,
    l.item_id is null,
    l.item_id is not null and not l.correct,
    l.item_id is not null and l.correct and l.confidence = 'guess',
    bl.item_id is not null,
    s.due_on is not null and s.due_on <= traps.today() + 7,
    sv.item_id is not null
  from traps.published p
  join traps.concepts c on c.concept_id = p.concept_id
  left join holds h on h.item_id = p.item_id
  left join latest l on l.item_id = p.item_id
  left join blind bl on bl.item_id = p.item_id
  left join traps.item_schedule s on s.student_id = p_student and s.item_id = p.item_id
  left join traps.saved_items sv on sv.student_id = p_student and sv.item_id = p.item_id
  left join traps.option_share_totals d on d.version_id = p.version_id
  where p.kind = 'question'
    and (p_subjects is null or cardinality(p_subjects) = 0 or c.subject = any(p_subjects))
    and (p_concept is null or p.concept_id = p_concept)
    and (
      p_difficulty = 'any'
      or (coalesce(d.attempts, 0) >= 50 and (
        (p_difficulty = 'easy' and (d.correct_picks::numeric / d.attempts::numeric) > 0.70)
        or (p_difficulty = 'medium' and (d.correct_picks::numeric / d.attempts::numeric) between 0.50 and 0.70)
        or (p_difficulty = 'hard' and (d.correct_picks::numeric / d.attempts::numeric) < 0.50)
      ))
    )
$$;

commit;
