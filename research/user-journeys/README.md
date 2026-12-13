# User journeys

A journey note reconstructs one flow on one product, for example opening the app for the first time and answering a question. It records what the student does and where they hesitate. It is written from captures and from public material, never from memory.

No full in-app mobile journey is written yet (no Android device connected). Public web notes so far: [`prepladder-public-onboarding.md`](prepladder-public-onboarding.md), [`reflex-public-practice.md`](reflex-public-practice.md) , [`kinase-question-of-the-day.md`](kinase-question-of-the-day.md), and a summary of Pre-PG and PrepLadder's own guides: [`official-guides-revision-and-custom-modules.md`](official-guides-revision-and-custom-modules.md). Marrow, PrepLadder, Pre-PG and Cerebellum keep their question loop behind a login or in the app, so those journeys need a hands-on session. The table lists the journeys the blueprint calls for, in the order they are needed.

| Journey | Products to map | Status |
| --- | --- | --- |
| First open: sign-up or guest, exam choice, first question | P0 products | partial (`prepladder-public-onboarding.md` covers public web funnel; in-app mobile captures pending) |
| Answering: options, confidence, explanation, bookmark | P0 products | partial (Reflex and Kinase public web; logged-in apps pending) |
| Logging a mistake and finding it again | P0 products | not started |
| Revision: what is due today, reviewing, the end of a session | P0 products | not started |
| Sitting a grand test and reading the result | Marrow, DAMS, Cerebellum | not started |

## How to write one

1. Name the file after the product and the flow, for example `marrow-first-open.md`.
2. Start with the product, the date, the app version and the platform.
3. List the steps in order. Each step has the screen's role, what the student taps, and what changes.
4. Refer to a capture by its hash alone: `store:` followed by the 64-character hash the pipeline printed. Never by a file name or a path.
5. End with two short lists: what works, and where a student would hesitate. Both in your own words.
6. Tag the screens with the feature IDs from `feature-matrix/taxonomy.json`.

Question text, explanation text and anything behind a login or a payment are not copied into a note. `npm run research:check` rejects a quoted line over 200 characters and any path into a private folder.
