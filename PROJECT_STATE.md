# PROJECT_STATE

The single source of progress truth. The agent appends a session report after every working session. The founder records gate decisions. Counts must come from database queries. Paste the query or its output reference with each count.

## Current status

| Field | Value |
|---|---|
| Plan version | v3 (2026-12-06) |
| Current milestone | M0 — local release candidate; gate remains open |
| Milestone started | Local M0 implementation; gate remains open |
| Deployed | medical/reviewer app not deployed; owner-only synthetic demo v1 live |
| Medical lead | not hired |
| Verified reviewers | 0 |
| Active release | none |

## Gate log (founder only)

| Gate | Status | Evidence | Signed by | Date |
|---|---|---|---|---|
| M0 exit | open | | | |
| M1 exit | open | | | |
| M2 exit | open | | | |
| Pilot thresholds pre-registered | open | | founder + lead | |
| M3 decision (GO / ITERATE / STOP) | open | | | |

## Pre-registered pilot thresholds

To be confirmed before day 0. The proposed values are in `02_MILESTONES.md` M3.

| Threshold | Proposed | Confirmed |
|---|---|---|
| Min SYSTEM − CONTROL holdout accuracy | 10 pp, CI lower bound > 0 | |
| Engagement | ≥60% of completers active ≥4 days/week in weeks 3–4 | |
| Critical errors in published items | 0 | |

## Founder approvals

Spending, accounts, outreach, deployments. The agent acts only on rows listed here.

| Date | Approval | Scope | Expires |
|---|---|---|---|

## Open blockers

| ID | Blocker | Needs | From | Since |
|---|---|---|---|---|

## Decisions log

| Date | Decision | Why | Revisit if |
|---|---|---|---|
| 2026-12-06 | Pilot system: cardiovascular | Dense cross-subject integration; reasonable default | Research or the lead suggests a better first system |
| 2026-12-06 | Recall-based PYQs excluded | NBEMS treats compiling recalls as an NDA breach | Official public release of past papers |
| 2026-12-06 | MedMCQA is eval-only | Splits come from coaching mock series and past AIIMS PG / NEET PG papers | Never for student-facing use |

## Session reports (newest first)

### Session 2026-12-06 — December 7 release candidate
- Original cardiovascular authoring inventory: 50 concepts, 50 notes, 250 questions with 84 unique source URLs and five proposed slots per concept. 40 immutable notes currently meet the proposed length; ten longer old-note replacements are separate authoring proposals, not imported revisions. Factual authoring checks are not medical sign-off. No proprietary competitor assets or questions were used.
- Disposable PostgreSQL native intake: 50 notes + 250 questions, zero medical reviews, approvals or published medical items. A separate fictional test verified a transfer proposal could not enter a normal release after simulated approval and rights. No real users or invites.
- Fixed a queue limit revealed by importing more than 100 items, adding 25-item server pages and risk filtering. All 300 were reachable without repeat across pages in the stable native test. Reviewer role and audience restrictions preserved. Learner lab: resume, visible progress, next-due review, and post-submit feedback; synthetic only.
- Owner-private demo v2 saved but not live. December 7, 2026, 08:00 IST: run tests and make the two separate release decisions in RELEASE-GATE.md. Do not activate a medical/student release without verified host/OTP, real medical lead/reviews/rights and signed gates. No real pilot or full spec claim.

### Session 2026-12-06 — repeatable intake and release readiness
- Added verified-lead-only release readiness and transactional intake for the private cardiovascular packet. Native PostgreSQL 17.12 imported 10 notes and 30 questions once, including concurrent repeats. Duplicate, changed and truncated packet cases failed closed. Counts: 40 in review, 0 approved, 0 reviews, 0 released or student-visible. The local test actors were fictional and no reviews of medical material were performed.
- Verified the isolated lead OTP browser path, anonymous/ordinary role/revoked denial, mobile accessibility, production build and TypeScript checks. Proposed a 50-concept sequence and practical acceptance criteria for medical-lead sign-off without inventing curriculum codes.
- Still local engineering, not an M0 exit or a hosted reviewer or student release. Named medical lead, reference rules and founder gate remain open.


### Session 2026-12-06 — web-checked cardiovascular authoring draft
- Owner asked to do it end to end and verify facts on the web. Drafted ten cardiovascular foundations notes and 30 original questions using 12 reference pages, with source-section anchors and rationales for all options. No diagnosis, treatment, recall or dosing content. The approved scope and human review gate remain open.
- Independent arithmetic test recomputed all six numerical item answers. Native disposable reviewer queue accepted all 40 versions as in_review; zero reviews, approvals, releases and published items. Disposable sign-in bound to fictional test identities only.
- Medical lead must confirm scope, evidence precedence and final positioning. No student saw the content; no live publication or pilot started.


### Session 2026-12-06 — local phase rehearsal
- Owner requested local work without waiting for hosting. Built a loopback-only learner lab with invented, nonmedical lessons that exercise diagnosis, confidence, miss capture, spaced recheck, balanced withholding, a simulated day-30 assessment, expansion fixtures, two profile IDs, anonymous export and correction logging.
- Lab results are synthetic. Six base and two expansion fixture concepts; zero clinical topics drafted, reviewed or published, zero participants, zero efficacy findings. SQLite lab state is isolated from the pending PostgreSQL medical workflow.
- Verified build/typecheck, 12 database/engine checks, two local lab browser flows and accessibility checks; mobile and desktop screenshots inspected. Existing native reviewer and restore smoke tests are separate.
- Actual status: M0 local readiness; founder/medical sign-off still open. Hosted work is deferred per owner, not completed. No real M1–M7 gate has passed. Nothing public.


### Session 2026-12-06 — staging-readiness handoff
- Added owner-only invite, credential receipt, immediate revocation and metadata import operations, with an append-only owner audit. No invitation was sent to a real person.
- Native PostgreSQL backup and restore of a disposable test database succeeded, with role isolation, audit and revocation preserved. Build/typecheck, 8 database checks, 2 mobile/desktop fixture checks and 4 native PostgreSQL/SMTP browser checks passed. These are not hosted checks.
- Added a public-document-only, five-product UX benchmark and the M0–M7 evidence checklist. No clinical claims, questions or student data were drafted, ingested or exposed.
- Deployment: none. Outstanding M0 gates: approved private HTTPS host, PostgreSQL and SMTP; verified hosted role and mail smoke; qualified medical lead and written founder sign-off. M1–M7 not started.


### 2026-12-06 — Portable PostgreSQL/auth migration
- Next.js reviewer desk now uses standard PostgreSQL, Better Auth invite-only OTP and SMTP; Supabase is one optional PostgreSQL host, not a runtime auth or API dependency.
- App sign-in and SQL review use distinct runtime credentials. Existing version-specific review, rights and release rules remain; no clinical content or deployment.
- Production build and typecheck, 8 database/registry checks, 2 fixture browser tests, and 3 native PostgreSQL 17.12/loopback SMTP browser tests passed.
- Hosted PostgreSQL provider, private app hosting, hosted mail verification, and medical lead setup remain open.

### Session 2026-12-06 — M0 integration checkpoint
- Implemented invite-only OTP, blind reviewer queue, evidence links, validated reviewer actions and append-only correction trail. Retained 224 registry metadata rows.
- Build, typecheck, database checks, mobile/desktop fixture checks and isolated authenticated browser checks passed on Dot. Reviewed mobile/desktop screenshots; mobile picker saves space after visual review. No outdated pinned direct dependencies shown by npm.
- No deployment, clinical content, activated release or medical verification. Real private staging, signing, mail delivery, hosted role checks and qualified medical lead remain open.

### Session 2026-12-06 — M0 local checkpoint
- Verified done: migration, role-gated draft/review/release and rights attestation, quarantine, registry import and non-publishing review desk fixture; local database tests, application build/typecheck, and mobile/desktop Playwright and axe checks passed.
- Counts: the ephemeral registry query returned 224 metadata rows (221 unverified, 3 not applicable). No durable deployed database, no clinical content drafted, approved or published.
- Deployed: no.
- Review status: 0 verified reviewers, no lead, no live queue or active release.
- Blockers: authorized private staging environment, approved scoped credentials, verified medical lead and reference policy. Auth/RPC integration is verified with a loopback simulated provider only. Hosted wiring and credentials are absent.
- Next: verify native staging role enforcement, connect reviewer workflow and audit states, record staging smoke plus medical lead sign-off. Do not begin M1.

<!-- Agent: copy this block for each session -->
<!--
### Session YYYY-MM-DD
stage:
verified done:
counts (from DB):
deployed:
review status:
blockers:
next:
-->
