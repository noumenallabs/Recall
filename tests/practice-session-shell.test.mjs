import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  deferPracticeItem,
  formatReviewDue,
  getSubmitButtonLabel,
  getUnsavedDraftItemIds,
  hasUnsavedNoteDraft,
  hasUnsavedReportDraft,
  resolveBankSummaryNextBatch,
  resolvePracticeShortcut,
  resolveSessionExitHref,
  shouldGuardPracticeAction,
} from '../lib/practice-session.mjs';
import {FOOTER_SHORTCUTS, getFooterShortcuts, resolveReviewShortcut} from '../lib/review-shortcuts.mjs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('getSubmitButtonLabel provides progressive guidance across selection and confidence states', () => {
  assert.equal(getSubmitButtonLabel({selectedCount: 0, askConfidence: true, confidence: null}), 'Choose an answer');
  assert.equal(getSubmitButtonLabel({selectedCount: 1, askConfidence: true, confidence: null}), 'Select confidence');
  assert.equal(getSubmitButtonLabel({selectedCount: 1, askConfidence: true, confidence: 'sure'}), 'Check answer');
  assert.equal(getSubmitButtonLabel({selectedCount: 1, askConfidence: false, confidence: null}), 'Check answer');
  assert.equal(getSubmitButtonLabel({selectedCount: 0, askConfidence: false, confidence: null}), 'Choose an answer');
});

test('resolvePracticeShortcut handles 1-9, A-H, S/U/G, and Enter without DOM class gating', () => {
  const base = {
    key: '1',
    revealed: false,
    locked: false,
    optionCount: 4,
    askConfidence: true,
    selectedCount: 0,
  };

  assert.deepEqual(resolvePracticeShortcut({...base, key: '1'}), {type: 'select_option', index: 0});
  assert.deepEqual(resolvePracticeShortcut({...base, key: '4'}), {type: 'select_option', index: 3});
  assert.equal(resolvePracticeShortcut({...base, key: '5'}), null);

  assert.deepEqual(resolvePracticeShortcut({...base, key: 'a'}), {type: 'select_option', index: 0});
  assert.deepEqual(resolvePracticeShortcut({...base, key: 'D'}), {type: 'select_option', index: 3});
  assert.equal(resolvePracticeShortcut({...base, key: 'e'}), null);

  // Confidence requires an option to be selected first
  assert.equal(resolvePracticeShortcut({...base, key: 's', selectedCount: 0}), null);
  assert.deepEqual(resolvePracticeShortcut({...base, key: 's', selectedCount: 1}), {type: 'set_confidence', confidence: 'sure'});
  assert.deepEqual(resolvePracticeShortcut({...base, key: 'U', selectedCount: 1}), {type: 'set_confidence', confidence: 'unsure'});
  assert.deepEqual(resolvePracticeShortcut({...base, key: 'g', selectedCount: 1}), {type: 'set_confidence', confidence: 'guess'});
  assert.equal(resolvePracticeShortcut({...base, key: 's', selectedCount: 1, askConfidence: false}), null);

  // Enter checks before reveal and advances after reveal
  assert.deepEqual(resolvePracticeShortcut({...base, key: 'Enter', revealed: false}), {type: 'check'});
  assert.deepEqual(resolvePracticeShortcut({...base, key: 'Enter', revealed: true}), {type: 'advance'});

  // Enter on a radio confidence button still checks, while Enter on other interactive buttons defers to native click
  assert.deepEqual(resolvePracticeShortcut({...base, key: 'Enter', isInteractive: true, isRadio: true}), {type: 'check'});
  assert.equal(resolvePracticeShortcut({...base, key: 'Enter', isInteractive: true, isRadio: false}), null);

  // Shortcuts are disabled inside text inputs, with modifier keys, or when locked/revealed
  assert.equal(resolvePracticeShortcut({...base, key: '1', isTextField: true}), null);
  assert.equal(resolvePracticeShortcut({...base, key: 'Enter', isTextField: true}), null);
  assert.equal(resolvePracticeShortcut({...base, key: 'a', metaKey: true}), null);
  assert.equal(resolvePracticeShortcut({...base, key: 'a', ctrlKey: true}), null);
  assert.equal(resolvePracticeShortcut({...base, key: 'a', altKey: true}), null);
  assert.equal(resolvePracticeShortcut({...base, key: '1', locked: true}), null);
  assert.equal(resolvePracticeShortcut({...base, key: '1', revealed: true}), null);

  // When shortcutsEnabled is false, single-character shortcuts are blocked while Enter stays active
  assert.equal(resolvePracticeShortcut({...base, key: '1', shortcutsEnabled: false}), null);
  assert.equal(resolvePracticeShortcut({...base, key: 'a', shortcutsEnabled: false}), null);
  assert.equal(resolvePracticeShortcut({...base, key: 's', selectedCount: 1, shortcutsEnabled: false}), null);
  assert.equal(resolvePracticeShortcut({...base, key: 'u', selectedCount: 1, shortcutsEnabled: false}), null);
  assert.equal(resolvePracticeShortcut({...base, key: 'g', selectedCount: 1, shortcutsEnabled: false}), null);
  assert.deepEqual(resolvePracticeShortcut({...base, key: 'Enter', revealed: false, shortcutsEnabled: false}), {type: 'check'});
  assert.deepEqual(resolvePracticeShortcut({...base, key: 'Enter', revealed: true, shortcutsEnabled: false}), {type: 'advance'});
});

test('Keyboard shortcuts toggle in Settings wires through usePracticeSession and PracticeSessionShell', () => {
  const shortcutsPref = src('components/student/shortcuts-pref.ts');
  assert.match(shortcutsPref, /SHORTCUTS_STORAGE_KEY\s*=\s*'recall\.shortcuts\.v1'/);
  assert.match(shortcutsPref, /export function useShortcutsEnabled/);

  const hook = src('components/student/usePracticeSession.ts');
  assert.match(hook, /useShortcutsEnabled/);
  assert.match(hook, /shortcutsEnabled,/);

  const shell = src('components/student/PracticeSessionShell.tsx');
  assert.match(shell, /useShortcutsEnabled/);
  assert.match(shell, /showShortcuts=\{effectiveShowShortcuts\}/);

  const reviewHook = src('components/student/useReviewShortcuts.ts');
  assert.match(reviewHook, /useShortcutsEnabled/);
  assert.match(reviewHook, /shortcutsEnabled,/);

  const studyFlow = src('components/student/StudyFlow.tsx');
  assert.match(studyFlow, /useShortcutsEnabled/);

  const settings = src('components/student/SettingsForm.tsx');
  assert.match(settings, /useShortcutsEnabled/);
  assert.match(settings, /id="shortcuts-label">Keyboard shortcuts</);
  assert.match(settings, /aria-labelledby="shortcuts-label"/);
  assert.match(settings, /aria-describedby="shortcuts-hint"/);
  assert.match(settings, /Z, B, Shift\+B, Shift\+S/);

  const profileScope = src('components/student/ProfileScope.tsx');
  assert.match(profileScope, /const PREFIX = 'recall\.'/);

  // The shared footer hides single-key hints when shortcuts are off; Enter always works.
  const footer = src('components/student/PracticeStickyFooter.tsx');
  for (const key of ['undo', 'bury', 'suspend']) {
    assert.ok(footer.includes(`aria-keyshortcuts={showShortcuts ? shortcuts.${key}?.aria : undefined}`), key);
    assert.ok(footer.includes(`{showShortcuts && shortcuts.${key} ? (`), `${key} badge`);
  }
  assert.match(footer, /primaryShortcut = showShortcuts \? shortcuts\.primary : \{label: 'Enter', aria: 'Enter'\}/);
  assert.match(studyFlow, /showShortcuts=\{shortcutsEnabled\}/);
});

test('resolveReviewShortcut blocks single-character keys and Space when shortcutsEnabled is false while keeping Enter active', () => {
  assert.equal(resolveReviewShortcut({key: ' '}, {phase: 'read', optionCount: 4, hasSelection: false, shortcutsEnabled: false}), null);
  assert.equal(resolveReviewShortcut({key: 'b'}, {phase: 'read', optionCount: 4, hasSelection: false, canBury: true, shortcutsEnabled: false}), null);
  assert.equal(resolveReviewShortcut({key: 'S', shiftKey: true}, {phase: 'read', optionCount: 4, hasSelection: false, canSuspend: true, shortcutsEnabled: false}), null);
  assert.deepEqual(resolveReviewShortcut({key: 'Enter'}, {phase: 'read', optionCount: 4, hasSelection: false, shortcutsEnabled: false}), {type: 'start_test'});

  assert.equal(resolveReviewShortcut({key: '1'}, {phase: 'test', optionCount: 4, hasSelection: false, shortcutsEnabled: false}), null);
  assert.equal(resolveReviewShortcut({key: 'a'}, {phase: 'test', optionCount: 4, hasSelection: false, shortcutsEnabled: false}), null);
  assert.equal(resolveReviewShortcut({key: 's'}, {phase: 'test', optionCount: 4, hasSelection: true, canAskConfidence: true, shortcutsEnabled: false}), null);
  assert.equal(resolveReviewShortcut({key: 'B', shiftKey: true}, {phase: 'test', optionCount: 4, hasSelection: false, canBury: true, shortcutsEnabled: false}), null);
  assert.equal(resolveReviewShortcut({key: 'S', shiftKey: true}, {phase: 'test', optionCount: 4, hasSelection: false, canSuspend: true, shortcutsEnabled: false}), null);
  assert.deepEqual(resolveReviewShortcut({key: 'Enter'}, {phase: 'test', optionCount: 4, hasSelection: true, shortcutsEnabled: false}), {type: 'submit'});

  assert.equal(resolveReviewShortcut({key: 'z'}, {phase: 'reveal', optionCount: 4, hasSelection: true, canUndo: true, shortcutsEnabled: false}), null);
  assert.equal(resolveReviewShortcut({key: 'b'}, {phase: 'reveal', optionCount: 4, hasSelection: true, canBury: true, shortcutsEnabled: false}), null);
  assert.equal(resolveReviewShortcut({key: 'S', shiftKey: true}, {phase: 'reveal', optionCount: 4, hasSelection: true, canSuspend: true, shortcutsEnabled: false}), null);
  assert.deepEqual(resolveReviewShortcut({key: 'Enter'}, {phase: 'reveal', optionCount: 4, hasSelection: true, shortcutsEnabled: false}), {type: 'next'});
});

test('resolveReviewShortcut mock phase maps options, elimination, confidence, mark, clear, and navigation with guards', () => {
  const baseState = {phase: 'mock', optionCount: 4, hasSelection: false};

  // Option selection via 1-9 and A-H
  assert.deepEqual(resolveReviewShortcut({key: '1'}, baseState), {type: 'option', index: 0});
  assert.deepEqual(resolveReviewShortcut({key: '4'}, baseState), {type: 'option', index: 3});
  assert.equal(resolveReviewShortcut({key: '5'}, baseState), null);
  assert.deepEqual(resolveReviewShortcut({key: 'a'}, baseState), {type: 'option', index: 0});
  assert.deepEqual(resolveReviewShortcut({key: 'd'}, baseState), {type: 'option', index: 3});
  assert.equal(resolveReviewShortcut({key: 'e'}, baseState), null);

  // Option elimination via Shift+A-H and Shift+1-9 (including shifted US symbols and Digit codes)
  assert.deepEqual(resolveReviewShortcut({key: 'A', shiftKey: true}, baseState), {type: 'eliminate_option', index: 0});
  assert.deepEqual(resolveReviewShortcut({key: 'D', shiftKey: true}, baseState), {type: 'eliminate_option', index: 3});
  assert.equal(resolveReviewShortcut({key: 'E', shiftKey: true}, baseState), null);
  assert.deepEqual(resolveReviewShortcut({key: '!', code: 'Digit1', shiftKey: true}, baseState), {type: 'eliminate_option', index: 0});
  assert.deepEqual(resolveReviewShortcut({key: '$', code: 'Digit4', shiftKey: true}, baseState), {type: 'eliminate_option', index: 3});
  assert.equal(resolveReviewShortcut({key: '%', code: 'Digit5', shiftKey: true}, baseState), null);

  // Confidence requires an active selection
  assert.equal(resolveReviewShortcut({key: 's'}, baseState), null);
  assert.deepEqual(resolveReviewShortcut({key: 's'}, {...baseState, hasSelection: true}), {type: 'confidence', value: 'sure'});
  assert.deepEqual(resolveReviewShortcut({key: 'u'}, {...baseState, hasSelection: true}), {type: 'confidence', value: 'unsure'});
  assert.deepEqual(resolveReviewShortcut({key: 'g'}, {...baseState, hasSelection: true}), {type: 'confidence', value: 'guess'});
  assert.equal(resolveReviewShortcut({key: 's'}, {...baseState, hasSelection: true, canAskConfidence: false}), null);

  // Mock-specific actions: mark, clear, prev, next, Enter
  assert.deepEqual(resolveReviewShortcut({key: 'm'}, baseState), {type: 'toggle_mark'});
  assert.deepEqual(resolveReviewShortcut({key: 'x'}, baseState), {type: 'clear'});
  assert.deepEqual(resolveReviewShortcut({key: 'p'}, baseState), {type: 'prev'});
  assert.deepEqual(resolveReviewShortcut({key: 'n'}, baseState), {type: 'next'});
  assert.deepEqual(resolveReviewShortcut({key: 'Enter'}, baseState), {type: 'next'});
  assert.deepEqual(resolveReviewShortcut({key: 'Enter', isInteractiveTarget: true, isConfidenceRadio: true}, baseState), {type: 'next'});
  assert.equal(resolveReviewShortcut({key: 'Enter', isInteractiveTarget: true, isConfidenceRadio: false}, baseState), null);

  // shortcutsEnabled: false blocks single-character keys while keeping Enter active
  for (const ev of [
    {key: '1'},
    {key: 'a'},
    {key: 'A', shiftKey: true},
    {key: '!', code: 'Digit1', shiftKey: true},
    {key: 's'},
    {key: 'm'},
    {key: 'x'},
    {key: 'p'},
    {key: 'n'},
  ]) {
    assert.equal(resolveReviewShortcut(ev, {...baseState, hasSelection: true, shortcutsEnabled: false}), null);
  }
  assert.deepEqual(resolveReviewShortcut({key: 'Enter'}, {...baseState, shortcutsEnabled: false}), {type: 'next'});

  // locked: true blocks all mock shortcuts including Enter
  for (const ev of [{key: '1'}, {key: 'A', shiftKey: true}, {key: 's'}, {key: 'm'}, {key: 'x'}, {key: 'p'}, {key: 'n'}, {key: 'Enter'}]) {
    assert.equal(resolveReviewShortcut(ev, {...baseState, hasSelection: true, locked: true}), null);
  }

  // isEditableTarget, isToolFocused, modifiers, and defaultPrevented block all mock shortcuts
  for (const key of ['1', 'a', 's', 'm', 'x', 'p', 'n', 'Enter']) {
    assert.equal(resolveReviewShortcut({key, isEditableTarget: true}, {...baseState, hasSelection: true}), null);
    assert.equal(resolveReviewShortcut({key, isToolFocused: true}, {...baseState, hasSelection: true}), null);
    assert.equal(resolveReviewShortcut({key, metaKey: true}, {...baseState, hasSelection: true}), null);
    assert.equal(resolveReviewShortcut({key, ctrlKey: true}, {...baseState, hasSelection: true}), null);
    assert.equal(resolveReviewShortcut({key, altKey: true}, {...baseState, hasSelection: true}), null);
    assert.equal(resolveReviewShortcut({key, defaultPrevented: true}, {...baseState, hasSelection: true}), null);
  }

  // Source-level wiring verification for MockExamRunner and MockReviewClient
  const serverMock = src('components/student/MockExamRunner.tsx');
  assert.match(serverMock, /useShortcutsEnabled/);
  assert.match(serverMock, /useReviewShortcuts\(/);
  assert.match(serverMock, /phase:\s*'mock'/);
  assert.match(serverMock, /showShortcuts=\{shortcutsEnabled\}/);

  const mockReview = src('components/student/MockReviewClient.tsx');
  assert.match(mockReview, /useShortcutsEnabled/);
  assert.match(mockReview, /window\.addEventListener\('keydown'/);
});

test('formatReviewDue renders tomorrow when 1 day away and short date otherwise', () => {
  assert.equal(formatReviewDue('2026-12-20', '2026-12-19'), 'tomorrow');
  assert.equal(formatReviewDue('2026-12-23', '2026-12-19'), '23 Dec');
  assert.equal(formatReviewDue(null, '2026-12-19'), null);
});

test('all three practice modes share PracticeSessionShell and usePracticeSession without .student-question gating', () => {
  for (const f of ['components/student/QuizFlow.tsx', 'components/student/StudyFlow.tsx', 'components/student/HuntFlow.tsx']) {
    const content = src(f);
    assert.match(content, /PracticeSessionShell/, `${f} must render through PracticeSessionShell`);
    assert.match(content, /usePracticeSession/, `${f} must use usePracticeSession`);
    assert.doesNotMatch(content, /\.student-question/, `${f} must not gate shortcuts on missing .student-question class`);
  }
});

test('resolveSessionExitHref prioritizes explicit origin over pagedRun, bank, and legacy backHref, falling back to undefined', () => {
  assert.equal(
    resolveSessionExitHref({
      originHref: '/contrast/card-1',
      pagedBackHref: '/bank/Anatomy',
      bankBackHref: '/bank',
      backHref: '/legacy',
    }),
    '/contrast/card-1',
  );
  assert.equal(
    resolveSessionExitHref({
      pagedBackHref: '/bank/Anatomy',
      bankBackHref: '/bank',
      backHref: '/legacy',
    }),
    '/bank/Anatomy',
  );
  assert.equal(
    resolveSessionExitHref({
      bankBackHref: '/bank/Medicine',
      backHref: '/legacy',
    }),
    '/bank/Medicine',
  );
  assert.equal(
    resolveSessionExitHref({backHref: '/settings/reports'}),
    '/settings/reports',
  );
  assert.equal(resolveSessionExitHref({}), undefined);
  assert.equal(resolveSessionExitHref({originHref: '   ', backHref: ''}), undefined);
});

test('resolveBankSummaryNextBatch requires both an explicit nextHref and a positive numeric remaining count', () => {
  // Missing bank context (startLeft null/undefined) never produces Next 20 questions
  assert.deepEqual(
    resolveBankSummaryNextBatch({nextHref: '/bank', startLeft: null, answeredCount: 5, rightCount: 4, filter: 'all'}),
    {left: null, showNextBatch: false, nextCount: 0},
  );
  assert.deepEqual(
    resolveBankSummaryNextBatch({nextHref: undefined, startLeft: 30, answeredCount: 5, rightCount: 4, filter: 'unseen'}),
    {left: 25, showNextBatch: false, nextCount: 0},
  );
  assert.deepEqual(
    resolveBankSummaryNextBatch({nextHref: '', startLeft: 30, answeredCount: 5, rightCount: 4, filter: 'unseen'}),
    {left: 25, showNextBatch: false, nextCount: 0},
  );
  // Zero remaining count disables Next batch even when nextHref is present
  assert.deepEqual(
    resolveBankSummaryNextBatch({nextHref: '/bank/practice?subject=Anatomy', startLeft: 5, answeredCount: 5, rightCount: 3, filter: 'unseen'}),
    {left: 0, showNextBatch: false, nextCount: 0},
  );
  // Valid explicit nextHref + positive remaining count caps nextCount at 20
  assert.deepEqual(
    resolveBankSummaryNextBatch({nextHref: '/bank/practice?subject=Anatomy', startLeft: 30, answeredCount: 5, rightCount: 3, filter: 'unseen'}),
    {left: 25, showNextBatch: true, nextCount: 20},
  );
  assert.deepEqual(
    resolveBankSummaryNextBatch({nextHref: '/bank/practice?subject=Anatomy&filter=wrong', startLeft: 10, answeredCount: 5, rightCount: 3, filter: 'wrong'}),
    {left: 7, showNextBatch: true, nextCount: 7},
  );
});

test('getFooterShortcuts maps primary, Undo, Bury, and Suspend badges across all sticky footer phases', () => {
  assert.deepEqual(getFooterShortcuts('read'), {
    primary: {label: 'Space', aria: 'Space Enter'},
    undo: null,
    bury: {label: 'B', aria: 'b'},
    suspend: {label: 'Shift+S', aria: 'Shift+S'},
  });
  assert.deepEqual(getFooterShortcuts('test'), {
    primary: {label: 'Enter', aria: 'Enter'},
    undo: null,
    bury: {label: 'Shift+B', aria: 'Shift+B'},
    suspend: {label: 'Shift+S', aria: 'Shift+S'},
  });
  assert.deepEqual(getFooterShortcuts('reveal'), {
    primary: {label: 'Enter', aria: 'Enter'},
    undo: {label: 'Z', aria: 'z'},
    bury: {label: 'B', aria: 'b'},
    suspend: {label: 'Shift+S', aria: 'Shift+S'},
  });
  assert.deepEqual(getFooterShortcuts('deferred'), {
    primary: {label: 'Enter', aria: 'Enter'},
    undo: null,
    bury: null,
    suspend: null,
  });
  assert.equal(getFooterShortcuts('reveal'), FOOTER_SHORTCUTS.reveal);
});

test('PracticeSessionShell and StudyFlow share PracticeStickyFooter without duplicated .student-sticky.q2-sticky markup', () => {
  const shell = src('components/student/PracticeSessionShell.tsx');
  const study = src('components/student/StudyFlow.tsx');
  const footer = src('components/student/PracticeStickyFooter.tsx');
  const stickyHook = src('components/student/useStickyFooterHeight.ts');

  assert.match(shell, /<PracticeStickyFooter\b/);
  assert.doesNotMatch(shell, /className="student-sticky q2-sticky"/);

  assert.match(study, /<PracticeStickyFooter\b[\s\S]*phase="read"/);
  assert.doesNotMatch(study, /className="student-sticky q2-sticky"/);

  assert.match(footer, /<Sheet\b/);
  assert.match(footer, /useStickyFooterHeight/);
  assert.match(footer, /getFooterShortcuts/);
  assert.match(stickyHook, /ResizeObserver/);
  assert.match(stickyHook, /--sticky-footer-h/);
});

test('globals.css defines --sticky-footer-h fallback and uses var(--surface) for .student-sticky in dark mode', () => {
  const css = src('app/globals.css');
  assert.match(css, /--sticky-footer-h:\s*132px;/);
  assert.doesNotMatch(css, /\.student-sticky\s*\{\s*background:\s*var\(--bg\);\s*\}/);
});

test('PracticeSessionShell and PracticeStickyFooter render Card info sub-views inside Sheet while QuestionView keeps QuestionNotePreview inline', () => {
  const shell = src('components/student/PracticeSessionShell.tsx');
  const footer = src('components/student/PracticeStickyFooter.tsx');
  const qv = src('components/student/QuestionView.tsx');
  const sheet = src('components/ui/Sheet.tsx');

  assert.match(sheet, /leading\?: ReactNode/);
  assert.match(sheet, /ui-sheet__head-main/);

  assert.match(footer, /note:\s*'Your note'/);
  assert.match(footer, /sources:\s*'Sources'/);
  assert.match(footer, /report:\s*'Report an issue'/);
  assert.match(footer, /aria-label="Back to More options"/);
  assert.match(footer, /sheetResetKey/);

  assert.match(shell, /notePanel=\{notePanel\}/);
  assert.match(shell, /sourcesPanel=\{sourcesPanel\}/);
  assert.match(shell, /reportPanel=\{reportPanel\}/);
  assert.match(shell, /sheetResetKey=\{itemId\}/);

  assert.match(qv, /!externalMetaControls && noteOpen && onSaveNote/);
  assert.match(qv, /QuestionNotePreview note=\{note\} onEdit=\{onToggleNote\}/);
  assert.doesNotMatch(qv, /q2-meta-panel/);
});

test('PracticeSessionShell owns .q2-leech-notice so QuizFlow, StudyFlow, and HuntFlow share it', () => {
  const shell = src('components/student/PracticeSessionShell.tsx');
  const quiz = src('components/student/QuizFlow.tsx');
  assert.match(shell, /className="q2-leech-notice"/);
  assert.match(shell, /href="\/settings\/paused"/);
  assert.doesNotMatch(quiz, /className="q2-leech-notice"/);
});

test('practice page distinguishes cap_reached with links to /settings and /practice?extra=1', () => {
  const practice = src('app/(student)/practice/page.tsx');
  assert.match(practice, /set\.emptyReason === 'cap_reached'/);
  assert.match(practice, /href="\/settings"/);
  assert.match(practice, /href="\/practice\?extra=1"/);
});

test('SettingsForm flushes pending numeric saves on blur, pagehide, visibilitychange, and unmount', () => {
  const settings = src('components/student/SettingsForm.tsx');
  assert.match(settings, /createSettingsSaveCoordinator/);
  assert.match(settings, /onBlur=\{flushPendingNumericSave\}/);
  assert.match(settings, /addEventListener\('pagehide'/);
  assert.match(settings, /addEventListener\('visibilitychange'/);
});

test('practice live stopwatch and reveal pace badge wire ReadingControlsButton, QuizFlow, PracticeSessionShell, FocusHeader, and QuestionView', () => {
  const readingBtn = src('components/student/ReadingControlsButton.tsx');
  assert.match(readingBtn, /useSyncExternalStore\(subscribeReadingPrefs,\s*readShowTimerPref,/);
  assert.match(readingBtn, /<p className="q2-reading__label">Timer<\/p>/);
  assert.match(readingBtn, /label="Timer"/);
  assert.match(readingBtn, /writeShowTimerPref/);

  const quiz = src('components/student/QuizFlow.tsx');
  assert.doesNotMatch(quiz, /\bliveElapsedMs\b/);
  assert.doesNotMatch(quiz, /\bsetLiveElapsedMs\b/);
  assert.doesNotMatch(quiz, /\breadShowTimerPref\b/);
  assert.doesNotMatch(quiz, /\bsubscribeReadingPrefs\b/);
  // The stopwatch ticks in FocusHeader; the only interval here is the timed-tutor block countdown.
  assert.equal(quiz.match(/\bsetInterval\b/g)?.length, 1);
  assert.match(quiz, /if \(!isTimedTutor \|\| finished \|\| timedOut\) return;[\s\S]{0,80}window\.setInterval\(/);
  assert.match(quiz, /const \[revealedElapsedMs,\s*setRevealedElapsedMs\] = useState<number \| null>\(null\)/);
  assert.match(quiz, /const readElapsedMs = useCallback\(/);
  assert.match(quiz, /document\.visibilityState === 'hidden'/);
  assert.match(quiz, /setRevealedElapsedMs\(elapsedMs\)/);
  assert.match(
    quiz,
    /liveTimer=\{\{[\s\S]*readElapsedMs,[\s\S]*running:\s*questionActive,[\s\S]*frozenElapsedMs:\s*reveal \? revealedElapsedMs : null,[\s\S]*resetKey:/,
  );
  assert.match(quiz, /targetSeconds=\{getTargetSeconds\(exam\)\}/);
  assert.match(quiz, /revealedElapsedMs=\{revealedElapsedMs\}/);

  const shell = src('components/student/PracticeSessionShell.tsx');
  assert.match(shell, /elapsedMs\?:\s*number \| null/);
  assert.match(shell, /liveTimer\?:\s*FocusHeaderLiveTimer/);
  assert.match(shell, /targetSeconds\?:\s*number/);
  assert.match(shell, /revealedElapsedMs\?:\s*number \| null/);
  assert.match(
    shell,
    /<FocusHeader[\s\S]*elapsedMs=\{elapsedMs\}[\s\S]*liveTimer=\{liveTimer\}[\s\S]*targetSeconds=\{targetSeconds\}/,
  );
  assert.match(shell, /<QuestionView[\s\S]*elapsedMs=\{revealedElapsedMs\}/);

  const header = src('components/student/FocusHeader.tsx');
  assert.match(header, /export function LiveStopwatchPill\(/);
  assert.match(header, /useSyncExternalStore\(subscribeReadingPrefs,\s*readShowTimerPref,/);
  assert.match(header, /setInterval\(syncElapsed,\s*1000\)/);
  assert.match(header, /document\.visibilityState === 'hidden'/);
  assert.match(header, /formatQuestionDuration/);
  assert.match(header, /className="q2-header__timer ui-num"/);
  assert.match(header, /data-overtime=\{isOvertime \? 'true' : undefined\}/);

  const qv = src('components/student/QuestionView.tsx');
  assert.match(qv, /formatPaceBadge\(elapsedMs,\s*getTargetSeconds\(exam\)/);
  assert.match(qv, /className="mp-review-badge q2-pace-badge ui-small ui-num"/);
  assert.match(qv, /data-pace=\{paceBadge\.pace\}/);
});

test('useReviewShortcuts stabilizes window keydown listener with ref-backed state and [options.enabled] deps', () => {
  const reviewHook = src('components/student/useReviewShortcuts.ts');
  assert.match(reviewHook, /useRef\(\{options,\s*shortcutsEnabled\}\)/);
  assert.match(reviewHook, /latestRef\.current = \{options,\s*shortcutsEnabled\}/);
  assert.match(reviewHook, /window\.addEventListener\('keydown',\s*onKeyDown\)/);
  assert.match(reviewHook, /return \(\) => window\.removeEventListener\('keydown',\s*onKeyDown\);\s*\}, \[options\.enabled\]\);/);
});

test('Sheet supports cancelable beforeClose on closeDialog and native dialog onCancel', () => {
  const sheet = src('components/ui/Sheet.tsx');
  assert.match(sheet, /beforeClose\?:\s*\(\)\s*=>\s*boolean/);
  assert.match(sheet, /if\s*\(beforeClose && beforeClose\(\) === false\)\s*return;/);
  assert.match(sheet, /function onCancel\(/);
  assert.match(sheet, /if\s*\(beforeClose && beforeClose\(\) === false\)\s*\{\s*event\.preventDefault\(\);/);
  assert.match(sheet, /onCancel=\{onCancel\}/);
});

test('usePracticeSession, PracticeSessionShell, and PracticeStickyFooter key note/report drafts per card, show unsaved badges, and route exits through a unified guard', () => {
  const hook = src('components/student/usePracticeSession.ts');
  const shell = src('components/student/PracticeSessionShell.tsx');
  const footer = src('components/student/PracticeStickyFooter.tsx');
  const issueForm = src('components/student/QuestionIssueForm.tsx');

  // Per-card draft maps live in usePracticeSession with versionId validation and beforeunload protection
  assert.doesNotMatch(shell, /\bnoteDraftRef\b/);
  assert.doesNotMatch(shell, /const \[noteDraft, setNoteDraft\]/);
  assert.doesNotMatch(shell, /const \[reportDraft, setReportDraft\]/);
  assert.match(hook, /const \[noteDraftsByItemId, setNoteDraftsByItemId\] = useState<Record<string, string>>\(\{\}\)/);
  assert.match(hook, /const \[reportDraftsByItemId, setReportDraftsByItemId\] = useState<Record<string, StoredReportDraft>>\(\{\}\)/);
  assert.match(hook, /const unsavedDraftItemIds = useMemo\(/);
  assert.match(hook, /window\.addEventListener\('beforeunload', onBeforeUnload\)/);
  assert.match(hook, /clearNoteDraft\(targetItemId\)/);
  assert.match(hook, /const guardAction = useCallback\(/);

  // PracticeSessionShell owns the unified pendingAction guard and wires all exit triggers
  assert.match(shell, /const \[pendingAction, setPendingAction\] = useState<PendingPracticeDraftAction \| null>\(null\)/);
  assert.match(shell, /hasUnsavedNote=\{hasUnsavedNote\}/);
  assert.match(shell, /hasUnsavedReport=\{hasUnsavedReport\}/);
  assert.match(shell, /onDiscardNoteDraft=\{onDiscardNoteDraft\}/);
  assert.match(shell, /onDiscardReportDraft=\{onDiscardReportDraft\}/);
  assert.match(shell, /draftGuard=\{draftGuard\}/);
  assert.match(shell, /initialDraft=\{activeReportDraft\}/);

  // QuestionIssueForm lifts draft state and clears it on successful submission
  assert.match(issueForm, /export type QuestionIssueDraft/);
  assert.match(issueForm, /initialDraft\?:\s*QuestionIssueDraft \| null/);
  assert.match(issueForm, /onDraftChange\?:\s*\(draft: QuestionIssueDraft \| null\) => void/);
  assert.match(issueForm, /if\s*\(result\.ok\)\s*\{[\s\S]*onDraftChange\?\.\(null\);/);

  // PracticeStickyFooter shows unsaved badges on More button, note row, and report row
  assert.match(footer, /q2-sticky__more-dot/);
  assert.match(footer, /More options, unsaved draft/);
  assert.match(footer, /\{noteDirty \? <span className="q2-more-sheet__badge">Unsaved<\/span> : null\}/);
  assert.match(footer, /\{reportDirty \? <span className="q2-more-sheet__badge">Unsaved<\/span> : null\}/);

  // Back and Sheet beforeClose guard active dirty subviews with Keep editing / Keep draft / Discard
  assert.match(footer, /beforeClose=\{handleBeforeSheetClose\}/);
  assert.match(footer, /setPendingSubviewExit\('close'\)/);
  assert.match(footer, /setPendingSubviewExit\('back'\)/);
  assert.match(footer, /Keep editing/);
  assert.match(footer, /Keep draft/);
  assert.match(footer, /Discard/);

  // Unified footer draftGuard replaces confirmNextWithDraft and renders Review / Keep / Discard / Cancel
  assert.doesNotMatch(footer, /\bconfirmNextWithDraft\b/);
  assert.match(footer, /draftGuard\?:\s*PracticeFooterDraftGuard \| null/);
  assert.match(footer, /Review draft/);
  assert.match(footer, /Keep draft &amp; move/);
  assert.match(footer, /Discard &amp; continue/);
  assert.match(footer, /Cancel/);
  assert.match(footer, /role="status" aria-live="polite"/);
});

test('all three practice flows pass session.shellProps to PracticeSessionShell without manual flat forwarding', () => {
  for (const f of ['components/student/QuizFlow.tsx', 'components/student/StudyFlow.tsx', 'components/student/HuntFlow.tsx']) {
    const content = src(f);
    assert.match(content, /<PracticeSessionShell[\s\S]*?session=\{session\.shellProps\}/, `${f} should pass session={session.shellProps}`);
    assert.doesNotMatch(content, /questionRoot=\{session\.questionRoot\}/, `${f} should not forward flat questionRoot`);
    assert.doesNotMatch(content, /onToggleSources=\{session\.toggleSources\}/, `${f} should not forward flat onToggleSources`);
    assert.doesNotMatch(content, /onToggleReport=\{session\.toggleReport\}/, `${f} should not forward flat onToggleReport`);
  }
});

test('deferPracticeItem handles bury/suspend, guards concurrent locks, surfaces errors, and releases lock before advancing', async () => {
  // 1. Bury releases sending.current and actionBusy before awaiting onSuccess (StudyFlow async next semantics)
  const sending = {current: false};
  let busyState = null;
  let errorState = 'stale error';
  const announced = [];
  let lockInsideOnSuccess = null;
  let bannerInsideOnSuccess = null;

  const buried = await deferPracticeItem({
    kind: 'bury',
    itemId: 'item-1',
    mode: 'daily',
    act: {
      buryItemAction: async () => ({ok: true}),
      suspendItemAction: async () => { throw new Error('unexpected'); },
    },
    sending,
    actionBusy: busyState,
    setActionBusy: (v) => { busyState = v; },
    setError: (v) => { errorState = v; },
    announcePolite: (msg) => announced.push(msg),
    onSuccess: async (meta) => {
      lockInsideOnSuccess = {sending: sending.current, actionBusy: busyState};
      bannerInsideOnSuccess = meta;
    },
  });

  assert.equal(buried, true);
  assert.equal(errorState, null);
  assert.deepEqual(lockInsideOnSuccess, {sending: false, actionBusy: null});
  assert.equal(bannerInsideOnSuccess.action, 'bury');
  assert.equal(bannerInsideOnSuccess.bannerKind, 'skipped');
  assert.equal(bannerInsideOnSuccess.banner.canUndo, true);
  assert.equal(bannerInsideOnSuccess.banner.showPausedLink, undefined);
  assert.deepEqual(announced, ['Skipped until tomorrow.']);
  assert.equal(sending.current, false);
  assert.equal(busyState, null);

  // 2. Suspend sets paused banner with showPausedLink and surfaces failure errors cleanly
  let suspendError = null;
  let onSuccessCalled = false;
  const failed = await deferPracticeItem({
    kind: 'suspend',
    itemId: 'item-2',
    mode: 'daily',
    act: {
      buryItemAction: async () => ({ok: true}),
      suspendItemAction: async () => ({ok: false, message: 'Could not pause card.'}),
    },
    sending,
    actionBusy: null,
    setActionBusy: (v) => { busyState = v; },
    setError: (v) => { suspendError = v; },
    announcePolite: () => { throw new Error('should not announce on failure'); },
    onSuccess: () => { onSuccessCalled = true; },
  });

  assert.equal(failed, false);
  assert.equal(suspendError, 'Could not pause card.');
  assert.equal(onSuccessCalled, false);
  assert.equal(sending.current, false);
  assert.equal(busyState, null);

  // 3. Guarded when sending.current is already true
  sending.current = true;
  let actionCalled = false;
  const skipped = await deferPracticeItem({
    kind: 'suspend',
    itemId: 'item-3',
    mode: 'daily',
    act: {
      buryItemAction: async () => ({ok: true}),
      suspendItemAction: async () => { actionCalled = true; return {ok: true}; },
    },
    sending,
    actionBusy: null,
    setActionBusy: () => {},
    setError: () => {},
    announcePolite: () => {},
    onSuccess: () => {},
  });
  assert.equal(skipped, false);
  assert.equal(actionCalled, false);
  sending.current = false;

  // 4. Always resets lock in finally even if onSuccess throws
  await assert.rejects(
    deferPracticeItem({
      kind: 'suspend',
      itemId: 'item-4',
      mode: 'daily',
      act: {
        buryItemAction: async () => ({ok: true}),
        suspendItemAction: async () => ({ok: true}),
      },
      sending,
      actionBusy: null,
      setActionBusy: (v) => { busyState = v; },
      setError: () => {},
      announcePolite: () => {},
      onSuccess: () => {
        sending.current = true;
        busyState = 'suspend';
        throw new Error('boom');
      },
    }),
    /boom/,
  );
  assert.equal(sending.current, false);
  assert.equal(busyState, null);
});

test('resolveReviewShortcut maps P to prev in test and reveal phases while respecting shortcutsEnabled, shift, and locked guards', () => {
  assert.deepEqual(resolveReviewShortcut({key: 'p'}, {phase: 'test', optionCount: 4, hasSelection: false}), {type: 'prev'});
  assert.deepEqual(resolveReviewShortcut({key: 'P'}, {phase: 'test', optionCount: 4, hasSelection: true}), {type: 'prev'});
  assert.deepEqual(resolveReviewShortcut({key: 'p'}, {phase: 'reveal', optionCount: 4, hasSelection: true}), {type: 'prev'});
  assert.deepEqual(resolveReviewShortcut({key: 'P'}, {phase: 'reveal', optionCount: 4, hasSelection: true}), {type: 'prev'});

  // Shift+P, shortcutsEnabled: false, locked (test), and editable targets do not trigger prev
  assert.equal(resolveReviewShortcut({key: 'P', shiftKey: true}, {phase: 'test', optionCount: 4, hasSelection: false}), null);
  assert.equal(resolveReviewShortcut({key: 'P', shiftKey: true}, {phase: 'reveal', optionCount: 4, hasSelection: true}), null);
  assert.equal(resolveReviewShortcut({key: 'p'}, {phase: 'test', optionCount: 4, hasSelection: false, shortcutsEnabled: false}), null);
  assert.equal(resolveReviewShortcut({key: 'p'}, {phase: 'reveal', optionCount: 4, hasSelection: true, shortcutsEnabled: false}), null);
  assert.equal(resolveReviewShortcut({key: 'p'}, {phase: 'test', optionCount: 4, hasSelection: false, locked: true}), null);
  assert.equal(resolveReviewShortcut({key: 'p', isEditableTarget: true}, {phase: 'reveal', optionCount: 4, hasSelection: true}), null);
});

test('QuizFlow, PracticeSessionShell, FocusHeader, PracticeStickyFooter, and Palette wire in-set question navigation and Previous controls', () => {
  const quiz = src('components/student/QuizFlow.tsx');
  assert.match(quiz, /const \[furthestIndex, setFurthestIndex\] = useState\(0\)/);
  assert.match(quiz, /const \[navMap, setNavMap\] = useState<QuizNavMap<Graded>>\(\{\}\)/);
  assert.match(quiz, /function goToIndex\(targetIndex: number\)/);
  assert.match(quiz, /if \(!reason && nextVisitedIndex !== null\)\s*\{\s*goToIndex\(nextVisitedIndex\);\s*return;\s*\}/);
  assert.match(quiz, /latestAnsweredItemId/);
  assert.match(quiz, /onPrev:\s*\(\)\s*=>\s*\{\s*if \(canPrev && prevTargetIndex !== null\)\s*\{\s*session\.guardAction\(\{intent:\s*'prev',\s*scope:\s*'card',\s*allowKeepDraft:\s*true\},\s*\(\)\s*=>\s*goToIndex\(prevTargetIndex\)\);/);
  assert.match(quiz, /navigableCount=\{navigableCount\}/);
  assert.match(quiz, /disabledIndices=\{disabledIndices\}/);
  assert.match(quiz, /segmentStates=\{segmentStates\}/);
  assert.match(quiz, /onSelectQuestion=\{handleSelectQuestion\}/);

  const shell = src('components/student/PracticeSessionShell.tsx');
  assert.match(shell, /navigableCount\?: number/);
  assert.match(shell, /segmentStates\?: ReadonlyArray<FocusSegmentState>/);
  assert.match(shell, /onSelectQuestion\?: \(index: number\) => void/);
  assert.match(shell, /canPrev\?: boolean/);
  assert.match(shell, /onPrev\?: \(\) => void/);

  const header = src('components/student/FocusHeader.tsx');
  assert.match(header, /aria-current=\{isCurrent \? 'step' : undefined\}/);
  assert.match(header, /<Sheet\b/);
  assert.match(header, /<Palette\b/);
  assert.match(header, /useContinuousBar = segmented && total > 25/);

  const footer = src('components/student/PracticeStickyFooter.tsx');
  assert.match(footer, /canPrev\?: boolean/);
  assert.match(footer, /onPrev\?: \(\) => void/);
  assert.match(footer, /className="q2-sticky__prev"/);
  assert.match(footer, /aria-keyshortcuts=\{showShortcuts \? 'p' : undefined\}/);

  const palette = src('components/ui/Palette.tsx');
  assert.match(palette, /disabled\?: boolean/);
  assert.match(palette, /disabled=\{Boolean\(item\.disabled\)\}/);
});

test('per-card draft helpers isolate drafts by itemId, validate report versionId, and evaluate card vs session guard scopes', () => {
  // Note draft comparison trims whitespace and compares against saved note
  assert.equal(hasUnsavedNoteDraft(null, null), false);
  assert.equal(hasUnsavedNoteDraft('   ', null), false);
  assert.equal(hasUnsavedNoteDraft('  remember S3  ', 'remember S3'), false);
  assert.equal(hasUnsavedNoteDraft('remember S4', 'remember S3'), true);
  assert.equal(hasUnsavedNoteDraft('', 'saved note'), true);

  // Report draft requires non-empty fields and matching versionId when expectedVersionId is supplied
  const reportA = {versionId: 'ver-1', draft: {kind: 'answer_key', note: ''}};
  const reportEmpty = {versionId: 'ver-1', draft: {kind: '', note: '   '}};
  assert.equal(hasUnsavedReportDraft(reportA, 'ver-1'), true);
  assert.equal(hasUnsavedReportDraft(reportA, 'ver-2'), false);
  assert.equal(hasUnsavedReportDraft(reportEmpty, 'ver-1'), false);
  assert.equal(hasUnsavedReportDraft(null, 'ver-1'), false);

  // Per-card isolation across multiple itemIds in getUnsavedDraftItemIds
  const dirtyIds = getUnsavedDraftItemIds({
    noteDraftsByItemId: {
      'item-1': 'card 1 mnemonic',
      'item-2': 'saved text',
      'item-3': 'card 3 note',
    },
    reportDraftsByItemId: {
      'item-3': {versionId: 'v3', draft: {kind: 'wording', note: 'typo'}},
      'item-4': {versionId: 'v4', draft: {kind: '', note: 'missing image'}},
      'item-5': {versionId: 'v5', draft: {kind: '', note: '   '}},
    },
    notesByItemId: {
      'item-1': null,
      'item-2': 'saved text',
      'item-3': 'old note',
    },
  });
  assert.deepEqual(dirtyIds, ['item-1', 'item-3', 'item-4']);

  // Card scope guards only when active card is dirty; session scope guards when any card is dirty
  assert.equal(
    shouldGuardPracticeAction({scope: 'card', hasActiveDraft: false, unsavedDraftItemIds: ['item-1']}),
    false,
  );
  assert.equal(
    shouldGuardPracticeAction({scope: 'card', hasActiveDraft: true, unsavedDraftItemIds: ['item-1']}),
    true,
  );
  assert.equal(
    shouldGuardPracticeAction({scope: 'session', hasActiveDraft: false, unsavedDraftItemIds: ['item-1']}),
    true,
  );
  assert.equal(
    shouldGuardPracticeAction({scope: 'session', hasActiveDraft: false, unsavedDraftItemIds: []}),
    false,
  );
});

test('all card transitions, shortcuts, Question Navigator indicators, and session exits route through the unified draft guard', () => {
  const shell = src('components/student/PracticeSessionShell.tsx');
  const header = src('components/student/FocusHeader.tsx');
  const palette = src('components/ui/Palette.tsx');
  const quiz = src('components/student/QuizFlow.tsx');
  const study = src('components/student/StudyFlow.tsx');
  const hunt = src('components/student/HuntFlow.tsx');

  // PracticeSessionShell wraps Previous, Next, Undo, Bury, Suspend, Question Navigator, and Leave paper
  assert.match(shell, /onPrev=\{guardedOnPrev\}/);
  assert.match(shell, /onUndo=\{guardedOnUndo\}/);
  assert.match(shell, /onBury=\{guardedOnBury\}/);
  assert.match(shell, /onSuspend=\{guardedOnSuspend\}/);
  assert.match(shell, /onSelectQuestion=\{guardedOnSelectQuestion\}/);
  assert.match(shell, /onExitClick=\{guardedOnExitClick\}/);
  assert.match(shell, /onPrimary=\{deferredLocal && !reveal \? guardedOnNext : reveal \? guardedOnNext : onCheck\}/);
  assert.match(shell, /onJumpToItem\(firstDirtyItemId\)/);
  assert.match(shell, /onDiscardAllDrafts\?\.\(\)/);
  assert.match(shell, /onDiscardCardDrafts\?\.\(\)/);

  // FocusHeader and Palette display unsaved-draft indicators for non-active cards
  assert.match(header, /draftSegments\?: ReadonlyArray<boolean>/);
  assert.match(header, /q2-nav__trigger-dot/);
  assert.match(header, /hasDraft:\s*hasKeptDraft\(i\)/);
  assert.match(palette, /hasDraft\?: boolean/);
  assert.match(palette, /mp-palette__draft-dot/);

  // QuizFlow routes shortcuts (P, Z, B, Shift+S, Enter), clears drafts on undo, and passes navigator/exit props
  assert.match(quiz, /session\.clearCardDrafts\(currentItem\.itemId\)/);
  assert.match(quiz, /intent:\s*nextExitsSession \? 'finish' : 'next'/);
  assert.match(quiz, /intent:\s*'undo'/);
  assert.match(quiz, /intent:\s*'bury'/);
  assert.match(quiz, /intent:\s*'suspend'/);
  assert.match(quiz, /draftSegments=\{draftSegments\}/);
  assert.match(quiz, /onJumpToItem=\{handleJumpToItem\}/);
  assert.match(quiz, /nextExitsSession=\{nextExitsSession\}/);

  // StudyFlow routes shortcuts (Z, B, Shift+S, Enter), clears drafts on undo, and passes nextExitsSession
  assert.match(study, /session\.clearCardDrafts\(card\.itemId\)/);
  assert.match(study, /onNext:[\s\S]*?session\.guardAction\(/);
  assert.match(study, /onUndo:[\s\S]*?session\.guardAction\(/);
  assert.match(study, /onBury:[\s\S]*?session\.guardAction\(/);
  assert.match(study, /onSuspend:[\s\S]*?session\.guardAction\(/);
  assert.match(study, /nextExitsSession=\{nextExitsSession\}/);

  // HuntFlow passes nextExitsSession to both usePracticeSession and PracticeSessionShell
  assert.match(hunt, /nextExitsSession:\s*index \+ 1 >= items\.length/);
  assert.match(hunt, /nextExitsSession=\{index \+ 1 >= items\.length\}/);
});

