# Recall audit follow-through

This change set implements platform fixes. It does not import more educational
content, validate the bank clinically, activate a learner release, enrol
participants, turn on production telemetry, or deploy. Keep Next.js and
PostgreSQL unless a measured bottleneck justifies a different design.

## Why these changes go together

| Area                   | What needs to be true                                                                                                                                                                                                                                             |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Grading                | Results bind to the exact served item version and ordered options. A retired or superseded item is not silently graded as its replacement. Repeated submissions do not record a second attempt.                                                                   |
| Day-30 recheck         | A resumed attempt shows server totals. Compare baseline and repeat only on common, known versions; show exclusions, and do not infer mastery or rank from repeated items.                                                                                         |
| Release and search     | Keep drafts distinct from release eligibility; unresolved key or media questions need a version-specific decision. Test the exact labels exposed to public search; a learner view may discover eligible additional concepts without exposing the draft bank.      |
| Onboarding             | New guests reach the diagnostic directly. Explain the server profile and browser session honestly; preserve access for invited students and reviewers, same-browser return and keyboard focus.                                                                    |
| Provenance and reports | Describe what AI and clinicians actually reviewed. After a graded item, support categorical reports bound to the version and no free text. No sensitive student evidence in logs or PRs.                                                                          |
| Performance            | Prioritize avoidable landing transfer and role-only scripts; cache static public assets only. Keep personalized responses no-store. Measure the study loop before tuning server infrastructure.                                                                   |
| Exam fidelity          | Keep converted pick-a-pair items labelled as practice, not native multiple-correct exam simulation. Native multiple correct needs explicit author format, evidence and exact-set grading. Simulated papers also need exam-versioned marking and section behavior. |

## Evidence and acceptance

- Audit only, before changes: from the Dot cloud, three cold mobile Lighthouse
  runs had 2.64 s median LCP, 371 ms median TBT, and roughly 364 KiB transfer.
  Desktop LCP was 1.17 s. This is a lab diagnostic, not Indian field data or a
  measured database bottleneck. Do not compare to a dev-mode or loopback result.
- Before enabling a pilot: run migration/restore and guest browser tests against
  native PostgreSQL with fictional data. Rehearse old and new app/migration
  compatibility before pointing a release at the new schema. Never apply
  migrations to production as part of the test.
- Compare three clean cold-mobile browser runs on the same authorized staging
  environment, viewport and network profile. Proposed initial budgets: at most
  300 KiB transfer including overhead, no reviewer bundle and at most two
  preloaded fonts on the visitor landing, ≤2.5 s median LCP, ≤200 ms median TBT.
  Verify that the landing's Start form navigates without JavaScript.
- The browser verdict timing is a page-local User Timing measure, not uploaded.
  Proposed product pilot SLO: Check → visible verdict p75 ≤700 ms and p95 ≤1.5 s;
  this is distinct from INP. Record device and network class in the consented
  test protocol, not learner identity. Keep field p75 LCP ≤2.5 s, INP ≤200 ms
  and CLS ≤0.1 as target metrics, not conclusions.
- On an isolated staging environment only, `RECALL_PERF_LOGS=1` can record
  allowlisted operation names and durations for auth, pool acquisition, claim
  setup, query and commit; turned off by default. No URLs, IPs, SQL, identities,
  choice values or terms searched. With it on, phones also report how long each
  tab change and each Check answer took (`lib/perf-client.ts` → `/api/perf`): a
  route label such as `/bank/[subject]`, whole milliseconds and the connection
  type, written to the server log only, never the database. That is the Check →
  verdict measure for the SLO above. Get owner approval before collecting any
  field telemetry, and set a retention period. Keep off in production by default.
- Use synthetic 3k/30k isolation to measure queue selection, home, progress and
  grading before adding indexes. Start with a documented run and p95 DB targets
  (home 50 ms, daily 80 ms, grade 50 ms); rather than assuming host equivalence,
  record CPU, database and corpus shape alongside any reported measurement.

## Learner research proposal (not conducted)

Recruit eight consenting adults: four interns fitting revision into short
breaks, four repeat or full-time candidates. Include lower-end Android and
INI-CET users; include a keyboard or screen-reader participant if practical.
Use fictional samples and counterbalance the old and proposed journeys.

1. From landing, check one answer and explain why it will return when it does.
2. Interrupt a checked answer and ask how to resume; explain what happens if
   browser cookies are cleared. Do not clear anyone's real browser data.
3. Challenge a sample key and explain the difference between AI review and
   clinician sign-off.
4. Interpret a Day-30 comparison with two withdrawn items. Recheck measures
   performance on repeated, matched versions, not transfer to new cases.
5. Track time to first **explanation**, checked-answer completion, lost-progress
   reports, and find/submit report success. Provisional gate: 7/8 understand
   what saves and where to resume; no blocked keyboard paths. Study D7 review
   completion, eligible D30 recheck and new-variant accuracy separately.

## Rights and rollout

Do not infer that a code license covers stems, explanations, assets or
clinician contributions. Confirm the intended code license with the owner and
keep an auditable, item-level rights trail before public learner release.
Never enable a real pilot or publish a draft dataset as part of this PR.

Learner issue reports store a category and exact graded version linked to an
attempt, appear in the learner export, and are removed with their practice
data. Verified lead operators can inspect aggregate counts using
`study_api.question_issue_summary(100)`; the RPC returns no reporter identities.
A report has no direct effect on release state, and a lead must verify it
before proposing a revision.

Deployed builds can return their public source revision at `/build-info`.
The value is null when the hosting environment did not supply a full commit
SHA; do not use it to infer database migration status.
