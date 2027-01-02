import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {
  computeSegmentStates,
  countDoneItems,
  getDisabledSegmentIndices,
  getFirstUnansweredIndex,
  getItemNavState,
  getNextNavigableIndex,
  getPrevNavigableIndex,
  isItemNavigable,
  markAnswered,
  markDeferred,
  markQueuedOffline,
  pruneSettledNavState,
  undoAnswered,
  undoDeferred,
} from '../lib/quiz-navigation.ts';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('lib/quiz-navigation state transitions cover unanswered, queued_offline, answered, deferred, undo, and undoDeferred', () => {
  const reveal = {correct: true, key: [1], rationales: ['r0', 'r1']};
  let map = {};

  assert.deepEqual(getItemNavState(map, 'q1'), {status: 'unanswered'});
  assert.deepEqual(getItemNavState(map, undefined), {status: 'unanswered'});

  // Queue offline preserves selection, elimination, and confidence without mutating input arrays
  const selected = [2];
  const eliminated = [0];
  map = markQueuedOffline(map, 'q1', {selected, eliminated, confidence: 'unsure'});
  selected.push(3);
  eliminated.push(1);
  assert.deepEqual(getItemNavState(map, 'q1'), {
    status: 'queued_offline',
    selected: [2],
    eliminated: [0],
    confidence: 'unsure',
  });

  // Answer online
  map = markAnswered(map, 'q2', {
    selected: [1],
    eliminated: [3],
    confidence: 'sure',
    reveal,
  });
  assert.deepEqual(getItemNavState(map, 'q2'), {
    status: 'answered',
    selected: [1],
    eliminated: [3],
    confidence: 'sure',
    reveal,
  });

  // Undo answered reverts to unanswered
  const afterUndo = undoAnswered(map, 'q2');
  assert.deepEqual(getItemNavState(afterUndo, 'q2'), {status: 'unanswered'});
  assert.equal(undoAnswered(afterUndo, 'q2'), afterUndo, 'undoAnswered is a referential no-op when absent');

  // Deferring an unanswered card and undoing restores unanswered
  let buriedUnanswered = markDeferred(map, 'q3', 'bury');
  assert.deepEqual(getItemNavState(buriedUnanswered, 'q3'), {status: 'deferred', reason: 'bury'});
  buriedUnanswered = undoDeferred(buriedUnanswered, 'q3');
  assert.deepEqual(getItemNavState(buriedUnanswered, 'q3'), {status: 'unanswered'});

  // Deferring an answered card (suspend) preserves previous snapshot and undoDeferred restores it
  let suspendedAnswered = markDeferred(map, 'q2', 'suspend');
  const suspendedEntry = getItemNavState(suspendedAnswered, 'q2');
  assert.equal(suspendedEntry.status, 'deferred');
  assert.equal(suspendedEntry.reason, 'suspend');
  assert.deepEqual(suspendedEntry.previous, getItemNavState(map, 'q2'));
  suspendedAnswered = undoDeferred(suspendedAnswered, 'q2');
  assert.deepEqual(getItemNavState(suspendedAnswered, 'q2'), getItemNavState(map, 'q2'));

  // undoDeferred on non-deferred item is a referential no-op
  assert.equal(undoDeferred(map, 'q1'), map);
  assert.equal(undoDeferred(map, 'missing'), map);
});

test('pruneSettledNavState removes dropped item IDs and keeps referential identity when unchanged', () => {
  let map = {};
  map = markAnswered(map, 'q1', {selected: [0], eliminated: [], confidence: 'sure', reveal: {ok: true}});
  map = markQueuedOffline(map, 'q2', {selected: [1], eliminated: [], confidence: 'guess'});
  map = markDeferred(map, 'q3', 'bury');

  const unchanged = pruneSettledNavState(map, new Set(['q1', 'q2', 'q3', 'q4']));
  assert.equal(unchanged, map);

  const pruned = pruneSettledNavState(map, new Set(['q1', 'q3']));
  assert.equal(getItemNavState(pruned, 'q1').status, 'answered');
  assert.equal(getItemNavState(pruned, 'q2').status, 'unanswered');
  assert.equal(getItemNavState(pruned, 'q3').status, 'deferred');
});

test('navigation helpers skip deferred items for Previous, Next, and direct navigator jumps', () => {
  const items = ['q0', 'q1', 'q2', 'q3', 'q4'];
  let map = {};
  map = markAnswered(map, 'q0', {selected: [0], eliminated: [], confidence: 'sure', reveal: {c: true}});
  map = markDeferred(map, 'q1', 'bury');
  map = markDeferred(map, 'q2', 'suspend');
  map = markQueuedOffline(map, 'q3', {selected: [2], eliminated: [], confidence: 'unsure'});

  // Direct navigability checks bounds and deferred exclusion
  assert.equal(isItemNavigable(items, map, 0, 0, 4), true);
  assert.equal(isItemNavigable(items, map, 1, 0, 4), false);
  assert.equal(isItemNavigable(items, map, 2, 0, 4), false);
  assert.equal(isItemNavigable(items, map, 3, 0, 4), true);
  assert.equal(isItemNavigable(items, map, 4, 0, 3), false);
  assert.equal(isItemNavigable(items, map, 0, 1, 4), false);

  // Previous skips over consecutive buried/suspended cards
  assert.equal(getPrevNavigableIndex(items, map, 4, 0), 3);
  assert.equal(getPrevNavigableIndex(items, map, 3, 0), 0);
  assert.equal(getPrevNavigableIndex(items, map, 0, 0), null);
  // Respects paged stretch minIndex (if all prior cards in stretch are deferred, canPrev is false)
  assert.equal(getPrevNavigableIndex(items, map, 3, 1), null);

  // Next skips over consecutive deferred cards up to furthestIndex
  assert.equal(getNextNavigableIndex(items, map, 0, 4), 3);
  assert.equal(getNextNavigableIndex(items, map, 0, 2), null);
  assert.equal(getNextNavigableIndex(items, map, 3, 4), 4);
  assert.equal(getNextNavigableIndex(items, map, 4, 4), null);
});

test('progress counting and unanswered lookup prevent overcounting after Undo and prevent early finish', () => {
  const items = ['q0', 'q1', 'q2'];
  let map = {};

  // Scenario: answer q0, undo q0, jump ahead and answer q1, queue q2 offline
  map = markAnswered(map, 'q0', {selected: [0], eliminated: [], confidence: 'sure', reveal: {c: true}});
  assert.equal(countDoneItems(items, map), 1);

  map = undoAnswered(map, 'q0');
  assert.equal(countDoneItems(items, map), 0);

  map = markAnswered(map, 'q1', {selected: [1], eliminated: [], confidence: 'unsure', reveal: {c: false}});
  assert.equal(countDoneItems(items, map), 1);

  // Segment states reflect q0 as todo (not done) while on q1
  assert.deepEqual(
    computeSegmentStates({itemIds: items, map, total: 3, currentSegmentIndex: 1}),
    ['todo', 'current', 'todo'],
  );

  // Offline-queued q2 counts as done and shows 'done' when viewing q0
  map = markQueuedOffline(map, 'q2', {selected: [2], eliminated: [], confidence: 'guess'});
  assert.equal(countDoneItems(items, map), 2);
  assert.deepEqual(
    computeSegmentStates({itemIds: items, map, total: 3, currentSegmentIndex: 0}),
    ['current', 'done', 'done'],
  );

  // Before finishing at index 2, getFirstUnansweredIndex routes back to q0 (index 0)
  assert.equal(getFirstUnansweredIndex(items, map, 0, 2), 0);

  // Burying q0 leaves no unanswered items left, and disables segment 0
  map = markDeferred(map, 'q0', 'bury');
  assert.equal(getFirstUnansweredIndex(items, map, 0, 2), null);
  assert.equal(countDoneItems(items, map), 2);
  assert.deepEqual(getDisabledSegmentIndices(items, map, {total: 3}), [0]);
});

test('segmentStates and disabledIndices support answeredBefore offsets and pagedRun stretchStartIndex', () => {
  const items = ['q0', 'q1', 'q2', 'q3'];
  let map = {};
  map = markAnswered(map, 'q0', {selected: [0], eliminated: [], confidence: 'sure', reveal: {c: true}});
  map = markDeferred(map, 'q1', 'bury');
  map = markQueuedOffline(map, 'q2', {selected: [1], eliminated: [], confidence: 'unsure'});

  // Standard session with answeredBefore = 2 (total = 6)
  assert.deepEqual(
    computeSegmentStates({itemIds: items, map, total: 6, currentSegmentIndex: 5, segmentOffset: 2}),
    ['done', 'done', 'done', 'todo', 'done', 'current'],
  );
  assert.deepEqual(
    getDisabledSegmentIndices(items, map, {total: 6, segmentOffset: 2}),
    [3],
  );

  // Paged stretch starting at index 1 (stretch shows q1, q2, q3)
  assert.equal(countDoneItems(items, map, 1), 1);
  assert.deepEqual(
    computeSegmentStates({itemIds: items, map, total: 3, currentSegmentIndex: 2, startIndex: 1}),
    ['todo', 'done', 'current'],
  );
  assert.deepEqual(
    getDisabledSegmentIndices(items, map, {total: 3, startIndex: 1}),
    [0],
  );
});

test('FocusHeader requires total > 1 for interactive navigator and supports disabledIndices across all surfaces', () => {
  const header = src('components/student/FocusHeader.tsx');
  assert.match(header, /disabledIndices\?: ReadonlyArray<number>/);
  assert.match(header, /const interactive = segmented && total > 1 && Boolean\(onSelectQuestion\) && navCount > 0;/);
  assert.match(header, /const isNavigable = \(i: number\) => interactive && i >= navigableStart && i < navEnd && !isDisabled\(i\);/);
  assert.match(header, /if \(!isNavigable\(targetIndex\)\) return;/);
  assert.match(header, /disabled: !canJump/);
  const palette = src('components/ui/Palette.tsx');
  assert.match(palette, /disabled=\{Boolean\(item\.disabled\)\}/);

  const shell = src('components/student/PracticeSessionShell.tsx');
  assert.match(shell, /disabledIndices\?: ReadonlyArray<number>/);
  assert.match(shell, /disabledIndices=\{disabledIndices\}/);
});

test('usePracticeSession exposes restoreQueuedLocal and QuizFlow wires offline restore, deferred banner preservation, and unanswered routing', () => {
  const session = src('components/student/usePracticeSession.ts');
  assert.match(session, /const restoreQueuedLocal = useCallback\(\(\) => \{\s*setDeferredLocal\(true\);\s*setSyncState\('local'\);\s*\}, \[\]\);/);
  assert.match(session, /restoreQueuedLocal,/);

  const quiz = src('components/student/QuizFlow.tsx');
  assert.match(quiz, /from '\.\.\/\.\.\/lib\/quiz-navigation'/);
  assert.match(quiz, /markQueuedOffline\(/);
  assert.match(quiz, /session\.restoreQueuedLocal\(\)/);
  assert.match(quiz, /getPrevNavigableIndex\(/);
  assert.match(quiz, /getNextNavigableIndex\(/);
  assert.match(quiz, /getFirstUnansweredIndex\(/);
  assert.match(quiz, /countDoneItems\(/);
  assert.match(quiz, /getDisabledSegmentIndices\(/);
  assert.match(quiz, /disabledIndices=\{disabledIndices\}/);
});
