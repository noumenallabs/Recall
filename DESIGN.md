# Recall · Traps found: design system

Single source of truth for the student app and the review desk. If CSS or components drift from this file, this file wins.

## Discovery

- **Artifact:** a mobile-first study utility (a SaaS application with one job), used on Android phones over patchy 4G.
- **Who:** NEET PG aspirants between Grand Tests. They log the questions they got wrong without flagging them (traps), then clear them with a 2-minute daily queue.
- **Primary actions:** log a GT's traps (seconds per trap), then clear today's cards.
- **Adjectives:** candid, exacting, quick, calm.
- **Essence:** marked answer sheet.

## Aesthetic commitment

Ink on a cool answer sheet, with the examiner's red pen used only for traps. Monochrome UI chrome; one sharp accent with one meaning.

- No blue/indigo brand colour. Primary actions are ink-filled, not coloured.
- The trap colour (red-pen orange) means "trap" and nothing else. It is never used for decoration, never for a primary button, never for success.
- Success uses the ok green, always paired with a word or icon (never colour alone).

### Signature move: the red-pen mark

The single most important number on a screen (the "wrong when unflagged" rate on Today and on the receipt; the trap count in the receipt headline) carries a hand-drawn-feeling red-pen underline: a 3px trap-coloured underline offset below the numerals (`text-decoration: underline; text-decoration-thickness: 3px; text-underline-offset: 6px; text-decoration-color: var(--trap)`), with tabular numerals in the display face. Use it at most once per screen.

## Typography

- **Display:** Bricolage Grotesque Variable (`@fontsource-variable/bricolage-grotesque`, latin subset only), for h1, the receipt headline and the signature numerals. Weight 700, letter-spacing -0.015em.
- **Body/UI:** the platform UI face (`system-ui` stack). This is a deliberate exception to "never system-ui": it is the native face on the students' Android phones and costs zero bytes on 4G. Only one webfont is allowed.
- **Scale (ratio 1.25, base 16):** 13 / 16 / 20 / 25 / 31 / 39 px. Labels 13px uppercase tracking .06em (short labels only). Body 16px/1.5. Nothing interactive under 14px.
- Numerals that compare (rates, counts) use `font-variant-numeric: tabular-nums`.

## Colour tokens (light)

| Role | Value | Note |
|---|---|---|
| `--bg` | `#F1F3F2` | cool answer-sheet grey, not cream |
| `--surface` | `#FFFFFF` | |
| `--surface-2` | `#E8EBEA` | |
| `--ink` | `#14171A` | text and primary buttons |
| `--ink-2` | `#4F565C` | secondary text (AA on bg and surface) |
| `--line` | `#DCE0DE` | |
| `--line-strong` | `#C5CBC8` | |
| `--accent` | `var(--ink)` | primary action fill |
| `--accent-ink` | `#FFFFFF` | |
| `--focus` | `#14171A` | 2px ring + 2px offset |
| `--trap` | `#C2410C` | red pen; AA on white for 16px bold+ |
| `--trap-soft` | `#FBE9DF` | |
| `--ok` | `#1F6B45` | |
| `--ok-soft` | `#E1EFE7` | |

Dark: near-black `#121416` bg, surfaces step lighter (`#1B1E21`, `#24282C`), off-white ink `#ECEFEE`, `--ink-2` `#AAB2B0`, primary buttons off-white fill with near-black text, `--trap` `#FF8A4C`, `--ok` `#7CD3A4`. No glows.

## Shape, spacing, elevation

- Radii: two values only, 8px (controls, chips) and 12px (cards, sheets). Pills only for chips.
- Spacing base 4px; tight inside groups (8–12), generous between sections (24–32).
- Elevation: defined edges (1px `--line`) by default. Shadow only on floating layers (sheet, sticky bar on scroll). Never a border and a diffuse shadow on the same element.

## Craft rules

- **No side-tab accent borders.** The trap callout is a `--trap-soft` panel with a red-pen label ("The trap"), no left border.
- Buttons ranked by importance: one ink-filled primary per screen; secondary is outlined; tertiary is text.
- Every control has default, hover, active, focus-visible, disabled and loading states. Focus is a visible ring, never removed.
- Visible labels on every input (no placeholder-as-label). Targets 44px on touch.
- Motion: only transform and opacity, 120–200ms ease-out (`cubic-bezier(.2,.7,.2,1)`), nothing on high-frequency actions (selecting an option, typing). `prefers-reduced-motion` swaps motion for none.
- Study sessions are focus mode: the bottom nav hides on /study and /hunt; the screen shows an exit control and a segmented progress bar.
- Empty, loading and error states are written, not left blank.

## Copy rules

- Plain, direct, second person. No em dashes in UI copy (use a full stop, comma or colon).
- No exclamation marks, no hype, no "Great job". State what happened and what is next.
- Say a thing once per component (no label, hint and helper repeating each other).
- Never claim review that has not happened. Provenance copy states real state only.

## Slop audit

Audit sources: the samber/cc-skills `frontend-design-deslop` slop checklist, the stephenturner `deslop` prose rules, and the community code-deslop pattern (diff the branch, strip AI leftovers, verify with tests). The deterministic Impeccable detector was not run (installing its package was not allowed in this environment).

Result: see the changelog.

## Changelog

- 2026-12-09: v1. Replaced the cream background, blue accent and side-tab trap border with the marked-answer-sheet system; added the display face and the red-pen signature.
