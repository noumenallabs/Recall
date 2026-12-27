# MedMCQA in Recall

**Status: student-facing once reworded (owner decision, 2026-12-17; source S222).** MedMCQA is imported to grow the bank. Its questions come from coaching mock series and past AIIMS PG / NEET PG papers, and its MIT and Apache notices cover the dataset release, not those questions. So no MedMCQA question reaches students in its source wording: each one is rewritten in original words and every option explained before review. The filtered set (77,994 questions, source wording) is kept in `data/content/medmcqa/` by owner decision on 2026-12-17; see its README.

## The reworded set (2026-12-18)

`data/content/medmcqa/reworded/` is the import input: 77,992 records, one file per subject.

| Group                                                                                       | Questions | Where it goes                                 |
| ------------------------------------------------------------------------------------------- | --------- | --------------------------------------------- |
| Rewritten in original words, every option explained, nothing held                           | 72,031    | draft packets, then AI review                 |
| Source stem carried an exam label (`past_exam_label`, label kept in `provenance.examLabel`) | 1,971     | owner reserve, collection `medmcqa-past-exam` |
| NEET PG validation split, source wording                                                    | 1,559     | owner reserve, collection `medmcqa-neet-pg`   |
| Held (`held_editorial`, `held_clinical`)                                                    | 1,299     | not imported                                  |
| Held on a concept that is too broad or on the wrong subject (`held_concept`)                | 1,132     | not imported                                  |

The rewrite was done by an AI agent outside this repo (PR #84's export, 76,433 train records; 2 Orthopaedics records it dropped are not included). Checks run on that export before it came here:

- Every option of every rewritten question has an explanation, and the explanation marked correct is the keyed option.
- MedMCQA multi-answer items were rewritten as single-best questions; `provenance.sourceFormat` keeps "multiple".
- 801 stems still read almost like the source (a shared run of 10+ words, or over 85% alike): `near_copy_of_source` + `held_editorial`.
- 172 where the agent's own literature check disagreed or was unsure: `literature_disagrees` + `held_clinical`.
- 328 the agent itself held (`held_editorial`).
- 1,990 exam-labelled source stems lost the label in the rewrite; it is restored as a flag so intake still finds them (19 of them are also held).
- 8,843 had no StatPearls match (`webVerified` false); they get the AI review only, like the rest.
- 29 keys were changed on literature evidence (`litVerify.verdict` "confirmed_new_key").

Concepts: every planned question sits on a named concept, 72,031 questions on 6,280 concepts: 59,822 on 4,408 existing Recall concepts and 12,209 on 1,872 concepts made for MedMCQA. Most existing-concept tags came from `data/content/medmcqa/build/concept-match.py` (a text match against concept titles, aliases and cards; about 95% right in a hand check of 36, recorded in `provenance.conceptMatch`). The 43,308 questions with no clear match were decided by a coding agent with [MEDMCQA-CONCEPTS-BRIEF.md](MEDMCQA-CONCEPTS-BRIEF.md) (PR #85, 2026-12-18): 29,967 onto existing concepts and 13,341 onto 1,953 new ones, `provenance.conceptMatch.method` "agent-decision-v1". The steps:

1. `python3 data/content/medmcqa/build/concept-work.py` writes the open questions in batches, each with its 8 closest existing concepts (git ignores the folder).
2. The agent writes `data/content/medmcqa/concepts/decisions/` (question to concept) and `proposed/` (new concepts with cards).
3. `npm run check:medmcqa-concepts` (which runs `python3 data/content/medmcqa/build/concept-check.py`) checks them: every open question decided once, concepts in the right subject, IDs and card lengths valid, no card copying its questions' wording. CI (`medmcqa-checks` in `.github/workflows/ci.yml`) runs this check pre-merge on pull requests touching `data/content/medmcqa/` or `data/content/normalized/concepts.json`.
4. `python3 data/content/medmcqa/build/concept-apply.py` re-runs the check, sets the conceptIds in `reworded/` and writes `data/content/medmcqa/concepts/new-concepts.json`, which the importer loads beside `concepts.json`. New cards are marked `readyForStudy: false` and `review.status: ai-generated`.

A review of PR #85 found the cards accurate in a sample, but 81 new concepts that should not reach students as they are, listed in `data/content/medmcqa/concepts/held-concepts.json`: 59 Anatomy concepts holding questions MedMCQA filed under Anatomy that belong to another subject (pathology, psychiatry, pharmacology and so on), each under a broad multi-topic title, and 22 catch-all titles in other subjects ("Allied ... topics", "... topics in surgery"). `concept-apply.py` flags their 1,132 questions `held_concept` and the importer keeps them out. To release them, move each question to its proper subject and a focused concept, then take the concept off the list and re-run the apply.

## What the gate enforces

`gate.release_blockers` (migration 202612170110) holds a MedMCQA version, one with `provenance.sourceId` S222 or batch `medmcqa`, until all of these hold:

- its flags include `reworded`, set by the rewrite step after the stem and options are rewritten in original words (blocker `medmcqa_not_reworded`);
- every option has a non-empty explanation (blocker `missing_option_rationale`);
- it carries no `key_unverified` flag (no disposition clears it; the importer never emits it).

The usual holds still apply on top: `key_doubtful` and `multi_key` are cleared through the [held review](HELD-REVIEW.md), and `held_clinical`, `held_editorial`, `duplicate` and `image_ref` keep a question out. A held version stays out of the AI review queue and out of releases. A revision cannot drop the MedMCQA provenance to escape these holds.

## What was reviewed

[PR #81](https://github.com/noumenallabs/Recall/pull/81) records 84,535 unflagged key matches from a 117,260-item MedMCQA cohort. The filtered v1.1 set in `data/content/medmcqa/questions` keeps 77,994 records. That is the intake count, not a count cleared for learners. It includes exam-labelled main-set stems and 16,936 MedMCQA multi-answer records whose single key was restored from the source explanation. The prior sample review is AI screening, not clinical validation.

## Local verification

CI tests use synthetic fixtures, plus two checks on the committed files: `questions/` is the filtered bank (19 subject files, 77,994 unique S222 records, none marked `reworded`), and `reworded/` matches it record for record, keeps every exam-labelled source question out of drafts, explains every option of every question it plans, and plans exactly 72,031 questions, every one on a named concept.

```sh
node --test tests/import-medmcqa.test.mjs
node ops/import-medmcqa.mjs --file data/content/medmcqa/reworded --dry-run
node ops/import-medmcqa.mjs --file data/content/medmcqa/reworded \
  --private-staging --db "$RECALL_LOCAL_STAGING_URL" --agent "$RECALL_STAGING_AGENT_ID"
```

The dry run never connects to a database. Writes require a private, isolated loopback PostgreSQL database named `recall_medmcqa_staging` (or with a staging suffix) and a staging-only agent UUID. Never point a local tunnel at a shared or live database. Save the input hash, source revision and aggregate disposition counts in the private run record.

- Intake validates S222 provenance, source record ID and revision, split, options and answer index. A recognized past-exam label (in the stem or as a flag) sends a keyed train question to the owner reserve, collection `medmcqa-past-exam`; its absence is not proof that the question is original.
- Validation records only enter the isolated owner reserve, collection `medmcqa-neet-pg`. Test records are held. Neither split can be routed into drafts by an override.
- MedMCQA's key markers map to the gate's clearable holds: a key restored from the source explanation (`key_restored_from_source`, `key_unverified`) is held as `key_doubtful`, and a multi-answer item (`format` "multiple") imports as single-answer with its restored key, `provenance.sourceFormat` "multiple" and the `multi_key` hold. The held review fixes the options or key, or drops the question.
- The subject sets are batching labels, not instructional concepts. Drafts are separate from Recall's original packets. Missing rationales are not invented by the importer; they come from the explanation step.

## Before learner release

The import pipeline runs, in order: source explanations joined by record ID, concept mapping, cards for new concepts, a rewrite of each question in original words with an explanation for every option, then import and the existing AI review. The rewrite is done (see The reworded set). Concept mapping and cards for new concepts are done (see Concepts above), apart from the 1,132 `held_concept` questions.

The three pieces that production needed are in place:

- **Live import**: `--live` (below). It writes draft packets only; students see a question after AI review and a lead's release, as for the original bank.
- **Credit in the app**: every MedMCQA question lists "Adapted from MedMCQA (Pal, Umapathi & Sankarasubbu, 2022)", linked to the paper, with its sources after it is answered.
- **Off switch**: `gate.medmcqa_switch` (migration 202612180100). Off takes every MedMCQA question and every card made for MedMCQA (`provenance.cardFor` "medmcqa") out of `traps.published`, which study, the bank, sets and quizzes read. Reviews, releases and attempts are kept, so on puts them back as they were. The original bank is not touched. Owner only:

```sql
update gate.medmcqa_switch set enabled = false, changed_at = clock_timestamp(), note = '<why>';
update gate.medmcqa_switch set enabled = true,  changed_at = clock_timestamp(), note = '<why>';
```

## Running it on the live database

1. As the owner, apply the migrations, including 202612170100 (reserve), 202612170110 (MedMCQA holds) and 202612180100 (switch): `ops/apply-migrations.mjs --check`, then `--apply` ([OPERATOR-RUNBOOK.md](OPERATOR-RUNBOOK.md)).
2. Check without writing. The agent login (`AGENT_DATABASE_URL`, a login that inherits `recall_agent`) and the agent member UUID are the ones the original bank's import uses. The owner URL is needed only for the reserve. A remote URL must set `sslmode=verify-full`.

   ```sh
   node ops/import-medmcqa.mjs --file data/content/medmcqa/reworded --live \
     --db "$AGENT_DATABASE_URL" --agent "$AGENT_MEMBER_UUID" --reserve-db "$OWNER_DATABASE_URL"
   ```

   It prints the input hash and the plan, checks the login can act as `recall_agent` and that the three migrations are applied, and writes nothing.

3. Import: the same command with `--confirm "IMPORT 72031"`. The reserve goes first (3,530 rows, owner only), then 6,280 concept upserts and 6,280 draft packets, each in its own transaction. If it stops, re-run the same command: committed packets report as unchanged. Save the printed input hash, the commit and the counts in the private run record.
4. Review, then release. Importing stores no reviews, so release takes nothing until one is recorded. Either record a Gemini review ([MEDMCQA-REVIEW.md](MEDMCQA-REVIEW.md)) or run the AI review (`npm run ai:review`, [OPERATOR-RUNBOOK.md](OPERATOR-RUNBOOK.md) section 11). Then a lead attests rights and releases (section 6).

Rehearsed on 2026-12-18 on a fresh PostgreSQL 16 database with every migration applied, through the same `traps.upsert_concepts` and `study_api.import_draft_packet` calls as an agent login: 72,031 questions and 1,872 cards in 6,280 packets (about 9 minutes), reserve 3,530. Every question carried the credit, none had a release blocker, so all of them are ready for AI review. A second run inserted nothing (73,903 unchanged). A released MedMCQA question and card left `traps.published` when the switch went off, the original question stayed, and both came back when it went on.

## Source and license notices

- Pal, A., Umapathi, L. K., & Sankarasubbu, M. (2022). [MedMCQA](https://proceedings.mlr.press/v174/pal22a.html), PMLR 174, 248–260.
- The [original repository](https://github.com/medmcqa/medmcqa/blob/main/LICENSE.md) carries an [MIT notice](licenses/medmcqa-MIT.txt). The [Hugging Face release card](https://huggingface.co/datasets/openlifescienceai/medmcqa#dataset-card-for-medmcqa) lists Apache-2.0 and describes source material from previous exams and online mock/test series. These notices do not cover redistribution of each underlying question, which is why Recall shows MedMCQA only in reworded form.
