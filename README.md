# Recall: NEET PG and INI-CET revision

Recall is a revision app for NEET PG and INI-CET. Its current product is **Traps found**.

**Status: pilot build, not deployed.** No content has been reviewed or released yet, so nothing is studyable. No students have been invited. See [PROJECT_STATE.md](PROJECT_STATE.md).

## What Traps found is

After a Grand Test, a student logs the questions they got wrong without flagging them during the test. These are the traps. Each trap maps to a concept from a standard NMC subject list.

Recall then does three things:

- **Receipt.** After each test, it shows the traps found by subject and by repeat concept, plus the student's calibration rate: how often their unflagged answers were wrong, compared with their previous test.
- **Daily queue.** Traps with an approved and released concept card and questions become short cards. A concept card is a core idea and a trap warning, followed by a multiple-choice question. The student marks every answer Sure, Unsure or Guess. A concept clears after two sure-and-correct answers on different items, at least seven days apart.
- **Trap hunt.** When the queue is empty, the student can practise five questions from their weakest subject to find new traps before the next test.

A trap can also be marked "key looks wrong". Those traps stay out of the student's queue.

## Architecture

- **Web app:** Next.js 16 (App Router, TypeScript) in `app/`, `components/` and `lib/`. The role router in `app/page.tsx` sends signed-out visitors to sign-in, students to Today, and reviewers and leads to the review desk.
- **Sign-in:** Better Auth with email one-time codes only. Sign-up is disabled, so only invited addresses can receive a code. Codes are six digits, hashed, valid for five minutes and allow three attempts. Mail goes through SMTP.
- **Database:** PostgreSQL 17 or later. The app uses two separate logins: one for sign-in (`recall_auth_runtime`) and one for the web role (`recall_web`). Neither can read the base tables directly. Hosted PostgreSQL is optional. No vendor SDK or data API is needed.
- **Review gate:** the rules are enforced in the database, not in app code. Versions are immutable and hashed, reviews are insert-only, and status is derived from the reviews of the current version. Only a verified lead can release, as a separate step. Details are in [docs/04_ARCHITECTURE.md](docs/04_ARCHITECTURE.md).
- **Traps schema:** `postgres/migrations/202612080100_traps.sql` creates the student tables and the `traps.*` functions. Students call these functions through `recall_web`, and every call takes its identity from the server session.
- **Invite-only access:** owners create invitations with `ops/staging-owner.mjs` and `ops/invite-batch.mjs`. No public sign-up exists.

## The hard rule

Students see only items that passed review (two clinicians, or at least two independent AI reviews that each matched the answer key; how many distinct model families are required is set in `gate.ai_policy`), were attested for rights, and were released by a lead or admin. Each study card says which route approved it. The database checks all three on every read. Students never receive answer keys before they answer: the server grades each answer in `traps.answer`. The app never trusts a client-supplied identity or key.

## Content pipeline

1. **Normalised bank.** `data/content/normalized/` holds 2,297 concepts and 6,067 questions. All of them are marked AI-normalised and not study-ready. See its [README](data/content/normalized/README.md).
2. **Import.** `ops/import-traps-bank.mjs` sends one packet per concept to `study_api.import_draft_packet` as the agent role. Re-running is safe.
3. **Review.** Imported items are reviewed by AI models (`npm run ai:review`, see the runbook) or by clinicians on the review desk. AI route: two model families (three for tier A), each answering blind and matching the key. Clinician route: two subject reviewers, plus a lead for tier A. Any rejection blocks approval until the item is revised.
4. **Lead rights and release.** A verified lead records a rights attestation for each approved version, then releases the set. The app has no release button. See [docs/OPERATOR-RUNBOOK.md](docs/OPERATOR-RUNBOOK.md).
5. **Students.** Only released, approved, attested items reach students. A concept is studyable only when it has a note and at least one question.

## Local commands

```sh
npm ci
npm test                  # node --test tests/*.test.mjs (database checks use PGlite)
npm run typecheck
npm run build
npm run check             # test, build and typecheck together
```

Browser suites (Playwright, needs Chromium; set `CHROMIUM_PATH` if it is not on the default path):

```sh
npx playwright install chromium
npm run test:e2e          # review desk, fixture preview only
npm run test:e2e:staging  # native PostgreSQL 17 and loopback SMTP; needs PG_BINDIR if the binaries are not on PATH
npm run test:e2e:lab      # the fictional learner lab
npm run test:e2e:draft    # cardiovascular draft packet, native PostgreSQL
npm run test:e2e:traps    # Traps found browser flow, native PostgreSQL
```

Never enable `LOCAL_FIXTURE_PREVIEW=1` on a shared or hosted deployment. It shows synthetic items.

## Documentation

- [DESIGN.md](DESIGN.md): the design system for the student app and review desk.
- [docs/OPERATOR-RUNBOOK.md](docs/OPERATOR-RUNBOOK.md): running a pilot, step by step.
- [docs/04_ARCHITECTURE.md](docs/04_ARCHITECTURE.md): schema, roles and RPCs.
- [docs/STAGING.md](docs/STAGING.md): private staging checklist.
- [PROJECT_STATE.md](PROJECT_STATE.md): what is built, what is not, and next steps.
