# Milestones (v3)

**Governing rule:** coverage grows at reviewer throughput, not agent throughput. The agent can draft 1,000 questions a day; that number means nothing until reviewers approve them.

Each milestone has an **exit gate**. The founder records a pass in `PROJECT_STATE.md` with the evidence, such as a test run, query output or dashboard screenshot. Without that record, the next milestone does not start.

---

## M0 — Foundations

**Agent**

- Repo, CI, Supabase project (staging), migrations, roles (`student`, `reviewer`, `lead_reviewer`, `admin`, `agent_service`).
- The review gate in the database: immutable versions, insert-only reviews, a status computed by trigger, a published view, planted-item isolation (`04_ARCHITECTURE.md` §3).
- DB gate test suite (`04_ARCHITECTURE.md` §7) running in CI.
- Import `sources.csv` into `sources` and `source_permissions`.
- Reviewer tool, first cut: a queue, an item view with anchors and AI flags, the checklist form, a decision, and a timer. Mobile-usable.
- Staging deploy behind auth.

**Founder (in parallel; see `05_FOUNDER_TASKS.md`)**

- Hire the medical lead (paid trial first).
- Sign 2–4 cardiovascular subject reviewers.
- Accounts with spending caps; give the agent scoped staging credentials only.

**Exit gate**

- [ ] CI shows passing tests proving `agent_service` cannot approve, publish, insert reviews, alter versions, or read planted items.
- [ ] CI shows passing tests proving that changing an item's current version resets its status, and that a planted item can never appear in the published view.
- [ ] Staging URL loads with login; smoke test recorded.
- [ ] Medical lead signed. Style guide and per-subject reference precedence written by the lead and committed to `/docs/medical/`.

---

## M1 — Pilot content draft (cardiovascular)

**Medical lead first:** approve the concept list. The agent proposes about 50 cardiovascular concepts spanning anatomy, physiology, pathology, pharmacology (excluding doses) and medicine, with prerequisites and NMC competency codes where mappable.

**Agent**

- For each approved concept: one concept note (150–300 words, every claim anchored or flagged) and **5 questions** (4 options, single best answer, rationale per option, anchors).
- Run the AI pre-check on every item (`03_MEDICAL_REVIEW.md` §6) and attach the flags.
- Propose about 20 candidate planted errors. The lead confirms 15 and stores them in `planted_items`; the agent never sees which ones went into the queue.
- Load everything into the review queue.

**Exit gate**

- [ ] Concept list signed by the lead.
- [ ] ≥250 questions and ≥50 notes in the review queue (DB count).
- [ ] Two reviewers have each completed 20 items on a phone without blocking issues.
- [ ] Median review minutes per item measured. Founder re-budgets reviewer hours from the measured number.

---

## M2 — Review complete + student app slice

**Reviewers:** double-review the pilot items per `03_MEDICAL_REVIEW.md`.

**Agent: student app (cardiovascular only).** Every screen follows `06_UX.md` (flows F1–F11, design system, states, accessibility).

- **Onboarding:** exam target, exam date if known, daily minutes, resources already used, consent.
- **Diagnostic:** one question per pilot concept, using the diagnostic slot and never the holdout.
- **Practice (tutor mode):** confidence before answer (sure / unsure / guess), option rationales, concept note link, report-issue button, bookmark.
- **Mistake log:** auto-entries from in-app misses with a reason the student picks or corrects.
- **External miss logging:** "I got something wrong elsewhere." Search a concept, pick a reason, and optionally add a private note. No question text is stored in shared tables.
- **Scheduling:** ts-fsrs per (student, concept). Today screen shows the due queue with a visible reason for each item.
- **Pilot instrumentation:** concept-level randomization, control-arm suppression, holdout reservation, day-30 test assembled automatically (`04_ARCHITECTURE.md` §5).
- **Admin dashboards:** review pipeline, reviewer quality metrics, item statistics, reports.

**Exit gate**

- [ ] ≥40 concepts each have ≥4 approved questions (1 diagnostic, ≥2 practice, 1 holdout) and an approved note.
- [ ] Planted-error catch rate per reviewer pair ≥90% (≥14 of 15 caught by at least one reviewer).
- [ ] DB query shows zero published items with fewer than the required approvals. The query is committed to the repo.
- [ ] Release manifest R1 generated and approved by the lead in the admin UI.
- [ ] Usability round R0 (5 students, `06_UX.md` §14) done; all blocker and major issues fixed.
- [ ] Acceptance criteria for F1–F11 pass; axe and keyboard checks pass on core screens.
- [ ] 5 internal testers complete a 7-day dry run on the production build without blocking bugs (round R1). Restore drill done.

---

## M3 — Pilot (5 weeks)

**Design: within-student, randomized at the concept level.** Each student is their own control. This gives a usable signal from 15 people, where a between-group comparison would need hundreds.

| Day   | What happens                                                                                                                                                                                                                                  |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Consent, onboarding, diagnostic across all pilot concepts                                                                                                                                                                                     |
| 0     | Each student's missed concepts are randomly split 50/50 into **SYSTEM** and **CONTROL**                                                                                                                                                       |
| 1–30  | SYSTEM concepts: scheduled retrieval, practice variants, concept notes. CONTROL concepts: hidden from in-app practice; students revise however they normally do. External misses on any pilot concept are logged; new ones get randomized too |
| 7     | Founder check-in on usage and friction. **No test:** any quiz would give CONTROL concepts an extra retrieval and contaminate the comparison                                                                                                   |
| 30    | **Primary test:** the reserved holdout question for every missed concept, both arms, never seen before                                                                                                                                        |
| 31–35 | Exit interview (founder), analysis                                                                                                                                                                                                            |

**Recruit** 15–20 students (interns, final-year, repeaters; mixed colleges). Expect 12–15 completers.

**Primary metric:** holdout accuracy, SYSTEM minus CONTROL, pooled across completers, with a 95% bootstrap confidence interval (resampling students).

**Secondary metrics:** active days per week, minutes per active day, external misses logged per week, issue reports, post-publication errors found, what students say in exit interviews.

### Decision rule (pre-registered)

The numbers below are **proposals**. The founder and the medical lead confirm or change them, sign them in `PROJECT_STATE.md` **before day 0**, and don't change them afterwards.

| Outcome                                                        | Condition                                                                                                                                                                            |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **GO**                                                         | SYSTEM − CONTROL ≥ 10 percentage points **and** CI lower bound > 0 **and** ≥60% of completers active ≥4 days/week in weeks 3–4 **and** zero critical errors found in published items |
| **ITERATE** (one more 4-week cycle, changes logged in advance) | Positive difference below threshold, **or** retention passes but engagement fails                                                                                                    |
| **STOP / rethink the bet**                                     | Difference ≤ 0 or CI centered on zero, **or** ≥1 critical error that the review process should have caught and a root cause shows a process failure                                  |

This is a product decision, not a publishable study. Make no efficacy claims from it.

---

## M4 — Expand (only after GO)

- 3 more systems: renal, respiratory and endocrine by default; reorder if the pilot data or student requests point elsewhere.
- Grow the reviewer pool to 6–8 across subjects. Lead time goes into adjudication and audits.
- Live auto-quarantine from item statistics and report thresholds.
- Offline PWA (review queue works without network; attempts sync later).
- Anki-compatible export of the student's own cards. Only standard file export; no claims of sync.
- Calibrate the AI pre-check on reviewer outcomes; publish its precision and recall in the admin dashboard.

**Gate:** same content gates per system, post-publication critical errors per 1,000 published items below the threshold the lead sets at M3, review cost per approved item within budget.

## M5 — Breadth

Remaining systems plus subject-led areas that don't map to organ systems: community medicine and biostatistics, forensic medicine, ophthalmology, ENT, dermatology, psychiatry, radiology, anesthesia. Exam profiles versioned from current NBEMS and AIIMS bulletins. Timed practice mode. Pricing decision.

## M6 — Public launch

Lawyer-reviewed terms and privacy notice (DPDP), security review, accessibility audit, load test, backup/restore drill, support and correction process with SLAs, named-reviewer credits on content.

## M7 — Ongoing

Guideline-change watch per source, scheduled Tier A re-review, correction SLAs, monthly quality report (critical errors per 1,000 items, catch rates, agreement, report resolution time).

---

## Stop-the-line triggers (any milestone)

| Trigger                                                          | Action                                                                                                              |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Medical lead leaves, no replacement                              | Freeze all publishing until replaced                                                                                |
| Critical error found in published content                        | Quarantine the item and its siblings from the same reviewer batch; root-cause note; resume only after lead sign-off |
| Reviewer catch rate < 80% over ≥10 planted items                 | Pull that reviewer's approvals since their last good window back into the queue                                     |
| Rights complaint                                                 | Quarantine immediately, notify founder                                                                              |
| Review cost per approved item exceeds budget by >50% for 2 weeks | Re-scope content volume, not review depth                                                                           |

## Research (reduced, runs during M0–M2)

- **Founder:** 10 observed study sessions (screen-share, with consent) and 15 short interviews, focused on how students handle mistakes and revision today. Script in `05_FOUNDER_TASKS.md`.
- **Agent:** ≤30 public ranker AMAs and interviews from `sources.csv` (category `student-research`), read manually, as structured notes with links and paraphrase only.
- **Agent:** benchmark 5 products (Marrow, PrepLadder, Cerebellum, Kinase, NEETPGAI) from public pages, plus any trial accounts the founder provides, on 5 tasks: log a mistake, revisit it, practice a weak topic, mark a guess, export progress.
- **Output:** a 1-page findings note that adjusts M2 features before the pilot.
