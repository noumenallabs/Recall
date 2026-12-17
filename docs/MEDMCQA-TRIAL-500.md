# MedMCQA 500-Question Rewrite & Verification Trial

**Date:** 2026-12-17  
**Base commit:** `0f415cbb2e1365f327a3f2cf3444db8a74f3c1dd` (`claude/medmcqa-import`, PR #82)  
**Status:** Complete (498/500 gate-clear, 2 dropped as `held_editorial`)

This report documents the 500-question MedMCQA rewrite and verification trial required before moving PR #82 out of draft and scaling up to the remaining 75,935 `train`-split questions.

## Sampling and checksums

- **Source pool:** 76,435 `train`-split records in `data/content/medmcqa/questions/*.jsonl` (the 1,559 `validation`-split NEET PG reserve records were excluded).
- **Sampling method:** Deterministic stratified sample (`seed=20261217`) of 500 `train`-split records proportional across all 19 Recall subjects.
- **Execution:** 50 Pro agents run in 2 waves of 25 (10 questions per shard).
- **Input checksum (`sample-500.jsonl`):** `b0a7d0a0b241965ab437acaa17ce2771f712337693b97f7f9d535518d5abe445` (SHA-256)
- **Output checksum (`trial-500-import-ready.jsonl`):** `6c678025bd1974f06f6c5780bf0df80fac148127e8911364ef19464746f21e4f` (SHA-256)

## Summary results

| Metric | Result |
|---|---|
| Total processed | 500 (50 shards × 10 questions) |
| Keep (reworded, key confirmed) | **457 (91.4%)** |
| Fix (reworded with substantive/OCR corrections) | **41 (8.2%)** |
| Drop (`held_editorial`, `reworded` absent) | **2 (0.4%)** |
| Gate-clear (`reworded` set, 4 non-empty option rationales, 0 blocking flags) | **498 / 500 (99.6%)** |
| Remaining exam tags in reworded stems | **0** |
| Verbatim stems vs. source | **0** |
| Schema / importer errors | **0** |
| Restored-key / `format: "multiple"` normalized to `format: "single"` with `provenance.sourceFormat: "multiple"` | **99 / 99** |
| Answer key changes | **0** |

## Dropped items (2)

Both dropped items were marked `held_editorial` (with `reworded` omitted) so the review gate keeps them out of learner releases:

1. **`S222-04b6640b-32f0-4d49-a973-91c71c59804e`** (Community Medicine) — Ambiguous single-best-answer key: both Bitot spots >0.5% and corneal ulceration >0.01% are valid WHO prevalence criteria for community Vitamin A deficiency.
2. **`S222-31dc9921-1eee-4d72-adba-34d3e10f08e4`** (Surgery) — Ambiguous outdated stem ("most malignant") mixing gross morphologic patterns with histology (adenocarcinoma), compounded by OCR corruption ("vinous").

## Notable substantive fixes and OCR repairs

Among the 41 fixed items:

- **Clinical / scientific corrections:**
  - `S222-23694d08-9127-41f5-bf3c-25c806ccd5af`: Barberio's test reagent corrected from nitric acid to saturated picric acid.
  - `S222-f36391fb-bc78-4adf-a64d-e0ff25d61044`: Clarified DNA point mutation vs. chromosome mutation.
  - `S222-9b6f8e62-54e1-4b6d-9ec7-1acd174bdd71`: Clarified pleural fluid vs. serum amylase.
  - `S222-085c111d-3fcc-4d63-bf73-460634a665da`: Corrected rice biological protein quality framing.
  - `S222-0d49f13a-377e-4b73-ad04-0f9f29eed078`: Corrected creatine phosphate vs. ADP hydrolysis energy framing.
- **OCR and eponym repairs:** `Ha's` → `Hart's`, `Le Fo's` → `Le Fort's`, `Berkeley` → `Bulkley's`, `Hebe` → `Herbert's`, `5 HLAA` → `5-HIAA`, `S Q3T3` → `S1Q3T3`, `genital was` → `genital warts`, `alpo` → `Alport`.

## Subject breakdown

| Subject | Total | Keep | Fix | Drop |
|---|---:|---:|---:|---:|
| Anaesthesia | 9 | 9 | 0 | 0 |
| Anatomy | 43 | 42 | 1 | 0 |
| Biochemistry | 29 | 26 | 3 | 0 |
| Community Medicine | 29 | 24 | 4 | 1 |
| Dermatology | 6 | 5 | 1 | 0 |
| ENT | 14 | 13 | 1 | 0 |
| Forensic Medicine | 14 | 13 | 1 | 0 |
| Medicine | 53 | 50 | 3 | 0 |
| Microbiology | 30 | 28 | 2 | 0 |
| Obstetrics & Gynaecology | 30 | 24 | 6 | 0 |
| Ophthalmology | 20 | 19 | 1 | 0 |
| Orthopaedics | 9 | 9 | 0 | 0 |
| Pathology | 46 | 43 | 3 | 0 |
| Pediatrics | 21 | 20 | 1 | 0 |
| Pharmacology | 44 | 42 | 2 | 0 |
| Physiology | 29 | 23 | 6 | 0 |
| Psychiatry | 14 | 14 | 0 | 0 |
| Radiology | 14 | 13 | 1 | 0 |
| Surgery | 46 | 40 | 5 | 1 |
| **Total** | **500** | **457** | **41** | **2** |

## Verification transparency note

Verification during this trial relied on Pro clinical knowledge (`webVerified: false`, `anchors: []`) because sandbox web search returned empty results. Every record retains `ai_screened_not_doctor_verified` and still requires the normal review gate (AI multi-family blind review or clinician review, plus lead rights attestation) before any learner release.

## Validation

Reworded MedMCQA output files from this trial and from the full 75,935-question scale-up can be checked against `gate.release_blockers` and `ops/import-medmcqa.mjs` rules with:

```sh
node ops/validate-medmcqa-reworded.mjs \
  --file <reworded.jsonl> \
  --source data/content/medmcqa/questions
```
