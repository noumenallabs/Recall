# Recall: NEET PG and INI-CET revision

Recall is a daily practice app for NEET PG and INI-CET. Mock-test traps are one of its features.

**Status: pilot build, not deployed.** No content has been reviewed or released yet, so nothing is studyable. No students have been invited. See [PROJECT_STATE.md](PROJECT_STATE.md).

## What Recall does

- **Baseline check.** A new student starts with 20 questions, one per subject first, so the first look covers the syllabus.
- **Daily practice.** Each day the student gets up to 20 released questions. Questions due for review come first, then new ones: questions on the student's open mock-test traps, then one subject at a time, weakest subject first. Every answer is marked Sure, Unsure or Guess. Spaced repetition (`traps.reschedule`, a small SM-2) brings a wrong or guessed question back the next day and stretches the gap for ones answered correctly, most for sure answers.
- **Day-30 recheck.** Thirty days after the baseline, the same questions are asked again, so the student sees what they kept rather than what they just saw.
- **Progress.** Streak, accuracy by subject (weakest first), retention (answers to questions first seen at least 7 days earlier), and baseline against recheck.
- **Mock tests (traps).** After a Grand Test, a student logs the questions they got wrong without flagging them: their traps. Each trap maps to a concept. The receipt shows traps by subject and the calibration rate (how often unflagged answers were wrong). Trap concepts move to the front of daily practice, and their concept cards can be studied directly. A concept clears after two sure-and-correct answers on different items, at least seven days apart. A trap marked "key looks wrong" stays out of the queue.
- **Subject practice.** Five questions from a chosen subject, any time.

## Architecture

- **Web app:** Next.js 16 (App Router, TypeScript) in `app/`, `components/` and `lib/`. The role router in `app/page.tsx` sends signed-out visitors to sign-in, students to Today, and reviewers and leads to the review desk.
- **Sign-in:** Better Auth with email one-time codes only. Sign-up is disabled, so only invited addresses can receive a code. Codes are six digits, hashed, valid for five minutes and allow three attempts. Mail goes through SMTP.
- **Database:** PostgreSQL 17 or later. The app uses two separate logins: one for sign-in (`recall_auth_runtime`) and one for the web role (`recall_web`). Neither can read the base tables directly. Hosted PostgreSQL is optional. No vendor SDK or data API is needed.
- **Review gate:** the rules are enforced in the database, not in app code. Versions are immutable and hashed, reviews are insert-only, and status is derived from the reviews of the current version. Only a verified lead can release, as a separate step. Details are in [docs/04_ARCHITECTURE.md](docs/04_ARCHITECTURE.md).
- **Student schema:** `postgres/migrations/202612080100_traps.sql` creates the student tables and the `traps.*` functions; `202612100300_daily_practice.sql` adds daily practice, the baseline and recheck, and progress. Students call these functions through `recall_web`, and every call takes its identity from the server session.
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
npm run test:e2e:traps    # mock-test traps browser flow, native PostgreSQL
```

Never enable `LOCAL_FIXTURE_PREVIEW=1` on a shared or hosted deployment. It shows synthetic items.

## Documentation

- [DESIGN.md](DESIGN.md): the design system for the student app and review desk.
- [docs/UX-ROADMAP-2027-2028.md](docs/UX-ROADMAP-2027-2028.md): UX audit and the 24-month UX roadmap.
- [docs/COMPETITOR-TEARDOWN.md](docs/COMPETITOR-TEARDOWN.md): Marrow, PrepLadder, DAMS and newer apps compared.
- [docs/OPERATOR-RUNBOOK.md](docs/OPERATOR-RUNBOOK.md): running a pilot, step by step.
- [docs/04_ARCHITECTURE.md](docs/04_ARCHITECTURE.md): schema, roles and RPCs.
- [docs/STAGING.md](docs/STAGING.md): private staging checklist.
- [PROJECT_STATE.md](PROJECT_STATE.md): what is built, what is not, and next steps.
