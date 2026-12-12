# Compare Recall and MedMCQA locally

The comparison reads both authorized banks in one run. It creates a private decision ledger and a ranked review queue without calling any model, downloading content or connecting to a database. Use Python 3.10 or later. Keep the input and output directories outside the checkout.

## Run Recall by itself

From the repository root:

```sh
python3 -B ops/compare-question-banks.py --recall-only \
  --output-dir /workspace/scratch/recall-comparison
python3 -B -m unittest discover -s tests -p test_bank_comparison.py -v
```

The output directory must be new. The Recall-only report counts the normalized source rows, including held questions useful for detecting repeats. It cannot measure cross-bank overlap or the live release.

## Declare the external snapshot

Recall records MedMCQA as eval-only with unverified rights. Obtain permission for the intended private processing from the source and record the founder or medical lead decision before supplying external content. The tool checks the declaration and artifact integrity. The person preparing the snapshot verifies the permission and the artifact's key encoding. Student distribution requires a separate rights and policy decision. [Content policy](01_POLICY.md#L5)

Put the approved JSONL files and a private JSON manifest in the same directory. The manifest contains:

| Field | Value |
|---|---|
| `dataset` | `MedMCQA` |
| `format` | `medmcqa-jsonl` |
| `revision` | Identifier of the exact authorized dataset edition |
| `scope` | `complete` for a roster covering train, development or validation, and test. Use `subset` when only part of the bank is available or authorized. |
| `privateProcessingAuthorized` | `true` after the owner records the approval |
| `permissionRef` | An identifier for the permission evidence. Keep the actual evidence in the private source record. |
| `splits` | List of objects with `name`, relative `file`, `rows` (nonblank JSONL lines), lowercase `sha256`, and `keyBase` (`0`, `1`, or `null` for unavailable or unverified keys) |

Use the artifact's actual split names and verify its key convention against known examples. The tool expects the upstream-style columns `id`, `question`, `opa` through `opd`, `cop`, `choice_type`, `subject_name`, and `topic_name`. A scalar key on a multi-choice record cannot establish a complete answer set. Records with missing or invalid keys can help find overlaps and stay on hold.

```sh
python3 -B ops/compare-question-banks.py \
  --medmcqa-manifest /workspace/scratch/approved-source/manifest.json \
  --output-dir /workspace/scratch/whole-bank-comparison
```

On Linux, pass `--jobs 3` when three CPUs are available for the text-search stage. Workers share the private index and preserve the same result order.

For live membership context, optionally supply `--release-snapshot` with an authorized, read-only JSON export. It contains `releaseId` and an `items` list. Each item has `itemId` (the database item ID), `versionId`, `sha256` (the database version hash), and `kind` (`question` or `note`). Include the authored `sourceId` from `body.itemId` and the `conceptId` from `body.conceptId` when present. These join Recall source rows to release metadata and count released questions per concept. If the deployed version differs from the source row, bring the exact authorized version text into the comparison before using that match in a release decision. [Version hashing](../postgres/migrations/202612060001_gate.sql#L27)

## Review the results

- `snapshot.json` records input hashes, declared scope, matching settings, and a reproducible run ID.
- `report.json` counts rows, signals and dispositions in each bank, split, subject and known concept. Signal counts can overlap. Compare both banks' `exact_cross_bank` and `near_cross_bank` counts against their own row totals.
- `exact-families.jsonl` groups identical stems and options, with a proposed representative only when a valid key agrees and a candidate is clear of local holds. It preserves key conflicts and incomplete exact matches for review.
- `candidate-pairs.jsonl` supplies the references and lexical evidence for non-exact matches. The global prefix pass enumerates stem-shingle Jaccard matches at or above 0.60. The broader pass retrieves rows sharing at least two rare stem or option terms. It ranks rarer matches higher and has a per-bank candidate limit. `searchLimited` records a cap or insufficient rare anchors after excluding common terms.
- `ledger.jsonl` records one comparison decision per source row. References use the bank, split or file stem, and physical line number. Use the frozen inputs to inspect question text.
- `review-queue.jsonl` ranks key conflicts and external candidates. Gap ranking uses released concept counts when all released questions have a concept ID. Otherwise it uses Recall source rows after screening holds. These are counts of questions, not verified new learning objectives.
- `release-baseline.json`, when supplied, records the exact starting versions. Treat it as a read-only baseline.

The private reports contain IDs, hashes, counts, and comparison evidence. The text index stays in memory. A failed input check leaves the output directory unpublished. Before making merge decisions, audit samples from both equivalent and potentially novel questions with independent retrieval. Publish only a lead-approved manifest of exact versions through the normal release gate. The comparison tool cannot publish a manifest or write to Recall's release database. [Lead workflow](OPERATOR-RUNBOOK.md#6-lead-attest-rights-and-release)

## Load local MedMCQA practice

The local MedMCQA catalog uses its own versioned tables and serves all three source splits at `/bank/medmcqa`. Students can filter by subject, search by stem, topic, or source UUID, and open each original row. Exact aliases keep their own URLs and link to the representative. Sequential practice skips aliases and avoids immediately repeating a closely matched variant. Rows already present in a released Recall set are skipped in sequential source practice.

Use a local database with Recall's migrations applied and connect as its owner with the standard `PG*` variables. The loader validates the comparison and all 193,155 source records before running `COPY` and switching the active revision in one transaction. Use `--dry-run` for input validation alone. Replaying a revision adds zero rows. Pass `--expected-active` with the current catalog revision when replacing it.

```sh
python3 -B ops/load-medmcqa-catalog.py \
  --manifest /workspace/scratch/approved-source/manifest.json \
  --comparison /workspace/scratch/whole-bank-comparison
```

Local grading follows the published MedMCQA evaluator. It uses one option index from `cop` for both `single` and `multi` records. The learner sees the source key and explanation after submitting a choice. Withheld keys and keys that point to repeated option text stay unscored. Source practice has no effect on Recall grades or scheduling. [Upstream data loader](https://github.com/medmcqa/medmcqa/blob/c59ef14ca1990266c4107c7864b45a20fd93e5e0/dataset.py#L16-L25) [Upstream validation](https://github.com/medmcqa/medmcqa/blob/c59ef14ca1990266c4107c7864b45a20fd93e5e0/model.py#L109-L116)

To switch back, run `SELECT source_bank.activate(previous_revision, current_revision)` as the database owner, using `NULL` for the previous revision to clear the active catalog. Open question links retain their original revision.
