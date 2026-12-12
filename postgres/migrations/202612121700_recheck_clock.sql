begin;

-- Say exactly when the day-30 recheck opens (docs/UX-AUDIT-FIXES.md, P:lock).
-- The server opens the recheck at clock_timestamp() >= baseline finished_at + 30 days, but progress
-- only gave the opening as a calendar date in Asia/Kolkata, so the app showed it open for the whole
-- day. progress now also returns the exact instant (recheckOpensAt) and the server's decision
-- (recheckOpen). recheckOpensOn is unchanged for compatibility. Grants are kept by create or replace.
create or replace function traps.progress() returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_base traps.diagnostics; v_re traps.diagnostics; v_days date[]; v_streak int := 0; v_day date;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 select * into v_base from traps.diagnostics d where d.student_id = v_student and d.kind = 'baseline';
 select * into v_re from traps.diagnostics d where d.student_id = v_student and d.kind = 'recheck';

 -- Streak: consecutive days with at least one answer, ending today (or yesterday, if today is still open).
 select array_agg(distinct (a.created_at at time zone 'Asia/Kolkata')::date) into v_days
 from traps.attempts a where a.student_id = v_student and a.created_at > clock_timestamp() - interval '400 days';
 v_day := traps.today();
 if v_days is not null and not (v_day = any(v_days)) then v_day := v_day - 1; end if;
 while v_days is not null and v_day = any(v_days) loop
  v_streak := v_streak + 1; v_day := v_day - 1;
 end loop;

 return jsonb_build_object(
  'streak', v_streak,
  'answered', (select count(*)::int from traps.attempts a where a.student_id = v_student),
  'answeredToday', (select count(*)::int from traps.attempts a where a.student_id = v_student
    and (a.created_at at time zone 'Asia/Kolkata')::date = traps.today()),
  'dailyDoneToday', (select count(*)::int from traps.attempts a where a.student_id = v_student and a.mode = 'daily'
    and (a.created_at at time zone 'Asia/Kolkata')::date = traps.today()),
  'dueToday', (select count(*)::int from traps.item_schedule s where s.student_id = v_student and s.due_on <= traps.today()
    and s.item_id in (select item_id from traps.published_items())),
  'dailySize', traps.daily_size(),
  'subjects', coalesce((select jsonb_agg(jsonb_build_object('subject', x.subject, 'answered', x.n, 'correct', x.ok) order by x.subject)
    from (select c.subject, count(*)::int as n, count(*) filter (where a.correct)::int as ok
     from traps.attempts a join traps.concepts c on c.concept_id = a.concept_id
     where a.student_id = v_student group by c.subject) x), '[]'::jsonb),
  -- Repeat-item performance: an earlier answer to the identical version, at least 7 days earlier.
  'retention', (select jsonb_build_object('answered', count(*)::int, 'correct', count(*) filter (where a.correct)::int)
    from traps.attempts a
    where a.student_id = v_student and exists (select 1 from traps.attempts f
     where f.student_id = v_student and f.item_id = a.item_id and f.version_id = a.version_id and f.created_at <= a.created_at - interval '7 days')),
  'baseline', traps.diagnostic_result(v_student, v_base),
  'recheck', traps.diagnostic_result(v_student, v_re),
  'comparison', traps.diagnostic_comparison(v_base,v_re),
  'recheckOpensOn', case when v_base.finished_at is null then null
    else ((v_base.finished_at + interval '30 days') at time zone 'Asia/Kolkata')::date end,
  -- The exact instant the server opens the recheck, and whether it is open now (same rule as start_diagnostic).
  'recheckOpensAt', case when v_base.finished_at is null then null
    else v_base.finished_at + interval '30 days' end,
  'recheckOpen', v_base.finished_at is not null
    and clock_timestamp() >= v_base.finished_at + interval '30 days'
    and v_re.finished_at is null);
end;
$$;

commit;
