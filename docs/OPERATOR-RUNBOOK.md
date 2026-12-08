# Operator runbook: private pilot

This runbook is for a private pilot on a PostgreSQL 17 host you control, after the owner has approved the staging gate in [STAGING.md](STAGING.md). It is not a production procedure. No step publishes content by itself. Nothing is studyable until a verified lead has attested rights and released it.

**Secrets.** Keep every connection URL and password in environment variables or a password manager. Do not type them into chat or commit them. Commands below read them from the environment where the tool allows it.

| Variable | Used by | Login |
|---|---|---|
| `OWNER_DATABASE_URL` | migrations, login roles | database owner, with `CREATEROLE` |
| `STAGING_OWNER_DATABASE_URL` | `ops/staging-owner.mjs`, `ops/invite-batch.mjs` | database owner |
| `AGENT_DATABASE_URL` | `ops/import-traps-bank.mjs` | `recall_agent_login` |
| `DATABASE_AUTH_URL` | the app (sign-in) | `recall_auth_login` |
| `DATABASE_REVIEW_URL` | the app (desk and students) | `recall_web_login` |

Remote URLs must use `sslmode=verify-full`. The app also needs `BETTER_AUTH_URL` (an exact HTTPS origin), `BETTER_AUTH_SECRET` (32 or more characters), `SMTP_URL` (`smtp:` with STARTTLS or `smtps:`) and `SMTP_FROM`. See `lib/session.ts`.

## 1. Bootstrap roles and run migrations

On a fresh database, as the owner:

```sh
psql "$OWNER_DATABASE_URL" -v ON_ERROR_STOP=1 -f postgres/bootstrap-roles.sql
for f in postgres/migrations/*.sql; do
  psql "$OWNER_DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f" || break
done
```

Migrations run in filename order. For a database that already has the older schema, follow [STAGING.md](STAGING.md) step 2 instead.

Check the result:

```sh
STAGING_OWNER_DATABASE_URL="$OWNER_DATABASE_URL" node ops/staging-owner.mjs inspect
```

On a fresh database every count is zero.

## 2. Create login roles

As the owner. Set each password with psql's `\password`, never in the command itself.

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

Create the agent's member record. The owner tools cannot create this role, so do it here, with a UUID you generate and keep as `AGENT_MEMBER_UUID`:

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

## 4. Invite reviewers and the lead, then verify credentials

Put the people in a CSV file with the header `email,name,role`. Roles are `reviewer`, `lead_reviewer` and `student`. Addresses must be lowercase.

```sh
node ops/invite-batch.mjs --file reviewers.csv --dry-run
node ops/invite-batch.mjs --file reviewers.csv --confirm-private-staging
```

The live run needs `STAGING_OWNER_DATABASE_URL` in the environment. Use `--db` only if you accept the URL appearing in the command line. Each invited row prints an internal user ID. Keep that record privately, because `verify` needs it. Rows that already exist are reported as `already exists`. To find the ID for one of them, as the owner:

```sql
select u.id, m.role
from recall_auth."user" u join gate.members m on m.user_id = u.id
where u.email = '<address>';
```

Invites send no email and do not verify anyone. A reviewer or lead cannot review or release until a human has checked their credentials. Record that check in your own credential-review system, then take the receipt ID from it. Write the verification input to a file, not to the command line:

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

To watch progress, as the owner:

```sql
select s.status, i.kind, i.tier, count(*)
from gate.items i join gate.status s on s.id = i.id
where i.purpose = 'normal'
group by 1, 2, 3
order by 1, 2, 3;
```

A verified lead can also open `/readiness`. That page is read-only. It shows pending review, missing rights and release counts.

## 6. Lead: attest rights and release

The lead tool is `ops/lead-release.mjs`. It acts as the verified lead member: an owner connection, then `set local role recall_lead` with the lead's member UUID as `sub`. The database enforces every rule, and the tool never writes gate tables. Use the owner URL with TLS `sslmode=verify-full` outside loopback. Run each command from a shell where `$OWNER_URL` is set, and substitute the lead's member UUID for `<lead-uuid>`.

**6a. Status (read-only).** Prints readiness counts, approved versions still lacking rights attestation, and the number eligible to release. It also checks that its own listing agrees with `study_api.release_readiness()`.

```sh
node ops/lead-release.mjs status --db "$OWNER_URL" --lead <lead-uuid>
```

**6b. Attest rights.** The lead types the evidence. There is no default text. It should name the source of rights, not hold the material, and be 8 to 4000 characters. Only approved, unattested current versions are selected, by `conceptId` or all of them. Output is counts only.

```sh
node ops/lead-release.mjs attest --db "$OWNER_URL" --lead <lead-uuid> --evidence "<source of rights>" --concept <conceptId> --dry-run
node ops/lead-release.mjs attest --db "$OWNER_URL" --lead <lead-uuid> --evidence "<source of rights>" --concept <conceptId>
node ops/lead-release.mjs attest --db "$OWNER_URL" --lead <lead-uuid> --evidence "<source of rights>" --all-approved
```

Repeat `--concept` for several concepts. All attestations for one run are one transaction, so a refusal records none.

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

Then run `ops/assert_published_integrity.sql` as the owner. It checks the live release against the gate's publishing rules, and it must return 0 rows. Any row is a stop-the-line alert.

## 7. Invite students

Use the same `invite-batch` command as step 4, with `student` rows. Students need no credential verification: the student functions check only the role. Students see nothing until a release includes their concepts. That is intended.

## 8. What students see

- After sign-in, the home page shows Today.
- **Grand Tests.** A student logs the platform, the test name, the date, the answered and flagged counts, then each trap by concept or by a "Not listed" subject. A receipt follows each test.
- **Study.** A concept card (core idea and trap warning), then one multiple-choice question. The student marks every answer Sure, Unsure or Guess. The answer index and rationales appear only after answering, because the server grades every answer. A concept clears after two sure-and-correct answers on different items, at least seven days apart.
- **Trap hunt.** Up to ten unseen released questions in the student's weakest subject.
- **Key looks wrong.** A trap tagged this way stays out of the queue until a clinician reviews it.
- Students never see unreleased items, reviewer identities or answer keys before they answer.
- Reminders are saved but not sent. Nothing in the repo sends them.

## 9. Data export and deletion

- **Student export.** A signed-in student can download their data from the settings export link (`/settings/export`). It holds Grand Test logs, traps, concept progress, attempts and preferences, from `traps.export_my_data()`.
- **Student deletion.** The in-app delete action runs `traps.delete_my_data()`. It removes the same traps data.
- **Not covered by those actions:** the sign-in account (`recall_auth."user"`), the membership row (`gate.members`) and the owner audit log. To stop access, revoke the membership, which disables sign-in, ends sessions and clears pending codes but keeps history:

  ```sh
  node ops/staging-owner.mjs revoke --confirm-private-staging < revoke.json   # {"id": "<internal-user-id>"}
  ```

- **Full erasure is not automated.** `gate.member_admin_log` is append-only and references the user row, so deleting that row is not one command. Record the decision and the method before running any delete.
- **Pilot-wide export:** no owner tool exists for this.

## 10. Rollback: quarantine and emergency stop

- **One item.** A lead runs `select study_api.quarantine('<item-uuid>');` in one transaction, after `set local role recall_lead` and `set_config('request.jwt.claims', json_build_object('sub', '<lead-uuid>')::text, true)`. The item drops out of student view at once. The next release (step 6c) removes it from the active set.
- **Quarantine cannot be undone.** No function in this repo clears it, and a quarantined item cannot be drafted again. Restoring one needs an owner-approved schema change. Decide before you quarantine.
- **Stop everything.** The owner runs `delete from gate.active_release;`. Students then see no released items, and `traps.published_items()` returns nothing. This was checked in the rehearsal.
- **Restore a release.** Run step 6c again. The tool releases the currently eligible set, so anything quarantined, retired or no longer approved drops out rather than failing the release. The dry run lists the dropped count before you confirm. To compare with the previous set, use the owner's query on `gate.release_items`.
