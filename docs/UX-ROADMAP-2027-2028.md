# Recall: UX review and 24-month roadmap

11 December 2026. The living, commentable version is the [Recall UX roadmap doc](https://claude.ai/artifact/H3pAdxGcGANuMfsbJwsmgo); this file is a snapshot. Competitor detail is in [COMPETITOR-TEARDOWN.md](COMPETITOR-TEARDOWN.md).

> **Status:** the PR that added this file also fixed audit items A1 (right and wrong colours), A4 (confidence row hidden under the Check bar), A6 (sticky bar covering content) and part of A9 (the verdict now names the answer letters for screen readers). PR 15 (grading, learner UX and performance) separately adds a "Review & sources" panel and the next review date on every revealed question (part of A18), keeps keyboard focus on the question stem between questions, and sends new guests straight to their first baseline question.

## Summary

Recall already has the one thing Marrow, PrepLadder and DAMS lack: it knows _how sure_ a student was and _what they are about to forget_. The UX does not yet make that advantage feel inevitable. Over 24 months the plan is to (1) fix the trust and clarity gaps in the core question loop, (2) reach table-stakes parity on content and testing, and (3) build the memory-first features the incumbents structurally cannot copy.

Reviewed on 11 December 2026: the live guest build at [recall-neetpg.vercel.app](https://recall-neetpg.vercel.app/) on a 375 px phone viewport and a desktop viewport, in light and dark, plus the [noumenallabs/Recall](https://github.com/noumenallabs/Recall) repo at commit 13670d6 (`DESIGN.md`, `docs/06_UX.md`, `app/globals.css`, `components/`).

**The five things to do first (next 90 days)**

1. **Make colour mean one thing.** Today red marks the correct answer, the wrong answer, the score stamp and "due to slip". Correct must read as correct at a glance.
2. **Put the confidence step in view.** After picking an option on a phone, Sure/Unsure/Guess appears below the fold, so the Check button looks dead.
3. **Collapse two design systems into one.** `DESIGN.md` specifies ink buttons and one webfont; the live app ships a blue accent and three webfonts from a second token block in a 2,571-line stylesheet.
4. **Turn "Log a GT" into a 10-second capture.** It is currently a six-field form starting with free-text "Platform".
5. **Ship the explanation students pay incumbents for:** why each wrong option is wrong, an image where it helps, and a one-tap "why did I miss it".

## What works today

The foundations are better than most exam apps. Keep these and build on them.

- **A clear concept.** "NEET-PG practice that remembers what you miss" lands in one line, and the landing page's hand-marked answer sheet illustration explains the product without words.
- **One next action.** Home leads with a single primary button ("Take the baseline", then "Continue baseline (2/20)"), exactly as `docs/06_UX.md` principle 2 asks.
- **Confidence is captured on every answer.** Sure, Unsure and Guess feed the schedule and the "Sure, and wrong" metric. No incumbent asks this.
- **A forget forecast.** "Due to slip, next 7 days" is a genuinely new idea for this market.
- **Honest copy.** No hype, no confetti, no fake readiness score. Feedback such as "Not this one. You were guessing." is candid and calm.
- **Focus mode.** Navigation hides during a session and a segmented progress bar shows 20 steps.
- **No sign-up wall.** Guest mode keeps progress in the browser, so a student reaches question 1 in one tap.
- **Dark mode and keyboard support** are already wired (`prefers-color-scheme` tokens, key handlers in `QuizFlow.tsx`, `StudyFlow.tsx`, `HuntFlow.tsx`).
- **A real design document.** `DESIGN.md` and `docs/06_UX.md` set rules most teams never write: 44 px targets, visible labels, reduced motion, written empty states.

## UX audit

Twenty issues, found by using the live app and reading the code. Severity: **Critical** breaks trust or the core loop, **High** costs retention or accessibility, **Medium** is friction, **Low** is polish.

| #   | Area                | Issue                                                                                                                                                                                                                                                    | Evidence                                                                                                             | Severity | Standard                                            |
| --- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------- |
| A1  | Answer reveal       | The correct option is outlined in red with a red tick, the same colour as the wrong answer and its cross. Correct and wrong look alike at a glance.                                                                                                      | Baseline Q1 and Q2 reveal: both the picked-wrong A and correct B carry red borders. Spec says success uses ok green. | Critical | WCAG 1.4.1 Use of Color; `DESIGN.md` colour rules   |
| A2  | Colour system       | Red means four things: correct answer, wrong answer, "due to slip" bars and the "50% right overall" stamp. Blue means primary button, "Right" in charts and "Solid" in the register.                                                                     | Home, Mark sheet and Questions screens.                                                                              | High     | Semantic colour, one meaning per hue                |
| A3  | Design drift        | Two token sets in one file. Lines 5 to 60 of `globals.css` define the ink-on-grey system; line 2172 overrides it with `--accent: #2340C8` and `--pen: #C81E33`. `DESIGN.md` allows one webfont; `app/layout.tsx` loads Source Serif 4, Inter and Caveat. | `app/globals.css` (2,571 lines, 5 `!important`), `app/layout.tsx`, `DESIGN.md`.                                      | High     | Single source of design tokens                      |
| A4  | Question flow       | After picking an option on a phone, the Sure/Unsure/Guess row renders below the fold under a sticky Check button. Check stays grey with no hint why.                                                                                                     | 375 px viewport, Baseline Q1: confidence row only visible after scrolling.                                           | Critical | Visibility of system status (Nielsen 1)             |
| A5  | Question flow       | Answering takes three taps (option, confidence, Check). The spec in `06_UX.md` F4 says exactly two, with confidence submitting.                                                                                                                          | Live flow vs spec.                                                                                                   | High     | Fitts and Hick: fewer decisions per item            |
| A6  | Sticky footer       | The fixed Check / Next button covers option D and the first lines of the explanation; there is no bottom padding equal to the bar's height.                                                                                                              | Baseline Q1 desktop and mobile screenshots.                                                                          | High     | WCAG 2.4.11 Focus Not Obscured                      |
| A7  | Explanation         | Only the correct option is explained. No per-distractor reasoning, no images, no source, and copy repeats itself ("B is correct. Correct.").                                                                                                             | Baseline Q2 reveal text.                                                                                             | High     | Learning science: elaborative feedback              |
| A8  | Error capture       | "Why you missed" is asked only in some flows; Mark sheet shows an empty "Why you missed" card with no way to act.                                                                                                                                        | Mark sheet empty state.                                                                                              | Medium   | Actionable empty states                             |
| A9  | Screen reader       | No live region announces the verdict on reveal. Options are `aria-pressed` toggle buttons rather than a radio group.                                                                                                                                     | `QuizFlow.tsx`, `OptionButton.tsx`; DOM check found no `aria-live` in the quiz.                                      | High     | WCAG 4.1.3 Status Messages; ARIA radiogroup pattern |
| A10 | Log a GT            | Six fields on step 1, Platform as free text, two date pickers. Spec target is a median of 10 seconds per miss.                                                                                                                                           | /log on 375 px.                                                                                                      | High     | `06_UX.md` F5; form minimisation                    |
| A11 | Jargon              | "GT", "traps", "Mark sheet", "register", "Holding", "Solid" are unexplained. A new user cannot tell what "Mock tests" holds.                                                                                                                             | Bottom nav and /traps empty state.                                                                                   | Medium   | Match the user's language (Nielsen 2)               |
| A12 | Navigation          | Five equal tabs, no capture button. The IA in `06_UX.md` asks for four tabs with a centre "+ Log a miss". Settings takes a prime tab.                                                                                                                    | `BottomNav.tsx` `NAV_ITEMS`.                                                                                         | Medium   | Thumb-zone priority                                 |
| A13 | Home empty state    | Before any answers, the forecast shows seven zero bars and the register shows 19 rows of empty squares. It reads as broken, not as a promise.                                                                                                            | First visit, desktop Home.                                                                                           | Medium   | Progressive disclosure                              |
| A14 | Data density        | Subject names truncate ("Community Medi..."); register squares are about 8 px with a legend in 13 px.                                                                                                                                                    | Desktop Home register card.                                                                                          | Medium   | WCAG 1.4.12 Text Spacing; 2.5.8 Target Size         |
| A15 | Ruled-paper texture | Horizontal rules run behind card text on Home and Mark sheet, adding visual noise to numbers.                                                                                                                                                            | Mark sheet and forecast card screenshots.                                                                            | Low      | Figure-ground contrast                              |
| A16 | Offline             | `manifest.json` exists but there is no service worker, so the app does not install or work offline. Target users are on patchy 4G.                                                                                                                       | `public/` holds only `icon.svg`, `manifest.json`, `concept-index.json`.                                              | High     | PWA installability; Core Web Vitals                 |
| A17 | Scheduler           | Scheduling uses a small SM-2 (`traps.reschedule`). `ts-fsrs` is installed but unused.                                                                                                                                                                    | `README.md`, `PROJECT_STATE.md`.                                                                                     | Medium   | FSRS cuts reviews 20 to 30% for equal retention     |
| A18 | Trust signal        | Every question shows a grey "AI-reviewed" chip with no explanation, which may lower trust for a medical audience.                                                                                                                                        | Baseline header.                                                                                                     | High     | Transparency; `06_UX.md` trust strip                |
| A19 | Primary CTA         | Primary buttons are not full-width on mobile and sit mid-screen, outside the easy thumb zone.                                                                                                                                                            | Home on 375 px.                                                                                                      | Low      | Thumb-zone ergonomics                               |
| A20 | Motivation          | Streak shows as "1 day in a row" in small grey text; no goal, no daily target, no sense of progress toward exam day.                                                                                                                                     | Home and Mark sheet.                                                                                                 | Medium   | Self-determination theory: competence               |

## Competitive parity and differentiation

The incumbents win on **volume** (hours of video, tens of thousands of MCQs, a lakh-strong test series). Recall should not try to out-film them. It should match the study tools students cannot live without, then win on **memory, calibration and time** — what happens _after_ the lecture, where all three are weak.

**Parity: what the incumbents ship and where Recall stands**

| Capability                 | Marrow                                          | PrepLadder                          | DAMS                                    | Recall today                            | Recall target                                          |
| -------------------------- | ----------------------------------------------- | ----------------------------------- | --------------------------------------- | --------------------------------------- | ------------------------------------------------------ |
| Question bank size         | 18,500+ MCQs, PYQs, custom modules              | 5,000+ new MCQs in Version XI       | Thousands of PYQs with video solutions  | 5,472 shown, 6,067 in bank, AI-reviewed | 15,000+ clinician-reviewed by month 18                 |
| Grand tests and rank       | 130+ GTs, 1 lakh+ pan-India mock                | GTs and analytics                   | 5-level test series, AI rank comparison | None; logs other platforms' GTs         | Exam-pattern mocks (5 sections × 36 MCQs, timed) by Q3 |
| Exam-pattern practice      | 36-question custom modules, 42-minute exam mode | —                                   | Mini, class, subject, mock, grand       | Untimed 5- and 20-question sets         | Section mode with locked timer                         |
| Image, GIF and video MCQs  | Yes, #GIFBased tag                              | Yes                                 | Image and vignette Qs                   | Text only                               | Image MCQs Q2, video stems Q5                          |
| Video lectures             | 850+ hours                                      | \~280 h rapid revision + essentials | Live and recorded classes               | None                                    | Do not compete; 90-second concept clips only           |
| Notes and summaries        | Edition notes with images                       | Printed summary charts              | Handwritten notes                       | Concept note per concept                | Interactive one-page concept cards                     |
| Spaced repetition          | — (revision videos)                             | SPARK flashcards                    | —                                       | SM-2 schedule on every answer           | FSRS with visible memory model                         |
| Confidence and calibration | —                                               | —                                   | —                                       | Sure / Unsure / Guess on every answer   | Calibration coach and negative-marking simulator       |
| Error tagging              | —                                               | PYQ mapping and error flags         | —                                       | Miss reasons (partial)                  | Mistake taxonomy with remediation                      |
| Analytics                  | GT analytics by subject and topic               | Weak-area analytics                 | Video solutions plus analytics          | Accuracy by subject, retention          | Predicted retention per topic, time-to-exam plan       |
| Language                   | English                                         | English and Hinglish                | English and Hinglish                    | English                                 | Hinglish explanations Q4                               |
| Offline                    | Downloads                                       | Downloads                           | Downloads (reported flaky)              | None                                    | Offline PWA queue Q1                                   |
| Ratings signal             | 4.6 to 4.7 on Play, 1M+ installs                | —                                   | 3.3 on App Store (26 ratings)           | Pre-launch                              | —                                                      |

Feature sources: [Marrow on Google Play](https://play.google.com/store/apps/details?id=com.marrow), [Marrow 2026 pattern post](https://www.marrow.com/blog/neet-pg-2026-new-exam-pattern-and-how-marrow-is-adapting/), [PrepLadder Version XI features](https://www.prepladder.com/neet-pg-study-material/notifications/top-features-in-prepladder-version-xi-for-pg-2026), [DAMS on the App Store](https://apps.apple.com/us/app/id1263112084). A dash means the source page did not mention it.

**Differentiation: ten ideas the incumbents are not built to copy**

1. **Memory map.** A living heat map of all 19 subjects showing predicted recall today and on exam day, driven by FSRS. Students see forgetting, not just scores.
2. **Calibration coach.** Because every answer carries confidence, Recall can show "You are overconfident in Pharmacology: 31% of your Sure answers are wrong" and simulate the negative-marking cost on exam day.
3. **GT autopsy in 60 seconds.** Paste or photograph a GT result screen; Recall extracts the wrong questions' topics and turns them into a revision queue. It makes Recall the layer _on top of_ every platform the student already pays for.
4. **Exam-day countdown planner.** Enter the exam date and daily minutes; Recall back-plans coverage and revision so every subject peaks on exam day, and re-plans after a missed day without guilt.
5. **Two-minute micro-sessions.** Lock-screen widget and notification cards with one question each, for queues, canteens and ward rounds.
6. **Confusion pairs.** When a student mixes up two concepts (say, MEN 2A and 2B), Recall builds a side-by-side contrast card and interleaves them.
7. **Ask-the-explanation.** A grounded AI tutor that answers follow-ups only from reviewed notes and cites them, with a visible "not reviewed" label otherwise.
8. **Clinical image drills.** Fast swipe drills on X-rays, ECGs, slides and spotters, scheduled like any other card.
9. **Study rooms.** Small accountability groups with shared daily goals and no leaderboards, in keeping with the "no shaming" principle.
10. **Trust ledger.** Each question shows who reviewed it, when, the source and the edition. Incumbents rarely show this; for doctors it is a reason to switch.

Full pricing, an expanded feature matrix, student complaints and the newer AI-native competitors are in [COMPETITOR-TEARDOWN.md](COMPETITOR-TEARDOWN.md).

## Design principles and north-star metrics

One north star guides the roadmap: **concepts retained on exam day per minute studied.** Every feature should raise retention, cut wasted minutes, or both.

**Principles** (they extend the ranked list in `docs/06_UX.md`)

1. **Memory made visible.** Show what the student is about to forget, not only what they got wrong.
2. **Calm intensity.** Exam prep is high-stress; the interface is quiet, warm and fast. Motion explains change and never celebrates luck.
3. **One meaning per signal.** A colour, icon or word means one thing everywhere.
4. **Thumb first, keyboard fast.** Every core action works one-handed on a 360 px Android phone and has a key on desktop.
5. **Trust you can inspect.** Reviewer, source and date are one tap away on every item.
6. **Sidecar, not silo.** Recall plugs into whatever platform the student already uses.
7. **Accessible by default.** WCAG 2.2 AA is the floor, not a phase.

**Metrics, with targets for month 24**

| Metric                   | Definition                                            | Target                            |
| ------------------------ | ----------------------------------------------------- | --------------------------------- |
| Time to first question   | Landing to first answer                               | under 15 s                        |
| Day-7 / day-30 retention | Students active on day 7 and day 30                   | 45% / 25%                         |
| Daily queue completion   | Share of active days the due queue is cleared         | 70%                               |
| Retained concepts        | Recheck accuracy on items first seen 30+ days earlier | +15 pp over baseline              |
| Calibration error        | Gap between Sure-answer accuracy and 100%             | halve within 60 days of use       |
| Miss capture time        | Median seconds per logged miss                        | 10 s or less                      |
| Accessibility            | axe-core violations on core flows                     | 0 serious or critical             |
| Performance              | LCP and INP at p75 on a mid-range Android on 4G       | LCP under 2.5 s, INP under 200 ms |
| SUS score                | System Usability Scale, quarterly study               | 80+                               |

## 24-month roadmap

Four phases of two quarters each, January 2027 to December 2028. Each phase ends at a gate: the next phase starts only when the gate metric is met, so effort follows evidence. Audit item numbers (A1 to A20) show what each quarter fixes.

| Phase                | Dates           | Headline work                                                                                         | Gate to pass          |
| -------------------- | --------------- | ----------------------------------------------------------------------------------------------------- | --------------------- |
| 1. Trust and clarity | Jan to Jun 2027 | Two-tap answering, semantic colour, explanation v2, one design system, offline PWA, 10-second capture | SUS 70+, 10 s capture |
| 2. Parity            | Jul to Dec 2027 | Exam-pattern mocks, image MCQs, FSRS, memory map, countdown planner, grounded AI tutor                | Day-30 retention 20%  |
| 3. Differentiate     | Jan to Jun 2028 | GT autopsy, calibration coach, mistake ledger, Anki sync, confusion pairs, image drills               | Recheck +10 pp        |
| 4. Delight and scale | Jul to Dec 2028 | Widgets and native shell, study rooms, video stems, adaptive sessions, voice mode, NExT support       | Retained +15 pp       |

Phase 1 is highlighted because it is where the next six months go; each gate must be met before the next phase starts.

### Phase 1: Trust and clarity (Q1 to Q2 2027)

**Q1 2027 (Jan to Mar): fix the core question loop**

- Semantic colour: green plus tick for correct, red-pen plus cross for the student's wrong pick, neutral for the rest; blue only for primary actions (A1, A2).
- Two-tap answering: picking an option slides the confidence row up into the thumb zone directly under it; tapping Sure, Unsure or Guess submits (A4, A5).
- Sticky footer reserves its own height; the reveal scrolls the verdict into view (A6).
- Explanation v2: "Why B is right", collapsible "Why not A, C, D" with the student's pick expanded, the concept chip and source (A7).
- One-tap miss reason after every wrong answer, pre-selected to Guessed when confidence was Guess (A8).
- Screen-reader verdict announced through a polite live region; options become a radio group with arrow-key support (A9).
- Replace the "AI-reviewed" chip with a trust strip that opens the review record (A18).
- _Why first:_ this screen is seen 20 times a day. Every other improvement compounds on it.

**Q2 2027 (Apr to Jun): one design system, installable and offline**

- Merge the two token blocks into one tokens file (colour, type, space, radius, motion), with light, dark and high-contrast themes; update `DESIGN.md` to describe what ships (A3).
- Pick one type pairing (recommended: Source Serif 4 for stems and headings, the system UI face for interface) and subset it; drop Caveat except the logo mark.
- Build the component library in Storybook with every state, and run axe-core and visual regression on each component in CI.
- PWA: service worker, offline answer queue with background sync, install prompt after the third session (A16).
- Capture v2: "Log a miss" as a bottom sheet from a centre + button; platform chips remembered from the last log; batch mode for 30 misses in a row (A10, A12).
- Plain-language pass: "Mock tests" becomes "My tests", "traps" gets a one-line explainer, "register" becomes "Question map" (A11).
- **Gate 1:** time to first question under 15 s, miss capture median 10 s or less, zero serious axe violations, SUS 70+.

### Phase 2: Parity with the incumbents (Q3 to Q4 2027)

**Q3 2027 (Jul to Sep): exam-real practice**

- Exam-pattern mock mode: 180 questions in 5 locked sections of 36, a section timer, mark-for-review, and a question palette that matches the real exam's interface.
- Custom session builder: subject, topic, PYQ only, wrong only, unsure only, length.
- Image and clinical-photo MCQs with pinch-zoom and a high-contrast viewer.
- Results screen: score with negative marking, time per question, and a "where your marks went" breakdown.
- Countdown planner: enter the exam date and daily minutes, get back-planned daily targets that adapt to missed days (moved up from Q1 2028 because the AI-native apps already ship one). Content pipeline target: 10,000 reviewed questions.

**Q4 2027 (Oct to Dec): smarter memory and analytics**

- Switch the scheduler to FSRS (`ts-fsrs` is already a dependency) with a per-student optimiser after 400 reviews (A17).
- Memory map: a 19-subject heat map of predicted recall today and on exam day; tap a subject to drill into topics (A13, A14).
- Today screen v2: daily goal ring, minutes left, and a one-line reason on every queued item.
- Hinglish toggle for explanations, chosen per student. Commute mode: questions read aloud with big-button answers, matching PrepLadder's Audio QBank. Grounded AI tutor ("Ask why") answering only from reviewed notes, with citations and a clear unreviewed label (moved up from Q2 2028).
- Honest motivation: weekly recap card ("You kept 82% of last week's concepts"), streak freezes, no loss-shaming (A20).
- **Gate 2:** day-30 retention 20%+, daily queue completion 60%+, and 10,000 reviewed questions live.

### Phase 3: Differentiate (Q1 to Q2 2028)

**Q1 2028 (Jan to Mar): the sidecar features**

- GT autopsy: import a result screenshot or CSV from any platform; Recall maps each wrong question to a concept and builds a queue.
- Calibration coach: Sure-answer accuracy by subject, an overconfidence alert, and a negative-marking simulator that shows marks lost to confident errors.
- Mistake ledger: wrong answers grouped by why they were missed, each with its own fix (re-learn, contrast card, slow-read drill, retest).
- Notifications: one smart daily nudge at the student's chosen time, with the count due and minutes needed.

**Q2 2028 (Apr to Jun): learning-science depth**

- Anki import and export, so power users can bring their decks in and take Recall's cards out.
- Confusion pairs: automatic contrast cards and interleaved drills for concepts a student mixes up.
- Clinical image drills for X-ray, ECG, histology and spotters, scheduled by FSRS.
- Concept cards v2: one-page visual summaries with tables, mnemonics and "then vs now" guideline callouts.
- **Gate 3:** recheck accuracy +10 pp over baseline, calibration error down 30% after 60 days, NPS 40+.

### Phase 4: Delight and scale (Q3 to Q4 2028)

**Q3 2028 (Jul to Sep): everywhere the student is**

- Native shell (Capacitor or React Native) for home-screen and lock-screen widgets with one-question micro-sessions.
- Study rooms: groups of 3 to 8 with shared daily goals and a quiet presence indicator, no leaderboards.
- Video and GIF question stems, plus optional 90-second concept clips.

**Q4 2028 (Oct to Dec): personal and future-proof**

- Adaptive sessions that mix new, due and confusion-pair items to hit a target difficulty of about 85% success.
- Voice mode for hands-free revision (question read aloud, answer by letter).
- NExT and INI-CET pattern support, and a year-in-review report for each student.
- **Gate 4:** day-30 retention 25%+, SUS 80+, exam-day retained concepts +15 pp.

## Design system and accessibility standards

The design system should be a product with its own owner and changelog. The marked-answer-sheet idea is distinctive; v2 keeps it and makes it consistent.

**Design system v2 (Q2 2027)**

| Layer            | Standard                                                                                                                                                                                                                                  |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tokens           | One JSON source in the W3C Design Tokens format, compiled to CSS variables. Semantic names (`--color-correct`, `--color-wrong`, `--color-due`) over raw ones (`--pen`).                                                                   |
| Colour           | Correct = green + tick, wrong = red-pen + cross, due-to-slip = amber + clock, primary action = ink (or one brand blue, chosen once). Every pair meets 4.5:1 text and 3:1 non-text contrast in light, dark and high-contrast themes.       |
| Type             | Two families at most, variable, Latin subset, self-hosted. Fluid scale with `clamp()`; question stems 17 to 18 px, line height 1.55, max 68 characters a line.                                                                            |
| Space and layout | 4 px base, 8 px rhythm. Mobile single column; at 1024 px+ a two-column question view with the explanation in a right panel, as `06_UX.md` F4 describes.                                                                                   |
| Motion           | 120 to 240 ms, transform and opacity only. Meaningful motion: the confidence row slides up, a correct answer's tick draws in, the memory map eases between states. `prefers-reduced-motion` removes all of it.                            |
| Components       | Option, ConfidenceBar, VerdictBanner, ExplanationAccordion, TrustStrip, MemoryMap, ForecastChart, BottomSheet, SessionHeader, EmptyState. Each documented with all six states (default, hover, active, focus-visible, disabled, loading). |
| Charts           | One chart palette, colour-blind safe, every chart with a "Show as table" fallback (already started on Questions).                                                                                                                         |
| Icons            | Lucide only, 24 px on mobile nav, 20 px inline, always with a text label in navigation.                                                                                                                                                   |
| Haptics          | Short vibration on submit and on a wrong-but-sure answer on Android, off by default with reduced motion.                                                                                                                                  |

**WCAG 2.2 AA checklist for every release**

- 1.4.1 Use of Color: no state shown by colour alone (fixes A1).
- 1.4.3 and 1.4.11 Contrast: text 4.5:1, UI parts and chart marks 3:1.
- 1.4.10 Reflow and 1.4.12 Text Spacing: no truncation at 320 px or with 200% text (fixes A14).
- 2.4.7 Focus Visible and 2.4.11 Focus Not Obscured: sticky bars never cover the focused control (fixes A6).
- 2.5.7 Dragging Movements: any swipe drill also works with taps.
- 2.5.8 Target Size: 24 × 24 px minimum; Recall's own 44 px rule stays.
- 3.3.7 Redundant Entry: GT and capture forms remember previous values (fixes A10).
- 3.3.8 Accessible Authentication: email codes can be pasted; no cognitive test to sign in.
- 4.1.3 Status Messages: verdicts, saves and errors announced in live regions (fixes A9).

**How to keep it true:** axe-core in Playwright on every core flow (the `@axe-core/playwright` dependency is already installed), Lighthouse CI budgets, a quarterly screen-reader pass with TalkBack on Android, and a five-student usability test every month.

## Risks, dependencies and sources

**Risks**

| Risk                     | Effect                                                                            | Mitigation                                                                                  |
| ------------------------ | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Review throughput        | Parity on question count (15,000 reviewed) is the slowest item and gates Phase 2. | Invest in reviewer UX early; track reviewed items per reviewer-hour as a product metric.    |
| AI trust                 | Doctors may distrust "AI-reviewed" content and AI tutor answers.                  | Show the review record; ground the tutor in reviewed notes only; label anything unreviewed. |
| GT import rights         | Importing other platforms' results may raise content-rights questions.            | Store only topics and outcomes, never question text; get a legal review before Q1 2028.     |
| Scope creep toward video | Competing on lecture hours drains the team.                                       | Keep video to stems and 90-second clips; partner rather than produce.                       |
| Exam pattern changes     | NBEMS can change the format at short notice (as in 2026).                         | Keep mock mode configurable: sections, counts, timers and marking from data.                |
| Gamification drift       | Pressure to add XP, badges and leaderboards.                                      | Hold the line in `06_UX.md`; measure retention, not taps.                                   |

**Open questions for you**

- Is the primary accent ink (as `DESIGN.md` says) or blue (as the live app ships)? Phase 1 needs one answer.
- Is a native app in scope for 2028, or should Recall stay a PWA?
- Will Recall ever run its own all-India mock, or stay a sidecar to incumbents' GTs?

**Sources**

- Live app: [recall-neetpg.vercel.app](https://recall-neetpg.vercel.app/), guest mode, reviewed 11 December 2026.
- Repo: [noumenallabs/Recall](https://github.com/noumenallabs/Recall), commit 13670d6.
- [Marrow on Google Play](https://play.google.com/store/apps/details?id=com.marrow)
- [NEET-PG 2026: new exam pattern and how Marrow is adapting](https://www.marrow.com/blog/neet-pg-2026-new-exam-pattern-and-how-marrow-is-adapting/)
- [Top 10 features in PrepLadder Version XI for PG 2026](https://www.prepladder.com/neet-pg-study-material/notifications/top-features-in-prepladder-version-xi-for-pg-2026)
- [DAMS on the App Store](https://apps.apple.com/us/app/id1263112084)
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- [FSRS algorithm (open-spaced-repetition)](https://github.com/open-spaced-repetition/fsrs4anki)
- [W3C Design Tokens format](https://www.designtokens.org/)
