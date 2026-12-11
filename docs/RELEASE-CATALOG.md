# Content release exceptions and concept labels

## Draft counts are not learner availability

The import dry run counts drafts and explicitly reports question release flags. Editorial/clinical holds and duplicates are excluded before draft import. Doubtful/multiple keys, source-stage clinical-gate overrides, and referenced images without learner delivery may be ingested for review, but an approval or rights attestation alone cannot publish them.

- `key_doubtful`, `multi_key`, `chatgpt_clinical_gate`: pending **exact-version** clinician approval and separate lead/admin resolution with evidence. One resolution never applies to a replacement version, another flag, or another question. AI reviewers do not receive unresolved versions; a prior AI-only approval is not a clinician review.
- `image_ref`, `held_clinical`, `held_editorial`, `duplicate`, malformed flags: no override on that version. A missing-image question needs a newly reviewed standalone replacement or a supported, rights-cleared media delivery path. An evidence URL alone does not deliver the referenced figure.
- Every newly selected version still requires an independent rights attestation, approval, current ownership by the item, normal purpose and a valid release. Clinician approval is not rights clearance. A repo license, when selected by the owner, should be scoped separately from question and media rights.

The migration leaves the current release untouched. Before next release, a verified lead should inspect `ops/assert_release_dispositions.sql` and run:

```sh
node ops/lead-release.mjs holds --db "$OWNER_URL" --lead "$LEAD_UUID"
node ops/lead-release.mjs resolve --db "$OWNER_URL" --lead "$LEAD_UUID" \
  --version "$VERSION_UUID" --flag key_doubtful --evidence "<record of this exact version’s clinician resolution>"
node ops/lead-release.mjs release --db "$OWNER_URL" --lead "$LEAD_UUID" --dry-run
```

Use the exact confirmation phrase to proceed. Where there are held active versions, a normal `RELEASE N` cannot silently drop them: review the affected versions and explicitly confirm `RELEASE N; DROP M HELD` or stop. Continuing to carry an unresolved version in a new release is refused by the database; a verified operator can quarantine a verified concern via the existing workflow, subject to release approval. The separate `rights` workflow and named operator authorization are still required. No migration in this change resolves a question or changes active membership.

## Public labels versus study availability

`data/content/normalized/policy/public-concept-labels.json` allowlists and locks the **exact name-only bytes** accepted for public delivery. Its initial 2,297 rows match the previously public file byte-for-byte. It is not an approval of the 5,466 underlying concepts or any questions. Adding/editing normalized drafts does not publish their labels.

The build projects only the ID, title, subject, and aliases. Approved output has a content-addressed URL, one-year immutable cache, and no learner/session/content data. The legacy stable URL redirects with no-store. Any approved change should include a reviewed ID list, the digest printed by `npm run concepts:index -- --candidate`, and regenerated outputs via `npm run concepts:index`. CI compares exact bytes, manifest, and approved digest, not a hard-coded historical item count.

On the mock-trap form, students can also find names from the current released question catalog, including concepts not approved for the public taxonomy. The bounded search returns names and IDs only, never draft items or keys, and uses private, no-store responses. The public taxonomy remains available for searching/logging labels only; it never promises practice content.

Optional standalone microbenchmark: `CONCEPT_SEARCH_BENCH=1 node --test tests/concept-search.test.mjs`. Its machine-local timing is not a production performance metric.
