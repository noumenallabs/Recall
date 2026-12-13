# Research

Registries and notes that inform Recall's design. This folder holds **metadata and our own words only**. Nothing captured from another product is committed.

## What is committed and what is not

| | Where | Committed |
| --- | --- | --- |
| Registries, taxonomy, paraphrased themes, journey notes | `research/` | yes |
| Captures: page text, UI trees, screenshots, Reddit post text | `.research/` (private store on your machine) | never |
| Datasets you download by hand | `data/raw/` | never |

Both private folders are in `.gitignore`, and `npm run research:check` fails if that changes. Nothing captured is shipped, used as a Recall asset, shown to a student or written to the question bank.

## Rules of access

These are the owner decisions of 12 December 2026, recorded in `docs/01_POLICY.md` section 1. They amend the earlier rule that Reddit and Quora are manual reading only.

| Source | Allowed | Never |
| --- | --- | --- |
| Reddit | the official API through a script app, at most 60 requests a minute | crawling the site (its `robots.txt` disallows all crawling); storing an author name |
| Competitor Android apps | on a device you control, with apps installed through normal sign-up | bypassing a login, a payment, screenshot protection or a private API |
| Store listings | Apple's lookup and review feeds; Play detail pages at a polite rate | Play search or Play reviews |
| Public websites | inside `robots.txt` and the server's own answers | working around a block; a blocked host becomes manual-only |
| YouTube | a link or an embed | transcript or video capture |
| Quora | reading by hand | any automated collection |

Every host has one row in `source-registry/hosts.csv`, and a pipeline refuses any host whose decision is not `allowed`. A block or a disallow always moves a host to `manual-only`. Moving a host to `allowed` needs an explicit `--allow` on `npm run research:access`, and that is the owner's call.

## Files

| File | Holds |
| --- | --- |
| `source-registry/products.csv` | one row per product: store IDs, website, the priority and topics from the blueprint, and its row in `data/sources.csv` |
| `source-registry/hosts.csv` | one access decision per host |
| `source-registry/reddit-targets.csv` | the communities, threads and searches the collector may read |
| `source-registry/datasets.csv` | the datasets in the inventory, with the origin and the licence labels seen so far |
| `feature-matrix/taxonomy.json` | features grouped by category; every capture is tagged with one of these IDs |
| `feature-matrix/matrix.csv` | whether each product names each feature, with a link and the date checked |
| `student-feedback/themes.csv` | what students complain about, in our words, with a link |
| `user-journeys/` | notes on a flow from first open to a finished action |
| `attribution/` | licence reports per dataset: counts and labels only |
| `store-listings/summary.csv` | per product: store rating, rating count, version, release dates, price, app size, and how many reviews in the sample gave 1 or 2 stars. No review text |
| `screens/app-store-screens.md` | what each app's official App Store screenshots show, cross-app patterns, and what Recall could borrow. No images |
| `captures/index.csv` | one row per captured screen: product, source, feature tag, public address and its `store:` hash. No page text or titles |

## How the feature matrix was encoded

`matrix.csv` is a conversion of `docs/COMPETITOR-TEARDOWN.md` (checked 11 December 2026) and `docs/COMPETITOR-WORKFLOWS.md` (checked 6 December 2026). It is a record of what public pages name, not a hands-on test.

- `yes`: the page names the feature. `partial`: the page qualifies it (limited, premium only, a trial). `no`: the page says none. `not-mentioned`: the page did not mention it, which is **not** the same as absent.
- `source_url` is the product's main page from the teardown's source list, not a citation for each cell.
- `evidence` is `official-page`, `store-listing`, `comparison-post` or `code`. A comparison post is written by a competing app, so its claims are leads and not facts. `code` is used only for Recall's own row.
- The teardown groups Oncourse AI, NEETPGAI and AMBOSS in one column. A cell with no product named is recorded for all three.
- Later captures may contradict a row. The capture wins, and the row is corrected with its date.

Themes come from small review samples. Treat them as themes, not frequencies.

## Capture references

A committed note refers to a capture only as `store:` followed by its 64-character SHA-256 hash, for example in a journey note. A path into a private folder is never committed.

## Commands

The collectors, `/atlas` and their tests live in the research worktree and are not on `main` yet; these commands run there.

| Command | Does |
| --- | --- |
| `npm run research:check` | validates this folder; runs in CI |
| `npm run research:access` | fetches `robots.txt` per host with our user agent and prints a table |
| `npm run research:stores` | reads Apple and Play listings into the private store |
| `npm run research:crawl` | captures public pages of one product |
| `npm run research:explorer` | records screens of an Android app on a connected device |
| `npm run research:reddit` | collects the listed targets through the official API |
| `npm run research:import` | maps a downloaded dataset into the private store and reports its licence decision |
| `npm run atlas` | serves Recall locally with the atlas at `/atlas` |

Each command accepts `--dry-run`, which sends nothing and writes nothing. See `pipelines/README.md` for the options.

## Scope

NEET-PG and INI-CET only. NEET-UG material (NTA, NCERT) is listed in the inventory for completeness and is out of research scope.
