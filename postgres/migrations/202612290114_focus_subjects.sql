-- Persistent focus subjects for Today's paper:
-- Stores an optional subset of the 19 canonical NEET-PG / INI-CET subjects on traps.prefs.
-- NULL or empty means all 19 subjects. Due spaced-repetition reviews remain unfiltered.
begin;

-- 1. Add focus_subjects column to traps.prefs with canonical-subject check constraint
alter table traps.prefs
  add column if not exists focus_subjects text[];

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'prefs_focus_subjects_valid'
      and conrelid = 'traps.prefs'::regclass
  ) then
    alter table traps.prefs
      add constraint prefs_focus_subjects_valid check (
        focus_subjects is null
        or (
          cardinality(focus_subjects) > 0
          and focus_subjects <@ array[
            'Anatomy','Physiology','Biochemistry','Pathology','Microbiology',
            'Pharmacology','Forensic Medicine','Community Medicine','ENT',
            'Ophthalmology','Medicine','Surgery','Obstetrics & Gynaecology',
            'Pediatrics','Orthopaedics','Dermatology','Psychiatry',
            'Anaesthesia','Radiology'
          ]::text[]
        )
      );
  end if;
end;
$$;

-- 2. Extend traps.set_prefs with optional focus_subjects + explicit update flag
--    (backward compatible with 14-arg and shorter callers; p_update_focus_subjects=true allows clearing to NULL).
drop function if exists traps.set_prefs(
  text, boolean, text, text, boolean, text, int, int, int, int, text, boolean, text, text
);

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
  p_focus_subjects text[] default null,
  p_update_focus_subjects boolean default false
) returns void
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_enabled boolean;
  v_canonical constant text[] := array[
    'Anatomy','Physiology','Biochemistry','Pathology','Microbiology',
    'Pharmacology','Forensic Medicine','Community Medicine','ENT',
    'Ophthalmology','Medicine','Surgery','Obstetrics & Gynaecology',
    'Pediatrics','Orthopaedics','Dermatology','Psychiatry',
    'Anaesthesia','Radiology'
  ];
  v_focus text[] := null;
  v_should_update_focus boolean := coalesce(p_update_focus_subjects, false) or p_focus_subjects is not null;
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
    or (p_text_size is not null and p_text_size not in ('s', 'm', 'l')) then
    raise exception 'invalid preferences' using errcode = '22023';
  end if;

  if v_should_update_focus and p_focus_subjects is not null then
    if exists (
      select 1 from unnest(p_focus_subjects) as s(val)
      where s.val is null or not (s.val = any(v_canonical))
    ) then
      raise exception 'invalid focus subjects' using errcode = '22023';
    end if;

    select array_agg(c.val order by c.ord)
    into v_focus
    from unnest(v_canonical) with ordinality as c(val, ord)
    where c.val = any(p_focus_subjects);

    if v_focus is null or cardinality(v_focus) = 0 or cardinality(v_focus) = cardinality(v_canonical) then
      v_focus := null;
    end if;
  end if;

  v_enabled := case
    when p_reminder is null then false
    else p_reminder_enabled
  end;

  insert into traps.prefs (
    student_id, exam, show_marks, reminder, reminder_tz, reminder_enabled, reminder_channel,
    daily_new_cap, daily_review_cap, desired_retention, leech_threshold, leech_action,
    theme, text_size, focus_subjects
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
    case when v_should_update_focus then v_focus else null end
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
    focus_subjects = case
      when v_should_update_focus then v_focus
      else traps.prefs.focus_subjects
    end;
end;
$$;

revoke all on function traps.set_prefs(
  text, boolean, text, text, boolean, text, int, int, int, int, text, boolean, text, text, text[], boolean
) from public, authenticated, anon;
grant execute on function traps.set_prefs(
  text, boolean, text, text, boolean, text, int, int, int, int, text, boolean, text, text, text[], boolean
) to recall_web, recall_student;

-- 3. Extend traps.save_onboarding_paper with optional focus_subjects + explicit update flag
drop function if exists traps.save_onboarding_paper(text, date, int);

create or replace function traps.save_onboarding_paper(
  p_exam text,
  p_target_sitting date default null,
  p_daily_minutes int default null,
  p_focus_subjects text[] default null,
  p_update_focus_subjects boolean default false
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_min_date date;
  v_max_date date;
  v_canonical constant text[] := array[
    'Anatomy','Physiology','Biochemistry','Pathology','Microbiology',
    'Pharmacology','Forensic Medicine','Community Medicine','ENT',
    'Ophthalmology','Medicine','Surgery','Obstetrics & Gynaecology',
    'Pediatrics','Orthopaedics','Dermatology','Psychiatry',
    'Anaesthesia','Radiology'
  ];
  v_focus text[] := null;
  v_should_update_focus boolean := coalesce(p_update_focus_subjects, false) or p_focus_subjects is not null;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if p_exam is null or p_exam not in ('neetpg', 'inicet') then
    raise exception 'invalid exam' using errcode = '22023';
  end if;

  if p_daily_minutes is not null and (p_daily_minutes < 15 or p_daily_minutes > 360) then
    raise exception 'invalid daily minutes' using errcode = '22023';
  end if;

  v_min_date := date_trunc('month', traps.today())::date;
  v_max_date := (date_trunc('month', traps.today()) + interval '2 years')::date;

  if p_target_sitting is not null and (p_target_sitting < v_min_date or p_target_sitting > v_max_date) then
    raise exception 'target sitting out of range' using errcode = '22023';
  end if;

  if v_should_update_focus and p_focus_subjects is not null then
    if exists (
      select 1 from unnest(p_focus_subjects) as s(val)
      where s.val is null or not (s.val = any(v_canonical))
    ) then
      raise exception 'invalid focus subjects' using errcode = '22023';
    end if;

    select array_agg(c.val order by c.ord)
    into v_focus
    from unnest(v_canonical) with ordinality as c(val, ord)
    where c.val = any(p_focus_subjects);

    if v_focus is null or cardinality(v_focus) = 0 or cardinality(v_focus) = cardinality(v_canonical) then
      v_focus := null;
    end if;
  end if;

  v_student := gate.actor();

  insert into traps.prefs (
    student_id,
    exam,
    target_sitting,
    daily_minutes,
    focus_subjects,
    onboarding_step,
    onboarding_started_at
  )
  values (
    v_student,
    p_exam,
    p_target_sitting,
    coalesce(p_daily_minutes, 60)::smallint,
    case when v_should_update_focus then v_focus else null end,
    2,
    clock_timestamp()
  )
  on conflict (student_id) do update
    set exam = excluded.exam,
        target_sitting = excluded.target_sitting,
        daily_minutes = coalesce(p_daily_minutes::smallint, traps.prefs.daily_minutes),
        focus_subjects = case
          when v_should_update_focus then v_focus
          else traps.prefs.focus_subjects
        end,
        onboarding_step = 2,
        onboarding_started_at = coalesce(traps.prefs.onboarding_started_at, excluded.onboarding_started_at);

  return traps.onboarding_state();
end;
$$;

revoke all on function traps.save_onboarding_paper(text, date, int, text[], boolean)
  from public, authenticated, anon;
grant execute on function traps.save_onboarding_paper(text, date, int, text[], boolean)
  to recall_web, recall_student;

-- 4. Expose focusSubjects in traps.study_profile_with_plan,
--    traps.onboarding_state_with_plan, and traps.export_my_data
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
      'focusSubjects', to_jsonb(p.focus_subjects)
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
    'focusSubjects', null
  ));
end;
$$;

create or replace function traps.onboarding_state_with_plan(
  p_student uuid,
  p_daily_target int default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_pref traps.prefs%rowtype;
  v_has_activity boolean;
  v_baseline_done boolean;
  v_daily_done boolean := false;
  v_daily_size int;
  v_blind_spot_redone boolean;
  v_gt_logged boolean;
begin
  insert into traps.prefs (student_id, onboarding_started_at)
  values (p_student, clock_timestamp())
  on conflict (student_id) do update
    set onboarding_started_at = coalesce(traps.prefs.onboarding_started_at, excluded.onboarding_started_at)
  returning * into v_pref;

  v_has_activity :=
    exists (select 1 from traps.attempts where student_id = p_student)
    or exists (select 1 from traps.diagnostics where student_id = p_student)
    or exists (select 1 from traps.gt_logs where student_id = p_student);

  v_baseline_done := exists (
    select 1 from traps.diagnostics d
    where d.student_id = p_student and d.kind = 'baseline' and d.finished_at is not null
  );

  if exists (
    select 1 from traps.attempts a
    where a.student_id = p_student and a.mode = 'daily'
  ) then
    if p_daily_target is not null then
      v_daily_size := p_daily_target;
    else
      v_daily_size := traps.student_daily_size(p_student);
    end if;

    v_daily_done := exists (
      select 1 from traps.attempts a
      where a.student_id = p_student and a.mode = 'daily'
      group by (a.created_at at time zone 'Asia/Kolkata')::date
      having count(*) >= v_daily_size
    );
  end if;

  v_blind_spot_redone := exists (
    select 1 from traps.attempts p
    where p.student_id = p_student and p.mode = 'practice'
      and exists (
        select 1 from traps.attempts b
        where b.student_id = p_student and b.concept_id = p.concept_id
          and b.confidence = 'sure' and b.correct = false
          and (b.created_at < p.created_at or (b.created_at = p.created_at and b.id < p.id))
      )
  );

  v_gt_logged := exists (select 1 from traps.gt_logs g where g.student_id = p_student);

  return jsonb_build_object(
    'exam', v_pref.exam,
    'targetSitting', to_char(v_pref.target_sitting, 'YYYY-MM-DD'),
    'dailyMinutes', v_pref.daily_minutes,
    'focusSubjects', to_jsonb(v_pref.focus_subjects),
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
      select jsonb_agg(jsonb_build_object(
        'itemId', qn.item_id,
        'note', qn.note,
        'createdAt', qn.created_at,
        'updatedAt', qn.updated_at
      ) order by qn.updated_at desc, qn.item_id)
      from traps.question_notes qn where qn.student_id = v_student
    ), '[]'::jsonb),
    'questionHighlights', coalesce((
      select jsonb_agg(jsonb_build_object(
        'itemId', qh.item_id,
        'versionId', qh.version_id,
        'stem', qh.stem_ranges,
        'rationales', qh.rationale_ranges,
        'createdAt', qh.created_at,
        'updatedAt', qh.updated_at
      ) order by qh.updated_at desc, qh.item_id, qh.version_id)
      from traps.question_highlights qh where qh.student_id = v_student
    ), '[]'::jsonb),
    'bookmarkTags', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', bt.id,
        'label', bt.label,
        'createdAt', bt.created_at,
        'updatedAt', bt.updated_at
      ) order by bt.created_at asc, bt.id asc)
      from traps.bookmark_tags bt where bt.student_id = v_student
    ), '[]'::jsonb),
    'savedItemTags', coalesce((
      select jsonb_agg(jsonb_build_object(
        'itemId', sit.item_id,
        'tagKey', sit.tag_key,
        'createdAt', sit.created_at
      ) order by sit.created_at asc, sit.item_id asc, sit.tag_key asc)
      from traps.saved_item_tags sit where sit.student_id = v_student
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
        'weeklySchedule', to_jsonb(p.weekly_schedule),
        'dailyNewCap', p.daily_new_cap,
        'dailyReviewCap', p.daily_review_cap,
        'desiredRetention', p.desired_retention,
        'leechThreshold', p.leech_threshold,
        'leechAction', p.leech_action,
        'theme', p.theme,
        'textSize', p.text_size,
        'focusSubjects', to_jsonb(p.focus_subjects),
        'onboardingStartedAt', p.onboarding_started_at,
        'onboardingCompletedAt', p.onboarding_completed_at,
        'onboardingSkippedAt', p.onboarding_skipped_at
      )
      from traps.prefs p where p.student_id = v_student
    ), 'null'::jsonb)
  );
end;
$$;

-- 5. Filter Stage 1 and Stage 2 fresh items in traps.daily_set(boolean) via v_subject_rank
--    while keeping due spaced-repetition reviews unfiltered across all subjects.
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
  v_focus_subjects text[];
  v_subject_rank text[];
  v_plan record;
  v_daily_size int;
  v_review_cap int;
  v_review_cap_hit boolean := false;
  v_new_cap_hit boolean := false;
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
  v_total_items int := 0;
  v_empty_reason text := null;
  v_focus_shortfall boolean := false;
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

  select
    count(*)::int,
    count(*) filter (
      where exists (
        select 1 from traps.attempts prev
        where prev.student_id = v_student
          and prev.item_id = a.item_id
          and (prev.created_at < a.created_at or (prev.created_at = a.created_at and prev.id < a.id))
      )
      or (
        coalesce(s.reps, 0) + coalesce(s.lapses, 0) > 1
        and not exists (
          select 1 from traps.attempts later
          where later.student_id = v_student
            and later.item_id = a.item_id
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

  -- Due-only fast path: pick up to v_review_cap eligible due reviews across ALL subjects.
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
      coalesce(jsonb_agg(qv.view order by k.k1, k.h1, k.h2, k.item_id), '[]'::jsonb),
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
    select case when cardinality(p.focus_subjects) > 0 then p.focus_subjects else null end
    into v_focus_subjects
    from traps.prefs p
    where p.student_id = v_student;

    select exists (
      select 1 from traps.student_concepts sc
      where sc.student_id = v_student and sc.cleared_at is null
    ) into v_has_open_traps;

    select coalesce(array_agg(ex.item_id), '{}'::uuid[])
    into v_excluded
    from (
      select s.item_id from traps.item_schedule s where s.student_id = v_student
      union
      select a.item_id from traps.attempts a where a.student_id = v_student
      union
      select def.item_id from traps.item_deferrals def
      where def.student_id = v_student
        and (def.suspended_at is not null or def.buried_until > v_day)
      union
      select u.item_id from unnest(v_reserved) as u(item_id) where u.item_id is not null
    ) ex;

    -- Filter v_subject_rank to focus_subjects (when active) before Stage 1 and Stage 2
    -- lateral joins so both stages stay within existing query latency budgets.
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
      where v_focus_subjects is null or c.subject = any(v_focus_subjects)
      group by c.subject
    ) sr;

    -- Stage 1: open-trap concepts only, bounded to at most v_need items per subject.
    if v_has_open_traps and cardinality(v_subject_rank) > 0 then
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

    -- Stage 2: non-trap concepts only when Stage 1 yields fewer than v_need items,
    -- bounded to at most v_stage2_need items per subject in subject_rank order.
    if v_stage1_count < v_need and cardinality(v_subject_rank) > 0 then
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

    v_focus_shortfall := v_focus_subjects is not null and (v_stage1_count + v_stage2_count) < v_need;
  end if;

  -- Overflow due reviews across ALL subjects when no explicit review cap is set.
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
      coalesce(jsonb_agg(qv.view order by k.k1, k.h1, k.h2, k.item_id), '[]'::jsonb),
      count(*)::int
    into v_overflow_items, v_overflow_count
    from due_overflow k
    join traps.question_views(array(select item_id from due_overflow)) qv on qv.item_id = k.item_id;
  end if;

  v_total_items := v_due + v_overflow_count + v_stage1_count + v_stage2_count;
  if v_total_items = 0 then
    v_empty_reason := case
      when v_review_cap_hit or v_new_cap_hit then 'cap_reached'
      else 'no_items_available'
    end;
  end if;

  return jsonb_build_object(
    'items', v_due_items || v_overflow_items || v_stage1_items || v_stage2_items,
    'due', v_due + v_overflow_count,
    'fresh', v_stage1_count + v_stage2_count,
    'doneToday', v_done,
    'doneReviewsToday', v_done_reviews,
    'doneNewToday', v_done_new,
    'size', v_daily_size,
    'extra', p_extra,
    'emptyReason', v_empty_reason
  ) || case when v_focus_shortfall then jsonb_build_object('focusShortfall', true) else '{}'::jsonb end;
end;
$$;

-- Keep internal helpers closed to application roles.
revoke all on function traps.study_profile_with_plan(uuid, int, int, int, int),
  traps.onboarding_state_with_plan(uuid, int)
  from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

commit;
