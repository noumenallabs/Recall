// Pure helpers for seeded, cursor-paged question runs (docs/QUESTION-SETS-PAGING.md).

export const SET_SIZES = [10, 20, 50] as const;
export type SetSize = (typeof SET_SIZES)[number];
export const DEFAULT_SET_SIZE: SetSize = 20;
export const PAGE_FETCH_SIZE = 10;
const LOAD_AHEAD_THRESHOLD = 3;

export const BANK_SOURCES = ['unseen', 'wrong', 'guessed_right', 'confident_miss', 'due_week', 'saved', 'noted', 'all'] as const;
export type BankSource = (typeof BANK_SOURCES)[number];
export const BANK_DIFFICULTIES = ['any', 'easy', 'medium', 'hard'] as const;
export type BankDifficulty = (typeof BANK_DIFFICULTIES)[number];
export const DUE_DAYS_OPTIONS = [3, 7, 14] as const;
export type DueDaysWindow = (typeof DUE_DAYS_OPTIONS)[number];
export const DEFAULT_DUE_DAYS: DueDaysWindow = 7;

export function parseDueDays(raw: unknown, fallback: DueDaysWindow = DEFAULT_DUE_DAYS): DueDaysWindow {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN;
  if (n === 3 || n === 7 || n === 14) return n;
  return fallback;
}

const SEED_RE = /^[0-9a-f]{32}$/;
const CURSOR_RE = /^([0-9a-f]{32})\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export function isValidSeed(value: string | null | undefined): value is string {
  return typeof value === 'string' && SEED_RE.test(value);
}

export function parseCursor(at: string | null | undefined): {hash: string; id: string} | null {
  if (typeof at !== 'string') return null;
  const match = CURSOR_RE.exec(at);
  if (!match) return null;
  const hash = match[1];
  const id = match[2].toLowerCase();
  if (!SEED_RE.test(hash)) return null;
  return {hash, id};
}

export function formatCursor(hash: string, id: string): string {
  return `${hash}.${id}`;
}

/** The `n` (questions passed) URL value; anything odd counts as 0. Display only. */
export function parsePassed(raw: string | null | undefined): number {
  if (typeof raw !== 'string' || !/^\d{1,6}$/.test(raw)) return 0;
  return Number(raw);
}

export function parseSetSize(raw: unknown, fallback: SetSize = DEFAULT_SET_SIZE): SetSize {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN;
  if (n === 10 || n === 20 || n === 50) return n;
  return fallback;
}

/** True when the client should prefetch the next page of 10 in the background. */
export function shouldLoadAhead(
  loadedCount: number,
  currentIndex: number,
  hasMore: boolean,
  fetching: boolean,
): boolean {
  if (!hasMore || fetching) return false;
  const itemsAfterCurrent = loadedCount - 1 - currentIndex;
  return itemsAfterCurrent <= LOAD_AHEAD_THRESHOLD;
}

/**
 * Number of qualifying questions left in this run after the question currently on screen.
 * `remainingAfterLoaded` is the server count strictly after the last loaded item.
 */
export function remainingAfterCurrent(
  loadedCount: number,
  currentIndex: number,
  remainingAfterLoaded: number,
): number {
  const loadedAfterCurrent = Math.max(0, loadedCount - 1 - currentIndex);
  return loadedAfterCurrent + Math.max(0, remainingAfterLoaded);
}

/**
 * Build the canonical relative URL (pathname + search) holding the run seed and resume position.
 * `resumeCursor` is the question just before the one on screen (null on question 1).
 */
export function buildRunUrl(currentHref: string, seed: string, resumeCursor: string | null, passed = 0): string {
  const url = new URL(currentHref, 'https://recall.local');
  url.searchParams.set('run', seed);
  if (resumeCursor) url.searchParams.set('at', resumeCursor);
  else url.searchParams.delete('at');
  // How many questions this run has moved past: display only, so numbering survives a reload.
  if (resumeCursor && passed > 0) url.searchParams.set('n', String(passed));
  else url.searchParams.delete('n');
  return `${url.pathname}${url.search}`;
}
