# Architecture

**The review gate lives in the database, not in app code.** Students see only reviewed (clinician or AI route), rights-attested, released items, even if app code, prompts or a merge go wrong.

## 1. Stack

| Layer    | Choice                                                                                                                               |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Web      | Next.js 16 (App Router, TypeScript)                                                                                                  |
| Sign-in  | Better Auth 1.7, email one-time code only, sign-up disabled, six-digit hashed code valid for five minutes, three attempts            |
| Mail     | nodemailer over SMTP or SMTPS                                                                                                        |
| Database | PostgreSQL 17 or later, native. Migrations in `postgres/migrations/`, applied in filename order after `postgres/bootstrap-roles.sql` |
| Tests    | `node:test`; PGlite for database checks; Playwright for browser checks                                                               |

The app uses no Supabase SDK, Supabase Auth or Data API. Supabase is one possible PostgreSQL host, not a dependency. `ts-fsrs` is installed, but the Traps path does not use it.

## 2. Repo layout

```
app/                   routes: role router (page.tsx), review desk, readiness, lab, student actions
components/ui/         shared UI kit
lib/session.ts         Better Auth set-up and asVerified() (sets the database identity per transaction)
lib/traps.ts           typed wrappers over the traps.* functions
postgres/              bootstrap-roles.sql and migrations/*.sql
ops/                   owner and agent tools (see below)
data/content/normalized/  the Traps question bank
tests/                 node:test suites and browser suites
```

Owner and agent tools in `ops/`:

- `staging-owner.mjs`: `inspect`, `import-registry`, `invite`, `verify`, `revoke`. Writes need `--confirm-private-staging`.
- `invite-batch.mjs`: invites many people from a CSV, using the same `invite` path.
- `import-traps-bank.mjs`: imports the question bank as the agent role.
- `import-review-packet.mjs`: imports the cardiovascular draft packet as the agent role.
- `verify-private-url.mjs`: anonymous check of a private HTTPS URL.
- `assert_published_integrity.sql`: read-only check of the active release against the gate rules (approval status, purpose, rights attestation, reviewer counts, tier A lead approval). It must return 0 rows; run it after every release.

## 3. Database roles

Identity: each transaction sets `request.jwt.claims` to `{"sub": <member uuid>}` with `set_config(..., true)`. `gate.actor()` reads it, and each RPC checks the caller's role before doing anything. The app sets it from its own server-side session, never from the browser.

| Role                    | Login                                      | Effective privileges (checked by replaying the migrations)                                                                  |
| ----------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `recall_auth_runtime`   | `DATABASE_AUTH_URL`                        | `select` on `recall_auth.user`; `select, insert, update, delete` on `recall_auth.session`, `verification`, `otp_budget`     |
| `recall_web`            | `DATABASE_REVIEW_URL`                      | No table access. Execute on the reviewer RPCs and on the student `traps.*` RPCs listed in section 5                         |
| `recall_agent`          | owner-created login granted `recall_agent` | `study_api.draft`, `study_api.import_draft_packet`, `traps.upsert_concepts`. No review or release rights                    |
| `recall_lead`           | owner or lead login using `set local role` | `study_api.attest_rights`, `study_api.release`, `study_api.quarantine`, `study_api.revise_rejected`. No direct table access |
| `recall_student`        | none in the app                            | `study_api.published` only                                                                                                  |
| `anon`, `authenticated` | none                                       | No access to `study_api`, `gate` or `traps`                                                                                 |

`gate.members`, the audit tables and the `traps` base tables have no grants for app roles. Students reach `traps` only through its functions.

## 4. Review gate (`gate` schema)

Tables:

- `gate.members`: user id, role (`student`, `reviewer`, `lead_reviewer`, `admin`, `agent_service`), `credential_verified_at`.
- `gate.items`: kind (`note` or `question`), tier (A, B or C), purpose (`normal`, `holdout` or `planted`), `current_version_id`, `quarantined_at`, `retired_at`.
- `gate.versions`: immutable content with a trigger-computed SHA-256 hash.
- `gate.reviews`: insert-only; one decision per reviewer per version.
- `gate.rights_attestations`: immutable; one per version, recorded by a lead.
- `gate.releases`, `gate.release_items`, `gate.active_release`: a release is a set of exact versions. `active_release` is a singleton and is replaced by each new release.
- `gate.draft_packet_entries`: makes imports idempotent.
- `gate.member_admin_log`: append-only owner audit (invited, credential verified, revoked).
- `gate.status` (view): derived status for the current version only.

Rules, as implemented in `gate.status` and the RPCs:

- **Approved** needs at least two approvals on the current version. Tier A also needs two subject-reviewer approvals and one lead approval.
- **Rejected** if any reject exists on the current version. A revision is a new version with no reviews.
- **Quarantined** and **retired** override every other status.
- **Release** accepts only versions that are approved, `purpose = 'normal'`, have a rights attestation, and are not transfer proposals. Each release replaces the active release, so a release must list everything that should stay visible.
- Reviewers and leads count only when `credential_verified_at` is set.
- Approving a checklist requires all three boxes ticked (`study_api.submit_review`).

## 5. RPCs

Functions run as `SECURITY DEFINER` with `search_path` pinned. The migrations revoke execute from `PUBLIC`, `anon` and `authenticated`, then grant per role.

**Agent and owner (`study_api`):**

- `draft(kind, tier, purpose, body, item)`: agent only; normal purpose only.
- `import_draft_packet(key, entries)`: agent only; all-or-nothing packet of up to 300 entries; creates drafts that enter review.

**Reviewer desk (`recall_web`):** `review_page`, `review_queue_window`, `review_concept_page`, `submit_review(version, decision, rationale, checklist[3], seconds)`, `can_view_readiness`, `release_readiness`. A verified lead can see readiness counts. Nobody can approve, release or publish from that view.

**Lead (`recall_lead`):**

- `attest_rights(version, evidence)`: approved versions only. Evidence is 8 to 4,000 characters and should name the source of rights, not hold the material itself.
- `release(version_ids uuid[])`: all listed versions must be eligible. Replaces the active release.
- `quarantine(item)`: removes an item from student view immediately. **No function reverses it.**
- `revise_rejected(item, current_version, body, reason)`: creates a revision of a rejected item.

**Students (`recall_web`, through `traps.*`):**

- Setup and reading: `whoami`, `overview`, `receipt(gt)`, `weakest_subject`, `set_prefs(exam, show_marks, reminder)`.
- Logging: `log_gt(platform, name, taken_on, next_gt, answered, flagged)` (20 a day), `add_entry(gt, concept, not_listed_subject, question_no, key_disputed)` (60 per test), `remove_entry(entry)`.
- Study: `next_card()` returns the question stem and option text only. `answer(item, chosen, confidence, mode)` grades on the server and returns the answer index and rationales only after the answer. `hunt(subject, limit)` returns unseen questions; the app asks for 5.
- Data rights: `export_my_data()` and `delete_my_data()`.

**Agent and students (`traps`):** `upsert_concepts(jsonb)` is agent only.

Internal helpers with no grants: `traps.published_items`, `traps.studyable_concepts`, `traps.held_back`, `traps.rate`, `traps.gt_rate`.

**Student visibility.** `traps.published_items()` returns only versions that are approved, `purpose = 'normal'`, attested, not transfer proposals, and in the active release. A concept is studyable only when it has at least one released note and one released question.

## 6. Traps tables (`traps` schema)

`concepts` (from the bank), `gt_logs` (one per Grand Test), `entries` (one per trap), `student_concepts` (the queue, with `cleared_at`), `attempts` (every answer), `prefs`. App roles cannot read any of them directly.

Clearance: two sure-and-correct, non-hunt answers on different items at least seven days apart. A "key looks wrong" trap does not enter the queue.

## 7. Known gaps

- There is no release screen. Release is a SQL call by a lead (see the runbook).
- No function in the repo can undo quarantine.
- Reminders are stored in `traps.prefs.reminder`, but nothing sends them.

## Request speed (December 2026)

Every click is one server action: session check, one transaction, one database function. App
(Vercel `sin1`) and database (Neon `ap-southeast-1`) are in the same region, so round trips are
about 1–2 ms. The work inside the database is what decides speed.

**Released questions are stored, not recomputed.** The release gate (`gate.status` over every
item, review and reviewer) used to run on every request through `traps.published_items()`: about
235 ms per call, several calls per page. `traps.published` now holds the result, and triggers on
every table the gate reads keep it in step inside the same transaction as the change, so a
quarantine, retirement or disabled reviewer still takes effect the moment it commits.
`traps.published_drift()` must be 0 (the DB tests assert it after every suite).

Measured on a branch of the live data:

| Function                        | Before                     | After       |
| ------------------------------- | -------------------------- | ----------- |
| `traps.home()` (Home page)      | 705 ms warm, 2,675 ms cold | 9 ms        |
| `traps.daily()` (today's paper) | 284–301 ms                 | 31 ms       |
| `traps.answer()` (each Check)   | 220 ms                     | about 20 ms |

**Rules for new database functions**

- Read released questions from `traps.published_items()` (inlined) or `traps.published`, never
  from `traps.compute_published()` on a request path.
- Sort and filter on ids and keys; join question bodies only for the rows you return.
- Check a new function with `explain (analyze, summary on)` on a branch of the live data before
  release; anything over ~50 ms on a request path needs a reason.

**Scale.** At about 20–50 ms of database time per click, 1,000 active students clicking every
20 seconds is about 50 requests a second, or 1–2.5 database CPU-seconds a second: within the
current autoscaling limit (2 CU). Two settings matter before that:

- Use Neon's pooled host (`-pooler`) for `DATABASE_AUTH_URL` and `DATABASE_REVIEW_URL`, so many
  app instances share a few hundred server connections. The app only uses transaction-local
  settings, which transaction pooling supports.
- On the free plan the database suspends after 5 minutes idle; the next click waits for it to
  wake (around half a second to a second). A paid plan can keep it running.
  `traps.daily()` still reads every released question once per call, so it grows with the bank
  (roughly 100 ms at 30,000 questions); a per-student queue is the next step if that matters.
