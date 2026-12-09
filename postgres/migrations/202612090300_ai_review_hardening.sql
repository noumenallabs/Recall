begin;

-- AI review hardening. Canonical models are seeded and counted by family, so two models of one family
-- (say, two opus variants) count once. Each AI reviewer has one model, and an AI reviewer runs under its own role.

-- 1. Canonical models. A reviewer's model must be one of these rows.
create table gate.ai_models(
 model text primary key check (model ~ '^claude-[a-z0-9-]+$'),
 family text not null check (family ~ '^[a-z]+$')
);
insert into gate.ai_models(model,family) values
 ('claude-opus-5-5','opus'),
 ('claude-sonnet-5-5','sonnet'),
 ('claude-haiku-5-5','haiku'),
 ('claude-fable-5-2','fable');
alter table gate.members add constraint members_model_fkey foreign key(model) references gate.ai_models(model);
-- One ai_reviewer member per model, so a model cannot approve twice through two accounts.
create unique index ai_reviewer_model_unique on gate.members(model) where role='ai_reviewer';

-- 2. Separate role for AI reviewers. Created once; the runner sets this role for its work.
do $$ begin
 if not exists (select from pg_roles where rolname='recall_ai_reviewer') then
  create role recall_ai_reviewer nologin;
 end if;
end $$;
grant usage on schema study_api to recall_ai_reviewer;

-- 3. submit_ai_review: a disabled account is refused, as the other reviewer paths refuse it by readiness.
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
revoke execute on function study_api.submit_ai_review(uuid,text,text,integer) from public, anon, authenticated, recall_agent;
grant execute on function study_api.submit_ai_review(uuid,text,text,integer) to recall_ai_reviewer;

revoke execute on function study_api.ai_review_queue(integer) from recall_agent;
grant execute on function study_api.ai_review_queue(integer) to recall_ai_reviewer;

-- 4. Status. AI approvals count distinct families of currently eligible AI reviewers: verified, not disabled.
-- A member with no auth user row is not disabled. Any AI reject still counts, whoever cast it (fail closed).
-- Human counting is unchanged.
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
  count(distinct am.family) filter(where r.decision='approve' and r.model is not null and m.role='ai_reviewer'
    and m.credential_verified_at is not null and (u.id is null or u."disabledAt" is null)) ai_families,
  bool_or(r.decision='reject') rejected
  from gate.reviews r
  join gate.members m on m.user_id=r.reviewer_id
  left join gate.ai_models am on am.model=m.model
  left join recall_auth."user" u on u.id=m.user_id
  where r.version_id=i.current_version_id
 ) a on true
) x;

-- 5. Verified admins may redraft a rejected item, as verified lead reviewers may. Only the role check is widened.
create or replace function study_api.revise_rejected(p_item uuid,p_current uuid,p_body jsonb,p_reason text) returns uuid
language plpgsql security definer set search_path=pg_catalog,gate as $$
declare revised uuid;
begin
 if not exists(select 1 from gate.members where user_id=gate.actor() and role in ('lead_reviewer','admin') and credential_verified_at is not null) then raise exception 'not permitted' using errcode='42501'; end if;
 if nullif(btrim(p_reason),'') is null or length(p_reason)>1000 or coalesce(jsonb_typeof(p_body),'')<>'object' then raise exception 'invalid correction' using errcode='22023'; end if;
 perform 1 from gate.items where id=p_item and current_version_id=p_current for update;
 if not found or not exists(select 1 from gate.status where id=p_item and status='rejected') then raise exception 'not a current rejected item' using errcode='55000'; end if;
 insert into gate.versions(item_id,body) values(p_item,p_body) returning id into revised;
 insert into gate.revision_log(version_id,previous_version_id,lead_id,reason) values(revised,p_current,gate.actor(),btrim(p_reason));
 update gate.items set current_version_id=revised where id=p_item;
 return revised;
end;
$$;

commit;
