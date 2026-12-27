# Recall: design system

Single source of truth for the student app and the review desk. Matches `app/globals.css` and the Round 2 redesign ("Same Recall, less reading").

## Discovery

- **Artifact:** a mobile-first study utility used on Android phones over patchy 4G.
- **Who:** NEET-PG and INI-CET aspirants between Grand Tests. They practise daily papers, clear sure-and-wrong traps, and log misses from external tests.
- **Primary actions:** finish today's paper or baseline, redo sure-and-wrong traps, log a miss in seconds.
- **Adjectives:** candid, exacting, quick, calm.
- **Essence:** marked answer sheet.

## The five rules

1. **One job per screen**, and its primary button above the fold.
2. **Numbers before sentences.** A count, ring, or bar says it faster than a paragraph.
3. **Red and the red pen mean marks lost. Wins get the blue pen.**
4. **A paper hides the app.** No brand bar or bottom tabs while answering or on focus paths (`/study`, `/hunt`, `/practice`, `/diagnostic`, `/recheck`, `/blind`, `/bank/practice`, `/onboarding`, `/mock`, `/mock/review`).
5. **One name per place.** The bottom-nav tab label and the page H1 match (`Home`, `Questions`, `My tests`, `Mark sheet`).

## Typography

- **Serif (`--font-serif`, also `--font-display`):** Source Serif 4 variable (`wght` + `opsz`, `font-optical-sizing: auto`; normal face preloaded, true italic face loaded on demand via `--font-serif-italic` with `preload: false` and `display: 'swap'`). `700` for student H1 via `--text-h1` (26px mobile, 28px at `>=960px`, `-0.015em`), section headings 17–18px, and big numerals; `400`/`600` for question stems 18.5px/1.45 and options 15–16.5px. Display exceptions: `.land-h1` (public landing page marketing hero, `clamp(36px, 5vw, 58px)`) and `.intro h1` (review desk heading, `39px`).
- **Question prose measure:** clinical stems and rationales (`.q2-stem`, `.q2-why`, `.student-stem`, `.student-rationale`) cap line length at `max-width: 65ch` with `text-wrap: pretty`.
- **UI (`--font-ui`):** platform system UI stack (`-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, system-ui, sans-serif`) for body 15px, meta 13px `--ink-2`, and caps labels 12px 700 tracking `.06em`.
- **Examiner pen (`--font-hand`):** Caveat 700, used strictly for short handwritten marks (verdicts, trap counts, circled win marks, "Cleared").
- Numerals that compare (rates, counts, progress) use `font-variant-numeric: tabular-nums`. Nothing interactive is smaller than 14px. Use these sizes; the design check caps off-scale `font-size` values at today's count.

## Colour tokens

All colours come from CSS variables in `app/globals.css`. No hard-coded hex, `rgb()` or `oklch()` values in components or feature stylesheets: `tests/design-tokens.test.mjs` fails the build if one appears (exceptions: `app/opengraph-image.tsx`, the `themeColor` in `app/layout.tsx`, and the internal `/lab` theme).

| Role                                 | Light                   | Dark                    | Meaning                                                                                                                                        |
| ------------------------------------ | ----------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `--bg`                               | `#FFFFFF`               | `#111318`               | page canvas                                                                                                                                    |
| `--surface`                          | `#FFFFFF`               | `#171A21`               | cards and sheets                                                                                                                               |
| `--surface-2`                        | `#F4F6FA`               | `#1F232C`               | subtle bands, search fields, tracks                                                                                                            |
| `--ink`                              | `#15171C`               | `#ECEEF3`               | primary text                                                                                                                                   |
| `--ink-2`                            | `#4A5060`               | `#A9B0BF`               | secondary text and meta                                                                                                                        |
| `--ink-3`                            | `#5F6676`               | `#8B93A5`               | muted text and placeholders (≥4.5:1 across `--bg`, `--surface`, `--surface-2`, `--accent-soft`, `--ok-soft`, and `--trap-soft` in both themes) |
| `--line`                             | `#DDE3EE`               | `#2A2F3A`               | card and chrome borders                                                                                                                        |
| `--line-strong`                      | `#C9D2E3`               | `#3A4150`               | decorative dividers, card frames, and chevrons                                                                                                 |
| `--control-border`                   | `#7E8799`               | `#6C758A`               | interactive control borders and toggle off-state tracks (≥ 3:1 on `--bg`, `--surface`, `--surface-2`)                                          |
| `--rule`                             | `#EEF2F8`               | `#1C2029`               | row dividers and bar tracks                                                                                                                    |
| `--accent` / `--ink-blue`            | `#2340C8`               | `#93A5FF`               | one primary action per screen, links, selected states, blue-pen wins                                                                           |
| `--accent-ink`                       | `#FFFFFF`               | `#111318`               | text on `--accent`                                                                                                                             |
| `--accent-soft`                      | `#EEF1FC`               | `#1E2440`               | selected chip/tile fills                                                                                                                       |
| `--focus`                            | `#2340C8`               | `#93A5FF`               | 2px focus ring + 2px offset                                                                                                                    |
| `--trap` / `--pen` / `--chart-wrong` | `#C81E33`               | `#FF7385`               | marks lost: sure-and-wrong, traps, chosen wrong option, "Delete everything"                                                                    |
| `--pen-ink`                          | `#FFFFFF`               | `#111318`               | text on a `--pen` fill (white on the dark pen is only 2.5:1)                                                                                   |
| `--trap-soft`                        | `#FDECEE`               | `#3A1A20`               | wrong option / trap pill fill                                                                                                                  |
| `--ok` / `--chart-right`             | `#1F7A4D`               | `#7CD3A4`               | right answers (always paired with word or icon)                                                                                                |
| `--ok-soft`                          | `#E4F3EA`               | `#17301F`               | right option fill                                                                                                                              |
| `--ink-blue-soft`                    | `#A9B7E8`               | `#3C4A85`               | soft blue-pen decorative marks                                                                                                                 |
| `--chart-hold`                       | `#5A73CC`               | `#6D82D4`               | upcoming scheduled review bars (≥ 3:1 on `--bg`, `--surface`, `--surface-2`)                                                                   |
| `--chart-unseen`                     | `var(--control-border)` | `var(--control-border)` | unseen concept matrix cells and legend swatches (≥ 3:1 on `--surface`)                                                                         |
| `--scrim`                            | `rgb(21 23 28 / .5)`    | `rgb(0 0 0 / .6)`       | behind sheets, dialogs and the home tour spotlight                                                                                             |

High-contrast overrides are defined in `app/globals.css` under `@media (prefers-contrast: more)`.

Forced-colors and Windows High Contrast overrides live in `app/styles/forced-colors.css`, imported last in `app/layout.tsx` (after `app/styles/redesign-screens.css`) so rules win via natural cascade without `!important`. All rules are wrapped inside `@media (forced-colors: active)` and use only standard CSS system color keywords (`Canvas`, `CanvasText`, `Highlight`, `HighlightText`, `ButtonText`, `ButtonBorder`, `LinkText`) to preserve toggle switches, active navigation underlines, selected/graded cards and options, progress bars, and due treemap tiles while keeping default light, dark, and `prefers-contrast: more` themes unchanged. Avoid `forced-color-adjust: none` on containers or text elements.

## Subject marks

Each subject has one mark: a Lucide glyph in the subject's own colour with a short pen stroke under it, like a margin note on an answer sheet (`components/ui/SubjectMark.tsx`). It is decorative (`aria-hidden`): the subject's name is always written beside it. Sizes: 34px in list rows (`/bank`), 56px beside a subject page H1, 18px at the top of a Home treemap tile (hidden on tiles too small for it; the treemap is drawn a little taller on phones to make room).

- Subject colours are for identity only. They never mean right, wrong or progress, and never fill a button or a chart bar.
- Hues run in syllabus order, warm from Anatomy to Pharmacology and cool from Microbiology to Radiology, so neighbours in a list stay apart. Every light value is at least 4:1 on white; every dark value is at least 7:1 on `--surface`.

| Subject                  | Glyph                | Token                                  | Light     | Dark      |
| ------------------------ | -------------------- | -------------------------------------- | --------- | --------- |
| Anatomy                  | `Skull`              | `--subject-anatomy`                    | `#B85207` | `#E3956C` |
| Physiology               | `HeartPulse`         | `--subject-physiology`                 | `#8F3700` | `#F3AC75` |
| Biochemistry             | `FlaskConical`       | `--subject-biochemistry`               | `#AC5F00` | `#D99D5A` |
| Pathology                | `Microscope`         | `--subject-pathology`                  | `#814500` | `#E5B568` |
| Pharmacology             | `Pill`               | `--subject-pharmacology`               | `#996C00` | `#C8A753` |
| Microbiology             | `Germ`               | `--subject-microbiology`               | `#006B72` | `#56D3D6` |
| Forensic Medicine        | `FingerprintPattern` | `--subject-forensic-medicine`          | `#008AA1` | `#3FBECE` |
| Community Medicine       | `UsersRound`         | `--subject-community-medicine`         | `#00658A` | `#5DCFEC` |
| ENT                      | `Ear`                | `--subject-ent`                        | `#0083B8` | `#53B9E0` |
| Ophthalmology            | `Eye`                | `--subject-ophthalmology`              | `#005D9D` | `#74C8FC` |
| Medicine                 | `Stethoscope`        | `--subject-medicine`                   | `#0278C7` | `#70B1ED` |
| Surgery                  | `Scissors`           | `--subject-surgery`                    | `#1351A6` | `#91C0FF` |
| Obstetrics & Gynaecology | `Venus`              | `--subject-obstetrics-and-gynaecology` | `#4F6DCC` | `#8DA8F1` |
| Paediatrics              | `Baby`               | `--subject-paediatrics`                | `#4546A6` | `#ADB7FF` |
| Orthopaedics             | `Bone`               | `--subject-orthopaedics`               | `#7262C6` | `#A7A0EC` |
| Dermatology              | `Hand`               | `--subject-dermatology`                | `#623B9B` | `#C7AEFB` |
| Psychiatry               | `Brain`              | `--subject-psychiatry`                 | `#8E57B6` | `#BF97E0` |
| Anaesthesia              | `Syringe`            | `--subject-anaesthesia`                | `#773289` | `#DCA7EB` |
| Radiology                | `Radiation`          | `--subject-radiology`                  | `#A34F9F` | `#D191CD` |

## Shape, spacing, elevation

- **Radii:** `--radius-s` 8px (buttons, inputs, compact options), `--radius-m` 12px (cards, search bars, segmented tracks, question options), 999px pill (filter chips and status badges), 50% for round marks. The design check caps other raw radii at today's count; lower the cap in `tests/design-tokens.test.mjs` when you clean one up, never raise it.
- **Spacing:** `--space-1`…`--space-8` = 4, 8, 12, 16, 20, 24, 32, 48px.
- **Elevation:** `--shadow-1` (cards that lift), `--shadow-sheet` (bottom sheets), `--shadow-pop` (popovers and the tour card), each with dark-mode overrides. Nothing else casts a shadow; inset borders and focus rings use `--ring-*` hairline tokens.
- **Stacking (`--z-*`):** `--z-base` (1), `--z-sticky` (10), `--z-nav` (20), `--z-popover` (30), `--z-modal` (40), `--z-tour` (80). No raw `z-index` values in student CSS.
- **Motion:** `--dur-fast` 80ms (tactile press feedback on tabs and options), `--dur-base` 150ms (progress fills, switches, chevrons, sheets, toasts, disclosures, and rationale reveals), `--dur-slow` 200ms (home tour spotlight movement), paired with `--ease-out` (`cubic-bezier(.2,.7,.2,1)`). Student stylesheets animate only `transform` and `opacity` — with narrowly scoped exceptions for discrete top-layer dialog properties (`display`, `overlay`) on `.ui-sheet` / `.ui-sheet::backdrop` and feature-gated disclosure sizing (`block-size`, `content-visibility`) on `::details-content` — and resolve immediately under `prefers-reduced-motion: reduce`; `tests/design-tokens.test.mjs` guards both rules.
- **Mobile app bar:** 52px tall, serif 21px wordmark on the left, persistent 44px utility icon buttons on the right (Settings gear on every non-focus route, plus optional Guide `?` button when enabled). Desktop uses `TopNav`.
- **Focus header:** 56px tall, 44px close button (`Leave paper`, or `Leave baseline` in diagnostic mode), 4px segmented progress strip (switching to a continuous progress bar when `total > 25` in paged runs) with optional paged `runStatus` text and tabular `{n}/{total}` count, plus `ReadingControlsButton` and optional `ExamTools` (Labs/Calc) toggles on the right.
- **Touch targets:** 44px minimum on interactive controls.

## Desktop layout & breakpoints

- **Single-column reading measure:** `--gutter: max(var(--space-4), calc(50% - 280px))` keeps prose, question stems, and forms in a comfortable 560px reading column on desktop while maintaining 16px side gutters on phones.
- **Breakpoints:**
  - `640px`: narrow-mobile CTA stacking switches to inline actions; secondary metadata expands.
  - `720px`: intermediate layout expansion for multi-column option/stat bands.
  - `900px`: wide review and table layouts expand horizontally.
  - `960px`: primary mobile-to-desktop chrome switch — `BottomNav` hides (`display: none`), `TopNav` appears inside `StudentAppBar`, sticky bottom padding clears, and Home switches to a 2-column grid (`grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)`).
  - `1100px`: wide desktop container ceiling for multi-panel layouts.
- **Grids:** Home uses `minmax(0, 1fr) minmax(0, 1fr)` at `>=960px`; Progress and Questions stat bands use `repeat(3, minmax(0, 1fr))`; every grid child sets `min-width: 0` so long titles or inline bars never expand a track past the viewport.

## Motion

- **Easing:** `--ease-out: cubic-bezier(.2,.7,.2,1)` for UI transitions and entrances; `cubic-bezier(0.22, 1, 0.36, 1)` for `recall-pen-draw` strokes.
- **Durations:**
  - `80ms ease` (`transform`, `opacity`): immediate press/tap feedback on interactive controls.
  - `120ms ease` (`opacity`): main-content view transitions.
  - `150ms var(--ease-out)`: symmetric `.ui-sheet` / `.ui-sheet::backdrop` top-layer transitions (`@starting-style` + `transition-behavior: allow-discrete`), feature-gated `<details>::details-content` expand/collapse (`interpolate-size: allow-keywords`), `ui-rise` toast/rationale entrance, progress bar width fill, and option/card hover transforms.
  - `180ms` (`110ms` / `105ms` with `95ms` delay on paired strokes): `recall-pen-draw` examiner check and cross marks.
  - `200ms ease`: home tour spotlight repositioning.
  - `800ms linear infinite`: `ui-spin` button loading spinner.
  - `900ms ease-in-out infinite alternate`: `ui-nav-pending` navigation pending indicator.
- **Reduced motion:** `@media (prefers-reduced-motion: reduce)` clamps all animations and transitions — including `.ui-sheet::backdrop` and `details::details-content` — to `0.01ms` (`animation: none` on pen strokes) so motion is never required to understand state.

## Component specs & states

Live specimens for every primitive and chart live in `/kit`, and all 23 student routes live in `/preview/[screen]` (both gated behind `LOCAL_KIT=1`). `tests/design-tokens.test.mjs` fails the build if any `components/ui/*`, `components/student/charts/*`, or `app/(student)/**/page.tsx` file is unregistered or missing from `DESIGN.md`.

### UI primitives (`components/ui/*`)

| Module             | Exports                                                | Key props & states                                                                                                                                                                                                                                                                                                            |
| ------------------ | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AppBar`           | `AppBar`                                               | `title`, `as`, `backHref`, `backLabel`, `lead`, `right`; 52px mobile bar.                                                                                                                                                                                                                                                     |
| `StudentAppBar`    | `StudentAppBar`                                        | Production chrome bar; hides on all 10 focus paths (`/study`, `/hunt`, `/practice`, `/diagnostic`, `/recheck`, `/blind`, `/bank/practice`, `/onboarding`, `/mock`, `/mock/review`); renders mobile Settings gear on every non-focus route plus optional Guide (`showGuide`); supports `pathnameOverride` and `inline` for QA. |
| `BookmarkButton`   | `BookmarkButton`                                       | Save toggle for a question: a constant `Save` label with `aria-pressed`, and a filled icon when saved. `itemLabel` names the question in lists.                                                                                                                                                                               |
| `BottomNav`        | `BottomNav`, `TopNav`, `isFocusPath`, `isActivePath`   | 4 tabs (`Home`, `Questions`, `My tests`, `Mark sheet`); `TopNav` adds `Settings` (+ optional `Guide` via `showGuide`); hides on all 10 focus paths; supports `inline` and `activePath`.                                                                                                                                       |
| `Button`           | `Button`, `LinkButton`, `buttonClassName`              | `variant`: `primary`, `secondary`, `ghost`, `danger-ghost`; `size`: `md` (44px), `lg` (52px full-width); `loading`, `disabled`.                                                                                                                                                                                               |
| `Card`             | `Card`                                                 | `as` (`div`/`section`/`article`), `padding`: `none`, `sm` (12px), `md` (20px), `lg` (24px).                                                                                                                                                                                                                                   |
| `Chip`             | `Chip`, `Tag`                                          | Interactive filter `Chip` (`selected`, `aria-pressed`, 44px target) and non-interactive pill `Tag`.                                                                                                                                                                                                                           |
| `ConfidenceStrip`  | `ConfidenceStrip`, `formatIntervalDays`                | 3-choice confidence selector (`sure`, `unsure`, `guess`) with optional interval previews; never submits grading.                                                                                                                                                                                                              |
| `DetailShell`      | `DetailShell`                                          | Shared Round 2 drill-down layout (`backHref`, `backLabel`, `title`, optional `subject` with `SubjectMark`, `kicker`, `tags`, `subtitle`, `action`, `width`: `narrow` 760px / `wide` 1040px); 44px back link with left chevron.                                                                                                |
| `EmptyState`       | `EmptyState`                                           | `title`, `body`, optional `action` button.                                                                                                                                                                                                                                                                                    |
| `Field`            | `TextField`, `NumberField`, `DateField`, `SelectField` | `label`, `hint`, `error`, native validation and 44px+ input targets.                                                                                                                                                                                                                                                          |
| `FileUploadButton` | `FileUploadButton`                                     | Hidden `<input type="file">` triggered by `Button` (`accept`, `inputId`, `onFileSelect`, `loading`, `disabled`).                                                                                                                                                                                                              |
| `LiveRegion`       | `LiveRegionProvider`, `useAnnouncer`                   | Always-mounted visually hidden polite (`role="status"`) and assertive (`role="alert"`) screen-reader live regions with debounced re-announcement.                                                                                                                                                                             |
| `OptionButton`     | `OptionButton`                                         | `letter`, `state`: `idle`, `selected`, `correct`, `wrong`, `dimmed`; `compact` modifier for dense review lists.                                                                                                                                                                                                               |
| `Palette`          | `Palette`                                              | Mock question navigator with `all`/`marked`/`unanswered` filter chips and `unanswered`/`answered`/`marked`/`current` cell states.                                                                                                                                                                                             |
| `PendingLink`      | `PendingLink`                                          | Next.js `Link` wrapper reading `useLinkStatus()` to render an inline spinner (`compact`) and set `aria-busy` while navigation is pending.                                                                                                                                                                                     |
| `Progress`         | `Progress`                                             | Accessible progress bar (`label`, `value` 0–100) with 150ms `--ease-out` width transition.                                                                                                                                                                                                                                    |
| `PwaManager`       | `PwaManager`                                           | Service worker registration, offline banner, and 3rd-session install prompt; supports `previewState` (`offline`/`install`) in `/kit`.                                                                                                                                                                                         |
| `RadioGroup`       | `RadioGroup`, `useRovingRadioGroup`                    | Accessible `role="radiogroup"` container and roving-`tabIndex` hook (`options`, `value`, `onChange`, `disabled`, arrow/Home/End keys).                                                                                                                                                                                        |
| `ReviewBadge`      | `ReviewBadge`                                          | Provenance status badge indicating review state.                                                                                                                                                                                                                                                                              |
| `SegmentedTabs`    | `SegmentedTabs`                                        | Segmented control supporting `mode`: `tablist`, `radiogroup`, or `nav` links, `size`: `default`/`compact`, optional `count`, and roving keyboard navigation.                                                                                                                                                                  |
| `ShareBar`         | `ShareBar`                                             | Horizontal percentage bar (`percent`, `isCorrect`, `isPicked`) showing peer option distribution.                                                                                                                                                                                                                              |
| `Sheet`            | `Sheet`                                                | Modal bottom sheet (`open`, `onClose`, `title`) with `--scrim` backdrop and `--shadow-sheet`.                                                                                                                                                                                                                                 |
| `Skeleton`         | `Skeleton`, `SkeletonContainer`                        | `aria-hidden` loading placeholder (`width`, `height`, `radius`: `sm`/`md`/`pill`/`circle`) paired with `role="status"` `SkeletonContainer`.                                                                                                                                                                                   |
| `Stat`             | `Stat`                                                 | Tabular display numeral (`label`, `value`, `delta`, `tone`: `default`/`trap`).                                                                                                                                                                                                                                                |
| `SubjectMark`      | `SubjectMark`                                          | Decorative Lucide glyph + pen stroke in `--subject-*` colour (`size`: 18, 34, 56).                                                                                                                                                                                                                                            |
| `Tabs`             | `Tabs`                                                 | Controlled or uncontrolled `role="tablist"` + `role="tabpanel"` (`items`, `label`, `value`/`defaultValue`, `onValueChange`, `size`, `keepMounted`) with arrow/Home/End navigation.                                                                                                                                            |
| `Timeline`         | `Timeline`                                             | Vertical status list (`steps` with `done`, `current`, `pending` states, `timestamp`, `detail`).                                                                                                                                                                                                                               |
| `Toast`            | `ToastProvider`, `useToast`                            | Transient polite status toast (`ui-rise` 150ms).                                                                                                                                                                                                                                                                              |

### Student charts (`components/student/charts/*`)

| Module            | Role & accessibility                                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BaselineRing`    | 76×76 segmented progress ring (<=40 segments, continuous fallback >40); `role="img"` with natural-language `aria-label`.                                                  |
| `TwoWeeks`        | 14-column past/future ledger (7 days done stacked right/wrong hatch + 7 days due on `--surface-2`); `role="img"` SVG.                                                     |
| `SubjectTreemap`  | Squarified subject bank treemap with `SubjectMark` glyphs and due-review indicators; container-query responsive labels.                                                   |
| `CoverageBar`     | Stacked percentage-width SVG bar (`right`, `wrong` hatch, `unseen`) + `CoverageLegend`; `role="img"` with `aria-label`.                                                   |
| `AnswerStrip`     | Answer-order glyph strip pairing shape (check, dashed circle, cross, ringed cross) with colour + `ChartTip`.                                                              |
| `ChartTip`        | Shared hover and keyboard-focus tooltip wrapper reading `data-tip` and `data-tip-label`.                                                                                  |
| `AccuracyTrend`   | Daily accuracy line with 14, 30 and 60 day chips, keyboard-focusable points and a **Show as table** disclosure; draws a line only after enough active days.               |
| `MockScoreTrend`  | Submitted mock marks over time; each point links to that mock's review, with a **Show as table** disclosure.                                                              |
| `ConceptExplorer` | Filterable, keyboard-navigable `role="group"` button grid with roving `tabIndex`, per-cell SVG state marks, docked inspector strip, search input, and `CoverageBar` list. |

## Accessibility & craft rules

- Static SVG charts carry `role="img"` and a natural-language `aria-label`; interactive grids like `ConceptExplorer` use a keyboard-navigable `role="group"` button grid with roving `tabIndex`, per-cell accessible labels, and decorative per-cell SVG marks. No SVG `<filter>` primitives.
- Choosing a confidence level never grades; only **Check answer** (or Enter) submits.
- Green (`--ok`) is never used alone; always pair with text or a check icon.
- Motion uses only transform/opacity and respects `prefers-reduced-motion`.
- Copy is plain, candid, second person, with no hype or exclamation marks. Provenance copy states real review state only.

## Changelog

- 2026-12-27: v5. Synced `DESIGN.md` with shipped components (4 `BottomNav` tabs, 9 `FOCUS_PATHS` including `/mock/review`, persistent mobile `Settings` + optional `Guide` in `StudentAppBar`, `FocusHeader` tools/paged `runStatus`/continuous bar above 25 items, `ConceptExplorer` keyboard-navigable `role="group"` button grid, all 27 `components/ui/*` primitives, and all 22 student routes); tightened token and inline-style ratchets to zero slack with lower-bound assertions and added automated `DESIGN.md` spec-parity checks in `tests/design-tokens.test.mjs`.
- 2026-12-19: v4. Upgraded `/kit` and `/preview/[screen]` (`LOCAL_KIT=1`) into a complete in-repo design system lab covering live tokens, all 20 `components/ui/*` primitives, all 7 `components/student/charts/*` modules, and all 21 student routes with `StudentAppBar`; replaced the external artifact reference with in-repo component, motion, and desktop layout rules; extended `tests/design-tokens.test.mjs` with automated parity checks.
- 2026-12-13: v3. Fixed dark values and radii to match the code; added subject marks and `--subject-*` colours, `--pen-ink`, `--scrim`, `--shadow-pop`; `--font-display` now resolves to Source Serif 4 (it pointed at an undefined variable, so big numerals fell back to sans); added the design check in `tests/design-tokens.test.mjs`.
- 2026-12-12: v2 (Round 2 "Same Recall, less reading"). Aligned tokens with `app/globals.css` (Source Serif 4 + system UI + Caveat, `--accent` blue, `--ink-3`, `--trap` crimson, `--chart-*`), codified the five rules, mobile app bar, focus paper header, and eight redesigned student screens.
- 2026-12-09: v1. Initial marked-answer-sheet system.
