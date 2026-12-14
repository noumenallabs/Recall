# MedMCQA merge plan

Status: plan, not built. Written 14 December 2026.

## Summary

Scripts handle all of MedMCQA's roughly 194,000 rows (about 183k train, 4.2k dev and 6.2k test; the counts get confirmed at intake). They narrow it down to a ranked set of distinct, deduplicated, concept-mapped clusters. The LLM only sees the grey cases and the final writing, in batches, and a validator and a sampled human audit check every batch.

**Principles**

- **Scripts decide wherever a rule can decide.** The LLM judges only what rules can't settle, and a script checks every LLM output.
- **Every row is accounted for.** Each source row ends in exactly one terminal state with a reason code, so nothing is silently dropped.
- **Everything can be re-run.** Inputs are frozen by checksum. Each stage reads the previous stage's output and writes a new folder. Runs are keyed by content hash, so a crash resumes instead of starting over.
- **Measure, then trust.** No threshold or LLM verdict is used at scale until it has been scored against a hand-labelled gold set.
- **Nothing reaches students without the existing review gate.** All output lands as drafts.

**The rights fork.** Recall's policy (`docs/01_POLICY.md`, `data/sources.csv` S065 and S222) marks MedMCQA as eval-only. Its items come from coaching mock tests and AIIMS and NEET PG papers, and the dataset license doesn't clear them. Stages 0 to 7 are the same either way. Stage 8 forks:

- **Lane A, the default:** write original questions for the gaps MedMCQA reveals. No MedMCQA wording, keys or explanations reach students.
- **Lane B:** rewrite and import MedMCQA items. This opens only once written permission is recorded in `sources.csv` and the policy is changed. No code path reaches Lane B until that record exists.

## Pipeline

There are eleven stages. Stages 0 to 7 and 9 are scripts, stage 8 is the only one that calls an LLM, and stage 10 is human review. Every stage writes `rows.jsonl` (one line per source row, carrying its state), `report.json` (counts by reason code) and a manifest of input and output hashes.

Scripts run 9 of the 11 stages; the LLM touches only stage 8.

```mermaid
flowchart LR
  S0[0 Rights gate] --> S1[1 Freeze + checksums] --> S2[2 Normalise] --> S3[3 Flag + drop] --> S4[4 Dedupe within MedMCQA]
  S4 --> S5[5 Dedupe vs Recall] --> S6[6 Key confidence] --> S7[7 Concepts + budget] --> S8[[8 LLM batches J1-J4]] --> S9[9 Validate + dedupe again] --> S10([10 Human review, drafts, gate])
```

Everything before stage 8 shrinks the work the LLM sees; stage 9 re-checks everything it produced.

0. **Rights gate (script + owner record).** The run reads `sources.csv` and refuses to start unless private processing is recorded. Lane B also needs a `redistributable` or `adapt-with-permission` status. PR 68's manifest check already does the first half.
1. **Freeze.** Download one pinned revision of `openlifescienceai/medmcqa`, then record the sha256 and row count for each split. Check the key convention (`cop` 0-based or 1-based) against 20 hand-checked rows. Give each row a stable ID, `split:line:id`.
2. **Normalise.** Keep the raw text and add a canonical form: Unicode NFC, collapsed whitespace, straight quotes, decoded HTML entities, and option prefixes like "a)" or "1." stripped. Units, Greek letters (alpha or α) and common abbreviations go through a dictionary. Typos are flagged, never auto-fixed.
3. **Classify and flag.** Regex and rule checks tag each row's format and risks (the list is under Edge cases). Rows that can never become good items are dropped with a reason here: an empty stem, fewer than 4 options, or an image the text depends on.
4. **Dedupe within MedMCQA.** Collapse MedMCQA's own repeats into clusters (see Duplicate detection). Each cluster gets a representative, a size (how often it's examined) and a key vote.
5. **Dedupe against Recall.** Match each cluster against Recall's 41,067 source rows, held ones included. It ends up `covered`, `novel` or `grey`.
6. **Score the key.** Rows and clusters get a key confidence score from deterministic signals: agreement within the cluster, agreement with a reviewed Recall twin, the choice type, absolute options ("all of the above") and date-sensitive wording.
7. **Map to concepts and set the budget.** Assign each novel or grey cluster to a Recall concept using the aliases in `concepts.json` (5,466 concepts) plus a subject and topic alias table. Unmapped clusters become new-topic candidates, which PR 68's writing queue already produces. Each concept gets a budget for how many new items it needs.
8. **LLM batches.** Judge the grey pairs, extract the tested fact, write or rewrite the item, then verify the key blind (see LLM batches).
9. **Validate (script).** Check the schema, run a lexical similarity check against the source row, and dedupe again against Recall *and against everything generated so far*. Failures are quarantined, never patched by hand.
10. **Review and import.** Items go in as drafts through the existing import scripts, then a sampled medical review, then the normal release gate. Each batch carries a batch ID, so it can be rolled back with one command.

## Duplicate detection

There are five layers, cheapest first. Each layer only sees what the earlier layers didn't settle, and none of them calls an LLM.

| Layer | Catches | Method | Decides alone? |
| --- | --- | --- | --- |
| L1 Exact | Identical stem and options, in any option order | sha256 of the canonical stem plus the sorted option set (ordered if the options say "a and b") | Yes |
| L2 Near-text | Typos, reworded endings, shuffled options | PR 68's prefix filter on stem shingles (Jaccard 0.60 or more), plus MinHash/LSH so it scales to 194k rows | Yes, at 0.85 or more; 0.60 to 0.85 goes to L5 |
| L3 Rare terms | Same question with different filler words | PR 68's rare-term index: two or more shared rare terms, scored by inverse frequency | No, it only produces candidates |
| L4 Meaning | Paraphrases, and the same fact asked another way | A local sentence-embedding model run on CPU (a biomedical one, not an API), with the 10 nearest neighbours by cosine | Only at the extremes (see thresholds) |
| L5 Fact signature | "Drug of choice for X" asked five different ways | Key: normalised correct-answer text + the 3 rarest stem terms + the question type (drug of choice, investigation of choice, most common, not true) | Settles candidate pairs when all three match |

**Thresholds come from data, not guesses.** Before the full run, hand-label a gold set of 600 pairs drawn from every score band. Use three labels: `same item`, `same fact` and `different`. Then pick each cut-off so that auto-`covered` is at least 98% precise. A missed duplicate costs a student a repeat question; a wrongly dropped novel item only costs coverage. Everything between the two cut-offs goes to the LLM judge as `grey`.

**Clusters without chaining.** Union-find on pair links makes chains: A matches B, B matches C, so A and C get merged even though they differ. Instead, build clusters around a centre. Every member has to match the cluster's representative directly, and a cluster whose members spread too far apart is split and logged.

**What a cluster keeps:** every member reference, its size (how often it's examined), the key vote within the cluster, and any key conflict. A conflict is a strong sign of a wrong source key.

**Three dedup passes, not one.** The first pass dedupes MedMCQA against itself (stage 4). The second dedupes the clusters against Recall (stage 5). The third dedupes every generated item against Recall *and against all items generated earlier in the run* (stage 9), because the LLM will write near-identical questions for neighbouring concepts.

## LLM batches

The LLM does four narrow jobs. Each has a fixed JSON contract, and a script validates every output before the next job reads it.

| Job | Input | Output | Runs on |
| --- | --- | --- | --- |
| J1 Judge | A grey pair: two stems, options and keys | `same_item`, `same_fact`, `related` or `different`, plus confidence and a one-line reason | Grey pairs only |
| J2 Extract | One cluster representative | The tested fact in 25 words or fewer, in neutral words; question type; concept ID; date-sensitivity flag | Novel clusters within budget |
| J3 Write | The fact from J2, the concept card, the exam style and an allowlist of citable sources. **Never the source row.** | A full item: vignette stem, 4 options, key, a rationale for every option, citation, concept ID | Each J2 fact |
| J4 Verify | The J3 item without its key | An independent answer, whether there's one best answer, and problems found | Every J3 item |

**Clean-room writing.** J2 reads the source and J3 never does, so no MedMCQA wording can leak into Lane A output. Stage 9 still checks: any item sharing a 6-word run, or with stem-shingle Jaccard of 0.25 or more against its source, is rejected.

**Batch mechanics**

- Use the provider's batch API (about half price, asynchronous) with prompt caching on the fixed instructions and concept cards. Temperature is 0, and the output is schema-constrained.
- A batch holds 200 requests, grouped by subject, so one concept card is cached across many requests.
- Each request's ID is `hash(input + prompt version + model ID)`. Re-running skips finished work, and changing a prompt re-runs only what it affects.
- Malformed output gets one retry, then goes to quarantine with the raw response kept.
- **Canaries:** 5% of every batch is gold-set items with known answers. If canary accuracy falls below its bar (95% for J1, 98% for J4), the whole batch is void. This catches model drift and prompt regressions.
- Pin the model ID and record it per item. A new model version means re-scoring on the gold set before use.

**When J4 disagrees with J3.** It goes to a human. It never goes back to the writer to "try again" until the two agree, because that trains the pipeline to agree with itself.

**Lane B only (after rights clearance):** J3 becomes a rewrite with the source row as input. The key comes from J4 plus the cluster vote, never from MedMCQA's `cop` alone. The `exp` field is never used as output text.

## Edge cases

Stage 3 tags every row with these flags. A row can carry several, and each flag decides how the row is handled.

| Case | How a script detects it | Handling |
| --- | --- | --- |
| Image or figure needed | "shown", "image", "X-ray", "identify the", "figure" in the stem; the options alone can't answer it | Drop it (`image_missing`). Log the topic as a gap for original image items. |
| Multi-answer keyed as single | `choice_type = multi`; "all are true", "which are correct" | Never trust the key. Keep it as a signal only and send it to J2 as a fact, not an item. |
| Missing or invalid key | `cop` missing or out of range; the whole test split (keys aren't public) | Signal only. Use it for dedup and topic counts, never as an answer. |
| Absolute or positional options | "all of the above", "none", "both a and b", "a and c" | Signal only. J3 must not write these (checked by the validator). |
| Negative stems | "except", "not true", "false", "least likely" | Keep. Flip the question type in the L5 signature so it doesn't match the positive version. |
| Flattened tables, match-the-following | "a-1 b-2" patterns, "Column I", repeated letter-number pairs | Signal only. Original items can use a real table. |
| Assertion-reason | "Assertion", "Reason", "A and R" | Signal only. |
| Date-sensitive or outdated | "latest", "recent", "new guidelines", "drug of choice", a year, a named programme or schedule | Set `date_sensitive`. J3 must cite a current source dated after 2023; J4 checks again. |
| Withdrawn drugs, renamed things | Dictionary: withdrawn drugs, old disease names, renamed programmes and staging systems | Flag for review. Never write an item that treats it as current. |
| Recall-paper provenance | "AIIMS Nov 2018", "NEET PG 2019" in the text; the dev split overall | Tag `exam_recall`. Lane B can never import these (NBEMS NDA warning, `sources.csv` S223). |
| Duplicate or empty options | Canonical option set has fewer than 4 unique options | Drop (`bad_options`). |
| Very short or truncated stem | Fewer than 4 words, or ends mid-sentence | Signal only. |
| Calculations | Numbers in the stem and numeric options | Keep. The validator re-computes numeric keys where a formula is known; otherwise J4 decides. |
| Hinglish, regional terms, brand names | Words not found in an English-plus-medical vocabulary; a brand-to-generic dictionary | Normalise brands to generics for matching. Flag the rest. |
| Copied textbook explanation (`exp`) | Always present | Never used in output. Only J1 may see it, as a hint, and only in Lane A. |

## Worst cases

| Scenario | Prevention | Recovery |
| --- | --- | --- |
| A wrong key reaches students | The key needs J3 and J4 to agree, any cluster vote to agree, and a medical sample to pass. Batches are accepted on sample error rate. | Batch ID rollback pulls every item from that batch; the student-facing report-error flow flags the rest. |
| Copyright or takedown claim | Lane A is clean-room and the n-gram check is enforced in code. Lane B is locked behind a rights record. Provenance is stored per item. | Pull by source tag in one query, with an audit trail showing that no source text was used. |
| Duplicate flood (the bank fills with near-twins) | Three dedup passes, including generated-against-generated, and a per-concept budget cap. | Rerun stage 9 dedup on the live bank and retire the extra twins. |
| Hallucinated citations | Citations must come from the allowlist in `sources.csv`. The URL or title is checked by script, and J4 checks the claim against it. | Items with failed citations go back to quarantine. |
| Model drift mid-run | Pinned model, canaries in every batch, model ID stored per item. | Void the affected batches and re-run them; the hash IDs keep it cheap. |
| Wrong concept mapping skews the budget | Mapping confidence is recorded; low-confidence mappings go to J2, which proposes the concept; a 2% sample is audited. | Rebuild the budget from the ledger; no items are lost. |
| Crash or partial run | Each stage writes to a new folder and publishes it only on success (PR 68 already does this). | Resume from the last finished stage. |
| Cost blowout | Dry-run cost estimate before every LLM stage, a hard spending cap per run, and the pilot measures the real cost per item. | The run stops at the cap; finished work is kept. |
| Reviewers become the bottleneck | Sample-based acceptance instead of 100% review, with the risk score deciding who sees what. | Slow the release pace, not the review bar. |

## Rollout

Build everything, prove it on one subject, then scale subject by subject. Each phase has a gate, and a failed gate stops the run.

1. **Build the scripts (stages 0 to 7 and 9).** Extend PR 68's tooling rather than replacing it.
   - Gate: unit tests per stage, and every source row accounted for in exactly one terminal state.
2. **Gold set.** 600 hand-labelled pairs and 300 items with a verified key, across all 19 subjects.
   - Gate: the dedup thresholds reach 98% precision for `covered`, measured on the gold set.
3. **Pilot on one subject (Pharmacology: large, date-sensitive, clear facts).** Run the whole pipeline, through to drafts.
   - Gate: J4 agrees with J3 on 95% or more; the medical sample error rate is 2% or less; generated-to-generated duplicates are under 1%; the real cost per accepted item is recorded.
4. **Scale by subject, 2 or 3 at a time.** Same gates per batch.
   - Gate: a batch with a sample error rate above 2% is rejected whole and goes back to stage 8 with notes.
5. **Release.** Drafts that passed review go through the normal release gate in tranches, so the live bank doesn't change all at once.

**LLM cost per run.** Estimate it before every stage from the counts the scripts produce:

```latex
\text{cost} \approx N_{grey}\,c_{J1} + N_{budget}\,(c_{J2} + c_{J3} + c_{J4}) \times (1 + r_{retry} + r_{canary})
```

Here `N_grey` is the number of grey pairs after stage 5, `N_budget` is the number of items the concept budgets ask for, and each `c` is the batch-priced cost of one call measured in the pilot. Every other stage costs only CPU time. PR 68 compared 41,067 rows in 11.8 seconds, so stages 1 to 7 should take minutes, not hours.

**Open decisions for Hemanth**

- [ ] Lane A only, or start the permission process for Lane B as well?
- [ ] The target number of questions per concept (PR 68 defaults to 5).
- [ ] Who labels the gold set, and who does the medical sampling?
- [ ] Which model and spending cap to use for the pilot.
