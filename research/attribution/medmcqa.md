# MedMCQA attribution and deduplication report

Copied from the private store reports `license:medmcqa` and `dedup:medmcqa` written on `2026-12-13T13:40:35Z` by `pipelines/dataset-importer/import.mjs`. Counts and labels only; no questions, options, or explanations are included.

## Decision

- **Dataset:** `medmcqa` (MedMCQA)
- **Decision:** `eval-only`
- **Reason:** `S065, S066, S067: use eval-only; never exported, never shown`
- **Exported:** No. Records remain solely in the private store for evaluation.

## Registry rows standing behind this dataset

| Source ID | Name | Intended use | Rights status | Phase |
| --- | --- | --- | --- | --- |
| `S065` | MedMCQA original repository | `eval-only` | `unverified` | `pilot` |
| `S066` | MedMCQA dataset | `eval-only` | `unverified` | `pilot` |
| `S067` | MedMCQA research paper | `eval-only` | `unverified` | `pilot` |

## Licence labels and claimed origins

- **Labels seen:** `MIT` on GitHub (`https://github.com/medmcqa/medmcqa`), `Apache-2.0` on Hugging Face.
- **Origin note:** Mock and online test series (`train`), AIIMS PG papers (`test`), NEET PG papers (`dev`). Because the repository/dataset-card licences do not clear the underlying coaching and exam items, MedMCQA remains `eval-only` under `docs/01_POLICY.md`.

## Record counts and splits

- **Files read:** `dev.json` (`4,183` items, `2,594,517` bytes), `test.json` (`6,150` items, `1,800,237` bytes), `train.json` (`182,822` items, `147,216,696` bytes)
- **Total items read:** `193,155`
- **Distinct records stored:** `186,960`
- **Exact repeats skipped:** `45`
- **Unrecognised / left out:** `6,150` (all from `test.json`, where `cop` is omitted and no answer key is provided)

| Split | Origin claimed | Distinct records stored |
| --- | --- | --- |
| `dev` | NEET PG papers | `4,183` |
| `train` | Mock and online test series | `182,777` |

## Deduplication summary (`dedup:medmcqa`)

- **Exact repeats naming a different answer (`exact_conflicts`):** `2`
- **Picture search (`simhash`):** `300,000,126` comparisons (`truncated: true`, stopped at the 300M comparison budget; `0` skipped keys)
- **Pairs held for review in the private store:** `248,613` (`2,000` top pairs named by fingerprint in `dedup:medmcqa`)

| Kind | Near pairs | Differing answers | Same options & differing answers |
| --- | --- | --- | --- |
| `same-words` | `42,116` | `11,480` | `5,470` |
| `one-word` | `6,354` | `1,779` | `1,052` |
| `one-number` | `143` | `46` | `27` |
| `close-hash` | `239,434` (incomplete) | `235,055` | `1,320` |

Total pairs offering the same options with different answers: `7,869`.
