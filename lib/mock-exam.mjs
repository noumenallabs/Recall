/**
 * Timed mock exam engine for NEET-PG and INI-CET practice simulations.
 * Pure, immutable state transitions with irreversible section locking.
 */

export const MOCK_PROFILES = Object.freeze({
  "neet-pg": Object.freeze({
    id: "neet-pg",
    label: "NEET-PG",
    shortLabel: "NEET-PG (5×36, +4/-1)",
    sectionCount: 5,
    questionsPerSection: 36,
    totalQuestions: 180,
    sectionDurationMinutes: 42,
    sectionDurationMs: 42 * 60 * 1000,
    marksCorrect: 4,
    marksWrong: -1,
    marksUnanswered: 0,
    canReopenClosedSection: false,
  }),
  "ini-cet": Object.freeze({
    id: "ini-cet",
    label: "INI-CET",
    shortLabel: "INI-CET (4×50, +1/-⅓)",
    sectionCount: 4,
    questionsPerSection: 50,
    totalQuestions: 200,
    sectionDurationMinutes: 45,
    sectionDurationMs: 45 * 60 * 1000,
    marksCorrect: 1,
    marksWrong: -1 / 3,
    marksUnanswered: 0,
    canReopenClosedSection: false,
  }),
});

/**
 * Round a finite number to 2 decimal places symmetrically, avoiding -0.
 * @param {number} value
 * @returns {number}
 */
function round2(value) {
  if (!Number.isFinite(value)) return 0;
  const rounded =
    Math.sign(value) *
    (Math.round((Math.abs(value) + Number.EPSILON) * 100) / 100);
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Normalize an array (or single number) of option indices to unique sorted integers.
 * @param {number[] | number | null | undefined} indices
 * @returns {number[]}
 */
function normalizeIndices(indices) {
  if (indices == null) return [];
  const raw = Array.isArray(indices) ? indices : [indices];
  const unique = new Set();
  for (const idx of raw) {
    if (Number.isInteger(idx) && idx >= 0) {
      unique.add(idx);
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

/**
 * Check whether an item index belongs to the currently active, unlocked section.
 * @param {object} session
 * @param {number} index
 * @returns {boolean}
 */
function isIndexInActiveSection(session, index) {
  if (!session || session.completed) return false;
  if (!Number.isInteger(index) || index < 0 || index >= session.items.length) {
    return false;
  }
  const activeSection = session.sections[session.activeSectionIndex];
  if (!activeSection || activeSection.locked) return false;
  return index >= activeSection.startIndex && index < activeSection.endIndex;
}

/**
 * Partition items into evenly distributed locked-progression sections with proportional timing.
 * @param {object} profile
 * @param {number} itemCount
 */
function buildSections(profile, itemCount) {
  if (itemCount <= 0) return [];

  const sectionCount = Math.min(profile.sectionCount, itemCount);
  const baseCount = Math.floor(itemCount / sectionCount);
  const remainder = itemCount % sectionCount;

  const sections = [];
  let cursor = 0;

  for (let s = 0; s < sectionCount; s += 1) {
    const count = baseCount + (s < remainder ? 1 : 0);
    const startIndex = cursor;
    const endIndex = cursor + count;
    const itemIndices = [];
    for (let i = startIndex; i < endIndex; i += 1) {
      itemIndices.push(i);
    }

    const durationMs = Math.round(
      (count / profile.questionsPerSection) * profile.sectionDurationMs,
    );

    sections.push({
      index: s,
      label: `Section ${s + 1}`,
      startIndex,
      endIndex,
      itemIndices,
      durationMs,
      locked: false,
      completedAt: null,
    });

    cursor = endIndex;
  }

  return sections;
}

/**
 * Create a new mock exam session for the specified profile and item pool.
 * @param {'neet-pg' | 'ini-cet'} profileId
 * @param {Array<object>} items
 */
export function createMockSession(profileId, items) {
  const profile = MOCK_PROFILES[profileId];
  if (!profile) {
    throw new Error(`Unknown mock exam profile: ${String(profileId)}`);
  }

  const itemList = Array.isArray(items) ? items.slice() : [];
  const sections = buildSections(profile, itemList.length);
  const visited = itemList.map((_, idx) => idx === 0);

  return {
    profileId,
    profile,
    items: itemList,
    sections,
    activeSectionIndex: 0,
    isScaled: itemList.length !== profile.totalQuestions,
    completed: itemList.length === 0,
    responses: itemList.map(() => []),
    markedForReview: itemList.map(() => false),
    visited,
    timeSpentMs: itemList.map(() => 0),
    startedAt: new Date().toISOString(),
    completedAt: itemList.length === 0 ? new Date().toISOString() : null,
  };
}

/**
 * Mark an item in the active section as visited.
 * @param {object} session
 * @param {number} index
 */
export function markQuestionVisited(session, index) {
  if (!isIndexInActiveSection(session, index)) return session;
  if (session.visited[index]) return session;

  const visited = session.visited.slice();
  visited[index] = true;
  return { ...session, visited };
}

/**
 * Select (or toggle for multi-select) an option for a question in the active section.
 * Passing null or undefined for optionIndex clears the response.
 * @param {object} session
 * @param {number} index
 * @param {number | null | undefined} optionIndex
 */
export function selectMockAnswer(session, index, optionIndex) {
  if (!isIndexInActiveSection(session, index)) return session;

  const item = session.items[index];
  if (!item) return session;

  if (optionIndex == null) {
    return clearMockAnswer(session, index);
  }

  if (
    !Number.isInteger(optionIndex) ||
    optionIndex < 0 ||
    !Array.isArray(item.options) ||
    optionIndex >= item.options.length
  ) {
    return session;
  }

  const current = session.responses[index] ?? [];
  let nextSelected;

  if (item.selectionKind === "multiple") {
    const set = new Set(current);
    if (set.has(optionIndex)) {
      set.delete(optionIndex);
    } else {
      set.add(optionIndex);
    }
    nextSelected = Array.from(set).sort((a, b) => a - b);
  } else {
    nextSelected = [optionIndex];
  }

  const responses = session.responses.slice();
  responses[index] = nextSelected;

  const visited = session.visited.slice();
  visited[index] = true;

  return {
    ...session,
    responses,
    visited,
  };
}

/**
 * Clear the selected response for a question in the active section.
 * @param {object} session
 * @param {number} index
 */
export function clearMockAnswer(session, index) {
  if (!isIndexInActiveSection(session, index)) return session;

  const responses = session.responses.slice();
  responses[index] = [];

  const visited = session.visited.slice();
  visited[index] = true;

  return {
    ...session,
    responses,
    visited,
  };
}

/**
 * Toggle mark-for-review status for a question in the active section.
 * @param {object} session
 * @param {number} index
 */
export function toggleMarkForReview(session, index) {
  if (!isIndexInActiveSection(session, index)) return session;

  const markedForReview = session.markedForReview.slice();
  markedForReview[index] = !markedForReview[index];

  const visited = session.visited.slice();
  visited[index] = true;

  return {
    ...session,
    markedForReview,
    visited,
  };
}

/**
 * Accumulate elapsed time (ms) on a question in the active section.
 * @param {object} session
 * @param {number} index
 * @param {number} elapsedMs
 */
export function recordQuestionTime(session, index, elapsedMs) {
  if (!isIndexInActiveSection(session, index)) return session;
  if (
    typeof elapsedMs !== "number" ||
    !Number.isFinite(elapsedMs) ||
    elapsedMs <= 0
  ) {
    return session;
  }

  const timeSpentMs = session.timeSpentMs.slice();
  timeSpentMs[index] = (timeSpentMs[index] ?? 0) + Math.round(elapsedMs);

  const visited = session.visited.slice();
  visited[index] = true;

  return {
    ...session,
    timeSpentMs,
    visited,
  };
}

/**
 * Permanently lock the current section and advance to the next section (or complete the exam).
 * Closed sections cannot be reopened.
 * @param {object} session
 */
export function advanceSection(session) {
  if (!session || session.completed || session.sections.length === 0) {
    return session;
  }

  const now = new Date().toISOString();
  const currentIdx = session.activeSectionIndex;

  const sections = session.sections.map((section, idx) =>
    idx === currentIdx
      ? { ...section, locked: true, completedAt: now }
      : section,
  );

  const nextSectionIndex = currentIdx + 1;
  if (nextSectionIndex < sections.length) {
    const visited = session.visited.slice();
    const nextStart = sections[nextSectionIndex].startIndex;
    if (nextStart >= 0 && nextStart < visited.length) {
      visited[nextStart] = true;
    }

    return {
      ...session,
      sections,
      activeSectionIndex: nextSectionIndex,
      visited,
    };
  }

  return {
    ...session,
    sections,
    completed: true,
    completedAt: now,
  };
}

/**
 * Resolve the expected answer indices for an item from an explicit key or item.answerIndices.
 * @param {object} item
 * @param {Record<string, number[] | number> | Map<string, number[] | number> | null | undefined} answerKeyByItemId
 * @returns {number[]}
 */
function resolveAnswerIndices(item, answerKeyByItemId) {
  if (answerKeyByItemId instanceof Map && answerKeyByItemId.has(item.itemId)) {
    return normalizeIndices(answerKeyByItemId.get(item.itemId));
  }
  if (
    answerKeyByItemId &&
    typeof answerKeyByItemId === "object" &&
    !(answerKeyByItemId instanceof Map) &&
    Object.prototype.hasOwnProperty.call(answerKeyByItemId, item.itemId)
  ) {
    return normalizeIndices(answerKeyByItemId[item.itemId]);
  }
  return normalizeIndices(item.answerIndices);
}

/**
 * Score a mock exam session using the profile's marking scheme.
 *
 * @param {object} session
 * @param {Record<string, number[] | number> | Map<string, number[] | number> | ((item: object, selected: number[]) => boolean)} [answerKeyByItemId]
 */
export function scoreMockSession(session, answerKeyByItemId) {
  const { profile, items, responses, timeSpentMs } = session;
  const totalItems = items.length;

  let correct = 0;
  let incorrect = 0;
  let unanswered = 0;

  /** @type {Map<string, { subject: string, correct: number, incorrect: number, unanswered: number }>} */
  const subjectMap = new Map();

  for (let i = 0; i < totalItems; i += 1) {
    const item = items[i];
    const subjectName =
      typeof item.subject === "string" && item.subject.trim().length > 0
        ? item.subject.trim()
        : "General";

    let bucket = subjectMap.get(subjectName);
    if (!bucket) {
      bucket = {
        subject: subjectName,
        correct: 0,
        incorrect: 0,
        unanswered: 0,
      };
      subjectMap.set(subjectName, bucket);
    }

    const selected = normalizeIndices(responses[i]);
    if (selected.length === 0) {
      unanswered += 1;
      bucket.unanswered += 1;
      continue;
    }

    let isCorrect;
    if (typeof answerKeyByItemId === "function") {
      isCorrect = Boolean(answerKeyByItemId(item, selected));
    } else {
      const expected = resolveAnswerIndices(item, answerKeyByItemId);
      isCorrect =
        expected.length > 0 &&
        selected.length === expected.length &&
        selected.every((val, idx) => val === expected[idx]);
    }

    if (isCorrect) {
      correct += 1;
      bucket.correct += 1;
    } else {
      incorrect += 1;
      bucket.incorrect += 1;
    }
  }

  const rawScore = round2(
    correct * profile.marksCorrect +
      incorrect * profile.marksWrong +
      unanswered * profile.marksUnanswered,
  );
  const maxScore = round2(totalItems * profile.marksCorrect);
  const marksGained = round2(correct * profile.marksCorrect);
  const marksLostNegative = round2(incorrect * Math.abs(profile.marksWrong));
  const marksLeftUnanswered = round2(unanswered * profile.marksCorrect);

  const totalTimeMs = timeSpentMs.reduce(
    (sum, ms) => sum + (Number.isFinite(ms) && ms > 0 ? ms : 0),
    0,
  );
  const avgTimeMs = totalItems > 0 ? Math.round(totalTimeMs / totalItems) : 0;

  const bySubject = Array.from(subjectMap.values())
    .sort((a, b) => a.subject.localeCompare(b.subject))
    .map((bucket) => ({
      subject: bucket.subject,
      correct: bucket.correct,
      incorrect: bucket.incorrect,
      unanswered: bucket.unanswered,
      netMarks: round2(
        bucket.correct * profile.marksCorrect +
          bucket.incorrect * profile.marksWrong +
          bucket.unanswered * profile.marksUnanswered,
      ),
    }));

  return {
    rawScore,
    maxScore,
    correct,
    incorrect,
    unanswered,
    marksGained,
    marksLostNegative,
    marksLeftUnanswered,
    totalTimeMs,
    avgTimeMs,
    bySubject,
  };
}
