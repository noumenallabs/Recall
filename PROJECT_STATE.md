# PROJECT_STATE

This is the single source of progress. The agent appends a session report after each working session. The founder records gate decisions. Every count comes from a database query: paste the query or a reference to its output with each count.

## Current status

| Field              | Value                                                                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product            | Daily practice app with baseline, day-30 recheck and progress; mock-test traps as a feature (see README). Changed 2026-12-09 at the owner's direction |
| Gate plan          | v3 (2026-12-06), unchanged                                                                                                                            |
| Current milestone  | M0: local pilot build; gate remains open                                                                                                              |
| Deployed           | No hosted deployment is recorded. The unauthenticated demo was removed in commit f111c71                                                              |
| Medical lead       | not named                                                                                                                                             |
| Verified reviewers | 0 (last recorded; not re-checked against a database this session)                                                                                     |
| Active release     | none (last recorded; not re-checked)                                                                                                                  |
| Studyable concepts | 0. Nothing is released, so no student can study yet                                                                                                   |
| Students invited   | 0                                                                                                                                                     |

Design system: [DESIGN.md](DESIGN.md).

## What is built

- **Traps schema and functions** (`postgres/migrations/202612080100_traps.sql`): concepts, Grand Test logs, traps, queue, attempts, preferences, server-graded answers, receipts, hunt, export and delete. Covered by `tests/traps.test.mjs` on PGlite.
- **Review gate** (migrations 202612060001–202612080100): immutable versions, insert-only reviews, derived status, rights attestation, release and quarantine. Covered by PGlite and native-PostgreSQL tests.
- **Content bank and importer**: `data/content/normalized/` (2,297 concepts, 6,067 questions, all AI-normalised and not study-ready) and `ops/import-traps-bank.mjs`. Checked with `--dry-run`; the database import is covered by `tests/import-traps.test.mjs`.
- **Owner tools**: `ops/staging-owner.mjs` (inspect, import-registry, invite, verify, revoke) and `ops/invite-batch.mjs` (CSV invites through the same invite path, with a dry run). Covered by `tests/invite-batch.test.mjs`.
- **Sign-in and access**: Better Auth email codes, sign-up disabled, two separate database logins, role router.
- **Review desk and readiness page**: the desk for reviewers and leads, and a read-only readiness view for leads.
- **Student app**: routes and components are unfinished.

## What is not built or not true

- **No clinician has reviewed anything.** No approvals, rights attestations or releases exist in any database this session checked. No named clinician exists yet.
- **No release tool.** A lead releases by SQL (runbook step 6). The app has no release button.
- **Quarantine cannot be undone.** No function reverses it.
- **Reminders are stored, not sent.** `traps.prefs.reminder` is written but nothing reads it to send mail or push.
- **Students can export and delete their own data** (Settings). Revoking an invite disables sign-in and keeps review history.
- **`ts-fsrs` is installed but unused.**
- **Hosting, SMTP and an approved host** are not set up. Gate items in `STAGING.md` remain open.

## Next steps

1. Name a medical lead and at least two subject reviewers. Run runbook steps 4 to 6 on a private staging database for one subject, with real credential checks and real rights references.
2. Decide whether quarantine needs a reversal path, and whether release needs a screen or stays SQL.
3. Add `ops/assert_published_integrity.sql` to a nightly job.
4. Decide who sends reminders, and how. Until then, do not describe reminders as working.
5. Write an owner procedure for full erasure of a sign-in account, covering the append-only audit log.

## Gate log (founder only)

| Gate                              | Status | Evidence | Signed by      | Date |
| --------------------------------- | ------ | -------- | -------------- | ---- |
| M0 exit                           | open   |          |                |      |
| M1 exit                           | open   |          |                |      |
| M2 exit                           | open   |          |                |      |
| Pilot thresholds pre-registered   | open   |          | founder + lead |      |
| M3 decision (GO / ITERATE / STOP) | open   |          |                |      |

## Test commands

- `npm test`: `node:test` suites (database checks use PGlite).
- Playwright suites: `npm run test:e2e`, `test:e2e:staging`, `test:e2e:lab`, `test:e2e:draft`, `test:e2e:traps`. The full list and what each needs is in [README.md](README.md).

## Pre-registered pilot thresholds

To be confirmed before day 0. The proposed values are in `02_MILESTONES.md` M3.

| Threshold                             | Proposed                                            | Confirmed |
| ------------------------------------- | --------------------------------------------------- | --------- |
| Min SYSTEM − CONTROL holdout accuracy | 10 pp, CI lower bound > 0                           |           |
| Engagement                            | ≥60% of completers active ≥4 days/week in weeks 3–4 |           |
| Critical errors in published items    | 0                                                   |           |

## Founder approvals

Spending, accounts, outreach, deployments. The agent acts only on rows listed here.

| Date | Approval | Scope | Expires |
| ---- | -------- | ----- | ------- |

## Open blockers

| ID  | Blocker | Needs | From | Since |
| --- | ------- | ----- | ---- | ----- |

## Decisions log

| Date       | Decision                                                                                                                                                                                                                             | Why                                                                                                                                  | Revisit if                                                                   |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| 2026-12-06 | Pilot system: cardiovascular                                                                                                                                                                                                         | Dense cross-subject integration; reasonable default                                                                                  | Research or the lead suggests a better first system                          |
| 2026-12-06 | Recall-based PYQs excluded                                                                                                                                                                                                           | NBEMS treats compiling recalls as an NDA breach                                                                                      | Official public release of past papers                                       |
| 2026-12-06 | MedMCQA is eval-only (superseded 2026-12-17)                                                                                                                                                                                         | Splits come from coaching mock series and past AIIMS PG / NEET PG papers                                                             | Never for student-facing use                                                 |
| 2026-12-17 | Filtered MedMCQA may be shown to students once each question is rewritten in original words, every option is explained and it passes AI review; exam-labelled questions are held and the NEET PG dev split stays in a separate table | Owner decision: the point of the import is a bigger bank. Rewording addresses the source questions' wording rights (docs/MEDMCQA.md) | Rights complaints or key-error reports on MedMCQA questions                  |
| 2026-12-17 | The filtered MedMCQA set (77,994 questions, source wording) is kept in the public repo under data/content/medmcqa                                                                                                                    | Owner decision: keep the import input versioned with the code. Students still see only reworded versions                             | A takedown request from MedMCQA's authors or a question's original publisher |

## Session reports (newest first)

### Session 2026-12-09, study app first; traps become a feature

- Stage: the owner chose the original study-app scope (daily practice, baseline, delayed results) as the product, with mock-test traps kept as a feature. "Traps found" had been proposed during a design pass and was never chosen by the owner.
- Verified done: migration 202612100300 (daily set with spaced repetition, baseline and day-30 recheck, progress); `tests/practice.test.mjs` on PGlite; new Today, practice, baseline, recheck and progress screens; bottom navigation Today, Progress, Mock tests, Settings. Guest Start is now a plain form POST to `/start`, so it works before scripts load. Unit tests, typecheck and all browser suites passed locally.
- Counts (from DB, Neon, earlier this day): questions 5,472 approved / 154 rejected / 441 in review; cards 2,150 / 108 / 39. Active release: none, so students still see no questions until the owner approves attestation and release.
- Deployed: Vercel (recall-neetpg.vercel.app) runs main; this session's work is on branch claude/focused-lovelace-7h1stv until merged.
- Next: owner decision on rights attestation and release; merge and verify live.

### Session 2026-12-08, Traps found: docs, invite batch and pilot rehearsal

- Added `ops/invite-batch.mjs`: CSV invites (`email,name,role`) through the existing `manage()` invite path. It validates the whole file before connecting, writes only with `--confirm-private-staging`, and never prints addresses or names. `tests/invite-batch.test.mjs`: 7 of 7 passed, including a PGlite run of the invite path with a duplicate and a hard database error.
- Rewrote `README.md`, `docs/04_ARCHITECTURE.md` and added `docs/OPERATOR-RUNBOOK.md`. Role privileges were read by replaying the migrations in PGlite, not from memory.
- Rehearsal in disposable PGlite with fictional identities (not hosted, not a clinical check): migrations, two verified reviewers and one verified lead, import of one concept (5 items), approvals, rights attestation, release, quarantine and the emergency stop all behaved as the runbook states. Counts: 5 imported, 5 approved, 5 released, 4 after quarantine, 0 after the stop.
- Bank counts come from `--dry-run` of the importer (file counts, not a database): 2,297 concepts, 6,067 questions.
- Findings: no release tool exists; quarantine cannot be reversed; `ops/assert_published_integrity.sql` is stale; the invite tool cannot create `agent_service` members (done by SQL in the runbook).
- Deployed: no. Review status: 0 verified reviewers and no lead, as last recorded. Nothing committed.
- Next: finish the student UI and get the build green; then the first real credential-checked pilot on private staging.

### Session 2026-12-06, December 7 release candidate

- Original cardiovascular authoring inventory: 50 concepts, 50 notes, 250 questions with 84 unique source URLs and five proposed slots per concept. 40 immutable notes currently meet the proposed length; ten longer old-note replacements are separate authoring proposals, not imported revisions. Factual authoring checks are not medical sign-off. No proprietary competitor assets or questions were used.
- Disposable PostgreSQL native intake: 50 notes + 250 questions, zero medical reviews, approvals or published medical items. A separate fictional test verified a transfer proposal could not enter a normal release after simulated approval and rights. No real users or invites.
- Fixed a queue limit revealed by importing more than 100 items, adding 25-item server pages and risk filtering. All 300 were reachable without repeat across pages in the stable native test. Reviewer role and audience restrictions preserved. Learner lab: resume, visible progress, next-due review, and post-submit feedback; synthetic only.
- Owner-private demo v2 saved but not live. December 7, 2026, 08:00 IST: run tests and make the two separate release decisions in RELEASE-GATE.md. Do not activate a medical/student release without verified host/OTP, real medical lead/reviews/rights and signed gates. No real pilot or full spec claim.

### Session 2026-12-06, repeatable intake and release readiness

- Added verified-lead-only release readiness and transactional intake for the private cardiovascular packet. Native PostgreSQL 17.12 imported 10 notes and 30 questions once, including concurrent repeats. Duplicate, changed and truncated packet cases failed closed. Counts: 40 in review, 0 approved, 0 reviews, 0 released or student-visible. The local test actors were fictional and no reviews of medical material were performed.
- Verified the isolated lead OTP browser path, anonymous/ordinary role/revoked denial, mobile accessibility, production build and TypeScript checks. Proposed a 50-concept sequence and practical acceptance criteria for medical-lead sign-off without inventing curriculum codes.
- Still local engineering, not an M0 exit or a hosted reviewer or student release. Named medical lead, reference rules and founder gate remain open.

### Session 2026-12-06, web-checked cardiovascular authoring draft

- Owner asked to do it end to end and verify facts on the web. Drafted ten cardiovascular foundations notes and 30 original questions using 12 reference pages, with source-section anchors and rationales for all options. No diagnosis, treatment, recall or dosing content. The approved scope and human review gate remain open.
- Independent arithmetic test recomputed all six numerical item answers. Native disposable reviewer queue accepted all 40 versions as in_review; zero reviews, approvals, releases and published items. Disposable sign-in bound to fictional test identities only.
- Medical lead must confirm scope, evidence precedence and final positioning. No student saw the content; no live publication or pilot started.

### Session 2026-12-06, local phase rehearsal

- Owner requested local work without waiting for hosting. Built a loopback-only learner lab with invented, nonmedical lessons that exercise diagnosis, confidence, miss capture, spaced recheck, balanced withholding, a simulated day-30 assessment, expansion fixtures, two profile IDs, anonymous export and correction logging.
- Lab results are synthetic. Six base and two expansion fixture concepts; zero clinical topics drafted, reviewed or published, zero participants, zero efficacy findings. SQLite lab state is isolated from the pending PostgreSQL medical workflow.
- Verified build/typecheck, 12 database/engine checks, two local lab browser flows and accessibility checks; mobile and desktop screenshots inspected. Existing native reviewer and restore smoke tests are separate.
- Actual status: M0 local readiness; founder/medical sign-off still open. Hosted work is deferred per owner, not completed. No real M1–M7 gate has passed. Nothing public.

### Session 2026-12-06, staging-readiness handoff

- Added owner-only invite, credential receipt, immediate revocation and metadata import operations, with an append-only owner audit. No invitation was sent to a real person.
- Native PostgreSQL backup and restore of a disposable test database succeeded, with role isolation, audit and revocation preserved. Build/typecheck, 8 database checks, 2 mobile/desktop fixture checks and 4 native PostgreSQL/SMTP browser checks passed. These are not hosted checks.
- Added a public-document-only, five-product UX benchmark and the M0–M7 evidence checklist. No clinical claims, questions or student data were drafted, ingested or exposed.
- Deployment: none. Outstanding M0 gates: approved private HTTPS host, PostgreSQL and SMTP; verified hosted role and mail smoke; qualified medical lead and written founder sign-off. M1–M7 not started.

### 2026-12-06, Portable PostgreSQL/auth migration

- Next.js reviewer desk now uses standard PostgreSQL, Better Auth invite-only OTP and SMTP; Supabase is one optional PostgreSQL host, not a runtime auth or API dependency.
- App sign-in and SQL review use distinct runtime credentials. Existing version-specific review, rights and release rules remain; no clinical content or deployment.
- Production build and typecheck, 8 database/registry checks, 2 fixture browser tests, and 3 native PostgreSQL 17.12/loopback SMTP browser tests passed.
- Hosted PostgreSQL provider, private app hosting, hosted mail verification, and medical lead setup remain open.

### Session 2026-12-06, M0 integration checkpoint

- Implemented invite-only OTP, blind reviewer queue, evidence links, validated reviewer actions and append-only correction trail. Retained 224 registry metadata rows.
- Build, typecheck, database checks, mobile/desktop fixture checks and isolated authenticated browser checks passed on Dot. Reviewed mobile/desktop screenshots; mobile picker saves space after visual review. No outdated pinned direct dependencies shown by npm.
- No deployment, clinical content, activated release or medical verification. Real private staging, signing, mail delivery, hosted role checks and qualified medical lead remain open.

### Session 2026-12-06, M0 local checkpoint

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
