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
