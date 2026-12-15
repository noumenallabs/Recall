// Recall's light theme, copied from app/globals.css (main 27a79b5). Do not invent colours here.
export const color = {
  bg: '#FFFFFF',
  surface: '#FFFFFF',
  surface2: '#F4F6FA',
  ink: '#15171C',
  ink2: '#4A5060',
  ink3: '#6B7282',
  line: '#DDE3EE',
  lineStrong: '#C9D2E3',
  rule: '#EEF2F8',
  accent: '#2340C8', // one primary per screen, blue-pen wins
  accentInk: '#FFFFFF',
  accentSoft: '#EEF1FC',
  trap: '#C81E33', // red pen: marks lost only
  trapSoft: '#FDECEE',
  ok: '#1F7A4D', // always paired with a word or tick
  okSoft: '#E4F3EA',
  inkBlueSoft: '#A9B7E8',
} as const;

export const radius = {s: 6, m: 8} as const;
