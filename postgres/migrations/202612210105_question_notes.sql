begin;

-- 1. Dedicated student personal notes store (one plain-text note per student and question, max 1000 chars).
create table traps.question_notes (
 student_id uuid not null references gate.members(user_id),
 item_id uuid not null references gate.items(id) on delete cascade,
 note text not null check (char_length(btrim(note)) between 1 and 1000),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 primary key (student_id, item_id)
);

create index question_notes_student_idx on traps.question_notes (student_id, updated_at desc);

revoke all on traps.question_notes
 from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student, recall_auth_runtime;

-- 2. Save, update, or clear a personal note for a question (student-scoped).
create or replace function traps.save_question_note(p_item uuid, p_note text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
 v_student uuid;
 v_note text;
 v_updated_at timestamptz;
begin
 if gate.role_of() is distinct from 'student' then
  raise exception 'not permitted' using errcode = '42501';
 end if;
 if p_item is null then
  raise exception 'invalid item' using errcode = '22023';
 end if;

 v_student := gate.actor();

 if not exists(
  select 1 from traps.published p where p.item_id = p_item and p.kind = 'question'
 ) and not exists(
  select 1
  from traps.mock_sessions ms
  where ms.student_id = v_student
    and ms.submitted_at is not null
    and p_item = any(ms.item_ids)
 ) then
  raise exception 'item not available' using errcode = '55000';
 end if;

 v_note := nullif(btrim(coalesce(p_note, '')), '');

 if v_note is null then
  delete from traps.question_notes where student_id = v_student and item_id = p_item;
  return jsonb_build_object('itemId', p_item, 'note', null, 'updatedAt', null);
 end if;

 if char_length(v_note) > 1000 then
  raise exception 'note too long' using errcode = '22023';
 end if;

 insert into traps.question_notes (student_id, item_id, note, created_at, updated_at)
 values (v_student, p_item, v_note, clock_timestamp(), clock_timestamp())
 on conflict (student_id, item_id) do update
  set note = excluded.note,
      updated_at = clock_timestamp()
 returning updated_at into v_updated_at;

 return jsonb_build_object('itemId', p_item, 'note', v_note, 'updatedAt', v_updated_at);
end;
$$;

revoke all on function traps.save_question_note(uuid, text) from public, authenticated, anon;
grant execute on function traps.save_question_note(uuid, text) to recall_web;

-- 3. Fetch personal notes for the current student (all notes or filtered to specific item IDs).
create or replace function traps.get_question_notes(p_items uuid[] default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
 v_student uuid;
begin
 if gate.role_of() is distinct from 'student' then
  raise exception 'not permitted' using errcode = '42501';
 end if;

 v_student := gate.actor();

 return coalesce((
  select jsonb_object_agg(
   qn.item_id::text,
   jsonb_build_object(
    'note', qn.note,
    'createdAt', qn.created_at,
    'updatedAt', qn.updated_at
   )
  )
  from traps.question_notes qn
  where qn.student_id = v_student
    and (p_items is null or qn.item_id = any(p_items))
 ), '{}'::jsonb);
end;
$$;

revoke all on function traps.get_question_notes(uuid[]) from public, authenticated, anon;
grant execute on function traps.get_question_notes(uuid[]) to recall_web;

-- 4. Extend main's traps.answer (from 202612200200_undo_bury_suspend.sql) to also project the
--    student's saved bookmark flag and personal note on reveal.
create or replace function traps.answer(p_item uuid, p_version uuid, p_choices int[], p_confidence text, p_mode text, p_key uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
 v_student uuid; v_pub traps.published; v_attempt traps.attempts; v_diag traps.diagnostics;
 v_choices int[]; v_key int[]; v_correct boolean; v_cleared boolean; v_due date;
 v_prev_sched traps.item_schedule; v_had_sched boolean; v_cleared_now boolean := false;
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

  select * into v_prev_sched from traps.item_schedule where student_id=v_student and item_id=p_item;
  v_had_sched := found;

  v_correct:=v_choices=v_key;
  insert into traps.attempts(student_id,concept_id,item_id,version_id,chosen,choice_indices,correct,confidence,mode,request_key,result_cleared)
   values(v_student,v_pub.concept_id,p_item,p_version,v_choices[1],v_choices,v_correct,p_confidence,p_mode,p_key,false)
   returning * into v_attempt;
  perform traps.reschedule(v_student,p_item,v_pub.concept_id,v_correct,p_confidence);
  select s.due_on into v_due from traps.item_schedule s where s.student_id=v_student and s.item_id=p_item;

  if v_diag.id is not null then perform traps.finish_diagnostic_if_exhausted(v_diag); end if;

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
   v_cleared_now := true;
  end if;
  select coalesce((select sc.cleared_at is not null from traps.student_concepts sc
     where sc.student_id=v_student and sc.concept_id=v_pub.concept_id),false) into v_cleared;
  update traps.attempts set result_due_on=v_due,result_cleared=v_cleared where id=v_attempt.id;

  if p_mode in ('daily','practice','retest') then
   insert into traps.last_attempt_undo (
    student_id, attempt_id, item_id, concept_id, mode, had_schedule,
    prev_interval_days, prev_due_on, prev_reps, prev_lapses, prev_last_at,
    cleared_by_attempt, created_at
   ) values (
    v_student, v_attempt.id, p_item, v_pub.concept_id, p_mode, v_had_sched,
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
   delete from traps.last_attempt_undo where student_id = v_student;
  end if;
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
   ) s),'[]'::jsonb),
  'optionShares', traps.version_option_shares(p_version),
  'findings', traps.version_findings(p_version),
  'saved', exists(select 1 from traps.saved_items si where si.student_id = v_student and si.item_id = p_item),
  'note', (select qn.note from traps.question_notes qn where qn.student_id = v_student and qn.item_id = p_item)
 );
end
$$;

-- 5. Extend main's traps.mock_review (from 202612200210_offline_and_recovery.sql) to include
--    saved status from traps.saved_items and the student's personal note alongside versionId.
create or replace function traps.mock_review(p_session_id uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare v_session traps.mock_sessions;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 select * into v_session from traps.mock_sessions ms
 where ms.id = p_session_id and ms.student_id = gate.actor();
 if not found or v_session.submitted_at is null then
  raise exception 'mock not submitted' using errcode='55000';
 end if;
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

-- 6. Extend main's traps.export_my_data() (from 202612200100_adaptive_study_planner.sql)
--    to include personal question notes.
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
   select jsonb_agg(
    jsonb_build_object(
     'itemId', qn.item_id,
     'note', qn.note,
     'createdAt', qn.created_at,
     'updatedAt', qn.updated_at
    ) order by qn.updated_at desc, qn.item_id
   )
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
    'onboardingStartedAt', p.onboarding_started_at,
    'onboardingCompletedAt', p.onboarding_completed_at,
    'onboardingSkippedAt', p.onboarding_skipped_at
   )
   from traps.prefs p where p.student_id = v_student
  ), 'null'::jsonb)
 );
end;
$$;

-- 7. Extend main's traps.delete_my_data() (from 202612200210_offline_and_recovery.sql)
--    to also delete personal question notes (and saved bookmarks).
create or replace function traps.delete_my_data() returns void
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
begin
 if gate.role_of() is distinct from 'student' then
  raise exception 'not permitted' using errcode = '42501';
 end if;
 delete from traps.question_notes where student_id = gate.actor();
 delete from traps.saved_items where student_id = gate.actor();
 delete from traps.question_issues where student_id = gate.actor();
 delete from traps.push_subscriptions where student_id = gate.actor();
 delete from traps.last_attempt_undo where student_id = gate.actor();
 delete from traps.item_deferrals where student_id = gate.actor();
 delete from traps.item_schedule where student_id = gate.actor();
 delete from traps.diagnostics where student_id = gate.actor();
 delete from traps.attempts where student_id = gate.actor();
 delete from traps.entries where student_id = gate.actor();
 delete from traps.gt_logs where student_id = gate.actor();
 delete from traps.student_concepts where student_id = gate.actor();
 delete from traps.prefs where student_id = gate.actor();
end;
$$;

commit;
