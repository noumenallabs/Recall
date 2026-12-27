-- Use double-precision 1.0 / sqrt(...) in traps.subject_readiness() instead of
-- arbitrary-precision numeric power(..., -0.5), keeping numeric half-away-from-zero
-- rounding on the aggregated subject percentage.
begin;

create or replace function traps.subject_readiness() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_today date;
 v_target date;
 v_horizon int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 v_today := traps.today();
 select p.target_sitting into v_target from traps.prefs p where p.student_id = v_student;
 v_horizon := case
  when v_target is not null and v_target > v_today then least((v_target - v_today)::int, 365)
  else 30
 end;

 return coalesce((
  with pub as (
   select p.item_id, c.subject
   from traps.published p
   join traps.concepts c on c.concept_id = p.concept_id
   where p.kind = 'question'
  ),
  sched as (
   select s.item_id, s.interval_days, s.due_on,
    greatest(0, (v_today - (s.last_at at time zone 'Asia/Kolkata')::date)) as elapsed_today
   from traps.item_schedule s
   where s.student_id = v_student
  ),
  per_item as (
   select
    pub.subject,
    pub.item_id,
    s.item_id is not null as studied,
    (s.due_on is not null and s.due_on <= v_today) as due_now,
    -- FSRS-5 power-law retention curve projected to exam day: (1 + (19/81) * t / S)^(-0.5) = 1 / sqrt(1 + (19/81) * t / S)
    -- where stability S is approximated from interval_days (at 90% target retention, S ≈ interval_days)
    case when s.item_id is null then null
    else 1.0::double precision / sqrt(1.0::double precision + (19.0::double precision / 81.0::double precision) * (s.elapsed_today + v_horizon)::double precision / greatest(s.interval_days, 1)::double precision)
    end as projected_r
   from pub
   left join sched s on s.item_id = pub.item_id
  ),
  agg as (
   select
    subject,
    count(*)::int as total,
    count(*) filter (where studied)::int as studied,
    count(*) filter (where due_now)::int as due_now,
    case when count(*) filter (where studied) >= 10
     then round((avg(projected_r) filter (where studied) * 100.0)::numeric)::int
     else null
    end as projected_recall
   from per_item
   group by subject
  )
  select jsonb_agg(jsonb_build_object(
   'subject', a.subject,
   'total', a.total,
   'studied', a.studied,
   'dueNow', a.due_now,
   'projectedRecall', a.projected_recall,
   'band', case
    when a.studied < 10 then 'insufficient'
    when a.projected_recall >= 80 then 'ready'
    when a.projected_recall >= 60 then 'close'
    else 'weak'
   end
  ) order by
   case
    when a.studied < 10 then 2
    when a.projected_recall < 60 then 0
    when a.projected_recall < 80 then 1
    else 3
   end,
   coalesce(a.projected_recall, 999) asc,
   a.subject asc
  )
  from agg a
 ), '[]'::jsonb);
end;
$$;

revoke all on function traps.subject_readiness() from public, authenticated, anon;
grant execute on function traps.subject_readiness() to recall_web;

commit;
