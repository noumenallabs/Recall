-- Extend traps.progress_bundle() to include traps.recent_mocks(10) so the Mark sheet
-- Trends tab renders the timed mock trajectory chart without an extra round trip.
begin;

create or replace function traps.progress_bundle() returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_plan record;
  v_progress jsonb;
  v_home jsonb;
  v_onboarding jsonb;
  v_overview jsonb;
  v_activity jsonb;
  v_readiness jsonb;
  v_profile jsonb;
  v_recent_mocks jsonb;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();
  select * into v_plan from traps.adaptive_daily_plan(v_student);

  v_progress := traps.progress_with_plan(v_student, v_plan.daily_target, v_plan.missed_days);
  v_home := traps.home();
  v_onboarding := traps.onboarding_state_with_plan(v_student, v_plan.daily_target);
  v_overview := traps.overview();
  v_activity := traps.activity(60);
  v_readiness := traps.subject_readiness();
  v_profile := traps.study_profile_with_plan(
    v_student,
    v_plan.daily_target,
    v_plan.review_target,
    v_plan.new_target,
    v_plan.missed_days
  );
  v_recent_mocks := traps.recent_mocks(10);

  return jsonb_build_object(
    'progress', v_progress,
    'home', v_home,
    'onboarding', v_onboarding,
    'overview', v_overview,
    'activity', v_activity,
    'readiness', v_readiness,
    'profile', v_profile,
    'recentMocks', v_recent_mocks
  );
end;
$$;

revoke all on function traps.progress_bundle()
  from public, authenticated, anon;
grant execute on function traps.progress_bundle()
  to recall_web, recall_student;

commit;
