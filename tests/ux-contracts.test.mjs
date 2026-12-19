// Source-level guards for the UX audit's containment fixes (docs/UX-AUDIT-FIXES.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('choosing a confidence never grades: only Check (or Enter) submits', () => {
  for (const f of ['components/student/QuizFlow.tsx', 'components/student/HuntFlow.tsx', 'components/student/StudyFlow.tsx']) {
    assert.doesNotMatch(src(f), /void check\(value\)/, f);
    assert.match(src(f), /Check answer/, f);
  }
  // A wrong-answer reason is saved only when the learner taps one.
  assert.doesNotMatch(src('components/student/QuizFlow.tsx'), /autoTagged/);
});

test('the timed mock is graded on the server with no client answer keys', () => {
  const mockPage = src('app/(student)/mock/page.tsx');
  assert.doesNotMatch(mockPage, /MockExamFlow|bankSet|answerKeyByItemId/);
  assert.match(mockPage, /ServerMockFlow/);
  const mockFlow = src('components/student/ServerMockFlow.tsx');
  assert.match(mockFlow, /startMockAction/);
  assert.match(mockFlow, /saveMockAnswerAction/);
  assert.match(mockFlow, /submitMockAction/);
  assert.doesNotMatch(mockFlow, /answerKeyByItemId|scoreMockSession/);
});

test('MockExamFlow keeps solid primary button for CTA only and tints selected cards/options', () => {
  const clientMock = src('components/student/MockExamFlow.tsx');
  assert.match(clientMock, /className="onboard-card"/);
  assert.match(clientMock, /data-selected=\{isSelected \? 'true' : undefined\}/);
  assert.match(clientMock, /<OptionButton/);
  assert.doesNotMatch(clientMock, /isSelected \? 'ui-btn ui-btn--primary'/);
});

test('writes without a session report failure, not success', () => {
  const actions = src('app/student-actions.ts');
  assert.doesNotMatch(actions, /await traps\.\w+\([^)]*\);return true;/);
  const lib = src('lib/traps.ts');
  for (const name of ['tagMiss', 'removeEntry', 'setPrefs', 'deleteMyData']) {
    assert.match(lib, new RegExp(`export const ${name}=\\([^)]*\\)=>exec\\(`), name);
  }
  assert.match(lib, /export const nextCard=\(\)=>rpcBox</);
});

test('the study badge belongs to what is on screen, never the paired question', () => {
  assert.match(src('components/student/StudyFlow.tsx'),
    /<ReviewProvenance basis=\{phase === 'read' \? \(card\.card\.reviewBasis \?\? null\) : card\.reviewBasis\} \/>/);
});

test('Today has a finish line and no invented forecast', () => {
  const today = src('components/student/Today.tsx');
  assert.doesNotMatch(today, /MemoryMap|CountdownPlanner|no limit, keep going/);
  assert.match(today, /const paperDone = Math\.min\(answeredToday, size\)/);
  assert.match(src('components/student/ProgressView.tsx'), /<CountdownPlanner today=\{home\.today\} register=\{home\.register\} dueNow=\{home\.dueNow\} \/>/);
  assert.doesNotMatch(src('components/student/CountdownPlanner.tsx'), /replanAfterMissedDays|Missed a day/);
  const practice = src('app/(student)/practice/page.tsx');
  assert.match(practice, /Today’s paper is done\./);
  assert.match(practice, /dailyExtra\(\)/);
  assert.doesNotMatch(src('components/student/QuizFlow.tsx'), /Next 20 questions<\/LinkButton>/);
});

test('readiness uses theme tokens, not light-only hard-coded colours', () => {
  const css = src('app/readiness/readiness.css');
  assert.doesNotMatch(css, /#132735/);
  assert.doesNotMatch(css, /background:#fff/);
  assert.match(css, /var\(--/);
});

test('the offline banner never promises syncing that the app does not do', () => {
  const pwa = src('components/ui/PwaManager.tsx');
  assert.doesNotMatch(pwa, /will sync/);
  assert.doesNotMatch(pwa, /sync new answers/);
});

test('browser drafts are scoped to a profile and cleared on sign-out or delete', () => {
  const scope = src('components/student/ProfileScope.tsx');
  assert.match(scope, /'use client'/);
  assert.match(scope, /localStorage\.getItem\(PROFILE_KEY\) === profile/);
  assert.match(scope, /startsWith\(PREFIX\)/);
  assert.match(scope, /const PREFIX = 'recall\.'/);
  assert.match(scope, /export function clearRecallStorage/);
  const layout = src('app/(student)/layout.tsx');
  assert.match(layout, /<ProfileScope/);
  assert.match(layout, /createHash\('sha256'\)/);
  assert.doesNotMatch(layout, /profile=\{user\.id\}/);
  const settingsForm = src('components/student/SettingsForm.tsx');
  assert.doesNotMatch(settingsForm, /router\.replace\('\/'\)/);
  assert.match(settingsForm, /clearRecallStorage\(\)/);
  assert.match(settingsForm, /Your study data was deleted\./);
  assert.match(src('components/student/SignOutForm.tsx'), /clearRecallStorage\(\)/);
});

test('settings wording separates preferences, data and access, and is honest about reminders and exports', () => {
  const page = src('app/(student)/settings/page.tsx');
  const form = src('components/student/SettingsForm.tsx');
  assert.match(src('components/student/SignOutForm.tsx'), /Leave this guest profile/);
  assert.match(page, /<SignOutForm/);
  assert.match(form, /aria-labelledby="prefs-heading"/);
  assert.match(form, /aria-labelledby="data-heading"/);
  assert.match(form, /aria-labelledby="access-heading"/);
  assert.match(form, /Not a sign-in or restore code/);
  assert.match(form, /Preferred study time \(optional\)/);
  assert.match(form, /Saved only\. No reminders yet\./);
});

test('the recheck opens when the server says so, to the minute', () => {
  const today = src('components/student/Today.tsx');
  assert.match(today, /const recheckOpen = progress\.recheckOpen;/);
  assert.doesNotMatch(today, /progress\.recheckOpensOn <= home\.today/);
  assert.match(src('app/(student)/recheck/page.tsx'), /It opens at \$\{formatOpensAt\(p\.recheckOpensAt\)\}/);
});

test('keyboard shortcuts can be turned off in Settings and all question flows share useQuestionShortcuts', () => {
  const hook = src('components/student/useQuestionShortcuts.ts');
  assert.match(hook, /SHORTCUTS_STORAGE_KEY = 'recall\.shortcuts\.v1'/);
  assert.match(hook, /DEFAULT_SHORTCUTS_CONTAINER = '\.q2-question'/);
  assert.match(hook, /window\.addEventListener\('storage'/);
  assert.match(hook, /SHORTCUTS_CHANGE_EVENT/);
  assert.match(hook, /useSyncExternalStore/);
  assert.match(hook, /export function useQuestionShortcuts/);
  assert.match(hook, /target\?\.closest\('button,a,summary'\)/);

  const settings = src('components/student/SettingsForm.tsx');
  assert.match(settings, /useShortcutsEnabled/);
  assert.match(settings, /id="shortcuts-label">Keyboard shortcuts</);
  assert.match(settings, /aria-labelledby="shortcuts-label"/);
  assert.match(settings, /aria-describedby="shortcuts-hint"/);

  const quiz = src('components/student/QuizFlow.tsx');
  assert.match(quiz, /useQuestionShortcuts\(/);
  assert.match(quiz, /allowLetterOptions: true/);
  assert.match(quiz, /showShortcuts=\{shortcutsEnabled\}/);
  assert.doesNotMatch(quiz, /window\.addEventListener\('keydown'/);

  for (const flowPath of ['components/student/StudyFlow.tsx', 'components/student/HuntFlow.tsx']) {
    const flow = src(flowPath);
    assert.match(flow, /useQuestionShortcuts\(/, flowPath);
    assert.match(flow, /containerSelector: '\.q2-question'/, flowPath);
    assert.doesNotMatch(flow, /\.student-question/, flowPath);
    assert.doesNotMatch(flow, /window\.addEventListener\('keydown'/, flowPath);
  }

  // ProfileScope clears every `recall.` key, which includes `recall.shortcuts.v1`.
  const scope = src('components/student/ProfileScope.tsx');
  assert.match(scope, /const PREFIX = 'recall\.'/);
  assert.ok('recall.shortcuts.v1'.startsWith('recall.'));
});

test('study modes consolidate onto Question Bank and unified confident-miss queue', () => {
  // No student-facing links point to legacy /hunt or /blind routes.
  for (const f of [
    'components/student/Today.tsx',
    'components/student/CountdownPlanner.tsx',
    'components/student/StudyFlow.tsx',
    'components/student/QuizFlow.tsx',
    'components/student/FirstWeekList.tsx',
    'components/student/CalibrationCoach.tsx',
  ]) {
    const content = src(f);
    assert.doesNotMatch(content, /href=\{?['"`]\/hunt\b/, `${f} still links to /hunt`);
    assert.doesNotMatch(content, /href=\{?['"`]\/blind\b/, `${f} still links to /blind`);
  }

  // Legacy /hunt and /blind routes redirect to canonical destinations.
  const huntPage = src('app/(student)/hunt/page.tsx');
  assert.match(huntPage, /redirect\('\/bank'\)/);
  assert.match(huntPage, /redirect\(`\/bank\/\$\{encodeURIComponent\(/);

  const blindPage = src('app/(student)/blind/page.tsx');
  assert.match(blindPage, /redirect\('\/practice\?queue=confident_misses'\)/);

  // Legacy /bank?subject=... redirects to /bank/[subject].
  const bankPage = src('app/(student)/bank/page.tsx');
  assert.match(bankPage, /redirect\(`\/bank\/\$\{encodeURIComponent\(/);

  // Home links Browse Question Bank to /bank, caught-up subject to /bank/[subject],
  // and keeps confident misses only in the examiner strip (not duplicated in Study queues).
  const today = src('components/student/Today.tsx');
  assert.match(today, /href="\/bank"[^>]*>Browse Question Bank/);
  assert.match(today, /href=\{`\/bank\/\$\{encodeURIComponent\(weakestSubjectRow\.subject\)\}`\}/);
  assert.doesNotMatch(today, /key:\s*'confident_misses'/);
  assert.match(today, /href:\s*'\/practice\?queue=confident_misses'/);

  // TrapsView and TipSlip no longer warn that subject practice doesn't count,
  // while historical hunt labels remain in traps/[concept]/page.tsx.
  assert.doesNotMatch(src('components/student/TrapsView.tsx'), /Subject practice doesn’t count/);
  assert.doesNotMatch(src('components/student/TipSlip.tsx'), /Subject practice doesn’t count/);
  assert.match(src('app/(student)/traps/[concept]/page.tsx'), /hunt:\s*'Hunt \(doesn’t count to clear\)'/);
});
