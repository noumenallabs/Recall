import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  addHighlightRange,
  applyOptionElimination,
  applyOptionSelection,
  buildWordSelectionRange,
  clearMockSessionAnnotations,
  mockAnnotationKey,
  normalizeHighlightRanges,
  readMockAnnotations,
  removeHighlightRange,
  segmentStemText,
  toggleEliminatedOption,
  tokenizeStemWords,
  writeMockAnnotations,
} from '../lib/question-tools.mjs';
import {resolveReviewShortcut} from '../lib/review-shortcuts.mjs';
import {resolvePracticeShortcut} from '../lib/practice-session.mjs';

function makeMemoryStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key(i) {
      return Array.from(map.keys())[i] ?? null;
    },
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
  };
}

test('resolveReviewShortcut maps Shift+A..H and Shift+1..9 to eliminate_option while keeping Shift+B and Shift+S intact', () => {
  const base = {phase: 'test', optionCount: 4, hasSelection: false, canBury: true, canSuspend: true};

  // Shift+A, Shift+C, Shift+D eliminate options 0, 2, 3
  assert.deepEqual(resolveReviewShortcut({key: 'A', shiftKey: true}, base), {type: 'eliminate_option', index: 0});
  assert.deepEqual(resolveReviewShortcut({key: 'C', shiftKey: true}, base), {type: 'eliminate_option', index: 2});
  assert.deepEqual(resolveReviewShortcut({key: 'D', shiftKey: true}, base), {type: 'eliminate_option', index: 3});
  // Out-of-bounds option letter returns null
  assert.equal(resolveReviewShortcut({key: 'E', shiftKey: true}, base), null);

  // Shift+B keeps bury when canBury is true, and falls back to eliminate option B when canBury is false
  assert.deepEqual(resolveReviewShortcut({key: 'B', shiftKey: true}, base), {type: 'bury'});
  assert.deepEqual(
    resolveReviewShortcut({key: 'B', shiftKey: true}, {...base, canBury: false}),
    {type: 'eliminate_option', index: 1},
  );

  // Shift+S keeps suspend when canSuspend is true
  assert.deepEqual(resolveReviewShortcut({key: 'S', shiftKey: true}, base), {type: 'suspend'});
  assert.equal(resolveReviewShortcut({key: 'S', shiftKey: true}, {...base, canSuspend: false}), null);

  // Shift+1..9 works with raw digits, physical Digit codes, and shifted US symbols
  assert.deepEqual(resolveReviewShortcut({key: '1', shiftKey: true}, base), {type: 'eliminate_option', index: 0});
  assert.deepEqual(resolveReviewShortcut({key: '@', code: 'Digit2', shiftKey: true}, base), {type: 'eliminate_option', index: 1});
  assert.deepEqual(resolveReviewShortcut({key: '#', shiftKey: true}, base), {type: 'eliminate_option', index: 2});
  assert.deepEqual(resolveReviewShortcut({key: '$', code: 'Digit4', shiftKey: true}, base), {type: 'eliminate_option', index: 3});
  assert.equal(resolveReviewShortcut({key: '%', code: 'Digit5', shiftKey: true}, base), null);

  // Respects locked state for elimination while bury/suspend still work
  assert.equal(resolveReviewShortcut({key: 'A', shiftKey: true}, {...base, locked: true}), null);
  assert.equal(resolveReviewShortcut({key: '!', code: 'Digit1', shiftKey: true}, {...base, locked: true}), null);
  assert.deepEqual(resolveReviewShortcut({key: 'B', shiftKey: true}, {...base, locked: true}), {type: 'bury'});
  assert.deepEqual(resolveReviewShortcut({key: 'S', shiftKey: true}, {...base, locked: true}), {type: 'suspend'});

  // Reveal and read phases do not emit eliminate_option
  assert.equal(resolveReviewShortcut({key: 'A', shiftKey: true}, {...base, phase: 'reveal'}), null);
  assert.equal(resolveReviewShortcut({key: 'A', shiftKey: true}, {...base, phase: 'read'}), null);
});

test('resolvePracticeShortcut supports Shift+A..H and Shift+1..9 elimination in HuntFlow', () => {
  const base = {
    revealed: false,
    locked: false,
    optionCount: 4,
    askConfidence: true,
    selectedCount: 0,
  };

  assert.deepEqual(resolvePracticeShortcut({...base, key: 'A', shiftKey: true}), {type: 'eliminate_option', index: 0});
  assert.deepEqual(resolvePracticeShortcut({...base, key: 'B', shiftKey: true}), {type: 'eliminate_option', index: 1});
  assert.deepEqual(resolvePracticeShortcut({...base, key: '!', code: 'Digit1', shiftKey: true}), {type: 'eliminate_option', index: 0});
  assert.deepEqual(resolvePracticeShortcut({...base, key: '4', shiftKey: true}), {type: 'eliminate_option', index: 3});
  assert.equal(resolvePracticeShortcut({...base, key: '5', shiftKey: true}), null);
  assert.equal(resolvePracticeShortcut({...base, key: 'A', shiftKey: true, revealed: true}), null);
  assert.equal(resolvePracticeShortcut({...base, key: 'A', shiftKey: true, shortcutsEnabled: false}), null);
});

test('highlight range normalization, merging, removal, and composition with server findings', () => {
  const stem = 'A 58-year-old man presents with tearing chest pain and a widened mediastinum.';

  // Filters invalid ranges, clamps bounds, sorts, and merges overlapping/adjacent ranges
  const normalized = normalizeHighlightRanges(
    [
      {start: 32, end: 50},
      {start: -5, end: 13},
      {start: 45, end: 55},
      {start: 10, end: 10},
      {start: 55, end: 60},
      {start: 70, end: 999},
    ],
    stem.length,
  );
  assert.deepEqual(normalized, [
    {start: 0, end: 13},
    {start: 32, end: 60},
    {start: 70, end: stem.length},
  ]);

  // addHighlightRange merges new overlapping range into existing list
  let ranges = addHighlightRange([], {start: 2, end: 13}, stem.length);
  ranges = addHighlightRange(ranges, {start: 32, end: 50}, stem.length);
  assert.deepEqual(ranges, [
    {start: 2, end: 13},
    {start: 32, end: 50},
  ]);
  ranges = addHighlightRange(ranges, {start: 40, end: 76}, stem.length);
  assert.deepEqual(ranges, [
    {start: 2, end: 13},
    {start: 32, end: 76},
  ]);

  // removeHighlightRange removes only the targeted span
  const afterRemove = removeHighlightRange(ranges, 0);
  assert.deepEqual(afterRemove, [{start: 32, end: 76}]);

  // segmentStemText cleanly composes overlapping user highlights and server findings
  const segments = segmentStemText(
    stem,
    [{start: 32, end: 50}], // "tearing chest pain"
    [{start: 40, end: 76}], // "chest pain and a widened mediastinum"
  );
  assert.equal(segments.map((s) => s.text).join(''), stem);
  assert.deepEqual(
    segments.map(({start, end, userHighlightIndex, isFinding}) => ({start, end, userHighlightIndex, isFinding})),
    [
      {start: 0, end: 32, userHighlightIndex: null, isFinding: false},
      {start: 32, end: 40, userHighlightIndex: 0, isFinding: false},
      {start: 40, end: 50, userHighlightIndex: 0, isFinding: true},
      {start: 50, end: 76, userHighlightIndex: null, isFinding: true},
      {start: 76, end: stem.length, userHighlightIndex: null, isFinding: false},
    ],
  );
});

test('selection and elimination transitions stay mutually exclusive in single and multiple modes', () => {
  assert.deepEqual(toggleEliminatedOption([], 1), [1]);
  assert.deepEqual(toggleEliminatedOption([1, 3], 1), [3]);

  // Eliminating a selected option clears its selection
  assert.deepEqual(applyOptionElimination([1], [], 1), {selected: [], eliminated: [1]});
  // Un-eliminating leaves selection untouched
  assert.deepEqual(applyOptionElimination([0], [1], 1), {selected: [0], eliminated: []});

  // Selecting an eliminated option restores it and selects it (single-select)
  assert.deepEqual(applyOptionSelection([0], [1, 3], 1, false), {selected: [1], eliminated: [3]});

  // Multi-select: selecting an eliminated option restores and adds it; eliminating a selected option removes only that index
  assert.deepEqual(applyOptionSelection([0], [1, 3], 1, true), {selected: [0, 1], eliminated: [3]});
  assert.deepEqual(applyOptionElimination([0, 1], [3], 1), {selected: [0], eliminated: [1, 3]});
});

test('mock sessionStorage helpers persist per-item annotations and clear on session completion', () => {
  const storage = makeMemoryStorage();
  const s1 = 'mock-session-1';
  const s2 = 'mock-session-2';

  writeMockAnnotations(storage, s1, 'item-a', {
    eliminated: [3, 1, 1],
    highlights: [{start: 0, end: 12}],
  });
  writeMockAnnotations(storage, s1, 'item-b', {
    eliminated: [2],
    highlights: [],
  });
  writeMockAnnotations(storage, s2, 'item-a', {
    eliminated: [0],
    highlights: [{start: 5, end: 10}],
  });

  assert.deepEqual(readMockAnnotations(storage, s1, 'item-a', 50), {
    eliminated: [1, 3],
    highlights: [{start: 0, end: 12}],
  });
  assert.deepEqual(readMockAnnotations(storage, s1, 'item-b', 50), {
    eliminated: [2],
    highlights: [],
  });

  // Writing empty annotations removes the key cleanly
  writeMockAnnotations(storage, s1, 'item-b', {eliminated: [], highlights: []});
  assert.equal(storage.getItem(mockAnnotationKey(s1, 'item-b')), null);

  // Clearing session 1 leaves session 2 intact
  clearMockSessionAnnotations(storage, s1);
  assert.deepEqual(readMockAnnotations(storage, s1, 'item-a', 50), {eliminated: [], highlights: []});
  assert.deepEqual(readMockAnnotations(storage, s2, 'item-a', 50), {
    eliminated: [0],
    highlights: [{start: 5, end: 10}],
  });
});

test('tokenizeStemWords and buildWordSelectionRange map clinical words to exact stem offsets', () => {
  const stem = 'A 58-year-old man (BP 180/110 mmHg) has Hb 8.2 g/dL and tearing chest pain?';
  const tokens = tokenizeStemWords(stem);

  assert.deepEqual(
    tokens.map((t) => t.text),
    ['A', '58-year-old', 'man', 'BP', '180/110', 'mmHg', 'has', 'Hb', '8.2', 'g/dL', 'and', 'tearing', 'chest', 'pain'],
  );

  for (let i = 0; i < tokens.length; i += 1) {
    assert.equal(tokens[i].index, i);
    assert.equal(stem.slice(tokens[i].start, tokens[i].end), tokens[i].text);
  }

  // Forward multi-word range ("tearing chest pain")
  const forward = buildWordSelectionRange(tokens, 11, 13);
  assert.ok(forward);
  assert.equal(stem.slice(forward.start, forward.end), 'tearing chest pain');

  // Backward multi-word range ("Hb 8.2 g/dL")
  const backward = buildWordSelectionRange(tokens, 9, 7);
  assert.ok(backward);
  assert.equal(stem.slice(backward.start, backward.end), 'Hb 8.2 g/dL');

  // Single-word range ("58-year-old")
  const single = buildWordSelectionRange(tokens, 1, 1);
  assert.ok(single);
  assert.equal(stem.slice(single.start, single.end), '58-year-old');

  // Invalid inputs return null
  assert.equal(buildWordSelectionRange([], 0, 0), null);
  assert.equal(buildWordSelectionRange(tokens, -1, 2), null);
  assert.equal(buildWordSelectionRange(tokens, 0, 99), null);
  assert.deepEqual(tokenizeStemWords(''), []);
});

test('HighlightableStem exposes keyboard and single-pointer highlight controls with Shift+H and live announcements', () => {
  const src = readFileSync(new URL('../components/student/HighlightableStem.tsx', import.meta.url), 'utf8');
  assert.match(src, /aria-keyshortcuts=\{shortcutsEnabled \? 'Shift\+H' : undefined\}/);
  assert.match(src, /aria-pressed=\{highlightMode\}/);
  assert.match(src, /Clear highlights/);
  assert.match(src, /useAnnouncer/);
  assert.match(src, /announcePolite/);
  assert.match(src, /ArrowLeft/);
  assert.match(src, /ArrowRight/);
  assert.match(src, /ArrowUp/);
  assert.match(src, /ArrowDown/);
  assert.match(src, /'Home'/);
  assert.match(src, /'End'/);
  assert.match(src, /'Escape'/);
  assert.match(src, /aria-describedby=\{instructionsId\}/);
  assert.match(src, /onMouseUp=\{commitSelection\}/);
  assert.match(src, /onTouchEnd=\{commitSelection\}/);
  assert.match(src, /tap a highlighted word to remove it/);
  assert.match(src, /<h2\s+className=\{headingClassName\}\s+tabIndex=\{headingTabIndex\}\s+ref=\{headingRef\}/);
  assert.match(src, /findAdjacentLineTokenIndex/);

  // Toolbar and hint render before the internal <h2> so heading accessible names stay clean.
  const toolbarIdx = src.indexOf('role="toolbar"');
  const hintIdx = src.indexOf('className="mp-stem-hint"');
  const headingIdx = src.indexOf('{withHeading(textBodyNode)}');
  assert.ok(toolbarIdx > 0 && hintIdx > toolbarIdx && headingIdx > hintIdx);

  // Neither QuestionView nor ServerMockFlow wraps HighlightableStem inside an outer <h2>.
  const qv = readFileSync(new URL('../components/student/QuestionView.tsx', import.meta.url), 'utf8');
  const mockFlow = readFileSync(new URL('../components/student/ServerMockFlow.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(qv, /<h2[^>]*>(?:(?!<\/h2>)[\s\S])*?<HighlightableStem/);
  assert.doesNotMatch(mockFlow, /<h2[^>]*>(?:(?!<\/h2>)[\s\S])*?<HighlightableStem/);
  assert.match(qv, /<HighlightableStem[\s\S]*?headingClassName="student-stem q2-stem"[\s\S]*?headingRef=\{stemRef\}[\s\S]*?headingTabIndex=\{-1\}[\s\S]*?stemLabel=\{stemLabel\}/);

  assert.match(src, /from '\.\/shortcut-guards'/);
  assert.match(src, /hasOpenModal\(/);
  assert.match(src, /isReadingPopoverFocused\(/);
  assert.match(src, /isModalOrToolTarget\(/);
});

test('HighlightableStem rationale variant uses a block wrapper with footer toolbar and canonical popover tokens', () => {
  const src = readFileSync(new URL('../components/student/HighlightableStem.tsx', import.meta.url), 'utf8');
  const qv = readFileSync(new URL('../components/student/QuestionView.tsx', import.meta.url), 'utf8');
  const mr = readFileSync(new URL('../components/student/MockReviewClient.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');

  // Neither QuestionView nor MockReviewClient nests HighlightableStem inside a <p>.
  assert.doesNotMatch(qv, /<p[^>]*>(?:(?!<\/p>)[\s\S])*?<HighlightableStem/);
  assert.doesNotMatch(mr, /<p[^>]*>(?:(?!<\/p>)[\s\S])*?<HighlightableStem/);
  assert.match(qv, /variant="rationale"[\s\S]*?prefix=\{<strong>Why \{letter\(index\)\}\.<\/strong>\}/);
  assert.match(mr, /variant="rationale"[\s\S]*?prefix=\{<strong>\{isKey \? `Why \$\{letter\(i\)\}\.` : `Why not \$\{letter\(i\)\}\.`\}<\/strong>\}/);

  // HighlightableStem wraps rationale prose in <p className="mp-stem-rationale-text"> inside a block <div>.
  assert.match(src, /<p className="mp-stem-rationale-text">/);
  assert.doesNotMatch(src, /const Wrap = isRationale \? 'span' : 'div'/);

  // CSS promotes rationale wrapper and toolbar to block/flex, uses --shadow-pop, and color-mix() on primary hovers.
  assert.match(css, /\.mp-stem-wrap--rationale\s*\{[^}]*display:\s*block;/);
  assert.match(css, /\.mp-stem-toolbar--rationale\s*\{[^}]*display:\s*flex;/);
  assert.match(css, /\.mp-sel-bar\s*\{[^}]*box-shadow:\s*var\(--shadow-pop\);/);
  assert.match(
    css,
    /\.mp-stem-note-btn:hover\s*\{[^}]*background:\s*color-mix\(in srgb, var\(--accent\) 88%, var\(--accent-ink\)\);/,
  );
  assert.match(
    css,
    /\.mp-sel-bar__btn--primary:hover\s*\{[^}]*background:\s*color-mix\(in srgb, var\(--accent\) 88%, var\(--accent-ink\)\);/,
  );
});

test('open modals and active highlight mode suppress review and practice question shortcuts', () => {
  const reviewTestState = {
    phase: 'test',
    optionCount: 4,
    hasSelection: true,
    canAskConfidence: true,
    canBury: true,
    canSuspend: true,
  };
  const practiceState = {
    revealed: false,
    locked: false,
    optionCount: 4,
    askConfidence: true,
    selectedCount: 1,
  };

  for (const guard of [{isModalOpen: true}, {isReadingPopoverOpen: true}, {isHighlightMode: true}]) {
    const label = Object.keys(guard)[0];
    for (const ev of [
      {key: 'a'},
      {key: '1'},
      {key: 'A', shiftKey: true},
      {key: '!', code: 'Digit1', shiftKey: true},
      {key: 's'},
      {key: 'u'},
      {key: 'g'},
      {key: 'B', shiftKey: true},
      {key: 'S', shiftKey: true},
      {key: 'Enter'},
    ]) {
      assert.equal(
        resolveReviewShortcut({...ev, ...guard}, reviewTestState),
        null,
        `resolveReviewShortcut should block ${ev.key} when ${label} is true`,
      );
      assert.equal(
        resolvePracticeShortcut({...practiceState, ...ev, ...guard}),
        null,
        `resolvePracticeShortcut should block ${ev.key} when ${label} is true`,
      );
    }
  }
});
