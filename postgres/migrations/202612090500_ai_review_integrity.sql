begin;

-- AI review integrity. Builds on 202612090100 through 202612090400, which are not edited.

-- 1. Status. An AI approval counts toward a family only when all of these hold:
--    the reviewer is verified and not disabled; the review's model (the model recorded on the review, not the
--    member's current one) is the member's own model; and, for a question, the review's answer is the keyed answer.
--    The family is taken from the review's model, so a hand-inserted row with no matching answer never counts.
--    Rejects still count from anyone, as before. Human counting is unchanged.
--    Columns and their order are the same as before, so the view is replaced in place.
create or replace view gate.status as
select x.id, x.current_version_id,
 case when x.retired then 'retired'
  when x.quarantined then 'quarantined'
  when x.current_version_id is null then 'draft'
  when x.rejected then 'rejected'
  when x.clinician_ok or x.ai_ok then 'approved'
  else 'in_review' end as status,
 case when x.retired or x.quarantined or x.current_version_id is null or x.rejected then null
  when x.clinician_ok then 'clinician' when x.ai_ok then 'ai' end as basis
from (
 select i.id, i.current_version_id,
  i.retired_at is not null as retired,
  i.quarantined_at is not null as quarantined,
  coalesce(a.rejected,false) as rejected,
  coalesce(a.approved>=2 and (i.tier<>'A' or (a.subject_approved>=2 and a.lead_approved>=1)),false) as clinician_ok,
  coalesce(a.ai_families>=(case when i.tier='A' then 3 else 2 end),false) as ai_ok
 from gate.items i left join lateral (
  select count(*) filter(where r.decision='approve' and r.model is null) approved,
  count(*) filter(where r.decision='approve' and r.model is null and not r.lead_at_review) subject_approved,
  count(*) filter(where r.decision='approve' and r.model is null and r.lead_at_review) lead_approved,
  count(distinct am.family) filter(where r.decision='approve' and r.model is not null
    and m.role='ai_reviewer' and m.credential_verified_at is not null and r.model=m.model
    and (u.id is null or u."disabledAt" is null)
    and (i.kind<>'question' or r.ai_answer=(v.body->>'answerIndex')::int)) ai_families,
  bool_or(r.decision='reject') rejected
  from gate.reviews r
  join gate.members m on m.user_id=r.reviewer_id
  join gate.versions v on v.id=r.version_id
  left join gate.ai_models am on am.model=r.model
  left join recall_auth."user" u on u.id=m.user_id
  where r.version_id=i.current_version_id
 ) a on true
) x;

-- 2. Immutability. Once a member has reviewed, its role and model are fixed: a model change means a new member,
--    so every past review keeps the model that made it. Verification and disabling are unaffected.
create function gate.members_guard() returns trigger
language plpgsql security definer set search_path=pg_catalog,gate as $$
begin
 if (new.role is distinct from old.role or new.model is distinct from old.model)
    and exists(select 1 from gate.reviews r where r.reviewer_id=old.user_id) then
  raise exception 'role and model are fixed once a member has reviewed; create a new member instead' using errcode='55000';
 end if;
 return new;
end;
$$;
create trigger members_guard before update on gate.members
 for each row execute function gate.members_guard();

-- A canonical model that any member references cannot be changed or removed. This runs before the foreign key
-- check, so the refusal is the same 55000 for every referenced model.
create function gate.ai_models_guard() returns trigger
language plpgsql security definer set search_path=pg_catalog,gate as $$
begin
 if exists(select 1 from gate.members m where m.model=old.model) then
  raise exception 'a model that a member uses cannot be changed or removed' using errcode='55000';
 end if;
 return case when tg_op='DELETE' then old else new end;
end;
$$;
create trigger ai_models_guard before update or delete on gate.ai_models
 for each row execute function gate.ai_models_guard();

-- 3. submit_ai_review. Only normal items take AI reviews: holdout and planted items are refused, as the queue
--    already excludes them. The body is the 202612090300 definition with that one check added. The grants
--    are unchanged: create or replace keeps them.
create or replace function study_api.submit_ai_review(p_version uuid,p_decision text,p_rationale text,p_answer integer) returns void
language plpgsql security definer set search_path=pg_catalog,gate as $$
declare m gate.members; i gate.items; b jsonb; s text;
begin
 select * into m from gate.members where user_id=gate.actor() for share;
 if not found or m.role<>'ai_reviewer' or m.credential_verified_at is null
    or exists(select 1 from recall_auth."user" u where u.id=m.user_id and u."disabledAt" is not null)
 then raise exception 'not permitted' using errcode='42501'; end if;
 if p_decision is null or p_decision not in ('approve','reject')
    or nullif(btrim(p_rationale),'') is null or length(p_rationale)>4000
 then raise exception 'decision or rationale invalid' using errcode='22023'; end if;
 select * into i from gate.items where current_version_id=p_version and quarantined_at is null and retired_at is null for update;
 if not found then raise exception 'stale or unavailable version' using errcode='55000'; end if;
 -- Human submit_review has no purpose check, so there is no precedent to match here. Refuse with 55000.
 if i.purpose<>'normal' then raise exception 'item is not open to AI review' using errcode='55000'; end if;
 select status into s from gate.status where current_version_id=p_version;
 if s<>'in_review' then raise exception 'not accepting reviews' using errcode='55000'; end if;
 select v.body into b from gate.versions v where v.id=p_version;
 if i.kind='question' then
  if p_answer is null or p_answer<0 or p_answer>=coalesce(jsonb_array_length(b->'options'),0) then
   raise exception 'answer out of range' using errcode='22023'; end if;
  if p_decision='approve' and p_answer is distinct from (b->>'answerIndex')::int then
   raise exception 'AI approval must match the answer key' using errcode='22023'; end if;
 elsif p_answer is not null then
  raise exception 'notes take no answer' using errcode='22023';
 end if;
 insert into gate.reviews(version_id,reviewer_id,lead_at_review,decision,rationale,model,ai_answer)
  values(p_version,m.user_id,false,p_decision,btrim(p_rationale),m.model,p_answer);
end;
$$;

-- 4. The recall_ai_reviewer role is created in postgres/bootstrap-roles.sql, with the other roles. The guarded
--    block in 202612090300 stays as it is, and does nothing when the role already exists.

commit;
