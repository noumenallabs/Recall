# Questions tab (All questions): UX gaps and plan

Checked on 11 Dec 2026 on a local copy of the app with real data. Pathology (2,607 questions, 198 concepts) and Pediatrics (3,209 questions, 337 concepts) were imported and released through the review gate. Phone (360 px), tablet (768 px) and desktop (1280 px).

## Status (12 Dec 2026)

Done in the first PR: all of Phase 1, most of Phase 2 (search and filters by concept title, a progress bar and state on every concept row), the compact question title from Phase 3, and four charts:

- **Your last 14 days** (Questions home): answers per day, right and wrong stacked, with answered and share right for the last 7 days. It needs `traps.activity`, migration `202612120100_activity.sql`; until that is applied, the chart stays hidden.
- **Subject coverage bars**: right, wrong last time and not answered, per subject, per concept and at the top of each subject.
- **Concept map**: one square per concept, grouped by done, in progress, weak and not started. The key doubles as the list filter.
- **Answer strip** at the end of a set: a circle for right and a cross for wrong, solid when sure and hollow when guessed, with traps listed by name.

The colours are the app's blue and red pen, checked for colour-blind separation in light and dark mode. Every chart also has the numbers in text or a table.

Still open: search by aliases, a cross-subject concept search, the Phase 3 summary links, and Phase 4.

## What is broken or weak

### Broken

1. **Desktop header collapses on most pages.** On /bank, /settings and /traps at desktop width, the top bar is 173 px tall. The "Recall" wordmark is squeezed into a one-letter column, and "Mark sheet" and "Mock tests" wrap onto two lines. The header row is limited to the narrow reading column, and the fifth nav item (Questions) no longer fits beside the wordmark. Home and Progress are fine because they widen the bar. This came in with the Questions tab.
2. **"Next 20 questions" leads to a dead end after a small concept.** A concept with 3 questions finishes, offers "Next 20 questions", and the next screen is "No questions here." Most concepts have 3 to 30 questions, so this happens often.
3. **The result of an answer is hidden on phones.** After Check, the verdict ("Right. You were guessing.") and the explanation appear under the sticky Next button, and nothing scrolls to them. You have to scroll to see why you were right or wrong. This flow is shared with Today's paper.

### Hard to use

4. **The concept list is one long page with no search.** Pathology is 198 rows (about 14,000 px), Pediatrics 337. There is no search, no filter, and no way to see weak or unstarted concepts first.
5. **Concepts sort in an odd order.** Capitalised titles come first ("AIRE…", "AML…", "ARDS…", then "Acquired…"), because the database sorts by byte order.
6. **The question is pushed below the fold on phones.** The page heading ("Pathology · New questions", or a three-line concept name) and the meta line take about 200 px. On a 360×780 phone the first option starts near the bottom, so most clinical questions need a scroll before you can see any option.
7. **Exit goes to Home, not back to the subject.** Students mid-way through Pathology lose their place in the Questions tab.
8. **Concept rows show no progress at a glance.** There's only "0 of 29 answered" in small text. There is no bar, and no mark for done, weak or not started, so the list can't be scanned.
9. **The summary is thin.** "0 of 3 right." gives no subject progress, no "next concept", and no "review these 3". The "sure but wrong" sentence joins every concept title into one line, which gets long with 20 questions.

### Smaller

10. "Mix of everything" is vague, and "wrong last time" in the subject summary reads oddly with 0.
11. The tablet header wordmark doesn't line up with the content column.
12. Two "practise by subject" paths exist: Questions → subject, and /hunt, which the empty Today's paper screen links to. Students may not know which to use.
13. Bank answers need a confidence tap ("sure / guessing") before Check, as in Today's paper. That's good for scheduling but slows free practice. This is a product decision; see the end.
14. Load time is fine locally (subject page about 100 ms, a set of 20 about 600 ms with 6,000 questions). It hasn't been measured with the live bank of about 41,000 questions.

## Plan

### Phase 1: fix what is broken (one PR, small)

- **Header:** let the top bar use the full width on desktop, as Home does, and stop the wordmark and nav labels from shrinking or wrapping. Check at 960, 1024, 1280 and 1440 px on every student page.
- **End of a set:** when a concept or filter has nothing left, the summary offers what makes sense. "Practise this concept again" if there are questions left in it; otherwise "Next concept" (the next one not yet finished in the subject) and "Back to {subject}". The summary shows "Next 20 questions" only when more remain, and the count shows the real number ("Next 7 questions").
- **Show the result:** after Check, scroll the verdict into view, above the sticky button, and move focus to it for screen readers. This applies to Today's paper too.
- **Exit:** in the Questions tab, Exit goes back to the subject page. Other modes keep going to Home.
- **Sort:** sort concepts case-insensitively, in the database function. This needs a small migration.

### Phase 2: make the concept list usable (one PR)

- A search box at the top of the subject page that filters concepts as you type (title and aliases, no round trip).
- Filter chips: All · Not started · Weak (any wrong) · Done.
- Each concept row gets a thin progress bar and a state mark (not started / in progress / done / weak), with the number of questions on the right.
- Optional: a search box on the Questions home that finds a concept across all subjects. It could reuse the existing concept search used by trap logging.

### Phase 3: a quieter question screen (one PR)

- Replace the big heading with a compact top line: the subject or concept name in small text, plus "3 of 20". The question becomes the first big thing on the screen.
- Keep the stem's type size but tighten the spacing above it, so the first option shows on a 360×780 phone for a typical stem.
- Summary: show "{subject}: 412 of 2,607 answered" with the bar, list the concepts missed this set as links (so each can be practised at once), and keep "Next 20" and "Back".

### Phase 4: tidy up and measure

- Rename "Mix of everything" to "Random from all" (or similar), and reword the subject summary line.
- Decide how Questions relates to /hunt: point the empty Today's paper screen at Questions, or merge them.
- Measure the subject page and the "set of 20" call against a copy of the live bank on a Neon branch, not the live database, and add an index if either is over about 300 ms.

### Checks for every phase

- `npm test`, the guest and traps Playwright suites, and new browser steps for each fix: header height at desktop, Next after a small concept, verdict in view after Check, and search and filters on the subject page.
- Screenshots at 360, 768 and 1280 px before and after.
- Merge only with your OK. Nothing touches the live database except the sort migration, which also needs your OK.

## Your decision

**Confidence tap in the Questions tab.** Keep it (better scheduling, same as Today's paper)? Or make it optional there (faster practice, but those answers carry less signal)? My recommendation is to keep it, but let a tap on an option with "Check" count as "guessing" if no confidence is picked.
