-- Scope traps.progress_bundle() to Mark sheet needs:
-- 1. Add internal helper traps.progress_home(p_student uuid) omitting unused paper and 7-day forecast queries.
-- 2. Replace traps.home() and traps.overview() in traps.progress_bundle() with traps.progress_home(v_student)
--    and an indexed conceptCount query matching traps.settings_counts().
-- Keeps traps.home(), traps.overview(), and traps.home_bundle() unchanged.
begin;

create or replace function traps.progress_home(p_student uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_today date := traps.today();
begin
  return (
    with totals as (
      select c.subject, sum(t.n)::int as total
      from (
        select p.concept_id, count(*) as n from traps.published p
        where p.kind = 'question' group by p.concept_id
      ) t join traps.concepts c using(concept_id)
      group by c.subject
    ),
    sched as materialized (
      select c.subject, s.interval_days, s.due_on,
        def.suspended_at, def.buried_until
      from traps.item_schedule s
      join traps.published p on p.item_id = s.item_id and p.kind = 'question'
      join traps.concepts c on c.concept_id = p.concept_id
      left join traps.item_deferrals def on def.student_id = s.student_id and def.item_id = s.item_id
      where s.student_id = p_student
    ),
    reg as (
      select t.subject, t.total, t.total - coalesce(s.seen, 0) as unseen,
        coalesce(s.slipping, 0) as slipping, coalesce(s.solid, 0) as solid, coalesce(s.holding, 0) as holding
      from totals t left join (
        select subject, count(*)::int as seen,
          count(*) filter (where due_on <= v_today + 7)::int as slipping,
          count(*) filter (where due_on > v_today + 7 and interval_days >= 21)::int as solid,
          count(*) filter (where due_on > v_today + 7 and interval_days < 21)::int as holding
        from sched group by subject
      ) s using(subject)
    ),
    blind as (
      select b.item_id, c.subject, c.title from traps.blind_spot_items(p_student) b
      join traps.concepts c on c.concept_id = b.concept_id
      where not exists (select 1 from traps.item_deferrals def
        where def.student_id = p_student and def.item_id = b.item_id
          and (def.suspended_at is not null or def.buried_until > v_today))
    )
    select jsonb_build_object(
      'today', v_today,
      'dueNow', (select count(*)::int from sched where due_on <= v_today and suspended_at is null and (buried_until is null or buried_until <= v_today)),
      'register', coalesce((select jsonb_agg(jsonb_build_object('subject', subject, 'total', total, 'unseen', unseen,
        'slipping', slipping, 'solid', solid, 'holding', holding) order by subject) from reg), '[]'::jsonb),
      'blindSpots', jsonb_build_object('count', (select count(*)::int from blind),
        'subjects', coalesce((select jsonb_agg(jsonb_build_object('subject', subject, 'count', n) order by n desc, subject)
          from (select subject, count(*)::int as n from blind group by subject) x), '[]'::jsonb)),
      'missReasons', coalesce((select jsonb_object_agg(miss_reason, n) from (
        select a.miss_reason, count(*)::int as n from traps.attempts a
        where a.student_id = p_student and a.miss_reason is not null and a.created_at > clock_timestamp() - interval '30 days'
        group by a.miss_reason) r), '{}'::jsonb)
    )
  );
end;
$$;

revoke all on function
  traps.progress_home(uuid)
  from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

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
  v_recent_mocks := traps.recent_mocks(10);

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

revoke all on function traps.progress_bundle()
  from public, authenticated, anon;
grant execute on function traps.progress_bundle()
  to recall_web, recall_student;

commit;
