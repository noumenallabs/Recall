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
4. **A paper hides the app.** No brand bar or bottom tabs while answering (`/practice`, `/diagnostic`, `/hunt`, `/bank/practice`, `/recheck`, `/blind`, `/study`).
5. **One name per place.** The bottom-nav tab label and the page H1 match (`Home`, `Questions`, `Log a miss`, `Mark sheet`, `My tests`).

## Typography

- **Serif (`--font-serif`, also `--font-display`):** Source Serif 4 variable (`wght` + `opsz`, `font-optical-sizing: auto`; normal face preloaded, true italic face loaded on demand via `--font-serif-italic` with `preload: false` and `display: 'swap'`). `700` for student H1 via `--text-h1` (26px mobile, 28px at `>=960px`, `-0.015em`), section headings 17–18px, and big numerals; `400`/`600` for question stems 18.5px/1.45 and options 15–16.5px. Display exceptions: `.land-h1` (public landing page marketing hero, `clamp(36px, 5vw, 58px)`) and `.intro h1` (review desk heading, `39px`).
- **Question prose measure:** clinical stems and rationales (`.q2-stem`, `.q2-why`, `.student-stem`, `.student-rationale`) cap line length at `max-width: 65ch` with `text-wrap: pretty`.
- **UI (`--font-ui`):** platform system UI stack (`-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, system-ui, sans-serif`) for body 15px, meta 13px `--ink-2`, and caps labels 12px 700 tracking `.06em`.
- **Examiner pen (`--font-hand`):** Caveat 700, used strictly for short handwritten marks (verdicts, trap counts, circled win marks, "Cleared").
- Numerals that compare (rates, counts, progress) use `font-variant-numeric: tabular-nums`. Nothing interactive is smaller than 14px. Use these sizes; the design check caps off-scale `font-size` values at today's count.

## Colour tokens

All colours come from CSS variables in `app/globals.css`. No hard-coded hex, `rgb()` or `oklch()` values in components or feature stylesheets: `tests/design-tokens.test.mjs` fails the build if one appears (exceptions: `app/opengraph-image.tsx`, the `themeColor` in `app/layout.tsx`, and the internal `/lab` theme).

| Role | Light | Dark | Meaning |
|---|---|---|---|
| `--bg` | `#FFFFFF` | `#111318` | page canvas |
| `--surface` | `#FFFFFF` | `#171A21` | cards and sheets |
| `--surface-2` | `#F4F6FA` | `#1F232C` | subtle bands, search fields, tracks |
| `--ink` | `#15171C` | `#ECEEF3` | primary text |
| `--ink-2` | `#4A5060` | `#A9B0BF` | secondary text and meta |
| `--ink-3` | `#5F6676` | `#8B93A5` | muted text and placeholders (≥4.5:1 across `--bg`, `--surface`, `--surface-2`, `--accent-soft`, `--ok-soft`, and `--trap-soft` in both themes) |
| `--line` | `#DDE3EE` | `#2A2F3A` | card and chrome borders |
| `--line-strong` | `#C9D2E3` | `#3A4150` | decorative dividers, card frames, and chevrons |
| `--control-border` | `#7E8799` | `#6C758A` | interactive control borders and toggle off-state tracks (≥ 3:1 on `--bg`, `--surface`, `--surface-2`) |
| `--rule` | `#EEF2F8` | `#1C2029` | row dividers and bar tracks |
| `--accent` / `--ink-blue` | `#2340C8` | `#93A5FF` | one primary action per screen, links, selected states, blue-pen wins |
| `--accent-ink` | `#FFFFFF` | `#111318` | text on `--accent` |
| `--accent-soft` | `#EEF1FC` | `#1E2440` | selected chip/tile fills |
| `--focus` | `#2340C8` | `#93A5FF` | 2px focus ring + 2px offset |
| `--trap` / `--pen` / `--chart-wrong` | `#C81E33` | `#FF7385` | marks lost: sure-and-wrong, traps, chosen wrong option, "Delete everything" |
| `--pen-ink` | `#FFFFFF` | `#111318` | text on a `--pen` fill (white on the dark pen is only 2.5:1) |
| `--trap-soft` | `#FDECEE` | `#3A1A20` | wrong option / trap pill fill |
| `--ok` / `--chart-right` | `#1F7A4D` | `#7CD3A4` | right answers (always paired with word or icon) |
| `--ok-soft` | `#E4F3EA` | `#17301F` | right option fill |
| `--ink-blue-soft` | `#A9B7E8` | `#3C4A85` | soft blue-pen decorative marks |
| `--chart-hold` | `#5A73CC` | `#6D82D4` | upcoming scheduled review bars (≥ 3:1 on `--bg`, `--surface`, `--surface-2`) |
| `--chart-unseen` | `var(--control-border)` | `var(--control-border)` | unseen concept matrix cells and legend swatches (≥ 3:1 on `--surface`) |
| `--scrim` | `rgb(21 23 28 / .5)` | `rgb(0 0 0 / .6)` | behind sheets, dialogs and the home tour spotlight |

High-contrast overrides are defined in `app/globals.css` under `@media (prefers-contrast: more)`.

## Subject marks

Each subject has one mark: a Lucide glyph in the subject's own colour with a short pen stroke under it, like a margin note on an answer sheet (`components/ui/SubjectMark.tsx`). It is decorative (`aria-hidden`): the subject's name is always written beside it. Sizes: 34px in list rows (`/bank`), 56px beside a subject page H1, 18px at the top of a Home treemap tile (hidden on tiles too small for it; the treemap is drawn a little taller on phones to make room).

- Subject colours are for identity only. They never mean right, wrong or progress, and never fill a button or a chart bar.
- Hues run in syllabus order, warm from Anatomy to Pharmacology and cool from Microbiology to Radiology, so neighbours in a list stay apart. Every light value is at least 4:1 on white; every dark value is at least 7:1 on `--surface`.

| Subject | Glyph | Token | Light | Dark |
|---|---|---|---|---|
| Anatomy | `Skull` | `--subject-anatomy` | `#B85207` | `#E3956C` |
| Physiology | `HeartPulse` | `--subject-physiology` | `#8F3700` | `#F3AC75` |
| Biochemistry | `FlaskConical` | `--subject-biochemistry` | `#AC5F00` | `#D99D5A` |
| Pathology | `Microscope` | `--subject-pathology` | `#814500` | `#E5B568` |
| Pharmacology | `Pill` | `--subject-pharmacology` | `#996C00` | `#C8A753` |
| Microbiology | `Germ` | `--subject-microbiology` | `#006B72` | `#56D3D6` |
| Forensic Medicine | `FingerprintPattern` | `--subject-forensic-medicine` | `#008AA1` | `#3FBECE` |
| Community Medicine | `UsersRound` | `--subject-community-medicine` | `#00658A` | `#5DCFEC` |
| ENT | `Ear` | `--subject-ent` | `#0083B8` | `#53B9E0` |
| Ophthalmology | `Eye` | `--subject-ophthalmology` | `#005D9D` | `#74C8FC` |
| Medicine | `Stethoscope` | `--subject-medicine` | `#0278C7` | `#70B1ED` |
| Surgery | `Scissors` | `--subject-surgery` | `#1351A6` | `#91C0FF` |
| Obstetrics & Gynaecology | `Venus` | `--subject-obstetrics-and-gynaecology` | `#4F6DCC` | `#8DA8F1` |
| Paediatrics | `Baby` | `--subject-paediatrics` | `#4546A6` | `#ADB7FF` |
| Orthopaedics | `Bone` | `--subject-orthopaedics` | `#7262C6` | `#A7A0EC` |
| Dermatology | `Hand` | `--subject-dermatology` | `#623B9B` | `#C7AEFB` |
| Psychiatry | `Brain` | `--subject-psychiatry` | `#8E57B6` | `#BF97E0` |
| Anaesthesia | `Syringe` | `--subject-anaesthesia` | `#773289` | `#DCA7EB` |
| Radiology | `Radiation` | `--subject-radiology` | `#A34F9F` | `#D191CD` |

## Shape, spacing, elevation

- **Radii:** `--radius-s` 8px (buttons, inputs, compact options), `--radius-m` 12px (cards, search bars, segmented tracks, question options), 999px pill (filter chips and status badges), 50% for round marks. The design check caps other raw radii at today's count; lower the cap in `tests/design-tokens.test.mjs` when you clean one up, never raise it.
- **Spacing:** `--space-1`…`--space-8` = 4, 8, 12, 16, 20, 24, 32, 48px.
- **Elevation:** `--shadow-1` (cards that lift), `--shadow-sheet` (bottom sheets), `--shadow-pop` (popovers and the tour card). Nothing else casts a shadow.
- **Motion:** `--dur-fast` 80ms (tactile press feedback on tabs and options), `--dur-base` 150ms (progress fills, switches, chevrons, sheets, toasts, and rationale reveals), `--dur-slow` 200ms (home tour spotlight movement), paired with `--ease-out` (`cubic-bezier(.2,.7,.2,1)`). Student stylesheets animate only `transform` and `opacity` and resolve immediately under `prefers-reduced-motion: reduce`; `tests/design-tokens.test.mjs` guards both rules.
- **Mobile app bar:** 52px tall, serif 21px wordmark on the left, at most one 44px icon button on the right (Settings gear on `/`, Export download on `/progress`, none elsewhere). Desktop uses `TopNav`.
- **Focus header:** 56px tall, 44px close button (`Leave paper`), 4px segmented progress strip, tabular `{n}/{total}` count.
- **Touch targets:** 44px minimum on interactive controls.

## Accessibility & craft rules

- Every chart carries `role="img"` and a natural-language `aria-label`. No SVG `<filter>` primitives.
- Choosing a confidence level never grades; only **Check answer** (or Enter) submits.
- Green (`--ok`) is never used alone; always pair with text or a check icon.
- Motion uses only transform/opacity and respects `prefers-reduced-motion`.
- Copy is plain, candid, second person, with no hype or exclamation marks. Provenance copy states real review state only.

## Changelog

- 2026-12-13: v3. Fixed dark values and radii to match the code; added subject marks and `--subject-*` colours, `--pen-ink`, `--scrim`, `--shadow-pop`; `--font-display` now resolves to Source Serif 4 (it pointed at an undefined variable, so big numerals fell back to sans); added the design check in `tests/design-tokens.test.mjs`. The fuller reference, with component previews, is the "Recall Design System" artifact (https://claude.ai/artifact/BQEtn3z7Jma13uMX5hnBKK).
- 2026-12-12: v2 (Round 2 "Same Recall, less reading"). Aligned tokens with `app/globals.css` (Source Serif 4 + system UI + Caveat, `--accent` blue, `--ink-3`, `--trap` crimson, `--chart-*`), codified the five rules, mobile app bar, focus paper header, and eight redesigned student screens.
- 2026-12-09: v1. Initial marked-answer-sheet system.
