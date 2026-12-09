-- Published-integrity assertion for the review gate (gate schema).
-- Must return 0 rows in production. Any row is a stop-the-line alert (04_ARCHITECTURE.md §7).
--
-- Each row is an item on the active release that breaks a rule that study_api.published()
-- and the release gate are meant to enforce:
--   * current status is not 'approved' (covers quarantined and retired)
--   * purpose is not 'normal' (holdout or planted content)
--   * the version is a transfer proposal (kept private from practice)
--   * no rights attestation exists for the released version
--   * basis 'clinician' without two verified human approvals (tier A: two subject and one lead)
--   * basis 'ai' without approvals from enough distinct model families of eligible AI reviewers
--     (tier A: three, else two). Eligible means verified and not disabled; see gate.status.
-- Human approvals are reviews with model null. AI approvals are reviews with a model, counted by the distinct
-- family of the review's model (gate.ai_models). A review counts only when its model is still the reviewer's own
-- model, and, for a question, its answer is the keyed answer. This mirrors gate.status (202612090500). Each route is checked by its own rule.
-- Run as the database owner. Read-only.

with live as (
  select ri.release_id, ri.item_id, ri.version_id, i.kind, i.tier, i.purpose, s.status, s.basis,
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
         count(*) filter (where r.model is null and not r.lead_at_review) as subject_approvals,
         count(*) filter (where r.model is null and r.lead_at_review) as lead_approvals
  from gate.reviews r
  join gate.members m on m.user_id = r.reviewer_id and m.credential_verified_at is not null
  join recall_auth."user" u on u.id = m.user_id and u."disabledAt" is null
  where r.decision = 'approve'
  group by r.version_id
),
-- AI approvals count distinct families and reviewers of eligible AI reviewers against gate.ai_policy, as gate.status does: verified, and not disabled.
-- A missing auth user row is not disabled, so the auth join is a left join here.
ai_families as (
  select r.version_id, count(distinct am.family) as ai_families, count(distinct r.reviewer_id) as ai_reviewers
  from gate.reviews r
  join gate.versions v on v.id = r.version_id
  join gate.items i on i.id = v.item_id
  join gate.members m on m.user_id = r.reviewer_id and m.role = 'ai_reviewer' and m.credential_verified_at is not null
   and m.model = r.model
  join gate.ai_models am on am.model = r.model
  left join recall_auth."user" u on u.id = m.user_id
  where r.decision = 'approve' and r.model is not null and (u.id is null or u."disabledAt" is null)
   and (i.kind <> 'question' or r.ai_answer = (v.body->>'answerIndex')::int)
  group by r.version_id
)
select l.release_id, l.item_id, l.kind, l.tier, l.status, l.basis, l.purpose, l.slot, l.attested,
       coalesce(a.subject_approvals, 0) as subject_approvals,
       coalesce(a.lead_approvals, 0) as lead_approvals,
       coalesce(f.ai_families, 0) as ai_families, coalesce(f.ai_reviewers, 0) as ai_reviewers
from live l
left join verified_approvals a on a.version_id = l.version_id
left join ai_families f on f.version_id = l.version_id
cross join gate.ai_policy p
where l.status <> 'approved'
   or l.purpose <> 'normal'
   or l.slot = 'transfer-proposal'
   or not l.attested
   or (l.basis = 'clinician' and (
        coalesce(a.subject_approvals, 0) + coalesce(a.lead_approvals, 0) < 2
        or (l.tier = 'A' and (coalesce(a.subject_approvals, 0) < 2 or coalesce(a.lead_approvals, 0) < 1))))
   or (l.basis = 'ai' and (coalesce(f.ai_families, 0) < (case when l.tier = 'A' then p.min_families_tier_a else p.min_families end)
        or coalesce(f.ai_reviewers, 0) < p.min_reviewers));
