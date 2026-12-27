# Recall · local phase rehearsal

Run with Node 24 on the Dot computer or another local workspace:

```sh
npm ci
npm run build
npm run lab
```

Open `http://127.0.0.1:4191/lab` in that computer's browser. The script binds only to localhost, turns on the synthetic lab explicitly, and never starts an SMTP provider or uses PostgreSQL credentials. The route is disabled in normal app launches and rejects non-loopback Host, forwarded host and browser origin. No student is enrolled. All exercise content is invented logic, not medicine, real exam questions or medical assessment. Use one browser per run and reset after the rehearsal.

## Walk a complete local fixture run

1. Select a synthetic exam profile and time budget; acknowledge fictional data. Take the six fixture diagnostic items. Mark some answers “Guess” to get both arms.
2. Practice due items or log an external miss using predefined source and reason labels. A correct guess remains provisional. Controlled concepts cannot be summoned in practice; use the queue to open approved-by-fixture items. Reload to check the run persists.
3. Enable the expansion fixtures and log a miss on one. Do not treat the extra two fixture concepts as any curricular coverage.
4. Use the test clock to jump 30 days. Open the withheld assessment and answer all unseen items. Results are unavailable until the test finishes. Instant clock advancement is a technical exercise only, not a real elapsed pilot.
5. Try logging and closing a correction. Download the synthetic summary; it contains no participant ID, questions or answer key. Reset the local run afterwards.

## What “local” covers by phase

| Phase | Local behavior exercised                                                                          | Still not complete                                                                                                            |
| ----- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| M0    | Real local PostgreSQL/SMTP reviewer flow, role isolation and backup/restore in the existing suite | Real hosted sign-in, founder/lead gate; private deployment can be deferred if the founder explicitly revises the release plan |
| M1    | Six base and two expansion fixture concepts, with nonclinical logic questions                     | Actual original cardiovascular notes, citations, questions and lead-approved curriculum                                       |
| M2    | Synthetic setup, confidence, miss capture, due queue and basic timing budget                      | Full student product, human medical approval and private pilot release                                                        |
| M3    | Seeded balanced allocation; advancing a fake clock; unseen assessment; both-arm counts            | Consent from real volunteers, five elapsed weeks, analysis and GO/ITERATE/STOP                                                |
| M4    | Optional expansion fixture content and eligible capture                                           | Additional medically reviewed systems, offline PWA and Anki functionality                                                     |
| M5    | Two versioned fixture profile identifiers                                                         | Real NEET PG/INI-CET session rule versions and curriculum breadth                                                             |
| M6    | No hosted exposure; test summary export and production build                                      | Signed public readiness review, legal approvals and live deployment                                                           |
| M7    | Local correction log and revision increment, with persistence across reload                       | Real incident response, maintenance calendar and approved notices                                                             |

The lab uses a temporary, local SQLite store for sessions and simulated clock control. The app's clinical reviewer service remains on PostgreSQL with Better Auth; Supabase is optional PostgreSQL hosting. The lab scheduler is intentionally simple, not FSRS or medical evidence. Do not wire its routes, fixture questions or results into a live deployment. The v3 gates in `PROJECT_STATE.md` are not bypassed.
