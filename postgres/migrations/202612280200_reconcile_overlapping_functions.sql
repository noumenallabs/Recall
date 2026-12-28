-- Two pairs of migrations in this batch each replaced a whole function, so the later one
-- would drop the earlier one's change. These definitions carry both changes.
-- 1. traps.progress_bundle(): concept count without the overview (202612280107) and the
--    20-mock window for the filtered score curve (202612280106).
-- 2. traps.home_bundle(): single-pass queue counts (202612280104) and isRestDay (202612280103).
begin;

create or replace function traps.progress_bundle() returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_plan record;
  v_progress jsonb;
  v_home jsonb;
  v_onboarding jsonb;
  v_concept_count int;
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
  v_home := traps.progress_home(v_student);
  v_onboarding := traps.onboarding_state_with_plan(v_student, v_plan.daily_target);
  select count(*)::int
  into v_concept_count
  from traps.student_concepts sc
  join traps.concepts c on c.concept_id = sc.concept_id
  where sc.student_id = v_student;
  v_activity := traps.activity(60);
  v_readiness := traps.subject_readiness();
  v_profile := traps.study_profile_with_plan(
    v_student,
    v_plan.daily_target,
    v_plan.review_target,
    v_plan.new_target,
    v_plan.missed_days
  );
  v_recent_mocks := traps.recent_mocks(20);

  return jsonb_build_object(
    'progress', v_progress,
    'home', v_home,
    'onboarding', v_onboarding,
    'conceptCount', v_concept_count,
    'activity', v_activity,
    'readiness', v_readiness,
    'profile', v_profile,
    'recentMocks', v_recent_mocks
  );
end;
$$;

create or replace function traps.home_bundle(p_include_onboarding boolean default true) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_today date;
  v_recent_cutoff timestamptz;
  v_plan record;
  v_trap_summary jsonb;
  v_progress jsonb;
  v_home jsonb;
  v_activity jsonb;
  v_onboarding jsonb := null;
  v_recent_mistakes int;
  v_queues jsonb;
  v_resolved_issues int;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();
  v_today := traps.today();
  v_recent_cutoff := (v_today - 2)::timestamp at time zone 'Asia/Kolkata';
  select * into v_plan from traps.adaptive_daily_plan(v_student);

  v_trap_summary := traps.today_trap_summary();
  v_progress := traps.home_progress_with_plan(v_student, v_plan.daily_target, v_plan.is_rest_day);
  v_home := traps.home();
  v_activity := traps.activity(7);
  if coalesce(p_include_onboarding, false) then
    v_onboarding := traps.onboarding_state_with_plan(v_student, v_plan.daily_target);
  end if;

  select count(*)::int into v_recent_mistakes
  from (
    select a.item_id
    from traps.attempts a
    where a.student_id = v_student
      and a.created_at >= v_recent_cutoff
    group by a.item_id
    having not (array_agg(a.correct order by a.created_at desc, a.id desc))[1]
  ) l
  join traps.published p on p.item_id = l.item_id and p.kind = 'question'
  where not exists (select 1 from traps.item_deferrals def
    where def.student_id = v_student and def.item_id = l.item_id
      and (def.suspended_at is not null or def.buried_until > v_today));

  v_queues := jsonb_build_object(
    'slipping', coalesce((v_home->>'dueNow')::int, 0),
    'recentMistakes', v_recent_mistakes,
    'confidentMisses', coalesce((v_home->'blindSpots'->>'count')::int, 0)
  );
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

revoke all on function traps.progress_bundle(), traps.home_bundle(boolean)
  from public, authenticated, anon;
grant execute on function traps.progress_bundle(), traps.home_bundle(boolean)
  to recall_web, recall_student;

commit;
