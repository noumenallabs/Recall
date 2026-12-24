begin;

create or replace function traps.update_gt(
 p_gt uuid,
 p_platform text,
 p_name text,
 p_taken_on date,
 p_next date,
 p_answered int,
 p_flagged int
) returns void
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then
  raise exception 'not permitted' using errcode='42501';
 end if;
 perform traps.lock_student(gate.actor());
 if not exists (select 1 from traps.gt_logs g where g.id = p_gt and g.student_id = gate.actor()) then
  raise exception 'not permitted' using errcode='42501';
 end if;
 if p_taken_on is null or p_taken_on > current_date + 1 or p_taken_on < current_date - 400 then
  raise exception 'taken_on out of range' using errcode='22023';
 end if;
 if length(btrim(coalesce(p_platform, ''))) not between 1 and 40 or length(btrim(coalesce(p_name, ''))) not between 1 and 80 then
  raise exception 'platform or name invalid' using errcode='22023';
 end if;
 if (p_answered is not null and (p_answered < 0 or p_answered > 300))
  or (p_flagged is not null and (p_flagged < 0 or p_flagged > 300)) then
  raise exception 'count out of range' using errcode='22023';
 end if;
 if p_flagged is not null and p_answered is not null and p_flagged > p_answered then
  raise exception 'flagged exceeds answered' using errcode='22023';
 end if;

 update traps.gt_logs
 set platform = btrim(p_platform),
     name = btrim(p_name),
     taken_on = p_taken_on,
     next_gt_on = p_next,
     answered = p_answered,
     flagged = p_flagged
 where id = p_gt and student_id = gate.actor();
end;
$$;

create or replace function traps.delete_gt(p_gt uuid) returns void
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_concepts text[];
begin
 if gate.role_of() is distinct from 'student' then
  raise exception 'not permitted' using errcode='42501';
 end if;
 v_student := gate.actor();
 perform traps.lock_student(v_student);

 select coalesce(array_agg(distinct e.concept_id), '{}'::text[])
 into v_concepts
 from traps.entries e
 where e.gt_id = p_gt
   and e.student_id = v_student
   and e.concept_id is not null;

 delete from traps.gt_logs
 where id = p_gt and student_id = v_student;
 if not found then
  raise exception 'not permitted' using errcode='42501';
 end if;

 if cardinality(v_concepts) > 0 then
  delete from traps.student_concepts sc
  where sc.student_id = v_student
    and sc.concept_id = any(v_concepts)
    and not exists (
     select 1 from traps.entries e
     where e.student_id = v_student and e.concept_id = sc.concept_id
    );

  update traps.student_concepts sc
  set times_logged = (
   select count(*)::int from traps.entries e
   where e.student_id = v_student and e.concept_id = sc.concept_id
  )
  where sc.student_id = v_student
    and sc.concept_id = any(v_concepts);
 end if;
end;
$$;

revoke all on function traps.update_gt(uuid,text,text,date,date,int,int), traps.delete_gt(uuid) from public, authenticated, anon;
grant execute on function traps.update_gt(uuid,text,text,date,date,int,int), traps.delete_gt(uuid) to recall_web;

commit;
