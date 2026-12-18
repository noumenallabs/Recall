# MedMCQA filtered bank (v1.1, 2026-12-17)

77,994 MedMCQA questions, filtered for Recall and split into one JSONL file per subject in `questions/`. Owner decision, 2026-12-17: the filtered set is kept in this repository.

**`questions/` is MedMCQA's source wording.** It is not shown to students as is. `reworded/` is the import input: the same records rewritten in original words with every option explained (docs/MEDMCQA.md, The reworded set). The gate holds every MedMCQA question until it is rewritten in original words with every option explained and passes AI review (docs/MEDMCQA.md). Every record carries `ai_screened_not_doctor_verified`. Nothing here is doctor-verified.

## Record shape

`id, conceptId, subject, kind, format, tier, stem, options[{text, rationale}], answerIndex, anchors, flags, flagNote, provenance{sourceId, revision, split, recordId, screenQid}`. Subjects use Recall's 19 subject names. `rationale` is empty until the rewrite step.

Import (dry run, no database):

```sh
node ops/import-medmcqa.mjs --file data/content/medmcqa/reworded --dry-run
```

## How the set was built (from PR #81's list of 84,535)

| Step | Questions |
|---|---|
| PR #81 list | 84,535 |
| Dental removed (not on NEET PG) | -4,851 |
| Untagged subject removed | -1,210 |
| Broken removed: image not shown 13, dates not restorable 5, repeated option 6, empty option 3 | -27 |
| Near-repeats removed, one kept per group (stem 90%+ alike, 2+ shared options) | -395 |
| Near-repeat groups whose keys disagree, all copies removed | -10 |
| Exact copies with options in another order | -48 |
| Final | 77,994 |

Repaired, not removed: 43 range options that had been turned into dates (6-Apr back to 4-6) and 56 with stray encoding (`text_repaired`). 1,079 clearly wrong subject tags were changed by AI review (`subject_retagged`). 16,936 keep MedMCQA's restored-key flags (`key_restored_from_source`, `key_unverified`, `multiple_choice_needs_complete_key`); the importer holds them as `key_doubtful` and `multi_key`.

The 1,559 validation-split records (NEET PG) are included; the importer sends them to `question_reserve.past_exam_questions`, which students never see.

No question matches a Recall question. An audit of 500 found about 2.4% with two defensible answers or unclear wording.

## Files

- `questions/*.jsonl`: the 77,994 questions, one file per subject, source wording.
- `reworded/*.jsonl`: 77,992 records: 76,433 train questions rewritten (2 Orthopaedics records were dropped by the rewrite) plus the 1,559 validation records in source wording for the reserve.
- `build/changes.csv`: every removal and repair with its reason.
- `build/near-repeat-pairs.csv`: the 403 near-repeat pairs found.
- `build/subject-retag-changes.csv` and `build/retag-decisions.txt`: the 1,079 subject changes and the review log.
- `ATTRIBUTION.md`: MedMCQA credit. Licence texts are in `docs/licenses/`.
- `build/concept-match.py`: tags reworded questions with an existing concept when the text match is clear.
- `build/concept-work.py`, `build/concept-check.py`, `build/concept-apply.py` (helpers in `build/concept_index.py`): the concept job for the rest, see docs/MEDMCQA-CONCEPTS-BRIEF.md.
- `concepts/decisions/`, `concepts/proposed/`: the agent's concept decisions and new concepts (PR #85); `concepts/new-concepts.json`: the new concepts after `concept-apply.py`, loaded by the importer; `concepts/held-concepts.json`: new concepts whose questions stay held (`held_concept`) until they are moved to the right subject and a focused concept.
