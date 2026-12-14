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

## One-command Parquet intake

Use `ops/medmcqa-intake.py` for canonical Parquet. It checks authorization before
opening the source, verifies the checksums and row totals, converts only the needed fields
in a private temporary directory, then produces the comparison and writing queue together.
It does not copy upstream explanations, install anything into Recall, write to a database,
or offer a switch that publishes MedMCQA.

```sh
python3 -m venv /private/recall-intake-venv
/private/recall-intake-venv/bin/python -m pip install --only-binary=:all: -r ops/requirements-medmcqa.txt
/private/recall-intake-venv/bin/python -B ops/medmcqa-intake.py \
  --manifest /private/approved-snapshot/manifest.json \
  --approval /private/approved-snapshot/approval.json \
  --output-dir /private/intake-outputs/run-01 --jobs 3
```

Both input documents and all split files must live outside the checkout. The output parent
must exist; the destination must not. The private manifest uses
`schema: "recall-medmcqa-parquet/1"`, `sourceId`, the exact `revision`,
`scope: "complete"` or `"subset"`, and `splits` with `name`, local
`file`, `rows`, and lowercase `sha256`. Complete scope requires `train`,
`validation` and `test`. Train and validation use zero-based keys; test
must contain integer `-1` withheld keys. Do not feed old one-based JSONL
files to this entry point.

After verifying the underlying permission and recording it in the private source
registry, the founder or medical lead exports a scope receipt:
`schema: "recall-source-approval/1"`, `sourceId`, `revision`,
`manifestSha256` (hash of the exact manifest file), `use: "private_processing"`,
`approvedByRole: "founder"` or `"medical_lead"`, and the actual `permissionRef`.
The checkout's source status must authorize private processing as well. The receipt
is an operator attestation; the tool does not verify that an email or license grants
permission. Do not invent a reference or edit the registry solely to pass the check.
When scope is uncertain, do not supply the source.

Every external UUID must appear only once, including across splits. The private
ledger carries `stableSourceId` along with split and row position. A
`legacyRecallId` link only matches an old `MEDMCQA-<uuid>` ID present in the
supplied Recall baseline; it does not prove identical text, an existing database
record, or publication. The original Parquet hashes and converted file hashes are
accounted for separately. If any input check or subprocess fails, the final output
is not published and ordinary failures clean up the private temporary conversion.
After an abrupt machine stop, remove any abandoned `.recall-intake-*` directory from
the private output parent before retaining or sharing other files.

## Low-level JSONL comparison for pre-authorized inputs

Recall records MedMCQA as eval-only with unverified rights. Obtain permission for the intended private processing from the source and record the founder or medical lead decision before supplying external content. The tool checks the declaration and artifact integrity. The person preparing the snapshot verifies the permission and the artifact's key encoding. Student distribution requires a separate rights and policy decision. [Content policy](01_POLICY.md#L5)

Put the approved JSONL files and a private JSON manifest in the same directory. The manifest contains:

| Field | Value |
|---|---|
| `dataset` | `MedMCQA` |
| `format` | `medmcqa-jsonl` |
| `revision` | Identifier of the exact authorized dataset edition |
| `sourceId` | The registered eval-only source whose rights status permits private processing |
| `scope` | `complete` for a roster covering train, development or validation, and test. Use `subset` when only part of the bank is available or authorized. |
| `privateProcessingAuthorized` | `true` after the owner records the approval |
| `permissionRef` | An identifier for the permission evidence. Keep the actual evidence in the private source record. |
| `splits` | List of objects with `name`, relative `file`, `rows` (nonblank JSONL lines), lowercase `sha256`, and `keyBase` (`0`, `1`, or `null` for unavailable or unverified keys) |

The approval receipt is the same schema as for Parquet, scoped to this JSONL manifest.
Use the artifact's actual split names and verify its key convention against known examples. The tool expects the upstream-style columns `id`, `question`, `opa` through `opd`, `cop`, `choice_type`, `subject_name`, and `topic_name`. A scalar key on a multi-choice record cannot establish a complete answer set. Records with missing or invalid keys can help find overlaps and stay on hold.

```sh
python3 -B ops/compare-question-banks.py \
  --medmcqa-manifest /workspace/scratch/approved-source/manifest.json \
  --medmcqa-approval /workspace/scratch/approved-source/approval.json \
  --output-dir /workspace/scratch/whole-bank-comparison
```

On Linux, pass `--jobs 3` when three CPUs are available for the text-search stage. Workers share the private index and preserve the same result order.

For live membership context, optionally supply `--release-snapshot` with an authorized, read-only JSON export. It contains `releaseId` and an `items` list. Each item has `itemId` (the database item ID), `versionId`, `sha256` (the database version hash), and `kind` (`question` or `note`). Include the authored `sourceId` from `body.itemId` and the `conceptId` from `body.conceptId` when present. These join Recall source rows to release metadata and count released questions per concept. If the deployed version differs from the source row, bring the exact authorized version text into the comparison before using that match in a release decision. [Version hashing](../postgres/migrations/202612060001_gate.sql#L27)

## Review the results

- `snapshot.json` records input hashes, declared scope, matching settings, and a reproducible run ID.
- `report.json` counts rows, signals and dispositions in each bank, split, subject and known concept. Signal counts can overlap. Compare both banks' `exact_cross_bank` and `near_cross_bank` counts against their own row totals.
- `exact-families.jsonl` groups identical stems and options, with a proposed representative only when a valid key agrees and a candidate is clear of local holds. It preserves key conflicts, option permutations, and incomplete exact matches for review. A held Recall match does not count as a confirmed equivalent or as a new gap.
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

The step reads the private ledger and the exact same Recall taxonomy. It separates
confirmed exact equivalents from held records, ambiguous near-matches, uncertain
identity links, and rows the search could not adequately compare. None of those
are counted as new questions. A clean family with no retrieved overlap is a
candidate, not proof of novelty. The output files are:

- `writing-queue.jsonl`: one brief per Recall concept, ranked.
  - Concepts below `--target` reviewed questions (default 5) come first, then the most-examined.
  - `existingQuestionCount` is the count of flag-screened exact families in the source bank, not live questions. `uncoveredSourceRows` counts one representative per candidate family.
  - A concept already at the target gets a brief only when the source examines it far more often than Recall covers it: about one new question for every ten uncovered rows.
- `new-topic-candidates.jsonl`: subject and topic labels that match no concept and have at least three uncovered rows. They are candidates for a new concept, decided by a person.
- `external-dispositions.jsonl`: one decision for every external row, including holds and search limits.
- `clean-authoring-queue.jsonl`: only native concept title, ID, subject and suggested count. Give this file to authors, not the operator ledger or source.
- `RULES.txt`: the writing rules that travel with the queue.
- `summary.json`: the counts, and the comparison run ID the queue came from.

The queue holds no question text. Operators may inspect private rows only within the documented
permission. Authors work from the Recall concept and independently verified sources.
After drafting, compare again against the current bank and any authorized comparison source,
then pass original items through the normal [review gate](RELEASE-GATE.md). Never import a
raw MedMCQA draft packet. If the release baseline is missing or stale, do not report live overlap.
