-- Home-scoped progress helper so traps.home_bundle() avoids lifetime scans of
-- traps.attempts (with window functions) and traps.mock_answers.
-- Keeps traps.progress(), traps.progress_with_plan(), and traps.progress_bundle()
-- unchanged for /progress (Mark sheet).
begin;

create or replace function traps.home_progress_with_plan(
  p_student uuid,
  p_daily_target int
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_base traps.diagnostics;
  v_re traps.diagnostics;
  v_now timestamptz := clock_timestamp();
  v_has_answered boolean;
  v_base_answered int;
  v_baseline jsonb := null;
  v_recheck_open boolean := false;
begin
  -- Indexed existence probe via attempts_student_created_idx; stops at first match.
  v_has_answered := exists (
    select 1 from traps.attempts a where a.student_id = p_student
  );

  -- Unique-indexed lookup via diagnostics_one_per_kind (student_id, kind).
  select * into v_base
  from traps.diagnostics d
  where d.student_id = p_student and d.kind = 'baseline';

  if v_base.id is not null then
    if v_base.finished_at is not null then
      v_base_answered := cardinality(v_base.item_ids);
      if v_now >= v_base.finished_at + interval '30 days' then
        select * into v_re
        from traps.diagnostics d
        where d.student_id = p_student and d.kind = 'recheck';
        v_recheck_open := v_re.finished_at is null;
      end if;
    else
      select count(distinct a.item_id)::int
      into v_base_answered
      from traps.attempts a
      where a.student_id = p_student
        and a.item_id = any(v_base.item_ids)
        and a.mode = 'diagnostic'
        and a.created_at >= v_base.started_at;
    end if;

    v_baseline := jsonb_build_object(
      'finishedAt', v_base.finished_at,
      'total', cardinality(v_base.item_ids),
      'answered', v_base_answered
    );
  end if;

  return jsonb_build_object(
    'dailySize', p_daily_target,
    'answered', case when v_has_answered then 1 else 0 end,
    'recheckOpen', v_recheck_open,
    'baseline', v_baseline
  );
end;
$$;

revoke all on function
  traps.home_progress_with_plan(uuid, int)
  from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

create or replace function traps.home_bundle(p_include_onboarding boolean default true) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_plan record;
  v_trap_summary jsonb;
  v_progress jsonb;
  v_home jsonb;
  v_activity jsonb;
  v_onboarding jsonb := null;
  v_queues jsonb;
  v_resolved_issues int;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();
  select * into v_plan from traps.adaptive_daily_plan(v_student);

  v_trap_summary := traps.today_trap_summary();
  v_progress := traps.home_progress_with_plan(v_student, v_plan.daily_target);
  v_home := traps.home();
  v_activity := traps.activity(7);
  if coalesce(p_include_onboarding, false) then
    v_onboarding := traps.onboarding_state_with_plan(v_student, v_plan.daily_target);
  end if;
  v_queues := traps.queue_counts();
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
