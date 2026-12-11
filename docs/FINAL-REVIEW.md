# Final review round

This round closes everything still in review. Every item gets one decision: **keep**, **fix** or **drop**. Nothing is left as "skip".

**To do:**
- **Questions:** 9,716, listed per subject in `reviews/final/todo/<CODE>.tsv`. Columns: `line` (line in the bank file), `id`, `why` (`key_wrong`, `flagged` or `skipped`) and `r1_note`, the first reviewer's note.
- **Concept cards:** 3,124, listed in `reviews/final/todo/CARDS.tsv`. Columns: `index` (position in `concepts.json`) and `conceptId`.

**Run size:** up to 500 to-do rows per run. Most subjects fit in one run; split OBG, PED, MED and FMT by row range. Cards take about 7 runs of 500.

## Prompt: questions

```
Final review of NEET-PG questions for Recall, a study app. Every question on your list must end with a decision: keep, fix or drop. This is the last round, so do not skip any.

List: reviews/final/todo/{CODE}.tsv, rows {FROM} to {TO} (data rows, 1-based, header not counted). Each row gives the line of the question in data/content/normalized/questions/{CODE}.jsonl, its id, why it is on the list, and the first reviewer's note. That note may be wrong; judge for yourself.

For each question read the stem, every option, every option's rationale and answerIndex, then decide:
- keep: the question is correct as it stands (one clearly best answer, correct key, medically correct rationales). Use this when the earlier flag was only about style or a debatable nuance.
- fix: something is wrong but can be put right with small edits. Correct the key, a rationale, an option or the stem. Keep the same number of options and the same topic. Do not rewrite a good question.
- drop: it cannot be fixed with small edits (no single best answer, wrong premise, outdated beyond repair), or you are not confident enough to keep it.

Write reviews/final/{CODE}-{FROM}-{TO}.jsonl, one line per row, in list order:
keep: {"id": "...", "decision": "keep", "answer": 2, "note": ""}
fix:  {"id": "...", "decision": "fix", "answer": 1, "fix": {"answerIndex": 1, "options": [{"text": "...", "rationale": "..."}, ...]}, "note": "what you changed and why"}
drop: {"id": "...", "decision": "drop", "note": "why"}

- "answer" is the option you judge correct (zero-based, A=0). For keep it must equal answerIndex. For fix it must equal the fixed answerIndex.
- "fix" holds only the fields you changed: any of "stem", "options" (the full list, every option with text and rationale), "answerIndex".
- note: under 200 characters.

Rules: judge each question yourself (no scripts to make decisions); do not search the web; one line for every row in the range. Do not edit the bank files. Commit the file on a new branch and open a pull request.
Reply with counts only: keep, fix, drop.
```

## Prompt: concept cards

```
Final review of concept cards for Recall, a NEET-PG study app. Every card on your list must end with a decision: keep, fix or drop.

List: reviews/final/todo/CARDS.tsv, rows {FROM} to {TO} (data rows, 1-based). Each row gives the card's position in data/content/normalized/concepts.json (index, zero-based) and its conceptId. Read card.core (the fact) and card.trap (a common mistake the card warns about).

- keep: core is medically correct and trap names a real, correctly stated mistake.
- fix: correct the wording with small edits; keep it short and on the same concept.
- drop: it cannot be fixed with small edits, or you are not confident it is right.

Write reviews/final/CARDS-{FROM}-{TO}.jsonl, one line per row, in list order:
keep: {"conceptId": "...", "decision": "keep", "note": ""}
fix:  {"conceptId": "...", "decision": "fix", "fix": {"core": "...", "trap": "..."}, "note": "what you changed"}
drop: {"conceptId": "...", "decision": "drop", "note": "why"}

"fix" holds only the fields you changed. Do not search the web or edit concepts.json. Commit on a new branch and open a pull request. Reply with counts only: keep, fix, drop.
```

## What Claude does with the results

- **keep:** approved as External reviewer 1, as long as the question is unchanged since the list was made.
- **fix:** the edit goes into the bank file. Re-importing creates a new version, and that new version is approved.
- **drop:** rejected, which is final, so the item never reaches students.

All results are checked with a dry run before anything goes live.
