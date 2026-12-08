-- Published-integrity assertion for the review gate (gate schema).
-- Must return 0 rows in production. Any row is a stop-the-line alert (04_ARCHITECTURE.md §7).
--
-- Each row is an item on the active release that breaks a rule that study_api.published()
-- and the release gate are meant to enforce:
--   * current status is not 'approved' (covers quarantined and retired)
--   * purpose is not 'normal' (holdout or planted content)
--   * the version is a transfer proposal (kept private from practice)
--   * no rights attestation exists for the released version
--   * fewer than two approvals from currently verified, enabled reviewers
--   * tier A without two subject-reviewer approvals and one verified lead approval
-- Run as the database owner. Read-only.

with live as (
  select ri.release_id, ri.item_id, ri.version_id, i.kind, i.tier, i.purpose, s.status,
         v.body->>'slot' as slot,
         exists (select 1 from gate.rights_attestations a where a.version_id = ri.version_id) as attested
  from gate.active_release ar
  join gate.release_items ri on ri.release_id = ar.release_id
  join gate.items i on i.id = ri.item_id and i.current_version_id = ri.version_id
  join gate.versions v on v.id = ri.version_id
  join gate.status s on s.id = i.id
),
verified_approvals as (
  select r.version_id,
         count(*) filter (where not r.lead_at_review) as subject_approvals,
         count(*) filter (where r.lead_at_review) as lead_approvals
  from gate.reviews r
  join gate.members m on m.user_id = r.reviewer_id and m.credential_verified_at is not null
  join recall_auth."user" u on u.id = m.user_id and u."disabledAt" is null
  where r.decision = 'approve'
  group by r.version_id
)
select l.release_id, l.item_id, l.kind, l.tier, l.status, l.purpose, l.slot, l.attested,
       coalesce(a.subject_approvals, 0) as subject_approvals,
       coalesce(a.lead_approvals, 0) as lead_approvals
from live l
left join verified_approvals a on a.version_id = l.version_id
where l.status <> 'approved'
   or l.purpose <> 'normal'
   or l.slot = 'transfer-proposal'
   or not l.attested
   or coalesce(a.subject_approvals, 0) + coalesce(a.lead_approvals, 0) < 2
   or (l.tier = 'A' and (coalesce(a.subject_approvals, 0) < 2 or coalesce(a.lead_approvals, 0) < 1));
