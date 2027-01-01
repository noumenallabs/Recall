-- Add non-rescheduling cram grading mode, configurable Due soon windows (3/7/14 days),
-- and daily review ordering preferences (new_review_mix and review_sort_order).
begin;

-- 1. Allow 'cram' mode in traps.attempts.
alter table traps.attempts drop constraint attempts_mode_check;
alter table traps.attempts add constraint attempts_mode_check
  check (mode in ('practice', 'retest', 'hunt', 'daily', 'diagnostic', 'recheck', 'cram'));

-- 2. Add review order preferences to traps.prefs (defaults preserve existing behavior).
alter table traps.prefs
  add column if not exists new_review_mix text not null default 'due_first'
    check (new_review_mix in ('due_first', 'new_first', 'interleave')),
  add column if not exists review_sort_order text not null default 'due_date'
    check (review_sort_order in ('due_date', 'shortest_interval', 'most_lapsed', 'most_overdue'));

-- 3. Add cram flag and review-ahead due_days window to traps.custom_runs.
alter table traps.custom_runs
  add column if not exists cram boolean not null default false,
  add column if not exists due_days smallint not null default 7
    check (due_days in (3, 7, 14));

-- 4. Update traps._grade_answer to accept 'cram' mode without mutating item_schedule,
--    triggering leech suspension, clearing concepts, or writing undo state.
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
  out o_leech jsonb,
  out o_inserted boolean
) returns record
language plpgsql set search_path=pg_catalog,gate,traps as $$
declare
  v_pub traps.published; v_attempt traps.attempts; v_diag traps.diagnostics;
  v_choices int[]; v_key int[]; v_correct boolean; v_cleared boolean; v_due date;
  v_prev_sched traps.item_schedule; v_had_sched boolean; v_cleared_now boolean := false;
  v_leech jsonb; v_inserted boolean := false;
begin
  if p_version is null then raise exception 'question version required' using errcode='55000'; end if;
  select * into v_pub from traps.published p where p.item_id=p_item and p.kind='question' for share;
  if not found then raise exception 'item not available' using errcode='55000'; end if;
  if v_pub.version_id<>p_version then raise exception 'question version changed' using errcode='55000'; end if;

  if p_mode is null or p_mode not in ('practice','retest','hunt','daily','diagnostic','recheck','cram') then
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
    v_inserted := false;
  else
    if (select count(*) from traps.attempts a where a.student_id=p_student
        and a.created_at>clock_timestamp()-interval '1 day')>=3000 then
      raise exception 'too many attempts today' using errcode='55000';
    end if;

    v_correct:=v_choices=v_key;
    insert into traps.attempts(student_id,concept_id,item_id,version_id,chosen,choice_indices,correct,confidence,mode,request_key,elapsed_ms,result_cleared)
      values(p_student,v_pub.concept_id,p_item,p_version,v_choices[1],v_choices,v_correct,p_confidence,p_mode,p_key,case when p_elapsed_ms is not null then least(600000,p_elapsed_ms) end,false)
      returning * into v_attempt;
    v_inserted := true;

    if p_mode = 'cram' then
      -- Cram mode: record attempt for immediate feedback and summaries without touching
      -- item_schedule, leech suspensions, concept clearance, or undo state.
      v_leech := null;
      v_due := null;
      select coalesce((select sc.cleared_at is not null from traps.student_concepts sc
        where sc.student_id=p_student and sc.concept_id=v_pub.concept_id),false) into v_cleared;
      update traps.attempts set result_due_on=null, result_cleared=v_cleared where id=v_attempt.id;
    else
      -- Snapshot pre-attempt schedule row before rescheduling.
      select * into v_prev_sched from traps.item_schedule where student_id=p_student and item_id=p_item;
      v_had_sched := found;

      v_leech:=traps.reschedule(p_student,p_item,v_pub.concept_id,v_correct,p_confidence,p_mode not in ('diagnostic','recheck'));
      select s.due_on into v_due from traps.item_schedule s where s.student_id=p_student and s.item_id=p_item;

      if v_diag.id is not null then perform traps.finish_diagnostic_if_exhausted(v_diag); end if;

      if p_mode<>'hunt' and v_correct and p_confidence='sure'
       and exists(select 1 from traps.student_concepts sc where sc.student_id=p_student and sc.concept_id=v_pub.concept_id and sc.cleared_at is null)
       and exists(
        select 1 from traps.attempts a1
        where a1.student_id=p_student and a1.concept_id=v_pub.concept_id
         and a1.mode not in ('hunt','cram') and a1.correct and a1.confidence='sure' and a1.item_id<>p_item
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
  end if;

  o_correct := v_correct;
  o_due_on := v_due;
  o_cleared := v_cleared;
  o_answer_indices := v_key;
  o_concept_id := v_pub.concept_id;
  o_pub_body := v_pub.body;
  o_leech := v_leech;
  o_inserted := v_inserted;
end
$$;

revoke all on function traps._grade_answer(uuid, uuid, uuid, int[], text, text, uuid, int)
  from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

-- 5. Allow 'cram' mode in traps.answer_batch.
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
    if v_mode not in ('practice','retest','hunt','daily','diagnostic','recheck','cram') then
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

-- 6. Extend traps.set_prefs, traps.student_prefs, and traps.study_profile_with_plan
--    with new_review_mix and review_sort_order.
drop function if exists traps.set_prefs(text, boolean, text, text, boolean, text, int, int, int, int, text, boolean, text, text);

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
  p_text_size text default null,
  p_new_review_mix text default null,
  p_review_sort_order text default null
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
    or (p_text_size is not null and p_text_size not in ('s', 'm', 'l'))
    or (p_new_review_mix is not null and p_new_review_mix not in ('due_first', 'new_first', 'interleave'))
    or (p_review_sort_order is not null and p_review_sort_order not in ('due_date', 'shortest_interval', 'most_lapsed', 'most_overdue')) then
    raise exception 'invalid preferences' using errcode = '22023';
  end if;

  v_enabled := case
    when p_reminder is null then false
    else p_reminder_enabled
  end;

  insert into traps.prefs (
    student_id, exam, show_marks, reminder, reminder_tz, reminder_enabled, reminder_channel,
    daily_new_cap, daily_review_cap, desired_retention, leech_threshold, leech_action,
    theme, text_size, new_review_mix, review_sort_order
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
    coalesce(p_text_size, 'm'),
    coalesce(p_new_review_mix, 'due_first'),
    coalesce(p_review_sort_order, 'due_date')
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
    text_size = coalesce(p_text_size, traps.prefs.text_size),
    new_review_mix = coalesce(p_new_review_mix, traps.prefs.new_review_mix),
    review_sort_order = coalesce(p_review_sort_order, traps.prefs.review_sort_order);
end;
$$;

revoke all on function traps.set_prefs(text, boolean, text, text, boolean, text, int, int, int, int, text, boolean, text, text, text, text)
  from public, authenticated, anon;
grant execute on function traps.set_prefs(text, boolean, text, text, boolean, text, int, int, int, int, text, boolean, text, text, text, text)
  to recall_web, recall_student;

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
      'weeklySchedule', to_jsonb(p.weekly_schedule),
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
      'leechAction', p.leech_action,
      'newReviewMix', p.new_review_mix,
      'reviewSortOrder', p.review_sort_order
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
    'weeklySchedule', null,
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
    'leechAction', 'suspend',
    'newReviewMix', 'due_first',
    'reviewSortOrder', 'due_date'
  ));
end;
$$;

revoke all on function traps.study_profile_with_plan(uuid, int, int, int, int)
  from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

-- 7. Update traps.daily_set to honor review_sort_order and new_review_mix, and ignore cram attempts.
create or replace function traps.daily_set(p_extra boolean) returns jsonb
language plpgsql security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
  v_done int;
  v_done_reviews int;
  v_done_new int;
  v_left int;
  v_day date;
  v_start timestamptz;
  v_end timestamptz;
  v_s1 bigint;
  v_s2 bigint;
  v_reserved uuid[];
  v_excluded uuid[];
  v_subject_rank text[];
  v_plan record;
  v_daily_size int;
  v_review_cap int;
  v_review_cap_hit boolean := false;
  v_new_cap_hit boolean := false;
  v_new_review_mix text := 'due_first';
  v_review_sort_order text := 'due_date';
  v_due_items jsonb := '[]'::jsonb;
  v_due int := 0;
  v_need int;
  v_has_open_traps boolean := false;
  v_stage1_items jsonb := '[]'::jsonb;
  v_stage1_count int := 0;
  v_stage2_items jsonb := '[]'::jsonb;
  v_stage2_count int := 0;
  v_stage2_need int;
  v_overflow_need int;
  v_overflow_items jsonb := '[]'::jsonb;
  v_overflow_count int := 0;
  v_all_due jsonb := '[]'::jsonb;
  v_all_fresh jsonb := '[]'::jsonb;
  v_due_total int := 0;
  v_fresh_total int := 0;
  v_combined_items jsonb := '[]'::jsonb;
  v_total_items int := 0;
  v_empty_reason text := null;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  v_day := traps.today();
  v_start := v_day::timestamp at time zone 'Asia/Kolkata';
  v_end := (v_day + 1)::timestamp at time zone 'Asia/Kolkata';

  select
    coalesce(p.new_review_mix, 'due_first'),
    coalesce(p.review_sort_order, 'due_date')
  into v_new_review_mix, v_review_sort_order
  from traps.prefs p
  where p.student_id = v_student;
  if not found then
    v_new_review_mix := 'due_first';
    v_review_sort_order := 'due_date';
  end if;

  select * into v_plan from traps.adaptive_daily_plan(v_student);
  v_daily_size := v_plan.daily_target;

  -- Split today's daily attempts into reviews vs new items using index-backed lookups.
  -- Ignore cram attempts so cram sessions never affect daily caps or review classification.
  select
    count(*)::int,
    count(*) filter (
      where exists (
        select 1 from traps.attempts prev
        where prev.student_id = v_student
          and prev.item_id = a.item_id
          and prev.mode <> 'cram'
          and (prev.created_at < a.created_at or (prev.created_at = a.created_at and prev.id < a.id))
      )
      or (
        coalesce(s.reps, 0) + coalesce(s.lapses, 0) > 1
        and not exists (
          select 1 from traps.attempts later
          where later.student_id = v_student
            and later.item_id = a.item_id
            and later.mode <> 'cram'
            and (later.created_at > a.created_at or (later.created_at = a.created_at and later.id > a.id))
        )
      )
    )::int
  into v_done, v_done_reviews
  from traps.attempts a
  left join traps.item_schedule s
    on s.student_id = v_student and s.item_id = a.item_id
  where a.student_id = v_student and a.mode = 'daily'
    and a.created_at >= v_start and a.created_at < v_end;

  v_done_new := v_done - v_done_reviews;
  v_review_cap_hit := not p_extra
    and v_plan.explicit_review_cap is not null
    and v_done_reviews >= v_plan.explicit_review_cap;
  v_new_cap_hit := not p_extra
    and v_plan.explicit_new_cap is not null
    and v_done_new >= v_plan.explicit_new_cap;

  v_left := case when p_extra then traps.daily_size() else greatest(v_daily_size - v_done, 0) end;
  if v_left = 0 then
    v_empty_reason := case
      when not p_extra and coalesce(v_plan.is_rest_day, false) then 'rest_day'
      when v_review_cap_hit or v_new_cap_hit then 'cap_reached'
      else 'daily_target_done'
    end;
    return jsonb_build_object(
      'items', '[]'::jsonb,
      'due', 0,
      'fresh', 0,
      'doneToday', v_done,
      'doneReviewsToday', v_done_reviews,
      'doneNewToday', v_done_new,
      'size', v_daily_size,
      'extra', p_extra,
      'emptyReason', v_empty_reason
    );
  end if;

  v_s1 := hashtextextended(v_student::text, 1);
  v_s2 := hashtextextended(v_student::text, 2);

  select d.item_ids into v_reserved
  from traps.diagnostics d
  where d.student_id = v_student and d.kind = 'baseline' and d.finished_at is null;
  if v_reserved is null then
    v_reserved := '{}'::uuid[];
  end if;

  v_review_cap := case
    when p_extra then v_left
    when v_plan.explicit_review_cap is not null then least(v_left, greatest(0, v_plan.explicit_review_cap - v_done_reviews))
    when v_plan.has_plan then least(v_left, v_plan.review_target)
    else v_left
  end;

  -- Due-only fast path: pick up to v_review_cap eligible due reviews ordered by review_sort_order.
  if v_review_cap > 0 then
    with due_pick as materialized (
      select p.item_id, p.concept_id,
        case v_review_sort_order
          when 'shortest_interval' then s.interval_days::numeric
          when 'most_lapsed' then -(s.lapses::numeric)
          when 'most_overdue' then -((v_day - s.due_on)::numeric / greatest(s.interval_days, 1)::numeric)
          else 0::numeric
        end as k_num,
        s.due_on as k_date,
        uuid_hash_extended(p.item_id, v_s1) as h1,
        uuid_hash_extended(p.item_id, v_s2) as h2
      from traps.item_schedule s
      join traps.published p on p.item_id = s.item_id and p.kind = 'question'
      join traps.concepts c on c.concept_id = p.concept_id
      where s.student_id = v_student and s.due_on <= v_day
        and not exists (select 1 from traps.item_deferrals def
          where def.student_id = v_student and def.item_id = s.item_id
            and (def.suspended_at is not null or def.buried_until > v_day))
        and not exists (select 1 from traps.attempts a
          where a.student_id = v_student and a.created_at >= v_start and a.created_at < v_end
            and a.mode <> 'cram'
            and a.item_id = s.item_id)
        and not (s.item_id = any(v_reserved))
      order by k_num, k_date, h1, h2, p.item_id
      limit v_review_cap
    )
    select
      coalesce(jsonb_agg(qv.view order by k.k_num, k.k_date, k.h1, k.h2, k.item_id), '[]'::jsonb),
      count(*)::int
    into v_due_items, v_due
    from due_pick k
    join traps.question_views(array(select item_id from due_pick)) qv on qv.item_id = k.item_id;
  end if;

  if v_due = v_left then
    return jsonb_build_object(
      'items', v_due_items,
      'due', v_due,
      'fresh', 0,
      'doneToday', v_done,
      'doneReviewsToday', v_done_reviews,
      'doneNewToday', v_done_new,
      'size', v_daily_size,
      'extra', p_extra,
      'emptyReason', null
    );
  end if;

  v_need := v_left - v_due;
  if not p_extra and v_plan.explicit_new_cap is not null then
    v_need := least(v_need, greatest(0, v_plan.explicit_new_cap - v_done_new));
  end if;

  if v_need > 0 then
    select exists (
      select 1 from traps.student_concepts sc
      where sc.student_id = v_student and sc.cleared_at is null
    ) into v_has_open_traps;

    select coalesce(array_agg(ex.item_id), '{}'::uuid[])
    into v_excluded
    from (
      select s.item_id from traps.item_schedule s where s.student_id = v_student
      union
      select a.item_id from traps.attempts a where a.student_id = v_student and a.mode <> 'cram'
      union
      select def.item_id from traps.item_deferrals def
      where def.student_id = v_student
        and (def.suspended_at is not null or def.buried_until > v_day)
      union
      select u.item_id from unnest(v_reserved) as u(item_id) where u.item_id is not null
    ) ex;

    select coalesce(
      array_agg(sr.subject order by sr.acc, sr.attempts, sr.subject),
      '{}'::text[]
    )
    into v_subject_rank
    from (
      select c.subject,
        coalesce(avg(case when a.correct then 1.0 else 0.0 end), 0.5) as acc,
        count(a.id) as attempts
      from traps.concepts c
      left join traps.attempts a on a.student_id = v_student and a.concept_id = c.concept_id
      group by c.subject
    ) sr;

    if v_has_open_traps then
      with trap_subjects as (
        select distinct sr.subject, sr.r
        from traps.student_concepts sc
        join traps.concepts c on c.concept_id = sc.concept_id
        join unnest(v_subject_rank) with ordinality as sr(subject, r) on sr.subject = c.subject
        where sc.student_id = v_student and sc.cleared_at is null
      ),
      bounded as (
        select t.item_id, t.concept_id, ts.subject, ts.r, t.h1, t.h2
        from trap_subjects ts
        cross join lateral (
          select p.item_id, p.concept_id,
            uuid_hash_extended(p.item_id, v_s1) as h1,
            uuid_hash_extended(p.item_id, v_s2) as h2
          from traps.student_concepts sc
          join traps.concepts c on c.concept_id = sc.concept_id
          join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
          where sc.student_id = v_student
            and sc.cleared_at is null
            and c.subject = ts.subject
            and p.item_id != all(v_excluded)
          order by h1, h2, p.item_id
          limit v_need
        ) t
      ),
      ranked as (
        select b.item_id, b.concept_id,
          row_number() over (partition by b.subject order by b.h1, b.h2, b.item_id)::int * 100 + b.r::int as k2,
          b.h1, b.h2
        from bounded b
      ),
      pick as materialized (
        select r.item_id, r.concept_id, r.k2, r.h1, r.h2
        from ranked r
        order by r.k2, r.h1, r.h2, r.item_id
        limit v_need
      )
      select
        coalesce(jsonb_agg(qv.view order by k.k2, k.h1, k.h2, k.item_id), '[]'::jsonb),
        count(*)::int
      into v_stage1_items, v_stage1_count
      from pick k
      join traps.question_views(array(select item_id from pick)) qv on qv.item_id = k.item_id;
    end if;

    if v_stage1_count < v_need then
      v_stage2_need := v_need - v_stage1_count;

      with bounded as (
        select t.item_id, t.concept_id, sr.subject, sr.r, t.h1, t.h2
        from unnest(v_subject_rank) with ordinality as sr(subject, r)
        cross join lateral (
          select p.item_id, p.concept_id,
            uuid_hash_extended(p.item_id, v_s1) as h1,
            uuid_hash_extended(p.item_id, v_s2) as h2
          from traps.concepts c
          join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
          where c.subject = sr.subject
            and not exists (select 1 from traps.student_concepts sc
              where sc.student_id = v_student and sc.concept_id = c.concept_id and sc.cleared_at is null)
            and p.item_id != all(v_excluded)
          order by h1, h2, p.item_id
          limit v_stage2_need
        ) t
      ),
      ranked as (
        select b.item_id, b.concept_id,
          row_number() over (partition by b.subject order by b.h1, b.h2, b.item_id)::int * 100 + b.r::int as k2,
          b.h1, b.h2
        from bounded b
      ),
      pick as materialized (
        select r.item_id, r.concept_id, r.k2, r.h1, r.h2
        from ranked r
        order by r.k2, r.h1, r.h2, r.item_id
        limit v_stage2_need
      )
      select
        coalesce(jsonb_agg(qv.view order by k.k2, k.h1, k.h2, k.item_id), '[]'::jsonb),
        count(*)::int
      into v_stage2_items, v_stage2_count
      from pick k
      join traps.question_views(array(select item_id from pick)) qv on qv.item_id = k.item_id;
    end if;
  end if;

  -- Overflow due reviews: use the same review_sort_order as due_pick.
  v_overflow_need := v_left - v_due - v_stage1_count - v_stage2_count;
  if v_overflow_need > 0
     and (p_extra or v_plan.explicit_review_cap is null)
     and v_review_cap < v_left
     and v_due = v_review_cap then
    with due_overflow as materialized (
      select p.item_id, p.concept_id,
        case v_review_sort_order
          when 'shortest_interval' then s.interval_days::numeric
          when 'most_lapsed' then -(s.lapses::numeric)
          when 'most_overdue' then -((v_day - s.due_on)::numeric / greatest(s.interval_days, 1)::numeric)
          else 0::numeric
        end as k_num,
        s.due_on as k_date,
        uuid_hash_extended(p.item_id, v_s1) as h1,
        uuid_hash_extended(p.item_id, v_s2) as h2
      from traps.item_schedule s
      join traps.published p on p.item_id = s.item_id and p.kind = 'question'
      join traps.concepts c on c.concept_id = p.concept_id
      where s.student_id = v_student and s.due_on <= v_day
        and not exists (select 1 from traps.item_deferrals def
          where def.student_id = v_student and def.item_id = s.item_id
            and (def.suspended_at is not null or def.buried_until > v_day))
        and not exists (select 1 from traps.attempts a
          where a.student_id = v_student and a.created_at >= v_start and a.created_at < v_end
            and a.mode <> 'cram'
            and a.item_id = s.item_id)
        and not (s.item_id = any(v_reserved))
      order by k_num, k_date, h1, h2, p.item_id
      offset v_review_cap
      limit v_overflow_need
    )
    select
      coalesce(jsonb_agg(qv.view order by k.k_num, k.k_date, k.h1, k.h2, k.item_id), '[]'::jsonb),
      count(*)::int
    into v_overflow_items, v_overflow_count
    from due_overflow k
    join traps.question_views(array(select item_id from due_overflow)) qv on qv.item_id = k.item_id;
  end if;

  v_due_total := v_due + v_overflow_count;
  v_fresh_total := v_stage1_count + v_stage2_count;
  v_total_items := v_due_total + v_fresh_total;
  if v_total_items = 0 then
    v_empty_reason := case
      when v_review_cap_hit or v_new_cap_hit then 'cap_reached'
      else 'no_items_available'
    end;
  end if;

  v_all_due := v_due_items || v_overflow_items;
  v_all_fresh := v_stage1_items || v_stage2_items;

  if v_new_review_mix = 'new_first' then
    v_combined_items := v_all_fresh || v_all_due;
  elsif v_new_review_mix = 'interleave' and v_due_total > 0 and v_fresh_total > 0 then
    select coalesce(jsonb_agg(e.val order by e.pos, e.pool_rank, e.ord), '[]'::jsonb)
    into v_combined_items
    from (
      select val, ((ord - 0.5)::numeric / v_due_total::numeric) as pos, 0 as pool_rank, ord
      from jsonb_array_elements(v_all_due) with ordinality as d(val, ord)
      union all
      select val, ((ord - 0.5)::numeric / v_fresh_total::numeric) as pos, 1 as pool_rank, ord
      from jsonb_array_elements(v_all_fresh) with ordinality as f(val, ord)
    ) e;
  else
    v_combined_items := v_all_due || v_all_fresh;
  end if;

  return jsonb_build_object(
    'items', v_combined_items,
    'due', v_due_total,
    'fresh', v_fresh_total,
    'doneToday', v_done,
    'doneReviewsToday', v_done_reviews,
    'doneNewToday', v_done_new,
    'size', v_daily_size,
    'extra', p_extra,
    'emptyReason', v_empty_reason
  );
end;
$$;

-- 8. Extend bank_pool_flags, bank_pool, bank_pool_source_counts, and bank_page with p_due_days (3/7/14, default 7).
--    Drop replaced signatures first so traps keeps zero stale overloads.
drop function if exists traps.bank_pool(uuid, text[], text, text[], text, text[]);
drop function if exists traps.bank_pool_flags(uuid, text[], text, text);
drop function if exists traps.bank_pool_source_counts(text[], text, text, text[]);
drop function if exists traps.bank_page(text[], text, text[], text, text, text, uuid, int, text[]);

create function traps.bank_pool_flags(
  p_student uuid,
  p_subjects text[],
  p_concept text,
  p_difficulty text,
  p_due_days int default 7
) returns table(
  item_id uuid, version_id uuid, concept_id text, subject text, held boolean,
  is_unseen boolean, is_wrong boolean, is_guessed_right boolean, is_confident_miss boolean,
  is_due_week boolean, is_saved boolean, is_noted boolean
)
language sql stable as $$
  with latest as (
    select distinct on (a.item_id)
      a.item_id,
      a.created_at,
      a.correct,
      a.confidence
    from traps.attempts a
    where a.student_id = p_student
    order by a.item_id, a.created_at desc, a.id desc
  ),
  attempt_max as (
    select
      a.item_id,
      max(a.created_at) filter (where not a.correct and a.confidence = 'sure') as max_confident_miss_at,
      max(a.created_at) filter (where a.correct) as max_correct_at
    from traps.attempts a
    where a.student_id = p_student
    group by a.item_id
  ),
  holds as (
    select distinct u.item_id
    from traps.diagnostics dg, unnest(dg.item_ids) u(item_id)
    where dg.student_id = p_student and dg.finished_at is null
  )
  select p.item_id, p.version_id, p.concept_id, c.subject,
    h.item_id is not null,
    (l.item_id is null or (greatest(ar.reset_at, sr.reset_at) is not null and l.created_at < greatest(ar.reset_at, sr.reset_at))),
    (l.item_id is not null and (greatest(ar.reset_at, sr.reset_at) is null or l.created_at >= greatest(ar.reset_at, sr.reset_at)) and not l.correct),
    coalesce(l.item_id is not null and (greatest(ar.reset_at, sr.reset_at) is null or l.created_at >= greatest(ar.reset_at, sr.reset_at)) and l.correct and l.confidence = 'guess', false),
    coalesce(not l.correct and am.max_confident_miss_at > coalesce(am.max_correct_at, '-infinity'::timestamptz), false),
    s.due_on is not null and s.due_on <= traps.today() + coalesce(p_due_days, 7),
    sv.item_id is not null,
    qn.item_id is not null
  from traps.published p
  join traps.concepts c on c.concept_id = p.concept_id
  left join traps.qbank_resets ar on ar.student_id = p_student and ar.subject = ''
  left join traps.qbank_resets sr on sr.student_id = p_student and sr.subject = c.subject
  left join holds h on h.item_id = p.item_id
  left join latest l on l.item_id = p.item_id
  left join attempt_max am on am.item_id = p.item_id
  left join traps.item_schedule s on s.student_id = p_student and s.item_id = p.item_id
  left join traps.saved_items sv on sv.student_id = p_student and sv.item_id = p.item_id
  left join traps.question_notes qn on qn.student_id = p_student and qn.item_id = p.item_id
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

revoke all on function traps.bank_pool_flags(uuid, text[], text, text, int)
  from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

create function traps.bank_pool(
  p_student uuid,
  p_subjects text[],
  p_concept text,
  p_sources text[],
  p_difficulty text,
  p_saved_tags text[] default null,
  p_due_days int default 7
) returns table(item_id uuid, version_id uuid, concept_id text, subject text)
language sql stable as $$
  select f.item_id, f.version_id, f.concept_id, f.subject
  from traps.bank_pool_flags(p_student, p_subjects, p_concept, p_difficulty, p_due_days) f
  where not f.held
    and (
      p_sources is null or cardinality(p_sources) = 0
      or 'all' = any(p_sources)
      or ('unseen' = any(p_sources) and f.is_unseen)
      or ('wrong' = any(p_sources) and f.is_wrong)
      or ('guessed_right' = any(p_sources) and f.is_guessed_right)
      or ('confident_miss' = any(p_sources) and f.is_confident_miss)
      or ('due_week' = any(p_sources) and f.is_due_week)
      or ('saved' = any(p_sources) and f.is_saved and (
        p_saved_tags is null or cardinality(p_saved_tags) = 0
        or ('untagged' = any(p_saved_tags) and not exists (
          select 1 from traps.saved_item_tags sit
          where sit.student_id = p_student and sit.item_id = f.item_id
        ))
        or exists (
          select 1 from traps.saved_item_tags sit
          where sit.student_id = p_student and sit.item_id = f.item_id
            and sit.tag_key = any(p_saved_tags)
        )
      ))
      or ('noted' = any(p_sources) and f.is_noted)
    )
$$;

revoke all on function traps.bank_pool(uuid, text[], text, text[], text, text[], int)
  from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

create or replace function traps.bank_pool_source_counts(
  p_subjects text[] default null,
  p_concept text default null,
  p_difficulty text default 'any',
  p_saved_tags text[] default null,
  p_due_days int default 7
) returns jsonb
language plpgsql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
  v_due_days int;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_due_days := coalesce(p_due_days, 7);
  if v_due_days not in (3, 7, 14) then
    raise exception 'invalid due window' using errcode = '22023';
  end if;
  perform traps.bank_check_scope(p_concept, null, p_difficulty);
  perform traps.bank_check_saved_tags(p_saved_tags);
  v_student := gate.actor();
  return (
    select jsonb_build_object(
      'unseen', count(*) filter (where f.is_unseen)::int,
      'wrong', count(*) filter (where f.is_wrong)::int,
      'guessed_right', count(*) filter (where f.is_guessed_right)::int,
      'confident_miss', count(*) filter (where f.is_confident_miss)::int,
      'due_week', count(*) filter (where f.is_due_week)::int,
      'saved', count(*) filter (where f.is_saved and (
        p_saved_tags is null or cardinality(p_saved_tags) = 0
        or ('untagged' = any(p_saved_tags) and not exists (
          select 1 from traps.saved_item_tags sit
          where sit.student_id = v_student and sit.item_id = f.item_id
        ))
        or exists (
          select 1 from traps.saved_item_tags sit
          where sit.student_id = v_student and sit.item_id = f.item_id
            and sit.tag_key = any(p_saved_tags)
        )
      ))::int,
      'noted', count(*) filter (where f.is_noted)::int,
      'all', count(*)::int
    )
    from traps.bank_pool_flags(v_student, p_subjects, p_concept, p_difficulty, v_due_days) f
    where not f.held
  );
end;
$$;

revoke all on function traps.bank_pool_source_counts(text[], text, text, text[], int)
  from public, authenticated, anon;
grant execute on function traps.bank_pool_source_counts(text[], text, text, text[], int)
  to recall_web, recall_student;

create or replace function traps.bank_page(
  p_subjects text[] default null,
  p_concept text default null,
  p_sources text[] default array['all'],
  p_difficulty text default 'any',
  p_seed text default null,
  p_after_hash text default null,
  p_after_id uuid default null,
  p_limit int default 10,
  p_saved_tags text[] default null,
  p_due_days int default 7
) returns jsonb
language plpgsql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
  v_due_days int;
  v_items jsonb;
  v_remaining int;
  v_next_cursor text;
  v_count int;
  v_held int := 0;
  v_s1 bigint;
  v_s2 bigint;
  v_a1 bigint;
  v_a2 bigint;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_seed is null or p_seed !~ '^[0-9a-f]{32}$' then
    raise exception 'invalid seed' using errcode = '22023';
  end if;
  if (p_after_hash is null) <> (p_after_id is null) then
    raise exception 'invalid position' using errcode = '22023';
  end if;
  if p_after_hash is not null and p_after_hash !~ '^[0-9a-f]{32}$' then
    raise exception 'invalid position' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 10 then
    raise exception 'invalid page size' using errcode = '22023';
  end if;
  v_due_days := coalesce(p_due_days, 7);
  if v_due_days not in (3, 7, 14) then
    raise exception 'invalid due window' using errcode = '22023';
  end if;
  perform traps.bank_check_scope(p_concept, p_sources, p_difficulty);
  perform traps.bank_check_saved_tags(p_saved_tags);

  v_student := gate.actor();

  v_s1 := hashtextextended(p_seed, 1);
  v_s2 := hashtextextended(p_seed, 2);
  if p_after_hash is not null then
    v_a1 := traps.bank_hex_key(substr(p_after_hash, 1, 16));
    v_a2 := traps.bank_hex_key(substr(p_after_hash, 17, 16));
  end if;

  with after_pos as (
    select k.item_id, k.k1, k.k2
    from (
      select bp.item_id,
        uuid_hash_extended(bp.item_id, v_s1) as k1,
        uuid_hash_extended(bp.item_id, v_s2) as k2
      from traps.bank_pool(v_student, p_subjects, p_concept, p_sources, p_difficulty, p_saved_tags, v_due_days) bp
    ) k
    where p_after_hash is null or (k.k1, k.k2, k.item_id) > (v_a1, v_a2, p_after_id)
  ),
  page_rows as materialized (
    select a.item_id, a.k1, a.k2,
      traps.bank_key_hex(a.k1) || traps.bank_key_hex(a.k2) as h
    from after_pos a
    order by a.k1, a.k2, a.item_id
    limit p_limit
  )
  select
    coalesce((
      select jsonb_agg(
        qv.view || jsonb_build_object('posHash', pr.h)
        order by pr.k1, pr.k2, pr.item_id
      )
      from page_rows pr
      join traps.question_views(array(select item_id from page_rows)) qv on qv.item_id = pr.item_id
    ), '[]'::jsonb),
    (select count(*)::int from after_pos),
    (select pr.h || '.' || pr.item_id::text from page_rows pr order by pr.k1 desc, pr.k2 desc, pr.item_id desc limit 1)
  into v_items, v_remaining, v_next_cursor;

  v_count := jsonb_array_length(v_items);

  if v_remaining = 0 then
    select count(*)::int into v_held
    from traps.bank_pool_flags(v_student, p_subjects, p_concept, p_difficulty, v_due_days) f
    where f.held;
  end if;

  return jsonb_build_object(
    'seed', p_seed,
    'items', v_items,
    'remainingFromPosition', v_remaining,
    'nextCursor', v_next_cursor,
    'hasMore', v_remaining > v_count,
    'heldInScope', v_held
  );
end;
$$;

revoke all on function traps.bank_page(text[], text, text[], text, text, text, uuid, int, text[], int)
  from public, authenticated, anon;
grant execute on function traps.bank_page(text[], text, text[], text, text, text, uuid, int, text[], int)
  to recall_web, recall_student;

-- 9. Extend custom_runs RPCs with cram and dueDays.
drop function if exists traps.create_custom_run(text[], text[], text, int, text, text[]);

create or replace function traps.create_custom_run(
  p_subjects text[] default null,
  p_sources text[] default array['all'],
  p_difficulty text default 'any',
  p_checkpoint_size int default 20,
  p_seed text default null,
  p_saved_tags text[] default null,
  p_cram boolean default false,
  p_due_days int default 7
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_seed text;
  v_subjects text[];
  v_sources text[];
  v_saved_tags text[];
  v_cram boolean;
  v_due_days int;
  v_row traps.custom_runs;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();

  if p_seed is null then
    v_seed := md5(gen_random_uuid()::text || ':' || clock_timestamp()::text);
  elsif p_seed !~ '^[0-9a-f]{32}$' then
    raise exception 'invalid run seed' using errcode = '22023';
  else
    v_seed := p_seed;
  end if;

  if p_subjects is not null and cardinality(p_subjects) > 0 then
    if cardinality(p_subjects) > 50 or exists (
      select 1 from unnest(p_subjects) s where s is null or btrim(s) = '' or char_length(s) > 80
    ) then
      raise exception 'invalid subjects' using errcode = '22023';
    end if;
    select array_agg(distinct btrim(s) order by btrim(s)) into v_subjects from unnest(p_subjects) s;
  else
    v_subjects := null;
  end if;

  if p_sources is null or cardinality(p_sources) = 0 or exists (
    select 1 from unnest(p_sources) s
    where s is null or s not in ('unseen', 'wrong', 'guessed_right', 'confident_miss', 'due_week', 'saved', 'noted', 'all')
  ) then
    raise exception 'invalid sources' using errcode = '22023';
  end if;
  select array_agg(distinct s) into v_sources from unnest(p_sources) s;

  if p_difficulty is null or p_difficulty not in ('any', 'easy', 'medium', 'hard') then
    raise exception 'invalid difficulty' using errcode = '22023';
  end if;

  if p_checkpoint_size is null or p_checkpoint_size not in (10, 20, 50) then
    raise exception 'invalid checkpoint size' using errcode = '22023';
  end if;

  if p_saved_tags is not null and cardinality(p_saved_tags) > 0 then
    perform traps.bank_check_saved_tags(p_saved_tags);
    select array_agg(distinct k order by k) into v_saved_tags from unnest(p_saved_tags) k;
  else
    v_saved_tags := null;
  end if;

  v_cram := coalesce(p_cram, false);
  v_due_days := coalesce(p_due_days, 7);
  if v_due_days not in (3, 7, 14) then
    raise exception 'invalid due window' using errcode = '22023';
  end if;

  insert into traps.custom_runs (
    student_id, seed, subjects, sources, difficulty, checkpoint_size, saved_tags, cram, due_days
  ) values (
    v_student, v_seed, v_subjects, v_sources, p_difficulty, p_checkpoint_size, v_saved_tags, v_cram, v_due_days::smallint
  )
  returning * into v_row;

  return jsonb_build_object(
    'runId', v_row.id,
    'seed', v_row.seed,
    'subjects', to_jsonb(v_row.subjects),
    'sources', to_jsonb(v_row.sources),
    'savedTags', to_jsonb(v_row.saved_tags),
    'difficulty', v_row.difficulty,
    'checkpointSize', v_row.checkpoint_size,
    'cram', v_row.cram,
    'dueDays', v_row.due_days,
    'resumeHash', v_row.resume_hash,
    'resumeItemId', v_row.resume_item_id,
    'answeredCount', v_row.answered_count,
    'correctCount', v_row.correct_count,
    'status', v_row.status,
    'createdAt', v_row.created_at,
    'updatedAt', v_row.updated_at,
    'completedAt', v_row.completed_at
  );
end;
$$;

revoke all on function traps.create_custom_run(text[], text[], text, int, text, text[], boolean, int)
  from public, authenticated, anon;
grant execute on function traps.create_custom_run(text[], text[], text, int, text, text[], boolean, int)
  to recall_web, recall_student;

create or replace function traps.get_custom_run(p_run_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_row traps.custom_runs;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_run_id is null then
    raise exception 'invalid run id' using errcode = '22023';
  end if;
  v_student := gate.actor();

  select * into v_row
  from traps.custom_runs
  where id = p_run_id
    and student_id = v_student
    and dismissed_at is null;

  if v_row.id is null then
    return null;
  end if;

  return jsonb_build_object(
    'runId', v_row.id,
    'seed', v_row.seed,
    'subjects', to_jsonb(v_row.subjects),
    'sources', to_jsonb(v_row.sources),
    'savedTags', to_jsonb(v_row.saved_tags),
    'difficulty', v_row.difficulty,
    'checkpointSize', v_row.checkpoint_size,
    'cram', v_row.cram,
    'dueDays', v_row.due_days,
    'resumeHash', v_row.resume_hash,
    'resumeItemId', v_row.resume_item_id,
    'answeredCount', v_row.answered_count,
    'correctCount', v_row.correct_count,
    'status', v_row.status,
    'createdAt', v_row.created_at,
    'updatedAt', v_row.updated_at,
    'completedAt', v_row.completed_at
  );
end;
$$;

create or replace function traps.recent_custom_runs(p_limit int default 5) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_limit int;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  v_limit := least(greatest(coalesce(p_limit, 5), 1), 20);

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'runId', r.id,
        'seed', r.seed,
        'subjects', to_jsonb(r.subjects),
        'sources', to_jsonb(r.sources),
        'savedTags', to_jsonb(r.saved_tags),
        'difficulty', r.difficulty,
        'checkpointSize', r.checkpoint_size,
        'cram', r.cram,
        'dueDays', r.due_days,
        'resumeHash', r.resume_hash,
        'resumeItemId', r.resume_item_id,
        'answeredCount', r.answered_count,
        'correctCount', r.correct_count,
        'status', r.status,
        'createdAt', r.created_at,
        'updatedAt', r.updated_at,
        'completedAt', r.completed_at
      )
      order by r.updated_at desc, r.id desc
    )
    from (
      select *
      from traps.custom_runs
      where student_id = v_student
        and dismissed_at is null
      order by updated_at desc, id desc
      limit v_limit
    ) r
  ), '[]'::jsonb);
end;
$$;

create or replace function traps.update_custom_run(
  p_run_id uuid,
  p_resume_hash text default null,
  p_resume_item_id uuid default null,
  p_answered_count int default 0,
  p_correct_count int default 0,
  p_status text default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_row traps.custom_runs;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_run_id is null then
    raise exception 'invalid run id' using errcode = '22023';
  end if;
  if (p_resume_hash is null) <> (p_resume_item_id is null) then
    raise exception 'invalid resume cursor' using errcode = '22023';
  end if;
  if p_resume_hash is not null and p_resume_hash !~ '^[0-9a-f]{32}$' then
    raise exception 'invalid resume cursor' using errcode = '22023';
  end if;
  if p_answered_count is null or p_correct_count is null
     or p_answered_count < 0 or p_correct_count < 0 or p_correct_count > p_answered_count then
    raise exception 'invalid run counters' using errcode = '22023';
  end if;
  if p_status is not null and p_status not in ('active', 'completed') then
    raise exception 'invalid run status' using errcode = '22023';
  end if;

  v_student := gate.actor();

  update traps.custom_runs
  set resume_hash = p_resume_hash,
      resume_item_id = p_resume_item_id,
      answered_count = p_answered_count,
      correct_count = p_correct_count,
      status = case when status = 'completed' or p_status = 'completed' then 'completed' else 'active' end,
      completed_at = case
        when completed_at is not null then completed_at
        when p_status = 'completed' then clock_timestamp()
        else null
      end,
      updated_at = clock_timestamp()
  where id = p_run_id
    and student_id = v_student
    and dismissed_at is null
  returning * into v_row;

  if v_row.id is null then
    raise exception 'custom run not found' using errcode = '55000';
  end if;

  return jsonb_build_object(
    'runId', v_row.id,
    'seed', v_row.seed,
    'subjects', to_jsonb(v_row.subjects),
    'sources', to_jsonb(v_row.sources),
    'savedTags', to_jsonb(v_row.saved_tags),
    'difficulty', v_row.difficulty,
    'checkpointSize', v_row.checkpoint_size,
    'cram', v_row.cram,
    'dueDays', v_row.due_days,
    'resumeHash', v_row.resume_hash,
    'resumeItemId', v_row.resume_item_id,
    'answeredCount', v_row.answered_count,
    'correctCount', v_row.correct_count,
    'status', v_row.status,
    'createdAt', v_row.created_at,
    'updatedAt', v_row.updated_at,
    'completedAt', v_row.completed_at
  );
end;
$$;

commit;
