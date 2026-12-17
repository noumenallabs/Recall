# MedMCQA: private intake and review

**Status: evaluation only (source S222, rights unverified).** This PR adds tooling for private intake. It does not approve learner release. No MedMCQA questions or answer keys are stored in Git, and the Recall bank is not replaced.

## What was reviewed

[PR #81](https://github.com/noumenallabs/Recall/pull/81) records 84,535 unflagged key matches from a 117,260-item MedMCQA cohort. The separate private v1.1 artifact reportedly retained 77,994 records after filtering. These are upstream staging counts, not verified import totals or a count cleared for learners. The artifact reportedly includes 2,624 exam-labelled main-set stems and 16,936 records whose answer keys were restored from the source explanation and marked unverified. The prior sample review is AI screening, not clinical validation.

## Local verification

Use synthetic fixtures in CI. For real private work, first confirm written authorization for the source revision, processing, storage and destination under [Recall policy](01_POLICY.md). A previously authorized one-time review is not standing permission. Keep content out of Git, CI artifacts and any unapproved third-party services.

```sh
node --test tests/import-medmcqa.test.mjs
node ops/import-medmcqa.mjs --file /absolute/path/to/private-candidates.jsonl --dry-run
node ops/import-medmcqa.mjs --file /absolute/path/to/private-candidates.jsonl \
  --private-staging --db "$RECALL_LOCAL_STAGING_URL" --agent "$RECALL_STAGING_AGENT_ID"
```

The dry run never connects to a database. Writes require a private, isolated loopback PostgreSQL database named `recall_medmcqa_staging` (or with a staging suffix) and a staging-only agent UUID. Never point a local tunnel at a shared or live database. Save the input hash, source revision and aggregate disposition counts in the private run record.

- Intake validates S222 provenance, source record ID and revision, split, options and answer index. A recognized past-exam label is held; its absence is not proof that the question is original.
- Validation records only enter the isolated owner reserve. Test records are held. Neither split can be routed into drafts by an override.
- The subject sets are private batching labels, not instructional concepts. Drafts are separate from Recall’s original packets. Missing rationales are not invented, and no AI result overrides a key or makes S222 eligible for release.

## Before learner release

1. Record evidence that authorizes redistribution of the underlying material, not just the software license or dataset-card label.
2. Resolve unverified keys, ambiguity, missing rationales and evidence gaps through the [medical review workflow](03_MEDICAL_REVIEW.md). AI screening is not clinician verification.
3. Separately review a source control that covers publication, caches and historical learner routes, test that disabling MedMCQA leaves the original bank intact, and add source attribution. This PR does not turn MedMCQA on for learners.

## Source and license notices

- Pal, A., Umapathi, L. K., & Sankarasubbu, M. (2022). [MedMCQA](https://proceedings.mlr.press/v174/pal22a.html), PMLR 174, 248–260.
- The [original repository](https://github.com/medmcqa/medmcqa/blob/main/LICENSE.md) carries an [MIT notice](licenses/medmcqa-MIT.txt). The [Hugging Face release card](https://huggingface.co/datasets/openlifescienceai/medmcqa#dataset-card-for-medmcqa) lists Apache-2.0 and describes source material from previous exams and online mock/test series. These notices do not verify redistribution rights for each underlying item.
