begin;

-- Hoist traps.student_daily_size(v_student) out of the per-day HAVING clause in
-- traps.onboarding_state() so the adaptive daily quota is evaluated at most once
-- per call (and skipped entirely when the student has no daily attempts).
create or replace function traps.onboarding_state() returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_pref traps.prefs%rowtype;
  v_has_activity boolean;
  v_baseline_done boolean;
  v_max_daily_attempts bigint;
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
    select 1 from traps.diagnostics d
    where d.student_id = v_student and d.kind = 'baseline' and d.finished_at is not null
  );

  select coalesce(max(day_count), 0)
  into v_max_daily_attempts
  from (
    select count(*) as day_count
    from traps.attempts a
    where a.student_id = v_student and a.mode = 'daily'
    group by (a.created_at at time zone 'Asia/Kolkata')::date
  ) daily_counts;

  if v_max_daily_attempts = 0 then
    v_daily_done := false;
  else
    v_daily_done := v_max_daily_attempts >= traps.student_daily_size(v_student);
  end if;

  v_blind_spot_redone := exists (
    select 1 from traps.attempts p
    where p.student_id = v_student and p.mode = 'practice'
      and exists (
        select 1 from traps.attempts b
        where b.student_id = v_student and b.concept_id = p.concept_id
          and b.confidence = 'sure' and b.correct = false
          and (b.created_at < p.created_at or (b.created_at = p.created_at and b.id < p.id))
      )
  );

  v_gt_logged := exists (select 1 from traps.gt_logs g where g.student_id = v_student);

  return jsonb_build_object(
    'exam', v_pref.exam,
    'targetSitting', to_char(v_pref.target_sitting, 'YYYY-MM-DD'),
    'dailyMinutes', v_pref.daily_minutes,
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

revoke all on function traps.onboarding_state() from public, authenticated, anon;
grant execute on function traps.onboarding_state() to recall_web, recall_student;

commit;
