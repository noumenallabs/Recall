-- Single-pass SQL rewrites for blind-spot detection, home summary, revision queues,
-- and shared queue counts inside traps.home_bundle().
--
-- 1. traps.blind_spot_items_with_last(p_student) aggregates traps.attempts in one
--    GROUP BY a.item_id pass over attempts_student_item_flags_idx and joins
--    traps.published directly (kind = 'question'), returning (item_id, concept_id, last_at).
-- 2. traps.blind_spot_items(p_student) delegates to the single-pass helper.
-- 3. traps.queue_items(p_student, p_queue) pushes the 3-day Asia/Kolkata cutoff into
--    the traps.attempts scan for recent_mistakes (using attempts_student_created_idx)
--    and uses blind_spot_items_with_last() for confident_misses without correlated max().
-- 4. traps.queue_counts() computes slipping, recentMistakes, and confidentMisses directly
--    without calling sorted traps.queue_items().
-- 5. traps.home() materializes the blind CTE (1 blind-spot evaluation instead of 2) and
--    computes the 7-day forecast in one GROUP BY due_on pass over sched.
-- 6. traps.home_bundle() derives slipping and confidentMisses from v_home and runs only
--    the bounded 3-day recentMistakes count, cutting blind-spot evaluations from 3 to 1.
begin;

-- Plain SQL STABLE helper (inlinable into SECURITY DEFINER callers, revoked from all roles).
create or replace function traps.blind_spot_items_with_last(p_student uuid)
returns table (item_id uuid, concept_id text, last_at timestamptz)
language sql stable as $$
  select agg.item_id, agg.concept_id, agg.last_at
  from (
    select
      a.item_id,
      (array_agg(a.concept_id order by a.created_at desc, a.id desc))[1] as concept_id,
      max(a.created_at) as last_at
    from traps.attempts a
    where a.student_id = p_student
    group by a.item_id
    having not (array_agg(a.correct order by a.created_at desc, a.id desc))[1]
      and max(a.created_at) filter (where not a.correct and a.confidence = 'sure')
          > coalesce(max(a.created_at) filter (where a.correct), '-infinity'::timestamptz)
  ) agg
  join traps.published p on p.item_id = agg.item_id and p.kind = 'question'
$$;

revoke all on function
  traps.blind_spot_items_with_last(uuid)
  from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

create or replace function traps.blind_spot_items(p_student uuid)
returns table (item_id uuid, concept_id text)
language sql stable security definer set search_path = pg_catalog, gate, traps as $$
  select b.item_id, b.concept_id
  from traps.blind_spot_items_with_last(p_student) b
$$;

create or replace function traps.queue_items(p_student uuid, p_queue text)
returns table(item_id uuid, concept_id text, sort_at timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_today date := traps.today();
  v_recent_cutoff timestamptz := (v_today - 2)::timestamp at time zone 'Asia/Kolkata';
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
          and a.created_at >= v_recent_cutoff
        order by a.item_id, a.created_at desc, a.id desc
      ) l
      join traps.published p on p.item_id = l.item_id and p.kind = 'question'
      where not l.correct
        and not exists (select 1 from traps.item_deferrals def
          where def.student_id = p_student and def.item_id = l.item_id
            and (def.suspended_at is not null or def.buried_until > v_today))
      order by l.created_at desc, l.item_id;
  elsif p_queue = 'confident_misses' then
    return query
      select b.item_id, b.concept_id, b.last_at as sort_at
      from traps.blind_spot_items_with_last(p_student) b
      where not exists (select 1 from traps.item_deferrals def
        where def.student_id = p_student and def.item_id = b.item_id
          and (def.suspended_at is not null or def.buried_until > v_today))
      order by b.last_at desc, b.item_id;
  else
    raise exception 'invalid queue' using errcode = '22023';
  end if;
end;
$$;

create or replace function traps.queue_counts() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_today date := traps.today();
  v_recent_cutoff timestamptz := (v_today - 2)::timestamp at time zone 'Asia/Kolkata';
  v_slipping int;
  v_recent_mistakes int;
  v_confident_misses int;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();

  select count(*)::int into v_slipping
  from traps.item_schedule s
  join traps.published p on p.item_id = s.item_id and p.kind = 'question'
  where s.student_id = v_student and s.due_on <= v_today
    and not exists (select 1 from traps.item_deferrals def
      where def.student_id = v_student and def.item_id = s.item_id
        and (def.suspended_at is not null or def.buried_until > v_today));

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

  select count(*)::int into v_confident_misses
  from traps.blind_spot_items_with_last(v_student) b
  where not exists (select 1 from traps.item_deferrals def
    where def.student_id = v_student and def.item_id = b.item_id
      and (def.suspended_at is not null or def.buried_until > v_today));

  return jsonb_build_object(
    'slipping', v_slipping,
    'recentMistakes', v_recent_mistakes,
    'confidentMisses', v_confident_misses
  );
end;
$$;

create or replace function traps.home() returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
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
      where s.student_id = v_student
    ),
    forecast_counts as (
      select due_on, count(*)::int as n
      from sched
      where suspended_at is null
        and due_on between v_today + 1 and v_today + 7
      group by due_on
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
    paper as (
      select a.correct, a.confidence, a.miss_reason, a.created_at, a.id, a.chosen,
        case when p.version_id is null then null when traps.question_selection_kind(p.body) = 'single'
          then (traps.question_answer_indices(p.body))[1] else null end as key,
        coalesce(jsonb_array_length(p.body->'options'), 0) as n_options,
        case when p.version_id is not null then a.choice_indices else '{}'::int[] end as selected_indices,
        coalesce(traps.question_answer_indices(p.body), '{}'::int[]) as answer_indices
      from traps.attempts a left join traps.published p on p.item_id = a.item_id and p.version_id = a.version_id
      where a.student_id = v_student and a.mode = 'daily'
        and a.created_at >= v_day_start and a.created_at < v_day_end
    ),
    blind as materialized (
      select b.item_id, c.subject, c.title from traps.blind_spot_items(v_student) b
      join traps.concepts c on c.concept_id = b.concept_id
      where not exists (select 1 from traps.item_deferrals def
        where def.student_id = v_student and def.item_id = b.item_id
          and (def.suspended_at is not null or def.buried_until > v_today))
    )
    select jsonb_build_object(
      'today', v_today,
      'dueNow', (select count(*)::int from sched where due_on <= v_today and suspended_at is null and (buried_until is null or buried_until <= v_today)),
      'forecast', (
        select jsonb_agg(jsonb_build_object('day', d::date, 'count', coalesce(fc.n, 0)) order by d)
        from generate_series(v_today + 1, v_today + 7, interval '1 day') d
        left join forecast_counts fc on fc.due_on = d::date
      ),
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
        group by a.miss_reason) r), '{}'::jsonb)
    )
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
  v_progress := traps.home_progress_with_plan(v_student, v_plan.daily_target);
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

commit;
