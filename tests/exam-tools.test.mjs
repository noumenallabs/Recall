import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LAB_PANELS, LAB_VALUES, filterLabValues, groupLabValuesByPanel} from '../lib/lab-values.mjs';
import {
  allClear,
  applyMemory,
  applyPercent,
  applySqrt,
  clearEntry,
  createCalculatorState,
  evaluateEquals,
  inputBackspace,
  inputDecimal,
  inputDigit,
  inputOperator,
  toggleSign,
} from '../lib/calculator.mjs';
import {resolveReviewShortcut} from '../lib/review-shortcuts.mjs';
import {resolvePracticeShortcut} from '../lib/practice-session.mjs';
import {
  LAB_SEARCH_ANNOUNCE_DEBOUNCE_MS,
  formatLabSearchAnnouncement,
  getExamToolKeyShortcuts,
  resolveCalculatorKey,
  resolveExamToolShortcut,
} from '../lib/exam-tools-a11y.mjs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('lab values dataset covers all 6 required panels with Conventional and SI units', () => {
  const panelIds = LAB_PANELS.map((p) => p.id);
  assert.deepEqual(panelIds, [
    'electrolytes-abg',
    'serum-chemistry',
    'hematology',
    'coagulation',
    'urine',
    'csf',
  ]);

  const grouped = groupLabValuesByPanel(LAB_VALUES);
  assert.equal(grouped.length, 6);
  for (const group of grouped) {
    assert.ok(group.items.length >= 4, `Panel ${group.id} has at least 4 entries`);
    for (const item of group.items) {
      assert.ok(item.name.length > 0);
      assert.ok(item.conventional.range.length > 0);
      assert.ok(item.si.range.length > 0);
    }
  }
});

test('filterLabValues searches names and common abbreviations case-insensitively in under 50ms', () => {
  const start = performance.now();
  const hco3 = filterLabValues('HCO3');
  const hco3Minus = filterLabValues('hco3-');
  const albumin = filterLabValues('albumin');
  const hb = filterLabValues('Hb');
  const na = filterLabValues('Na+');
  const ca = filterLabValues('Ca2+');
  const pth = filterLabValues('PTH');
  const cr = filterLabValues('Cr');
  const elapsed = performance.now() - start;

  if (process.env.RECALL_BENCH === '1') {
    assert.ok(elapsed < 50, `Expected search under 50ms, took ${elapsed.toFixed(2)}ms`);
  }
  assert.ok(hco3.some((v) => v.id === 'bicarbonate'));
  assert.ok(hco3Minus.some((v) => v.id === 'bicarbonate'));
  assert.ok(albumin.some((v) => v.id === 'albumin'));
  assert.ok(hb.some((v) => v.id === 'hemoglobin'));
  assert.ok(na.some((v) => v.id === 'sodium'));
  assert.ok(ca.some((v) => v.id === 'calcium-total'));
  assert.ok(pth.some((v) => v.id === 'pth'));
  assert.ok(cr.some((v) => v.id === 'creatinine'));

  const alb = albumin.find((v) => v.id === 'albumin');
  assert.deepEqual(alb?.conventional, {range: '3.5–5.0', unit: 'g/dL'});
  assert.deepEqual(alb?.si, {range: '35–50', unit: 'g/L'});

  assert.equal(filterLabValues('nonexistent-xyz-lab').length, 0);
});

test('calculator computes four-function arithmetic, albumin-corrected anion gap, unary ops, and memory', () => {
  // Albumin-corrected anion gap: Na 136 - Cl 108 - HCO3 16 = 12
  let s = createCalculatorState();
  for (const d of '136') s = inputDigit(s, d);
  s = inputOperator(s, '-');
  for (const d of '108') s = inputDigit(s, d);
  s = inputOperator(s, '-');
  for (const d of '16') s = inputDigit(s, d);
  s = evaluateEquals(s);
  assert.equal(s.display, '12');

  // Store 12 in memory, compute 2.5 * (4 - 1.6) = 6, add memory -> 18
  s = applyMemory(s, 'M+');
  assert.equal(s.memory, 12);

  s = inputDigit(s, '4');
  s = inputOperator(s, '-');
  s = inputDigit(s, '1');
  s = inputDecimal(s);
  s = inputDigit(s, '6');
  s = evaluateEquals(s);
  assert.equal(s.display, '2.4');

  s = inputOperator(s, '*');
  s = inputDigit(s, '2');
  s = inputDecimal(s);
  s = inputDigit(s, '5');
  s = evaluateEquals(s);
  assert.equal(s.display, '6');

  s = applyMemory(s, 'M+');
  assert.equal(s.memory, 18);

  s = applyMemory(s, 'MR');
  assert.equal(s.display, '18');

  s = applyMemory(s, 'M-');
  assert.equal(s.memory, 0);

  s = applyMemory(s, 'M+');
  s = applyMemory(s, 'MC');
  assert.equal(s.memory, 0);

  // Square root, sign toggle, percent, backspace, clearEntry, allClear
  s = allClear(s);
  s = inputDigit(s, '8');
  s = inputDigit(s, '1');
  s = applySqrt(s);
  assert.equal(s.display, '9');

  s = toggleSign(s);
  assert.equal(s.display, '-9');
  s = applySqrt(s);
  assert.equal(s.display, 'Error');
  assert.equal(s.error, true);

  // Division by zero -> Error, cleared by digit or AC
  s = allClear(s);
  s = inputDigit(s, '5');
  s = inputOperator(s, '/');
  s = inputDigit(s, '0');
  s = evaluateEquals(s);
  assert.equal(s.display, 'Error');
  assert.equal(s.error, true);

  s = inputDigit(s, '2');
  s = inputDigit(s, '5');
  s = inputDigit(s, '0');
  s = inputBackspace(s);
  assert.equal(s.display, '25');
  s = applyPercent(s);
  assert.equal(s.display, '0.25');

  // Clear entry preserves pending operator & accumulator
  s = allClear(s);
  s = inputDigit(s, '1');
  s = inputDigit(s, '0');
  s = inputOperator(s, '+');
  s = inputDigit(s, '9');
  s = clearEntry(s);
  assert.equal(s.display, '0');
  s = inputDigit(s, '5');
  s = evaluateEquals(s);
  assert.equal(s.display, '15');
});

test('review and practice shortcuts pause when calculator or lab search has focus', () => {
  for (const key of ['1', '4', 'a', 'd', 's', 'u', 'g', 'Enter', ' ']) {
    assert.equal(
      resolveReviewShortcut(
        {key, isToolFocused: true},
        {phase: 'test', optionCount: 4, hasSelection: true, canBury: true, canSuspend: true},
      ),
      null,
      `resolveReviewShortcut should ignore ${key} when isToolFocused is true`,
    );
    assert.equal(
      resolvePracticeShortcut({
        key,
        isToolFocused: true,
        revealed: false,
        locked: false,
        optionCount: 4,
        askConfidence: true,
        selectedCount: 1,
      }),
      null,
      `resolvePracticeShortcut should ignore ${key} when isToolFocused is true`,
    );
  }
});

test('FocusHeader and ServerMockFlow render ExamTools without breaking offline client-side rules', () => {
  assert.match(src('components/student/FocusHeader.tsx'), /<ExamTools\s*\/>/);
  assert.match(src('components/student/ServerMockFlow.tsx'), /<ExamTools\s*\/>/);

  const examToolsSrc = src('components/student/ExamTools.tsx');
  assert.match(examToolsSrc, /useShortcutsEnabled/);
  assert.match(examToolsSrc, /aria-keyshortcuts=\{keyShortcuts\.labs\}/);
  assert.match(examToolsSrc, /aria-keyshortcuts=\{keyShortcuts\.calc\}/);
  assert.match(examToolsSrc, /\(min-width:\s*960px\)/);
  assert.match(examToolsSrc, /function\s+ExamToolShell\b/);
  assert.match(examToolsSrc, /<Sheet\b[\s\S]*dataExamTool=\{dataTool\}/);

  const labPanelSrc = src('components/student/LabReferencePanel.tsx');
  assert.doesNotMatch(labPanelSrc, /<Sheet\b/);
  assert.match(labPanelSrc, /tabIndex=\{0\}/);
  assert.match(labPanelSrc, /useAnnouncer/);
  assert.doesNotMatch(labPanelSrc, /fetch\(/);

  const sheetSrc = src('components/ui/Sheet.tsx');
  assert.match(sheetSrc, /data-exam-tool=\{dataExamTool\}/);

  const shortcutGuardsSrc = src('components/student/shortcut-guards.ts');
  assert.match(shortcutGuardsSrc, /\[data-exam-tool="calculator"\],\[data-exam-tool="labs"\]/);
  assert.match(shortcutGuardsSrc, /dialog\[open\]/);
  assert.match(shortcutGuardsSrc, /\[role="dialog"\]\[aria-modal="true"\]/);
  assert.match(shortcutGuardsSrc, /\[data-reading-popover="true"\]/);
  assert.match(shortcutGuardsSrc, /\[data-highlight-mode="true"\]/);
  assert.match(shortcutGuardsSrc, /document\.activeElement instanceof HTMLElement/);
  assert.doesNotMatch(shortcutGuardsSrc, /data-exam-tool="labs-search"/);

  const reviewShortcutsSrc = src('components/student/useReviewShortcuts.ts');
  assert.match(reviewShortcutsSrc, /from '\.\/shortcut-guards'/);
  assert.match(reviewShortcutsSrc, /isExamToolTarget\(/);
  assert.match(reviewShortcutsSrc, /hasOpenModal\(/);
  assert.match(reviewShortcutsSrc, /isHighlightModeActive\(/);
  assert.doesNotMatch(reviewShortcutsSrc, /data-exam-tool="labs-search"/);

  const practiceSessionSrc = src('components/student/usePracticeSession.ts');
  assert.match(practiceSessionSrc, /from '\.\/shortcut-guards'/);
  assert.match(practiceSessionSrc, /isExamToolTarget\(/);
  assert.match(practiceSessionSrc, /hasOpenModal\(/);
  assert.match(practiceSessionSrc, /isHighlightModeActive\(/);
  assert.doesNotMatch(practiceSessionSrc, /data-exam-tool="labs-search"/);

  assert.match(examToolsSrc, /from '\.\/shortcut-guards'/);
  assert.match(examToolsSrc, /hasOpenNonToolModal\(/);
  assert.match(examToolsSrc, /isReadingPopoverFocused\(/);
  assert.match(examToolsSrc, /isHighlightModeActive\(/);

  const calcSrc = src('components/student/BasicCalculator.tsx');
  assert.doesNotMatch(calcSrc, /<Sheet\b/);
  assert.doesNotMatch(calcSrc, /fetch\(/);
});

test('LabReferencePanel reuses SegmentedTabs, FocusHeader groups actions, and CSS reserves drawer width and footer clearance', () => {
  const focusHeaderSrc = src('components/student/FocusHeader.tsx');
  assert.match(focusHeaderSrc, /className="q2-header__actions"/);

  const labPanelSrc = src('components/student/LabReferencePanel.tsx');
  assert.match(labPanelSrc, /<SegmentedTabs[\s\S]*mode="radiogroup"[\s\S]*size="compact"/);
  assert.doesNotMatch(labPanelSrc, /\bet-unit-toggle\b|\bet-unit-btn\b/);

  const css = src('app/styles/redesign-question.css');
  assert.doesNotMatch(css, /\.et-unit-toggle\b|\.et-unit-btn\b/);
  assert.doesNotMatch(css, /\.q2-reading\s*\{[^}]*margin-right:\s*-6px/);
  assert.match(css, /main\.student-main:has\(\.et-drawer\)\s*\{[^}]*max-width:/);
  assert.match(css, /\.student-main:has\(\.student-sticky\)\s+\.et-calc-popover\s*\{[^}]*bottom:\s*calc\(var\(--sticky-footer-h,\s*132px\)\s*\+\s*var\(--space-3\)\)/);
});

test('exam-tool overlays declare dvh height fallbacks, scroll containment, and close-button active feedback', () => {
  const css = src('app/styles/redesign-question.css');

  const labListBlock = css.match(/(?:^|\n)\.et-lab-list\s*(?:,[^{}]*)?\{([^}]*)\}/)?.[1] ?? '';
  assert.ok(labListBlock, 'Expected .et-lab-list rule in app/styles/redesign-question.css');
  assert.match(labListBlock, /overscroll-behavior\s*:\s*contain\s*;/);

  const sheetLabListBlock = css.match(/\.et-sheet\s+\.et-lab-list\s*(?:,[^{}]*)?\{([^}]*)\}/)?.[1] ?? '';
  assert.ok(sheetLabListBlock, 'Expected .et-sheet .et-lab-list rule in app/styles/redesign-question.css');
  assert.match(sheetLabListBlock, /max-height\s*:\s*55vh\s*;\s*max-height\s*:\s*55dvh\s*;/);

  const calcPopoverBlock = css.match(/(?:^|\n)\.et-calc-popover\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.ok(calcPopoverBlock, 'Expected .et-calc-popover rule in app/styles/redesign-question.css');
  assert.match(
    calcPopoverBlock,
    /max-height\s*:\s*calc\(100vh\s*-\s*var\(--nav-h\)\s*-\s*var\(--space-6\)\)\s*;\s*max-height\s*:\s*calc\(100dvh\s*-\s*var\(--nav-h\)\s*-\s*var\(--space-6\)\)\s*;/,
  );

  const stickyCalcPopoverBlock =
    css.match(/\.student-main:has\(\.student-sticky\)\s+\.et-calc-popover\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.ok(stickyCalcPopoverBlock, 'Expected .student-main:has(.student-sticky) .et-calc-popover rule');
  assert.match(
    stickyCalcPopoverBlock,
    /max-height\s*:\s*calc\(100vh\s*-\s*var\(--nav-h\)\s*-\s*var\(--sticky-footer-h,\s*132px\)\s*-\s*var\(--space-5\)\)\s*;\s*max-height\s*:\s*calc\(100dvh\s*-\s*var\(--nav-h\)\s*-\s*var\(--sticky-footer-h,\s*132px\)\s*-\s*var\(--space-5\)\)\s*;/,
  );

  const calcBodyBlock = css.match(/(?:^|\n)\.et-calc-body\s*(?:,[^{}]*)?\{([^}]*)\}/)?.[1] ?? '';
  assert.ok(calcBodyBlock, 'Expected .et-calc-body rule in app/styles/redesign-question.css');
  assert.match(calcBodyBlock, /overscroll-behavior\s*:\s*contain\s*;/);

  const closeActiveBlock = css.match(/\.et-panel-close:active\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.ok(closeActiveBlock, 'Expected .et-panel-close:active rule in app/styles/redesign-question.css');
  assert.match(closeActiveBlock, /transform\s*:\s*translateY\(1px\)\s*;/);
});

test('exam-tools-a11y gates Shift+L and Shift+C by shortcutsEnabled while keeping Escape active', () => {
  assert.deepEqual(getExamToolKeyShortcuts(true), {labs: 'Shift+L', calc: 'Shift+C'});
  assert.deepEqual(getExamToolKeyShortcuts(false), {labs: undefined, calc: undefined});

  // Enabled: Shift+L and Shift+C toggle panels unless focus is in an editable field or modifier held.
  assert.deepEqual(
    resolveExamToolShortcut({key: 'L', shiftKey: true}, {labsOpen: false, calcOpen: false, shortcutsEnabled: true}),
    {type: 'toggle_labs'},
  );
  assert.deepEqual(
    resolveExamToolShortcut({key: 'c', shiftKey: true}, {labsOpen: false, calcOpen: false, shortcutsEnabled: true}),
    {type: 'toggle_calc'},
  );
  assert.equal(
    resolveExamToolShortcut(
      {key: 'L', shiftKey: true, isEditableTarget: true},
      {labsOpen: false, calcOpen: false, shortcutsEnabled: true},
    ),
    null,
  );
  assert.equal(
    resolveExamToolShortcut(
      {key: 'L', shiftKey: true, ctrlKey: true},
      {labsOpen: false, calcOpen: false, shortcutsEnabled: true},
    ),
    null,
  );

  // Disabled: Shift+L and Shift+C do nothing, but Escape still closes open panels.
  assert.equal(
    resolveExamToolShortcut({key: 'L', shiftKey: true}, {labsOpen: false, calcOpen: false, shortcutsEnabled: false}),
    null,
  );
  assert.equal(
    resolveExamToolShortcut({key: 'C', shiftKey: true}, {labsOpen: false, calcOpen: false, shortcutsEnabled: false}),
    null,
  );
  assert.deepEqual(
    resolveExamToolShortcut(
      {key: 'Escape', isEditableTarget: true, focusInLabs: true},
      {labsOpen: true, calcOpen: false, shortcutsEnabled: false},
    ),
    {type: 'close_labs'},
  );
  assert.deepEqual(
    resolveExamToolShortcut(
      {key: 'Escape', focusInCalc: true},
      {labsOpen: true, calcOpen: true, lastOpened: 'labs', shortcutsEnabled: false},
    ),
    {type: 'close_calc'},
  );
  assert.deepEqual(
    resolveExamToolShortcut(
      {key: 'Escape'},
      {labsOpen: true, calcOpen: true, lastOpened: 'calc', shortcutsEnabled: false},
    ),
    {type: 'close_calc'},
  );
  assert.equal(
    resolveExamToolShortcut({key: 'Escape'}, {labsOpen: false, calcOpen: false, shortcutsEnabled: false}),
    null,
  );

  // Foreground modal, reading popover, highlight mode, or defaultPrevented blocks Escape, Shift+L, and Shift+C.
  for (const guard of [
    {isModalOpen: true},
    {isReadingPopoverOpen: true},
    {isHighlightMode: true},
    {defaultPrevented: true},
  ]) {
    const label = Object.keys(guard)[0];
    assert.equal(
      resolveExamToolShortcut(
        {key: 'Escape', focusInLabs: true, ...guard},
        {labsOpen: true, calcOpen: true, lastOpened: 'labs', shortcutsEnabled: true},
      ),
      null,
      `Escape should be ignored when ${label} is true`,
    );
    assert.equal(
      resolveExamToolShortcut(
        {key: 'L', shiftKey: true, ...guard},
        {labsOpen: false, calcOpen: false, shortcutsEnabled: true},
      ),
      null,
      `Shift+L should be ignored when ${label} is true`,
    );
    assert.equal(
      resolveExamToolShortcut(
        {key: 'C', shiftKey: true, ...guard},
        {labsOpen: false, calcOpen: false, shortcutsEnabled: true},
      ),
      null,
      `Shift+C should be ignored when ${label} is true`,
    );
  }
});

test('resolveCalculatorKey passes Enter through on buttons while keeping container Enter and = active', () => {
  assert.equal(resolveCalculatorKey({key: 'Enter', isButtonTarget: true}), null);
  assert.deepEqual(resolveCalculatorKey({key: 'Enter', isButtonTarget: false}), {type: 'equals'});
  assert.deepEqual(resolveCalculatorKey({key: '=', isButtonTarget: true}), {type: 'equals'});
  assert.deepEqual(resolveCalculatorKey({key: '=', isButtonTarget: false}), {type: 'equals'});
  assert.equal(resolveCalculatorKey({key: ' ', isButtonTarget: true}), null);
  assert.equal(resolveCalculatorKey({key: 'C', shiftKey: true}), null);
  assert.equal(resolveCalculatorKey({key: 'L', shiftKey: true}), null);
  assert.deepEqual(resolveCalculatorKey({key: 'c', shiftKey: false}), {type: 'clear_entry'});
  assert.deepEqual(resolveCalculatorKey({key: 'Delete'}), {type: 'clear_entry'});
  assert.deepEqual(resolveCalculatorKey({key: 'Backspace'}), {type: 'backspace'});
  assert.deepEqual(resolveCalculatorKey({key: 'Escape'}), {type: 'close'});
  assert.deepEqual(resolveCalculatorKey({key: '7'}), {type: 'digit', digit: '7'});
  assert.deepEqual(resolveCalculatorKey({key: '.'}), {type: 'decimal'});
  assert.deepEqual(resolveCalculatorKey({key: '+'}), {type: 'operator', operator: '+'});
  assert.deepEqual(resolveCalculatorKey({key: '%'}), {type: 'percent'});
  assert.equal(resolveCalculatorKey({key: '7', ctrlKey: true}), null);
});

test('formatLabSearchAnnouncement formats empty, single, multiple, and cleared queries', () => {
  assert.equal(LAB_SEARCH_ANNOUNCE_DEBOUNCE_MS, 300);
  assert.equal(formatLabSearchAnnouncement(0, 'xyz'), 'No lab values match “xyz”.');
  assert.equal(formatLabSearchAnnouncement(0, '   '), 'No lab values found.');
  assert.equal(formatLabSearchAnnouncement(1, 'HCO3'), '1 lab value matches “HCO3”.');
  assert.equal(formatLabSearchAnnouncement(4, 'calcium'), '4 lab values match “calcium”.');
  assert.equal(formatLabSearchAnnouncement(1, ''), 'Showing all 1 lab value.');
  assert.equal(formatLabSearchAnnouncement(36, '  '), 'Showing all 36 lab values.');
});

test('calculator keeps the pending operation after √, %, ±, MR and memory keys', () => {
  const press = (keys) => {
    let s = createCalculatorState();
    for (const k of keys) {
      if (/^[0-9]$/.test(k)) s = inputDigit(s, k);
      else if ('+-*/'.includes(k)) s = inputOperator(s, k);
      else if (k === '=') s = evaluateEquals(s);
      else if (k === '√') s = applySqrt(s);
      else if (k === '%') s = applyPercent(s);
      else if (k === '±') s = toggleSign(s);
      else s = applyMemory(s, k);
    }
    return s.display;
  };
  assert.equal(press(['5', '+', '9', '√', '+', '1', '=']), '9', '5 + √9 + 1');
  assert.equal(press(['3', 'M+', '5', '+', 'MR', '*', '2', '=']), '16', '(5 + MR) × 2');
  assert.equal(press(['5', '+', '4', 'M+', '+', '1', '=']), '10', 'M+ keeps the operand');
  assert.equal(press(['5', '0', '+', '1', '0', '%', '+', '1', '=']), '56', '50 + 10% + 1');
  assert.equal(press(['5', '%', '3']), '3', 'a digit after % starts a new entry');
  assert.equal(press(['5', '+', '±', '+', '1', '=']), '1', '5 + (−5) + 1');
  // Pressing two operators in a row still only swaps the operator.
  assert.equal(press(['5', '+', '*', '2', '=']), '10');
});

test('mock review routes enable ExamTools on FocusHeader', () => {
  const mockReviewPage = src('app/(student)/mock/review/[session]/page.tsx');
  assert.match(mockReviewPage, /<FocusHeader[^>]*\bshowTools(?:\s*=\s*\{true\})?[^>]*\/>/);

  const previewPage = src('app/(preview)/preview/[screen]/page.tsx');
  const mockReviewCase = previewPage.slice(
    previewPage.indexOf("case 'mock-review':"),
    previewPage.indexOf("case 'onboarding':"),
  );
  assert.match(mockReviewCase, /<FocusHeader[^>]*\bshowTools(?:\s*=\s*\{true\})?[^>]*\/>/);
});

test('MockReviewClient renders unselected distractor rationales via an accessible disclosure and handles empty rationales safely', () => {
  const reviewClient = src('components/student/MockReviewClient.tsx');
  assert.match(reviewClient, /const \[othersOpen, setOthersOpen\] = useState\(false\)/);
  assert.match(reviewClient, /o\.rationale\?\.trim\(\)/);
  assert.match(reviewClient, /!it\.answerIndices\.includes\(index\)/);
  assert.match(reviewClient, /!it\.selectedIndices\.includes\(index\)/);
  assert.match(reviewClient, /rationale\.length > 0/);
  assert.match(reviewClient, /className="q2-others"/);
  assert.match(reviewClient, /className="q2-others__toggle"/);
  assert.match(reviewClient, /aria-expanded=\{othersOpen\}/);
  assert.match(reviewClient, /Why not \{joinLetters\(/);
  assert.match(reviewClient, /className="q2-others__list"/);
  assert.match(reviewClient, /className="q2-why q2-why--other"/);
});

test('ExamTools lazy-loads panels on demand and panels short-circuit while closed', () => {
  const examToolsSrc = src('components/student/ExamTools.tsx');
  assert.match(examToolsSrc, /import\s+dynamic\s+from\s+['"]next\/dynamic['"]/);
  assert.doesNotMatch(
    examToolsSrc,
    /import\s+\{[^}]*LabReferencePanel[^}]*\}\s+from\s+['"]\.\/LabReferencePanel['"]/,
    'ExamTools must not statically import LabReferencePanel',
  );
  assert.doesNotMatch(
    examToolsSrc,
    /import\s+\{[^}]*BasicCalculator[^}]*\}\s+from\s+['"]\.\/BasicCalculator['"]/,
    'ExamTools must not statically import BasicCalculator',
  );
  assert.match(examToolsSrc, /import\(['"]\.\/LabReferencePanel['"]\)/);
  assert.match(examToolsSrc, /import\(['"]\.\/BasicCalculator['"]\)/);
  assert.match(examToolsSrc, /const\s+LabReferencePanel\s*=\s*dynamic\([\s\S]*?ssr:\s*false[\s\S]*?loading:\s*\(\)\s*=>\s*<LabsPanelSkeleton\s*\/>/);
  assert.match(examToolsSrc, /const\s+BasicCalculator\s*=\s*dynamic\([\s\S]*?ssr:\s*false[\s\S]*?loading:\s*\(\)\s*=>\s*<CalculatorPanelSkeleton\s*\/>/);
  assert.match(examToolsSrc, /<ExamToolShell[\s\S]*variant="labs"[\s\S]*<ExamToolErrorBoundary/);
  assert.match(examToolsSrc, /<ExamToolShell[\s\S]*variant="calc"[\s\S]*<ExamToolErrorBoundary/);
  assert.match(examToolsSrc, /\{labsOpen\s*\?/);
  assert.match(examToolsSrc, /\{calcOpen\s*\?/);
  assert.match(examToolsSrc, /getDerivedStateFromError/);
  assert.match(examToolsSrc, /requestIdleCallback/);
  assert.match(examToolsSrc, /window\.addEventListener\(['"]online['"]/);

  const labPanelSrc = src('components/student/LabReferencePanel.tsx');
  const labGuardIdx = labPanelSrc.indexOf('if (!open) return {groups: [], matchCount: 0};');
  const filterCallIdx = labPanelSrc.indexOf('filterLabValues(query)');
  assert.ok(labGuardIdx !== -1 && filterCallIdx !== -1 && labGuardIdx < filterCallIdx,
    'LabReferencePanel must short-circuit when !open before calling filterLabValues');
  const labRenderGuardIdx = labPanelSrc.indexOf('if (!open) return null;');
  const labBodyIdx = labPanelSrc.indexOf('const body =');
  assert.ok(
    labRenderGuardIdx !== -1 && labRenderGuardIdx < labBodyIdx,
    'LabReferencePanel must return null when !open before constructing body JSX',
  );

  const calcSrc = src('components/student/BasicCalculator.tsx');
  const calcRenderGuardIdx = calcSrc.indexOf('if (!open) return null;');
  const calcContentIdx = calcSrc.indexOf('const content =');
  assert.ok(
    calcRenderGuardIdx !== -1 && calcRenderGuardIdx < calcContentIdx,
    'BasicCalculator must return null when !open before constructing keypad JSX',
  );
});
