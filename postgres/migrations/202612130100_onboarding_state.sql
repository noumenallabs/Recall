begin;

-- 1. Additive onboarding & tips columns on traps.prefs (old builds remain compatible)
alter table traps.prefs
  add column if not exists target_sitting date,
  add column if not exists onboarding_started_at timestamptz,
  add column if not exists onboarding_version smallint not null default 1,
  add column if not exists onboarding_step smallint not null default 1
    check (onboarding_step between 1 and 2),
  add column if not exists onboarding_completed_at timestamptz,
  add column if not exists onboarding_skipped_at timestamptz,
  add column if not exists seen_tips text[] not null default '{}'
    check (cardinality(seen_tips) <= 32),
  add column if not exists tips_muted boolean not null default false,
  add column if not exists first_week_dismissed_at timestamptz;

-- 2. Backfill existing active students as completed (version 0) so they never see onboarding.
insert into traps.prefs (student_id, onboarding_completed_at, onboarding_version)
select distinct s.student_id, clock_timestamp(), 0
from (
  select student_id from traps.attempts
  union
  select student_id from traps.diagnostics
  union
  select student_id from traps.gt_logs
) s
on conflict (student_id) do update
  set onboarding_completed_at = coalesce(traps.prefs.onboarding_completed_at, excluded.onboarding_completed_at),
      onboarding_version = case
        when traps.prefs.onboarding_completed_at is null then 0
        else traps.prefs.onboarding_version
      end;

-- 3. Student onboarding security-definer RPCs

create or replace function traps.onboarding_state()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, gate, traps
as $$
declare
  v_student uuid;
  v_pref traps.prefs%rowtype;
  v_has_activity boolean;
  v_baseline_done boolean;
  v_daily_done boolean;
  v_blind_spot_redone boolean;
  v_gt_logged boolean;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();

  insert into traps.prefs (student_id, onboarding_started_at)
  values (v_student, clock_timestamp())
  on conflict (student_id) do update
    set onboarding_started_at = coalesce(traps.prefs.onboarding_started_at, excluded.onboarding_started_at)
  returning * into v_pref;

  v_has_activity :=
    exists (select 1 from traps.attempts where student_id = v_student)
    or exists (select 1 from traps.diagnostics where student_id = v_student)
    or exists (select 1 from traps.gt_logs where student_id = v_student);

  v_baseline_done := exists (
    select 1
    from traps.diagnostics d
    where d.student_id = v_student
      and d.kind = 'baseline'
      and d.finished_at is not null
  );

  v_daily_done := exists (
    select 1
    from traps.attempts a
    where a.student_id = v_student
      and a.mode = 'daily'
    group by (a.created_at at time zone 'Asia/Kolkata')::date
    having count(*) >= traps.daily_size()
  );

  v_blind_spot_redone := exists (
    select 1
    from traps.attempts p
    where p.student_id = v_student
      and p.mode = 'practice'
      and exists (
        select 1
        from traps.attempts b
        where b.student_id = v_student
          and b.concept_id = p.concept_id
          and b.confidence = 'sure'
          and b.correct = false
          and (b.created_at < p.created_at or (b.created_at = p.created_at and b.id < p.id))
      )
  );

  v_gt_logged := exists (
    select 1
    from traps.gt_logs g
    where g.student_id = v_student
  );

  return jsonb_build_object(
    'exam', v_pref.exam,
    'targetSitting', to_char(v_pref.target_sitting, 'YYYY-MM-DD'),
    'step', v_pref.onboarding_step,
    'version', v_pref.onboarding_version,
    'startedAt', v_pref.onboarding_started_at,
    'completedAt', v_pref.onboarding_completed_at,
    'skippedAt', v_pref.onboarding_skipped_at,
    'seenTips', to_jsonb(v_pref.seen_tips),
    'tipsMuted', v_pref.tips_muted,
    'firstWeekDismissedAt', v_pref.first_week_dismissed_at,
    'hasActivity', v_has_activity,
    'firstWeek', jsonb_build_object(
      'baselineDone', v_baseline_done,
      'dailyDone', v_daily_done,
      'blindSpotRedone', v_blind_spot_redone,
      'gtLogged', v_gt_logged
    )
  );
end;
$$;

create or replace function traps.save_onboarding_paper(
  p_exam text,
  p_target_sitting date default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, gate, traps
as $$
declare
  v_student uuid;
  v_min_date date;
  v_max_date date;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if p_exam is null or p_exam not in ('neetpg', 'inicet') then
    raise exception 'invalid exam' using errcode = '22023';
  end if;

  v_min_date := date_trunc('month', traps.today())::date;
  v_max_date := (date_trunc('month', traps.today()) + interval '2 years')::date;

  if p_target_sitting is not null and (
    p_target_sitting < v_min_date or p_target_sitting > v_max_date
  ) then
    raise exception 'target sitting out of range' using errcode = '22023';
  end if;

  v_student := gate.actor();

  insert into traps.prefs (
    student_id,
    exam,
    target_sitting,
    onboarding_step,
    onboarding_started_at
  )
  values (
    v_student,
    p_exam,
    p_target_sitting,
    2,
    clock_timestamp()
  )
  on conflict (student_id) do update
    set exam = excluded.exam,
        target_sitting = excluded.target_sitting,
        onboarding_step = 2,
        onboarding_started_at = coalesce(traps.prefs.onboarding_started_at, excluded.onboarding_started_at);

  return traps.onboarding_state();
end;
$$;

create or replace function traps.finish_onboarding(p_intent text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, gate, traps
as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if p_intent is null or p_intent not in ('complete', 'skip') then
    raise exception 'invalid onboarding intent' using errcode = '22023';
  end if;

  v_student := gate.actor();

  insert into traps.prefs (
    student_id,
    onboarding_started_at,
    onboarding_completed_at,
    onboarding_skipped_at
  )
  values (
    v_student,
    clock_timestamp(),
    case when p_intent = 'complete' then clock_timestamp() else null end,
    case when p_intent = 'skip' then clock_timestamp() else null end
  )
  on conflict (student_id) do update
    set onboarding_started_at = coalesce(traps.prefs.onboarding_started_at, excluded.onboarding_started_at),
        onboarding_completed_at = case
          when traps.prefs.onboarding_completed_at is null
           and traps.prefs.onboarding_skipped_at is null
           and p_intent = 'complete'
          then clock_timestamp()
          else traps.prefs.onboarding_completed_at
        end,
        onboarding_skipped_at = case
          when traps.prefs.onboarding_completed_at is null
           and traps.prefs.onboarding_skipped_at is null
           and p_intent = 'skip'
          then clock_timestamp()
          else traps.prefs.onboarding_skipped_at
        end;

  return traps.onboarding_state();
end;
$$;

create or replace function traps.mark_tip_seen(p_tip_id text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, gate, traps
as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if p_tip_id is null or p_tip_id not in ('traps', 'progress', 'log') then
    raise exception 'invalid tip id' using errcode = '22023';
  end if;

  v_student := gate.actor();

  insert into traps.prefs (student_id, seen_tips)
  values (v_student, array[p_tip_id])
  on conflict (student_id) do update
    set seen_tips = case
      when p_tip_id = any(traps.prefs.seen_tips) then traps.prefs.seen_tips
      else array_append(traps.prefs.seen_tips, p_tip_id)
    end;

  return true;
end;
$$;

create or replace function traps.mute_tips()
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, gate, traps
as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();

  insert into traps.prefs (student_id, tips_muted)
  values (v_student, true)
  on conflict (student_id) do update
    set tips_muted = true;

  return true;
end;
$$;

create or replace function traps.dismiss_first_week()
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, gate, traps
as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();

  insert into traps.prefs (student_id, first_week_dismissed_at)
  values (v_student, clock_timestamp())
  on conflict (student_id) do update
    set first_week_dismissed_at = coalesce(
      traps.prefs.first_week_dismissed_at,
      excluded.first_week_dismissed_at
    );

  return true;
end;
$$;

create or replace function traps.replay_onboarding()
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, gate, traps
as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();

  insert into traps.prefs (student_id)
  values (v_student)
  on conflict (student_id) do update
    set onboarding_completed_at = null,
        onboarding_skipped_at = null,
        onboarding_step = 1,
        seen_tips = '{}',
        tips_muted = false,
        first_week_dismissed_at = null;

  return true;
end;
$$;

revoke all on function
  traps.onboarding_state(),
  traps.save_onboarding_paper(text, date),
  traps.finish_onboarding(text),
  traps.mark_tip_seen(text),
  traps.mute_tips(),
  traps.dismiss_first_week(),
  traps.replay_onboarding()
from public, authenticated, anon;

grant execute on function
  traps.onboarding_state(),
  traps.save_onboarding_paper(text, date),
  traps.finish_onboarding(text),
  traps.mark_tip_seen(text),
  traps.mute_tips(),
  traps.dismiss_first_week(),
  traps.replay_onboarding()
to recall_web, recall_student;

-- 4. Update traps.export_my_data() to project only agreed prefs fields (no seen_tips/tips_muted/first_week_dismissed_at)

create or replace function traps.export_my_data()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, gate, traps
as $$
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
      from traps.gt_logs g
      where g.student_id = v_student
    ), '[]'::jsonb),
    'entries', coalesce((
      select jsonb_agg(to_jsonb(e) order by e.created_at)
      from traps.entries e
      where e.student_id = v_student
    ), '[]'::jsonb),
    'studentConcepts', coalesce((
      select jsonb_agg(to_jsonb(sc))
      from traps.student_concepts sc
      where sc.student_id = v_student
    ), '[]'::jsonb),
    'attempts', coalesce((
      select jsonb_agg(to_jsonb(a) order by a.id)
      from traps.attempts a
      where a.student_id = v_student
    ), '[]'::jsonb),
    'schedule', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.item_id)
      from traps.item_schedule s
      where s.student_id = v_student
    ), '[]'::jsonb),
    'diagnostics', coalesce((
      select jsonb_agg(to_jsonb(d) order by d.started_at)
      from traps.diagnostics d
      where d.student_id = v_student
    ), '[]'::jsonb),
    'prefs', coalesce((
      select jsonb_build_object(
        'exam', p.exam,
        'showMarks', p.show_marks,
        'reminder', p.reminder,
        'targetSitting', to_char(p.target_sitting, 'YYYY-MM-DD'),
        'onboardingStartedAt', p.onboarding_started_at,
        'onboardingCompletedAt', p.onboarding_completed_at,
        'onboardingSkippedAt', p.onboarding_skipped_at
      )
      from traps.prefs p
      where p.student_id = v_student
    ), 'null'::jsonb)
  );
end;
$$;

revoke all on function traps.export_my_data() from public, authenticated, anon;
grant execute on function traps.export_my_data() to recall_web, recall_student;

-- 5. Lead-only aggregate onboarding summary (zero student IDs)

create or replace function study_api.onboarding_summary()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, gate, traps, study_api
as $$
declare
  v_started bigint;
  v_completed bigint;
  v_skipped bigint;
  v_pending bigint;
  v_skipped_step1 bigint;
  v_skipped_step2 bigint;
  v_tips_muted bigint;
  v_same_day_baseline bigint;
begin
  if gate.role_of() not in ('lead_reviewer', 'admin')
     or not exists (
       select 1
       from gate.members m
       where m.user_id = gate.actor()
         and m.credential_verified_at is not null
     ) then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  select
    count(*) filter (where p.onboarding_started_at is not null),
    count(*) filter (where p.onboarding_started_at is not null and p.onboarding_completed_at is not null),
    count(*) filter (where p.onboarding_started_at is not null and p.onboarding_skipped_at is not null),
    count(*) filter (
      where p.onboarding_started_at is not null
        and p.onboarding_completed_at is null
        and p.onboarding_skipped_at is null
    ),
    count(*) filter (where p.onboarding_skipped_at is not null and p.onboarding_step = 1),
    count(*) filter (where p.onboarding_skipped_at is not null and p.onboarding_step = 2),
    count(*) filter (where p.tips_muted = true),
    count(*) filter (
      where p.onboarding_started_at is not null
        and p.onboarding_completed_at is not null
        and exists (
          select 1
          from traps.diagnostics d
          where d.student_id = p.student_id
            and d.kind = 'baseline'
            and (d.started_at at time zone 'Asia/Kolkata')::date =
                (p.onboarding_completed_at at time zone 'Asia/Kolkata')::date
        )
    )
  into
    v_started,
    v_completed,
    v_skipped,
    v_pending,
    v_skipped_step1,
    v_skipped_step2,
    v_tips_muted,
    v_same_day_baseline
  from traps.prefs p;

  return jsonb_build_object(
    'started', coalesce(v_started, 0),
    'completed', coalesce(v_completed, 0),
    'skipped', coalesce(v_skipped, 0),
    'pending', coalesce(v_pending, 0),
    'skippedAtStep1', coalesce(v_skipped_step1, 0),
    'skippedAtStep2', coalesce(v_skipped_step2, 0),
    'tipsMutedCount', coalesce(v_tips_muted, 0),
    'sameDayBaselineCount', coalesce(v_same_day_baseline, 0)
  );
end;
$$;

revoke all on function study_api.onboarding_summary() from public, authenticated, anon, recall_web, recall_student;
grant execute on function study_api.onboarding_summary() to recall_lead;

commit;
