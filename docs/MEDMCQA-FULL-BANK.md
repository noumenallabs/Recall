# MedMCQA Full-Bank Rewrite & Verification Report

**Date:** 2026-12-17  
**Source:** `S222` (`data/content/medmcqa/questions/*.jsonl`, 77,994 total records across 19 Recall subjects)  
**Status:** Complete — 19/19 subjects processed (`76,105` gate-clear, `330` dropped as `held_editorial`, `1,559` `validation`-split reserve untouched)

This report documents the completed full-bank MedMCQA `train`-split rewrite and verification run following [the 500-question trial](MEDMCQA-TRIAL-500.md). All `76,435` `train`-split questions (500 trial + 75,935 scale-up) across all 19 Recall subjects were validated and reworded in original words with rationales for all four options, while all `1,559` `validation`-split NEET PG reserve records remain untouched (`77,994` total bank accounted for).

## Summary results

| Metric | Result |
|---|---|
| Subjects processed | **19 / 19** |
| Total `train`-split processed | **76,435** (500 trial + 75,935 scale-up) |
| `validation`-split reserve (untouched) | **1,559** |
| Total bank accounted for | **77,994** |
| Keep (reworded, key confirmed) | **68,395 (89.48%)** |
| Fix (reworded with substantive/OCR corrections) | **7,710 (10.09%)** |
| Drop (`held_editorial`, `reworded` absent) | **330 (0.43%)** |
| Gate-clear (`reworded` set, 4 non-empty option rationales, 0 blocking flags) | **76,105 / 76,435 (99.57%)** |
| Answer key corrections (`keyChanged`) | **33** |
| `multiple` → `single` records tagged with `provenance.sourceFormat: "multiple"` | **16,654** |
| Import-ready JSONL records staged | **76,433** |
| Validator errors (`ops/validate-medmcqa-reworded.mjs`) | **0** (0 verbatim stems, 0 exam tags, 0 missing option rationales, 0 forbidden flags) |

Note on import-ready record count: `orthopaedics-import-ready.jsonl` excludes its 2 dropped (`held_editorial`) items (`1,431` records), while the other 18 import-ready files retain their `held_editorial` records (`328` records) without the `reworded` flag so the release gate holds them automatically (`76,105 + 328 = 76,433`).

## Subject breakdown

Full 64-character SHA-256 checksums for all 19 validated import-ready JSONL files are recorded in [`data/content/medmcqa/build/reworded-manifest.json`](../data/content/medmcqa/build/reworded-manifest.json).

| Subject | Train Total | Keep | Fix | Drop | Gate-Clear | Key Changed | Multiple → Single | Validation Reserve | SHA-256 (abbrev.) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Dermatology | 925 | 818 | 98 | 9 | 916 | 1 | 144 | 9 | `b850e6621be9` |
| Anaesthesia | 1,363 | 1,347 | 15 | 1 | 1,362 | 0 | 353 | 17 | `003dcdb2f2da` |
| Orthopaedics | 1,433 | 1,121 | 310 | 2 | 1,431 | 1 | 270 | 8 | `ba958b7b1d3b` |
| Radiology | 2,091 | 1,935 | 141 | 15 | 2,076 | 1 | 364 | 44 | `0168d9b11645` |
| Psychiatry | 2,099 | 1,997 | 93 | 9 | 2,090 | 0 | 536 | 10 | `05949304d0e0` |
| ENT | 2,102 | 1,937 | 154 | 11 | 2,091 | 2 | 463 | 27 | `909684a7b9c4` |
| Forensic Medicine | 2,141 | 1,974 | 156 | 11 | 2,130 | 3 | 331 | 27 | `cd3735bdb580` |
| Ophthalmology | 3,015 | 1,573 | 1,439 | 3 | 3,012 | 2 | 631 | 27 | `bfbe735b3ff4` |
| Pediatrics | 3,145 | 1,817 | 1,317 | 11 | 3,134 | 1 | 773 | 110 | `9b66f2c721ca` |
| Community Medicine | 4,377 | 3,415 | 951 | 11 | 4,366 | 3 | 816 | 67 | `9c3983b93e8e` |
| Physiology | 4,425 | 4,374 | 25 | 26 | 4,399 | 0 | 712 | 100 | `12f18f225bb2` |
| Biochemistry | 4,464 | 3,844 | 604 | 16 | 4,448 | 0 | 721 | 114 | `2927bee07a3d` |
| Microbiology | 4,534 | 3,781 | 723 | 30 | 4,504 | 0 | 807 | 58 | `8818a59dcfba` |
| Obstetrics & Gynaecology | 4,615 | 4,537 | 72 | 6 | 4,609 | 6 | 1,210 | 105 | `9227411698e1` |
| Anatomy | 6,588 | 6,301 | 273 | 14 | 6,574 | 2 | 1,512 | 144 | `ef25396c6b6d` |
| Pharmacology | 6,769 | 5,659 | 1,077 | 33 | 6,736 | 3 | 1,548 | 142 | `801ee3ff93f5` |
| Surgery | 7,048 | 6,992 | 6 | 50 | 6,998 | 1 | 1,694 | 184 | `f111a63621b1` |
| Pathology | 7,095 | 7,041 | 6 | 48 | 7,047 | 3 | 1,345 | 212 | `6f799a48f144` |
| Medicine | 8,206 | 7,932 | 250 | 24 | 8,182 | 4 | 2,424 | 154 | `cc9747cffe04` |
| **Total** | **76,435** | **68,395** | **7,710** | **330** | **76,105** | **33** | **16,654** | **1,559** | See manifest |

## Verification transparency note

All records in this full-bank run carry `webVerified: false`. Every non-dropped record retains `ai_screened_not_doctor_verified` and still requires the normal review gate (AI multi-family blind review or clinician review, plus lead rights attestation) before any learner release.

## Repository policy and staging import

`data/content/medmcqa/questions/*.jsonl` intentionally remains the unmodified 77,994-record source-worded bank (enforced by `tests/import-medmcqa.test.mjs`). The 19 reworded import-ready JSONL artifacts (~110 MB) are staged outside `data/content/medmcqa/questions/` for staging database import and verified against `data/content/medmcqa/build/reworded-manifest.json` and `ops/validate-medmcqa-reworded.mjs`:

```sh
node ops/validate-medmcqa-reworded.mjs \
  --file <staged-reworded-dir> \
  --source data/content/medmcqa/questions

node ops/import-medmcqa.mjs \
  --file <staged-reworded-dir> \
  --private-staging \
  --db "$RECALL_LOCAL_STAGING_URL" \
  --agent "$RECALL_STAGING_AGENT_ID"
```
