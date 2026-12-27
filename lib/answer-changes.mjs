/**
 * Pure utilities for mock answer-change tracking, option-letter formatting,
 * and plain-language mark-impact takeaways.
 */

export const MAX_ANSWER_CHANGE_COUNT = 1000;

/**
 * Canonicalize an option-index array (unique, finite ints in [0, 11], ascending).
 * @param {readonly number[] | null | undefined} indices
 * @returns {number[]}
 */
export function normalizeSelectedIndices(indices) {
  if (!Array.isArray(indices) || indices.length === 0) return [];
  const seen = new Set();
  for (const raw of indices) {
    if (
      typeof raw === "number" &&
      Number.isInteger(raw) &&
      raw >= 0 &&
      raw <= 11
    ) {
      seen.add(raw);
    }
  }
  return Array.from(seen).sort((a, b) => a - b);
}

/**
 * Check whether two option-index selections represent the same choice set.
 * @param {readonly number[] | null | undefined} a
 * @param {readonly number[] | null | undefined} b
 * @returns {boolean}
 */
export function sameSelectedIndices(a, b) {
  const na = normalizeSelectedIndices(a);
  const nb = normalizeSelectedIndices(b);
  if (na.length !== nb.length) return false;
  for (let i = 0; i < na.length; i += 1) {
    if (na[i] !== nb[i]) return false;
  }
  return true;
}

/**
 * Clamp a change count into [0, MAX_ANSWER_CHANGE_COUNT].
 * @param {unknown} count
 * @returns {number}
 */
export function clampChangeCount(count) {
  if (typeof count !== "number" || !Number.isFinite(count)) return 0;
  return Math.min(MAX_ANSWER_CHANGE_COUNT, Math.max(0, Math.round(count)));
}

/**
 * Update initial selection and change count when a student changes an option
 * during a timed mock or custom block.
 *
 * Rules:
 * - The first non-empty selection becomes initialSelectedIndices and never changes.
 * - Clearing a selection (to []) preserves initialSelectedIndices and lastNonEmptySelectedIndices
 *   without incrementing changeCount.
 * - Re-picking the exact same option(s) after clearing does NOT increment changeCount.
 * - Picking a different non-empty selection increments changeCount by 1.
 *
 * @param {{
 *   selectedIndices?: readonly number[];
 *   initialSelectedIndices?: readonly number[] | null;
 *   lastNonEmptySelectedIndices?: readonly number[] | null;
 *   changeCount?: number;
 * }} prev
 * @param {readonly number[]} nextSelectedRaw
 * @returns {{
 *   selectedIndices: number[];
 *   initialSelectedIndices: number[] | null;
 *   lastNonEmptySelectedIndices: number[] | null;
 *   changeCount: number;
 * }}
 */
export function trackAnswerSelection(prev, nextSelectedRaw) {
  const nextSelected = normalizeSelectedIndices(nextSelectedRaw);
  const prevSelected = normalizeSelectedIndices(prev.selectedIndices);
  const prevInitialNorm = normalizeSelectedIndices(prev.initialSelectedIndices);
  const prevInitial = prevInitialNorm.length > 0 ? prevInitialNorm : null;
  const prevLastRaw = normalizeSelectedIndices(
    prev.lastNonEmptySelectedIndices,
  );
  const prevLastNonEmpty =
    prevLastRaw.length > 0
      ? prevLastRaw
      : prevSelected.length > 0
        ? prevSelected
        : prevInitial;
  const prevChangeCount = clampChangeCount(prev.changeCount ?? 0);

  if (nextSelected.length === 0) {
    return {
      selectedIndices: [],
      initialSelectedIndices: prevInitial,
      lastNonEmptySelectedIndices: prevLastNonEmpty,
      changeCount: prevChangeCount,
    };
  }

  if (prevInitial === null) {
    return {
      selectedIndices: nextSelected,
      initialSelectedIndices: nextSelected,
      lastNonEmptySelectedIndices: nextSelected,
      changeCount: prevChangeCount,
    };
  }

  const changed =
    prevLastNonEmpty !== null &&
    !sameSelectedIndices(prevLastNonEmpty, nextSelected);
  return {
    selectedIndices: nextSelected,
    initialSelectedIndices: prevInitial,
    lastNonEmptySelectedIndices: nextSelected,
    changeCount: changed
      ? clampChangeCount(prevChangeCount + 1)
      : prevChangeCount,
  };
}

/**
 * Format option indices as letters: [1] -> "B", [0, 2] -> "A+C".
 * @param {readonly number[] | null | undefined} indices
 * @returns {string}
 */
export function formatOptionLetters(indices) {
  const norm = normalizeSelectedIndices(indices);
  if (norm.length === 0) return "–";
  return norm.map((i) => String.fromCharCode(65 + i)).join("+");
}

/**
 * Format a numeric mark value cleanly (e.g. 20 -> "20", 1.33 -> "1.33").
 * @param {number} n
 * @returns {string}
 */
export function formatMarkAmount(n) {
  const abs = Math.abs(n);
  return Number.isInteger(abs)
    ? String(abs)
    : abs.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

/**
 * Format a signed mark impact using a true minus sign for negative numbers.
 * @param {number} n
 * @returns {string}
 */
export function formatSignedMarks(n) {
  if (!Number.isFinite(n) || n === 0) return "0";
  const amount = formatMarkAmount(n);
  return n > 0 ? `+${amount}` : `−${amount}`;
}

/**
 * Determine whether a mock review item represents a final answer that differs
 * from the student's initial non-empty selection.
 * @param {{
 *   selectedIndices?: readonly number[];
 *   initialSelectedIndices?: readonly number[] | null;
 *   answerChange?: 'right_to_wrong' | 'wrong_to_right' | 'wrong_to_wrong' | null;
 * }} item
 * @returns {boolean}
 */
export function isChangedReviewItem(item) {
  if (item.answerChange) return true;
  const initial = normalizeSelectedIndices(item.initialSelectedIndices);
  const final = normalizeSelectedIndices(item.selectedIndices);
  return (
    initial.length > 0 &&
    final.length > 0 &&
    !sameSelectedIndices(initial, final)
  );
}

/**
 * Classify a changed review item if answerChange wasn't precomputed.
 * @param {{
 *   selectedIndices?: readonly number[];
 *   initialSelectedIndices?: readonly number[] | null;
 *   answerIndices?: readonly number[];
 *   answerChange?: 'right_to_wrong' | 'wrong_to_right' | 'wrong_to_wrong' | null;
 * }} item
 * @returns {'right_to_wrong' | 'wrong_to_right' | 'wrong_to_wrong' | null}
 */
export function classifyReviewAnswerChange(item) {
  if (item.answerChange) return item.answerChange;
  const initial = normalizeSelectedIndices(item.initialSelectedIndices);
  const final = normalizeSelectedIndices(item.selectedIndices);
  if (
    initial.length === 0 ||
    final.length === 0 ||
    sameSelectedIndices(initial, final)
  ) {
    return null;
  }
  const key = normalizeSelectedIndices(item.answerIndices);
  const initOk = key.length > 0 && sameSelectedIndices(initial, key);
  const finalOk = key.length > 0 && sameSelectedIndices(final, key);
  if (initOk && !finalOk) return "right_to_wrong";
  if (!initOk && finalOk) return "wrong_to_right";
  return "wrong_to_wrong";
}

/**
 * Plain-language takeaway for a single mock's answer-change card.
 * @param {{totalChanged: number; netMarks: number}} summary
 * @returns {string}
 */
export function mockSwitchTakeaway(summary) {
  if (summary.totalChanged <= 0) {
    return "You kept your first pick on every answered question.";
  }
  const ansWord = summary.totalChanged === 1 ? "answer" : "answers";
  if (summary.netMarks < 0) {
    const lost = Math.abs(summary.netMarks);
    const markWord = lost === 1 ? "mark" : "marks";
    return `You switched ${summary.totalChanged} ${ansWord}. Keeping your first pick would have saved ${formatMarkAmount(lost)} ${markWord}.`;
  }
  if (summary.netMarks > 0) {
    const gained = summary.netMarks;
    const markWord = gained === 1 ? "mark" : "marks";
    return `You switched ${summary.totalChanged} ${ansWord}. Second-guessing gained ${formatMarkAmount(gained)} ${markWord}.`;
  }
  return `You switched ${summary.totalChanged} ${ansWord}, breaking even on marks.`;
}

/**
 * Plain-language takeaway for the cumulative Mark sheet Answer switching card.
 * @param {{mocksTracked: number; totalChanged: number; netMarks: number}} summary
 * @returns {string}
 */
export function progressSwitchTakeaway(summary) {
  const mockWord = summary.mocksTracked === 1 ? "mock" : "mocks";
  if (summary.totalChanged <= 0) {
    return `Across ${summary.mocksTracked} ${mockWord}, you kept your first pick on every answered question.`;
  }
  if (summary.netMarks < 0) {
    const lost = Math.abs(summary.netMarks);
    const markWord = lost === 1 ? "mark" : "marks";
    return `Across ${summary.mocksTracked} ${mockWord}, switching cost ${formatMarkAmount(lost)} ${markWord}.`;
  }
  if (summary.netMarks > 0) {
    const gained = summary.netMarks;
    const markWord = gained === 1 ? "mark" : "marks";
    return `Across ${summary.mocksTracked} ${mockWord}, switching gained ${formatMarkAmount(gained)} ${markWord}.`;
  }
  return `Across ${summary.mocksTracked} ${mockWord}, switching broke even on marks.`;
}
