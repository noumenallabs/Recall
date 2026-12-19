# Operator runbook: private pilot

This runbook covers a private pilot on a PostgreSQL 17 host you control, after the owner approves the staging gate in [STAGING.md](STAGING.md). It is not a production procedure. No step publishes content by itself. Nothing is studyable until a verified lead attests rights and releases it.

**Secrets.** Keep connection URLs and passwords in environment variables or a password manager. Never paste them into chat or commit them. Commands below read them from the environment where the tool allows it.

| Variable | Used by | Login |
|---|---|---|
| `OWNER_DATABASE_URL` | manual login-role provisioning | database owner, with `CREATEROLE` |
| `STAGING_OWNER_DATABASE_URL` | `ops/apply-migrations.mjs`, `ops/staging-owner.mjs`, `ops/invite-batch.mjs` | database owner, with `CREATEROLE` for bootstrap |
| `AGENT_DATABASE_URL` | `ops/import-traps-bank.mjs` | `recall_agent_login` |
| `DATABASE_AUTH_URL` | the app (sign-in) | `recall_auth_login` |
| `DATABASE_REVIEW_URL` | the app (desk and students) | `recall_web_login` |
| `INTEGRITY_DATABASE_URL` | `ops/check-integrity.mjs`, `.github/workflows/integrity-check.yml` | read-only integrity login (or owner in read-only transactions) |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | `ops/verify-private-url.mjs`, `.github/workflows/deploy.yml` | Vercel Protection Bypass for Automation secret (optional; enables live smoke probes behind Vercel SSO) |

Remote URLs must use `sslmode=verify-full`. The app also needs `BETTER_AUTH_URL` (an exact HTTPS origin), `BETTER_AUTH_SECRET` (32 or more characters), `SMTP_URL` (`smtp:` with STARTTLS or `smtps:`) and `SMTP_FROM`. See `lib/session.ts`.

## 1. Bootstrap roles and run migrations

Use a direct or session-pooled owner connection to the **approved private stage**. Keep the owner URL in the environment and verify the database identity before any write. A migration check does not change the database:

```sh
node --env-file-if-exists=.env.local ops/apply-migrations.mjs --check
# Only after owner approval, a verified backup and a successful isolated rehearsal:
node --env-file-if-exists=.env.local ops/apply-migrations.mjs --apply --confirm-private-staging
node --env-file-if-exists=.env.local ops/apply-migrations.mjs --check
node --env-file-if-exists=.env.local ops/staging-owner.mjs inspect
```

The apply command takes a database-scoped advisory transaction lock. The pending SQL and its SHA-256 receipts commit together, or the batch rolls back. SQL files each have one outer `BEGIN;`/`COMMIT;`; the runner owns that boundary. Append new timestamped files; never rewrite a recorded migration or insert one behind an applied file. On a fresh database all application counts are zero.

The old runner tracked filenames only. After comparing the recorded prefix with the exact historical checkout and backup, explicitly attest it (this updates history, not the application schema):

```sh
node ops/apply-migrations.mjs --attest-legacy --confirm-private-staging
```

A manually migrated database with no ledger is blocked rather than guessed at. Only if operator records and a schema comparison prove the exact installed prefix, record that prefix with `--adopt-through <last-applied-file.sql> --confirm-private-staging`. Both modes record `checksum_source=attested`; new migrations record `applied`. Do not use attestation to acknowledge a checksum mismatch, fix a history gap, or claim unknown historical bytes were independently verified. Do not mix manual `psql` migration execution with the ledger-managed workflow. Restore or rehearse on an isolated copy if records are incomplete.

See [Release rehearsal and performance gates](RELEASE-REHEARSAL.md) for backup, rollback, provenance and scale verification steps.

## 2. Create login roles

As the owner, set each password with psql's `\password`, never in the command line.

```sql
create role recall_auth_login login;
\password recall_auth_login
grant recall_auth_runtime to recall_auth_login;
alter role recall_auth_login in database <database> set search_path = recall_auth;

create role recall_web_login login;
\password recall_web_login
grant recall_web to recall_web_login;

create role recall_agent_login login;
\password recall_agent_login
grant recall_agent to recall_agent_login;
```

Create the agent's member record. The owner tools cannot create this member, so insert it here. Generate a UUID and keep it as `AGENT_MEMBER_UUID`:

```sql
insert into gate.members (user_id, role) values ('<agent-member-uuid>', 'agent_service');
```

## 3. Import the question bank

Dry run first. It validates the bank and writes nothing:

```sh
node ops/import-traps-bank.mjs --dry-run
```

The full bank reports 2,297 concepts, 2,297 notes and 6,067 questions. Start with one subject:

```sh
node ops/import-traps-bank.mjs --db "$AGENT_DATABASE_URL" --agent "$AGENT_MEMBER_UUID" --subjects Medicine
```

`--subjects` takes NMC subject names, such as `Medicine`, and `--concepts` takes concept IDs. Each concept is one packet, so re-running is safe. The importer stops at the first failed packet and keeps the ones already committed.

Imported items are drafts in review. None of them is studyable yet.

MedMCQA (72,031 reworded questions) has its own importer and an owner off switch; see [MEDMCQA.md](MEDMCQA.md), Running it on the live database.

## 4. Invite reviewers and the lead, then verify credentials

Put the people in a CSV file with the header `email,name,role`. Roles are `reviewer`, `lead_reviewer` and `student`. Addresses must be lowercase.

```sh
node ops/invite-batch.mjs --file reviewers.csv --dry-run
node ops/invite-batch.mjs --file reviewers.csv --confirm-private-staging
```

The live run reads `STAGING_OWNER_DATABASE_URL` from the environment. Pass `--db` only if you accept the URL appearing in the command line. Each invited row prints an internal user ID. Keep it private, because `verify` needs it. Rows that already exist are reported as `already exists`. To find the ID for one of them, as the owner:

```sql
select u.id, m.role
from recall_auth."user" u join gate.members m on m.user_id = u.id
where u.email = '<address>';
```

Invites send no email and verify no one. A reviewer or lead cannot review or release until a human has checked their credentials. Record that check in your own credential-review system, and take the receipt ID from it. Write the verification input to a file, not the command line:

```json
{"id": "<internal-user-id>", "receipt": "<opaque-receipt-id>"}
```

```sh
node ops/staging-owner.mjs verify --confirm-private-staging < verify-reviewer.json
rm verify-reviewer.json
node ops/staging-owner.mjs inspect
```

The receipt may contain letters, digits and `_./:-` only. It must not be a certificate or personal details. `inspect` shows `verified_reviewers` and `verified_leads`.

Invitees sign in at the app's home page with their invited address. They receive a six-digit code by email, valid for five minutes, with three attempts.

## 5. Review on the desk

Verified reviewers and leads see the review desk on the home page. Each reviewer decides each item once:

- **Approve** needs all three checklist boxes ticked.
- **Reject** needs a rationale. A rejection blocks approval until the item is revised.

Approval rules, from `gate.status`: two approvals on the current version. A tier A item also needs two subject-reviewer approvals and one lead approval. A revision starts a new version with no reviews.

To track progress, run this as the owner:

```sql
select s.status, i.kind, i.tier, count(*)
from gate.items i join gate.status s on s.id = i.id
where i.purpose = 'normal'
group by 1, 2, 3
order by 1, 2, 3;
```

A verified lead can also open `/readiness`, a read-only page showing pending review, missing rights and release counts.

## 6. Lead: attest rights and release

The lead tool is `ops/lead-release.mjs`. It connects as the owner, then runs `set local role recall_lead` with the lead's member UUID as `sub`. The database enforces every rule, and the tool never writes gate tables. Outside loopback, use `sslmode=verify-full` on the owner URL. Run each command from a shell where `$OWNER_URL` is set, and replace `<lead-uuid>` with the lead's member UUID.

**6a. Status (read-only).** Prints readiness counts, approved versions still lacking rights attestation, and the number eligible to release. It also checks that its own listing agrees with `study_api.release_readiness()`.

```sh
node ops/lead-release.mjs status --db "$OWNER_URL" --lead <lead-uuid>
```

**6b. Attest rights.** The lead types the evidence; there is no default text. It should name the source of rights, not hold the material, and run 8 to 4,000 characters. Selection covers approved, unattested current versions, by `conceptId` or all of them. Output is counts only.

```sh
node ops/lead-release.mjs attest --db "$OWNER_URL" --lead <lead-uuid> --evidence "<source of rights>" --concept <conceptId> --dry-run
node ops/lead-release.mjs attest --db "$OWNER_URL" --lead <lead-uuid> --evidence "<source of rights>" --concept <conceptId>
node ops/lead-release.mjs attest --db "$OWNER_URL" --lead <lead-uuid> --evidence "<source of rights>" --all-approved
```

Repeat `--concept` for several concepts. A run is one transaction: a refusal records none of its attestations.

**6c. Release (lead).** `study_api.release` replaces the active release with exactly the set it is given. The tool therefore passes every eligible current version: approved, normal, attested, and not a transfer proposal. The dry run shows the count and what changes:

- *kept*: already released and still eligible, so students keep them.
- *added*: newly eligible, so students gain them.
- *dropped*: released but no longer eligible, for example quarantined or retired. Students lose them.

```sh
node ops/lead-release.mjs release --db "$OWNER_URL" --lead <lead-uuid> --dry-run
node ops/lead-release.mjs release --db "$OWNER_URL" --lead <lead-uuid> --confirm "RELEASE <count>"
```

`--confirm` must equal `RELEASE <count>` from the dry run exactly, or nothing is written. If the database refuses the release, for example because an item became ineligible after the dry run, nothing changes. Run the dry run again.

**6d. Check (owner):**

```sql
select * from gate.active_release;            -- one row
select count(*) from traps.published_items(); -- released, approved, attested items
select * from traps.studyable_concepts();     -- concepts with a released note and question
```

Then run the read-only integrity assertions (`ops/assert_published_integrity.sql` and `ops/assert_release_dispositions.sql`). They check the live release against the gate's publishing rules and release blockers, and must return 0 rows. Any row is a stop-the-line alert:

```sh
INTEGRITY_DATABASE_URL="$OWNER_URL" node ops/check-integrity.mjs
```

In GitHub Actions, `.github/workflows/integrity-check.yml` runs this same command automatically after every successful `Deploy to production` on `main` and on a nightly schedule using the `INTEGRITY_DATABASE_URL` secret (isolated from the `production` deploy environment so scheduled checks never wait for manual approval). Until `INTEGRITY_DATABASE_URL` is configured, the workflow skips cleanly with a warning instead of failing.

To verify a live staging or production deployment URL (checking `/build-info` provenance and `/` health in guest or private sign-in mode; set `VERCEL_AUTOMATION_BYPASS_SECRET` when the deployment sits behind Vercel SSO):

```sh
VERCEL_AUTOMATION_BYPASS_SECRET="$VERCEL_AUTOMATION_BYPASS_SECRET" node ops/verify-private-url.mjs https://<deployment-host> --expect-commit "$(git rev-parse HEAD)"
# For private invite-only deployments without guest mode:
VERCEL_AUTOMATION_BYPASS_SECRET="$VERCEL_AUTOMATION_BYPASS_SECRET" node ops/verify-private-url.mjs https://<deployment-host> --mode private --expect-commit "$(git rev-parse HEAD)"
```

In `.github/workflows/deploy.yml`, the post-deploy smoke step uses `VERCEL_AUTOMATION_BYPASS_SECRET` from the `production` environment secrets to send `x-vercel-protection-bypass`. Until that secret is configured, the step skips with a warning so production deploys are not blocked by Vercel SSO.

## 7. Invite students

Use the `invite-batch` command from step 4 with `student` rows. Students need no credential check, because the student functions check only the role. Students see nothing until a release includes their concepts. This is intended.

## 8. What students see

- After sign-in, the home page shows Today.
- **Grand Tests.** A student logs the platform, the test name, the date, the answered and flagged counts, then each trap by concept or by a "Not listed" subject. A receipt follows each test.
- **Study.** A concept card (core idea and trap warning), then one multiple-choice question. The student marks every answer Sure, Unsure or Guess. The answer index and rationales appear only after answering, because the server grades every answer. A concept clears after two sure-and-correct answers on different items, at least seven days apart.
- **Trap hunt.** Five unseen released questions in the student's weakest subject.
- **Key looks wrong.** A trap tagged this way stays out of the queue until a clinician reviews it.
- Students never see unreleased items, reviewer identities or answer keys before they answer.
- Reminders are saved but not sent. Nothing in the repo sends them.

## 9. Data export and deletion

- **Student export.** A signed-in student can download their data from the settings export link (`/settings/export`). It holds Grand Test logs, traps, concept progress, attempts and preferences, from `traps.export_my_data()`.
- **Student deletion.** The in-app delete action runs `traps.delete_my_data()`. It removes the same traps data.
- **Not covered by those actions:** the sign-in account (`recall_auth."user"`), the membership row (`gate.members`) and the owner audit log. To stop access, revoke the membership. That disables sign-in, ends sessions and clears pending codes, but keeps history:

  ```sh
  node ops/staging-owner.mjs revoke --confirm-private-staging < revoke.json   # {"id": "<internal-user-id>"}
  ```

- **Full erasure is not automated.** `gate.member_admin_log` is append-only and references the user row, so deleting that row is not one command. Record the decision and the method before you run any delete.
- **Pilot-wide export:** no owner tool exists for this.

## 10. Rollback: quarantine and emergency stop

- **One item.** As a lead, run `select study_api.quarantine('<item-uuid>');` in one transaction, after `set local role recall_lead` and `set_config('request.jwt.claims', json_build_object('sub', '<lead-uuid>')::text, true)`. The item drops out of student view at once. The next release (step 6c) removes it from the active set.
- **Quarantine cannot be undone.** No function in this repo clears it, and a quarantined item cannot be drafted again. Restoring one needs an owner-approved schema change. Decide before you quarantine.
- **Stop everything.** The owner runs `delete from gate.active_release;`. Students then see no released items, and `traps.published_items()` returns nothing. This was checked in the rehearsal.
- **Restore a release.** Run step 6c again. The tool releases the currently eligible set, so anything quarantined, retired or no longer approved drops out rather than failing the release. The dry run lists the dropped count before you confirm. To compare with the previous set, query `gate.release_items` as the owner.

## 11. AI review

An AI reviewer checks the drafted items before a human does. The runner is `ops/ai-review.mjs`. Each AI reviewer is one member with one model. An AI approval counts toward release only when it meets `gate.ai_policy`: by default two different model families for ordinary items and three for tier A, and always at least `min_reviewers` (2) distinct reviewer accounts. Each approving reviewer's own blind answer must match the key. Any AI rejection blocks the version.

**The policy.** The owner can relax the family rule, for example to two independent reviewers of one model: `update gate.ai_policy set min_families=1, min_families_tier_a=1, min_reviewers=2;`. Students see the same 'AI-reviewed' label either way, explained as at least two independent AI reviews.

**Create the AI reviewers.** As the owner, insert one member per model. Generate each user ID fresh, for example with `select gen_random_uuid();`. The model must be one of the canonical ids in `gate.ai_models`.

```sql
insert into gate.members (user_id, role, model, credential_verified_at)
values ('<fresh-uuid>', 'ai_reviewer', 'claude-opus-5-5', now());
insert into gate.members (user_id, role, model, credential_verified_at)
values ('<fresh-uuid>', 'ai_reviewer', 'claude-sonnet-5-5', now());
```

Several AI reviewers may share a model; under the default policy they count as one family. Give each AI reviewer a row in `recall_auth."user"` as well. The disable check reads that row, so a reviewer without one cannot be cut off by setting `disabledAt`.

**Grant the reviewer role.** `postgres/bootstrap-roles.sql` creates `recall_ai_reviewer` with the other roles. The runner connects as the owner and sets that role, so grant it once to the runner's login role: `grant recall_ai_reviewer to <runner login role>;`.

**Verify each AI reviewer in SQL.** `ops/staging-owner.mjs verify` handles only human reviewers and leads. Verify each AI member with `update gate.members set credential_verified_at = now() where user_id = '<ai-reviewer-uuid>' and role = 'ai_reviewer';`. An unverified AI reviewer cannot submit, and its approvals do not count.

**A model change is a new member.** Once a member has reviewed, the database refuses any change to its role or model, so every past review keeps the model that made it. To move to another model, create a new member for that model with a fresh user ID. The old member stays for history.

**Tier A needs a third family.** Before tier A items are reviewed, add a member for `claude-haiku-5-5` or `claude-fable-5-2` the same way. Without a third family, tier A items stay in review.

**Credentials.** The runner connects as the owner and sets the role `recall_ai_reviewer` for its own work. The Anthropic key goes in the runner's environment as `ANTHROPIC_API_KEY`, or in an `ant auth login` profile. Never put the key on the command line or in a file in the repository. The runner's logs carry identifiers and reasons only, never question or note text.

**Run it.** The model comes from `gate.members`, never from the command line. A response from any other model is not used.

```sh
npm run ai:review -- --reviewer <ai-reviewer-uuid> --dry-run
npm run ai:review -- --reviewer <ai-reviewer-uuid> --mode batch
npm run ai:review -- --reviewer <ai-reviewer-uuid> --resume <batch-id>
```

- `--dry-run` sends nothing and submits nothing. It prints the item count, the number of calls, and the first prompt, so check that no answer or explanation appears in the blind prompt.
- `--mode batch` is the default. The runner prints the batch id on stdout and waits for the batch to end. If the process stops, rerun with `--resume <batch-id>` to collect the results. A batch made by another reviewer is never submitted.
- `--mode sync --concurrency 4` sends one request at a time per item, for a small run.
- The run exits non-zero when every fetched item was skipped. Skips are listed on stderr with an id and a reason. An out-of-range blind answer is skipped as `invalid_answer`, with the version id.
- Authentication, permission and not-found errors stop the run, and no other call is made after the stop. So does a bad request on the first call, which means the request shape is wrong. Rate limits and server errors skip the item.
- A resumed batch made from an older prompt (`PROMPT_VERSION` in `ops/ai-review.mjs`) is counted as `wrong_reviewer` and is not submitted. Start a new batch for those items.

**Before a batch, run each reviewer live once.** For each AI reviewer, run `npm run ai:review -- --reviewer <ai-reviewer-uuid> --mode sync --limit 1` first. It checks the key, the model, the grants and the verification before a batch is paid for.

**Independence.** The two AI reviewers are independent because the operator runs each one with its own member ID. They share the one database role `recall_ai_reviewer`, so the database cannot tell them apart by role. Each run must name its own `--reviewer`.

**Disabling or unverifying an AI reviewer.** Disabling or unverifying an approving AI reviewer takes its approvals away at once. An item that it helped approve drops back to in review and leaves what students see, until it is reviewed again. `ops/assert_published_integrity.sql` flags any item on the active release that no longer meets its basis, so run `INTEGRITY_DATABASE_URL="$OWNER_URL" node ops/check-integrity.mjs` (or dispatch `.github/workflows/integrity-check.yml`) after either change.

**Rejections.** An AI reject blocks the version. The item stays out of release until a verified admin or lead redrafts it with `study_api.revise_rejected(<item-uuid>, <current-version-uuid>, '<corrected body as json>'::jsonb, '<reason>')`. The redraft goes back into review, and the AI reviewers review it again.

**Attest and release.** Once the AI and human reviews are complete, follow section 6. Attest rights, then release. A verified admin may run `ops/lead-release.mjs` in place of a lead.
