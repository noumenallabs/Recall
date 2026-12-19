# Reviewing the MedMCQA questions with Gemini

Release takes only items that have an approve review stored in the database. Importing the MedMCQA questions stores none. This is how a Gemini review gets recorded, so release can include what Gemini approves.

What gets reviewed: the 72,031 MedMCQA questions and 1,872 MedMCQA cards that `ops/import-medmcqa.mjs` imports, exactly as it imports them.

- Blind copy: `data/content/medmcqa/review/blind/<subject>.jsonl` (`id`, `stem`, `options` as text). No key and no explanations.
- Full question: `data/content/medmcqa/reworded/<subject>.jsonl`, same ids, with `answerIndex` and every option's `rationale`. It also holds held questions, which have no blind line and are not reviewed.
- Cards: `data/content/medmcqa/review/cards/<subject>.jsonl` (`id`, `conceptId`, `title`, `core`, `trap`).
- Rebuild the blind copy and the cards with `node scripts/build-medmcqa-review.mjs` after the MedMCQA files change. The tests fail while they are out of date.

## Owner setup, once

1. Apply migration 202612190100. It adds the reviewer model `external-gemini` (family `gemini`): `ops/apply-migrations.mjs --check`, then `--apply`.
2. Create and verify the Gemini reviewer, as the owner:

```sql
-- one fresh id, used in both rows
insert into recall_auth."user" (id, name, email) values ('<fresh-uuid>', 'Gemini reviewer', '<fresh-uuid>@reviewers.invalid');
insert into gate.members (user_id, role, model, credential_verified_at) values ('<fresh-uuid>', 'ai_reviewer', 'external-gemini', now());
```

3. Check the policy with `select * from gate.ai_policy;`. With `min_reviewers` 1 and `min_families` 1, one Gemini approval is enough to release. With 2 and 2, a Gemini approval counts only together with a reviewer of another family, for example `ops/ai-review.mjs` with a Claude reviewer.

The owner login that runs the import needs `recall_ai_reviewer` (OPERATOR-RUNBOOK.md, section 11).

## Prompt for Gemini

Paste it whole.

```
Review the MedMCQA questions and cards in the noumenallabs/Recall repo. Recall is a free NEET-PG study app. Your verdicts decide what students see, so judge every item yourself from your own medical knowledge. Work through everything below, in order, without stopping to ask.

Files:
- Blind copy: data/content/medmcqa/review/blind/<subject>.jsonl, one question per line: id, stem, options. No key, no explanations.
- Full question: data/content/medmcqa/reworded/<subject>.jsonl, the same ids with answerIndex and every option's rationale. Find each question by its id.
- Cards: data/content/medmcqa/review/cards/<subject>.jsonl: id, conceptId, title, core, trap.
Work on branches named gemini/medmcqa-review-<subject>. Write only under reviews/medmcqa-g1/.

QUESTIONS. For every file in data/content/medmcqa/review/blind/, take lines 1 to 500, then 501 to 1000, and so on to the last line. SUBJECT is the file name without .jsonl. For each chunk, FROM and TO are its first and last line (1-based):

STEP 1, blind. Read ONLY those lines of the blind copy. For every question pick the single best option yourself (zero-based, A=0). Write reviews/medmcqa-g1/{SUBJECT}-{FROM}-{TO}.answers.jsonl, one line per question:
{"id": "S222-…", "answer": 2}
Commit and push that file BEFORE you open the full question file for this chunk. Never change it afterwards.

STEP 2, check. Now find the same ids in data/content/medmcqa/reworded/{SUBJECT}.jsonl. For each question judge:
- well_formed: one clearly best option, and a clear, complete stem
- key_correct: answerIndex is the single best option (judge it on its merits, even if it differs from your step 1 answer)
- rationale_correct: the keyed option's rationale is medically correct
- explanations_correct: every option's rationale is accurate for that option
- issues: a short note under 200 characters, or ""
Write reviews/medmcqa-g1/{SUBJECT}-{FROM}-{TO}.jsonl, one line per question, with your step 1 answer copied in unchanged:
{"id": "S222-…", "answer": 2, "well_formed": true, "key_correct": true, "rationale_correct": true, "explanations_correct": true, "issues": ""}
Commit and push it.

CARDS. For every file in data/content/medmcqa/review/cards/, judge every card:
- factually_correct: the core is medically correct
- trap_correct: the trap is a real mistake students make, and its correction is right
- issues: a short note under 200 characters, or ""
Write reviews/medmcqa-g1/cards/{SUBJECT}.jsonl, one line per card:
{"id": "C-…", "factually_correct": true, "trap_correct": true, "issues": ""}

Flag only real errors: a wrong or doubtful key, a medically wrong statement, or a question with no single best answer. Do not mark anything wrong for style, brevity or a debatable nuance.

Rules: judge every item yourself, with no script or other model choosing answers or verdicts; never copy the key into step 1; do not search the web; if you cannot judge an item, write {"id": "…", "skip": "reason"} (for a question, in both files); do not change any file outside reviews/medmcqa-g1/. Open a pull request into main for each subject when it is done.
Reply with counts only, per subject: questions reviewed, skipped, step 1 answers that differ from the key, keys you think are wrong (up to 10 ids with one line each), cards reviewed and cards flagged.
```

## After Gemini

CI (`medmcqa-checks` in `.github/workflows/ci.yml`) runs the review validator pre-merge on pull requests touching `reviews/medmcqa-g1/` with full git history, checking JSONL syntax, bank IDs, blind-answer matching, anti-copying rules, and commit order (`--git-since <base-sha>`) before squash-merge collapses commit history.

1. Run the same check locally before or after merge. It needs no database and fails on anything an import would refuse, on a missing or later blind answers file, and on blind answers that copy the key every time:

```sh
npm run check:medmcqa-review
```

On a pull request branch against a squash-merged `main`, pass `-- --git-since origin/main` to scope commit-order checks to files added in your branch; on a squash-merged checkout of `main`, pass `-- --no-git` to validate all files without re-checking historical squash-merged commit order.

2. Dry run, then import. `--approve-only` leaves every flagged item in review, because a reject is final:

```sh
node ops/import-external-review.mjs --bank medmcqa --reviewer <gemini-uuid> --dir reviews/medmcqa-g1 --approve-only --dry-run --db "$OWNER_DATABASE_URL"
node ops/import-external-review.mjs --bank medmcqa --reviewer <gemini-uuid> --dir reviews/medmcqa-g1 --approve-only --db "$OWNER_DATABASE_URL"
```

With `--bank medmcqa` nothing is submitted when a question review file has no blind answers file or gives other answers. A verdict is used only when the item is still in review and its stored question or card is the one Gemini read.

3. Release what was approved: `ops/lead-release.mjs attest --all-approved`, then `release` (OPERATOR-RUNBOOK.md, section 6).

Flagged items stay in review with Gemini's notes, for a fix or a second review.
