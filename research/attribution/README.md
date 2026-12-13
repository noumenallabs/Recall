# Attribution

One licence report per dataset, written by `npm run research:import` into the private store as `license:<dataset>` and copied here by hand when a decision is made. The same run writes a second report, `dedup:<dataset>`, about near copies among the records.

A report holds counts and labels only: how many records, which origin each split claims, the licence labels seen and where, and what the importer decided. It never holds a question, an explanation or an image.

## Decisions the importer can make

This is the rights table in `docs/01_POLICY.md`, section 1, applied to the registry rows that stand behind a dataset.

| Registry says | Stored in the private store | Exported to the review gate | Shown to a student |
| --- | --- | --- | --- |
| no row in `data/sources.csv` | no | no | no |
| phase or rights `excluded`, or use `exclude` | no | no | no |
| rights `unverified` or `link_only` | no | no | no |
| use `eval-only` | yes, for evaluation only | no | no |
| rights `private_processing` | yes | no | no |
| rights `redistributable` | yes | yes, with attribution | yes |

- The decision comes from `data/sources.csv`, which only the owner changes. The importer never promotes a source by itself.
- When several rows stand behind one dataset, the least that any of them allows is what applies.
- `eval-only` is the one case in which unverified rights still allow a private copy: evaluation needs the records, and the policy names this use for MedMCQA. They never leave the store.
- Nothing is exported in this round. An exporter, when one is written, has to ask the registry again at that time, because the owner may have changed a status since the dataset was imported.

Where this stands today:

| Dataset | Decision | Why |
| --- | --- | --- |
| `medmcqa` | eval-only | S065, S066, S067. Has a reader. |
| `pubmedqa` | eval-only | S070. No reader yet. |
| `openstax`, `medqa` | refused | S039 and S069 are `unverified`: no raw copy until the owner sets `private_processing` or `redistributable`, with evidence. |
| the other six | refused | no row in `data/sources.csv`. |

## The near-copies report

`dedup:<dataset>` counts pairs of records whose stems are near copies of each other. A pair is worth reading when the two records offer the same options and still name different answers: that is one question keyed two ways. Those come first in the list. A pair never holds a question; it names its two records by fingerprint.

| Kind | What it is | Found |
| --- | --- | --- |
| same-words | the same words in another order, or with other punctuation | always |
| one-word | one word changed, added or removed, in a stem of 12 words or more | always |
| one-number | the same, where the word is a number | always |
| close-hash | stems whose word-picture differs in few bits | unless the search reaches its budget, which the report then says |

- Sibling questions differ in a number far more often than copies do, so `one-number` is counted apart from `one-word`.
- A stem under 12 words that differs in one word is another short question, not a copy with a slip in it, so it is not a pair.
- Pairs are reported and never chained into groups. On two hundred thousand templated questions, chaining joined every record into one group.
- Nothing is dropped or changed by the report. A near pair may be one question copied twice with a wrong key, or two questions that differ in the one word that changes the answer. A person reads.

The same text stored twice with different answers is a separate count, `exact_conflicts`, and is certain.

## Reports

- [`medmcqa.md`](medmcqa.md): imported on 2026-12-13 (`186,960` distinct records stored as `eval-only`; `6,150` answerless `test.json` items left out; `2` exact conflicts and `7,869` same-option near-copy conflicts flagged in `dedup:medmcqa`). Its GitHub repository shows an MIT licence and its Hugging Face dataset shows Apache 2.0, while its items come from mock tests and from AIIMS PG and NEET PG papers. The label on the dataset does not clear the underlying items, so it stays `eval-only`.
