# Reviewing the question bank with an external AI reviewer

The reviewer reads questions straight from this repo and writes review files. Claude submits them with `ops/import-external-review.mjs`. For the MedMCQA questions and cards, see [MEDMCQA-REVIEW.md](MEDMCQA-REVIEW.md) (`--bank medmcqa`).

Files ending in `.answers.jsonl` are blind answers files and are never read as reviews.

- Blind copy, with no key and no explanations: `data/content/blind/<CODE>.jsonl` (`id`, `stem`, `options`). Rebuild it with `node scripts/build-blind-bank.mjs` after the bank changes.
- Full bank: `data/content/normalized/questions/<CODE>.jsonl` (adds `options[].rationale` and `answerIndex`).
- Each item needs approval from two different reviewer accounts. `r1` (done for most subjects) and `r2` are those two accounts.
- About 500 questions per run. Change CODE, FROM, TO and PASS each time.

## Prompt

```
Review NEET-PG questions in this repo for Recall, a study app. Your verdicts decide what students see, so judge carefully from your own medical knowledge.

Range: lines {FROM} to {TO} (1-based) of {CODE}.

STEP 1, blind. Open ONLY data/content/blind/{CODE}.jsonl (stem and options, no key). For every question in the range, pick the single best option yourself (zero-based, A=0). Write reviews/{PASS}/{CODE}-{FROM}-{TO}.answers.jsonl, one line per question:
{"id": "W04-AN-0933", "answer": 3}
Commit that file BEFORE you open anything else. Never change it afterwards.

STEP 2, check. Now open data/content/normalized/questions/{CODE}.jsonl (same ids, with answerIndex and every option's rationale). For each question judge:
- well_formed: one clearly best option, a clear and complete stem
- key_correct: answerIndex is the single best option (judge it on its merits even if it differs from your answer)
- rationale_correct: the key's rationale is medically correct
- explanations_correct: every option's rationale is accurate for that option
- issues: a short note under 200 characters, or ""
Write reviews/{PASS}/{CODE}-{FROM}-{TO}.jsonl, one line per question, with your STEP 1 answer copied in unchanged:
{"id": "W04-AN-0933", "answer": 3, "well_formed": true, "key_correct": true, "rationale_correct": true, "explanations_correct": true, "issues": ""}

Flag only real errors: a wrong or doubtful key, a medically wrong statement, or a question with no single best answer. Do not mark an explanation wrong for style, brevity or a debatable nuance.

Rules: judge every question yourself (no scripts to choose answers); do not search the web; if you cannot judge one, write {"id": "...", "skip": "reason"} in both files. Commit both files on a new branch and open a pull request.
Reply with counts only: reviewed, skipped, answers that differ from the key, keys you think are wrong (list up to 10 ids with one line each).
```

## What Claude does with a review file

- **Approve** only when `answer` equals the key and all four checks are true.
- **Held:** anything else stays in review with its notes. A reject is final in the database, so flagged items are fixed or re-reviewed, not rejected outright.
- **Skipped:** items no longer in review, and items whose question changed after the review.
- **Accounts:** `r1` is External reviewer 1 and `r2` is External reviewer 2.
- **Blind check:** for `r2`, the answers file must be committed before the review file. A pass where the answers simply copy the key does not count.

## Status

- **r1:** done for the whole bank: 41,067 reviews (PRs 17 to 34). The blind answers matched the key every time, so they were copied, not independent.
- **Imported:** only the approvals, as External reviewer 1. The live policy accepts one reviewer, so they count straight away.
- **Flagged:** 10,054 questions stay in review, listed in `reviews/r1-flagged.tsv` with the 623 "key is wrong" first. 3,220 more were skipped by the reviewer.
