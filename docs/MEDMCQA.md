# MedMCQA in Recall

Recall shows a filtered MedMCQA bank to students (decision 2026-12-17, PROJECT_STATE.md). The questions are
not stored in this repository. They are built outside it and loaded through the review gate.

## The filtered bank
`MedMCQA-final-merge.jsonl` (v1.1), 77,994 questions, built from the PR 81 screening list of 84,535:

| Step | Questions |
|---|---|
| Screening list | 84,535 |
| Dental (not on NEET PG) | -4,851 |
| No subject | -1,210 |
| Broken (image not shown, unrestorable dates, repeated or empty option) | -27 |
| Near-repeats, one kept per group | -395 |
| Near-repeat groups whose keys disagree, all removed | -10 |
| Exact copies with options reordered | -48 |
| **Bank** | **77,994** |

- No question matches an existing Recall question.
- 99 questions had broken text repaired (flag `text_repaired`).
- 1,079 subjects were retagged by AI (flag `subject_retagged`).
- Every record carries `ai_screened_not_doctor_verified`. Answer keys were screened by AI, not checked by a doctor.
  An audit of 500 found no clear key errors and about 2.4% with two defensible answers or unclear wording.

## Import
```
node ops/import-medmcqa.mjs --file MedMCQA-final-merge.jsonl --dry-run
node ops/import-medmcqa.mjs --file MedMCQA-final-merge.jsonl --db <postgres-url> --agent <agent-member-uuid>
```
- The NEET PG dev split (`provenance.split` = `validation`, 1,559 questions) does not go to the review gate. It goes
  to `question_reserve.past_exam_questions` (collection `medmcqa-neet-pg`, migration 202612170100), a separate table
  that no app or student role can read. `--include-neet-pg` sends it to the gate with the rest instead.
- MedMCQA's main set has past-exam recalls too: 2,624 of its stems carry labels such as "(AIIMS 07)" or
  "September 2009". They import with the rest, labels unchanged.
- Questions whose concept exists in `concepts.json` (2,488) join that concept. The rest go to per-subject sets of
  240 (`MED-medmcqa-001`, ...): 317 sets.
- Dry run on v1.1: 76,435 questions in 465 packets, none skipped. Every packet uses the source batch `medmcqa`,
  so the original bank's packets are untouched, and re-running is safe.
- Imported questions are drafts. Release still goes through the review gate (`ops/ai-review.mjs`).

## Known gaps
- MedMCQA questions have no per-option explanations, so options import with empty rationales. The AI reviewer's
  verify step checks rationales, so most questions will likely be rejected until explanations are written or the
  reviewer treats a missing explanation differently.
- The 317 MedMCQA sets are placeholders, not real concepts. Mapping questions to concepts is a later pass.
- 16,936 questions are MedMCQA multi-answer items whose key was restored from MedMCQA's own explanation
  (flags `key_restored_from_source`, `key_unverified`).
- The app does not yet show the MedMCQA credit below.

## Credit and licence
Pal, A., Umapathi, L. K., and Sankarasubbu, M. (2022). MedMCQA: A Large-scale Multi-Subject Multi-Choice Dataset
for Medical domain Question Answering. Proceedings of the Conference on Health, Inference, and Learning (CHIL),
PMLR 174, 248-260.

- Repository: https://github.com/medmcqa/medmcqa, MIT License (full text: docs/licenses/medmcqa-MIT.txt)
- Dataset release: openlifescienceai/medmcqa on Hugging Face, listed as Apache-2.0
  (each record's `provenance.revision` holds the revision used)

Recall changed the questions: duplicates removed, some keys taken from MedMCQA's own explanations, broken text
repaired or removed, subjects retagged, and every question screened by AI.
