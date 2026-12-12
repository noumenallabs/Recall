# Normalised question bank (concept-based, for the "Traps found" UX)

This folder is generated from `data/content/expansion/*.json`. Those raw files are **untouched**.

## Files
- `concepts.json`: 2,297 single-entity concepts. Each has:
  - `conceptId` (subject code + slug), the NMC `subject`, a `title` of ≤40 chars, and 2–6 typeable `aliases`
  - `card`: `core` (≤350 chars), `trap` (≤160 chars, `Trap: …`), and the `sourceIds` it was written from
  - `questionIds`, `questionCount`, and `possiblyMisfiled`
- `questions/<CODE>.jsonl` (one file per subject, e.g. `MED.jsonl`; split so no file nears GitHub's 100 MB limit, read them all for the whole bank): every question, one per line (6,067 in the original bank; the ChatGPT batches add to it). Each has:
  - `conceptId`, the corrected `subject`, and `kind` (trap/recall)
  - `flags` and `flagNote`
  - `provenance`: original file, subject, title and unit
- `REPORT.md`:
  - concept depth and the gap to 5 items per concept
  - subject counts and flag counts
  - items that need a clinician
  - agent-reported source conflicts
  - possibly misfiled items
- `pipeline/`: the spec, prompts, validators and scripts that produced this.

## What changed and what did not
- **Not changed:**
  - **Answer keys.** `answerIndex` is identical for all 6,067 items.
  - **Stem and option wording.** The only edit is Unicode ions and charges (K⁺, HCO₃⁻); this was verified by script.
- **Added:**
  - concept assignment, a corrected subject (19 NMC subjects), aliases, card notes, and flags
- **Flags only:** suspected key errors, double keys, missing images, negative stems and similar problems are flagged, not fixed.

## How it was made
1. **Pass 1 (Haiku, 31 batches):** per-question subject, concept proposal, aliases, kind and flags.
2. **Pass 2 (Haiku, per subject):** the concept spine. Merges synonyms, splits bundles, and moves items to the right subject.
3. **Merge (script):** cross-subject duplicate merges and the legacy-unit map. Same-subject synonym merges were reviewed by hand (see `MERGE` in `pipeline/build.py`).
4. **Pass 3 (Haiku, 34 batches):** one card per concept.
   - Each card is written only from that concept's questions, rationales and legacy notes.
   - Every card agrees with every keyed answer.
   - Where sources conflict, the conflicting point is left out.
5. **Every agent output passed a validator** (`pipeline/val*.py`) before it was built.

## Status: not study-ready
- Every concept has `readyForStudy: false` and `review.status: "ai-normalised"`, with `clinicianReviewedBy: null`.
- Per the product rule, a concept enters study only after a named clinician signs off its card and items.
- Only 332 concepts have the ≥5 questions the UX needs (3 practice + 2 retest).

## MedMCQA draft batch MCQA01

MCQA01 adds 212 text-only, single-answer questions across 55 existing concepts. It uses the coverage candidates from comparison run `e96f15258cff`. Each row preserves the source UUID, split, line, and SHA-256. The import keeps the original option order and converts MedMCQA's 1-based key to Recall's 0-based answer index. The original explanation is kept on the keyed option when available. The source omits an explanation on one question and separate distractor rationales on this batch.

The questions enter the same draft review workflow as the rest of the bank. The dataset link provides attribution. Reviewers still record the exact-version decisions used by Recall's release gate.

```sh
node ops/import-traps-bank.mjs --batch MCQA01 --dry-run
```

MedMCQA was introduced by Ankit Pal, Logesh Kumar Umapathi, and Malaikannan Sankarasubbu in CHIL 2022. [Paper](https://proceedings.mlr.press/v174/pal22a.html) · [Source repository](https://github.com/medmcqa/medmcqa)
