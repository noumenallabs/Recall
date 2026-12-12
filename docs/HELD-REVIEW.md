# Held questions review

The final round did not cover these 3,939 questions. Each carries a release flag, so the database keeps them away from students until the flag is cleared:

- `chatgpt_clinical_gate`: 3,847. Put on clinical-subject questions (mostly MED, OBG, PED, SUR, ENT, PHA) when they were written, asking for a clinical safety check. Most have no specific note.
- `multi_key`: 47. More than one option may be correct.
- `image_ref`: 39. The stem refers to an image the app does not have.
- `key_doubtful`: 15. The key may be wrong.

Some questions carry more than one flag. This round gives every one of them a clinical check and one decision: **keep**, **fix** or **drop**.

**To do:** `reviews/held/todo/<CODE>.tsv`, one file per subject. Columns: `line` (line in the bank file), `id`, `flags` (joined with `+`) and `flag_note`.

**Run size:** up to 500 rows per run. Split MED, OBG, PED, SUR and ENT by row range.

## Prompt

```
Clinical safety review of NEET-PG questions for Recall, a study app. These questions were held back for a clinical check. Every question on your list must end with a decision: keep, fix or drop. Do not skip any.

List: reviews/held/todo/{CODE}.tsv, rows {FROM} to {TO} (data rows, 1-based, header not counted). Each row gives the line of the question in data/content/normalized/questions/{CODE}.jsonl, its id, why it was held (flags) and any note.

For each question read the stem, every option, every option's rationale and answerIndex. Check as a careful clinician would: current standard guidelines, doses, thresholds, drug of choice, contraindications and red flags. A student will learn this as fact.
- keep: correct and safe as it stands, with one clearly best answer.
- fix: something is wrong or unsafe but can be put right with small edits (key, rationale, option or stem). Keep the same number of options and the same topic.
- drop: it cannot be fixed with small edits, or you are not confident it is correct and safe.

By flag:
- multi_key or key_doubtful: make sure exactly one option is clearly best. Fix the options or key, or drop.
- image_ref: the stem must stand on its own without any image. Rewrite it to describe the finding in words, or drop.

Write reviews/held/{CODE}-{FROM}-{TO}.jsonl, one line per row, in list order:
keep: {"id": "...", "decision": "keep", "answer": 2, "note": ""}
fix:  {"id": "...", "decision": "fix", "answer": 1, "fix": {"answerIndex": 1, "options": [{"text": "...", "rationale": "..."}, ...]}, "note": "what you changed and why"}
drop: {"id": "...", "decision": "drop", "note": "why"}

- "answer" is the option you judge correct (zero-based, A=0). For keep it must equal answerIndex. For fix it must equal the fixed answerIndex.
- "fix" holds only the fields you changed: any of "stem", "options" (the full list, every option with text and rationale), "answerIndex".
- note: under 200 characters. For keep, say in a few words what you checked (for example "dose and DOC current").

Rules: judge each question yourself (no scripts to make decisions); do not search the web; one line for every row in the range. Do not edit the bank files. Commit the file on a new branch and open a pull request.
Reply with counts only: keep, fix, drop.
```

## What Claude does with the results

The owner decided there is no human review step: this AI round is the last check for these flags (migration `202612121000_ai_final_holds`). Results are validated (every row on its list, in order; answers equal keys; fixes complete) and checked with a dry run before anything goes live:

```bash
node ops/apply-held-review.mjs --reviewer <external reviewer 1> --admin <admin> --dir reviews/held --dry-run
node ops/apply-held-review.mjs --write-bank --dir reviews/held
```

- **keep:** the admin clears `key_doubtful`, `multi_key` and `chatgpt_clinical_gate` on the current version, with the review note as the evidence (`study_api.resolve_release_hold_ai`). A question still in review is then approved by External reviewer 1. An `image_ref` question cannot be kept; it stays held.
- **fix:** the corrected text becomes a new version (`revise_in_review`, or `revise_approved` for an approved question). A fix that rewrites the stem also removes `image_ref`. The flags are cleared on the new version and External reviewer 1 approves it. A clearance never carries over to a later version.
- **drop:** the question is quarantined (reversible).

Cleared questions reach students at the next rights attestation and release.
