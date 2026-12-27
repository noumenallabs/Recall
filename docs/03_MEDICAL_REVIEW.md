# Medical review system (v3)

## 1. The principle

You can't judge medicine. You can judge the review process. So every safety property here is one of two things:

- **Enforced by the database.** Unreviewed content physically can't reach a student, whatever the agent, the app code or you do by mistake.
- **Measured by a number you can read.** Planted-error catch rate, reviewer agreement, review speed, item statistics, student reports.

If the numbers are green and the constraints hold, the content is as safe as qualified reviewers can make it. If a number goes red, the table in §12 tells you what to do. You never need to decide whether a statement about beta-blockers is correct.

## 2. Roles

| Role                                         | Qualification                                                                                                                              | Owns                                                                                                                         | Paid                                 |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| **Medical lead** (1)                         | MD/MS/DNB, registered; recent familiarity with NEET PG / INI-CET (taught aspirants, or cleared recently); good written English             | Style guide, reference precedence per subject, concept lists, planted errors, adjudication, release sign-off, gate sign-offs | Retainer + per-hour for adjudication |
| **Subject reviewers** (2–4 for pilot)        | MBBS + PG (resident or completed) in the relevant subject. For cardiovascular: medicine or cardiology, physiology, pathology, pharmacology | Reviewing items in their subject against the checklist                                                                       | Per item                             |
| **Exam-fit reviewer** (optional, post-pilot) | Recent ranker or PG resident                                                                                                               | Whether an item matches exam style and level. **Not** a correctness reviewer                                                 | Per item                             |
| **Students**                                 | —                                                                                                                                          | Issue reports. Signals only, never approvals                                                                                 | —                                    |
| **Agent**                                    | —                                                                                                                                          | Drafts, anchors, pre-checks, dashboards. **No approval rights**                                                              | —                                    |

**Conflict of interest.** Reviewers disclose current coaching affiliations and agree, in contract, not to bring coaching material into reviews or edits. A reviewer who writes for a coaching platform can still review, but can't paste from it.

**Named credit.** Offer reviewers public attribution on items they approve, with consent ("Reviewed by Dr A, MD Pathology"). It improves accountability and is the closest thing a new product has to the faculty trust incumbents sell.

## 3. Verifying reviewers

Before a reviewer account gets the `reviewer` role:

1. With the reviewer's consent, look up their registration on the NMC Indian Medical Register or their state medical council register. Record the registration number, council and specialty in the private `reviewer_credentials` table.
2. Keep a copy of the PG degree or residency proof.
3. Run a paid trial: 15 items including 2 planted errors. Don't onboard anyone who misses both.
4. The `credential_verified_at` field must be set, by an admin, before the database counts their approvals. This is enforced by trigger.

## 4. Risk tiers and required approvals

The agent's pre-check assigns a tier; a reviewer can raise it but not lower it.

| Tier  | Covers                                                                                | Examples                                                                                                      |
| ----- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **A** | Anything where a wrong statement could carry into clinical practice or a legal answer | Drug doses, management steps, emergency protocols, diagnostic cutoffs, national programme schedules, statutes |
| **B** | Core mechanisms and facts                                                             | Pathophysiology, morphology, drug mechanism and adverse effects, investigations, classification               |
| **C** | Stable descriptive facts                                                              | Definitions, anatomical relations, eponyms, history                                                           |

**Required approvals** (distinct, credential-verified reviewers, on the exact version):

| Item                       | Tier C                           | Tier B                                                          | Tier A   |
| -------------------------- | -------------------------------- | --------------------------------------------------------------- | -------- |
| Scored question            | 2                                | 2                                                               | 2 + lead |
| Concept note               | 1                                | 1, plus a second review on a random 20% sample chosen by the DB | 2 + lead |
| Image or case (post-pilot) | 2, one in the matching specialty | 2, one in the matching specialty                                | 2 + lead |

**Pilot scope:** no Tier A drug doses or emergency protocols, and no image cases. ECG and image work starts in M4, once a source with commercial-use rights is cleared.

If the sampled second review of a Tier B note finds a substantive error, every Tier B note the first reviewer approved in the same batch goes back for second review.

## 5. Pipeline and version binding

```
draft ──precheck──▶ in_review ──▶ changes_requested ──▶ draft (new version)
                        │
                        ├─▶ rejected
                        └─▶ approved (trigger: required approvals met on current version)
                                 │
                       lead adds to release ──▶ published
                                 │
             report / stats trigger ──▶ quarantined ──▶ corrected (new version) | retired
```

- Every edit creates a **new immutable version** with a content hash. Approvals attach to a version hash, not to the item.
- When an item's current version changes, its status drops back to `in_review`. Earlier approvals don't carry over, even for a typo fix. Re-reviewing a typo fix is cheap; a "minor edit" exception is how errors slip in.
- A reviewer's own edit counts as their approval of the new version, but the other reviewer must approve that final version too.
- Second reviewers are **blind**: they can't see the first reviewer's decision or comments until they submit.
- Students only read the `published_items` view (`04_ARCHITECTURE.md` §3).

## 6. AI pre-check (helps reviewers, never replaces them)

Run on every draft before it enters the queue. The output is flags shown to the reviewer; flags only route items, they never change approval state.

1. **Blind answer check.** Two different model families answer each question without seeing the key. Either one disagreeing raises a `KEY_DISPUTED` flag at the top of the review screen.
2. **Anchor support.** For each claim whose anchor points to a source we're allowed to process, a model checks that the cited passage supports the claim. Failure raises `ANCHOR_UNSUPPORTED`. Unanchored claims raise `NEEDS_ANCHOR`.
3. **Risk scan.** Doses, units, numbers, "first-line", "drug of choice", "investigation of choice", cutoffs, statute sections, schedule ages all force Tier A, or exclusion during the pilot.
4. **Item-writing lint**, per the NBME item-writing guide's flaws: negative stems, absolutes, the longest option being correct, grammatical cues, "all/none of the above", repeated words between stem and key.
5. **Duplicate check** against the existing bank.

Track pre-check precision and recall against reviewer outcomes (did flagged items get corrected? did unflagged items get corrected?). If it doesn't help reviewers, change it, don't trust it more.

## 7. Reviewer checklist

These are forced-choice fields, so reviews are comparable and auditable. Free-text comments are optional.

**Question**

- Key correct? `yes / no / ambiguous`
- One defensibly best answer? `yes / no`
- Every distractor wrong for the reason stated? `yes / no (which)`
- Stem complete, with no clues? `yes / no`
- Explanation accurate? `yes / minor fix / no`
- Anchors support claims? `verified / added / corrected / missing`
- Current per the reference edition the lead set? `yes / no / unsure`
- Tier correct? `yes / raise`
- Exam relevance: `1 low / 2 / 3 high`
- Decision: `approve / edit-and-approve / request changes / reject`

**Concept note:** accuracy, completeness for exam scope, anchors, currency, tier, decision.

The tool records seconds spent per review automatically.

## 8. Disagreement and adjudication

- If the two reviewers disagree on the key, on accuracy, or on approve versus reject, the item goes to the lead. It stays unpublished until the lead decides.
- The lead's decision is recorded as a review with role `lead`, along with a short reason.
- Disagreement rate per reviewer pair is tracked. High disagreement usually means the style guide is unclear, so fix the guide first.

## 9. Planted errors: how you check reviewers without checking medicine

- About 5% of each review batch is planted: real-looking items with one known error (wrong key, wrong mechanism, outdated threshold, a plausible-but-false distractor rationale).
- The agent proposes candidates. The lead confirms each one is genuinely wrong and records the error in `planted_items`, which only the lead and admin can read.
- Reviewers can't tell which items are planted. A planted item can never be published (DB constraint).
- **Catch** means the reviewer rejected the item or requested changes, and their checklist points at the planted error.
- **Targets:** each reviewer pair ≥90%; each individual reviewer ≥80% over a rolling 10+ planted items.

This number is your main window into review quality. If reviewers catch planted errors, they're reading. If they don't, no amount of approvals means anything.

## 10. Reviewer quality metrics (admin dashboard)

| Metric                   | How                                                                     | Healthy                                                 |
| ------------------------ | ----------------------------------------------------------------------- | ------------------------------------------------------- |
| Planted-error catch rate | caught / planted reviewed, per reviewer and per pair                    | ≥80% individual, ≥90% pair                              |
| Agreement                | % agreement and Cohen's kappa on decisions, per pair, over shared items | κ ≥ 0.6                                                 |
| Speed floor              | share of reviews under 60 s (question) or 120 s (note)                  | <10% of a reviewer's reviews                            |
| Reversal rate            | approvals later overturned by the lead or by post-publication findings  | trending down; investigate any reviewer far above peers |
| Anchor completion        | approved items with all claims anchored                                 | 100% for scored items                                   |
| Throughput               | approvals per reviewer per week                                         | stable enough to meet the milestone plan                |

## 11. After publication

**Item statistics** (agent computes nightly once an item has ≥30 attempts):

- Difficulty: share of students answering correctly.
- Discrimination (point-biserial): does getting this item right go with doing well overall?

**Automatic quarantine** (removed from the published view immediately, sent to the lead):

- Discrimination < 0 with ≥30 attempts. Strong students missing it more than weak ones usually means a wrong key or an ambiguous item.
- Top-quartile students choose one distractor more often than the key.
- ≥3 independent "answer is wrong" reports.

**Triage within 48 hours:** any single "answer is wrong" report on a scored item, and any item with difficulty below 15%.

**Critical error:** a published item with a wrong key, or a false statement that could mislead clinical understanding. For each one:

1. Quarantine the item and its siblings from the same reviewer batch.
2. Write a root-cause note: which checks missed it and why.
3. Change the process: guide, checklist, pre-check or reviewer.
4. Track the rate as **critical errors per 1,000 published items**, monthly.

**Correction propagation:** editing a claim or superseding a source flags every dependent note, question and card for re-review.

## 12. Founder's weekly dashboard: what to do when red

| Signal                      | Red when            | Action                                                                        |
| --------------------------- | ------------------- | ----------------------------------------------------------------------------- |
| Pair catch rate             | <90%                | Lead reviews the misses with the reviewers; re-run a planted batch            |
| Individual catch rate       | <80% over ≥10       | Pull that reviewer's recent approvals back into the queue; retrain or replace |
| Kappa                       | <0.6                | Lead clarifies the style guide on the disputed items                          |
| Fast reviews                | >10% for a reviewer | Talk to them; recheck a sample of their items                                 |
| Queue age                   | median >7 days      | Add reviewer hours or slow drafting                                           |
| Open "wrong answer" reports | any older than 48 h | Escalate to the lead                                                          |
| Critical errors             | any                 | Stop-the-line (`02_MILESTONES.md`)                                            |

## 13. Reference precedence and textbooks

- The lead sets, per subject, which standard textbook editions and which Indian guidelines are authoritative for exam answers, and how to show conflicts. This goes in `/docs/medical/reference_precedence.md`.
- The agent can't read copyrighted textbooks. It anchors to open sources where possible and marks `NEEDS_TEXTBOOK_ANCHOR` otherwise. Reviewers add the edition, chapter and page from their own copy. Store locators only, never textbook text.
- Where an exam convention differs from current guidance, the item shows both, labeled with dates.

## 14. Budget model

These per-item times are **estimates**. Replace them with the median measured in M1.

| Work                                                                         | Minutes each | Pilot volume                          | Hours                   |
| ---------------------------------------------------------------------------- | ------------ | ------------------------------------- | ----------------------- |
| Question review                                                              | 8            | 250 questions × 2 reviewers           | ~67                     |
| Concept note review                                                          | 20           | 50 notes (+20% sampled second review) | ~20                     |
| Adjudication                                                                 | 10           | ~10% of questions                     | ~4                      |
| Lead fixed work (guide, precedence, concept list, planted errors, sign-offs) | —            | —                                     | ~20                     |
| **Total**                                                                    |              |                                       | **~110 reviewer-hours** |

**Formula:** `hours = Σ(items × reviews_required × minutes) / 60 + adjudication + lead_fixed`. Multiply by your agreed rates. Re-run it after M1 using measured minutes.

**Rough scaling:** a full syllabus at reviewed depth runs to thousands of reviewer-hours. That's why the pilot comes first: it tells you whether those hours are worth buying.
