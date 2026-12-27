begin;

-- Student-submitted app/sync/account bug reports with non-PII diagnostic context.
-- Follows the same security-definer and role-isolation pattern as traps.question_issues.
create table traps.bug_reports (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references gate.members(user_id),
  category text not null check (category in ('sync_offline', 'account_access', 'ui_bug', 'other')),
  description text not null check (char_length(btrim(description)) between 1 and 1000),
  status text not null default 'received' check (status in ('received', 'in_review', 'fixed', 'no_change')),
  context jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default clock_timestamp(),
  resolved_at timestamptz,
  resolution_note text check (resolution_note is null or char_length(resolution_note) <= 400)
);

create index bug_reports_student_created_idx
  on traps.bug_reports (student_id, created_at desc, id);

revoke all on traps.bug_reports
  from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student, recall_auth_runtime;

create or replace function traps.submit_bug_report(
  p_category text,
  p_description text,
  p_context jsonb default '{}'::jsonb
) returns uuid
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_desc text;
  v_hourly int;
  v_daily int;
  v_ctx jsonb := '{}'::jsonb;
  v_route text;
  v_exam text;
  v_version text;
  v_id uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();

  if p_category is null or p_category not in ('sync_offline', 'account_access', 'ui_bug', 'other') then
    raise exception 'invalid bug report category' using errcode = '22023';
  end if;

  v_desc := nullif(btrim(coalesce(p_description, '')), '');
  if v_desc is null or char_length(v_desc) > 1000 then
    raise exception 'invalid bug report description' using errcode = '22023';
  end if;

  perform traps.lock_student(v_student);

  select
    count(*) filter (where r.created_at > clock_timestamp() - interval '1 hour')::int,
    count(*) filter (where r.created_at > clock_timestamp() - interval '1 day')::int
  into v_hourly, v_daily
  from traps.bug_reports r
  where r.student_id = v_student
    and r.created_at > clock_timestamp() - interval '1 day';

  if v_hourly >= 5 or v_daily >= 20 then
    raise exception 'too many bug reports' using errcode = '55000';
  end if;

  -- Whitelist strictly non-PII diagnostic fields.
  if p_context is not null and jsonb_typeof(p_context) = 'object' then
    if jsonb_typeof(p_context->'route') = 'string' then
      v_route := left(split_part(btrim(p_context->>'route'), '?', 1), 120);
      if v_route ~ '^/[a-zA-Z0-9/_-]*$' then
        v_ctx := v_ctx || jsonb_build_object('route', v_route);
      end if;
    end if;

    if jsonb_typeof(p_context->'examMode') = 'string' then
      v_exam := lower(btrim(p_context->>'examMode'));
      if v_exam in ('neetpg', 'inicet') then
        v_ctx := v_ctx || jsonb_build_object('examMode', v_exam);
      end if;
    end if;

    if jsonb_typeof(p_context->'appVersion') = 'string' then
      v_version := left(btrim(p_context->>'appVersion'), 40);
      if v_version ~ '^[a-zA-Z0-9._-]+$' then
        v_ctx := v_ctx || jsonb_build_object('appVersion', v_version);
      end if;
    end if;

    if jsonb_typeof(p_context->'online') = 'boolean' then
      v_ctx := v_ctx || jsonb_build_object('online', (p_context->'online')::boolean);
    end if;
  end if;

  insert into traps.bug_reports (student_id, category, description, context)
  values (v_student, p_category, v_desc, v_ctx)
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function traps.my_bug_reports() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id,
      'category', r.category,
      'description', r.description,
      'status', r.status,
      'context', r.context,
      'createdAt', r.created_at,
      'resolvedAt', r.resolved_at,
      'resolutionNote', r.resolution_note
    ) order by r.created_at desc, r.id)
    from traps.bug_reports r
    where r.student_id = v_student
  ), '[]'::jsonb);
end;
$$;

revoke all on function traps.submit_bug_report(text, text, jsonb),
  traps.my_bug_reports()
  from public, authenticated, anon, recall_auth_runtime, recall_agent, recall_lead, recall_student;

grant execute on function traps.submit_bug_report(text, text, jsonb),
  traps.my_bug_reports()
  to recall_web;

-- Extend traps.delete_my_data() (from 202612240200_reconcile_overlapping_functions.sql)
-- to also erase student bug reports.
create or replace function traps.delete_my_data() returns void
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  delete from traps.bug_reports where student_id = gate.actor();
  delete from traps.question_notes where student_id = gate.actor();
  delete from traps.saved_items where student_id = gate.actor();
  delete from traps.custom_runs where student_id = gate.actor();
  delete from traps.mock_sessions where student_id = gate.actor();
  delete from traps.question_issues where student_id = gate.actor();
  delete from traps.push_subscriptions where student_id = gate.actor();
  delete from traps.last_attempt_undo where student_id = gate.actor();
  delete from traps.item_deferrals where student_id = gate.actor();
  delete from traps.item_schedule where student_id = gate.actor();
  delete from traps.qbank_resets where student_id = gate.actor();
  delete from traps.diagnostics where student_id = gate.actor();
  delete from traps.attempts where student_id = gate.actor();
  delete from traps.entries where student_id = gate.actor();
  delete from traps.gt_logs where student_id = gate.actor();
  delete from traps.student_concepts where student_id = gate.actor();
  delete from traps.prefs where student_id = gate.actor();
end;
$$;

-- Extend traps.merge_guest_into_student(uuid) so guest bug reports carry over on account merge.
create or replace function traps.merge_guest_into_student(p_target uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps, recall_auth as $$
declare
  v_guest uuid := gate.actor();
  v_attempts int := 0;
  v_gts int := 0;
  v_mocks int := 0;
  v_guest_prefs traps.prefs%rowtype;
begin
  if v_guest is null or gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_target is null or p_target = v_guest then
    raise exception 'invalid target account' using errcode = '22023';
  end if;
  if not exists (
    select 1 from recall_auth."user" u
    where u.id = v_guest and u."isAnonymous" = true and u."disabledAt" is null
  ) then
    raise exception 'only active guest accounts can be merged' using errcode = '42501';
  end if;
  if not exists (
    select 1
    from recall_auth."user" u
    join gate.members m on m.user_id = u.id
    where u.id = p_target
      and u."isAnonymous" = false
      and u."disabledAt" is null
      and m.role = 'student'
  ) then
    raise exception 'target account is not an active student' using errcode = '42501';
  end if;

  perform traps.lock_student(least(v_guest, p_target));
  perform traps.lock_student(greatest(v_guest, p_target));

  -- 1. GT logs
  update traps.gt_logs g
  set student_id = p_target,
      request_key = case
        when g.request_key is not null and exists (
          select 1 from traps.gt_logs t
          where t.student_id = p_target and t.request_key = g.request_key
        ) then null
        else g.request_key
      end
  where g.student_id = v_guest;
  get diagnostics v_gts = row_count;

  -- 2. Trap entries
  update traps.entries e
  set student_id = p_target,
      request_key = case
        when e.request_key is not null and exists (
          select 1 from traps.entries t
          where t.student_id = p_target and t.request_key = e.request_key
        ) then null
        else e.request_key
      end
  where e.student_id = v_guest;

  -- 3. Student concepts
  insert into traps.student_concepts (student_id, concept_id, first_logged_at, times_logged, cleared_at)
  select p_target, concept_id, first_logged_at, times_logged, cleared_at
  from traps.student_concepts
  where student_id = v_guest
  on conflict (student_id, concept_id) do update set
    first_logged_at = least(traps.student_concepts.first_logged_at, excluded.first_logged_at),
    times_logged = traps.student_concepts.times_logged + excluded.times_logged,
    cleared_at = case
      when traps.student_concepts.cleared_at is null or excluded.cleared_at is null then null
      else greatest(traps.student_concepts.cleared_at, excluded.cleared_at)
    end;
  delete from traps.student_concepts where student_id = v_guest;

  -- 4. Attempts
  update traps.attempts a
  set student_id = p_target,
      request_key = case
        when a.request_key is not null and exists (
          select 1 from traps.attempts t
          where t.student_id = p_target and t.request_key = a.request_key
        ) then null
        else a.request_key
      end
  where a.student_id = v_guest;
  get diagnostics v_attempts = row_count;

  -- 5. Item schedule
  insert into traps.item_schedule (student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
  select p_target, item_id, concept_id, interval_days, due_on, reps, lapses, last_at
  from traps.item_schedule
  where student_id = v_guest
  on conflict (student_id, item_id) do update set
    interval_days = case when excluded.last_at > traps.item_schedule.last_at then excluded.interval_days else traps.item_schedule.interval_days end,
    due_on = case when excluded.last_at > traps.item_schedule.last_at then excluded.due_on else traps.item_schedule.due_on end,
    reps = case when excluded.last_at > traps.item_schedule.last_at then excluded.reps else traps.item_schedule.reps end,
    lapses = traps.item_schedule.lapses + excluded.lapses,
    last_at = greatest(traps.item_schedule.last_at, excluded.last_at);
  delete from traps.item_schedule where student_id = v_guest;

  -- 6. Diagnostics
  update traps.diagnostics d
  set student_id = p_target
  where d.student_id = v_guest
    and not exists (
      select 1 from traps.diagnostics t
      where t.student_id = p_target and t.kind = d.kind
    );
  delete from traps.diagnostics where student_id = v_guest;

  -- 7. Saved bookmarks
  insert into traps.saved_items (student_id, item_id, saved_at)
  select p_target, item_id, saved_at
  from traps.saved_items
  where student_id = v_guest
  on conflict (student_id, item_id) do nothing;
  delete from traps.saved_items where student_id = v_guest;

  -- 8. Question issues
  update traps.question_issues q
  set student_id = p_target
  where q.student_id = v_guest
    and not exists (
      select 1 from traps.question_issues t
      where t.student_id = p_target
        and t.version_id = q.version_id
        and t.kind = q.kind
    );
  delete from traps.question_issues where student_id = v_guest;

  -- 9. Bug reports
  update traps.bug_reports
  set student_id = p_target
  where student_id = v_guest;

  -- 10. Mock sessions
  update traps.mock_sessions
  set student_id = p_target
  where student_id = v_guest;
  get diagnostics v_mocks = row_count;

  -- 11. Preferences
  select * into v_guest_prefs from traps.prefs where student_id = v_guest;
  if found then
    if not exists (select 1 from traps.prefs where student_id = p_target) then
      update traps.prefs set student_id = p_target where student_id = v_guest;
    else
      update traps.prefs
      set reminder = coalesce(reminder, v_guest_prefs.reminder),
          target_sitting = coalesce(target_sitting, v_guest_prefs.target_sitting)
      where student_id = p_target;
      delete from traps.prefs where student_id = v_guest;
    end if;
  end if;

  return jsonb_build_object(
    'attempts', v_attempts,
    'gtLogs', v_gts,
    'mockSessions', v_mocks
  );
end;
$$;

commit;
