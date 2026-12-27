# The missing pieces: implementation spec

Status: draft for the owner's review, 14 December 2026.
Design: the "Recall: the missing pieces" canvas (17 phone screens and one tablet screen, private to the owner). A copy of the screens, with pictures, is in `docs/design/missing-pieces/`.
Research behind it: `research/screens/app-store-screens.md`, `research/user-journeys/` and `docs/research/2026-12-13-product-brief.md` on the `claude/research-extract` branch.

This spec turns the canvas into work items for the existing app. Each screen gets: what already exists, what changes on the server and in the UI, the states, and how we know it is done. Where the canvas and the current rules disagree, **the current rules win**. Section 3 lists every such case, and section 9 lists the decisions only the owner can make.

## 1. Ground rules

These apply to every item below.

1. **The review gate stays in the database.** Students only see released, reviewed content. New content (findings to underline, look-alike cards) is part of a question version or a reviewed note, and goes through the same gate. No model output reaches a student without review (`docs/01_POLICY.md`).
2. **Never invent numbers or people.** No placeholder counts, accuracy or reviewer names in production. If there is not enough data, say so. An earlier build showed made-up reviewer names, and it must not happen again. Name a reviewer by role and subject only ("A pharmacology reviewer").
3. **Old answers are never re-marked.** A corrected question is a new version. Attempts keep the version they were answered on (`docs/VERSIONED-ATTEMPTS.md`).
4. **Baseline and recheck compare repeat-item performance only.** Copy must not claim learning gains or predict exam scores.
5. **Design system rules** (`DESIGN.md`):
   - one primary button per screen;
   - never use colour alone: always add a tick, cross or word;
   - no app bar or bottom nav while answering;
   - the H1 matches the bottom-nav tab;
   - subject colours only on subject marks and pen strokes;
   - touch targets of 44px or more;
   - no emoji and no gradients.
6. **Server-graded only.** Answer keys never reach the browser before submission.
7. **Asia/Kolkata days.** Every "today", "tomorrow" and calendar day uses `traps.today()`.

## 2. Screen map

| #   | Canvas screen                                  | Today in the app                                                                                                                | Size                                  | Phase   |
| --- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ------- |
| 1   | Home: named revision queues                    | `/` (`components/student/Today.tsx`); `home()` has `register` with slipping / solid / holding                                   | M                                     | 1       |
| 2   | After Check: the reveal                        | `QuizFlow.tsx` reveal                                                                                                           | S now, M for shares, L for underlines | 1, 2, 3 |
| 3   | Build a set: from where                        | `/bank/practice`, `bankSet(subject, concept, 'unseen' \| 'wrong' \| 'all')`                                                     | M                                     | 2       |
| 4   | One mistake: when it leaves                    | Clearance rule exists in `traps.answer`; not shown to students                                                                  | S                                     | 1       |
| 5   | Mark sheet: readiness by subject               | `/progress` (`ProgressView.tsx`); `traps.subject_readiness()` in PostgreSQL (replaced `projectSubjectMemory` in `lib/fsrs.mjs`) | M                                     | 2       |
| 6   | Grand test: where marks went                   | `/mock` is switched off; `/receipt/[gt]` covers grand tests taken on other platforms                                            | L                                     | 4       |
| 7   | Before Check: confidence shows the next review | `ConfidenceStrip.tsx`; Check is already disabled until a confidence is chosen                                                   | S                                     | 1       |
| 8   | Look-alike card                                | `MissReason` `mixed_up` exists; no cards                                                                                        | L (content)                           | 3       |
| 9   | Home: all caught up                            | Today has a finish line and "Extra practice" (`/practice?extra=1`)                                                              | S                                     | 1       |
| 10  | Pick subjects                                  | Bank subject list (`BankFilterList.tsx`)                                                                                        | S                                     | 2       |
| 11  | Report a problem you can follow                | `traps.question_issues` and `QuestionIssueForm.tsx`; no status                                                                  | M                                     | 2       |
| 12  | Tablet two-column paper                        | Phone layout stretched                                                                                                          | M                                     | 1       |
| 13  | First run: exam date, then the baseline        | `/onboarding` (`OnboardingFlow.tsx`) saves exam and sitting month                                                               | S                                     | 1       |
| 14  | Baseline result                                | `/diagnostic`, `diagnosticSummary('baseline')`                                                                                  | S                                     | 1       |
| 15  | Day-30 recheck                                 | `/recheck`, `progress().comparison`, `recheckOpensAt`                                                                           | S                                     | 1       |
| 16  | Grand test: timed paper and palette            | `MockExamFlow.tsx` and `lib/mock-exam.mjs` (client-side, switched off)                                                          | L                                     | 4       |
| 17  | Mark sheet: a calm month                       | `activity(days)`                                                                                                                | S                                     | 1       |
| 18  | Signed out partway through a set               | `lib/offline-queue.mjs` exists but nothing uses it; the answer RPC is idempotent on `requestKey`                                | M                                     | 1       |

Sizes: S is up to 1 day, M is 2 to 4 days, L is a week or more, or blocked on content.

**Phases:**

- **Phase 1** uses data the app already has.
- **Phase 2** adds small server changes.
- **Phase 3** needs reviewed content.
- **Phase 4** needs the server-graded mock.

## 3. Where the canvas is wrong, and what to build instead

| Canvas                                                 | Actual rule                                                                                                                                                                                        | Build                                                                                                               |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Baseline is 40 questions, about 35 minutes (13, 14)    | `start_diagnostic` serves **20**: one per subject first                                                                                                                                            | Show the real count from `Diagnostic.total`. Estimate time at 1 minute per question.                                |
| Recheck uses "same topics, new questions" (13, 14, 15) | The recheck asks **the same questions** again. The comparison uses only versions answered in both.                                                                                                 | Copy says "the same questions again". Show `excluded` when it is above 0.                                           |
| "29 of 40, up from 26" (15)                            | `comparison` gives `matched`, `baselineCorrect` and `recheckCorrect`                                                                                                                               | Use those numbers. Say it is the same questions 30 days later, not a measure of learning.                           |
| Daily goal 18 of 30 (1)                                | `traps.daily_size()` is 20                                                                                                                                                                         | Read `dailySize` and `dailyDoneToday` from `progress()`.                                                            |
| Confidence shows "Sure: back in 9 days" (7)            | Intervals: Sure-and-right 3 days, then ×2.5; Unsure-and-right 2 days, then ×1.5; wrong or Guess 1 day; maximum 180 days; a second right answer the same day changes nothing                        | Compute the preview on the server (section 5.7).                                                                    |
| "Leaves after 2 Sure-and-right" (4)                    | A concept clears on a Sure-and-right answer that follows an earlier Sure-and-right answer on a **different question**, **at least 7 days before**, outside Hunt, since the concept was last logged | Show both conditions (section 5.4).                                                                                 |
| "Your attempt is re-marked" after a fix (11)           | Attempts are never re-marked                                                                                                                                                                       | Say that the corrected question comes back in the student's queue, and that their earlier answer stays as recorded. |
| "Dr A. Menon" (11)                                     | No names                                                                                                                                                                                           | Show the reviewer's role and subject only.                                                                          |
| Week strip and streak alarms (1, 17)                   | `progress().streak` exists and Mark sheet shows "N days in a row"                                                                                                                                  | Calendar without streak loss. The owner decides whether to drop the streak (D3).                                    |

## 4. Phase 1: data the app already has

### 4.1 Home: revision queues (screen 1)

- **Route:** `/`. **Component:** `Today.tsx`.
- **Data:** `home().register` gives slipping per subject; `home().forecast` gives a count per day; `home().blindSpots.count` gives Sure-and-wrong questions.
- **Server:** add `traps.queue_counts()` returning `{slipping, recentMistakes, confidentMisses}`. Each must use the exact rule the set will use:
  - `recentMistakes`: latest answer wrong, answered within the last 3 Asia/Kolkata days.
  - `confidentMisses`: the existing blind-spot rule.
  - `slipping`: due today or overdue, from `item_schedule`.
- **Server:** add `traps.queue_set(p_queue text, p_limit int)` that serves exactly those items. The count and the set must come from one definition, so "9" on Home is 9 questions in the set.
- **UI:**
  - goal ring with `dailyDoneToday / dailySize`;
  - a 7-day strip from `activity(7)` (already loaded on Home);
  - three queue cards, each with its rule in one line.
  - The primary button starts the largest queue, with a set of 10 or fewer.
- **States:** no answers yet (point to the baseline); all queues empty (screen 9); loading; error.
- **Done when:** every count on Home equals the number of questions served when its card is tapped (a test seeds attempts and compares).

### 4.2 Reveal, without new data (screen 2)

- Keep the current reveal. Add the verdict line from confidence and correctness:
  - "Sure, but wrong" in red pen (Caveat 700), with "−1 mark in the exam" when the exam's marking has a penalty (`simulateNegativeMarking` in `lib/calibration.mjs` holds the rules).
  - "Guessed right: this comes back tomorrow".
  - "Sure and right".
- Use `Graded.dueOn` for "back on <date>".
- Share bars and underlines come in phases 2 and 3. Leave room for them, and show nothing until they exist.

### 4.3 One mistake: when it leaves (screen 4)

- **Server:** add `traps.concept_clearance(p_concept text)` returning:
  - `episodeStart` (the latest `entries.created_at`);
  - `sureCorrect`, a list of `{itemId, at}` since `episodeStart`, outside Hunt;
  - `clearedAt`;
  - `nextEligibleOn`: the first date a different question answered Sure-and-right would clear it, which is 7 days after the earliest qualifying answer.
- **UI:**
  - progress, e.g. "1 of 2 Sure-and-right answers, on different questions, 7 days apart";
  - a list of attempts with confidence and result;
  - the miss reasons from `tagMiss`;
  - "Retry now" (primary).
- If the student answers today, the retry is a same-day repeat and does not move the schedule. Say so under the button.
- **Done when:** for seeded histories, the screen's count and date match the SQL clearance rule. Include the edge cases: same question twice, less than 7 days apart, Hunt answers, and a re-log that resets the episode.

### 4.4 Confidence shows the next review (screen 7)

- **Server:** add `traps.preview_intervals(p_item uuid)` that returns `{sure, unsure, guess, wrong}` in days. It runs the same arithmetic as `traps.reschedule` on the student's `item_schedule` row without writing anything.
  - It returns the "if right" interval for each confidence, plus 1 for wrong. It does not depend on the key, so it leaks nothing.
  - If the item was already answered right today, return `{sameDay: true}` so the UI can say the date won't move.
- **Refactor:** move the interval arithmetic into one SQL function (`traps.next_interval(row, correct, confidence)`), used by both `reschedule` and `preview_intervals`, so the two cannot drift.
- **UI:** `ConfidenceStrip` gets an optional `preview` prop and shows "Back in N days" under each label.
  - Below the strip: "If wrong: back tomorrow, whatever you chose."
  - Check stays disabled until a confidence is chosen (already the case).
- **Done when:** for each schedule state (new, reps 0, reps 2 at 8 days, same-day), the preview equals the `due_on` that `traps.answer` writes. This is a SQL test.

### 4.5 All caught up (screen 9)

- **When:** `dueNow = 0` and today's paper is finished.
- **Content:**
  - "Nothing due today", with the next 3 days from `home().forecast`;
  - two optional links: Extra practice (`/practice?extra=1`), and a look-alike card once phase 3 exists, otherwise the weakest subject from `weakestSubject()`.
  - No primary button.
- **Copy:** "Extra questions never move tomorrow's reviews earlier." This is true: correct same-day repeats don't reschedule, and new items don't touch existing ones. Keep a test that proves it.

### 4.6 Tablet layout (screen 12)

- **Width:** at 900px and above, `QuizFlow` uses two columns. Stem and verdict on the left; options, confidence, reveal and button on the right.
- **Keyboard:**
  - A to D picks an option;
  - S, U and G pick a confidence;
  - Enter checks, then moves to the next question.
- **Shortcut rules:**
  - Shortcuts work only when no text field has focus.
  - Each shortcut is shown on screen.
  - They work with `aria-keyshortcuts`.
- **Done when:** a Playwright test at 1024×768 answers a question with the keyboard only, and the screen-reader text reads the same.

### 4.7 First run (screen 13)

- **Route:** `/onboarding`. It already saves `exam` and `targetSitting` (a month).
- **Changes:**
  - Show the days left to the chosen sitting, marked as an estimate until the board announces the date.
  - Add the baseline explainer: the real count from the server, Sure / Unsure / Guess, and the recheck 30 days after finishing.
  - Primary: "Start the baseline". Secondary: "Later".
- **Do not** promise the recheck on a fixed calendar date before the baseline is finished. It opens 30 days after `finished_at`.

### 4.8 Baseline result (screen 14)

- **Route:** `/diagnostic` once finished.
- **Data:** `diagnosticSummary('baseline')`.
- **Server:** add a `byConfidence` field (right and wrong counts for Sure, Unsure and Guess) to the summary.
- **UI:**
  - "Your starting line", not a grade;
  - the confidence table, with Sure-and-wrong in red pen;
  - the weakest subjects, with the warning "1 question a subject is a hint, not a verdict";
  - "Recheck opens <recheckOpensAt>", with the date from `progress()`.
- Do not show a rank or percentile.

### 4.9 Day-30 recheck result (screen 15)

- **Route:** `/recheck`.
- **Data:** `progress().comparison` (`matched`, `baselineCorrect`, `recheckCorrect`, `excluded`).
- **Server:** add `byConfidence` pairs: baseline confidence against recheck correctness.
- **UI:**
  - headline: "`recheckCorrect` of `matched` right, against `baselineCorrect` at baseline";
  - paired bars by baseline confidence, starting at zero, with a legend and the value printed on each bar;
  - the Sure answers that didn't hold, listed by concept title;
  - primary: practise those.
- **Footnote:** the same questions; a small sample; not a measure of learning.
  - If `matched` is 0: "Not enough answers in both checks to compare."
  - If `excluded` is above 0: "N questions were revised and left out."
- **Chart:** follows the dataviz rules (one axis, a text alternative, legend, no colour-only meaning).

### 4.10 Calendar on the Mark sheet (screen 17)

- **Route:** `/progress`, as a "Calendar" tab next to "Subjects".
- **Data:** `activity(days)` for the month. Allow 31 days and the previous month.
- **Cells:**
  - Each cell shows the day and the number answered.
  - Shading uses one hue in 3 steps: 1–9, 10–19, 20 or more: under half, half, and a full `dailySize` (20 today).
  - Empty days stay plain. Future days are dashed.
- **Summary:** days practised so far this month, and subjects ready at the start against now (once 5.3 exists; until then, questions answered).
- **Copy:** "Missed days stay blank. Nothing resets."

### 4.11 Signed out partway through a set (screen 18)

- **When:** `answerAction` fails with the expired-session error code.
- **What happens:**
  1. Put the answer into `lib/offline-queue.mjs` with its `requestKey`.
  2. Show the alert: "N answers are not saved yet."
  3. Mark each question in the set as Saved or "On this phone".
  4. Primary: "Sign in and save N answers".
  5. After sign-in, `flushOfflineQueue` sends them in order. The server's idempotency on `requestKey` makes retries safe.
  6. A changed version returns the existing explicit error. Show it on that item ("This question changed; answer it again"). Never substitute an answer.
- **Storage:**
  - The queue is per profile, using the `ProfileScope` key, so a shared phone does not mix students.
  - Entries expire after 7 days.
  - Answers that aren't saved never count on Home, Mark sheet or the queues.
- **Done when:** Playwright expires the session mid-set, answers 3 questions, signs in, and the 3 attempts exist once each with their original confidence.

## 5. Phase 2: small server changes

### 5.1 Build a set: from where (screen 3)

- **Server:** extend `BankFilter` to `'unseen' | 'wrong' | 'guessed_right' | 'confident_miss' | 'due_week' | 'all'`. Add `traps.bank_source_counts(p_subjects text[])` so each chip shows its count before it is chosen.
  - `guessed_right`: latest answer right with Guess.
  - `confident_miss`: the blind-spot rule.
  - `due_week`: `due_on` within the next 7 days.
- **"Saved":** needs a new `traps.saved_items` table and a save button on the reveal. This is a decision for the owner (D5). Leave it out until they decide.
- **Difficulty:** "easy / medium / hard" only once 5.4 exists. The rule is printed under the control ("Easy: over 70% right. Medium: 50 to 70%. Hard: under 50%. Set once a question has 50 first attempts.").
- **UI:** a sheet with the sources (several can be picked), count 10 / 20 / 30 / 50, and subjects (screen 10). The primary button shows the real total.

### 5.2 Pick subjects (screen 10)

- **Data:** `bankSubjects()`, plus due counts per subject (`item_schedule`) and readiness (5.3).
- **Order:** weakest first.
- **UI:** select all / clear all; a live total in the button. The button is disabled with "Pick at least one subject" when none are chosen.

### 5.3 Readiness by subject (screen 5)

- **Definition:** for each subject, the share of studied questions expected to be recalled on exam day. Computed in PostgreSQL by `traps.subject_readiness()` from `item_schedule` (replacing `projectSubjectMemory` in `lib/fsrs.mjs`).
- **Labels and thresholds:** Ready, Close and Weak, each always shown as a word. The thresholds are a decision for the owner (D4); proposed: Ready ≥ 80%, Close 60–79%, Weak < 60%.
- **Minimum data:** a subject with fewer than 10 questions studied shows "Not enough answers yet", not a label.
- **Server:** add `traps.subject_readiness()` so the server and the client compute the same thing. Port the projection to SQL, or compute it in a server action from one query. One implementation only.

### 5.4 Share of students per option (screen 2)

- **Server:** keep `traps.option_shares(version_id, option_index, picks)` and `traps.option_share_totals(version_id, attempts)` current with an insert trigger on `traps.attempts`, so no scheduled job is needed. `study_api.refresh_option_shares()` rebuilds both from scratch as a repair tool.
  - Count first attempts only, per version, excluding Hunt and staff accounts.
- **Privacy:** show shares only when `attempts ≥ 50` (decision D2). They are returned only after grading, inside the `Graded` payload.
- **UI:** a bar under each option, with the percentage as text and the caption "Share who picked each option, from N first attempts."
- **Difficulty:** this table also gives the difficulty used by 5.1.

### 5.5 Report a problem you can follow (screen 11)

- **Server:**
  - Add to `traps.question_issues`:
    - `status` (`received` / `in_review` / `fixed` / `no_change`);
    - `resolved_at`;
    - `resolution_note` (one line, written by the reviewer);
    - `fixed_version_id`;
    - `reviewer_subject`.
  - Add the reviewer actions to the review desk.
  - Add the student function `traps.my_question_issues()`.
- **Student kinds:** the four existing kinds, with optional text. Add a `note text` column with a length limit.
- **UI:**
  - entry point from the reveal;
  - `/settings/reports` lists reports;
  - each report shows the timeline (Received → With a reviewer → Fixed or No change), the dated note, and "See the corrected question".
- **Copy:** "Your earlier answer stays as recorded. The corrected question comes back in your queue." Never "re-marked".
- **Notifications:** a notice on Home when a report is resolved. Push notifications are out of scope.
- **Done when:** a report moves through every status in a SQL test, and students cannot read each other's reports.

## 6. Phase 3: needs reviewed content

### 6.1 Underline the findings that decide it (screen 2)

- **Content:** `findings` in the version body, as a list of `{start, end}` character ranges into the stem. Reviewers write and check them in the review desk.
- **Rules:**
  - Because they live in the version, changing them is a new version and goes through the gate.
  - They are hidden until after Check, so they don't leak the answer.
- **UI:** a red-pen underline (2px, offset 4px), with the caption "Underlined: the findings that decide it."
- **Done when:** a version without `findings` renders as today, and the ranges are checked against the stem length at release.

### 6.2 Look-alike cards (screen 8)

- **Content:** a reviewed note type, `contrast`, with two concept IDs, 4 to 6 rows of features, one "tell" line, and sources. It goes through the same gate as concept notes.
- **When it appears:** a student tags `mixed_up` on concepts that have a card, or misses either concept twice within 30 days.
- **Set:** "Test just this difference" serves released questions from the two concepts, up to 5.
- **Owner decision (D6):** who writes these, and how many to start with. Without content this screen does not ship. Do not generate them with a model unless they go through review.

## 7. Phase 4: the server-graded timed mock

The timed mock stays switched off until the server grades it (`app/(student)/mock/page.tsx`).

### 7.1 Timed paper and palette (screen 16)

- **Server:**
  - `traps.start_mock(profile)` returns item IDs, versions and options with no keys, plus a server deadline.
  - `traps.save_mock_answer(...)` stores each answer and confidence as it happens.
  - `traps.submit_mock()` grades on the server.
- **Client:** reuse the `lib/mock-exam.mjs` state machine for visited, marked and answered. The timer shows the server deadline.
- **Palette:**
  - four states, shown by fill, border style and an "R" mark, each named in the legend;
  - filters: All, Marked, Not answered;
  - sections from `MOCK_PROFILES`.
- **Confidence:** asked on every question, so the result can split marks.

### 7.2 Where the marks went (screen 6)

- **Table:** Sure / Unsure / Guess × right and wrong, with marks from the exam profile (NEET-PG: +4 / −1).
- **Other content:**
  - the Sure-and-wrong count and the marks it cost;
  - the right-answer rate on guesses, against the break-even rate (20% for 4 options at +4 / −1);
  - topics that keep coming up across the student's last mocks.
- **Primary:** practise the confident misses.
- **Note:** grand tests logged from other platforms (`/receipt/[gt]`) have no confidence data and keep their current screen.

## 8. Cross-cutting work

- **Tokens:** use `DESIGN.md` tokens and the existing `components/ui` parts (Chip, Sheet, Progress, ConfidenceStrip, EmptyState, SubjectMark). Add `Palette`, `ShareBar` and `Timeline` to `components/ui` with kit entries in `/kit`.
- **States:** every new screen defines loading, empty, error and "not enough data" states (`docs/06_UX.md` §8).
- **Migrations:**
  - New migrations follow the current naming (`2026121X…_name.sql`), use `security definer` with a fixed `search_path`, and `revoke all` on new tables. Students read only through functions.
  - Each migration ships with its pgTAP or SQL test in the existing suite.
- **Performance:**
  - New Home and Mark sheet reads go into the existing `home()` and `progress()` calls, or alongside them in the same `Promise.all`. No extra round trip on first load (`docs/PERF-PLAN.md`).
  - The option-share trigger does two small upserts on a student's first answer to a version, and nothing on repeat answers.
- **Telemetry:** none added. Production telemetry needs the owner's approval and a retention period.
- **Tests:**
  - unit tests for every rule shown to students (intervals, clearance, readiness thresholds, queue definitions);
  - Playwright for screens 7, 12, 16 and 18;
  - visual checks at 390×844 and 1024×768.

## 9. Decisions for the owner

| ID  | Question                                                                     | Proposal                                                                     |
| --- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| D1  | Baseline size: keep 20 (one per subject), or move to 40 as the canvas shows? | Keep 20 for the pilot. More questions mean a longer first session.           |
| D2  | Minimum attempts before showing option shares and difficulty                 | 50 first attempts                                                            |
| D3  | Keep the "N days in a row" streak on the Mark sheet?                         | Replace it with the calendar; no streak                                      |
| D4  | Readiness thresholds (Ready / Close / Weak)                                  | 80% / 60%, at least 10 questions                                             |
| D5  | Add "Saved" questions (bookmarks)?                                           | Yes, in phase 2, as a builder source                                         |
| D6  | Who writes look-alike cards and underlined findings, and how many first?     | 20 cards for the most-confused pairs, written and checked in the review desk |
| D7  | How long unsaved answers stay on a phone                                     | 7 days                                                                       |
| D8  | Order of phases                                                              | 1 → 2 → 3, with phase 4 gated on the server-graded mock                      |

## 10. Order of work for phase 1

1. `traps.next_interval` refactor and `preview_intervals` (4.4). Smallest change, and it makes the memory model visible.
2. Baseline and recheck screens (4.7, 4.8, 4.9). They are the core loop and the data already exists.
3. Signed out partway through a set (4.11).
4. Queue counts and Home (4.1), then all caught up (4.5).
5. Mistake clearance view (4.3).
6. Calendar (4.10).
7. Tablet layout (4.6).

Each item is one pull request, with its tests and before-and-after screenshots.
