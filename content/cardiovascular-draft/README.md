# Cardiovascular foundations: private authoring batch

This draft is original educational prose and single-best-answer items based on reference facts checked on 2026-12-06. NHLBI, OpenStax, American Heart Association, and named research or review articles are linked at item level. No reproduced media, coaching material, recalled paper items, dosing, diagnosis cutoffs, or treatment pathways. Access to a source does not clear reproduction rights. These early concepts are not an approved curriculum and questions proposed for assessment should not become reusable holdouts until a lead signs off.

- `node content/cardiovascular-draft/export.mjs <output-dir>` regenerates the Markdown review packet, JSON content draft, and hash manifest.
- `npm run test:draft-native` tests a disposable local PostgreSQL queue: 40 versioned drafts are visible to the fictional reviewer role; 0 reviews and 0 published items. The agent cannot read the reviewer queue and even a lead role cannot publish unapproved versions.
- `npm run test:e2e:draft` uses the disposable browser staging harness and local SMTP. It verifies rendering/citations without clicking Approval. Run the production build first and set `PG_BINDIR` and `CHROMIUM_PATH` if required.
- Do not import this batch into a real reviewer queue until its scope is authorized. The test database is destroyed afterwards. The JSON evidence supports later authorized review/import; it carries no approval state.

## Reviewer decision sheet

Per item: record Correct / Needs changes / Reject for the exact version; confirm correctness and single best answer, suitability for NEET PG/INI-CET, currentness and limits of references, quality of each distractor, and potential close copying. Send unresolved cases to medical lead. Do not count a model or a passing software test as either independent medical approval. Next draft groups can be expanded after initial reviewer feedback and approved competency mapping.
