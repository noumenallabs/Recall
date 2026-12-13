# Product brief: what the research says Recall should do next

13 December 2026. This brief is drawn from the research round of 13 December. The data behind it is in `research/`:

- the feature matrix
- the store-listing summary
- student-feedback themes
- the PrepLadder journey note
- the MedMCQA licence report

Review text, page captures, screenshots and dataset rows stay in the private store on the machine that collected them. Pricing and positioning detail is in [COMPETITOR-TEARDOWN.md](../COMPETITOR-TEARDOWN.md).

## The short version

Recall is the only product in the matrix that knows **how sure** a student was and **what they are about to forget**:

- No competitor page names a confidence rating, a forgetting forecast or a retention recheck.
- Only NEETPGAI names handling a correct guess or a confident miss.

That is the position to defend. The rest of the plan is to:

- close the cheap table-stakes gaps;
- beat the incumbents on the things students complain about: stability, clutter, device locks and "what do I do next".

## What the market looks like

Store-listing figures, taken from the Apple App Store on 13 December 2026:

| Product | Rating | Ratings | 1–2 star in recent sample |
| --- | --- | --- | --- |
| Marrow | 4.69 | 37,170 | 12 of 50 |
| PrepLadder | 4.43 | 23,797 | 16 of 50 |
| Pre-PG | 4.83 | 8,275 | 5 of 20 |
| DAMS | 3.63 | 6,489 | 19 of 50 |
| Cerebellum | 3.79 | 3,649 | 4 of 50 |
| Reflex | 4.50 | 2,688 | 5 of 20 |
| DocTutorials | 4.34 | 2,679 | 13 of 50 |
| Oncourse AI | 4.58 | 291 | 1 of 21 |
| NEETprep | 2.69 | 58 | 11 of 20 |

- **Every app is free to install.** They all charge inside the app.
- **Marrow and PrepLadder dominate by volume.** Together they have about 61,000 ratings, more than twice the other 13 listed apps combined (about 28,000).
- **The newer apps are small.** Oncourse AI, Kinase and ExamGOAL each have under 300 ratings. The AI-native wave is real but has not reached scale yet.
- **Read the 1–2 star counts as a signal only.** They come from the most recent reviews the store returns, not from a random sample. The figures show where recent friction is, not how often it happens overall.

## What students complain about

These themes come from small review samples, so treat them as themes, not frequencies:

1. **Freezes, lag and crashes**: PrepLadder, Cerebellum and DocTutorials.
2. **Video playback and lost downloads**: Marrow, PrepLadder and DAMS.
3. **Device limits and lock-outs**, including for screenshots: PrepLadder and Cerebellum.
4. **Cluttered navigation, and tablet layouts that are just a stretched phone**: Cerebellum.
5. **A huge library and no clear next step**: Marrow. This one comes from a competitor's comparison post, so it's a lead, not a fact.
6. Content changed without notice, slow support, and unclear refunds and plan limits.

Recall already answers most of these by design:

- It has no video and no device locks.
- It opens with a single next step on Today.
- It has a guest mode that serves a first question with no sign-up. PrepLadder's public web path ends at sign-up, plans or "install the app" before a student sees a question.

The job is to **keep** it that way as features land: fast taps, one obvious next action, and no gating.

## Gaps against the field

From `research/feature-matrix/matrix.csv`, which covers eight competitors. It records what their public pages name, not hands-on testing:

| Feature | Competitors naming it | Recall today | Recommendation |
| --- | --- | --- | --- |
| Previous-year question filter | 5 of 8 | not offered | **Do**, as a topic tag ("asked in 2023") on our own original questions. Never copy PYQ text: rights are unclear. |
| Grand tests in the exam pattern | 5 of 8 | switched off until server grading | **Do next.** The timed mock exists but is hidden. Finish server-side grading and section timing. |
| Image questions | 4 of 8 | not offered | **Do**, with original or licensed images only. |
| Rapid revision | 4 of 8 | not offered | **Do cheaply.** The forecast already knows what is about to slip, so make a "10-minute slip review" from it. |
| AI tutor | 4 of 8, plus 1 partial | not offered | **Wait.** Every AI answer would need the same review gate as questions. Revisit after launch. |
| All-India rank prediction | 5 of 8 | not offered | **Skip.** It needs a large user base to mean anything, and a wrong rank damages trust. |
| Offline use | 3 of 8, plus 1 partial | none: an offline answer queue exists in `lib/offline-queue.mjs` but is not wired in | **Later.** Wire the queue in once the core loop settles. |
| Video | 4 of 8 | none | **Skip.** It's the incumbents' core and their top complaint. |

Recall's own row in the matrix was updated on 13 December. It now shows about 38,100 published questions, and the countdown planner on Progress.

## Data and rights

- **MedMCQA stays eval-only.** The import report shows why it can't be study material:
  - 186,960 distinct records, of which 182,777 come from coaching mock tests;
  - 7,869 pairs that offer the same options but name different answers;
  - licence labels (MIT, Apache-2.0) that don't clear the underlying exam and coaching items.

  Its use is to find gaps and check our own questions, never to show its rows to students.
- **The permission behind private processing isn't recorded.** Registry rows S065 to S067 still say `unverified`. The owner should record the decision with a date in `docs/01_POLICY.md`.
- **Captures never go in the repository.** That covers page text, screenshots and review text. This repository is public. `.gitignore` now excludes `/.research/` and `/data/raw/`.

## What the research does not show yet

- **No student voices.** The Reddit collector is built but has stored no posts.
- **Almost no hands-on app evidence.** Only the AnkiDroid screens were recorded on a device. Everything else is public web pages and store listings.
- **No usability sessions with real students.**

Before committing to any row of the gaps table, talk to 5 to 10 NEET-PG students. Ask what they use today, what they'd pay for a sidecar, and whether "how sure were you" feels useful or like extra work. That costs less than any feature above, and it can overturn the ordering.

## Suggested order

1. **Keep the core fast and calm.** Protect tap speed and the single next step; this is the strongest answer to the top three complaints.
2. **Talk to students.**
3. **Ship the slip review.** It's rapid revision built on the forecast, cheap and unique.
4. **Ship the grand test** with server grading and section timing.
5. **Add PYQ-year tags and image questions** to original items.
6. **Decide on an AI tutor** after launch, behind the review gate.
