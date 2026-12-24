// Recall's theme tokens from app/globals.css, with light-mode hex fallbacks for headless renders.
export const color = {
  bg: "var(--bg, #FFFFFF)",
  surface: "var(--surface, #FFFFFF)",
  surface2: "var(--surface-2, #F4F6FA)",
  ink: "var(--ink, #15171C)",
  ink2: "var(--ink-2, #4A5060)",
  ink3: "var(--ink-3, #6B7282)",
  line: "var(--line, #DDE3EE)",
  lineStrong: "var(--line-strong, #C9D2E3)",
  rule: "var(--rule, #EEF2F8)",
  accent: "var(--accent, #2340C8)", // one primary per screen, blue-pen wins
  accentInk: "var(--accent-ink, #FFFFFF)",
  accentSoft: "var(--accent-soft, #EEF1FC)",
  trap: "var(--trap, #C81E33)", // red pen: marks lost only
  trapSoft: "var(--trap-soft, #FDECEE)",
  ok: "var(--ok, #1F7A4D)", // always paired with a word or tick
  okSoft: "var(--ok-soft, #E4F3EA)",
  inkBlueSoft: "var(--ink-blue-soft, #A9B7E8)",
} as const;

export const radius = { s: 6, m: 8 } as const;
