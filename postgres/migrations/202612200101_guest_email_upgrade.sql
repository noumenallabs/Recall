-- In-place guest upgrade to an email-verified account and safe guest-to-student merge.
-- Keeps recall_auth.runtime_inserts_guests_only intact and preserves the separate
-- recall_auth_runtime and recall_web database login roles.
begin;

-- Upgrades an active anonymous user row in place to a verified email account, keeping
-- the same UUID so gate.members and all traps.* study history remain linked.
-- Returns 'upgraded' on success, or 'conflict' if another row already uses p_email.
create function recall_auth.upgrade_guest(p_user_id uuid, p_email text) returns text
language plpgsql security definer set search_path = pg_catalog, recall_auth as $$
declare
  v_email text;
  v_user record;
begin
  if p_user_id is null or p_email is null then
    raise exception 'invalid upgrade parameters' using errcode = '22023';
  end if;
  v_email := lower(btrim(p_email));
  if v_email <> p_email
     or length(v_email) < 3
     or length(v_email) > 254
     or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'
     or v_email like '%@guest.recall.invalid' then
    raise exception 'invalid email address' using errcode = '22023';
  end if;

  select id, name, "isAnonymous", "disabledAt"
  into v_user
  from recall_auth."user"
  where id = p_user_id
  for update;

  if not found or not v_user."isAnonymous" or v_user."disabledAt" is not null then
    raise exception 'guest account not eligible for upgrade' using errcode = '42501';
  end if;

  if exists (select 1 from recall_auth."user" where email = v_email and id <> p_user_id) then
    return 'conflict';
  end if;

  update recall_auth."user"
  set email = v_email,
      "isAnonymous" = false,
      "emailVerified" = true,
      name = case when name = 'Anonymous' then split_part(v_email, '@', 1) else name end,
      "updatedAt" = now()
  where id = p_user_id
    and "isAnonymous" = true
    and "disabledAt" is null;

  return 'upgraded';
exception
  when unique_violation then
    return 'conflict';
end;
$$;

-- Disables an anonymous guest row after its study data has been merged into an existing
-- account, and deletes its old sessions.
create function recall_auth.disable_merged_guest(p_guest_id uuid) returns boolean
language plpgsql security definer set search_path = pg_catalog, recall_auth as $$
declare
  v_updated int;
begin
  if p_guest_id is null then
    return false;
  end if;

  update recall_auth."user"
  set "disabledAt" = now(),
      "updatedAt" = now()
  where id = p_guest_id
    and "isAnonymous" = true
    and "disabledAt" is null;

  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    return false;
  end if;

  delete from recall_auth.session where "userId" = p_guest_id;
  return true;
end;
$$;

revoke all on function recall_auth.upgrade_guest(uuid, text),
  recall_auth.disable_merged_guest(uuid)
  from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student;
grant execute on function recall_auth.upgrade_guest(uuid, text),
  recall_auth.disable_merged_guest(uuid)
  to recall_auth_runtime;

-- Returns whether p_target is an active non-anonymous student that the current active
-- anonymous guest can merge study history into.
create function traps.is_mergeable_student(p_target uuid) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, gate, traps, recall_auth as $$
declare
  v_guest uuid := gate.actor();
begin
  if v_guest is null or p_target is null or p_target = v_guest then
    return false;
  end if;
  if gate.role_of() is distinct from 'student' then
    return false;
  end if;
  if not exists (
    select 1 from recall_auth."user" u
    where u.id = v_guest and u."isAnonymous" = true and u."disabledAt" is null
  ) then
    return false;
  end if;
  return exists (
    select 1
    from recall_auth."user" u
    join gate.members m on m.user_id = u.id
    where u.id = p_target
      and u."isAnonymous" = false
      and u."disabledAt" is null
      and m.role = 'student'
  );
end;
$$;

-- Merges all study history from the calling active anonymous guest into an existing
-- active non-anonymous student account without clobbering existing target records.
create function traps.merge_guest_into_student(p_target uuid) returns jsonb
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

  -- Lock both students in deterministic order to avoid deadlocks.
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

  -- 4. Attempts (question_issues references attempts(id), so moving attempts preserves FK)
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

  -- 5. Item schedule (keep fresher schedule per item, accumulate lapses)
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

  -- 6. Diagnostics (never clobber an existing baseline/recheck on the target account)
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

  -- 8. Question issues (move non-colliding reports, drop exact duplicates)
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

  -- 9. Mock sessions (mock_answers cascades via session_id)
  update traps.mock_sessions
  set student_id = p_target
  where student_id = v_guest;
  get diagnostics v_mocks = row_count;

  -- 10. Preferences (move if target has none; otherwise fill unset optional fields only)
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

revoke all on function traps.is_mergeable_student(uuid),
  traps.merge_guest_into_student(uuid)
  from public, authenticated, anon, recall_auth_runtime, recall_agent, recall_lead, recall_student;
grant execute on function traps.is_mergeable_student(uuid),
  traps.merge_guest_into_student(uuid)
  to recall_web;

commit;
