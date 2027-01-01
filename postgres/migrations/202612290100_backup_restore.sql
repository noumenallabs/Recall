-- Transactional JSON backup restore with dry-run preview, mode choice, and versioned export.
-- 1. Adds schemaVersion = 1 to traps.export_my_data().
-- 2. Adds traps.restore_my_data(p_payload jsonb, p_mode text, p_dry_run boolean)
--    scoped strictly to gate.actor() with full preference validation and safe
--    skipping of retired/unknown item_id, version_id, and concept_id references.

begin;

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
    'schemaVersion', 1,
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
        'onboardingStartedAt', p.onboarding_started_at,
        'onboardingCompletedAt', p.onboarding_completed_at,
        'onboardingSkippedAt', p.onboarding_skipped_at
      )
      from traps.prefs p where p.student_id = v_student
    ), 'null'::jsonb)
  );
end;
$$;

revoke all on function traps.export_my_data() from public, authenticated, anon;
grant execute on function traps.export_my_data() to recall_web, recall_student;

create or replace function traps.restore_my_data(
  p_payload jsonb,
  p_mode text default 'merge',
  p_dry_run boolean default true
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_schema_version int;
  v_has_domain boolean := false;
  v_prefs jsonb;
  v_prefs_count int := 0;

  -- Validated preference fields
  v_exam text := 'neetpg';
  v_show_marks boolean := false;
  v_reminder text := null;
  v_reminder_tz text := 'Asia/Kolkata';
  v_reminder_enabled boolean := false;
  v_reminder_channel text := 'email';
  v_target_sitting date := null;
  v_daily_minutes int := 60;
  v_weekly_schedule smallint[] := null;
  v_weekly_sum int := 0;
  v_weekly_day int;
  v_daily_new_cap int := null;
  v_daily_review_cap int := null;
  v_desired_retention int := 90;
  v_leech_threshold int := 8;
  v_leech_action text := 'suspend';
  v_theme text := 'system';
  v_text_size text := 'm';
  v_onboarding_started_at timestamptz := null;
  v_onboarding_completed_at timestamptz := null;
  v_onboarding_skipped_at timestamptz := null;

  -- Domain arrays
  v_gt_logs jsonb;
  v_entries jsonb;
  v_student_concepts jsonb;
  v_attempts jsonb;
  v_schedule jsonb;
  v_diagnostics jsonb;
  v_question_notes jsonb;
  v_question_highlights jsonb;
  v_bookmark_tags jsonb;
  v_saved_item_tags jsonb;

  -- Counters
  c_gt_logs int := 0;
  c_entries int := 0;
  c_student_concepts int := 0;
  c_attempts int := 0;
  c_schedule int := 0;
  c_diagnostics int := 0;
  c_question_notes int := 0;
  c_question_highlights int := 0;
  c_bookmark_tags int := 0;
  c_saved_item_tags int := 0;

  s_entries int := 0;
  s_student_concepts int := 0;
  s_attempts int := 0;
  s_schedule int := 0;
  s_diagnostics int := 0;
  s_question_notes int := 0;
  s_question_highlights int := 0;
  s_saved_item_tags int := 0;

  v_retired_items text[] := '{}';
  v_retired_concepts text[] := '{}';

  -- Loop variables
  rec jsonb;
  v_old_id uuid;
  v_new_id uuid;
  v_owner uuid;
  v_gt_id uuid;
  v_mapped_gt_id uuid;
  v_item_id uuid;
  v_version_id uuid;
  v_concept_id text;
  v_not_listed_subject text;
  v_question_no text;
  v_key_disputed boolean;
  v_created_at timestamptz;
  v_updated_at timestamptz;
  v_taken_on date;
  v_next_gt_on date;
  v_answered int;
  v_flagged int;
  v_platform text;
  v_name text;
  v_request_key uuid;
  v_first_logged_at timestamptz;
  v_times_logged int;
  v_cleared_at timestamptz;
  v_chosen int;
  v_correct boolean;
  v_confidence text;
  v_attempt_mode text;
  v_miss_reason text;
  v_choice_indices int[];
  v_result_due_on date;
  v_result_cleared boolean;
  v_elapsed_ms int;
  v_interval_days int;
  v_due_on date;
  v_reps int;
  v_lapses int;
  v_last_at timestamptz;
  v_diag_kind text;
  v_diag_started_at timestamptz;
  v_diag_finished_at timestamptz;
  v_raw_item_ids uuid[];
  v_raw_version_ids uuid[];
  v_filtered_item_ids uuid[];
  v_filtered_version_ids uuid[];
  v_idx int;
  v_note text;
  v_stem_ranges jsonb;
  v_rationale_ranges jsonb;
  v_tag_label text;
  v_tag_key text;
  v_mapped_tag_id uuid;
  v_existing_tag_id uuid;
  v_exists boolean;

  -- In-memory ID maps (old uuid text -> new uuid text)
  v_gt_map jsonb := '{}'::jsonb;
  v_tag_map jsonb := '{}'::jsonb;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if p_mode is null or p_mode not in ('merge', 'replace', 'settings') then
    raise exception 'invalid restore mode' using errcode = '22023';
  end if;

  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'invalid backup payload' using errcode = '22023';
  end if;

  -- Accept schemaVersion = 1 or legacy unversioned (omitted/null)
  if p_payload ? 'schemaVersion' and p_payload->'schemaVersion' <> 'null'::jsonb then
    if jsonb_typeof(p_payload->'schemaVersion') <> 'number'
       or (p_payload->>'schemaVersion') !~ '^[0-9]+$' then
      raise exception 'unsupported backup schema version' using errcode = '22023';
    end if;
    v_schema_version := (p_payload->>'schemaVersion')::int;
    if v_schema_version <> 1 then
      raise exception 'unsupported backup schema version' using errcode = '22023';
    end if;
  else
    v_schema_version := null;
  end if;

  -- Require at least one recognized domain key
  if (p_payload ? 'gtLogs') or (p_payload ? 'entries') or (p_payload ? 'studentConcepts')
     or (p_payload ? 'attempts') or (p_payload ? 'schedule') or (p_payload ? 'diagnostics')
     or (p_payload ? 'questionNotes') or (p_payload ? 'questionHighlights')
     or (p_payload ? 'bookmarkTags') or (p_payload ? 'savedItemTags')
     or (p_payload ? 'prefs') then
    v_has_domain := true;
  end if;

  if not v_has_domain then
    raise exception 'invalid backup payload' using errcode = '22023';
  end if;

  v_student := gate.actor();

  -- Validate domain container types
  v_gt_logs := coalesce(p_payload->'gtLogs', '[]'::jsonb);
  v_entries := coalesce(p_payload->'entries', '[]'::jsonb);
  v_student_concepts := coalesce(p_payload->'studentConcepts', '[]'::jsonb);
  v_attempts := coalesce(p_payload->'attempts', '[]'::jsonb);
  v_schedule := coalesce(p_payload->'schedule', '[]'::jsonb);
  v_diagnostics := coalesce(p_payload->'diagnostics', '[]'::jsonb);
  v_question_notes := coalesce(p_payload->'questionNotes', '[]'::jsonb);
  v_question_highlights := coalesce(p_payload->'questionHighlights', '[]'::jsonb);
  v_bookmark_tags := coalesce(p_payload->'bookmarkTags', '[]'::jsonb);
  v_saved_item_tags := coalesce(p_payload->'savedItemTags', '[]'::jsonb);

  if jsonb_typeof(v_gt_logs) <> 'array'
     or jsonb_typeof(v_entries) <> 'array'
     or jsonb_typeof(v_student_concepts) <> 'array'
     or jsonb_typeof(v_attempts) <> 'array'
     or jsonb_typeof(v_schedule) <> 'array'
     or jsonb_typeof(v_diagnostics) <> 'array'
     or jsonb_typeof(v_question_notes) <> 'array'
     or jsonb_typeof(v_question_highlights) <> 'array'
     or jsonb_typeof(v_bookmark_tags) <> 'array'
     or jsonb_typeof(v_saved_item_tags) <> 'array' then
    raise exception 'invalid backup payload' using errcode = '22023';
  end if;

  -- Validate all 19 preferences fields against traps.set_prefs / traps.prefs rules
  v_prefs := p_payload->'prefs';
  if v_prefs is not null and v_prefs <> 'null'::jsonb then
    if jsonb_typeof(v_prefs) <> 'object' then
      raise exception 'invalid preferences' using errcode = '22023';
    end if;

    -- Count recognized preference keys present
    select count(*)::int into v_prefs_count
    from unnest(array[
      'exam','showMarks','reminder','reminderTz','reminderEnabled','reminderChannel',
      'targetSitting','dailyMinutes','weeklySchedule','dailyNewCap','dailyReviewCap',
      'desiredRetention','leechThreshold','leechAction','theme','textSize',
      'onboardingStartedAt','onboardingCompletedAt','onboardingSkippedAt'
    ]) as k
    where v_prefs ? k;

    if v_prefs ? 'exam' and v_prefs->'exam' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'exam') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_exam := v_prefs->>'exam';
    end if;

    if v_prefs ? 'showMarks' and v_prefs->'showMarks' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'showMarks') <> 'boolean' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_show_marks := (v_prefs->>'showMarks')::boolean;
    end if;

    if v_prefs ? 'reminder' and v_prefs->'reminder' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'reminder') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_reminder := v_prefs->>'reminder';
    end if;

    if v_prefs ? 'reminderTz' and v_prefs->'reminderTz' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'reminderTz') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_reminder_tz := btrim(v_prefs->>'reminderTz');
    end if;

    if v_prefs ? 'reminderEnabled' and v_prefs->'reminderEnabled' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'reminderEnabled') <> 'boolean' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_reminder_enabled := (v_prefs->>'reminderEnabled')::boolean;
    end if;

    if v_prefs ? 'reminderChannel' and v_prefs->'reminderChannel' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'reminderChannel') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_reminder_channel := v_prefs->>'reminderChannel';
    end if;

    if v_prefs ? 'targetSitting' and v_prefs->'targetSitting' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'targetSitting') <> 'string'
         or (v_prefs->>'targetSitting') !~ '^\d{4}-\d{2}-\d{2}$' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_target_sitting := (v_prefs->>'targetSitting')::date;
    end if;

    if v_prefs ? 'dailyMinutes' and v_prefs->'dailyMinutes' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'dailyMinutes') <> 'number'
         or (v_prefs->>'dailyMinutes') !~ '^-?[0-9]+$' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_daily_minutes := (v_prefs->>'dailyMinutes')::int;
    end if;

    if v_prefs ? 'weeklySchedule' and v_prefs->'weeklySchedule' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'weeklySchedule') <> 'array'
         or jsonb_array_length(v_prefs->'weeklySchedule') <> 7 then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_weekly_schedule := '{}';
      v_weekly_sum := 0;
      for v_idx in 0..6 loop
        if jsonb_typeof((v_prefs->'weeklySchedule')->v_idx) <> 'number'
           or ((v_prefs->'weeklySchedule')->>v_idx) !~ '^-?[0-9]+$' then
          raise exception 'invalid preferences' using errcode = '22023';
        end if;
        v_weekly_day := ((v_prefs->'weeklySchedule')->>v_idx)::int;
        if v_weekly_day <> 0 and (v_weekly_day < 15 or v_weekly_day > 360) then
          raise exception 'invalid preferences' using errcode = '22023';
        end if;
        v_weekly_sum := v_weekly_sum + v_weekly_day;
        v_weekly_schedule := array_append(v_weekly_schedule, v_weekly_day::smallint);
      end loop;
      if v_weekly_sum <= 0 then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
    end if;

    if v_prefs ? 'dailyNewCap' and v_prefs->'dailyNewCap' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'dailyNewCap') <> 'number'
         or (v_prefs->>'dailyNewCap') !~ '^-?[0-9]+$' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_daily_new_cap := (v_prefs->>'dailyNewCap')::int;
    end if;

    if v_prefs ? 'dailyReviewCap' and v_prefs->'dailyReviewCap' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'dailyReviewCap') <> 'number'
         or (v_prefs->>'dailyReviewCap') !~ '^-?[0-9]+$' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_daily_review_cap := (v_prefs->>'dailyReviewCap')::int;
    end if;

    if v_prefs ? 'desiredRetention' and v_prefs->'desiredRetention' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'desiredRetention') <> 'number'
         or (v_prefs->>'desiredRetention') !~ '^-?[0-9]+$' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_desired_retention := (v_prefs->>'desiredRetention')::int;
    end if;

    if v_prefs ? 'leechThreshold' and v_prefs->'leechThreshold' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'leechThreshold') <> 'number'
         or (v_prefs->>'leechThreshold') !~ '^-?[0-9]+$' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_leech_threshold := (v_prefs->>'leechThreshold')::int;
    end if;

    if v_prefs ? 'leechAction' and v_prefs->'leechAction' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'leechAction') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_leech_action := v_prefs->>'leechAction';
    end if;

    if v_prefs ? 'theme' and v_prefs->'theme' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'theme') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_theme := v_prefs->>'theme';
    end if;

    if v_prefs ? 'textSize' and v_prefs->'textSize' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'textSize') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_text_size := v_prefs->>'textSize';
    end if;

    if v_prefs ? 'onboardingStartedAt' and v_prefs->'onboardingStartedAt' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'onboardingStartedAt') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_onboarding_started_at := (v_prefs->>'onboardingStartedAt')::timestamptz;
    end if;

    if v_prefs ? 'onboardingCompletedAt' and v_prefs->'onboardingCompletedAt' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'onboardingCompletedAt') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_onboarding_completed_at := (v_prefs->>'onboardingCompletedAt')::timestamptz;
    end if;

    if v_prefs ? 'onboardingSkippedAt' and v_prefs->'onboardingSkippedAt' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'onboardingSkippedAt') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_onboarding_skipped_at := (v_prefs->>'onboardingSkippedAt')::timestamptz;
    end if;

    -- Range and enum checks matching traps.set_prefs and traps.prefs constraints
    if v_exam not in ('neetpg', 'inicet')
       or (v_reminder is not null and v_reminder !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
       or length(v_reminder_tz) < 1 or length(v_reminder_tz) > 64
       or v_reminder_channel not in ('email', 'push')
       or v_daily_minutes < 15 or v_daily_minutes > 360
       or (v_daily_new_cap is not null and (v_daily_new_cap < 0 or v_daily_new_cap > 200))
       or (v_daily_review_cap is not null and (v_daily_review_cap < 1 or v_daily_review_cap > 500))
       or v_desired_retention < 75 or v_desired_retention > 95
       or v_leech_threshold < 2 or v_leech_threshold > 20
       or v_leech_action not in ('warn', 'suspend', 'off')
       or v_theme not in ('system', 'light', 'dark')
       or v_text_size not in ('s', 'm', 'l') then
      raise exception 'invalid preferences' using errcode = '22023';
    end if;

    if v_reminder is null then
      v_reminder_enabled := false;
    end if;
  end if;

  -- In replace mode (when executing), wipe existing student data first inside this transaction
  if not p_dry_run and p_mode = 'replace' then
    perform traps.delete_my_data();
  end if;

  -- 1. Prefs (applies in all modes when prefs object is present)
  if not p_dry_run and v_prefs is not null and v_prefs <> 'null'::jsonb then
    insert into traps.prefs (
      student_id, exam, show_marks, reminder, reminder_tz, reminder_enabled, reminder_channel,
      target_sitting, daily_minutes, weekly_schedule, daily_new_cap, daily_review_cap,
      desired_retention, leech_threshold, leech_action, theme, text_size,
      onboarding_started_at, onboarding_completed_at, onboarding_skipped_at
    )
    values (
      v_student, v_exam, v_show_marks, v_reminder, v_reminder_tz, v_reminder_enabled, v_reminder_channel,
      v_target_sitting, v_daily_minutes::smallint, v_weekly_schedule, v_daily_new_cap::smallint, v_daily_review_cap::smallint,
      v_desired_retention::smallint, v_leech_threshold::smallint, v_leech_action, v_theme, v_text_size,
      v_onboarding_started_at, v_onboarding_completed_at, v_onboarding_skipped_at
    )
    on conflict (student_id) do update set
      exam = excluded.exam,
      show_marks = excluded.show_marks,
      reminder = excluded.reminder,
      reminder_tz = excluded.reminder_tz,
      reminder_enabled = excluded.reminder_enabled,
      reminder_channel = excluded.reminder_channel,
      target_sitting = excluded.target_sitting,
      daily_minutes = excluded.daily_minutes,
      weekly_schedule = excluded.weekly_schedule,
      daily_new_cap = excluded.daily_new_cap,
      daily_review_cap = excluded.daily_review_cap,
      desired_retention = excluded.desired_retention,
      leech_threshold = excluded.leech_threshold,
      leech_action = excluded.leech_action,
      theme = excluded.theme,
      text_size = excluded.text_size,
      onboarding_started_at = excluded.onboarding_started_at,
      onboarding_completed_at = excluded.onboarding_completed_at,
      onboarding_skipped_at = excluded.onboarding_skipped_at;
  end if;

  -- Settings-only mode stops here when executing (dry-run still computes all domain counts for preview)
  if not p_dry_run and p_mode = 'settings' then
    return jsonb_build_object(
      'dryRun', false,
      'mode', p_mode,
      'schemaVersion', v_schema_version,
      'counts', jsonb_build_object(
        'gtLogs', 0,
        'entries', 0,
        'studentConcepts', 0,
        'attempts', 0,
        'schedule', 0,
        'diagnostics', 0,
        'questionNotes', 0,
        'questionHighlights', 0,
        'bookmarkTags', 0,
        'savedItemTags', 0,
        'prefs', v_prefs_count
      ),
      'skipped', jsonb_build_object(
        'total', 0,
        'entries', 0,
        'studentConcepts', 0,
        'attempts', 0,
        'schedule', 0,
        'diagnostics', 0,
        'questionNotes', 0,
        'questionHighlights', 0,
        'savedItemTags', 0,
        'retiredItems', '[]'::jsonb,
        'retiredConcepts', '[]'::jsonb
      )
    );
  end if;

  -- 2. gtLogs
  for rec in select value from jsonb_array_elements(v_gt_logs) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid gt log record' using errcode = '22023';
    end if;
    v_old_id := (rec->>'id')::uuid;
    v_platform := btrim(coalesce(rec->>'platform', ''));
    v_name := btrim(coalesce(rec->>'name', ''));
    v_taken_on := (rec->>'taken_on')::date;
    v_next_gt_on := nullif(rec->>'next_gt_on', '')::date;
    v_answered := case when rec ? 'answered' and rec->'answered' <> 'null'::jsonb then (rec->>'answered')::int else null end;
    v_flagged := case when rec ? 'flagged' and rec->'flagged' <> 'null'::jsonb then (rec->>'flagged')::int else null end;
    v_created_at := coalesce(nullif(rec->>'created_at', '')::timestamptz, now());
    v_request_key := nullif(rec->>'request_key', '')::uuid;

    if length(v_platform) < 1 or length(v_platform) > 40
       or length(v_name) < 1 or length(v_name) > 80
       or v_taken_on is null
       or (v_answered is not null and (v_answered < 0 or v_answered > 300))
       or (v_flagged is not null and (v_flagged < 0 or v_flagged > 300))
       or (v_flagged is not null and v_answered is not null and v_flagged > v_answered) then
      raise exception 'invalid gt log record' using errcode = '22023';
    end if;

    if p_dry_run then
      v_gt_map := v_gt_map || jsonb_build_object(v_old_id::text, v_old_id::text);
      c_gt_logs := c_gt_logs + 1;
    else
      select g.student_id into v_owner from traps.gt_logs g where g.id = v_old_id;
      if v_owner = v_student then
        -- Already exists for this student in merge mode
        v_gt_map := v_gt_map || jsonb_build_object(v_old_id::text, v_old_id::text);
      else
        v_new_id := case when v_owner is null then v_old_id else gen_random_uuid() end;
        -- Avoid request_key collision if re-importing
        if v_request_key is not null and exists (
          select 1 from traps.gt_logs where student_id = v_student and request_key = v_request_key
        ) then
          v_request_key := null;
        end if;
        insert into traps.gt_logs (id, student_id, platform, name, taken_on, next_gt_on, answered, flagged, created_at, request_key)
        values (v_new_id, v_student, v_platform, v_name, v_taken_on, v_next_gt_on, v_answered, v_flagged, v_created_at, v_request_key);
        v_gt_map := v_gt_map || jsonb_build_object(v_old_id::text, v_new_id::text);
        c_gt_logs := c_gt_logs + 1;
      end if;
    end if;
  end loop;

  -- 3. entries
  for rec in select value from jsonb_array_elements(v_entries) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid entry record' using errcode = '22023';
    end if;
    v_old_id := (rec->>'id')::uuid;
    v_gt_id := (rec->>'gt_id')::uuid;
    v_concept_id := nullif(rec->>'concept_id', '');
    v_not_listed_subject := nullif(rec->>'not_listed_subject', '');
    v_question_no := nullif(rec->>'question_no', '');
    v_key_disputed := coalesce((rec->>'key_disputed')::boolean, false);
    v_created_at := coalesce(nullif(rec->>'created_at', '')::timestamptz, now());
    v_request_key := nullif(rec->>'request_key', '')::uuid;

    if (v_concept_id is null) = (v_not_listed_subject is null)
       or (v_question_no is not null and length(v_question_no) > 12) then
      raise exception 'invalid entry record' using errcode = '22023';
    end if;

    -- Resolve gt_id through map (or existing student gt_log in merge mode)
    v_mapped_gt_id := nullif(v_gt_map->>(v_gt_id::text), '')::uuid;
    if v_mapped_gt_id is null and exists (
      select 1 from traps.gt_logs where id = v_gt_id and student_id = v_student
    ) then
      v_mapped_gt_id := v_gt_id;
    end if;

    if v_mapped_gt_id is null then
      s_entries := s_entries + 1;
      continue;
    end if;

    if v_concept_id is not null and not exists (
      select 1 from traps.concepts where concept_id = v_concept_id
    ) then
      s_entries := s_entries + 1;
      if not (v_concept_id = any(v_retired_concepts)) and cardinality(v_retired_concepts) < 50 then
        v_retired_concepts := array_append(v_retired_concepts, v_concept_id);
      end if;
      continue;
    end if;

    if p_dry_run then
      c_entries := c_entries + 1;
    else
      select e.student_id into v_owner from traps.entries e where e.id = v_old_id;
      if v_owner = v_student then
        continue;
      end if;
      v_new_id := case when v_owner is null then v_old_id else gen_random_uuid() end;
      if v_request_key is not null and exists (
        select 1 from traps.entries where student_id = v_student and request_key = v_request_key
      ) then
        v_request_key := null;
      end if;
      insert into traps.entries (id, gt_id, student_id, concept_id, not_listed_subject, question_no, key_disputed, created_at, request_key)
      values (v_new_id, v_mapped_gt_id, v_student, v_concept_id, v_not_listed_subject, v_question_no, v_key_disputed, v_created_at, v_request_key);
      c_entries := c_entries + 1;
    end if;
  end loop;

  -- 4. studentConcepts
  for rec in select value from jsonb_array_elements(v_student_concepts) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid student concept record' using errcode = '22023';
    end if;
    v_concept_id := nullif(rec->>'concept_id', '');
    v_first_logged_at := coalesce(nullif(rec->>'first_logged_at', '')::timestamptz, now());
    v_times_logged := coalesce((rec->>'times_logged')::int, 1);
    v_cleared_at := nullif(rec->>'cleared_at', '')::timestamptz;

    if v_concept_id is null or v_times_logged < 1 then
      raise exception 'invalid student concept record' using errcode = '22023';
    end if;

    if not exists (select 1 from traps.concepts where concept_id = v_concept_id) then
      s_student_concepts := s_student_concepts + 1;
      if not (v_concept_id = any(v_retired_concepts)) and cardinality(v_retired_concepts) < 50 then
        v_retired_concepts := array_append(v_retired_concepts, v_concept_id);
      end if;
      continue;
    end if;

    if p_dry_run then
      c_student_concepts := c_student_concepts + 1;
    else
      insert into traps.student_concepts (student_id, concept_id, first_logged_at, times_logged, cleared_at)
      values (v_student, v_concept_id, v_first_logged_at, v_times_logged, v_cleared_at)
      on conflict (student_id, concept_id) do update set
        first_logged_at = least(traps.student_concepts.first_logged_at, excluded.first_logged_at),
        times_logged = greatest(traps.student_concepts.times_logged, excluded.times_logged),
        cleared_at = case
          when traps.student_concepts.cleared_at is null then excluded.cleared_at
          when excluded.cleared_at is null then traps.student_concepts.cleared_at
          else greatest(traps.student_concepts.cleared_at, excluded.cleared_at)
        end;
      c_student_concepts := c_student_concepts + 1;
    end if;
  end loop;

  -- 5. attempts
  for rec in select value from jsonb_array_elements(v_attempts) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid attempt record' using errcode = '22023';
    end if;
    v_concept_id := nullif(rec->>'concept_id', '');
    v_item_id := (rec->>'item_id')::uuid;
    v_chosen := (rec->>'chosen')::int;
    v_correct := (rec->>'correct')::boolean;
    v_confidence := nullif(rec->>'confidence', '');
    v_attempt_mode := nullif(rec->>'mode', '');
    v_created_at := coalesce(nullif(rec->>'created_at', '')::timestamptz, now());
    v_request_key := nullif(rec->>'request_key', '')::uuid;
    v_miss_reason := nullif(rec->>'miss_reason', '');
    v_version_id := nullif(rec->>'version_id', '')::uuid;
    v_choice_indices := case
      when rec ? 'choice_indices' and jsonb_typeof(rec->'choice_indices') = 'array' then
        array(select x::int from jsonb_array_elements_text(rec->'choice_indices') as x)
      else null
    end;
    v_result_due_on := nullif(rec->>'result_due_on', '')::date;
    v_result_cleared := case when rec ? 'result_cleared' and rec->'result_cleared' <> 'null'::jsonb then (rec->>'result_cleared')::boolean else null end;
    v_elapsed_ms := case when rec ? 'elapsed_ms' and rec->'elapsed_ms' <> 'null'::jsonb then (rec->>'elapsed_ms')::int else null end;

    if v_concept_id is null or v_item_id is null
       or v_chosen is null or v_chosen < 0 or v_chosen > 11
       or v_correct is null
       or (v_confidence is not null and v_confidence not in ('sure', 'unsure', 'guess'))
       or v_attempt_mode is null or v_attempt_mode not in ('practice', 'retest', 'hunt', 'daily', 'diagnostic', 'recheck')
       or (v_miss_reason is not null and v_miss_reason not in ('didnt_know', 'mixed_up', 'misread', 'trap'))
       or (v_elapsed_ms is not null and (v_elapsed_ms < 0 or v_elapsed_ms > 600000)) then
      raise exception 'invalid attempt record' using errcode = '22023';
    end if;

    -- Skip safely if item, concept, or version is retired/unknown
    if not exists (select 1 from traps.concepts where concept_id = v_concept_id) then
      s_attempts := s_attempts + 1;
      if not (v_concept_id = any(v_retired_concepts)) and cardinality(v_retired_concepts) < 50 then
        v_retired_concepts := array_append(v_retired_concepts, v_concept_id);
      end if;
      continue;
    end if;

    if not exists (select 1 from gate.items where id = v_item_id) then
      s_attempts := s_attempts + 1;
      if not (v_item_id::text = any(v_retired_items)) and cardinality(v_retired_items) < 50 then
        v_retired_items := array_append(v_retired_items, v_item_id::text);
      end if;
      continue;
    end if;

    if v_version_id is not null and not exists (
      select 1 from gate.versions where item_id = v_item_id and id = v_version_id
    ) then
      s_attempts := s_attempts + 1;
      if not (v_item_id::text = any(v_retired_items)) and cardinality(v_retired_items) < 50 then
        v_retired_items := array_append(v_retired_items, v_item_id::text);
      end if;
      continue;
    end if;

    if p_dry_run then
      c_attempts := c_attempts + 1;
    else
      -- Idempotent merge: skip if identical attempt already exists for this student
      if p_mode = 'merge' and (
        (v_request_key is not null and exists (
          select 1 from traps.attempts where student_id = v_student and request_key = v_request_key
        ))
        or exists (
          select 1 from traps.attempts
          where student_id = v_student
            and item_id = v_item_id
            and created_at = v_created_at
            and chosen = v_chosen
            and mode = v_attempt_mode
        )
      ) then
        continue;
      end if;

      insert into traps.attempts (
        student_id, concept_id, item_id, chosen, correct, confidence, mode,
        created_at, request_key, miss_reason, version_id, choice_indices,
        result_due_on, result_cleared, elapsed_ms
      )
      values (
        v_student, v_concept_id, v_item_id, v_chosen, v_correct, v_confidence, v_attempt_mode,
        v_created_at, v_request_key, v_miss_reason, v_version_id, v_choice_indices,
        v_result_due_on, v_result_cleared, v_elapsed_ms
      );
      c_attempts := c_attempts + 1;
    end if;
  end loop;

  -- 6. schedule (traps.item_schedule)
  for rec in select value from jsonb_array_elements(v_schedule) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid schedule record' using errcode = '22023';
    end if;
    v_item_id := (rec->>'item_id')::uuid;
    v_concept_id := nullif(rec->>'concept_id', '');
    v_interval_days := (rec->>'interval_days')::int;
    v_due_on := (rec->>'due_on')::date;
    v_reps := coalesce((rec->>'reps')::int, 0);
    v_lapses := coalesce((rec->>'lapses')::int, 0);
    v_last_at := (rec->>'last_at')::timestamptz;

    if v_item_id is null or v_concept_id is null
       or v_interval_days is null or v_interval_days < 1 or v_interval_days > 180
       or v_due_on is null or v_last_at is null or v_reps < 0 or v_lapses < 0 then
      raise exception 'invalid schedule record' using errcode = '22023';
    end if;

    if not exists (select 1 from traps.concepts where concept_id = v_concept_id) then
      s_schedule := s_schedule + 1;
      if not (v_concept_id = any(v_retired_concepts)) and cardinality(v_retired_concepts) < 50 then
        v_retired_concepts := array_append(v_retired_concepts, v_concept_id);
      end if;
      continue;
    end if;

    if not exists (select 1 from gate.items where id = v_item_id) then
      s_schedule := s_schedule + 1;
      if not (v_item_id::text = any(v_retired_items)) and cardinality(v_retired_items) < 50 then
        v_retired_items := array_append(v_retired_items, v_item_id::text);
      end if;
      continue;
    end if;

    if p_dry_run then
      c_schedule := c_schedule + 1;
    else
      insert into traps.item_schedule (student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
      values (v_student, v_item_id, v_concept_id, v_interval_days, v_due_on, v_reps, v_lapses, v_last_at)
      on conflict (student_id, item_id) do update set
        concept_id = excluded.concept_id,
        interval_days = excluded.interval_days,
        due_on = excluded.due_on,
        reps = excluded.reps,
        lapses = excluded.lapses,
        last_at = excluded.last_at
      where excluded.last_at > traps.item_schedule.last_at;
      c_schedule := c_schedule + 1;
    end if;
  end loop;

  -- 7. diagnostics
  for rec in select value from jsonb_array_elements(v_diagnostics) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid diagnostic record' using errcode = '22023';
    end if;
    v_old_id := (rec->>'id')::uuid;
    v_diag_kind := nullif(rec->>'kind', '');
    v_diag_started_at := coalesce(nullif(rec->>'started_at', '')::timestamptz, now());
    v_diag_finished_at := nullif(rec->>'finished_at', '')::timestamptz;

    if v_diag_kind is null or v_diag_kind not in ('baseline', 'recheck')
       or jsonb_typeof(rec->'item_ids') <> 'array' then
      raise exception 'invalid diagnostic record' using errcode = '22023';
    end if;

    v_raw_item_ids := array(select x::uuid from jsonb_array_elements_text(rec->'item_ids') as x);
    v_raw_version_ids := case
      when rec ? 'version_ids' and jsonb_typeof(rec->'version_ids') = 'array' then
        array(select x::uuid from jsonb_array_elements_text(rec->'version_ids') as x)
      else null
    end;

    if cardinality(v_raw_item_ids) < 1 or cardinality(v_raw_item_ids) > 40
       or (v_raw_version_ids is not null and cardinality(v_raw_version_ids) <> cardinality(v_raw_item_ids)) then
      raise exception 'invalid diagnostic record' using errcode = '22023';
    end if;

    -- Filter out retired items while preserving paired version_ids positions
    v_filtered_item_ids := '{}';
    v_filtered_version_ids := case when v_raw_version_ids is not null then '{}' else null end;
    for v_idx in 1..cardinality(v_raw_item_ids) loop
      if exists (select 1 from gate.items where id = v_raw_item_ids[v_idx]) then
        v_filtered_item_ids := array_append(v_filtered_item_ids, v_raw_item_ids[v_idx]);
        if v_raw_version_ids is not null then
          v_filtered_version_ids := array_append(v_filtered_version_ids, v_raw_version_ids[v_idx]);
        end if;
      else
        if not (v_raw_item_ids[v_idx]::text = any(v_retired_items)) and cardinality(v_retired_items) < 50 then
          v_retired_items := array_append(v_retired_items, v_raw_item_ids[v_idx]::text);
        end if;
      end if;
    end loop;

    if cardinality(v_filtered_item_ids) < 1 then
      s_diagnostics := s_diagnostics + 1;
      continue;
    end if;

    if p_dry_run then
      c_diagnostics := c_diagnostics + 1;
    else
      -- In merge mode, keep existing diagnostic for that kind if already present
      if p_mode = 'merge' and exists (
        select 1 from traps.diagnostics where student_id = v_student and kind = v_diag_kind
      ) then
        continue;
      end if;
      select d.student_id into v_owner from traps.diagnostics d where d.id = v_old_id;
      v_new_id := case when v_owner is null then v_old_id else gen_random_uuid() end;
      insert into traps.diagnostics (id, student_id, kind, item_ids, started_at, finished_at, version_ids)
      values (v_new_id, v_student, v_diag_kind, v_filtered_item_ids, v_diag_started_at, v_diag_finished_at, v_filtered_version_ids)
      on conflict (student_id, kind) do nothing;
      c_diagnostics := c_diagnostics + 1;
    end if;
  end loop;

  -- 8. questionNotes
  for rec in select value from jsonb_array_elements(v_question_notes) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid question note record' using errcode = '22023';
    end if;
    v_item_id := coalesce(nullif(rec->>'itemId', ''), nullif(rec->>'item_id', ''))::uuid;
    v_note := coalesce(rec->>'note', '');
    v_created_at := coalesce(nullif(rec->>'createdAt', '')::timestamptz, nullif(rec->>'created_at', '')::timestamptz, now());
    v_updated_at := coalesce(nullif(rec->>'updatedAt', '')::timestamptz, nullif(rec->>'updated_at', '')::timestamptz, v_created_at);

    if v_item_id is null or char_length(btrim(v_note)) < 1 or char_length(btrim(v_note)) > 1000 then
      raise exception 'invalid question note record' using errcode = '22023';
    end if;

    if not exists (select 1 from gate.items where id = v_item_id) then
      s_question_notes := s_question_notes + 1;
      if not (v_item_id::text = any(v_retired_items)) and cardinality(v_retired_items) < 50 then
        v_retired_items := array_append(v_retired_items, v_item_id::text);
      end if;
      continue;
    end if;

    if p_dry_run then
      c_question_notes := c_question_notes + 1;
    else
      insert into traps.question_notes (student_id, item_id, note, created_at, updated_at)
      values (v_student, v_item_id, v_note, v_created_at, v_updated_at)
      on conflict (student_id, item_id) do update set
        note = excluded.note,
        updated_at = excluded.updated_at
      where excluded.updated_at > traps.question_notes.updated_at;
      c_question_notes := c_question_notes + 1;
    end if;
  end loop;

  -- 9. questionHighlights
  for rec in select value from jsonb_array_elements(v_question_highlights) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid question highlight record' using errcode = '22023';
    end if;
    v_item_id := coalesce(nullif(rec->>'itemId', ''), nullif(rec->>'item_id', ''))::uuid;
    v_version_id := coalesce(nullif(rec->>'versionId', ''), nullif(rec->>'version_id', ''))::uuid;
    v_stem_ranges := coalesce(rec->'stem', rec->'stem_ranges', '[]'::jsonb);
    v_rationale_ranges := coalesce(rec->'rationales', rec->'rationale_ranges', '{}'::jsonb);
    v_created_at := coalesce(nullif(rec->>'createdAt', '')::timestamptz, nullif(rec->>'created_at', '')::timestamptz, now());
    v_updated_at := coalesce(nullif(rec->>'updatedAt', '')::timestamptz, nullif(rec->>'updated_at', '')::timestamptz, v_created_at);

    if v_item_id is null or v_version_id is null
       or jsonb_typeof(v_stem_ranges) <> 'array'
       or jsonb_typeof(v_rationale_ranges) <> 'object' then
      raise exception 'invalid question highlight record' using errcode = '22023';
    end if;

    if not exists (select 1 from gate.versions where item_id = v_item_id and id = v_version_id) then
      s_question_highlights := s_question_highlights + 1;
      if not (v_item_id::text = any(v_retired_items)) and cardinality(v_retired_items) < 50 then
        v_retired_items := array_append(v_retired_items, v_item_id::text);
      end if;
      continue;
    end if;

    if p_dry_run then
      c_question_highlights := c_question_highlights + 1;
    else
      insert into traps.question_highlights (student_id, item_id, version_id, stem_ranges, rationale_ranges, created_at, updated_at)
      values (v_student, v_item_id, v_version_id, v_stem_ranges, v_rationale_ranges, v_created_at, v_updated_at)
      on conflict (student_id, item_id, version_id) do update set
        stem_ranges = excluded.stem_ranges,
        rationale_ranges = excluded.rationale_ranges,
        updated_at = excluded.updated_at
      where excluded.updated_at > traps.question_highlights.updated_at;
      c_question_highlights := c_question_highlights + 1;
    end if;
  end loop;

  -- 10. bookmarkTags
  for rec in select value from jsonb_array_elements(v_bookmark_tags) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid bookmark tag record' using errcode = '22023';
    end if;
    v_old_id := (rec->>'id')::uuid;
    v_tag_label := btrim(coalesce(rec->>'label', ''));
    v_created_at := coalesce(nullif(rec->>'createdAt', '')::timestamptz, nullif(rec->>'created_at', '')::timestamptz, now());
    v_updated_at := coalesce(nullif(rec->>'updatedAt', '')::timestamptz, nullif(rec->>'updated_at', '')::timestamptz, v_created_at);

    if v_old_id is null or char_length(v_tag_label) < 1 or char_length(v_tag_label) > 32 then
      raise exception 'invalid bookmark tag record' using errcode = '22023';
    end if;

    if p_dry_run then
      v_tag_map := v_tag_map || jsonb_build_object(v_old_id::text, v_old_id::text);
      c_bookmark_tags := c_bookmark_tags + 1;
    else
      -- Reuse existing tag for this student if same label (case-insensitive)
      select bt.id into v_existing_tag_id
      from traps.bookmark_tags bt
      where bt.student_id = v_student and lower(btrim(bt.label)) = lower(v_tag_label);

      if v_existing_tag_id is not null then
        v_tag_map := v_tag_map || jsonb_build_object(v_old_id::text, v_existing_tag_id::text);
      else
        select bt.student_id into v_owner from traps.bookmark_tags bt where bt.id = v_old_id;
        v_new_id := case when v_owner is null then v_old_id else gen_random_uuid() end;
        insert into traps.bookmark_tags (id, student_id, label, created_at, updated_at)
        values (v_new_id, v_student, v_tag_label, v_created_at, v_updated_at);
        v_tag_map := v_tag_map || jsonb_build_object(v_old_id::text, v_new_id::text);
        c_bookmark_tags := c_bookmark_tags + 1;
      end if;
    end if;
  end loop;

  -- 11. savedItemTags (ensures traps.saved_items parent row exists)
  for rec in select value from jsonb_array_elements(v_saved_item_tags) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid saved item tag record' using errcode = '22023';
    end if;
    v_item_id := coalesce(nullif(rec->>'itemId', ''), nullif(rec->>'item_id', ''))::uuid;
    v_tag_key := coalesce(nullif(rec->>'tagKey', ''), nullif(rec->>'tag_key', ''));
    v_created_at := coalesce(nullif(rec->>'createdAt', '')::timestamptz, nullif(rec->>'created_at', '')::timestamptz, now());

    if v_item_id is null or v_tag_key is null then
      raise exception 'invalid saved item tag record' using errcode = '22023';
    end if;

    if not exists (select 1 from gate.items where id = v_item_id) then
      s_saved_item_tags := s_saved_item_tags + 1;
      if not (v_item_id::text = any(v_retired_items)) and cardinality(v_retired_items) < 50 then
        v_retired_items := array_append(v_retired_items, v_item_id::text);
      end if;
      continue;
    end if;

    if v_tag_key = any(array[
      'preset:high_yield',
      'preset:revisit_before_exam',
      'preset:confusing',
      'preset:image_or_table'
    ]) then
      v_mapped_tag_id := null;
    else
      -- Custom tag UUID key: resolve through bookmark_tags map or existing student tags
      v_mapped_tag_id := nullif(v_tag_map->>v_tag_key, '')::uuid;
      if v_mapped_tag_id is null then
        if v_tag_key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           and exists (select 1 from traps.bookmark_tags where id = v_tag_key::uuid and student_id = v_student) then
          v_mapped_tag_id := v_tag_key::uuid;
        else
          s_saved_item_tags := s_saved_item_tags + 1;
          continue;
        end if;
      end if;
      v_tag_key := v_mapped_tag_id::text;
    end if;

    if p_dry_run then
      c_saved_item_tags := c_saved_item_tags + 1;
    else
      insert into traps.saved_items (student_id, item_id)
      values (v_student, v_item_id)
      on conflict (student_id, item_id) do nothing;

      insert into traps.saved_item_tags (student_id, item_id, tag_key, custom_tag_id, created_at)
      values (v_student, v_item_id, v_tag_key, v_mapped_tag_id, v_created_at)
      on conflict (student_id, item_id, tag_key) do nothing;
      c_saved_item_tags := c_saved_item_tags + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'dryRun', p_dry_run,
    'mode', p_mode,
    'schemaVersion', v_schema_version,
    'counts', jsonb_build_object(
      'gtLogs', c_gt_logs,
      'entries', c_entries,
      'studentConcepts', c_student_concepts,
      'attempts', c_attempts,
      'schedule', c_schedule,
      'diagnostics', c_diagnostics,
      'questionNotes', c_question_notes,
      'questionHighlights', c_question_highlights,
      'bookmarkTags', c_bookmark_tags,
      'savedItemTags', c_saved_item_tags,
      'prefs', v_prefs_count
    ),
    'skipped', jsonb_build_object(
      'total', s_entries + s_student_concepts + s_attempts + s_schedule + s_diagnostics + s_question_notes + s_question_highlights + s_saved_item_tags,
      'entries', s_entries,
      'studentConcepts', s_student_concepts,
      'attempts', s_attempts,
      'schedule', s_schedule,
      'diagnostics', s_diagnostics,
      'questionNotes', s_question_notes,
      'questionHighlights', s_question_highlights,
      'savedItemTags', s_saved_item_tags,
      'retiredItems', to_jsonb(v_retired_items),
      'retiredConcepts', to_jsonb(v_retired_concepts)
    )
  );
end;
$$;

revoke all on function traps.restore_my_data(jsonb, text, boolean) from public, authenticated, anon;
grant execute on function traps.restore_my_data(jsonb, text, boolean) to recall_web, recall_student;

commit;
