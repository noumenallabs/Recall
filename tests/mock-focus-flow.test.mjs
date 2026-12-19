import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  aggregateSaveStatus,
  clampActiveSection,
  computeResumeIndex,
  normalizeMockSections,
} from '../lib/mock-flow-helpers.ts';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('normalizeMockSections preserves valid server sections and synthesizes a fallback when empty', () => {
  const serverSections = [
    {index: 0, label: 'Section 1', startIndex: 0, endIndex: 36},
    {index: 1, label: 'Section 2', startIndex: 36, endIndex: 72},
  ];
  assert.deepEqual(normalizeMockSections(serverSections, 72), serverSections);
  assert.deepEqual(normalizeMockSections([], 10), [
    {index: 0, label: 'Section 1', startIndex: 0, endIndex: 10},
  ]);
  assert.deepEqual(normalizeMockSections(null, 0), []);
});

test('clampActiveSection keeps active section within valid bounds', () => {
  const sections = normalizeMockSections(
    [
      {index: 0, label: 'Section 1', startIndex: 0, endIndex: 5},
      {index: 1, label: 'Section 2', startIndex: 5, endIndex: 10},
    ],
    10,
  );
  assert.equal(clampActiveSection(undefined, sections), 0);
  assert.equal(clampActiveSection(-1, sections), 0);
  assert.equal(clampActiveSection(1, sections), 1);
  assert.equal(clampActiveSection(9, sections), 1);
});

test('computeResumeIndex restores stored index in active section, or falls back to first unanswered then last visited', () => {
  const section = {index: 1, label: 'Section 2', startIndex: 3, endIndex: 6};
  const items = [
    {itemIndex: 0, selectedIndices: [1], visited: true},
    {itemIndex: 1, selectedIndices: [0], visited: true},
    {itemIndex: 2, selectedIndices: [2], visited: true},
    {itemIndex: 3, selectedIndices: [1], visited: true},
    {itemIndex: 4, selectedIndices: [], visited: true},
    {itemIndex: 5, selectedIndices: [], visited: false},
  ];

  // Valid stored index inside section 2 wins
  assert.equal(computeResumeIndex(items, section, 5), 5);
  // Stored index from locked section 1 is ignored -> first unanswered in section 2 (index 4)
  assert.equal(computeResumeIndex(items, section, 1), 4);
  // Without stored index -> first unanswered in section 2 (index 4)
  assert.equal(computeResumeIndex(items, section, null), 4);

  // When all items in section 2 are answered -> last visited in section 2
  const allAnswered = items.map((it) => ({
    ...it,
    selectedIndices: [0],
    visited: it.itemIndex <= 4,
  }));
  assert.equal(computeResumeIndex(allAnswered, section, null), 4);
});

test('aggregateSaveStatus prioritizes failed over saving over saved', () => {
  assert.deepEqual(aggregateSaveStatus({}), {
    status: 'saved',
    failedIndices: [],
    savingCount: 0,
  });
  assert.deepEqual(aggregateSaveStatus({0: 'saved', 1: 'saving'}), {
    status: 'saving',
    failedIndices: [],
    savingCount: 1,
  });
  assert.deepEqual(aggregateSaveStatus({0: 'saved', 3: 'failed', 1: 'saving', 2: 'failed'}), {
    status: 'failed',
    failedIndices: [2, 3],
    savingCount: 1,
  });
});

test('mock focus mode, exit guard, save queue, auto-resume, and locked sections contracts hold', () => {
  const bottomNav = src('components/ui/BottomNav.tsx');
  assert.match(bottomNav, /FOCUS_PATHS\s*=\s*\[[^\]]*'\/mock'[^\]]*\]/);

  const mockPage = src('app/(student)/mock/page.tsx');
  assert.match(mockPage, /activeMock\(\)/);
  assert.match(mockPage, /initialSession=\{active \?\? null\}/);

  const mockFlow = src('components/student/ServerMockFlow.tsx');
  assert.match(mockFlow, /beforeunload/);
  assert.match(mockFlow, /Exit exam/);
  assert.match(mockFlow, /Back to Home/);
  assert.match(mockFlow, /All answers saved/);
  assert.match(mockFlow, /Saving\.\.\./);
  assert.match(mockFlow, /Unsaved changes/);
  assert.match(mockFlow, /Retry save/);
  assert.match(mockFlow, /flushPendingSaves/);
  assert.match(mockFlow, /lockMockSectionAction/);
  assert.match(mockFlow, /Lock \{activeSection\.label\}/);
});
