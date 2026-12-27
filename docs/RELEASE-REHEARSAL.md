# Recall release rehearsal and performance gates

This is an owner-operated checklist for a private stage. The GitHub workflow and the local tools below do not deploy the app, import patient or learner records, recruit participants, approve content, or run against the live service.

## Before applying migrations or promoting an app build

1. Record the exact source commit, lockfile, migration plan and release target. Confirm from the host dashboard that the immutable preview being checked was built from that commit; a matching static asset alone does not prove the deployment's full provenance.
2. Verify the target and credentials separately. App logins are not schema owners. Run the owner migration `--check` first; pending files must be an append-only suffix. Resolve unexpected or legacy history using the operator runbook before applying. Do not assume an untracked revision was applied based on its filename or timestamp.
3. Rehearse `npm ci`, `npm run check`, `node --test tests/native-migrations.mjs`, the explicit guest/staging/traps browser suites, and `npm run test:restore` using PostgreSQL 17 and fictional data. Test the exact migration and app build together, including interrupted recheck; a republished or unavailable item; retry after lost connection; keyboard/no-JavaScript guest entry; and a signed-in user's route state. Verify the latest guest suite actually ran and compare audit evidence to the commit, not a different checkout.
4. Take an authorized backup and verify restoration into a **separate** stage before applying. Plan the maintenance window and rollback with the owner. A failing apply rolls back the pending migration batch and ledger entries. After a successful apply, do not edit a signed migration, delete ledger rows, or run an untested down migration; use a validated forward fix or the owner's documented point-in-time restore procedure, including the possible loss of writes after the restore point. Roll back the app build alone only if its RPC and schema contracts are compatible.
5. Verify the applied target has no drift: all files tracked, no pending or legacy rows, approved exact-version release only, guest flow healthy and runtime roles still least-privilege. Test content release separately. Keep real clinical/rights/learner evidence private; use aggregate checks in the PR. Do not merge or deploy based solely on a local timing result.

## Disposable PostgreSQL benchmark

Install PostgreSQL 17 server/client locally and select its bin directory, e.g. `/usr/lib/postgresql/17/bin`, or set the actual binaries path on the review computer:

```sh
npm ci
PG_BINDIR=/usr/lib/postgresql/17/bin node ops/perf-check.mjs --sizes=3000,30000 --samples=40 > /tmp/recall-perf.json
# Optional stricter pre-release gate on an idle, repeatable runner:
PG_BINDIR=/usr/lib/postgresql/17/bin node ops/perf-check.mjs --sizes=3000,30000 --samples=80 --enforce
```

The harness always starts a new, localhost-only cluster, creates its own fictional accounts and content, applies the repository migrations, and destroys the cluster afterward. There is no input for a database URL or hosted target. Default cases use 3,000 and 30,000 published synthetic questions, one note per roughly eight questions across 19 subject labels, and 20 fictional learners with 1,200 historic attempts and schedules each. Run again with `--history=3000` to grow history separately from item count. Every measured transaction uses a least-privilege learner runtime role and rolls back the generated answer. The test checks that the published index has no drift, a served item contains no key, and the grading RPC responds. The measured versioned path uses the ID of the exact version returned by the real daily picker.

Output includes commit/dirty checkout state, dataset and response-method labels, PostgreSQL version, n, min, median and nearest-rank p95/max. Four warmups per case are excluded. Run on an idle, comparable host (repeat runs, same PostgreSQL configuration/CPU, same samples and prior-history sizes) and retain the raw report with the commit before attributing any improvement. **It is a serial, warm, synthetic RPC benchmark**, not a student device test and not evidence of network latency, concurrency capacity, release throughput, or learner efficacy. The measured call includes loopback transfer and JSON parsing, not session verification, connection acquisition, transaction setup or the user interface. Default mode reports threshold misses without relabelling them; `--enforce` fails the command if any of these local p95 budgets miss:

| Metric        | Proposed p95 |
| ------------- | -----------: |
| Home RPC      |        50 ms |
| Daily set RPC |        80 ms |
| Answer RPC    |        50 ms |

Progress, overview, and Medicine concept-list latency are reported without a pass threshold. Measure those, query plans and pool wait separately before tuning or extracting services. None of these local thresholds should be enforced on a variable shared CI runner. A separate approved private-stage load rehearsal would be needed to test realistic concurrent arrivals, idle DB wake and error/retry behavior. Do not run load tests on the public app or an existing student database.

## Browser and learner checks

- **Lab:** use the same clean-browser mobile profile and three cold runs per commit. Provisional median LCP ≤2.5 s, total blocking time ≤200 ms, cold landing transfer ≤300 KiB including headers, ≤2 font preloads and no reviewer-only script on public landing. Keep normal production cache and no-JavaScript Start behavior in the test. Compare profile/range as well as scores, and explicitly separate Vercel preview/production and local runs.
- **Real usage (not the local test):** after an approved opt-in pilot, segment an adequate India-mobile sample. [Core Web Vitals](https://web.dev/articles/vitals) p75 targets: LCP ≤2.5 s, INP ≤200 ms, CLS ≤0.1. Record question Check → visible verdict separately, p75 ≤700 ms/p95 ≤1.5 s as provisional goals, plus errors, missing verdicts and retries. INP includes paint feedback, not the entire async grading wait. Never log question text, identity, chosen answers or account data. Confirm consent, retention and aggregate-only access before enabling any collection.
- **Usability:** an eight-person formative study could include interns and repeat candidates from both exam tracks, including constrained Android/connection and keyboard/screen-reader users. Ask people to reach the first explanation, explain when it returns, resume after interruption, identify AI vs clinician review, and interpret a recheck with exclusions. Use synthetic tasks, measure eligible-start → first explanation and save/recovery comprehension (initial target 7/8), and report observational limits rather than efficacy or rank lift. Day-30 repeat-item recall is not transfer to unseen questions.

## Separate rights decisions

A public GitHub repository is not evidence that every file can be redistributed. In a separate owner decision, confirm ownership and choose a code license if the project is intended to be open source. Independently track provenance and rights for versioned questions, references, notes, images and icons, including any third-party restrictions. A code license does not license imported exam material. A model review does not establish accuracy or permissions, and a fixture review is never a clinical sign-off. Keep flagged keys, unverifiable media, and uncertain rights out of learner release until resolved.
