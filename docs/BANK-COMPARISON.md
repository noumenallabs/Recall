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

## Turn gaps into a writing queue

MedMCQA is a source of signal, not content. Its rows show which concepts and topics get examined. They are never shown to students, and their wording and keys are never copied into Recall ([sources](../data/sources.csv): S065, S222). Many source keys are wrong or out of date, and the multi-answer records carry a single key.

After a full comparison, build the queue:

```sh
python3 -B ops/build-writing-queue.py \
  --comparison /workspace/scratch/whole-bank-comparison \
  --output-dir /workspace/scratch/writing-queue
```

The step reads `ledger.jsonl` and Recall's concepts. It counts the external rows that have no equivalent in Recall, leaving out exact copies, close variants and key conflicts. It writes these files:

- `writing-queue.jsonl`: one brief per Recall concept, ranked.
  - Concepts below `--target` reviewed questions (default 5) come first, then the most-examined.
  - Each brief has the concept, the current question count, the uncovered external row count, `suggestedNewQuestions`, up to five examined topic labels, and up to five private row references.
  - A concept already at the target gets a brief only when the source examines it far more often than Recall covers it: about one new question for every ten uncovered rows.
- `new-topic-candidates.jsonl`: subject and topic labels that match no concept and have at least three uncovered rows. They are candidates for a new concept, decided by a person.
- `RULES.txt`: the writing rules that travel with the queue.
- `summary.json`: the counts, and the comparison run ID the queue came from.

The queue holds no question text. A writer may open a referenced row in the frozen input to see what is being examined. Each new question is written from current, citable sources, with one defensible answer, a rationale for every option and its concept ID. It enters the draft bank and passes the [review gate](RELEASE-GATE.md) like any other item.
