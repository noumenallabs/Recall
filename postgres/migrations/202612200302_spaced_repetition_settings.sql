begin;

-- Global daily caps, desired retention, and automatic leech handling.
-- Additive migration on top of 202612200210_offline_and_recovery.sql.

-- 1. Extend traps.prefs with nullable daily caps, desired retention, and leech rules
alter table traps.prefs
  add column if not exists daily_new_cap smallint
    check (daily_new_cap is null or daily_new_cap between 0 and 200),
  add column if not exists daily_review_cap smallint
    check (daily_review_cap is null or daily_review_cap between 1 and 500),
  add column if not exists desired_retention smallint not null default 90
    check (desired_retention between 75 and 95),
  add column if not exists leech_threshold smallint not null default 8
    check (leech_threshold between 2 and 20),
  add column if not exists leech_action text not null default 'suspend'
    check (leech_action in ('warn', 'suspend', 'off'));

-- 2. Track suspension reason on traps.item_deferrals and auto-leech undo flag on traps.last_attempt_undo
alter table traps.item_deferrals
  add column if not exists suspend_reason text
    check (suspend_reason is null or suspend_reason in ('manual', 'leech'));

alter table traps.last_attempt_undo
  add column if not exists leech_suspended_by_attempt boolean not null default false;

-- 3. Update traps.next_interval to scale intervals by desired retention relative to 90% baseline
--    while keeping the 180-day ceiling and exact 90% baseline arithmetic.
drop function if exists traps.next_interval(traps.item_schedule, boolean, text, date);

create or replace function traps.next_interval(
  p_row traps.item_schedule,
  p_correct boolean,
  p_confidence text,
  p_today date default traps.today(),
  p_desired_retention int default 90
)
returns table(interval_days int, due_on date, reps int, lapses int, same_day boolean)
language plpgsql immutable set search_path = pg_catalog, gate, traps as $$
declare
  v_interval int;
  v_base int;
  v_ret int;
  v_r double precision;
  v_scale double precision;
begin
  if p_row.student_id is not null
     and p_correct
     and p_confidence is distinct from 'guess'
     and (p_row.last_at at time zone 'Asia/Kolkata')::date = p_today then
    return query select
      p_row.interval_days,
      p_row.due_on,
      p_row.reps,
      p_row.lapses,
      true;
    return;
  end if;

  v_ret := least(greatest(coalesce(p_desired_retention, 90), 75), 95);

  if not p_correct or p_confidence = 'guess' then
    v_interval := 1;
  elsif p_row.student_id is null or p_row.reps = 0 then
    v_base := case when p_confidence = 'sure' then 3 else 2 end;
    if v_ret = 90 then
      v_interval := v_base;
    else
      v_r := v_ret::double precision / 100.0;
      v_scale := (power(v_r, -2.0) - 1.0) / (power(0.9::double precision, -2.0) - 1.0);
      v_interval := greatest(1, round(v_base * v_scale)::int);
    end if;
  else
    v_base := greatest(
      p_row.interval_days + 1,
      ceil(p_row.interval_days * case when p_confidence = 'sure' then 2.5 else 1.5 end)::int
    );
    if v_ret = 90 then
      v_interval := v_base;
    else
      v_r := v_ret::double precision / 100.0;
      v_scale := (power(v_r, -2.0) - 1.0) / (power(0.9::double precision, -2.0) - 1.0);
      v_interval := greatest(1, round(v_base * v_scale)::int);
    end if;
  end if;

  v_interval := least(v_interval, 180);

  return query select
    v_interval,
    (p_today + v_interval)::date,
    case when p_correct and p_confidence is distinct from 'guess' then coalesce(p_row.reps, 0) + 1 else 0 end,
    coalesce(p_row.lapses, 0) + case when p_correct then 0 else 1 end,
    false;
end;
$$;

-- 4. Update traps.reschedule to use desired_retention and evaluate leech rules on failed reviews
drop function if exists traps.reschedule(uuid, uuid, text, boolean, text);

create or replace function traps.reschedule(
  p_student uuid,
  p_item uuid,
  p_concept text,
  p_correct boolean,
  p_confidence text,
  p_allow_leech boolean default true
)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_row traps.item_schedule;
  v_next record;
  v_ret int := 90;
  v_threshold int := 8;
  v_action text := 'suspend';
  v_now timestamptz;
  v_leech jsonb := null;
begin
  select
    coalesce(p.desired_retention, 90),
    coalesce(p.leech_threshold, 8),
    coalesce(p.leech_action, 'suspend')
  into v_ret, v_threshold, v_action
  from traps.prefs p
  where p.student_id = p_student;

  v_ret := coalesce(v_ret, 90);
  v_threshold := coalesce(v_threshold, 8);
  v_action := coalesce(v_action, 'suspend');

  select * into v_row
  from traps.item_schedule
  where student_id = p_student and item_id = p_item
  for update;

  select * into v_next
  from traps.next_interval(v_row, p_correct, p_confidence, traps.today(), v_ret);

  if v_next.same_day then
    return null;
  end if;

  v_now := clock_timestamp();

  insert into traps.item_schedule (student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
  values (p_student, p_item, p_concept, v_next.interval_days, v_next.due_on, v_next.reps, v_next.lapses, v_now)
  on conflict (student_id, item_id) do update set
    interval_days = excluded.interval_days,
    due_on = excluded.due_on,
    reps = excluded.reps,
    lapses = excluded.lapses,
    last_at = excluded.last_at;

  if p_allow_leech and not p_correct and v_action <> 'off' and v_next.lapses >= v_threshold then
    if v_action = 'suspend' then
      insert into traps.item_deferrals (student_id, item_id, suspended_at, suspend_reason, updated_at)
      values (p_student, p_item, v_now, 'leech', v_now)
      on conflict (student_id, item_id) do update set
        suspended_at = coalesce(traps.item_deferrals.suspended_at, excluded.suspended_at),
        suspend_reason = 'leech',
        updated_at = excluded.updated_at;

      v_leech := jsonb_build_object(
        'status', 'suspended',
        'lapses', v_next.lapses,
        'threshold', v_threshold
      );
    elsif v_action = 'warn' then
      v_leech := jsonb_build_object(
        'status', 'warned',
        'lapses', v_next.lapses,
        'threshold', v_threshold
      );
    end if;
  end if;

  return v_leech;
end;
$$;

revoke all on function traps.reschedule(uuid, uuid, text, boolean, text, boolean)
  from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

-- 5. Update traps.preview_intervals and traps.question_view to pass desired_retention
create or replace function traps.preview_intervals(p_item uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_row traps.item_schedule;
  v_today date;
  v_ret int := 90;
  v_sure record;
  v_unsure record;
  v_guess record;
  v_wrong record;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  v_today := traps.today();
  select coalesce(p.desired_retention, 90) into v_ret from traps.prefs p where p.student_id = v_student;
  v_ret := coalesce(v_ret, 90);
  select * into v_row from traps.item_schedule where student_id = v_student and item_id = p_item;
  select * into v_sure from traps.next_interval(v_row, true, 'sure', v_today, v_ret);
  select * into v_unsure from traps.next_interval(v_row, true, 'unsure', v_today, v_ret);
  select * into v_guess from traps.next_interval(v_row, true, 'guess', v_today, v_ret);
  select * into v_wrong from traps.next_interval(v_row, false, 'sure', v_today, v_ret);
  return jsonb_build_object(
    'sure', v_sure.interval_days,
    'unsure', v_unsure.interval_days,
    'guess', v_guess.interval_days,
    'wrong', v_wrong.interval_days,
    'sameDay', v_sure.same_day
  );
end;
$$;

create or replace function traps.question_view(p_item uuid, p_concept text, p_body jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_today date;
  v_ret int := 90;
  v_sched traps.item_schedule;
  v_sure record;
  v_unsure record;
  v_guess record;
  v_wrong record;
  v_preview jsonb := null;
  v_view jsonb;
begin
  v_student := gate.actor();
  if v_student is not null then
    v_today := traps.today();
    select coalesce(p.desired_retention, 90) into v_ret from traps.prefs p where p.student_id = v_student;
    v_ret := coalesce(v_ret, 90);
    select * into v_sched from traps.item_schedule where student_id = v_student and item_id = p_item;
    select * into v_sure from traps.next_interval(v_sched, true, 'sure', v_today, v_ret);
    select * into v_unsure from traps.next_interval(v_sched, true, 'unsure', v_today, v_ret);
    select * into v_guess from traps.next_interval(v_sched, true, 'guess', v_today, v_ret);
    select * into v_wrong from traps.next_interval(v_sched, false, 'sure', v_today, v_ret);
    v_preview := jsonb_build_object(
      'sure', v_sure.interval_days,
      'unsure', v_unsure.interval_days,
      'guess', v_guess.interval_days,
      'wrong', v_wrong.interval_days,
      'sameDay', v_sure.same_day
    );
  end if;
  select jsonb_build_object(
    'itemId', p.item_id, 'versionId', p.version_id, 'conceptId', p.concept_id,
    'title', coalesce(c.title, p.body->>'title'), 'subject', c.subject, 'stem', p.body->>'stem',
    'options', (select jsonb_agg(o.opt->'text' order by o.ord)
      from jsonb_array_elements(p.body->'options') with ordinality as o(opt, ord)),
    'selectionKind', traps.question_selection_kind(p.body),
    'reviewBasis', (select s.basis from gate.status s where s.id = p.item_id),
    'reviewedAt', (select max(r.created_at) from gate.reviews r where r.version_id = p.version_id and r.decision = 'approve'),
    'intervalPreview', v_preview)
  into v_view
  from traps.published p left join traps.concepts c using (concept_id)
  where p.item_id = p_item and p.kind = 'question';
  return v_view;
end;
$$;

-- 6. Update traps.answer and traps.undo_last_attempt to return leech status and undo auto-suspension
create or replace function traps.answer(p_item uuid, p_version uuid, p_choices int[], p_confidence text, p_mode text, p_key uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid; v_pub traps.published; v_attempt traps.attempts; v_diag traps.diagnostics;
  v_choices int[]; v_key int[]; v_correct boolean; v_cleared boolean; v_due date;
  v_prev_sched traps.item_schedule; v_had_sched boolean; v_cleared_now boolean := false;
  v_leech jsonb := null; v_leech_suspended boolean := false;
begin
  if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode = '42501'; end if;
  v_student := gate.actor();
  perform traps.lock_student(v_student);
  if p_version is null then raise exception 'question version required' using errcode = '55000'; end if;
  select * into v_pub from traps.published p where p.item_id = p_item and p.kind = 'question' for share;
  if not found then raise exception 'item not available' using errcode = '55000'; end if;
  if v_pub.version_id <> p_version then raise exception 'question version changed' using errcode = '55000'; end if;

  if p_mode is null or p_mode not in ('practice', 'retest', 'hunt', 'daily', 'diagnostic', 'recheck') then
    raise exception 'invalid mode' using errcode = '22023';
  end if;
  if (p_confidence is null and p_mode <> 'hunt') or (p_confidence is not null and p_confidence not in ('sure', 'unsure', 'guess')) then
    raise exception 'invalid confidence' using errcode = '22023';
  end if;
  v_key := traps.question_answer_indices(v_pub.body);
  if v_key is null then raise exception 'item not available' using errcode = '55000'; end if;
  if coalesce(cardinality(p_choices), 0) not between 1 and 12
     or (traps.question_selection_kind(v_pub.body) = 'single' and cardinality(p_choices) <> 1)
     or exists(select 1 from unnest(p_choices) c(i) where i is null or i < 0 or i >= jsonb_array_length(v_pub.body->'options'))
     or (select count(distinct i) from unnest(p_choices) c(i)) <> cardinality(p_choices) then
    raise exception 'invalid choices' using errcode = '22023';
  end if;
  select array_agg(i order by i) into v_choices from unnest(p_choices) c(i);

  if p_key is not null then
    select * into v_attempt from traps.attempts a where a.student_id = v_student and a.request_key = p_key;
    if v_attempt.id is not null and (v_attempt.item_id is distinct from p_item or v_attempt.version_id is distinct from p_version
       or v_attempt.choice_indices is distinct from v_choices or v_attempt.confidence is distinct from p_confidence
       or v_attempt.mode is distinct from p_mode) then
      raise exception 'request key reused' using errcode = '22023';
    end if;
  end if;

  if v_attempt.id is null then
    if p_mode in ('diagnostic', 'recheck') then
      select * into v_diag from traps.diagnostics d where d.student_id = v_student
        and d.kind = case p_mode when 'diagnostic' then 'baseline' else 'recheck' end and p_item = any(d.item_ids)
      for update;
      if v_diag.id is null then raise exception 'not part of an open diagnostic' using errcode = '55000'; end if;
      select * into v_attempt from traps.attempts a where a.student_id = v_student and a.item_id = p_item
        and a.mode = p_mode and a.created_at >= v_diag.started_at
        order by a.created_at, a.id limit 1;
      if v_attempt.id is null then
        if v_diag.finished_at is not null then raise exception 'not part of an open diagnostic' using errcode = '55000'; end if;
        if v_diag.version_ids[array_position(v_diag.item_ids, p_item)] is distinct from p_version then
          raise exception 'question version changed' using errcode = '55000';
        end if;
      end if;
    elsif p_mode = 'daily' then
      select * into v_attempt from traps.attempts a where a.student_id = v_student and a.item_id = p_item
        and a.mode = 'daily' and (a.created_at at time zone 'Asia/Kolkata')::date = traps.today()
        order by a.created_at, a.id limit 1;
    end if;
  end if;

  if v_attempt.id is not null then
    if v_attempt.version_id is distinct from p_version or v_attempt.choice_indices is distinct from v_choices
       or v_attempt.confidence is distinct from p_confidence then
      raise exception 'answer already saved' using errcode = '55000';
    end if;
    v_correct := v_attempt.correct; v_due := v_attempt.result_due_on; v_cleared := v_attempt.result_cleared;
  else
    if (select count(*) from traps.attempts a where a.student_id = v_student
        and a.created_at > clock_timestamp() - interval '1 day') >= 3000 then
      raise exception 'too many attempts today' using errcode = '55000';
    end if;

    -- Snapshot pre-attempt schedule row before rescheduling.
    select * into v_prev_sched from traps.item_schedule where student_id = v_student and item_id = p_item;
    v_had_sched := found;

    v_correct := v_choices = v_key;
    insert into traps.attempts(student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, request_key, result_cleared)
      values(v_student, v_pub.concept_id, p_item, p_version, v_choices[1], v_choices, v_correct, p_confidence, p_mode, p_key, false)
      returning * into v_attempt;

    v_leech := traps.reschedule(v_student, p_item, v_pub.concept_id, v_correct, p_confidence, p_mode not in ('diagnostic', 'recheck'));
    v_leech_suspended := coalesce((v_leech->>'status') = 'suspended', false);

    select s.due_on into v_due from traps.item_schedule s where s.student_id = v_student and s.item_id = p_item;

    if v_diag.id is not null then perform traps.finish_diagnostic_if_exhausted(v_diag); end if;

    if p_mode <> 'hunt' and v_correct and p_confidence = 'sure'
     and exists(select 1 from traps.student_concepts sc where sc.student_id = v_student and sc.concept_id = v_pub.concept_id and sc.cleared_at is null)
     and exists(
      select 1 from traps.attempts a1
      where a1.student_id = v_student and a1.concept_id = v_pub.concept_id
        and a1.mode <> 'hunt' and a1.correct and a1.confidence = 'sure' and a1.item_id <> p_item
        and a1.created_at <= v_attempt.created_at - interval '7 days'
        and a1.created_at >= coalesce((select max(e.created_at) from traps.entries e
          where e.student_id = v_student and e.concept_id = v_pub.concept_id), '-infinity'::timestamptz)
     ) then
      update traps.student_concepts set cleared_at = clock_timestamp() where student_id = v_student and concept_id = v_pub.concept_id;
      v_cleared_now := true;
    end if;
    select coalesce((select sc.cleared_at is not null from traps.student_concepts sc
      where sc.student_id = v_student and sc.concept_id = v_pub.concept_id), false) into v_cleared;
    update traps.attempts set result_due_on = v_due, result_cleared = v_cleared where id = v_attempt.id;

    -- Record single-step undo snapshot only for daily, practice, and retest modes.
    if p_mode in ('daily', 'practice', 'retest') then
      insert into traps.last_attempt_undo (
        student_id, attempt_id, item_id, concept_id, mode, had_schedule,
        prev_interval_days, prev_due_on, prev_reps, prev_lapses, prev_last_at,
        cleared_by_attempt, leech_suspended_by_attempt, created_at
      ) values (
        v_student, v_attempt.id, p_item, v_pub.concept_id, p_mode, v_had_sched,
        case when v_had_sched then v_prev_sched.interval_days end,
        case when v_had_sched then v_prev_sched.due_on end,
        case when v_had_sched then v_prev_sched.reps end,
        case when v_had_sched then v_prev_sched.lapses end,
        case when v_had_sched then v_prev_sched.last_at end,
        v_cleared_now, v_leech_suspended, clock_timestamp()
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
      delete from traps.last_attempt_undo where student_id = v_student;
    end if;
  end if;

  return jsonb_build_object(
    'versionId', p_version, 'correct', v_correct, 'answerIndex', case when cardinality(v_key) = 1 then v_key[1] end,
    'answerIndices', v_key, 'dueOn', v_due, 'cleared', v_cleared, 'conceptId', v_pub.concept_id,
    'leech', v_leech,
    'options', (select jsonb_agg(jsonb_build_object('text', o.opt->>'text', 'rationale', o.opt->>'rationale') order by o.ord)
      from jsonb_array_elements(v_pub.body->'options') with ordinality as o(opt, ord)),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('label', s.a->>'label', 'url', s.a->>'url') order by s.ord)
      from (
        select a, ord from jsonb_array_elements(
          case when jsonb_typeof(v_pub.body->'anchors') = 'array' then v_pub.body->'anchors' else '[]'::jsonb end
        ) with ordinality x(a, ord)
        where jsonb_typeof(a->'url') = 'string' and a->>'url' like 'https://%' order by ord limit 8
      ) s), '[]'::jsonb),
    'optionShares', traps.version_option_shares(p_version),
    'findings', traps.version_findings(p_version)
  );
end;
$$;

create or replace function traps.undo_last_attempt(
  p_item uuid default null,
  p_mode text default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_undo traps.last_attempt_undo;
  v_attempt traps.attempts;
  v_latest_id bigint;
begin
  if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode = '42501'; end if;
  if p_mode in ('diagnostic', 'recheck') then
    raise exception 'undo not allowed in assessment mode' using errcode = '55000';
  end if;
  if p_mode is not null and p_mode not in ('daily', 'practice', 'retest') then
    raise exception 'invalid mode' using errcode = '22023';
  end if;

  v_student := gate.actor();
  perform traps.lock_student(v_student);

  select * into v_undo from traps.last_attempt_undo where student_id = v_student for update;
  if not found then
    raise exception 'nothing to undo' using errcode = '55000';
  end if;
  if p_item is not null and v_undo.item_id <> p_item then
    raise exception 'nothing to undo' using errcode = '55000';
  end if;
  if p_mode is not null and v_undo.mode <> p_mode then
    raise exception 'nothing to undo' using errcode = '55000';
  end if;

  select max(a.id) into v_latest_id from traps.attempts a where a.student_id = v_student;
  if v_latest_id is distinct from v_undo.attempt_id then
    delete from traps.last_attempt_undo where student_id = v_student;
    raise exception 'nothing to undo' using errcode = '55000';
  end if;

  select * into v_attempt from traps.attempts a where a.id = v_undo.attempt_id and a.student_id = v_student for update;
  if not found then
    delete from traps.last_attempt_undo where student_id = v_student;
    raise exception 'nothing to undo' using errcode = '55000';
  end if;

  -- Restore prior item_schedule row or remove it if this was the first scheduled attempt.
  if v_undo.had_schedule then
    insert into traps.item_schedule (
      student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at
    ) values (
      v_student, v_undo.item_id, v_undo.concept_id,
      v_undo.prev_interval_days, v_undo.prev_due_on, v_undo.prev_reps, v_undo.prev_lapses,
      v_undo.prev_last_at
    )
    on conflict (student_id, item_id) do update set
      interval_days = excluded.interval_days,
      due_on = excluded.due_on,
      reps = excluded.reps,
      lapses = excluded.lapses,
      last_at = excluded.last_at;
  else
    delete from traps.item_schedule where student_id = v_student and item_id = v_undo.item_id;
  end if;

  -- Revert concept clearance if this attempt cleared it.
  if v_undo.cleared_by_attempt then
    update traps.student_concepts
    set cleared_at = null
    where student_id = v_student and concept_id = v_undo.concept_id;
  end if;

  -- Revert automatic leech suspension if this attempt triggered it.
  if v_undo.leech_suspended_by_attempt then
    update traps.item_deferrals
    set suspended_at = null, suspend_reason = null, updated_at = clock_timestamp()
    where student_id = v_student and item_id = v_undo.item_id and suspend_reason = 'leech';

    delete from traps.item_deferrals
    where student_id = v_student and item_id = v_undo.item_id
      and suspended_at is null
      and (buried_until is null or buried_until <= traps.today());
  end if;

  -- Keep live option_shares accurate if this was the student's first non-Hunt attempt for the version.
  if v_attempt.version_id is not null and v_attempt.mode <> 'hunt'
     and not exists (
      select 1 from traps.attempts a
      where a.student_id = v_student and a.version_id = v_attempt.version_id
        and a.mode <> 'hunt' and a.id < v_attempt.id
     ) then
    update traps.option_share_totals
    set attempts = greatest(0, attempts - 1),
        correct_picks = greatest(0, correct_picks - case when v_attempt.correct then 1 else 0 end),
        updated_at = clock_timestamp()
    where version_id = v_attempt.version_id;

    update traps.option_shares
    set picks = greatest(0, picks - 1),
        updated_at = clock_timestamp()
    where version_id = v_attempt.version_id
      and option_index in (select distinct unnest(coalesce(v_attempt.choice_indices, array[v_attempt.chosen])));
  end if;

  delete from traps.last_attempt_undo where student_id = v_student;
  delete from traps.attempts where id = v_attempt.id and student_id = v_student;

  return jsonb_build_object(
    'undone', true,
    'itemId', v_undo.item_id,
    'conceptId', v_undo.concept_id,
    'mode', v_undo.mode
  );
end;
$$;

-- 7. Update suspend_item, unsuspend_item, and suspended_items to expose suspendReason and lapses
create or replace function traps.suspend_item(p_item uuid, p_mode text default 'daily') returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_now timestamptz;
begin
  if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode = '42501'; end if;
  if p_item is null then raise exception 'item required' using errcode = '22023'; end if;
  if p_mode in ('diagnostic', 'recheck') then
    raise exception 'not allowed in assessment mode' using errcode = '55000';
  end if;
  if p_mode is not null and p_mode not in ('daily', 'practice', 'retest', 'hunt') then
    raise exception 'invalid mode' using errcode = '22023';
  end if;

  v_student := gate.actor();
  perform traps.lock_student(v_student);

  if not exists (select 1 from traps.published p where p.item_id = p_item and p.kind = 'question') then
    raise exception 'item not available' using errcode = '55000';
  end if;
  if exists (
    select 1 from traps.diagnostics d
    where d.student_id = v_student and d.finished_at is null and p_item = any(d.item_ids)
  ) then
    raise exception 'not allowed in assessment mode' using errcode = '55000';
  end if;

  v_now := clock_timestamp();
  insert into traps.item_deferrals (student_id, item_id, suspended_at, suspend_reason, updated_at)
  values (v_student, p_item, v_now, 'manual', v_now)
  on conflict (student_id, item_id) do update set
    suspended_at = coalesce(traps.item_deferrals.suspended_at, excluded.suspended_at),
    suspend_reason = coalesce(traps.item_deferrals.suspend_reason, 'manual'),
    updated_at = excluded.updated_at;

  return jsonb_build_object('itemId', p_item, 'suspended', true);
end;
$$;

create or replace function traps.unsuspend_item(p_item uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode = '42501'; end if;
  if p_item is null then raise exception 'item required' using errcode = '22023'; end if;

  v_student := gate.actor();
  perform traps.lock_student(v_student);

  update traps.item_deferrals
  set suspended_at = null, suspend_reason = null, updated_at = clock_timestamp()
  where student_id = v_student and item_id = p_item;

  delete from traps.item_deferrals
  where student_id = v_student and item_id = p_item
    and suspended_at is null
    and (buried_until is null or buried_until <= traps.today());

  return jsonb_build_object('itemId', p_item, 'suspended', false);
end;
$$;

create or replace function traps.suspended_items() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode = '42501'; end if;
  v_student := gate.actor();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'itemId', d.item_id,
      'conceptId', p.concept_id,
      'title', coalesce(c.title, p.body->>'title', p.concept_id),
      'subject', c.subject,
      'stemPreview', left(coalesce(p.body->>'stem', ''), 160),
      'suspendedAt', d.suspended_at,
      'suspendReason', coalesce(d.suspend_reason, 'manual'),
      'lapses', coalesce(s.lapses, 0)
    ) order by d.suspended_at desc, d.item_id)
    from traps.item_deferrals d
    join traps.published p on p.item_id = d.item_id and p.kind = 'question'
    left join traps.concepts c on c.concept_id = p.concept_id
    left join traps.item_schedule s on s.student_id = d.student_id and s.item_id = d.item_id
    where d.student_id = v_student and d.suspended_at is not null
  ), '[]'::jsonb);
end;
$$;

-- 8. Update traps.adaptive_daily_plan and traps.daily_set to honor explicit daily caps
drop function if exists traps.adaptive_daily_plan(uuid);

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

  with pub as (
    select p.item_id
    from traps.published p
    join traps.concepts c on c.concept_id = p.concept_id
    where p.kind = 'question'
  ),
  sched as (
    select s.item_id, s.due_on, s.interval_days
    from traps.item_schedule s
    where s.student_id = p_student
  ),
  attempted as (
    select distinct a.item_id
    from traps.attempts a
    where a.student_id = p_student
  )
  select
    count(*) filter (where s.item_id is not null and s.due_on <= v_today)::int,
    count(*) filter (where s.item_id is null and at.item_id is null)::int,
    count(*) filter (where s.item_id is not null and s.due_on > v_today and s.interval_days < 14)::int,
    count(*) filter (where s.item_id is not null and s.due_on > v_today and s.interval_days >= 14)::int
  into v_due_now, v_total_unseen, v_total_holding, v_total_solid
  from pub p
  left join sched s on s.item_id = p.item_id
  left join attempted at on at.item_id = p.item_id;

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

revoke all on function traps.adaptive_daily_plan(uuid)
  from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

create or replace function traps.daily_set(p_extra boolean) returns jsonb
language plpgsql security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
  v_done int;
  v_left int;
  v_day date;
  v_start timestamptz;
  v_end timestamptz;
  v_s1 bigint;
  v_s2 bigint;
  v_reserved uuid[];
  v_plan record;
  v_daily_size int;
  v_review_cap int;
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
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  v_day := traps.today();
  v_start := v_day::timestamp at time zone 'Asia/Kolkata';
  v_end := (v_day + 1)::timestamp at time zone 'Asia/Kolkata';

  select * into v_plan from traps.adaptive_daily_plan(v_student);
  v_daily_size := v_plan.daily_target;

  select count(*)::int into v_done from traps.attempts a
  where a.student_id = v_student and a.mode = 'daily'
    and a.created_at >= v_start and a.created_at < v_end;

  v_left := case when p_extra then traps.daily_size() else greatest(v_daily_size - v_done, 0) end;
  if v_left = 0 then
    return jsonb_build_object('items', '[]'::jsonb, 'due', 0, 'fresh', 0, 'doneToday', v_done,
      'size', v_daily_size, 'extra', p_extra);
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
    when v_plan.explicit_review_cap is not null then least(v_left, v_plan.explicit_review_cap)
    when v_plan.has_plan then least(v_left, v_plan.review_target)
    else v_left
  end;

  -- Due-only fast path: pick up to v_review_cap eligible due reviews once and reuse them if
  -- fresh items are also needed. Bodies are joined only for the picked due items.
  if v_review_cap > 0 then
    with due_pick as materialized (
      select p.item_id, p.concept_id, s.due_on::text as k1,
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
            and a.item_id = s.item_id)
        and not (s.item_id = any(v_reserved))
      order by k1, h1, h2, p.item_id
      limit v_review_cap
    )
    select
      coalesce(jsonb_agg(traps.question_view(k.item_id, k.concept_id, p.body) order by k.k1, k.h1, k.h2, k.item_id), '[]'::jsonb),
      count(*)::int
    into v_due_items, v_due
    from due_pick k
    join traps.published p on p.item_id = k.item_id;
  end if;

  if v_due = v_left then
    return jsonb_build_object('items', v_due_items, 'due', v_due, 'fresh', 0, 'doneToday', v_done,
      'size', v_daily_size, 'extra', p_extra);
  end if;

  v_need := v_left - v_due;
  if not p_extra and v_plan.explicit_new_cap is not null then
    v_need := least(v_need, v_plan.explicit_new_cap);
  end if;

  if v_need > 0 then
    select exists (
      select 1 from traps.student_concepts sc
      where sc.student_id = v_student and sc.cleared_at is null
    ) into v_has_open_traps;

    -- Stage 1: open-trap concepts only, bounded to at most v_need items per subject.
    if v_has_open_traps then
      with subject_rank as (
        select c.subject,
          row_number() over (order by
            coalesce(avg(case when a.correct then 1.0 else 0.0 end), 0.5),
            count(a.id), c.subject) as r
        from traps.concepts c
        left join traps.attempts a on a.student_id = v_student and a.concept_id = c.concept_id
        group by c.subject
      ),
      excluded as materialized (
        select s.item_id from traps.item_schedule s where s.student_id = v_student
        union
        select a.item_id from traps.attempts a where a.student_id = v_student
        union
        select def.item_id from traps.item_deferrals def
        where def.student_id = v_student
          and (def.suspended_at is not null or def.buried_until > v_day)
        union
        select unnest(v_reserved) as item_id
      ),
      trap_subjects as (
        select distinct sr.subject, sr.r
        from traps.student_concepts sc
        join traps.concepts c on c.concept_id = sc.concept_id
        join subject_rank sr on sr.subject = c.subject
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
            and not exists (select 1 from excluded ex where ex.item_id = p.item_id)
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
      pick as (
        select r.item_id, r.concept_id, r.k2, r.h1, r.h2
        from ranked r
        order by r.k2, r.h1, r.h2, r.item_id
        limit v_need
      )
      select
        coalesce(jsonb_agg(traps.question_view(k.item_id, k.concept_id, p.body) order by k.k2, k.h1, k.h2, k.item_id), '[]'::jsonb),
        count(*)::int
      into v_stage1_items, v_stage1_count
      from pick k
      join traps.published p on p.item_id = k.item_id;
    end if;

    -- Stage 2: non-trap concepts only when Stage 1 yields fewer than v_need items,
    -- bounded to at most v_stage2_need items per subject in subject_rank order.
    if v_stage1_count < v_need then
      v_stage2_need := v_need - v_stage1_count;

      with subject_rank as (
        select c.subject,
          row_number() over (order by
            coalesce(avg(case when a.correct then 1.0 else 0.0 end), 0.5),
            count(a.id), c.subject) as r
        from traps.concepts c
        left join traps.attempts a on a.student_id = v_student and a.concept_id = c.concept_id
        group by c.subject
      ),
      excluded as materialized (
        select s.item_id from traps.item_schedule s where s.student_id = v_student
        union
        select a.item_id from traps.attempts a where a.student_id = v_student
        union
        select def.item_id from traps.item_deferrals def
        where def.student_id = v_student
          and (def.suspended_at is not null or def.buried_until > v_day)
        union
        select unnest(v_reserved) as item_id
      ),
      bounded as (
        select t.item_id, t.concept_id, sr.subject, sr.r, t.h1, t.h2
        from subject_rank sr
        cross join lateral (
          select p.item_id, p.concept_id,
            uuid_hash_extended(p.item_id, v_s1) as h1,
            uuid_hash_extended(p.item_id, v_s2) as h2
          from traps.concepts c
          join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
          where c.subject = sr.subject
            and not exists (select 1 from traps.student_concepts sc
              where sc.student_id = v_student and sc.concept_id = c.concept_id and sc.cleared_at is null)
            and not exists (select 1 from excluded ex where ex.item_id = p.item_id)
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
      pick as (
        select r.item_id, r.concept_id, r.k2, r.h1, r.h2
        from ranked r
        order by r.k2, r.h1, r.h2, r.item_id
        limit v_stage2_need
      )
      select
        coalesce(jsonb_agg(traps.question_view(k.item_id, k.concept_id, p.body) order by k.k2, k.h1, k.h2, k.item_id), '[]'::jsonb),
        count(*)::int
      into v_stage2_items, v_stage2_count
      from pick k
      join traps.published p on p.item_id = k.item_id;
    end if;
  end if;

  -- Overflow due reviews: only backfill when no explicit review cap is set, so an explicit
  -- review cap is never exceeded even when fresh items run short.
  v_overflow_need := v_left - v_due - v_stage1_count - v_stage2_count;
  if v_overflow_need > 0
     and (p_extra or v_plan.explicit_review_cap is null)
     and v_review_cap < v_left
     and v_due = v_review_cap then
    with due_overflow as materialized (
      select p.item_id, p.concept_id, s.due_on::text as k1,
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
            and a.item_id = s.item_id)
        and not (s.item_id = any(v_reserved))
      order by k1, h1, h2, p.item_id
      offset v_review_cap
      limit v_overflow_need
    )
    select
      coalesce(jsonb_agg(traps.question_view(k.item_id, k.concept_id, p.body) order by k.k1, k.h1, k.h2, k.item_id), '[]'::jsonb),
      count(*)::int
    into v_overflow_items, v_overflow_count
    from due_overflow k
    join traps.published p on p.item_id = k.item_id;
  end if;

  return jsonb_build_object(
    'items', v_due_items || v_overflow_items || v_stage1_items || v_stage2_items,
    'due', v_due + v_overflow_count,
    'fresh', v_stage1_count + v_stage2_count,
    'doneToday', v_done,
    'size', v_daily_size,
    'extra', p_extra
  );
end;
$$;

-- 9. Extend traps.set_prefs with spaced-repetition pacing and leech fields
--    (backward compatible with 3-arg and 6-arg callers; p_update_caps=true allows clearing caps to NULL).
drop function if exists traps.set_prefs(text, boolean, text, text, boolean, text);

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
  p_update_caps boolean default false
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
    or (p_leech_action is not null and p_leech_action not in ('warn', 'suspend', 'off')) then
    raise exception 'invalid preferences' using errcode = '22023';
  end if;

  v_enabled := case
    when p_reminder is null then false
    else p_reminder_enabled
  end;

  insert into traps.prefs (
    student_id, exam, show_marks, reminder, reminder_tz, reminder_enabled, reminder_channel,
    daily_new_cap, daily_review_cap, desired_retention, leech_threshold, leech_action
  )
  values (
    gate.actor(),
    p_exam,
    p_show_marks,
    p_reminder,
    coalesce(nullif(trim(p_reminder_tz), ''), 'Asia/Kolkata'),
    coalesce(v_enabled, false),
    coalesce(p_reminder_channel, 'email'),
    case when p_update_caps then p_daily_new_cap::smallint else p_daily_new_cap::smallint end,
    case when p_update_caps then p_daily_review_cap::smallint else p_daily_review_cap::smallint end,
    coalesce(p_desired_retention, 90)::smallint,
    coalesce(p_leech_threshold, 8)::smallint,
    coalesce(p_leech_action, 'suspend')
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
    leech_action = coalesce(p_leech_action, traps.prefs.leech_action);
end;
$$;

revoke all on function traps.set_prefs(text, boolean, text, text, boolean, text, int, int, int, int, text, boolean)
  from public, authenticated, anon;
grant execute on function traps.set_prefs(text, boolean, text, text, boolean, text, int, int, int, int, text, boolean)
  to recall_web, recall_student;

-- 10. Update traps.study_profile() and traps.export_my_data() to expose spaced repetition settings
create or replace function traps.study_profile() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_has_push boolean;
  v_plan record;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  v_has_push := exists (select 1 from traps.push_subscriptions ps where ps.student_id = v_student);
  select * into v_plan from traps.adaptive_daily_plan(v_student);

  return coalesce((
    select jsonb_build_object(
      'exam', p.exam,
      'showMarks', p.show_marks,
      'reminder', p.reminder,
      'targetSitting', to_char(p.target_sitting, 'YYYY-MM-DD'),
      'dailyMinutes', p.daily_minutes,
      'reminderTz', p.reminder_tz,
      'reminderEnabled', p.reminder_enabled,
      'reminderChannel', p.reminder_channel,
      'hasPushSubscription', v_has_push,
      'dailyTarget', v_plan.daily_target,
      'reviewTarget', v_plan.review_target,
      'newTarget', v_plan.new_target,
      'missedDays', v_plan.missed_days,
      'dailyNewCap', p.daily_new_cap,
      'dailyReviewCap', p.daily_review_cap,
      'desiredRetention', p.desired_retention,
      'leechThreshold', p.leech_threshold,
      'leechAction', p.leech_action
    )
    from traps.prefs p where p.student_id = v_student
  ), jsonb_build_object(
    'exam', 'neetpg',
    'showMarks', false,
    'reminder', null,
    'targetSitting', null,
    'dailyMinutes', 60,
    'reminderTz', 'Asia/Kolkata',
    'reminderEnabled', false,
    'reminderChannel', 'email',
    'hasPushSubscription', v_has_push,
    'dailyTarget', v_plan.daily_target,
    'reviewTarget', v_plan.review_target,
    'newTarget', v_plan.new_target,
    'missedDays', v_plan.missed_days,
    'dailyNewCap', null,
    'dailyReviewCap', null,
    'desiredRetention', 90,
    'leechThreshold', 8,
    'leechAction', 'suspend'
  ));
end;
$$;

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
        'onboardingStartedAt', p.onboarding_started_at,
        'onboardingCompletedAt', p.onboarding_completed_at,
        'onboardingSkippedAt', p.onboarding_skipped_at
      )
      from traps.prefs p where p.student_id = v_student
    ), 'null'::jsonb)
  );
end;
$$;

commit;
