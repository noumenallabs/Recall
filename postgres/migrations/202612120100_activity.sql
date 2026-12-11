-- Questions tab chart: how many questions this student answered each day, and how many were right,
-- over the last N days (India time, today included). Every mode counts. Read-only.
begin;

create index if not exists attempts_student_created_idx on traps.attempts (student_id, created_at);

create function traps.activity(p_days int) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid := gate.actor();
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_days is null or p_days < 1 or p_days > 60 then raise exception 'days must be 1 to 60' using errcode='22023'; end if;
 return (
  select jsonb_agg(jsonb_build_object('day', d.day, 'answered', coalesce(a.answered, 0), 'correct', coalesce(a.correct, 0)) order by d.day)
  from (select (traps.today() - g)::date as day from generate_series(0, p_days - 1) g) d
  left join (
   select (x.created_at at time zone 'Asia/Kolkata')::date as day, count(*)::int as answered, count(*) filter (where x.correct)::int as correct
   from traps.attempts x
   where x.student_id = v_student and x.created_at >= ((traps.today() - (p_days - 1))::timestamp at time zone 'Asia/Kolkata')
   group by 1
  ) a on a.day = d.day);
end;
$$;
revoke all on function traps.activity(int) from public;
grant execute on function traps.activity(int) to recall_web;

commit;
