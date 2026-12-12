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

- **Serif (`--font-serif`):** Source Serif 4 (`700` for H1 26–28px `-0.015em`, section headings 17–18px, and big numerals; `400`/`600` for question stems 18.5px/1.45 and options 15–16.5px).
- **UI (`--font-ui`):** platform system UI stack (`-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, system-ui, sans-serif`) for body 15px, meta 13px `--ink-2`, and caps labels 12px 700 tracking `.06em`.
- **Examiner pen (`--font-hand`):** Caveat 700, used strictly for short handwritten marks (verdicts, trap counts, circled win marks, "Cleared").
- Numerals that compare (rates, counts, progress) use `font-variant-numeric: tabular-nums`. Nothing interactive is smaller than 14px.

## Colour tokens (light)

All colours come from CSS variables in `app/globals.css`. No hard-coded hex values in components or feature stylesheets.

| Role | Light | Dark | Meaning |
|---|---|---|---|
| `--bg` | `#FFFFFF` | `#12141A` | page canvas |
| `--surface` | `#FFFFFF` | `#191C24` | cards and sheets |
| `--surface-2` | `#F4F6FA` | `#222631` | subtle bands, search fields, tracks |
| `--ink` | `#15171C` | `#F0F2F7` | primary text |
| `--ink-2` | `#4A5060` | `#A5ADBE` | secondary text and meta |
| `--ink-3` | `#6B7282` | `#7E8596` | muted text and placeholders |
| `--line` | `#DDE3EE` | `#2B3040` | card and chrome borders |
| `--line-strong` | `#C9D2E3` | `#3B4257` | control outlines and chevrons |
| `--rule` | `#EEF2F8` | `#232836` | row dividers and bar tracks |
| `--accent` / `--ink-blue` | `#2340C8` | `#7A94FF` | one primary action per screen, links, selected states, blue-pen wins |
| `--accent-ink` | `#FFFFFF` | `#0F1426` | text on `--accent` |
| `--accent-soft` / `--ink-blue-soft` | `#EEF1FC` | `#1F2848` | selected chip/tile fills |
| `--focus` | `#2340C8` | `#99AEFF` | 2px focus ring + 2px offset |
| `--trap` / `--pen` / `--chart-wrong` | `#C81E33` | `#F46A7A` | marks lost: sure-and-wrong, traps, chosen wrong option, "Delete everything" |
| `--trap-soft` | `#FDECEE` | `#3A1920` | wrong option / trap pill fill |
| `--ok` / `--chart-right` | `#1F7A4D` | `#57C48B` | right answers (always paired with word or icon) |
| `--ok-soft` | `#E4F3EA` | `#173425` | right option fill |
| `--chart-hold` | `#A9B7E8` | `#5567A8` | upcoming scheduled review bars |

High-contrast overrides are defined in `app/globals.css` under `@media (prefers-contrast: more)`.

## Shape, spacing, elevation

- **Radii:** 10px (buttons, inputs, compact options, platform radios), 12px (cards, search bars, segmented tracks, question options), 17px/pill (filter chips and status badges).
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

- 2026-12-12: v2 (Round 2 "Same Recall, less reading"). Aligned tokens with `app/globals.css` (Source Serif 4 + system UI + Caveat, `--accent` blue, `--ink-3`, `--trap` crimson, `--chart-*`), codified the five rules, mobile app bar, focus paper header, and eight redesigned student screens.
- 2026-12-09: v1. Initial marked-answer-sheet system.
