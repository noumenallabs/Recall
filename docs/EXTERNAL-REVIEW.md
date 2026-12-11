# Reviewing the question bank with an external AI reviewer

The reviewer reads the questions straight from this repo and writes one review file per run. Claude submits those files to the database.

- Questions: `data/content/normalized/questions/<CODE>.jsonl`, one question per line (`id`, `stem`, `options[].text`, `options[].rationale`, `answerIndex`).
- Reviews go in `reviews/r1/<CODE>-<from>-<to>.jsonl` for the first pass and `reviews/r2/...` for the second.
- Each item needs approval from two different reviewer accounts. `r1` and `r2` are those two accounts, so run them as separate, independent passes. Items that a Haiku reviewer has already approved need `r1` only.
- About 500 questions per run. Change CODE, FROM, TO and PASS in the prompt each time.

## Prompt

```
Review NEET-PG questions in this repo for Recall, a study app. Your verdicts decide what students see, so judge carefully from your own medical knowledge.

Input: data/content/normalized/questions/{CODE}.jsonl, lines {FROM} to {TO} (1-based). Each line is one question: id, stem, options (text + rationale), answerIndex (zero-based key).

For each question, in this order:
1. Read only the stem and the option texts. Pick the single best option yourself (answer: zero-based, A=0). Decide this before you look at answerIndex or any rationale, and never change it afterwards.
2. Then read answerIndex and every rationale, and judge:
   - well_formed: one clearly best option, a clear and complete stem
   - key_correct: answerIndex is the single best option
   - rationale_correct: the key's rationale is medically correct
   - explanations_correct: every option's rationale is accurate for that option
   - issues: a short note under 200 characters, or ""

Rules: judge every question yourself (no scripts to choose answers); do not search the web; if you cannot judge one, write {"id": "...", "skip": "reason"}.

Output: reviews/{PASS}/{CODE}-{FROM}-{TO}.jsonl, one JSON object per line, in input order:
{"id": "W04-AN-0933", "answer": 3, "well_formed": true, "key_correct": true, "rationale_correct": true, "explanations_correct": true, "issues": ""}

Commit it on a new branch and open a pull request. If you cannot write to the repo, give me the file to download instead.
Reply with counts only: reviewed, skipped, keys you think are wrong (list up to 10 ids with one line each).
```

## What Claude does with a review file

An item is approved only if all of these hold: `answer` equals the key, `well_formed`, `key_correct`, `rationale_correct` and `explanations_correct`. Anything else rejects it. Items no longer in review, and items whose question changed after the review, are skipped. `r1` is submitted as External reviewer 1 and `r2` as External reviewer 2, with a dry run first.

The repo shows the key next to each question, so the "answer first" step relies on the reviewer following the prompt.
