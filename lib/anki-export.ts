// Shared types and client-safe helpers for Settings Anki export pools.

export const ANKI_EXPORT_POOLS = [
  'traps',
  'confident_miss',
  'wrong',
  'saved',
  'noted',
] as const;

export type AnkiExportPool = (typeof ANKI_EXPORT_POOLS)[number];

export const ANKI_EXPORT_POOL_SET: ReadonlySet<string> = new Set(ANKI_EXPORT_POOLS);

export const ANKI_EXPORT_POOL_META: readonly {
  readonly id: AnkiExportPool;
  readonly label: string;
}[] = [
  {id: 'traps', label: 'Logged traps'},
  {id: 'confident_miss', label: 'Sure but wrong'},
  {id: 'wrong', label: 'Wrong answers'},
  {id: 'saved', label: 'Saved bookmarks'},
  {id: 'noted', label: 'Personal notes'},
] as const;

export const MAX_ANKI_EXPORT_CARDS = 2000;
/** How far the count may run past the export cap, so Settings can say "first 2,000 of N". */
export const MAX_ANKI_MATCH_COUNT = 100000;
export const ANKI_COUNT_DEBOUNCE_MS = 150;

export type AnkiPoolCounts = {
  traps: number;
  confident_miss: number;
  wrong: number;
  saved: number;
  noted: number;
  totalUnique: number;
};

export type AnkiBookmarkTagOption = {
  key: string;
  label: string;
  count: number;
};

export type AnkiExportItem = {
  kind?: 'concept' | 'question';
  conceptId?: string;
  itemId?: string;
  title: string;
  subject: string;
  timesLogged?: number;
  sureCorrect?: number;
  clearedAt?: string | null;
  rationale?: string | null;
  stem?: string | null;
  correctAnswer?: string | null;
  explanation?: string | null;
  personalNote?: string | null;
  intervalDays?: number | null;
  dueOn?: string | null;
  reps?: number | null;
  lapses?: number | null;
  lastAt?: string | null;
  sources?: readonly string[];
  bookmarkTags?: readonly string[];
  bookmarkTagKeys?: readonly string[];
};

export function normalizeAnkiPoolCounts(
  pools: Partial<AnkiPoolCounts> | null | undefined,
  fallbackConceptCount = 0,
): AnkiPoolCounts {
  const traps = Math.max(0, Math.floor(Number(pools?.traps ?? fallbackConceptCount) || 0));
  const confident_miss = Math.max(0, Math.floor(Number(pools?.confident_miss ?? 0) || 0));
  const wrong = Math.max(0, Math.floor(Number(pools?.wrong ?? 0) || 0));
  const saved = Math.max(0, Math.floor(Number(pools?.saved ?? 0) || 0));
  const noted = Math.max(0, Math.floor(Number(pools?.noted ?? 0) || 0));
  const minUnique = Math.max(traps, confident_miss, wrong, saved, noted);
  const rawTotal = pools?.totalUnique;
  const totalUnique =
    typeof rawTotal === 'number' && Number.isFinite(rawTotal)
      ? Math.max(0, Math.floor(rawTotal))
      : Math.max(minUnique, traps + confident_miss + wrong + saved + noted);
  return {traps, confident_miss, wrong, saved, noted, totalUnique};
}

export function defaultSelectedAnkiPools(counts: AnkiPoolCounts): AnkiExportPool[] {
  return ANKI_EXPORT_POOLS.filter((pool) => counts[pool] > 0);
}

/**
 * Parses a comma-separated `sources` query parameter.
 * - Returns `null` when omitted (caller should default to all pools).
 * - Returns `{ok: true, sources}` for valid values (may be empty if explicitly empty).
 * - Returns `{ok: false}` if any unknown pool name was supplied.
 */
export function parseAnkiExportSources(
  raw: string | null | undefined,
): {ok: true; sources: AnkiExportPool[] | null} | {ok: false} {
  if (raw === null || raw === undefined) return {ok: true, sources: null};
  const trimmed = raw.trim();
  if (!trimmed) return {ok: true, sources: []};
  const parts = trimmed.split(',').map((s) => s.trim()).filter(Boolean);
  const seen = new Set<AnkiExportPool>();
  const out: AnkiExportPool[] = [];
  for (const part of parts) {
    if (!ANKI_EXPORT_POOL_SET.has(part)) return {ok: false};
    const pool = part as AnkiExportPool;
    if (!seen.has(pool)) {
      seen.add(pool);
      out.push(pool);
    }
  }
  return {ok: true, sources: out};
}

export function parseAnkiExportSubjects(raw: string | null | undefined): string[] | null {
  if (raw === null || raw === undefined) return null;
  const parts = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  return Array.from(new Set(parts)).slice(0, 30);
}

export type AnkiExportCountSummary = {
  count: number;
  totalMatching: number;
  capped: boolean;
};

export function capAnkiExportCount(totalMatching: number): AnkiExportCountSummary {
  const safeTotal = Math.max(0, Math.floor(Number.isFinite(totalMatching) ? totalMatching : 0));
  const capped = safeTotal > MAX_ANKI_EXPORT_CARDS;
  return {
    count: capped ? MAX_ANKI_EXPORT_CARDS : safeTotal,
    totalMatching: safeTotal,
    capped,
  };
}

export type AnkiExportErrorPayload = {
  error: string;
  recovery: string | null;
  code: string | null;
  retryAfterSeconds: number | null;
};

export async function parseAnkiExportError(
  response: Pick<Response, 'status' | 'headers' | 'json'>,
  fallbackMessage: string,
): Promise<AnkiExportErrorPayload> {
  const retryHeader = response.headers.get('retry-after');
  const parsedRetry = retryHeader ? Number.parseInt(retryHeader.trim(), 10) : NaN;
  const retryAfterSeconds = Number.isFinite(parsedRetry) && parsedRetry > 0 ? parsedRetry : null;

  let body: {error?: unknown; recovery?: unknown; code?: unknown} | null = null;
  try {
    const raw = await response.json();
    if (raw && typeof raw === 'object') {
      body = raw as {error?: unknown; recovery?: unknown; code?: unknown};
    }
  } catch {
    // Non-JSON response; fall back to default message.
  }

  const error =
    typeof body?.error === 'string' && body.error.trim() ? body.error.trim() : fallbackMessage;
  const recovery =
    typeof body?.recovery === 'string' && body.recovery.trim() ? body.recovery.trim() : null;
  const code = typeof body?.code === 'string' && body.code.trim() ? body.code.trim() : null;

  return {error, recovery, code, retryAfterSeconds};
}

export function buildAnkiExportQueryParams({
  sources,
  subject,
  bookmarkTag,
}: {
  sources: readonly AnkiExportPool[];
  subject?: string | null;
  bookmarkTag?: string | null;
}): string {
  const params = new URLSearchParams();
  params.set('sources', sources.join(','));
  if (subject && subject !== 'all') {
    params.set('subjects', subject);
  }
  if (sources.includes('saved') && bookmarkTag && bookmarkTag !== 'all') {
    params.set('tags', bookmarkTag);
  }
  return params.toString();
}

export function buildAnkiCountCacheKey({
  sources,
  subject,
  bookmarkTag,
}: {
  sources: readonly AnkiExportPool[];
  subject?: string | null;
  bookmarkTag?: string | null;
}): string {
  const selected = new Set(sources);
  const canonicalSources = ANKI_EXPORT_POOLS.filter((pool) => selected.has(pool));
  return buildAnkiExportQueryParams({
    sources: canonicalSources,
    subject,
    bookmarkTag,
  });
}

/** Client-side filter used in preview mode to mirror traps.anki_export_items(). */
export function filterPreviewAnkiItems(
  items: readonly AnkiExportItem[],
  {
    sources,
    subject,
    bookmarkTag,
  }: {
    sources: readonly AnkiExportPool[];
    subject?: string | null;
    bookmarkTag?: string | null;
  },
): AnkiExportItem[] {
  if (sources.length === 0) return [];
  const sourceSet = new Set<string>(sources);
  const filterSubject = subject && subject !== 'all' ? subject : null;
  const filterTag = bookmarkTag && bookmarkTag !== 'all' ? bookmarkTag : null;

  return items.filter((item) => {
    if (filterSubject && item.subject !== filterSubject) return false;
    const itemSources = item.sources && item.sources.length > 0 ? item.sources : ['traps'];
    const matchesNonSaved = itemSources.some((src) => src !== 'saved' && sourceSet.has(src));
    if (matchesNonSaved) return true;
    if (sourceSet.has('saved') && itemSources.includes('saved')) {
      if (!filterTag) return true;
      const keys = item.bookmarkTagKeys ?? [];
      if (filterTag === 'untagged') return keys.length === 0;
      return keys.includes(filterTag);
    }
    return false;
  });
}
