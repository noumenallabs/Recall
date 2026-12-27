# Recall redesign, round 2: build spec

Approved by Hemanth on 12 Dec 2026. This folder is the brief for whoever builds it. It covers eight screens. The rule for the whole job is **same Recall, less reading**: colours, fonts and shapes stay as they are; layout, hierarchy and words change.

## What is in this folder

| Path                            | What it is                                                                                       | How to use it                                                                                                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `html/*.html`                   | One standalone page per screen, 390×844, with exact sizes, spacing and colours in inline styles  | **The source of truth for layout values.** Open in a browser. Read the inline styles for exact numbers.                                                                         |
| `after/*.png`                   | A render of each `html/` page                                                                    | A quick visual target. It came from a print renderer, not a browser, so tiny font and line-break differences against the HTML are expected. Where they disagree, the HTML wins. |
| `after/00-principles-board.png` | The cover board: tokens, the five rules, honest notes                                            | Read once before starting.                                                                                                                                                      |
| `before/*.jpg`                  | Full-page screenshots of the live pilot (recall-neetpg.vercel.app) on 12 Dec 2026, guest account | What the screens look like today.                                                                                                                                               |

The design pages use hard-coded hex values and sample numbers from the pilot on 12 Dec (4 answered, 3 of 20 baseline, and so on). In the build, every number comes from data and every colour comes from a CSS variable.

## Ground rules

### 1. Tokens: use `app/globals.css`, add nothing

`app/globals.css` is the token source. `DESIGN.md` is out of date: it still describes Bricolage Grotesque, an orange trap colour and "no blue accent". Follow `globals.css`. As the last step of this work, update `DESIGN.md` to match what `globals.css` and these screens actually do.

Hex in the designs → variable to use:

| Hex in design | Variable                                                                                                                                      |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `#FFFFFF`     | `--bg` / `--surface`                                                                                                                          |
| `#F4F6FA`     | `--surface-2`                                                                                                                                 |
| `#15171C`     | `--ink`                                                                                                                                       |
| `#4A5060`     | `--ink-2`                                                                                                                                     |
| `#6B7282`     | no token yet. It is the muted text and placeholder grey. Add `--ink-3: #6B7282` (dark: `#7E8596`) or use `--ink-2`. Don't invent other greys. |
| `#DDE3EE`     | `--line`                                                                                                                                      |
| `#C9D2E3`     | `--line-strong`                                                                                                                               |
| `#EEF2F8`     | `--rule`                                                                                                                                      |
| `#2340C8`     | `--accent` / `--ink-blue`                                                                                                                     |
| `#EEF1FC`     | `--accent-soft`                                                                                                                               |
| `#A9B7E8`     | `--chart-hold`                                                                                                                                |
| `#C81E33`     | `--trap` / `--pen` / `--chart-wrong`                                                                                                          |
| `#FDECEE`     | `--trap-soft`                                                                                                                                 |
| `#1F7A4D`     | `--ok` / `--chart-right`                                                                                                                      |
| `#E4F3EA`     | `--ok-soft`                                                                                                                                   |

Dark mode and high contrast then come free from the existing variable blocks. Check every new chart in dark mode.

### 2. Type

- `--font-serif` (Source Serif 4): headings, question stems, options, big numerals.
- `--font-ui` (system UI): everything else.
- `--font-hand` (Caveat 700): only the examiner's short handwritten marks.
- Sizes used: H1 26 to 28px serif 700, letter-spacing −0.015em. Section heading 17 to 18px serif 700. Body 15px. Meta 13px `--ink-2`. Caps labels 12px 700, tracking .06em. Numerals that compare use `tabular-nums`.

### 3. Colour has one meaning each

- **Red (`--trap`) and the red Caveat pen mean marks lost.** That covers sure-and-wrong, traps, the chosen wrong option and "Delete everything". Nothing else is red.
- **Wins get the blue pen** (Caveat in `--ink-blue`), as "Cleared" already does.
- `--ok` green is always paired with a word or an icon.
- `--accent` is for the one primary action per screen, links and selected states.

### 4. The five rules (from the cover board)

1. One job per screen, and its button above the fold.
2. Numbers before sentences. A count or a bar says it faster than a line of text.
3. Red and the pen mean marks lost. Wins get the blue pen.
4. A paper hides the app. No brand bar or tabs while answering. The focus paths in `BottomNav.tsx` already hide the nav.
5. One name per place. The tab label and the page title match (Log a miss, My tests, Questions, Mark sheet).

### 5. Scope

- No medical text changes. Stems, options, rationales and sources render exactly as stored. The "Why not C" wording in the Answer design is a placeholder; the real text is the chosen option's stored `rationale`.
- No schema or RPC changes are needed. Every number on these screens already comes from an existing call (listed per screen below). The one addition is that `app/page.tsx` also calls `activity(7)`.
- Features are not deleted. Anything a screen drops moves to the place named in that screen's section.
- Keep the existing accessibility work. Every chart gets `role="img"` and a text `aria-label` that says what the chart shows in words. Touch targets stay 44px or more, and nothing you tap is under 14px.
- Keep `BottomNav` as it is: five tabs, focus paths hidden.

### 6. Mobile app bar

On mobile, the app bar shows the "Recall" wordmark (serif 21px 700) on the left and at most one 44px icon button on the right. On Home that button is a gear linking to `/settings`. On Mark sheet it is an export icon (the existing data export). Everywhere else there is none. `TopNav` stays for wide screens. Drop the "Settings" text link inside Home's date row.

## Screen by screen

Each section gives the route, the files to change, the layout top to bottom, where each value comes from, the states and what gets removed.

---

### Home: `/`

Files: `app/page.tsx`, `components/student/Today.tsx`, new chart components in `components/student/charts/` (`BaselineRing.tsx`, `TwoWeeks.tsx`, `SubjectTreemap.tsx`), with styles in `globals.css`.
Design: `html/home.html`, `after/home.png`. Before: `before/home.jpg` (2.1 phone screens tall; target is 1 screen above the nav).

Data: add `activity(7)` to the `Promise.all` in `app/page.tsx` (returns today and the 6 days before, oldest first; it can return `null`). Everything else is already passed in: `overview`, `progress`, `home`, `firstWeek`.

Layout, top to bottom, 20px side padding:

1. **Date**: `longDay(home.today)`, meta style.
2. **H1**: the existing `headline` logic, unchanged. **The `lede` paragraph is dropped.**
3. **Primary card** (`.card`, 16px padding, ring left, button column right, 16px gap):
   - **Ring**, 76px. Twenty separate arc segments with small gaps, stroke about 7px. Filled segments are `--accent`, empty ones `--line`. Centre shows the done count (serif 26px 700) over "of N" (12px `--ink-2`).
     - Baseline not finished: done = `progress.baseline.answered` (0 if no baseline), N = `progress.baseline.total` (or `min(questionCount, 20)` before it starts).
     - Baseline finished: done = `paperDone`, N = `size` (today's paper). When done ≥ N, fill with `--ok` and add a word such as "Done" under the number, so colour isn't alone.
     - If N > 40, draw one continuous arc instead of segments.
   - **Primary button**: full width of its column, 50px, the existing `primary` href and label.
   - **Line under the button**, 14px: while the baseline is unfinished, "Today's paper {paperDone}/{size} · Continue", with Continue linking to `/practice`. Once the baseline is done, a "Practise a subject" link to `/hunt` (the old secondary button).
   - When `progress.recheckOpen`: keep the existing recheck callout, as one compact row under this card.
4. **"Two weeks" card** (`.card`). Header: "Two weeks" (serif 17px 700) on the left, "done, then due" meta on the right.
   - Chart: 14 columns. Columns 1 to 7 are `activity(7)` (6 days ago through today). Columns 8 to 14 are `home.forecast` (tomorrow through +7). The y scale is shared, with the max taken over all columns.
   - Past columns are stacked bars. Right answers (`correct`) at the bottom in `--chart-right`. Wrong answers (`answered − correct`) above, as a diagonal hatch (`--chart-wrong` lines on `--trap-soft`) with a 1px `--chart-wrong` outline. Use one SVG `<pattern>` with an id unique per instance.
   - Future columns are single bars of scheduled count in `--chart-hold`.
   - Zero days show a 2px `--line` tick so the axis reads as continuous.
   - The future half sits on a `--surface-2` band with rounded corners. Small caps labels "DONE" (top left of the past half) and "COMING UP" (top left of the band), 11px 700 `--ink-2`.
   - Count labels above non-zero bars: ink for past, `--accent` for future, serif 13px 700.
   - x axis: weekday initial over the date number, 11px `--ink-2`. Today's column is bold ink and its weekday reads "Sat" in full.
   - Legend below the chart: Right / Wrong / Due for review, each with a 10px swatch. Labels don't wrap (`white-space: nowrap`).
   - `aria-label` example: "Last 7 days: 4 answered today, 1 right. Next 7 days: 3 due Sunday, 1 due Monday."
   - If `activity` returned `null`, draw the future half alone. If both halves are all zero, don't render this card. Show the existing "Your review schedule" empty preview (`BlueprintEmptyPreview` and its text) instead.
5. **"The bank, by subject"**. Header row: title (serif 17px 700) on the left. On the right, "{seen} of {total} seen", with seen (= Σ `total − unseen` over `home.register`) in bold ink and the rest meta.
   - **Treemap** of `home.register`, one tile per subject with `total > 0`, area proportional to `total`. Use a squarified layout (Bruls et al.). It's about 40 lines; write it in `lib/` and unit test it with `node --test`. Container: full width, height = width × 0.525 (184px at 350). Tiles have a 2px gap, 4px radius and 6px inner padding.
   - Tile fill is `--surface-2`. Tiles with `slipping > 0` (due within 7 days) get `--accent-soft` and a small `--pen` ring (circle r≈4.5, stroke 1.5, no fill) in the bottom-right corner. That matches the existing register's "circled = due" mark.
   - Tile label: subject name, 12px 600 ink, and on tiles at least 60×34px a second line with the count (11px `--ink-2`, `en-IN` grouping). Choose the longest name that fits: full name, then the existing `SHORT_SUBJECT` name, then a shorter form (Pharmac, Physio, Ophthal, Ortho, Derm, Anaes, Psych, Radio, FMT, PSM, Paeds, Micro, Biochem). If none fits, the tile has no label. Small tiles use 10px. Measure with the real font (canvas `measureText`, or a char-width estimate of 0.52em with 10px slack) so labels never clip.
   - Each tile links to `/bank/[subject]` with `aria-label` "{subject}: {total} questions, {slipping} due for review".
   - Legend under the treemap, right-aligned: the ring mark plus "due for review".
   - This replaces the `Register` component.
6. **Examiner line**: one line at most, with a 1px `--rule` top border. Show the first of these that applies:
   - `home.blindSpots.count > 0`: the count as a Caveat numeral (30px `--pen`), then "Sure, and wrong." (Caveat 24px `--pen`), and a "Redo" link to `/blind` on the right.
   - Otherwise, studyable trap cards > 0: "{n} trap cards to read." in the same style, with a "Read" link to `/study`.
   - Otherwise, the latest GT: "{name}: {n} mistakes logged." with a "See" link to `/receipt/[gt]`.
   - Otherwise, nothing.
7. **First-week list** (`FirstWeekList`, added in #61): keep it, placed after the examiner line. It wasn't in the design because it shipped after the screenshots. Restyle only to match tokens.

Removed from Home, and where each goes:

| Removed                                                          | Where it lives now                                                                                                   |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Lede paragraph                                                   | Gone. The H1 and the ring say it.                                                                                    |
| Streak dots row                                                  | Mark sheet meta ("1 day in a row").                                                                                  |
| Today's answer sheet (OMR grid)                                  | Its right and wrong counts appear in today's bar in Two weeks. Delete the `Sheet` component if nothing else uses it. |
| "Scheduled for the next 7 days" `ActivityBars`                   | The future half of Two weeks.                                                                                        |
| `Register` (covered so far)                                      | The treemap.                                                                                                         |
| Examiner's notes list (most misses, retention, recheck done, GT) | Mark sheet ("Why you missed", retention, recheck) and My tests → Tests (GTs). Home keeps one line.                   |
| "Took a grand test? Log…" line                                   | The Log a miss tab.                                                                                                  |
| Countdown planner line                                           | Mark sheet → Exam countdown row.                                                                                     |
| Separate "Today's paper" section and its button                  | The line under the primary button.                                                                                   |

Acceptance: on a 390×844 viewport with the pilot data, everything down to the examiner line fits above the bottom nav, with no horizontal scroll. Dark mode is legible. Axe reports no new violations.

---

### Question: focus paths (`/practice`, `/diagnostic`, `/hunt`, `/bank/practice`, `/recheck`, `/blind`)

Files: `components/student/QuestionView.tsx`, `QuizFlow.tsx`, `FocusHeader.tsx`, `components/ui/ConfidenceStrip.tsx`, `OptionButton.tsx`.
Design: `html/question.html`. This was already the strongest screen, so the changes are small.

1. **Paper header**, 56px: a close button (X icon, 44px, `aria-label` "Leave paper") on the left. Then a 20-segment progress strip, segments 4px tall with 3px gaps: done `--accent`, current `--ink`, rest `--line`. Then "{n}/{total}" (13px 600 `--ink-2`, tabular) on the right. No brand bar. Don't repeat the paper title under it.
2. A row with the subject (13px 600 `--ink-2`) and the review provenance pill (`ReviewProvenance`, restyled as a 24px pill: `--surface-2` fill, `--line` border, 12px).
3. **Stem**: serif 18.5px, line-height 1.45, 12px top margin.
4. **Options**: 10px gap, min-height 56px, radius 12, 12/14px padding. A 26px letter circle (`--line-strong` border, `--ink-2` letter) and the option text in serif 16.5px. Selected: 1.5px `--accent` border, `--accent-soft` fill, letter circle filled `--accent` with a white letter. Keep `role="radio"` semantics.
5. **"How sure are you?"** label (13px 600 `--ink-2`), then a segmented control on `--surface-2` (4px padding, radius 12) with Sure / Unsure / Guess. Each segment is 52px tall with its label and the existing `ConfidenceStroke` glyph under it. Selected: white fill, 1.5px `--accent` border, `--accent` text and glyph. Show this only when `askConfidence`, as today.
6. **Sticky bottom bar**: white, 1px `--rule` top border, 12/20/24px padding, a full-width "Check answer" button (50px).

---

### Answer: the same view after checking

Files: as Question.
Design: `html/answer.html`. Before: `before/answer.jpg` (1.5 screens; target 1).

1. Paper header as above, with the strip advanced.
2. **Verdict**, in Caveat 31px:
   - Wrong and sure: "Sure, and wrong." in `--pen`, with a meta line "That makes it a trap. On exam day it costs a mark."
   - Wrong and not sure: "Wrong." in `--pen`.
   - Right: "Right." in `--ink-blue`.
   - Keep the existing logic for when an answer counts as a trap (TipSlip, CalibrationCoach). This spec only sets the words and the pen colour. If the current copy distinguishes more cases, keep those cases, in this style.
3. **Options, compact**: 6px gap, min-height 46px, radius 10, serif 15px.
   - Correct option: `--ok-soft` fill, 1px `--ok` border, letter circle filled `--ok`, check icon at the end.
   - Chosen wrong option: `--trap-soft` fill, 1px `--trap` border, outlined `--trap` letter, text struck through in `--trap` (1.5px), X icon.
   - Other options: `--rule` border, text and letter dimmed to the muted grey.
   - Multi-select answers follow the same rules per option.
4. **Why** blocks, 14.5px, line-height 1.45:
   - "**Why B.** {rationale of the correct option}", with a 3px `--ok` left border and 12px left padding.
   - When wrong: "**Why not C.** {rationale of the chosen option}", with a 3px `--trap` left border.
   - Then a disclosure button "Why not A and D" (accent, chevron) that expands the remaining options' rationales in the same left-border style, with `--line-strong` borders. Collapsed by default.
   - Letters come from the option index.
5. **"Why did you miss it?"** (13px 600) with "One tap" (400). Show it only when wrong. A 2×2 grid of the four reason chips, each 40px, radius 10, with the `MissReasonGlyph` and label: Didn't know / Mixed it up / Misread / Fell for a trap. This is the existing `tagMissAction`. Selected state: accent border and fill.
6. **Sticky bottom bar**:
   - A 34px row: on the left, a clock icon with "Review again {dueOn as '13 Dec'}". On the right, "Sources" (opens the existing sources) and a flag icon with "Report" (opens `QuestionIssueForm`). 13px `--ink-2`.
   - Then the full-width "Next question" button.

Acceptance: at 390×844 with a typical stem, the verdict, options, both Why blocks and the miss chips all show before the Next button.

---

### Mark sheet: `/progress`

Files: `components/student/ProgressView.tsx`, `CalibrationCoach.tsx`, `CountdownPlanner.tsx`.
Design: `html/mark-sheet.html`. Before: `before/mark-sheet.jpg` (2.4 screens; target: the top summary in 1).

1. App bar export icon on the right (the existing study-history download).
2. H1 "Mark sheet". Meta: "{progress.answered} answered · {plural(progress.streak, 'day')} in a row". Leave off the streak part when it's 0.
3. **Three tiles** in a row (8px gap, each `--line` border, radius 12, 12px padding, number then a 12px label):
   - Right overall %, in Caveat 28px `--ink-blue` inside a hand-drawn ellipse (blue pen, a win mark). Label "right overall".
   - Sure-and-wrong count, serif 28px 700 `--trap`. Label "sure, and wrong". Data: `home.blindSpots.count`, or the coach's count.
   - Due today, serif 28px 700 ink. Label "due today". Data: `progress.dueToday`.
4. One meta line from the existing negative-marking calculation (ProgressView around line 232 and CalibrationCoach): "Sure-and-wrong answers cost you **{n} marks** against skipping them." {n} comes from `simulateNegativeMarking(blindSpots.count, exam).marksLostVsSkip` with the student's exam (NEET PG −1, INI-CET −1/3 per wrong answer), never the raw blind-spot count. The number is bold `--trap`. Hide it when the cost is 0 or there isn't enough data, as the current code decides.
5. **"By subject"** (serif 18px) with "weakest first" meta on the right. One 42px row per subject, sorted by % right ascending:
   - name, 15px 500;
   - "{correct}/{answered}", meta, tabular;
   - %, 14px 600: `--trap` below 50%, `--ok` from 50%;
   - a 72×6px bar in `--ok` on `--rule`;
   - "{n} due" in `--accent` 12px 600, or a `--line-strong` dash.
   - Rows have `--rule` top borders.
6. **"Why you missed"**: four 28px rows, each with the `MissReasonGlyph`, the label, a 120×6px `--accent` bar scaled to the max, and the count. Zero rows are muted.
7. **Link rows** (48px, chevron):
   - "Sure-but-wrong coach" with "{n} open", which opens CalibrationCoach (an anchor or a sheet).
   - "Exam countdown" with "Set a date" or the date, which opens CountdownPlanner. Keep the `#planner` anchor working.
8. Everything else ProgressView has today (baseline result, day-30 recheck comparison, retention, any other sections) stays. Put it below the link rows, or behind a link row of its own in the same style. Don't delete any of it.

---

### My tests: `/traps`

Files: `components/student/TrapsView.tsx`.
Design: `html/my-tests.html`. Before: `before/my-tests.jpg`.

1. H1 "My tests".
2. **Segmented tabs** (`--surface-2` track, 4px padding, radius 12; each tab 38px, 14px 600): Open {n} / Cleared {n} / Tests {n}. The selected tab gets a white fill, `--line` border and a 1px shadow. The count is in muted 500. These stay links to `/traps?tab=…`, keeping `aria-current`.
3. **Open, empty**: centred empty state with the small answer-sheet illustration (inline SVG in the design, two green ticks), "No open traps" (serif 18px), meta "Misses from a grand test land here, then move to the front of your practice.", and a secondary button "+ Log a miss" linking to `/log`.
4. **"How a trap clears"** card (`--surface-2`, radius 12): caps label, then three steps joined by a 2px `--line` vertical line, each with a 28px circle holding a Caveat numeral.
   - 1, in `--trap`: "Missed while sure", "or wrong in a grand test".
   - 2, in `--accent`: "Right twice, while sure", "on different questions, a week apart".
   - 3, in `--ok`: "Cleared", "moves to the Cleared tab".
   - These words must match the real rule in `TipSlip.tsx` ("two sure, correct answers on different questions, at least a week apart. Hunt rounds don't count"). If that rule changes, change this card. Adding "Hunt rounds don't count" to step 2's subline is fine.
5. **Open with traps**: the existing list, restyled to rows. Move the "How a trap clears" card to the bottom, or into a disclosure, so the list comes first.
6. Cleared and Tests tabs: the existing lists, restyled to the same row style. Cleared items use the blue pen mark (`ClearedMark`).

---

### Log a miss: `/log`, step 1

Files: `components/student/LogFlow.tsx`.
Design: `html/log-a-miss.html`. Before: `before/log-a-miss.jpg`.

1. H1 "Log a miss" on the left, with "Step 1 of 2" meta right-aligned on the same baseline. Under them, a two-segment 4px progress bar (done `--accent`, rest `--line`). `LogStepper` can be restyled to this.
2. **"Which test?"**: a 3-column radio grid of the existing platform list (Marrow, PrepLadder, Cerebellum, DAMS, eGurukul, Other, or whatever LogFlow holds). Each is 44px, radius 10, 14px 600. Selected: 1.5px `--accent` border, `--accent-soft` fill, accent text.
3. **"Test name"** label and a 50px input (radius 10, 1.5px `--accent` border when focused, 16px text so iOS doesn't zoom).
4. **A card with two 50px rows**: "Date", with "Today" or the date and a chevron (opens the existing date input), and "Score", with "Optional" and a chevron (opens the existing score input).
5. **Primary button** pinned above the bottom nav: "Next: mark the questions you missed".
6. Step 2 was not redesigned. Apply the tokens and the five rules (one job, numbers before sentences), but don't restructure it.

---

### Questions: `/bank`

Files: `app/(student)/bank/page.tsx`, `components/student/charts/CoverageBar.tsx`, and a small client component for search and filters.
Design: `html/questions.html`. Before: `before/questions.jpg`.

1. H1 **"Questions"** (rename from "All questions" to match the tab). On the right, a link "{answered} answered · {pct}% right" to `/progress`.
2. **Search field**: 46px, radius 12, `--surface-2` fill, search icon, placeholder "Search {total} questions or a concept". Wire it to the existing concept search (`lib/concept-search.ts`, `searchConcepts`, as used in `bank/[subject]` and `ConceptExplorer`). Results list concepts across subjects and link to `/bank/[subject]` scoped to that concept, or wherever `ConceptExplorer` already routes.
3. **Filter chips**, 34px pills, 13.5px 600: All {n} / To fix {n} / Started {n} / New {n}. The selected chip gets an accent border, `--accent-soft` fill and accent text. Definitions from `bankSubjects()`: To fix = `wrong > 0`, Started = `answered > 0`, New = `answered === 0`. Filter on the client and keep the choice in `?f=` so back works.
4. **Subject rows** (12px vertical padding, `--rule` top border, whole row a link):
   - name, 16px 600;
   - a "{wrong} to fix" badge (22px pill, `--trap-soft` fill, `--trap` 12px 700) when `wrong > 0`;
   - a chevron;
   - meta "{answered} of {total} answered", or "Not started · {total} questions";
   - a 3px bar of answered/total in `--accent`, minimum 3px when non-zero.
   - Order: To fix first, then started, then new, keeping the existing order within each group.
5. **Removed**: the intro paragraph, `ActivityChart` (Home's Two weeks replaces it, so drop the `activity(14)` call here), and the coverage legend. `CoverageBar` becomes the single-colour bar above. Keep the right/wrong split in the subject detail page only.

---

### Settings: `/settings`

Files: `app/(student)/settings/page.tsx`, `components/student/SettingsForm.tsx`, `SignOutForm.tsx`.
Design: `html/settings.html`. Before: `before/settings.jpg`.

1. H1 "Settings". Meta "Changes save as you make them." Make it true: each control saves on change through the existing `setPrefs`, with the existing toast on failure. If the form still needs a Save button for some control, keep that button and drop this line.
2. Groups with caps labels (12px 700, tracking .06em, 22px top margin), each a `.card` with 52px rows split by `--rule`:
   - **STUDY**
     - "Exam": a two-option segmented control, NEET PG / INI-CET.
     - "Show marks lost": a switch, 46×28. Subline from the exam format in `lib` ("Uses your exam's marking, +4 / −1" for NEET PG; take INI-CET's from the same source, don't hard-code).
     - "Study time": the value or "Not set", with a chevron. Subline "Saved only. No reminders yet." while reminders aren't sent; keep the existing honesty copy.
   - **YOUR DATA**
     - "Download my study history", with an accent download icon (existing export).
     - "Delete everything", in `--trap` 500, with a chevron that goes to the existing confirm flow, unchanged.
   - **ACCOUNT**
     - "About Recall".
     - "Leave this guest profile" for guests, or "Sign out" for email accounts (existing `SignOutForm`).
     - Keep "How Recall works" (`/guide`, from #61) here as a row if the guide link isn't elsewhere on mobile.
3. No bottom-nav tab is active on this page.

## Order of work

1. Add the tokens if needed (`--ink-3`). Build `lib/squarify.ts` and its test.
2. Home: the three chart components, then `Today.tsx`.
3. Answer and Question.
4. Mark sheet, My tests, Questions, Log a miss, Settings.
5. Update `DESIGN.md` to match.
6. `npm run check`. Then update the Playwright specs that assert removed copy: `tests/browser/guest.spec.ts`, `traps.spec.ts` and `staging.spec.ts` reference strings like "Examiner's notes", "Covered so far", "Today's paper" and "All questions". Change the selectors to the new copy, and don't weaken the assertions.
7. Check at 390×844 and at desktop width, in light and dark, against `after/*.png`. Then run the axe checks the e2e suites already include.

Ship it as one PR per group above, or one PR with one commit per screen. Either works. Keep commits scoped so a screen can be reverted alone.
