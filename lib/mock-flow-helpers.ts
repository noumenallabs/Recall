export type MockSectionRange = {
  index: number;
  label: string;
  startIndex: number;
  endIndex: number;
};

export type MockResumeItem = {
  itemIndex: number;
  selectedIndices: number[];
  visited: boolean;
};

export type ItemSaveState = 'saved' | 'saving' | 'failed';

export type AggregateSaveStatus = {
  status: ItemSaveState;
  failedIndices: number[];
  savingCount: number;
};

/**
 * Normalizes server-provided section ranges so the UI always has at least one valid section
 * covering [0, totalItems).
 */
export function normalizeMockSections(
  sections: ReadonlyArray<MockSectionRange> | undefined | null,
  totalItems: number,
): MockSectionRange[] {
  if (totalItems <= 0) return [];
  if (!sections || sections.length === 0) {
    return [{index: 0, label: 'Section 1', startIndex: 0, endIndex: totalItems}];
  }
  const valid = sections
    .map((s, idx) => ({
      index: idx,
      label: s.label || `Section ${idx + 1}`,
      startIndex: Math.max(0, Math.min(totalItems, s.startIndex)),
      endIndex: Math.max(0, Math.min(totalItems, s.endIndex)),
    }))
    .filter((s) => s.endIndex > s.startIndex);
  if (valid.length === 0) {
    return [{index: 0, label: 'Section 1', startIndex: 0, endIndex: totalItems}];
  }
  return valid;
}

/**
 * Clamps a session's active section index to valid bounds.
 */
export function clampActiveSection(
  activeSection: number | undefined | null,
  sections: ReadonlyArray<MockSectionRange>,
): number {
  if (sections.length === 0) return 0;
  const raw = typeof activeSection === 'number' && Number.isInteger(activeSection) ? activeSection : 0;
  return Math.max(0, Math.min(sections.length - 1, raw));
}

/**
 * Determines which question index to resume on within the active section:
 * 1. If a tab-stored index exists and lies within [startIndex, endIndex), restore it.
 * 2. Otherwise, pick the first unanswered item in the active section.
 * 3. If all items in the active section are answered, pick the last visited item in that section.
 * 4. Fall back to section.startIndex.
 */
export function computeResumeIndex(
  items: ReadonlyArray<MockResumeItem>,
  section: MockSectionRange | undefined,
  storedIndex?: number | null,
): number {
  if (items.length === 0) return 0;
  const start = section ? section.startIndex : 0;
  const end = section ? Math.min(section.endIndex, items.length) : items.length;
  if (end <= start) return Math.max(0, Math.min(items.length - 1, start));

  if (typeof storedIndex === 'number' && Number.isInteger(storedIndex) && storedIndex >= start && storedIndex < end) {
    return storedIndex;
  }

  for (let i = start; i < end; i++) {
    if (items[i].selectedIndices.length === 0) {
      return i;
    }
  }

  for (let i = end - 1; i >= start; i--) {
    if (items[i].visited) {
      return i;
    }
  }

  return start;
}

/**
 * Aggregates per-item save states into a single header status and list of failed item indices.
 */
export function aggregateSaveStatus(saveStates: Readonly<Record<number, ItemSaveState>>): AggregateSaveStatus {
  const failedIndices: number[] = [];
  let savingCount = 0;

  for (const [key, state] of Object.entries(saveStates)) {
    const idx = Number(key);
    if (state === 'failed') failedIndices.push(idx);
    else if (state === 'saving') savingCount++;
  }

  failedIndices.sort((a, b) => a - b);

  if (failedIndices.length > 0) {
    return {status: 'failed', failedIndices, savingCount};
  }
  if (savingCount > 0) {
    return {status: 'saving', failedIndices, savingCount};
  }
  return {status: 'saved', failedIndices, savingCount: 0};
}
