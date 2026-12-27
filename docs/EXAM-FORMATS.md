# Item format and exam profiles

Recall supports revision practice. It does not reproduce an official exam or
predict rank. A user can choose an exam for study planning without assuming a timed paper, official marking, topic weightage,
or that any imported item came from the exam.

## Item version 1

An item has an immutable version identifier. Separately, its answer format is
explicitly versioned. Every index below is zero-based and names the original
position in the version's ordered options.

| Authored body                                                        | Learner choices                                | Correctness                                        |
| -------------------------------------------------------------------- | ---------------------------------------------- | -------------------------------------------------- |
| Legacy `answerIndex: 1`, no versioned fields                         | Choose one                                     | Choice equals index 1                              |
| `formatVersion: 1, selectionKind: "single", answerIndices: [1]`      | Choose one                                     | Exact match                                        |
| `formatVersion: 1, selectionKind: "multiple", answerIndices: [0, 2]` | Select all that apply; no expected count shown | Set matches exactly, regardless of selection order |

Version 1 does not accept the legacy key alongside the array. Keys are distinct
JSON integers in increasing order, in the option range. A multiple-selection
key contains two or more but not all choices. Versioned bodies must contain 2–12
text options, each with a rationale. These are authoring constraints, not a
claim about limits set by a testing authority. Learner submissions that choose
too few, too many, or different options are incorrect; a malformed submission
such as duplicate indices is invalid, not a recorded attempt.

No key or expected number of correct choices belongs in the learner's
pre-answer payload. Grade the exact served item version in PostgreSQL. A legacy
pick-a-pair option, even when the text contains two numbered statements, is
still one choice. This migration changes no existing items or hashes. If an
editor wants to author a corresponding native item, create an explicit new
reviewed version; do not mechanically reconstruct keys from rendered text.

Versioned items use the existing verified clinician review, rights and release
processes. They are excluded from the integer-only AI reviewer, which cannot
independently answer a set-valued question. Do not label them AI-reviewed
without a separate validated set-aware reviewer. Migrating the AI route would
require blind set-answers, exact-set integrity checks and immutable per-version
review records before counting their approval.

Do not release versioned items until the matching learner build and migrations
have passed staging verification. For a rollback to an older scalar-only build, first remove any
released versioned items from the active roster through the approved release
workflow. Do not rewrite, demote, or delete old versions to achieve rollback.
Confirm learner-visible counts and publication invariants before switching.

## Reference exam profiles

`data/exam-profiles.json` contains frozen, independently sourced facts for the
specific sessions named. They are not runtime grading defaults. Unknown values
are null instead of inherited from a prior bulletin. Add a new profile when the
session or official instructions change; do not silently repoint an existing
profile ID.

- NEET-PG 2026: the [Ministry of Health and Family Welfare
  briefing](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2293072&lang=2&reg=48)
  confirms 180 questions in 210 minutes. Use the NBEMS bulletin to verify
  sectional rules and marking before activating any simulator.
- INI-CET January 2027: [AIIMS
  prospectus](https://www.aiimsexams.ac.in/notification/6aaab710c7a01ed08da4242d),
  Part A, Section X.B, pp. 14–15: 200 questions in 180 minutes, four locked
  50-question sections of 45 minutes; includes single- and multiple-selection
  questions; the published correct, incorrect, and unanswered/marked-for-review
  values are +1, −1/3, and 0. These labels do not imply the app simulates the
  official review flag behavior or the distribution of question types.

Before advertising a mock, verify the current official bulletin, scoring for
each item type and marked-for-review state, section clock/locking and resume
behavior, accessibility accommodations, and released item coverage against the
specific profile. Practice and the Day-30 recheck do not claim any of those
exam conditions.
