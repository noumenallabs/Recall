# Recall: NEET PG and INI-CET revision

Recall is a daily revision app for NEET-PG and INI-CET. It supports logging mistakes from mock tests, but does not simulate an official timed exam.

**Status: pilot software.** A [public landing and guest pilot](https://recall-neetpg.vercel.app/) exist separately from this source checkout. This repository does not attest which commit is running or which learners or items are active. Reviewed, rights-attested content must be explicitly released before it is available for study. See [the audit follow-through](docs/AUDIT-IMPLEMENTATION.md) and [the deployment rehearsal](docs/RELEASE-REHEARSAL.md).

## What Recall does

- **Baseline check.** New learners start with up to 20 released questions. The baseline prioritizes breadth across eligible subjects and can be resumed after a checked answer.
- **Daily practice.** Learners work through sets of up to 20 released questions. Reviews due come first, then unseen questions, prioritizing open mock-test traps and weaker subjects. Every answer is marked Sure, Unsure or Guess. Spaced repetition (`traps.reschedule`, a small SM-2) brings a wrong or guessed question back the next day and stretches the gap for ones answered correctly, most for sure answers.
- **Day-30 recheck.** Thirty days after the baseline, recheck uses the same eligible versions. It compares matched answers across all sittings, not rank, exam readiness, or transfer to unseen questions.
- **Progress.** Streak, accuracy by subject (weakest first), repeat-item recall (same-version answers at least seven days apart), and baseline against recheck.
- **Mock tests (traps).** After a Grand Test, a student logs the questions they got wrong without flagging them: their traps. Each trap maps to a concept. The receipt shows traps by subject and the calibration rate (how often unflagged answers were wrong). Trap concepts move to the front of daily practice, and their concept cards can be studied directly. A concept clears after two sure-and-correct answers on different items, at least seven days apart. A trap marked "key looks wrong" stays out of the queue.
- **Subject practice.** Five questions from a chosen subject, any time.

## Architecture

- **Web app:** Next.js 16 (App Router, TypeScript) in `app/`, `components/` and `lib/`. The public entry in `app/page.tsx` keeps review and email sign-in code on separate routes. Students see Today; reviewers and leads use `/review`.
- **Sign-in:** Better Auth provides invited accounts with email one-time codes over SMTP. In deployments with guest mode enabled, Start creates an anonymous server profile; access to its progress depends on that browser session. Guest mode is not an email or cross-device recovery account.
- **Database:** PostgreSQL 17 or later. The app uses two separate logins: one for sign-in (`recall_auth_runtime`) and one for the web role (`recall_web`). Neither can read the base tables directly. Hosted PostgreSQL is optional. No vendor SDK or data API is needed.
- **Review gate:** the rules are enforced in the database, not in app code. Versions are immutable and hashed, reviews are insert-only, and status is derived from the reviews of the current version. A verified lead can release only after exact-version review, rights and disposition checks, as a separate step. Details are in [docs/04_ARCHITECTURE.md](docs/04_ARCHITECTURE.md).
- **Student schema:** `postgres/migrations/202612080100_traps.sql` creates the student tables and the `traps.*` functions; `202612100300_daily_practice.sql` adds daily practice, the baseline and recheck, and progress. Students call these functions through `recall_web`, and every call takes its identity from the server session.
- **Invited access:** owners create email invitations with `ops/staging-owner.mjs` and `ops/invite-batch.mjs`. Anonymous guest access does not grant review rights.

## The hard rule

Students see only items that passed review (two clinicians, or at least two independent AI reviews that each matched the answer key; how many distinct model families are required is set in `gate.ai_policy`), were attested for rights, and were released by a lead or admin. Each study card says which route approved it. The database checks all three on every read. Students do not receive keys before they answer. `traps.answer` grades the exact served version for single- or native multiple-selection questions and refuses a stale or withdrawn version. Pick-a-pair imports remain single-choice revision. The app never trusts a client-supplied identity or key.

## Content pipeline

1. **Normalised bank.** `data/content/normalized/` holds draft source material, not a count of released or clinically validated questions. See its [README](data/content/normalized/README.md).
2. **Import.** `ops/import-traps-bank.mjs` sends one packet per concept to `study_api.import_draft_packet` as the agent role. Re-running is safe.
3. **Review.** Imported items are reviewed by AI models (`npm run ai:review`, see the runbook) or by clinicians on the review desk. AI route: two model families (three for tier A), each answering blind and matching the key. Clinician route: two subject reviewers, plus a lead for tier A. Any rejection blocks approval until the item is revised.
4. **Lead rights and release.** A verified lead records a rights attestation and resolves any release hold for the exact approved version before releasing a set. The app has no release button. See [docs/OPERATOR-RUNBOOK.md](docs/OPERATOR-RUNBOOK.md).
5. **Students.** Only released, approved, attested items reach students. A concept is studyable only when it has a note and at least one question.

## Local commands

```sh
npm install               # installs dependencies and sets up Lefthook pre-commit hooks in a Git checkout
npm ci                    # clean install (CI=true npm ci skips Git hook installation)
npm run lint              # eslint . --max-warnings 0 (Next.js, TypeScript, and .mjs scripts)
node --test tests/design-tokens.test.mjs tests/ux-contracts.test.mjs  # fast static design-token and UX guards
npm test                  # node --test tests/*.test.mjs (database checks use PGlite)
npm run typecheck
npm run build
npm run check             # lint, test, build and typecheck together
```

Pre-commit hooks are managed by [Lefthook](lefthook.yml) and run fast static checks in parallel on staged files (`design-tokens`, `ux-contracts`, `typecheck`, and `video-lint` when `video/node_modules` is installed). To install or run them manually:

```sh
npx lefthook install
npx lefthook run pre-commit
```

Browser suites (Playwright, needs Chromium; set `CHROMIUM_PATH` if it is not on the default path):

```sh
npx playwright install chromium
npm run test:e2e          # review desk, fixture preview only
npm run test:e2e:staging  # native PostgreSQL 17 and loopback SMTP; needs PG_BINDIR if the binaries are not on PATH
npm run test:e2e:lab      # the fictional learner lab
npm run test:e2e:draft    # cardiovascular draft packet, native PostgreSQL
npm run test:e2e:traps    # mock-test traps browser flow, native PostgreSQL
npm run test:e2e:guest    # direct guest baseline, native PostgreSQL and Chromium
```

Never enable `LOCAL_FIXTURE_PREVIEW=1` on a shared or hosted deployment. It shows synthetic items.

## Documentation

- [DESIGN.md](DESIGN.md): the design system for the student app and review desk.
- [docs/UX-ROADMAP-2027-2028.md](docs/UX-ROADMAP-2027-2028.md): UX audit and the 24-month UX roadmap.
- [docs/COMPETITOR-TEARDOWN.md](docs/COMPETITOR-TEARDOWN.md): Marrow, PrepLadder, DAMS and newer apps compared.
- [docs/OPERATOR-RUNBOOK.md](docs/OPERATOR-RUNBOOK.md): running a pilot, step by step.
- [docs/04_ARCHITECTURE.md](docs/04_ARCHITECTURE.md): schema, roles and RPCs.
- [docs/STAGING.md](docs/STAGING.md): private staging checklist.
- [docs/EXAM-FORMATS.md](docs/EXAM-FORMATS.md): source-backed item formats and reference exam profiles.
- [docs/RELEASE-CATALOG.md](docs/RELEASE-CATALOG.md): draft exceptions and public-label catalog policy.
- [PROJECT_STATE.md](PROJECT_STATE.md): what is built, what is not, and next steps.
