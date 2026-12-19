begin;

-- Server-backed Undo, Bury, Suspend, and live FSRS-5 scheduling.
-- 1. FSRS-5 state (stability, difficulty) on traps.item_schedule + deterministic SM-2 backfill
-- 2. FSRS-5 next_interval, reschedule, and preview_intervals aligned with lib/fsrs.mjs
-- 3. Single-step server-backed Undo (traps.last_attempt_undo + traps.undo_last_attempt)
-- 4. Bury & Suspend deferrals (traps.item_deferrals + bury_item, suspend_item, unsuspend_item, suspended_items)
-- 5. Queue filtering in daily_set, queue_items, next_card, home, and cleanup in delete_my_data

-- 1. FSRS-5 columns and deterministic backfill on traps.item_schedule ----------------------------

alter table traps.item_schedule drop constraint if exists item_schedule_interval_days_check;
alter table traps.item_schedule add constraint item_schedule_interval_days_check
 check (interval_days between 1 and 36500);

alter table traps.item_schedule
 add column if not exists stability double precision,
 add column if not exists difficulty double precision;

-- Deterministic backfill from existing SM-2 rows without modifying due_on, reps, or lapses.
-- At targetRetention = 0.9, FSRS-5 nextInterval(S, 0.9) = round(S), so stability = interval_days
-- preserves existing scheduling cadence.
update traps.item_schedule
set
 stability = greatest(0.01::double precision, interval_days::double precision),
 difficulty = least(10.0::double precision, greatest(1.0::double precision, 5.0 + lapses * 0.7 - least(reps, 10) * 0.2))
where stability is null or difficulty is null;

alter table traps.item_schedule
 alter column stability set default 1.0,
 alter column stability set not null,
 alter column difficulty set default 5.0,
 alter column difficulty set not null;

alter table traps.item_schedule drop constraint if exists item_schedule_stability_check;
alter table traps.item_schedule add constraint item_schedule_stability_check check (stability >= 0.01);
alter table traps.item_schedule drop constraint if exists item_schedule_difficulty_check;
alter table traps.item_schedule add constraint item_schedule_difficulty_check check (difficulty between 1.0 and 10.0);

-- 2. FSRS-5 helper functions matching lib/fsrs.mjs ---------------------------------------------

create or replace function traps.fsrs_rating(p_correct boolean, p_confidence text) returns int
language sql immutable set search_path=pg_catalog as $$
 select case
  when not coalesce(p_correct, false) then 1
  when p_confidence = 'guess' then 2
  when p_confidence = 'unsure' then 3
  when p_confidence = 'sure' or p_confidence is null then 4
  else 3
 end
$$;

create or replace function traps.fsrs_next_interval(
 p_stability double precision,
 p_target_retention double precision default 0.9
) returns int
language plpgsql immutable set search_path=pg_catalog as $$
declare
 v_factor constant double precision := 19.0 / 81.0;
 v_decay constant double precision := -0.5;
 v_retention double precision;
 v_raw double precision;
begin
 if p_stability is null or p_stability <= 0 then
  return 1;
 end if;
 v_retention := least(0.999::double precision, greatest(0.01::double precision, coalesce(p_target_retention, 0.9)));
 v_raw := (p_stability / v_factor) * (power(v_retention, 1.0 / v_decay) - 1.0);
 if v_raw is null or v_raw <= 1.0 then
  return 1;
 end if;
 return least(36500, greatest(1, floor(v_raw + 0.5)::int));
end;
$$;

drop function if exists traps.next_interval(traps.item_schedule, boolean, text, date);

create function traps.next_interval(
 p_row traps.item_schedule,
 p_correct boolean,
 p_confidence text,
 p_today date default traps.today()
)
returns table(
 interval_days int,
 due_on date,
 reps int,
 lapses int,
 same_day boolean,
 stability double precision,
 difficulty double precision
)
language plpgsql immutable set search_path=pg_catalog,gate,traps as $$
declare
 -- Standard 19 FSRS-5 default weights (w0..w18 -> 1-based w[1..19]) matching lib/fsrs.mjs.
 w constant double precision[] := array[
  0.40255, 1.18385, 3.173, 15.69105,
  7.1949, 0.5345, 1.4604, 0.0046,
  1.54575, 0.1192, 1.01925, 1.9395,
  0.11, 0.29605, 2.2698, 0.2315,
  2.9898, 0.51655, 0.6621
 ];
 v_factor constant double precision := 19.0 / 81.0;
 v_decay constant double precision := -0.5;
 v_min_s constant double precision := 0.01;
 v_rating int;
 v_prev_s double precision;
 v_prev_d double precision;
 v_elapsed int;
 v_r_now double precision;
 v_delta double precision;
 v_damped double precision;
 v_d0_easy double precision;
 v_hard_penalty double precision;
 v_easy_bonus double precision;
 v_growth double precision;
 v_post_lapse double precision;
 v_stability double precision;
 v_difficulty double precision;
 v_interval int;
 v_reps int;
 v_lapses int;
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
   true,
   coalesce(p_row.stability, greatest(v_min_s, p_row.interval_days::double precision)),
   coalesce(p_row.difficulty, 5.0::double precision);
  return;
 end if;

 v_rating := traps.fsrs_rating(p_correct, p_confidence);

 if p_row.student_id is null then
  v_stability := greatest(v_min_s, w[v_rating]);
  v_difficulty := least(10.0::double precision, greatest(1.0::double precision, w[5] - exp(w[6] * (v_rating - 1)) + 1.0));
  v_interval := case when v_rating = 1 then 1 else traps.fsrs_next_interval(v_stability, 0.9) end;
  v_reps := 1;
  v_lapses := case when v_rating = 1 then 1 else 0 end;
 else
  v_prev_s := greatest(v_min_s, coalesce(p_row.stability, greatest(v_min_s, p_row.interval_days::double precision)));
  v_prev_d := least(10.0::double precision, greatest(1.0::double precision, coalesce(p_row.difficulty, 5.0::double precision)));
  v_elapsed := greatest(0, p_today - (p_row.last_at at time zone 'Asia/Kolkata')::date);

  if v_elapsed <= 0 then
   v_r_now := 1.0;
  else
   v_r_now := least(1.0::double precision, greatest(0.0::double precision, power(1.0 + (v_factor * v_elapsed) / v_prev_s, v_decay)));
  end if;

  v_delta := -w[7] * (v_rating - 3);
  v_damped := v_prev_d + v_delta * ((10.0 - v_prev_d) / 9.0);
  v_d0_easy := least(10.0::double precision, greatest(1.0::double precision, w[5] - exp(w[6] * 3.0) + 1.0));
  v_difficulty := least(10.0::double precision, greatest(1.0::double precision, w[8] * v_d0_easy + (1.0 - w[8]) * v_damped));

  if v_elapsed = 0 then
   v_stability := greatest(v_min_s, v_prev_s * exp(w[18] * (v_rating - 3 + w[19])));
  elsif v_rating = 1 then
   v_post_lapse := w[12] * power(v_prev_d, -w[13]) * (power(v_prev_s + 1.0, w[14]) - 1.0) * exp(w[15] * (1.0 - v_r_now));
   v_stability := greatest(v_min_s, least(v_prev_s, v_post_lapse));
  else
   v_hard_penalty := case when v_rating = 2 then w[16] else 1.0 end;
   v_easy_bonus := case when v_rating = 4 then w[17] else 1.0 end;
   v_growth := exp(w[9]) * (11.0 - v_prev_d) * power(v_prev_s, -w[10]) * (exp(w[11] * (1.0 - v_r_now)) - 1.0) * v_hard_penalty * v_easy_bonus;
   v_stability := greatest(v_min_s, v_prev_s * (1.0 + v_growth));
  end if;

  v_interval := case when v_rating = 1 then 1 else traps.fsrs_next_interval(v_stability, 0.9) end;
  v_reps := coalesce(p_row.reps, 0) + 1;
  v_lapses := coalesce(p_row.lapses, 0) + case when v_rating = 1 then 1 else 0 end;
 end if;

 v_interval := least(36500, greatest(1, v_interval));

 return query select
  v_interval,
  (p_today + v_interval)::date,
  v_reps,
  v_lapses,
  false,
  v_stability,
  v_difficulty;
end;
$$;

create or replace function traps.reschedule(p_student uuid, p_item uuid, p_concept text, p_correct boolean, p_confidence text)
returns void
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_row traps.item_schedule;
 v_next record;
begin
 select * into v_row from traps.item_schedule where student_id = p_student and item_id = p_item for update;
 select * into v_next from traps.next_interval(v_row, p_correct, p_confidence, traps.today());
 if v_next.same_day then
  return;
 end if;
 insert into traps.item_schedule (student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at, stability, difficulty)
 values (p_student, p_item, p_concept, v_next.interval_days, v_next.due_on, v_next.reps, v_next.lapses, clock_timestamp(), v_next.stability, v_next.difficulty)
 on conflict (student_id, item_id) do update set
  interval_days = excluded.interval_days,
  due_on = excluded.due_on,
  reps = excluded.reps,
  lapses = excluded.lapses,
  last_at = excluded.last_at,
  stability = excluded.stability,
  difficulty = excluded.difficulty;
end;
$$;

create or replace function traps.preview_intervals(p_item uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_row traps.item_schedule;
 v_today date;
 v_sure record;
 v_unsure record;
 v_guess record;
 v_wrong record;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 v_today := traps.today();
 select * into v_row from traps.item_schedule where student_id = v_student and item_id = p_item;
 select * into v_sure from traps.next_interval(v_row, true, 'sure', v_today);
 select * into v_unsure from traps.next_interval(v_row, true, 'unsure', v_today);
 select * into v_guess from traps.next_interval(v_row, true, 'guess', v_today);
 select * into v_wrong from traps.next_interval(v_row, false, 'sure', v_today);
 return jsonb_build_object(
  'sure', v_sure.interval_days,
  'unsure', v_unsure.interval_days,
  'guess', v_guess.interval_days,
  'wrong', v_wrong.interval_days,
  'sameDay', v_sure.same_day
 );
end;
$$;

-- 3. Single-step Undo snapshot table & traps.answer / traps.undo_last_attempt ------------------

create table if not exists traps.last_attempt_undo (
 student_id uuid primary key references gate.members(user_id) on delete cascade,
 attempt_id bigint not null references traps.attempts(id) on delete cascade,
 item_id uuid not null references gate.items(id) on delete cascade,
 concept_id text not null references traps.concepts(concept_id),
 mode text not null check (mode in ('daily', 'practice', 'retest')),
 had_schedule boolean not null,
 prev_interval_days int,
 prev_due_on date,
 prev_reps int,
 prev_lapses int,
 prev_last_at timestamptz,
 prev_stability double precision,
 prev_difficulty double precision,
 cleared_by_attempt boolean not null default false,
 created_at timestamptz not null default clock_timestamp()
);

revoke all on traps.last_attempt_undo
 from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

-- 4. Bury & Suspend deferrals table ------------------------------------------------------------

create table if not exists traps.item_deferrals (
 student_id uuid not null references gate.members(user_id) on delete cascade,
 item_id uuid not null references gate.items(id) on delete cascade,
 buried_until date,
 suspended_at timestamptz,
 updated_at timestamptz not null default clock_timestamp(),
 primary key (student_id, item_id)
);

create index if not exists item_deferrals_suspended_idx
 on traps.item_deferrals (student_id, suspended_at desc) where suspended_at is not null;
create index if not exists item_deferrals_buried_idx
 on traps.item_deferrals (student_id, buried_until) where buried_until is not null;

revoke all on traps.item_deferrals
 from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

-- Update traps.answer to snapshot prior schedule & clearance state for single-step Undo.
create or replace function traps.answer(p_item uuid,p_version uuid,p_choices int[],p_confidence text,p_mode text,p_key uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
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

  -- Snapshot pre-attempt schedule row before rescheduling.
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

  -- Record single-step undo snapshot only for daily, practice, and retest modes.
  if p_mode in ('daily','practice','retest') then
   insert into traps.last_attempt_undo (
    student_id, attempt_id, item_id, concept_id, mode, had_schedule,
    prev_interval_days, prev_due_on, prev_reps, prev_lapses, prev_last_at, prev_stability, prev_difficulty,
    cleared_by_attempt, created_at
   ) values (
    v_student, v_attempt.id, p_item, v_pub.concept_id, p_mode, v_had_sched,
    case when v_had_sched then v_prev_sched.interval_days end,
    case when v_had_sched then v_prev_sched.due_on end,
    case when v_had_sched then v_prev_sched.reps end,
    case when v_had_sched then v_prev_sched.lapses end,
    case when v_had_sched then v_prev_sched.last_at end,
    case when v_had_sched then v_prev_sched.stability end,
    case when v_had_sched then v_prev_sched.difficulty end,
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
    prev_stability = excluded.prev_stability,
    prev_difficulty = excluded.prev_difficulty,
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
  'findings', traps.version_findings(p_version)
 );
end
$$;

create or replace function traps.undo_last_attempt(
 p_item uuid default null,
 p_mode text default null
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_undo traps.last_attempt_undo;
 v_attempt traps.attempts;
 v_latest_id bigint;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_mode in ('diagnostic', 'recheck') then
  raise exception 'undo not allowed in assessment mode' using errcode='55000';
 end if;
 if p_mode is not null and p_mode not in ('daily', 'practice', 'retest') then
  raise exception 'invalid mode' using errcode='22023';
 end if;

 v_student := gate.actor();
 perform traps.lock_student(v_student);

 select * into v_undo from traps.last_attempt_undo where student_id = v_student for update;
 if not found then
  raise exception 'nothing to undo' using errcode='55000';
 end if;
 if p_item is not null and v_undo.item_id <> p_item then
  raise exception 'nothing to undo' using errcode='55000';
 end if;
 if p_mode is not null and v_undo.mode <> p_mode then
  raise exception 'nothing to undo' using errcode='55000';
 end if;

 select max(a.id) into v_latest_id from traps.attempts a where a.student_id = v_student;
 if v_latest_id is distinct from v_undo.attempt_id then
  delete from traps.last_attempt_undo where student_id = v_student;
  raise exception 'nothing to undo' using errcode='55000';
 end if;

 select * into v_attempt from traps.attempts a where a.id = v_undo.attempt_id and a.student_id = v_student for update;
 if not found then
  delete from traps.last_attempt_undo where student_id = v_student;
  raise exception 'nothing to undo' using errcode='55000';
 end if;

 -- Restore prior item_schedule row or remove it if this was the first scheduled attempt.
 if v_undo.had_schedule then
  insert into traps.item_schedule (
   student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at, stability, difficulty
  ) values (
   v_student, v_undo.item_id, v_undo.concept_id,
   v_undo.prev_interval_days, v_undo.prev_due_on, v_undo.prev_reps, v_undo.prev_lapses,
   v_undo.prev_last_at, v_undo.prev_stability, v_undo.prev_difficulty
  )
  on conflict (student_id, item_id) do update set
   interval_days = excluded.interval_days,
   due_on = excluded.due_on,
   reps = excluded.reps,
   lapses = excluded.lapses,
   last_at = excluded.last_at,
   stability = excluded.stability,
   difficulty = excluded.difficulty;
 else
  delete from traps.item_schedule where student_id = v_student and item_id = v_undo.item_id;
 end if;

 -- Revert concept clearance if this attempt cleared it.
 if v_undo.cleared_by_attempt then
  update traps.student_concepts
  set cleared_at = null
  where student_id = v_student and concept_id = v_undo.concept_id;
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

-- 5. Bury, Suspend, Un-suspend, and Suspended Items RPCs ---------------------------------------

create or replace function traps.bury_item(p_item uuid, p_mode text default 'daily') returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_until date;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_item is null then raise exception 'item required' using errcode='22023'; end if;
 if p_mode in ('diagnostic', 'recheck') then
  raise exception 'not allowed in assessment mode' using errcode='55000';
 end if;
 if p_mode is not null and p_mode not in ('daily', 'practice', 'retest', 'hunt') then
  raise exception 'invalid mode' using errcode='22023';
 end if;

 v_student := gate.actor();
 perform traps.lock_student(v_student);

 if not exists (select 1 from traps.published p where p.item_id = p_item and p.kind = 'question') then
  raise exception 'item not available' using errcode='55000';
 end if;
 if exists (
  select 1 from traps.diagnostics d
  where d.student_id = v_student and d.finished_at is null and p_item = any(d.item_ids)
 ) then
  raise exception 'not allowed in assessment mode' using errcode='55000';
 end if;

 v_until := traps.today() + 1;
 insert into traps.item_deferrals (student_id, item_id, buried_until, updated_at)
 values (v_student, p_item, v_until, clock_timestamp())
 on conflict (student_id, item_id) do update set
  buried_until = excluded.buried_until,
  updated_at = excluded.updated_at;

 return jsonb_build_object('itemId', p_item, 'buriedUntil', v_until);
end;
$$;

create or replace function traps.suspend_item(p_item uuid, p_mode text default 'daily') returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_now timestamptz;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_item is null then raise exception 'item required' using errcode='22023'; end if;
 if p_mode in ('diagnostic', 'recheck') then
  raise exception 'not allowed in assessment mode' using errcode='55000';
 end if;
 if p_mode is not null and p_mode not in ('daily', 'practice', 'retest', 'hunt') then
  raise exception 'invalid mode' using errcode='22023';
 end if;

 v_student := gate.actor();
 perform traps.lock_student(v_student);

 if not exists (select 1 from traps.published p where p.item_id = p_item and p.kind = 'question') then
  raise exception 'item not available' using errcode='55000';
 end if;
 if exists (
  select 1 from traps.diagnostics d
  where d.student_id = v_student and d.finished_at is null and p_item = any(d.item_ids)
 ) then
  raise exception 'not allowed in assessment mode' using errcode='55000';
 end if;

 v_now := clock_timestamp();
 insert into traps.item_deferrals (student_id, item_id, suspended_at, updated_at)
 values (v_student, p_item, v_now, v_now)
 on conflict (student_id, item_id) do update set
  suspended_at = coalesce(traps.item_deferrals.suspended_at, excluded.suspended_at),
  updated_at = excluded.updated_at;

 return jsonb_build_object('itemId', p_item, 'suspended', true);
end;
$$;

create or replace function traps.unsuspend_item(p_item uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_item is null then raise exception 'item required' using errcode='22023'; end if;

 v_student := gate.actor();
 perform traps.lock_student(v_student);

 update traps.item_deferrals
 set suspended_at = null, updated_at = clock_timestamp()
 where student_id = v_student and item_id = p_item;

 delete from traps.item_deferrals
 where student_id = v_student and item_id = p_item
   and suspended_at is null
   and (buried_until is null or buried_until <= traps.today());

 return jsonb_build_object('itemId', p_item, 'suspended', false);
end;
$$;

create or replace function traps.suspended_items() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 return coalesce((
  select jsonb_agg(jsonb_build_object(
   'itemId', d.item_id,
   'conceptId', p.concept_id,
   'title', coalesce(c.title, p.body->>'title', p.concept_id),
   'subject', c.subject,
   'stemPreview', left(coalesce(p.body->>'stem', ''), 160),
   'suspendedAt', d.suspended_at
  ) order by d.suspended_at desc, d.item_id)
  from traps.item_deferrals d
  join traps.published p on p.item_id = d.item_id and p.kind = 'question'
  left join traps.concepts c on c.concept_id = p.concept_id
  where d.student_id = v_student and d.suspended_at is not null
 ), '[]'::jsonb);
end;
$$;

-- 6. Filter buried & suspended items from daily_set, queue_items, next_card, and home ----------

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
  -- Local midnight boundaries permit the (student_id, created_at) index; capture one day
  -- for both candidates and attempt counts. Conversion is independent of the session TZ.
  v_start := v_day::timestamp at time zone 'Asia/Kolkata';
  v_end := (v_day + 1)::timestamp at time zone 'Asia/Kolkata';

  select * into v_plan from traps.adaptive_daily_plan(v_student);
  v_daily_size := v_plan.daily_target;

  select count(*)::int into v_done from traps.attempts a
  where a.student_id = v_student and a.mode = 'daily'
    and a.created_at >= v_start and a.created_at < v_end;

  -- Today's paper is the rest of today's daily_size. Once it is done, more questions come
  -- only as an explicit extra set, so the count on Today never grows under the learner.
  v_left := case when p_extra then traps.daily_size() else greatest(v_daily_size - v_done, 0) end;
  if v_left = 0 then
    return jsonb_build_object('items', '[]'::jsonb, 'due', 0, 'fresh', 0, 'doneToday', v_done,
      'size', v_daily_size, 'extra', p_extra);
  end if;

  v_s1 := hashtextextended(v_student::text, 1);
  v_s2 := hashtextextended(v_student::text, 2);

  -- Capture unfinished baseline reservations once so candidate scans avoid repeated
  -- per-row lookups into traps.diagnostics.
  select d.item_ids into v_reserved
  from traps.diagnostics d
  where d.student_id = v_student and d.kind = 'baseline' and d.finished_at is null;
  if v_reserved is null then
    v_reserved := '{}'::uuid[];
  end if;

  v_review_cap := case
    when p_extra or not v_plan.has_plan then v_left
    else least(v_left, v_plan.review_target)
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

  -- Overflow due reviews: if the adaptive review cap left spare slots that fresh items could not fill,
  -- backfill with remaining due reviews so the learner still receives a full paper when due items exist.
  v_overflow_need := v_left - v_due - v_stage1_count - v_stage2_count;
  if v_overflow_need > 0 and v_review_cap < v_left and v_due = v_review_cap then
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

create or replace function traps.queue_items(p_student uuid, p_queue text)
returns table(item_id uuid, concept_id text, sort_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_today date := traps.today();
begin
 if p_queue = 'slipping' then
  return query
   select s.item_id, s.concept_id, s.due_on::timestamptz as sort_at
   from traps.item_schedule s
   join traps.published p on p.item_id = s.item_id and p.kind = 'question'
   where s.student_id = p_student and s.due_on <= v_today
     and not exists (select 1 from traps.item_deferrals def
      where def.student_id = p_student and def.item_id = s.item_id
        and (def.suspended_at is not null or def.buried_until > v_today))
   order by s.due_on asc, s.last_at asc, s.item_id;
 elsif p_queue = 'recent_mistakes' then
  return query
   select l.item_id, l.concept_id, l.created_at as sort_at
   from (
    select distinct on (a.item_id) a.item_id, a.concept_id, a.correct, a.created_at
    from traps.attempts a
    where a.student_id = p_student
    order by a.item_id, a.created_at desc, a.id desc
   ) l
   join traps.published p on p.item_id = l.item_id and p.kind = 'question'
   where not l.correct
     and (l.created_at at time zone 'Asia/Kolkata')::date >= v_today - 2
     and not exists (select 1 from traps.item_deferrals def
      where def.student_id = p_student and def.item_id = l.item_id
        and (def.suspended_at is not null or def.buried_until > v_today))
   order by l.created_at desc, l.item_id;
 elsif p_queue = 'confident_misses' then
  return query
   select b.item_id, b.concept_id,
    coalesce((select max(a.created_at) from traps.attempts a where a.student_id = p_student and a.item_id = b.item_id), '-infinity'::timestamptz) as sort_at
   from traps.blind_spot_items(p_student) b
   where not exists (select 1 from traps.item_deferrals def
    where def.student_id = p_student and def.item_id = b.item_id
      and (def.suspended_at is not null or def.buried_until > v_today))
   order by sort_at desc, b.item_id;
 else
  raise exception 'invalid queue' using errcode='22023';
 end if;
end;
$$;

create or replace function traps.next_card() returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_today date;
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
 v_today := traps.today();

 select count(*)::int into v_remaining
 from traps.student_concepts sc
 where sc.student_id = v_student
  and sc.cleared_at is null
  and sc.concept_id in (select * from traps.studyable_concepts())
  and not traps.held_back(v_student, sc.concept_id)
  and exists (select 1 from traps.entries e where e.student_id = v_student and e.concept_id = sc.concept_id and not e.key_disputed)
  and exists (
   select 1 from traps.published_items() q
   where q.kind = 'question' and q.concept_id = sc.concept_id
     and not exists (select 1 from traps.item_deferrals def
      where def.student_id = v_student and def.item_id = q.item_id
        and (def.suspended_at is not null or def.buried_until > v_today))
  );

 select sc.concept_id
 into v_concept
 from traps.student_concepts sc
 join traps.concepts c on c.concept_id = sc.concept_id
 where sc.student_id = v_student
  and sc.cleared_at is null
  and sc.concept_id in (select * from traps.studyable_concepts())
  and not traps.held_back(v_student, sc.concept_id)
  and exists (select 1 from traps.entries e where e.student_id = v_student and e.concept_id = sc.concept_id and not e.key_disputed)
  and exists (
   select 1 from traps.published_items() q
   where q.kind = 'question' and q.concept_id = sc.concept_id
     and not exists (select 1 from traps.item_deferrals def
      where def.student_id = v_student and def.item_id = q.item_id
        and (def.suspended_at is not null or def.buried_until > v_today))
  )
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
 v_ask := true;

 with questions as (
  select q.item_id, q.body, md5(v_student::text || q.item_id::text) as h
  from traps.published_items() q
  where q.kind = 'question' and q.concept_id = v_concept
    and not exists (select 1 from traps.item_deferrals def
     where def.student_id = v_student and def.item_id = q.item_id
       and (def.suspended_at is not null or def.buried_until > v_today))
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
  'card',jsonb_build_object('core',v_card->>'core','trap',v_card->>'trap','itemId',v_note,
   'reviewBasis',(select s.basis from gate.status s where s.id=v_note)),
  'mode',v_mode,'askConfidence',v_ask,'queueRemaining',v_remaining);
end
$$;

create or replace function traps.home() returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_today date; v_day_start timestamptz; v_day_end timestamptz;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 v_today := traps.today();
 v_day_start := v_today::timestamp at time zone 'Asia/Kolkata';
 v_day_end := (v_today+1)::timestamp at time zone 'Asia/Kolkata';
 return (
  with totals as (
   select c.subject, sum(t.n)::int as total
   from (
    select p.concept_id,count(*) as n from traps.published p
    where p.kind='question' group by p.concept_id
   ) t join traps.concepts c using(concept_id)
   group by c.subject
  ),
  sched as materialized (
   select c.subject, s.interval_days, s.due_on,
    def.suspended_at, def.buried_until
   from traps.item_schedule s
   join traps.published p on p.item_id=s.item_id and p.kind='question'
   join traps.concepts c on c.concept_id=p.concept_id
   left join traps.item_deferrals def on def.student_id = s.student_id and def.item_id = s.item_id
   where s.student_id=v_student
  ),
  reg as (
   select t.subject,t.total,t.total-coalesce(s.seen,0) as unseen,
    coalesce(s.slipping,0) as slipping,coalesce(s.solid,0) as solid,coalesce(s.holding,0) as holding
   from totals t left join (
    select subject,count(*)::int as seen,
     count(*) filter (where due_on<=v_today+7)::int as slipping,
     count(*) filter (where due_on>v_today+7 and interval_days>=21)::int as solid,
     count(*) filter (where due_on>v_today+7 and interval_days<21)::int as holding
    from sched group by subject
   ) s using(subject)
  ),
  paper as (
   select a.correct, a.confidence, a.miss_reason, a.created_at, a.id, a.chosen,
    case when p.version_id is null then null when traps.question_selection_kind(p.body)='single'
      then (traps.question_answer_indices(p.body))[1] else null end as key,
    coalesce(jsonb_array_length(p.body->'options'),0) as n_options,
    case when p.version_id is not null then a.choice_indices else '{}'::int[] end as selected_indices,
    coalesce(traps.question_answer_indices(p.body),'{}'::int[]) as answer_indices
   from traps.attempts a left join traps.published p on p.item_id=a.item_id and p.version_id=a.version_id
   where a.student_id = v_student and a.mode = 'daily'
    and a.created_at >= v_day_start and a.created_at < v_day_end
  ),
  blind as (
   select b.item_id, c.subject, c.title from traps.blind_spot_items(v_student) b
   join traps.concepts c on c.concept_id = b.concept_id
   where not exists (select 1 from traps.item_deferrals def
    where def.student_id = v_student and def.item_id = b.item_id
      and (def.suspended_at is not null or def.buried_until > v_today))
  )
  select jsonb_build_object(
   'today', v_today,
   'dueNow', (select count(*)::int from sched where due_on <= v_today and suspended_at is null and (buried_until is null or buried_until <= v_today)),
   'forecast', (select jsonb_agg(jsonb_build_object('day', d::date, 'count',
      (select count(*)::int from sched where due_on = d::date and suspended_at is null)) order by d)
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

create or replace function traps.delete_my_data() returns void
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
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

-- 7. Permissions -------------------------------------------------------------------------------

revoke all on function
 traps.fsrs_rating(boolean, text),
 traps.fsrs_next_interval(double precision, double precision),
 traps.next_interval(traps.item_schedule, boolean, text, date),
 traps.undo_last_attempt(uuid, text),
 traps.bury_item(uuid, text),
 traps.suspend_item(uuid, text),
 traps.unsuspend_item(uuid),
 traps.suspended_items()
from public, authenticated, anon;

grant execute on function
 traps.undo_last_attempt(uuid, text),
 traps.bury_item(uuid, text),
 traps.suspend_item(uuid, text),
 traps.unsuspend_item(uuid),
 traps.suspended_items()
to recall_web;

commit;
