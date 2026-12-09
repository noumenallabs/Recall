begin;

-- AI approval policy, owner-set. The defaults keep the earlier rule: 2 model families (3 for tier A).
-- min_reviewers counts distinct eligible AI reviewer accounts. An owner may lower the families to 1
-- (for example, two independent Haiku reviewers) with:
--   update gate.ai_policy set min_families=1, min_families_tier_a=1, min_reviewers=2;
-- Every approval still needs the reviewer's own blind answer to match the key, and any reject still blocks.
create table gate.ai_policy(
 singleton boolean primary key default true check (singleton),
 min_families int not null default 2 check (min_families>=1),
 min_families_tier_a int not null default 3 check (min_families_tier_a>=1),
 min_reviewers int not null default 2 check (min_reviewers>=2)
);
insert into gate.ai_policy default values;
revoke all on gate.ai_policy from public;

-- Several reviewer accounts may share a model now; the policy decides whether distinct families are required.
drop index gate.ai_reviewer_model_unique;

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
  coalesce(a.ai_families>=(case when i.tier='A' then p.min_families_tier_a else p.min_families end)
   and a.ai_reviewers>=p.min_reviewers,false) as ai_ok
 from gate.items i cross join gate.ai_policy p left join lateral (
  select count(*) filter(where r.decision='approve' and r.model is null) approved,
  count(*) filter(where r.decision='approve' and r.model is null and not r.lead_at_review) subject_approved,
  count(*) filter(where r.decision='approve' and r.model is null and r.lead_at_review) lead_approved,
  count(distinct am.family) filter(where r.decision='approve' and r.model is not null
    and m.role='ai_reviewer' and m.credential_verified_at is not null and r.model=m.model
    and (u.id is null or u."disabledAt" is null)
    and (i.kind<>'question' or r.ai_answer=(v.body->>'answerIndex')::int)) ai_families,
  count(distinct r.reviewer_id) filter(where r.decision='approve' and r.model is not null
    and m.role='ai_reviewer' and m.credential_verified_at is not null and r.model=m.model
    and (u.id is null or u."disabledAt" is null)
    and (i.kind<>'question' or r.ai_answer=(v.body->>'answerIndex')::int)) ai_reviewers,
  bool_or(r.decision='reject') rejected
  from gate.reviews r
  join gate.members m on m.user_id=r.reviewer_id
  join gate.versions v on v.id=r.version_id
  left join gate.ai_models am on am.model=r.model
  left join recall_auth."user" u on u.id=m.user_id
  where r.version_id=i.current_version_id
 ) a on true
) x;

commit;
