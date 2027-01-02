// Pure utilities for inline option cross-out, stem text highlight ranges,
// and timed-mock sessionStorage persistence.

/**
 * @typedef {{ start: number; end: number }} TextRange
 * @typedef {{
 *   index: number;
 *   start: number;
 *   end: number;
 *   text: string;
 * }} StemWordToken
 * @typedef {{
 *   start: number;
 *   end: number;
 *   text: string;
 *   userHighlightIndex: number | null;
 *   isFinding: boolean;
 * }} StemSegment
 * @typedef {{ eliminated: number[]; highlights: TextRange[] }} MockItemAnnotations
 */

const MOCK_ANNOTATION_PREFIX = 'recall.mock.annotations.v1:';

/**
 * Normalizes highlight ranges to sorted, clamped, non-overlapping intervals within [0, textLength].
 * Adjacent or overlapping ranges are merged.
 * @param {readonly TextRange[] | null | undefined} ranges
 * @param {number} textLength
 * @returns {TextRange[]}
 */
export function normalizeHighlightRanges(ranges, textLength) {
  if (!Array.isArray(ranges) || !Number.isInteger(textLength) || textLength <= 0) {
    return [];
  }
  const valid = [];
  for (const r of ranges) {
    if (!r || !Number.isInteger(r.start) || !Number.isInteger(r.end)) continue;
    const start = Math.max(0, Math.min(textLength, r.start));
    const end = Math.max(0, Math.min(textLength, r.end));
    if (end > start) {
      valid.push({start, end});
    }
  }
  if (valid.length === 0) return [];
  valid.sort((a, b) => a.start - b.start || a.end - b.end);

  const merged = [valid[0]];
  for (let i = 1; i < valid.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = valid[i];
    if (curr.start <= prev.end) {
      if (curr.end > prev.end) prev.end = curr.end;
    } else {
      merged.push(curr);
    }
  }
  return merged;
}

/**
 * Adds a highlight range and merges any overlapping or adjacent ranges.
 * @param {readonly TextRange[]} ranges
 * @param {TextRange} nextRange
 * @param {number} textLength
 * @returns {TextRange[]}
 */
export function addHighlightRange(ranges, nextRange, textLength) {
  return normalizeHighlightRanges([...(ranges ?? []), nextRange], textLength);
}

/**
 * Removes a highlight range by index.
 * @param {readonly TextRange[]} ranges
 * @param {number} index
 * @returns {TextRange[]}
 */
export function removeHighlightRange(ranges, index) {
  if (!Array.isArray(ranges) || index < 0 || index >= ranges.length) {
    return Array.isArray(ranges) ? [...ranges] : [];
  }
  return ranges.filter((_, i) => i !== index);
}

/**
 * Splits stem text into flat, non-overlapping segments combining user highlights
 * and post-reveal server findings so both remain legible without nested marks.
 * @param {string} stem
 * @param {readonly TextRange[] | null | undefined} userHighlights
 * @param {readonly TextRange[] | null | undefined} serverFindings
 * @returns {StemSegment[]}
 */
export function segmentStemText(stem, userHighlights, serverFindings) {
  if (!stem) return [];
  const highlights = normalizeHighlightRanges(userHighlights, stem.length);
  const findings = normalizeHighlightRanges(serverFindings, stem.length);
  if (highlights.length === 0 && findings.length === 0) {
    return [{start: 0, end: stem.length, text: stem, userHighlightIndex: null, isFinding: false}];
  }

  const cuts = new Set([0, stem.length]);
  for (const r of highlights) {
    cuts.add(r.start);
    cuts.add(r.end);
  }
  for (const r of findings) {
    cuts.add(r.start);
    cuts.add(r.end);
  }
  const points = Array.from(cuts).sort((a, b) => a - b);

  /** @type {StemSegment[]} */
  const segments = [];
  for (let i = 0; i < points.length - 1; i++) {
    const start = points[i];
    const end = points[i + 1];
    if (end <= start) continue;

    let userHighlightIndex = null;
    for (let h = 0; h < highlights.length; h++) {
      if (highlights[h].start <= start && highlights[h].end >= end) {
        userHighlightIndex = h;
        break;
      }
    }

    let isFinding = false;
    for (let f = 0; f < findings.length; f++) {
      if (findings[f].start <= start && findings[f].end >= end) {
        isFinding = true;
        break;
      }
    }

    segments.push({
      start,
      end,
      text: stem.slice(start, end),
      userHighlightIndex,
      isFinding,
    });
  }
  return segments;
}

const LEADING_PUNCT_RE = /^[\s([{"'“‘]+/;
const TRAILING_PUNCT_RE = /[\s)\]}"'”’.,;:!?]+$/;

/**
 * Tokenizes stem text into selectable word tokens using exact character offsets
 * into `stem`. Outer sentence punctuation is excluded when a word remains so
 * clinical terms, hyphenated phrases, numbers, ratios, and ion notation stay intact.
 * @param {string} stem
 * @returns {StemWordToken[]}
 */
export function tokenizeStemWords(stem) {
  if (!stem) return [];
  /** @type {StemWordToken[]} */
  const tokens = [];
  const wordRunRe = /\S+/g;
  let match;
  while ((match = wordRunRe.exec(stem)) !== null) {
    const raw = match[0];
    const runStart = match.index;
    const leadMatch = LEADING_PUNCT_RE.exec(raw);
    const leadLen = leadMatch ? leadMatch[0].length : 0;
    const afterLead = raw.slice(leadLen);
    const trailMatch = TRAILING_PUNCT_RE.exec(afterLead);
    const trailLen = trailMatch ? trailMatch[0].length : 0;

    const start = runStart + leadLen;
    const end = runStart + raw.length - trailLen;
    if (end > start) {
      tokens.push({
        index: tokens.length,
        start,
        end,
        text: stem.slice(start, end),
      });
    }
  }
  return tokens;
}

/**
 * Builds a TextRange spanning two word token indices in either order.
 * @param {readonly StemWordToken[]} tokens
 * @param {number} anchorIndex
 * @param {number} targetIndex
 * @returns {TextRange | null}
 */
export function buildWordSelectionRange(tokens, anchorIndex, targetIndex) {
  if (!Array.isArray(tokens) || tokens.length === 0) return null;
  if (!Number.isInteger(anchorIndex) || !Number.isInteger(targetIndex)) return null;
  if (anchorIndex < 0 || anchorIndex >= tokens.length || targetIndex < 0 || targetIndex >= tokens.length) {
    return null;
  }
  const first = tokens[Math.min(anchorIndex, targetIndex)];
  const last = tokens[Math.max(anchorIndex, targetIndex)];
  if (!first || !last || last.end <= first.start) return null;
  return {start: first.start, end: last.end};
}

/**
 * Normalizes an array of option indices to sorted unique non-negative integers.
 * @param {readonly number[] | null | undefined} indices
 * @returns {number[]}
 */
function normalizeOptionIndices(indices) {
  if (!Array.isArray(indices)) return [];
  const set = new Set();
  for (const n of indices) {
    if (Number.isInteger(n) && n >= 0) set.add(n);
  }
  return Array.from(set).sort((a, b) => a - b);
}

/**
 * Toggles an option index in the eliminated list.
 * @param {readonly number[]} eliminated
 * @param {number} index
 * @returns {number[]}
 */
export function toggleEliminatedOption(eliminated, index) {
  const clean = normalizeOptionIndices(eliminated);
  if (!Number.isInteger(index) || index < 0) return clean;
  if (clean.includes(index)) {
    return clean.filter((i) => i !== index);
  }
  return [...clean, index].sort((a, b) => a - b);
}

/**
 * Selects an option while keeping selection and elimination mutually exclusive:
 * selecting an eliminated option immediately restores it and selects it.
 * @param {readonly number[]} selected
 * @param {readonly number[]} eliminated
 * @param {number} index
 * @param {boolean} [multiple=false]
 * @returns {{ selected: number[]; eliminated: number[] }}
 */
export function applyOptionSelection(selected, eliminated, index, multiple = false) {
  const cleanSelected = normalizeOptionIndices(selected);
  const cleanEliminated = normalizeOptionIndices(eliminated);
  if (!Number.isInteger(index) || index < 0) {
    return {selected: cleanSelected, eliminated: cleanEliminated};
  }
  const nextSelected = multiple
    ? cleanSelected.includes(index)
      ? cleanSelected.filter((i) => i !== index)
      : [...cleanSelected, index].sort((a, b) => a - b)
    : [index];
  const nextEliminated = cleanEliminated.filter((i) => i !== index);
  return {selected: nextSelected, eliminated: nextEliminated};
}

/**
 * Toggles elimination on an option while keeping selection and elimination mutually exclusive:
 * eliminating a selected option clears its selection.
 * @param {readonly number[]} selected
 * @param {readonly number[]} eliminated
 * @param {number} index
 * @returns {{ selected: number[]; eliminated: number[] }}
 */
export function applyOptionElimination(selected, eliminated, index) {
  const cleanSelected = normalizeOptionIndices(selected);
  const nextEliminated = toggleEliminatedOption(eliminated, index);
  const isNowEliminated = nextEliminated.includes(index);
  const nextSelected = isNowEliminated ? cleanSelected.filter((i) => i !== index) : cleanSelected;
  return {selected: nextSelected, eliminated: nextEliminated};
}

/**
 * Builds the sessionStorage key for a timed mock item's annotations.
 * @param {string} sessionId
 * @param {string} itemId
 * @returns {string}
 */
export function mockAnnotationKey(sessionId, itemId) {
  return `${MOCK_ANNOTATION_PREFIX}${sessionId}:${itemId}`;
}

/**
 * Safely reads persisted mock item annotations from sessionStorage.
 * @param {Pick<Storage, 'getItem'> | null | undefined} storage
 * @param {string} sessionId
 * @param {string} itemId
 * @param {number} [stemLength]
 * @returns {MockItemAnnotations}
 */
export function readMockAnnotations(storage, sessionId, itemId, stemLength) {
  if (!storage || !sessionId || !itemId) return {eliminated: [], highlights: []};
  try {
    const raw = storage.getItem(mockAnnotationKey(sessionId, itemId));
    if (!raw) return {eliminated: [], highlights: []};
    const parsed = JSON.parse(raw);
    const eliminated = normalizeOptionIndices(parsed?.eliminated);
    const rawHighlights = Array.isArray(parsed?.highlights) ? parsed.highlights : [];
    const highlights =
      typeof stemLength === 'number'
        ? normalizeHighlightRanges(rawHighlights, stemLength)
        : rawHighlights.filter(
            (r) => r && Number.isInteger(r.start) && Number.isInteger(r.end) && r.start >= 0 && r.end > r.start,
          );
    return {eliminated, highlights};
  } catch {
    return {eliminated: [], highlights: []};
  }
}

/**
 * Safely writes (or removes when empty) mock item annotations in sessionStorage.
 * @param {Pick<Storage, 'setItem' | 'removeItem'> | null | undefined} storage
 * @param {string} sessionId
 * @param {string} itemId
 * @param {MockItemAnnotations} annotations
 */
export function writeMockAnnotations(storage, sessionId, itemId, annotations) {
  if (!storage || !sessionId || !itemId) return;
  const key = mockAnnotationKey(sessionId, itemId);
  const eliminated = normalizeOptionIndices(annotations?.eliminated);
  const highlights = Array.isArray(annotations?.highlights) ? annotations.highlights : [];
  try {
    if (eliminated.length === 0 && highlights.length === 0) {
      storage.removeItem(key);
    } else {
      storage.setItem(key, JSON.stringify({eliminated, highlights}));
    }
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

/**
 * Clears all stored annotations for a timed mock session.
 * @param {Pick<Storage, 'length' | 'key' | 'removeItem'> | null | undefined} storage
 * @param {string} sessionId
 */
export function clearMockSessionAnnotations(storage, sessionId) {
  if (!storage || !sessionId) return;
  const prefix = `${MOCK_ANNOTATION_PREFIX}${sessionId}:`;
  try {
    const keysToRemove = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(prefix)) keysToRemove.push(k);
    }
    for (const k of keysToRemove) {
      storage.removeItem(k);
    }
  } catch {
    // Ignore storage errors.
  }
}

/**
 * Builds the version-scoped key for persisted question highlights.
 * @param {string} itemId
 * @param {string} versionId
 * @returns {string}
 */
export function highlightVersionKey(itemId, versionId) {
  return `${itemId}:${versionId}`;
}

/**
 * Normalizes a persisted question highlight payload (stem + per-option rationale ranges).
 * When text lengths are omitted, ranges are still sorted, deduplicated, and merged with a generous upper bound.
 * @param {{ stem?: readonly TextRange[] | null; rationales?: Record<string, readonly TextRange[] | null> | null } | null | undefined} raw
 * @param {{ stemLength?: number; rationaleLengths?: Record<string, number> }} [limits]
 * @returns {{ stem: TextRange[]; rationales: Record<string, TextRange[]> }}
 */
export function normalizeQuestionHighlights(raw, limits) {
  const maxDefault = 20000;
  const stemLimit =
    typeof limits?.stemLength === 'number' && Number.isInteger(limits.stemLength) && limits.stemLength >= 0
      ? limits.stemLength
      : maxDefault;
  const stem = normalizeHighlightRanges(raw?.stem, stemLimit);
  /** @type {Record<string, TextRange[]>} */
  const rationales = {};
  if (raw?.rationales && typeof raw.rationales === 'object') {
    for (const [key, ranges] of Object.entries(raw.rationales)) {
      if (!/^(?:[0-9]|1[0-1])$/.test(key)) continue;
      const optLimit =
        limits?.rationaleLengths &&
        typeof limits.rationaleLengths[key] === 'number' &&
        Number.isInteger(limits.rationaleLengths[key]) &&
        limits.rationaleLengths[key] >= 0
          ? limits.rationaleLengths[key]
          : maxDefault;
      const clean = normalizeHighlightRanges(ranges, optLimit);
      if (clean.length > 0) {
        rationales[key] = clean;
      }
    }
  }
  return {stem, rationales};
}

/**
 * Returns true if the highlight payload contains at least one stem or rationale range.
 * @param {{ stem?: readonly TextRange[] | null; rationales?: Record<string, readonly TextRange[] | null> | null } | null | undefined} highlights
 * @returns {boolean}
 */
export function hasAnyQuestionHighlights(highlights) {
  if (!highlights) return false;
  if (Array.isArray(highlights.stem) && highlights.stem.length > 0) return true;
  if (highlights.rationales && typeof highlights.rationales === 'object') {
    for (const ranges of Object.values(highlights.rationales)) {
      if (Array.isArray(ranges) && ranges.length > 0) return true;
    }
  }
  return false;
}

/**
 * Combines two highlight payloads for the same question version, keeping every range from both.
 * @param {Parameters<typeof normalizeQuestionHighlights>[0]} first
 * @param {Parameters<typeof normalizeQuestionHighlights>[0]} second
 * @returns {{ stem: TextRange[]; rationales: Record<string, TextRange[]> }}
 */
export function mergeQuestionHighlights(first, second) {
  const a = normalizeQuestionHighlights(first);
  const b = normalizeQuestionHighlights(second);
  /** @type {Record<string, TextRange[]>} */
  const rationales = {...a.rationales};
  for (const [key, ranges] of Object.entries(b.rationales)) {
    rationales[key] = [...(rationales[key] ?? []), ...ranges];
  }
  return normalizeQuestionHighlights({stem: [...a.stem, ...b.stem], rationales});
}

export const MAX_QUESTION_NOTE_LENGTH = 1000;

/**
 * Appends a selected text snippet to an existing personal note, separating snippets
 * with a newline and enforcing the 1,000-character maximum cleanly.
 * @param {string | null | undefined} existingNote
 * @param {string} snippet
 * @param {number} [maxLength=1000]
 * @returns {{ nextNote: string; status: 'appended' | 'truncated' | 'full' | 'empty' }}
 */
export function appendNoteSnippet(existingNote, snippet, maxLength = MAX_QUESTION_NOTE_LENGTH) {
  const cleanSnippet = typeof snippet === 'string' ? snippet.replace(/\s+/g, ' ').trim() : '';
  const base = typeof existingNote === 'string' ? existingNote.trimEnd() : '';
  if (!cleanSnippet) {
    return {nextNote: base, status: 'empty'};
  }
  if (!base.trim()) {
    if (cleanSnippet.length <= maxLength) {
      return {nextNote: cleanSnippet, status: 'appended'};
    }
    return {nextNote: cleanSnippet.slice(0, maxLength), status: 'truncated'};
  }
  if (base.length >= maxLength) {
    return {nextNote: base.slice(0, maxLength), status: 'full'};
  }
  const available = maxLength - base.length - 1; // 1 char for '\n'
  if (available <= 0) {
    return {nextNote: base, status: 'full'};
  }
  if (cleanSnippet.length <= available) {
    return {nextNote: `${base}\n${cleanSnippet}`, status: 'appended'};
  }
  return {nextNote: `${base}\n${cleanSnippet.slice(0, available)}`, status: 'truncated'};
}

export const MAX_HIGHLIGHT_BATCH = 200;

/**
 * Splits a list of highlight batch entries into chunks of at most maxBatchSize.
 * @template T
 * @param {readonly T[]} entries
 * @param {number} [maxBatchSize=200]
 * @returns {T[][]}
 */
export function chunkHighlightBatchEntries(entries, maxBatchSize = MAX_HIGHLIGHT_BATCH) {
  if (!Array.isArray(entries) || entries.length === 0) return [];
  const size = Number.isInteger(maxBatchSize) && maxBatchSize > 0 ? maxBatchSize : MAX_HIGHLIGHT_BATCH;
  const chunks = [];
  for (let i = 0; i < entries.length; i += size) {
    chunks.push(entries.slice(i, i + size));
  }
  return chunks;
}

/**
 * Collects stem highlights stored in sessionStorage for a timed mock session and
 * persists them via a single batch save (merge mode), bounded by waitMs so a slow
 * connection does not block score report navigation indefinitely.
 * Returns {saved: true} only when nothing needed saving or the batch save returned ok: true
 * before waitMs elapsed, so callers can safely clear sessionStorage annotations.
 * @param {{
 *   storage: Pick<Storage, 'getItem'> | null | undefined;
 *   sessionId: string;
 *   items: readonly { itemId: string; versionId?: string | null; stem: string }[];
 *   saveBatch: (
 *     entries: { itemId: string; versionId: string; stem: TextRange[]; rationales: Record<string, TextRange[]> }[],
 *     options: { merge: boolean },
 *   ) => Promise<{ ok: boolean } | null | undefined>;
 *   waitMs?: number;
 * }} input
 * @returns {Promise<{ saved: boolean; count: number; timedOut: boolean }>}
 */
export async function flushMockSessionHighlights({
  storage,
  sessionId,
  items,
  saveBatch,
  waitMs = 3000,
}) {
  const marked = [];
  for (const it of items) {
    if (!it.versionId) continue;
    const {highlights} = readMockAnnotations(storage, sessionId, it.itemId, it.stem.length);
    if (highlights.length > 0) {
      marked.push({
        itemId: it.itemId,
        versionId: it.versionId,
        stem: highlights,
        rationales: {},
      });
    }
  }
  if (marked.length === 0) {
    return {saved: true, count: 0, timedOut: false};
  }

  let timedOut = false;
  let timer;
  const saveAll = async () => {
    const chunks = chunkHighlightBatchEntries(marked, MAX_HIGHLIGHT_BATCH);
    for (const chunk of chunks) {
      if (timedOut) return false;
      const res = await saveBatch(chunk, {merge: true});
      if (!res?.ok) return false;
    }
    return !timedOut;
  };

  try {
    const saved = await Promise.race([
      saveAll().catch(() => false),
      new Promise((resolve) => {
        timer = setTimeout(() => {
          timedOut = true;
          resolve(false);
        }, waitMs);
      }),
    ]);
    return {saved: Boolean(saved), count: marked.length, timedOut};
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}


