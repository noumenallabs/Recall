# UX audit: first containment fixes

The December 2026 UX audit asked for its P0 trust fixes before any polish. This change does the
"contain first" set. Each fix has a test; the P1 items (finite sessions, Today plan vs queue, receipt
counts, reviewer and lead screens) are still open.

| Audit finding | What changed | Guarded by |
|---|---|---|
| The timed-mock link opened a mock that is not graded on the server | Today no longer offers it. `/mock` shows "Timed mocks aren't available yet." with a link to subject practice. The preview screen keeps the old flow for design work. | `tests/ux-contracts.test.mjs` |
| Choosing a confidence graded the answer straight away (Quiz, Hunt, Study) | Confidence only records the choice. Grading happens on **Check answer** (or Enter outside a control). The button says what is missing: "Choose an answer", "Select confidence", then "Check answer". | `tests/ux-contracts.test.mjs`, `tests/browser/guest.spec.ts` (arrow keys make no verdict), `tests/browser/traps.spec.ts` |
| A Guess answer silently saved "didn't know" as the reason | Nothing is saved until the learner taps a reason. After a Guess the picker suggests "Guessed / didn't know". A failed save puts the choice back and says "Not saved". | `tests/ux-contracts.test.mjs` |
| Writes after the session ended reported success | `lib/traps.ts` now separates "no session" (`null`) from a successful write (`exec` returns `true`) and from an empty result (`rpcBox` returns `{value}`). Tagging a miss, removing an entry, saving preferences and deleting data return "Your session ended. Sign in again." instead of success. | `tests/ux-contracts.test.mjs` |
| Repeating a question on the same day pushed its next review further out | `traps.reschedule`: a correct answer to a question already answered today (Asia/Kolkata day) leaves the interval and due date as they are. A miss still brings it forward. | `tests/learning-integrity.test.mjs` |
| A mistake could clear on old answers from before it was logged again | `traps.answer` clears a concept only on a sure-correct, non-Hunt answer **now**, paired with an earlier sure-correct answer on a different question at least 7 days before, both since the concept was last logged. | `tests/learning-integrity.test.mjs`, `tests/traps.test.mjs` |
| A later unsure miss hid an earlier sure miss from blind spots | `traps.blind_spot_items`: the latest answer is wrong and there was a sure-wrong answer since the last correct one. | `tests/learning-integrity.test.mjs` |
| The study card's note showed the review label of the question it is paired with | `traps.next_card` returns the note's own `itemId` and `reviewBasis`. The badge shows the note's basis while reading and the question's while testing. | `tests/learning-integrity.test.mjs` (note clinician-reviewed, question AI-reviewed), `tests/ux-contracts.test.mjs` |

Database changes are in `postgres/migrations/202612121200_ux_audit_learning.sql`. It replaces four
functions in place, so the existing grants stay.

Two older tests aged only the attempt rows. They now also age the schedule row and the logged
mistakes, as if the whole history had happened earlier. Without that, the new same-day and episode
rules (correctly) treat the aged answer as today's answer, or as one from before the mistake was logged.

## Second batch: Today, receipts, subject practice

| Audit finding | What changed | Guarded by |
|---|---|---|
| Coming back after 3 answers grew today's paper from 20 to 23 | `traps.daily()` serves only the rest of today's 20. Once they're done, practice says "Today's paper is done", shows the next review date, and offers **Done for today** or **Extra practice**. `traps.daily_set(true)` is the extra set, labelled "Extra practice". | `tests/practice.test.mjs` (resume after 3 gives 17; after 20, nothing; the extra set repeats nothing from today) |
| Today's button promised more reviews than the paper serves | Today counts reviews only within what is left of today's paper ("Review 20 of 34 due"), shows `20/20 · 3 extra` and never "no limit, keep going". | `tests/ux-contracts.test.mjs` |
| The planner treated "due within 7 days" as today's reviews (20 reviews planned when none were due) and invented a 90-day exam date | The planner moved to the mark sheet. It uses the server's due-today count and asks for an exam date before showing a plan. "Missed a day? Re-plan" is gone, because it counted elapsed days twice. | `tests/countdown-planner.test.mjs`, `tests/ux-contracts.test.mjs` |
| The memory map showed the same "8% today, 5% by exam day" whether you were right or wrong, and its subject links went nowhere | The memory map is removed. The question map is now "Covered so far: X of Y", and its legend describes spacing, not memory. | `tests/ux-contracts.test.mjs` |
| A receipt's miss rate could be over 100%, and its "tomorrow" count changed when a different test was logged | `traps.rate` gives no rate when misses exceed unflagged answers. `traps.receipt` reports this test's own concepts now: ready, back after a recent right answer, waiting for material, cleared, disputed only. The receipt offers **Review N now**. | `tests/traps.test.mjs` |
| Subject practice said "no reviewed questions" when everything had been answered recently, and a failed save reported success | The empty message explains the 14-day rule. A partial save says "2 saved · 1 not saved" and retries only the unsaved ones. One chip appears per concept. | build + browser suites |
| The confidence coach said "Well calibrated" whenever no sure-but-wrong question was open | It reports open confident errors ("No confident errors open right now"), not a calibration claim. | `tests/calibration.test.mjs` |

Database changes: `202612121300_today_finish_line.sql` and `202612121400_receipt_counts.sql`.

## Reviewer and lead screens

| Audit finding | What changed | Guarded by |
|---|---|---|
| On a phone, the item picker hid the risk tier that desktop shows | The picker lists "Tier B · Question · title", and the selected item shows "Risk tier B · Question" above its title. | `tests/browser/review.spec.ts` |
| An interrupted review lost the half-written rationale | The checklist and rationale are kept for that exact version in this tab only (sessionStorage), restored on reload, and cleared on save or sign-out. | `tests/browser/review.spec.ts` |
| Reviewers had to approve or reject, even when unsure | **Skip for now** moves to the next item, records nothing, and keeps the item in the queue, marked "Skipped for now". | `tests/browser/review.spec.ts` |
| A decision did not say which version it went to | The confirmation names the decision, the item and the version. | `tests/browser/review.spec.ts` |
| The concept filter offered only old cardiovascular units (CV01–CV50) | It is now a text field that takes any concept code the server accepts. | `tests/browser/staging.spec.ts` |
| The lead's totals (approved, eligible, released) overlap, with no explanation of holds | The readiness page says the totals overlap. A new read-only `study_api.release_readiness_detail()` shows: eligible but not released, approved but held, released but now held, released items whose version has changed, hold reasons with counts, and released-of-approved for notes and questions. | `tests/ai-review-gate.test.mjs`, `tests/browser/staging.spec.ts` |

Database change: `202612121500_readiness_detail.sql` (read-only; verified leads only).

## Third batch: shared devices, settings, baseline, recheck, contrast, offline

| Audit finding | What changed | Guarded by |
|---|---|---|
| The grand-test draft and planner settings were stored per browser, so the next profile on a shared device could see them | The student layout sends an opaque profile key (a hash of the account id; the id itself never reaches the browser). When the key changes, `ProfileScope` removes the previous profile's `recall.` storage before any screen reads it. Signing out and deleting data clear it too. | `tests/ux-contracts.test.mjs` |
| Deleting data silently redirected home | The page stays and confirms "Your study data was deleted.", listing what was removed. | `tests/ux-contracts.test.mjs` |
| Settings mixed preferences, data and access; guest "Start over" could strand a profile without warning; the reminder field sends nothing | The page has sections: Study preferences, Your data, Access. The reminder is now "Preferred study time", saved as a preference only. The export says it is a copy, not a sign-in or restore code. The delete text lists everything erased. A guest must confirm **Leave guest profile** after being told this browser is the only way back. | `tests/ux-contracts.test.mjs`, `tests/browser/guest.spec.ts` |
| Leaving the baseline unfinished and starting daily practice served the same questions, so the baseline stopped measuring first encounters | `traps.daily_set` skips questions in the student's unfinished baseline. They return once it is finished. | `tests/practice.test.mjs` |
| The recheck looked open for the whole opening day, hours before the server allowed it | `traps.progress` returns `recheckOpensAt` and `recheckOpen` from the server's own rule. Today uses `recheckOpen`; the recheck page and mark sheet show the exact time in IST. | `tests/practice.test.mjs`, `tests/ux-contracts.test.mjs` |
| The readiness page was nearly unreadable in dark mode (about 1.2:1) | `readiness.css` uses the theme's colour tokens. | `tests/ux-contracts.test.mjs` |
| The offline banner promised answers would sync, but no sync is wired up | It says "Answers you've already checked are saved. Reconnect to check new ones." | `tests/ux-contracts.test.mjs` |

Database changes: `202612121600_baseline_reserve.sql`, `202612121700_recheck_clock.sql`.
