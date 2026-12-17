# MedMCQA: Claude final-pass handoff

## Decision

Move **84,535** unflagged MedMCQA candidates into a **private** final review. Park **32,725** from this review cohort. This is a content-free PR: no question text, answer keys, record-level verdicts, or dataset archive belong in the public repository. Do not merge this as a learner import.

## What was done

1. **Intake and format conversion.** Built the deterministic importer in [PR #79](https://github.com/noumenallabs/Recall/pull/79). It maps source records to Recall’s format without rewriting stems or choices and preserves the answer mapping where there is a usable key. Source ID S222 keeps MedMCQA separable; the default is off. Tested that disabling the source leaves the original Recall snapshot unchanged.
2. **Private duplicate comparison.** Compared across subjects, within the incoming source and against the existing Recall bank. Exact matching and text retrieval surfaced candidates; reviewed equivalent items were suppressed, while answer conflicts and ambiguous matches were held rather than silently deleted. The separate private import staging snapshot accounted for 193,155 source records: 24,546 verified suppressions, 168,609 retained and 41,067 unmodified Recall records (209,676 combined). Retained did not mean clinically verified or guaranteed unique. Do not use that snapshot’s totals as the denominator for the answer-key review.
3. **Blind answering.** The later v3 review cohort comprised 158,027 records: 117,260 MedMCQA and 40,767 Recall. Astra 6.3 Medium reviewers answered from stems and options without seeing supplied keys. Four malformed records were held before inference. Answers, abstentions, flags and confidence were reconciled by unique question ID before scoring.
4. **Independent retries.** Three blind reviewers retried each of 5,160 medium/low-confidence disagreements (15,480 verdicts, both sources). We advanced reproduced alternative answers, rather than treating every disagreement as a key error.
5. **Key-visible triage.** The final AI pass reviewed 29,330 rows across both sources: high-confidence disagreements, reproduced lower-confidence disagreements, eligible abstentions and matches with flags. It distinguished likely wrong key, broken question, multiple defensible options, inability to verify and key supported. No answer key was edited and no learner content went live.

## Exact MedMCQA review split

| First-pass outcome | Count | Disposition for this batch |
|---|---:|---|
| Key match, no flags | 84,535 | Private final review candidate |
| Key match, flagged | 14,396 | Hold |
| Disagreement | 8,931 | Hold |
| Abstention | 9,394 | Hold |
| Malformed | 4 | Hold |
| **Total** | **117,260** | **84,535 candidates; 32,725 held** |

Of the initial disagreements and abstentions, the later review supported the supplied key on 605 and raised possible key errors on 4,157. Neither group is included in this candidate list. The follow-up labels are AI findings, not medical sign-off.

## Final-pass instructions for Claude

1. Use the owner’s private v3 input snapshot and private ID roster for the 84,535. The QIDs refer to that snapshot, not production question IDs. Join by QID, never by row order. Fail on duplicate or missing IDs, wrong source, or a count other than 84,535. Freeze the input and derived roster with checksums; preserve supplied answer labels and choice order.
2. Carry over only verified duplicate decisions whose IDs and content still match the final snapshot. Report late matches and answer conflicts separately. Verify the packaged rows against their originals and test that S222 off returns only the unchanged original bank.
3. Pull a reproducible random sample from the candidate list for independent answer-quality review and duplicate auditing. Keep the two error measures separate. Check answers against current references and distinguish wrong keys, outdated facts, missing context, and wording differences that change what is being tested. Use a separate targeted sample for higher-risk categories; don’t extrapolate its error rate to the whole bank. If a pattern appears, expand review in that subset rather than sending 84,535 questions through another general AI pass.
4. Return counts for accepted, duplicates suppressed, corrections proposed, and held; include sample sizes, observed rates with uncertainty, reproducibility details, and any unresolved release gates. Report unreconciled items, not an assumed 99%. Do not change keys without verified evidence, publish source text, or deploy the import from this PR.

## Done versus pending

**Done:** deterministic intake, private deduplication, blind screening, retries and follow-up triage.  
**Pending:** independent final audit of the release candidate, any resulting fixes, clinical verification and redistribution clearance before student-facing use.
