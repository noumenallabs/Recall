# Policy (v3)

These rules apply to every task. If a task conflicts with a rule, the rule wins and the conflict goes into `PROJECT_STATE.md` as a blocker.

## 1. Content rights

**Core distinction.** Being able to see a page doesn't grant the right to copy, store, train on, or redistribute it. Robots.txt permission is not a license. Unknown rights are treated as link-only.

**What we can always do.** Write original explanations and questions informed by sources, and cite them. Facts aren't owned; expression is. Quote only where the exact wording matters (a guideline threshold, a statutory phrase): short, attributed, and rare.

**Rights status per source** (column in `sources.csv`, mirrored in the `source_permissions` table):

| Status                 | Read and cite | Store raw copy | Process with AI | Show to students                        |
| ---------------------- | ------------- | -------------- | --------------- | --------------------------------------- |
| `unverified` (default) | yes           | no             | no              | link only                               |
| `link_only`            | yes           | no             | no              | link only                               |
| `private_processing`   | yes           | yes            | yes             | no                                      |
| `redistributable`      | yes           | yes            | yes             | yes, with attribution and license terms |
| `excluded`             | no            | no             | no              | no                                      |

The founder or medical lead changes a status, with evidence (license URL, permission email) stored in `source_permissions`. The agent may propose a change but not make it.

**Excluded outright:**

- **NEET PG and INI-CET recall or memory-based questions, from any provider.** NBEMS publicly warned candidates, faculty and coaching institutes that compiling or circulating recalls of the August 2026 paper breaches the exam NDA (`sources.csv` S223).
- **Coaching content:** question banks, notes, rapid-revision PDFs, videos, answer keys, or anything derived from them, including student uploads of such material into shared content.
- Leaked, pirated, or login-gated material. Private groups.
- BlueLink (explicit generative-AI restriction).

**Special cases:**

- **MedMCQA (S222)** may be shown to students (owner decision, 2026-12-17), but only in original wording. Its questions come from coaching mock series and past AIIMS PG / NEET PG papers, and its MIT and Apache notices cover the dataset release, not those questions. So each question is rewritten in original words and every option explained before review; the gate holds any MedMCQA version without the `reworded` flag or with an empty explanation. Exam-labelled questions are held, and the NEET PG dev split stays in `question_reserve.past_exam_questions`, which students never see. Every question is AI-checked, not doctor-verified. See [MedMCQA intake](MEDMCQA.md).
- **Indian government documents** (ICMR, MoHFW, NCDC, NMC, NBEMS) carry government copyright. Summarize in original words and cite; reproduce tables or figures only with permission.
- **WHO, MedEdPORTAL, Radiopaedia and similar** often use non-commercial (NC) or no-derivatives (ND) licenses. For a commercial product, treat those as link-only unless a specific asset says otherwise.
- **Images** require an asset-level license that allows commercial use and modification, or must be original illustrations labeled as such. Never present a generated image as a clinical photo, slide or scan.
- **Anki decks** are private to the student who imports them. Never pool imported cards into shared content.

**Collection.** Use APIs and official exports first. Respect robots.txt, rate limits and terms of service. No proxies, CAPTCHA solving, credential sharing or anti-bot evasion. Reddit and Quora are manual reading only: store the link plus paraphrased notes, never a copied corpus. YouTube is link or embed only; no transcript extraction without creator permission.

**Takedown.** If a rights holder objects, unpublish the affected items immediately (quarantine flag), log it, and notify the founder.

## 2. Medical safety

- Education only. No patient-specific diagnosis or treatment features. A visible disclaimer is shown on content pages.
- Nothing is shown as authoritative or scored unless it passes the review gate in `03_MEDICAL_REVIEW.md`.
- The pilot excludes drug doses and emergency management protocols.
- Where current guidance differs from a historical exam convention, show both, labeled, with dates. Don't silently pick one.
- Every correction propagates: if a claim or source changes, every dependent note, question and card is flagged for re-review.
- Student issue reports on scored items are triaged within 48 hours by a reviewer, never closed by the agent.

## 3. AI use

- Model output is a **draft**. Every draft stores the model ID, prompt version, and sources consulted.
- AI pre-checks flag issues for reviewers. An AI agreeing with a key never counts as a review.
- Students never see unreviewed model output. Any future tutor feature answers only from published content, cites it, and abstains otherwise.
- No student personal data, notes or attempt history goes to a third-party model API without explicit opt-in consent. Strip identifiers first, and use provider settings that disable training on inputs.

## 4. Student data

India's DPDP Rules were notified on 13 November 2025. Most substantive obligations (privacy notices, security safeguards, breach reporting) apply from May 2027 (`sources.csv` S224). Build compliant from day one so there's nothing to retrofit.

- **Collect only:** email, exam target, study preferences, attempts, confidence, schedule state, issue reports, and optional external-miss notes.
- **Never collect:** rank cards, college ID numbers, phone numbers unless needed for login, health information, contacts.
- Consent is purpose-specific and shown in plain language. Separate consent covers pilot research data and any AI processing of personal data.
- Users can export and delete their data from settings. Deletion cascades except for anonymized aggregate item statistics.
- Host in an India region where the provider offers one.
- Keep a written breach-response runbook and a grievance contact.
- Pilot participants sign a consent form (template in `05_FOUNDER_TASKS.md`), can withdraw at any time, and no public claims are made from pilot data.

## 5. Security

- Row-level security on every table. Least-privilege roles. The agent's role cannot approve, publish, or read planted-error records.
- Secrets live in the platform's secret store, never in the repo or logs.
- Render content as sanitized Markdown, with no raw HTML from content records.
- Fetchers use domain allowlists, size limits, timeouts and SSRF protection, and never execute fetched code.
- Backups are on, and a restore is drilled to staging before the pilot starts.

## 6. Honesty

- Statuses are `planned`, `drafted`, `in_review`, `approved`, `published`, `deployed`. Never report one as another.
- Every metric shows its denominator. No rank predictions, no "readiness %" without a definition, no "AI-verified" labels for students.
- If something is unknown, say "unknown."
