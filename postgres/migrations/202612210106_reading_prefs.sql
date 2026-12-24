-- Add System/Light/Dark theme and S/M/L text size preferences to traps.prefs.
-- Additive migration: backward compatible with existing 3-arg and 6-arg traps.set_prefs callers.
begin;

alter table traps.prefs
  add column if not exists theme text not null default 'system'
    check (theme in ('system', 'light', 'dark')),
  add column if not exists text_size text not null default 'm'
    check (text_size in ('s', 'm', 'l'));

drop function if exists traps.set_prefs(text, boolean, text, text, boolean, text);

create or replace function traps.set_prefs(
  p_exam text,
  p_show_marks boolean,
  p_reminder text,
  p_reminder_tz text default null,
  p_reminder_enabled boolean default null,
  p_reminder_channel text default null,
  p_theme text default null,
  p_text_size text default null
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
    or (p_theme is not null and p_theme not in ('system', 'light', 'dark'))
    or (p_text_size is not null and p_text_size not in ('s', 'm', 'l')) then
    raise exception 'invalid preferences' using errcode = '22023';
  end if;

  v_enabled := case
    when p_reminder is null then false
    else p_reminder_enabled
  end;

  insert into traps.prefs (
    student_id, exam, show_marks, reminder, reminder_tz, reminder_enabled, reminder_channel, theme, text_size
  )
  values (
    gate.actor(),
    p_exam,
    p_show_marks,
    p_reminder,
    coalesce(nullif(trim(p_reminder_tz), ''), 'Asia/Kolkata'),
    coalesce(v_enabled, false),
    coalesce(p_reminder_channel, 'email'),
    coalesce(p_theme, 'system'),
    coalesce(p_text_size, 'm')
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
    theme = coalesce(p_theme, traps.prefs.theme),
    text_size = coalesce(p_text_size, traps.prefs.text_size);
end;
$$;

revoke all on function traps.set_prefs(text, boolean, text, text, boolean, text, text, text) from public, authenticated, anon;
grant execute on function traps.set_prefs(text, boolean, text, text, boolean, text, text, text) to recall_web, recall_student;

create or replace function traps.set_reading_prefs(
  p_theme text default null,
  p_text_size text default null
) returns void
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if (p_theme is not null and p_theme not in ('system', 'light', 'dark'))
    or (p_text_size is not null and p_text_size not in ('s', 'm', 'l')) then
    raise exception 'invalid preferences' using errcode = '22023';
  end if;

  insert into traps.prefs (student_id, theme, text_size)
  values (
    gate.actor(),
    coalesce(p_theme, 'system'),
    coalesce(p_text_size, 'm')
  )
  on conflict (student_id) do update set
    theme = coalesce(p_theme, traps.prefs.theme),
    text_size = coalesce(p_text_size, traps.prefs.text_size);
end;
$$;

revoke all on function traps.set_reading_prefs(text, text) from public, authenticated, anon;
grant execute on function traps.set_reading_prefs(text, text) to recall_web, recall_student;

create or replace function traps.student_prefs() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  return coalesce(
    (
      select jsonb_build_object(
        'exam', p.exam,
        'showMarks', p.show_marks,
        'reminder', p.reminder,
        'theme', p.theme,
        'textSize', p.text_size
      )
      from traps.prefs p
      where p.student_id = gate.actor()
    ),
    jsonb_build_object(
      'exam', 'neetpg',
      'showMarks', false,
      'reminder', null,
      'theme', 'system',
      'textSize', 'm'
    )
  );
end;
$$;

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
      'theme', p.theme,
      'textSize', p.text_size,
      'targetSitting', to_char(p.target_sitting, 'YYYY-MM-DD'),
      'dailyMinutes', p.daily_minutes,
      'reminderTz', p.reminder_tz,
      'reminderEnabled', p.reminder_enabled,
      'reminderChannel', p.reminder_channel,
      'hasPushSubscription', v_has_push,
      'dailyTarget', v_plan.daily_target,
      'reviewTarget', v_plan.review_target,
      'newTarget', v_plan.new_target,
      'missedDays', v_plan.missed_days
    )
    from traps.prefs p where p.student_id = v_student
  ), jsonb_build_object(
    'exam', 'neetpg',
    'showMarks', false,
    'reminder', null,
    'theme', 'system',
    'textSize', 'm',
    'targetSitting', null,
    'dailyMinutes', 60,
    'reminderTz', 'Asia/Kolkata',
    'reminderEnabled', false,
    'reminderChannel', 'email',
    'hasPushSubscription', v_has_push,
    'dailyTarget', v_plan.daily_target,
    'reviewTarget', v_plan.review_target,
    'newTarget', v_plan.new_target,
    'missedDays', v_plan.missed_days
  ));
end;
$$;

commit;
