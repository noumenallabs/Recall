import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  formatReviewDue,
  getSubmitButtonLabel,
  resolveBankSummaryNextBatch,
  resolvePracticeShortcut,
  resolveSessionExitHref,
} from '../lib/practice-session.mjs';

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
  const hook = src('components/student/usePracticeSession.ts');
  assert.match(hook, /SHORTCUTS_STORAGE_KEY\s*=\s*'recall\.shortcuts\.v1'/);
  assert.match(hook, /export function useShortcutsEnabled/);
  assert.match(hook, /shortcutsEnabled,/);

  const shell = src('components/student/PracticeSessionShell.tsx');
  assert.match(shell, /useShortcutsEnabled/);
  assert.match(shell, /showShortcuts=\{effectiveShowShortcuts\}/);

  const settings = src('components/student/SettingsForm.tsx');
  assert.match(settings, /useShortcutsEnabled/);
  assert.match(settings, /id="shortcuts-label">Keyboard shortcuts</);
  assert.match(settings, /aria-labelledby="shortcuts-label"/);
  assert.match(settings, /aria-describedby="shortcuts-hint"/);

  const profileScope = src('components/student/ProfileScope.tsx');
  assert.match(profileScope, /const PREFIX = 'recall\.'/);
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
