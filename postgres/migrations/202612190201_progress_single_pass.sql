begin;

-- Consolidate traps.progress() from six separate traps.attempts scans (including
-- non-sargable IST date casts and a correlated EXISTS self-join for retention) into
-- a single materialized CTE pass over the student's attempts.
create or replace function traps.progress() returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_base traps.diagnostics;
 v_re traps.diagnostics;
 v_today date;
 v_now timestamptz;
 v_day_start timestamptz;
 v_day_end timestamptz;
 v_days date[];
 v_streak int := 0;
 v_day date;
 v_answered int := 0;
 v_answered_today int := 0;
 v_daily_done_today int := 0;
 v_retention jsonb;
 v_subjects jsonb;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 v_today := traps.today();
 v_now := clock_timestamp();
 v_day_start := v_today::timestamp at time zone 'Asia/Kolkata';
 v_day_end := (v_today + 1)::timestamp at time zone 'Asia/Kolkata';

 select * into v_base from traps.diagnostics d where d.student_id = v_student and d.kind = 'baseline';
 select * into v_re from traps.diagnostics d where d.student_id = v_student and d.kind = 'recheck';

 with my_attempts as materialized (
  select
   a.concept_id,
   a.mode,
   a.correct,
   a.created_at,
   a.version_id,
   min(a.created_at) over (partition by a.item_id, a.version_id) as first_version_at
  from traps.attempts a
  where a.student_id = v_student
 ),
 summary as (
  select
   array_agg(distinct (m.created_at at time zone 'Asia/Kolkata')::date)
    filter (where m.created_at > v_now - interval '400 days') as days,
   count(*)::int as answered,
   count(*) filter (where m.created_at >= v_day_start and m.created_at < v_day_end)::int as answered_today,
   count(*) filter (where m.mode = 'daily' and m.created_at >= v_day_start and m.created_at < v_day_end)::int as daily_done_today,
   -- Repeat-item performance: an earlier answer to the identical version, at least 7 days earlier.
   -- Legacy unversioned rows (version_id is null) are excluded to match the original equality join.
   jsonb_build_object(
    'answered', count(*) filter (where m.version_id is not null and m.first_version_at <= m.created_at - interval '7 days')::int,
    'correct', count(*) filter (where m.version_id is not null and m.first_version_at <= m.created_at - interval '7 days' and m.correct)::int
   ) as retention
  from my_attempts m
 ),
 subjects as (
  select coalesce(
   jsonb_agg(jsonb_build_object('subject', x.subject, 'answered', x.n, 'correct', x.ok) order by x.subject),
   '[]'::jsonb
  ) as val
  from (
   select c.subject, count(*)::int as n, count(*) filter (where m.correct)::int as ok
   from my_attempts m
   join traps.concepts c on c.concept_id = m.concept_id
   group by c.subject
  ) x
 )
 select s.days, s.answered, s.answered_today, s.daily_done_today, s.retention, subj.val
 into v_days, v_answered, v_answered_today, v_daily_done_today, v_retention, v_subjects
 from summary s, subjects subj;

 -- Streak: consecutive days with at least one answer, ending today (or yesterday, if today is still open).
 v_day := v_today;
 if v_days is not null and not (v_day = any(v_days)) then v_day := v_day - 1; end if;
 while v_days is not null and v_day = any(v_days) loop
  v_streak := v_streak + 1; v_day := v_day - 1;
 end loop;

 return jsonb_build_object(
  'streak', v_streak,
  'answered', v_answered,
  'answeredToday', v_answered_today,
  'dailyDoneToday', v_daily_done_today,
  'dueToday', (select count(*)::int from traps.item_schedule s where s.student_id = v_student and s.due_on <= v_today
    and s.item_id in (select item_id from traps.published_items())),
  'dailySize', traps.daily_size(),
  'subjects', v_subjects,
  'retention', v_retention,
  'baseline', traps.diagnostic_result(v_student, v_base),
  'recheck', traps.diagnostic_result(v_student, v_re),
  'comparison', traps.diagnostic_comparison(v_base, v_re),
  'recheckOpensOn', case when v_base.finished_at is null then null
    else ((v_base.finished_at + interval '30 days') at time zone 'Asia/Kolkata')::date end,
  -- The exact instant the server opens the recheck, and whether it is open now (same rule as start_diagnostic).
  'recheckOpensAt', case when v_base.finished_at is null then null
    else v_base.finished_at + interval '30 days' end,
  'recheckOpen', v_base.finished_at is not null
    and v_now >= v_base.finished_at + interval '30 days'
    and v_re.finished_at is null);
end;
$$;

revoke execute on function traps.progress() from public, authenticated, anon;
grant execute on function traps.progress() to recall_web;

commit;
