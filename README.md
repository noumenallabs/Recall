# Recall — NEET PG / INI-CET

Private M0 local implementation for the cardiovascular pilot. No approved content, users, staging deployment or hosted CI run. This is not the student app.

## Run

Install Node 24, then:

```sh
npm ci
npm run check
npx playwright install chromium
npm run test:e2e
npm run test:e2e:staging
LOCAL_FIXTURE_PREVIEW=1 npm run dev -- --hostname 127.0.0.1
```

Without configuration the app shows an unavailable screen and never lists items. Never enable the fixture preview on shared or production hosting. Review decisions stay in the browser and are discarded on reload. The local browser suite can use an installed Chromium with `CHROMIUM_PATH`.

## What is tested

- Approval policy tests use PGlite. The portable-auth browser suite also uses native PostgreSQL 17, distinct DB logins, signed application sessions and loopback SMTP. No hosted PostgreSQL, real SMTP, DNS or HTTPS certificate was tested.
- Registry imports all 224 supplied metadata rows; 221 rights decisions stay unverified and three are not applicable. No source bodies are fetched.
- Two distinct credential-verified people for a standard item, two subject reviewers and an additional lead for Tier A. A lead records a separate version-specific rights attestation; it does not confer a license. Only a lead can activate and quarantine items. Student delivery excludes planted/holdout, retired, quarantined and superseded content.
- The browser preview exercises synthetic states, not reviewer credentials or reviewer RPCs. It intentionally writes no approvals.

## Portable reviewer integration

The running app uses Next.js, Better Auth, plain PostgreSQL and standard SMTP. Supabase remains an optional PostgreSQL host; no Supabase-specific SDK or service is needed. The two database connections are least-privilege and isolated; reviewers use only app sessions. See [private staging checklist](docs/STAGING.md). Staging and medical lead signoff remain open. No production data or real credentials were used locally.

## Local all-phase rehearsal

Run `npm ci && npm run build && npm run lab` and open `http://127.0.0.1:4191/lab` on the same computer. This loopback-only lab contains fictional logic exercises, a simulated clock, and no learner or patient data. See [the lab guide](./docs/LOCAL-LAB.md) for the local-to-real phase checklist. No medical or deployment gate is approved by the rehearsal.
