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
  assert.match(mockPage, /activeMock/);
  const mockFlow = src('components/student/ServerMockFlow.tsx');
  const mockRunner = src('components/student/MockExamRunner.tsx');
  assert.match(mockFlow, /startMockAction/);
  assert.match(mockRunner, /saveMockAnswersAction/);
  assert.match(mockRunner, /advanceMockSectionAction/);
  assert.match(mockRunner, /submitMockAction/);
  assert.doesNotMatch(mockFlow, /answerKeyByItemId|scoreMockSession/);
  assert.doesNotMatch(mockRunner, /answerKeyByItemId|scoreMockSession/);
  const bottomNav = src('components/ui/BottomNav.tsx');
  assert.doesNotMatch(bottomNav, /href:\s*'\/mock'/);
  assert.doesNotMatch(bottomNav, /href:\s*'\/log'/);
  assert.match(bottomNav, /'\/mock\/review'/);
});

test('writes without a session report failure, not success', () => {
  const actions = src('app/student-actions.ts');
  assert.doesNotMatch(actions, /await traps\.\w+\([^)]*\);return true;/);
  const lib = src('lib/traps.ts');
  for (const name of ['tagMiss', 'removeEntry', 'updateGt', 'deleteGt', 'setPrefs', 'deleteMyData']) {
    assert.match(lib, new RegExp(`export const ${name}=\\([^)]*\\)=>\\s*exec\\(`), name);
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
  assert.match(src('components/student/ProgressView.tsx'), /<CountdownPlanner[\s\S]*today=\{home\.today\}[\s\S]*register=\{home\.register\}[\s\S]*dueNow=\{home\.dueNow\}[\s\S]*initialExamDate=\{examDate\}/);
  assert.doesNotMatch(src('components/student/CountdownPlanner.tsx'), /Missed a day/);
  assert.match(src('components/student/CountdownPlanner.tsx'), /replanAfterMissedDays/);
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
  const shell = src('components/student/StudentShell.tsx');
  assert.match(shell, /<ProfileScope/);
  assert.match(shell, /createHash\('sha256'\)/);
  assert.doesNotMatch(shell, /profile=\{user\.id\}/);
  assert.match(src('app/(student)/layout.tsx'), /<StudentShell/);
  assert.match(src('app/page.tsx'), /<StudentShell/);
  const settingsForm = src('components/student/SettingsForm.tsx');
  assert.doesNotMatch(settingsForm, /router\.replace\('\/'\)/);
  assert.match(settingsForm, /clearRecallStorage\(\)/);
  assert.match(settingsForm, /Your study data was deleted\./);
  assert.match(src('components/student/SignOutForm.tsx'), /clearRecallStorage\(\)/);
});

test('settings wording separates preferences, data and access, omits inert study time, and wires preferences to Mark sheet', () => {
  const page = src('app/(student)/settings/page.tsx');
  const form = src('components/student/SettingsForm.tsx');
  assert.match(src('components/student/SignOutForm.tsx'), /Leave this guest profile/);
  assert.match(page, /<SignOutForm/);
  assert.match(form, /aria-labelledby="prefs-heading"/);
  assert.match(form, /aria-labelledby="spaced-repetition-heading"/);
  assert.match(form, /aria-labelledby="data-heading"/);
  assert.match(form, /aria-labelledby="access-heading"/);
  for (const id of ['prefs-heading', 'spaced-repetition-heading', 'data-heading', 'access-heading']) {
    assert.match(form, new RegExp(`<h2 id="${id}" className="rd-set-group-label">`), `expected semantic h2 for #${id}`);
  }
  const screensCss = src('app/styles/redesign-screens.css');
  assert.match(screensCss, /\.rd-set-group-label\s*\{[^}]*font-family:\s*var\(--font-ui\);/);
  assert.match(form, /Can be restored anytime\./);
  assert.match(form, /Restore from backup/);
  assert.match(form, /Preferred study time \(optional\)/);
  assert.doesNotMatch(form, /Saved only\. No reminders yet\./);
  assert.match(form, /Send daily study reminders/);
  assert.match(form, /Shown on your Mark sheet using \{shortMarking\(exam\)\} marking\./);

  const actions = src('app/student-actions.ts');
  assert.match(actions, /revalidatePath\('\/settings'\)/);
  assert.match(actions, /revalidatePath\('\/progress'\)/);

  const progressPage = src('app/(student)/progress/page.tsx');
  assert.match(progressPage, /showMarks=\{profile\?\.showMarks \?\? ov\?\.prefs\?\.showMarks \?\? false\}/);
  assert.match(progressPage, /conceptCount=\{bundle\?\.conceptCount \?\? ov\?\.concepts\?\.length \?\? 0\}/);
  assert.doesNotMatch(progressPage, /\bconcepts=\{/);

  const progressView = src('components/student/ProgressView.tsx');
  assert.match(progressView, /showMarks && marksLost > 0/);
  assert.match(progressView, /exam=\{exam\}/);
  assert.match(progressView, /showMarks=\{showMarks\}/);
  assert.match(progressView, /<CountdownLinkMeta today=\{home\.today\} examDate=\{examDate\} \/>/);
  assert.match(progressView, /<InteractiveSubjectRows rows=\{progress\.subjects\} slippingBySubject=\{slippingBySubject\} \/>/);
  assert.match(progressView, /conceptCount=\{conceptCount \?\? concepts\.length\}/);
  assert.doesNotMatch(progressView, /home=\{home\}/);
  assert.doesNotMatch(progressView, /concepts=\{concepts\}/);

  const coach = src('components/student/CalibrationCoach.tsx');
  assert.doesNotMatch(coach, /<h2[^>]*>Calibration coach<\/h2>/);
  assert.match(coach, /toCalibrationExam\(savedExam\)/);
  assert.match(coach, /showMarks \? \(/);
  assert.match(coach, /\/settings\/export\/anki\?format=tsv/);
  assert.match(coach, /\/settings\/export\/anki'/);
  assert.match(coach, /x-recall-card-count/);
});

test('the recheck opens when the server says so, to the minute', () => {
  const today = src('components/student/Today.tsx');
  assert.match(today, /const recheckOpen = progress\.recheckOpen;/);
  assert.doesNotMatch(today, /progress\.recheckOpensOn <= home\.today/);
  assert.match(src('app/(student)/recheck/page.tsx'), /It opens at \$\{formatOpensAt\(p\.recheckOpensAt\)\}/);
});

test('OptionButton destructures ringedWrong and styles sure-but-wrong options without leaking DOM props', () => {
  const optionBtn = src('components/ui/OptionButton.tsx');
  assert.match(optionBtn, /ringedWrong\s*=\s*false/);
  assert.match(optionBtn, /data-ringed-wrong=\{ringedWrong && state === 'wrong' \? 'true' : undefined\}/);
  const css = src('app/globals.css');
  assert.match(css, /\.ui-option\[data-state="wrong"\]\[data-ringed-wrong="true"\]\s*\{[^}]*var\(--(?:pen|ring-pen-wide)\)/);
});

test('.mp-kbd--btn overrides surface background for legible Enter badge on primary buttons', () => {
  const css = src('app/globals.css');
  const match = css.match(/\.mp-kbd--btn\s*\{([^}]+)\}/);
  assert.ok(match, '.mp-kbd--btn rule exists');
  assert.match(match[1], /background\s*:\s*(?:transparent|color-mix\()/);
  assert.doesNotMatch(match[1], /var\(--surface\)/);
  assert.match(css, /@media\s*\(max-width:\s*959px\)\s*\{\s*\.mp-kbd\s*\{\s*display:\s*none;/);
});

test('focus-session screens with sticky bars reserve bottom clearance for MissPicker', () => {
  const css = src('app/globals.css');
  assert.match(css, /\.student-main:has\(\.focus-session\):has\(\.student-sticky\)\s*>\s*\.student-stack\s*\{[^}]*padding-bottom:/);
  assert.match(css, /\.miss\s*\{[^}]*scroll-margin-bottom:/);
  const q2Css = src('app/styles/redesign-question.css');
  assert.match(q2Css, /\.q2-miss\s*\{[^}]*scroll-margin-bottom:/);
});

test('My tests defaults to a unified Tests hub with timed mocks and external GTs', () => {
  const page = src('app/(student)/traps/page.tsx');
  assert.match(page, /trapsBundle\(/);
  assert.match(page, /recentMocks=\{mocks \?\? \[\]\}/);
  const view = src('components/student/TrapsView.tsx');
  assert.match(view, /export function parseTab[\s\S]*?return 'gts';/);
  assert.match(view, /href="\/mock"/);
  assert.match(view, /Start timed mock/);
  assert.match(view, /href=\{`\/mock\/result\/\$\{m\.sessionId\}`\}/);
  assert.match(view, /href=\{`\/receipt\/\$\{g\.gtId\}`\}/);
});

test('mobile StudentAppBar persists Guide and Settings and Mark sheet keeps export in header', () => {
  const appBar = src('components/ui/StudentAppBar.tsx');
  assert.match(appBar, /if \(isFocusPath\(pathname\)\) return null;/);
  assert.match(appBar, /href="\/guide"/);
  assert.match(appBar, /href="\/settings"/);
  assert.doesNotMatch(appBar, /pathname === '\/'/);
  assert.doesNotMatch(appBar, /\/settings\/export/);
  const progressView = src('components/student/ProgressView.tsx');
  assert.match(progressView, /href="\/settings\/export"/);
  assert.match(progressView, /Export my study history/);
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
  // while historical hunt labels remain in ConceptClearanceView used by traps/[concept]/page.tsx.
  assert.doesNotMatch(src('components/student/TrapsView.tsx'), /Subject practice doesn’t count/);
  assert.doesNotMatch(src('components/student/TipSlip.tsx'), /Subject practice doesn’t count/);
  assert.match(src('app/(student)/traps/[concept]/page.tsx'), /<ConceptClearanceView data=\{data\} \/>/);
  assert.match(src('components/student/ConceptClearanceView.tsx'), /hunt:\s*'Hunt \(doesn’t count to clear\)'/);
});

test('TipSlip renders immediately without a reveal delay timer and collapses its /log wrapper when dismissed', () => {
  const tipSlip = src('components/student/TipSlip.tsx');
  assert.doesNotMatch(tipSlip, /REVEAL_DELAY_MS/);
  assert.doesNotMatch(tipSlip, /delayElapsed/);
  assert.doesNotMatch(tipSlip, /\bsetTimeout\b/);
  assert.match(tipSlip, /const visible = active && !modalOpen;/);

  const redesignCss = src('app/styles/redesign-screens.css');
  assert.match(redesignCss, /\.rd-log-tip:empty\s*\{\s*display:\s*none;\s*\}/);
});

test('BankFilterList surfaces concept index and question search failures with Retry and debounced stem search', () => {
  const bank = src('components/student/BankFilterList.tsx');
  assert.match(bank, /'idle' \| 'loading' \| 'ready' \| 'error'/);
  assert.doesNotMatch(bank, /\.catch\(\(\) => \{\}\)/);
  assert.match(bank, /role="alert"/);
  assert.match(bank, /onClick=\{requestConceptIndex\}/);
  assert.match(bank, /onClick=\{retryQuestionSearch\}/);
  assert.match(bank, />[\s\n]*Retry[\s\n]*</);
  assert.match(bank, /Searching concepts…/);
  assert.match(bank, /Searching questions…/);
  assert.match(bank, /QUESTION_SEARCH_DEBOUNCE_MS = 250/);
  assert.match(bank, /questionSeqRef/);
  assert.match(bank, /aria-label="Matching questions"/);
  assert.match(bank, />QUESTIONS</);
  assert.match(bank, /practiceHref\(\{subject: q\.subject, concept: q\.conceptId\}, 'all'\)/);
});

test('SetBuilder clears stale counts and shows an inline Retry button on count fetch failure', () => {
  const builder = src('components/student/SetBuilder.tsx');
  assert.match(builder, /countsError/);
  assert.match(builder, /countsRetry/);
  assert.match(builder, /setCounts\(null\)/);
  assert.match(builder, /role="alert"/);
  assert.match(builder, /setCountsRetry\(\(n\) => n \+ 1\)/);
});

test('SettingsForm shows Saving…, rolls back all preference fields on failed save, and guards replayOnboardingAction', () => {
  const form = src('components/student/SettingsForm.tsx');
  assert.match(form, /\{saving \|\| status \?/);
  assert.match(form, /\{saving \? 'Saving…' : status\?\.text\}/);
  assert.match(form, /announceAssertive/);
  assert.match(form, /function restorePrefs\(prev: PrefsSnapshot\)/);
  for (const field of ['exam', 'showMarks', 'reminder', 'reminderTz', 'reminderEnabled', 'reminderChannel', 'theme', 'textSize']) {
    assert.match(form, new RegExp(`prev\\.${field}`), `restorePrefs must restore ${field}`);
  }
  assert.match(form, /saveSeqRef/);
  assert.match(form, /act\.replayOnboardingAction\(\)/);
  assert.doesNotMatch(form, /import \{replayOnboardingAction\} from '\.\.\/\.\.\/app\/student-actions'/);
  assert.match(form, /finally \{\s*setReplaying\(false\);/);

  const actions = src('components/student/actions.ts');
  assert.match(actions, /replayOnboardingAction/);
});

test('PWA banner controls use 44px production touch targets, container-wide alignment, primary recovery CTA, and /kit parity', () => {
  const css = src('app/globals.css');
  assert.doesNotMatch(css, /\.kit-lab\s+\.pwa-banner__(?:btn|dismiss)/);

  const rowRule = css.match(/\.pwa-banner__row\s*\{([^}]+)\}/);
  assert.ok(rowRule, '.pwa-banner__row rule exists');
  assert.match(rowRule[1], /max-width:\s*var\(--container-wide\)/);

  const btnRule = css.match(/\.pwa-banner__btn\s*\{([^}]+)\}/);
  assert.ok(btnRule, '.pwa-banner__btn rule exists');
  assert.match(btnRule[1], /min-height:\s*44px/);
  assert.match(btnRule[1], /display:\s*inline-flex/);
  assert.match(btnRule[1], /align-items:\s*center/);
  assert.match(btnRule[1], /text-decoration:\s*none/);

  const dismissRule = css.match(/\.pwa-banner__dismiss\s*\{([^}]+)\}/);
  assert.ok(dismissRule, '.pwa-banner__dismiss rule exists');
  assert.match(dismissRule[1], /min-height:\s*44px/);

  const pwa = src('components/ui/PwaManager.tsx');
  assert.match(pwa, /previewState\?:\s*'offline' \| 'pending' \| 'install'/);
  const openPaperLinks = [...pwa.matchAll(/<Link\s+href="\/practice"\s+className="([^"]+)">\s*Open Today’s paper\s*<\/Link>/g)];
  assert.equal(openPaperLinks.length, 3, 'Offline, pending and synced banners all render the Open Today’s paper link');
  for (const [, cls] of openPaperLinks) {
    assert.equal(cls, 'pwa-banner__btn', 'Open Today’s paper link must use primary .pwa-banner__btn styling');
  }
  assert.doesNotMatch(pwa, /!onPracticeRoute\s*&&\s*!previewState/);
  assert.match(pwa, /!onPracticeRoute/);

  const kit = src('app/kit/KitLab.tsx');
  assert.match(kit, /<PwaManager\s+previewState="offline"\s*\/>/);
  assert.match(kit, /<PwaManager\s+previewState="pending"\s*\/>/);
  assert.match(kit, /<PwaManager\s+previewState="install"\s*\/>/);
});

test('targeted QuizFlow callers supply explicit origin metadata and BankSummary never falls back to Next 20 questions without bank context', () => {
  const contrastPage = src('app/(student)/contrast/[cardId]/page.tsx');
  assert.match(
    contrastPage,
    /<QuizFlow[\s\S]*mode="bank"[\s\S]*title=\{`\$\{card\.titleA\} vs \$\{card\.titleB\}`\}[\s\S]*origin=\{\{href:\s*`\/contrast\/\$\{card\.cardId\}`\s*,\s*label:\s*'Back to comparison'\}\}[\s\S]*secondaryAction=\{\{[\s\S]*href:\s*`\/contrast\/\$\{card\.cardId\}\?practice=1`[\s\S]*label:\s*'Test this pair again'[\s\S]*reload:\s*true/,
    'Contrast pair practice must pass explicit origin and repeat secondaryAction to QuizFlow',
  );

  const practicePage = src('app/(student)/practice/page.tsx');
  assert.match(
    practicePage,
    /if \(singleItemId\)[\s\S]*<QuizFlow[\s\S]*origin=\{\{href:\s*'\/settings\/reports'\s*,\s*label:\s*'Back to your reports'\}\}/,
    'Updated reported question (?item=<id>) must pass origin to /settings/reports',
  );
  assert.match(
    practicePage,
    /const back = fromMock[\s\S]*href:\s*`\/mock\/review\/\$\{fromMock\}\?\$\{reviewReturnQuery\}`[\s\S]*href:\s*'\/mock'[\s\S]*href:\s*'\/progress'[\s\S]*<QuizFlow[\s\S]*origin=\{back\}/,
    'Mock drill sets (?mock=<id>) and day-30 recheck drops (?recheck=dropped) must pass origin={back}',
  );

  const quizFlow = src('components/student/QuizFlow.tsx');
  const quizFlowSummaries = src('components/student/QuizFlowSummaries.tsx');
  assert.match(quizFlow, /resolveSessionExitHref\(\{[\s\S]*originHref:\s*origin\?\.href[\s\S]*pagedBackHref:\s*pagedRun\?\.backHref[\s\S]*bankBackHref:\s*bank\?\.backHref[\s\S]*backHref/);
  assert.match(quizFlow, /<PracticeSessionShell[\s\S]*exitHref=\{exitHref\}/);
  assert.match(quizFlow, /if \(origin && !diagnosticMode\)\s*\{\s*return \(\s*<LazyPanelBoundary[^>]*>\s*<TargetedSummary/);
  assert.match(
    quizFlowSummaries,
    /function TargetedSummary\([\s\S]*<PracticeSessionSummary[\s\S]*headerLabel=\{sessionTitle\}[\s\S]*exitHref=\{origin\.href\}[\s\S]*<LinkButton href=\{origin\.href\}[^>]*>[\s\S]*\{origin\.label\}[\s\S]*<\/LinkButton>/,
  );
  // BankSummary must not default nextHref to '/bank' or compute left = Infinity
  assert.doesNotMatch(quizFlow, /nextHref\s*=\s*'\/bank'/);
  assert.doesNotMatch(quizFlow, /Infinity/);
  assert.doesNotMatch(quizFlowSummaries, /nextHref\s*=\s*'\/bank'/);
  assert.doesNotMatch(quizFlowSummaries, /Infinity/);
  assert.match(quizFlowSummaries, /resolveBankSummaryNextBatch\(\{/);
});

test('CountdownPlanner uses Mark sheet card classes, DateField, swatch legends, and ui-num without legacy home/planner classes', () => {
  const planner = src('components/student/CountdownPlanner.tsx');
  assert.doesNotMatch(planner, /\bhome-(?:paper|h2|h3|row|muted)\b/);
  assert.doesNotMatch(planner, /\bplanner-(?:row|controls|sub|bars|date-label|date-input|note|priority|save-status)\b/);
  assert.doesNotMatch(planner, /goal-ring-row__pill/);
  assert.doesNotMatch(planner, /Today&apos;s split:/);
  assert.match(planner, /className="ms2-card ms2-planner"/);
  assert.match(planner, /className="ms2-h2"/);
  assert.match(planner, /<ExamDateField[\s\S]*id="countdown-exam-date"[\s\S]*label="Exam date"/);
  assert.match(planner, /Exam runway/);
  assert.match(planner, /Today&apos;s split/);
  assert.match(planner, /of \{plan\.dailyQuestionBudget\}\/day budget/);
  assert.match(planner, /<span className="ms2-meta ui-num">\{label\}<\/span>/);

  const globals = src('app/globals.css');
  assert.doesNotMatch(globals, /\.planner-(?:row|controls|sub|bars|date-label|date-input|note|priority|save-status)\b/);

  const progressCss = src('app/styles/redesign-progress.css');
  assert.match(progressCss, /\.ms2-planner\b/);
  assert.match(progressCss, /\.ms2-planner__priority-row\s*\{[^}]*border-top:\s*1px solid var\(--rule\)/);
});

test('primary nav consolidates to four tabs, LogFlow owns Anki import, and Settings streamlines sub-pages and sitting selector', () => {
  const nav = src('components/ui/BottomNav.tsx');
  const navMatch = nav.match(/const NAV_ITEMS[\s\S]*?=\s*\[([\s\S]*?)\];/);
  assert.ok(navMatch, 'NAV_ITEMS array exists');
  const navHrefs = [...navMatch[1].matchAll(/href:\s*'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(navHrefs, ['/', '/bank', '/traps', '/progress']);

  const globals = src('app/globals.css');
  assert.match(globals, /\.ui-nav__list\s*\{[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);

  const logFlow = src('components/student/LogFlow.tsx');
  assert.match(logFlow, /parseAnkiTsv/);
  assert.match(logFlow, /\/api\/anki\/parse/);
  assert.match(logFlow, /MAX_APKG_BYTES/);
  assert.match(logFlow, /mode="anki"/);
  assert.match(logFlow, /Anki deck/);

  const settingsPage = src('app/(student)/settings/page.tsx');
  assert.doesNotMatch(settingsPage, /href="\/settings\/reports"/);
  assert.doesNotMatch(settingsPage, /href="\/settings\/paused"/);
  assert.match(settingsPage, /pausedCount=\{pausedCount\}/);
  assert.match(settingsPage, /resolvedReportsCount=\{resolved \?\? 0\}/);
  assert.match(settingsPage, /initialTargetSitting=\{profile\?\.targetSitting \?\? null\}/);

  const settingsForm = src('components/student/SettingsForm.tsx');
  assert.doesNotMatch(settingsForm, /Import from Anki/);
  assert.doesNotMatch(settingsForm, /BulkImportReview/);
  assert.doesNotMatch(settingsForm, /Change exam and sitting month/);
  assert.match(settingsForm, /id="settings-target-sitting"/);
  assert.match(settingsForm, /savePlannerAction/);
  assert.match(settingsForm, /href="\/settings\/paused"/);
  assert.match(settingsForm, /href="\/settings\/reports"/);
});

test('practice, study, and paused-cards screens use plain-language Skip today / Pause card / Resume labels and inline undo banner', () => {
  const shell = src('components/student/PracticeSessionShell.tsx');
  const footer = src('components/student/PracticeStickyFooter.tsx');
  assert.match(footer, /Skip today/);
  assert.match(footer, /Pause card/);
  assert.doesNotMatch(footer, /'Bury'|'Suspend'|Burying…|Suspending…/);
  assert.doesNotMatch(shell, />Bury</);
  assert.doesNotMatch(shell, />Suspend</);
  assert.doesNotMatch(shell, /Burying…|Suspending…/);

  const practiceSessionLib = src('lib/practice-session.mjs');
  assert.match(practiceSessionLib, /Skipped until tomorrow\./);
  assert.match(practiceSessionLib, /Card paused\./);

  const study = src('components/student/StudyFlow.tsx');
  assert.doesNotMatch(study, /'Bury'|'Suspend'|Burying…|Suspending…/);
  assert.match(study, /deferPracticeItem\(/);
  assert.match(study, /announcePolite/);

  const quiz = src('components/student/QuizFlow.tsx');
  assert.match(quiz, /deferPracticeItem\(/);
  assert.match(quiz, /announcePolite/);

  const banner = src('components/student/SessionActionBanner.tsx');
  assert.match(banner, /href="\/settings\/paused"/);
  assert.match(banner, /Paused cards/);
  assert.match(banner, /aria-label="Dismiss notification"/);

  const pausedList = src('components/student/SuspendedItemsList.tsx');
  assert.match(pausedList, />\s*Resume\s*</);
  assert.doesNotMatch(pausedList, /Un-suspend|suspend a question/i);

  const pausedPage = src('app/(student)/settings/paused/page.tsx');
  assert.match(pausedPage, /Paused cards/);
  assert.doesNotMatch(pausedPage, /Suspended questions|un-suspend/i);
});

test('RootLayout hydrates theme and text-size cookies without FOUC and practice/mock headers expose ReadingControlsButton', () => {
  const layout = src('app/layout.tsx');
  assert.match(layout, /THEME_COOKIE/);
  assert.match(layout, /TEXT_SIZE_COOKIE/);
  assert.match(layout, /data-theme=\{theme === 'system' \? undefined : theme\}/);
  assert.match(layout, /data-text-size=\{textSize\}/);

  const globals = src('app/globals.css');
  assert.match(globals, /--reading-scale:\s*1;/);
  assert.match(globals, /--text-meta-scaled:\s*calc\(var\(--text-meta\)\s*\*\s*var\(--reading-scale,\s*1\)\);/);
  assert.match(globals, /--text-sm-scaled:\s*calc\(var\(--text-sm\)\s*\*\s*var\(--reading-scale,\s*1\)\);/);
  assert.match(globals, /--text-body-scaled:\s*calc\(var\(--text-body\)\s*\*\s*var\(--reading-scale,\s*1\)\);/);
  assert.match(globals, /--text-base-scaled:\s*calc\(var\(--text-base\)\s*\*\s*var\(--reading-scale,\s*1\)\);/);
  assert.match(globals, /--text-option-scaled:\s*calc\(var\(--text-option\)\s*\*\s*var\(--reading-scale,\s*1\)\);/);
  assert.match(globals, /--text-stem-scaled:\s*calc\(var\(--text-stem\)\s*\*\s*var\(--reading-scale,\s*1\)\);/);
  assert.match(globals, /--text-core-scaled:\s*calc\(var\(--text-core\)\s*\*\s*var\(--reading-scale,\s*1\)\);/);
  assert.match(globals, /--text-trap-label-scaled:\s*calc\(var\(--text-trap-label\)\s*\*\s*var\(--reading-scale,\s*1\)\);/);
  assert.match(globals, /\[data-text-size="s"\]\s*\{\s*--reading-scale:\s*0\.9;/);
  assert.match(globals, /\[data-text-size="l"\]\s*\{\s*--reading-scale:\s*1\.15;/);
  assert.match(globals, /\.student-stem\s*\{[^}]*font-size:\s*var\(--text-stem-scaled\)/);
  assert.match(globals, /\.ui-option\s*\{[^}]*font-size:\s*var\(--text-option-scaled\)/);
  assert.match(globals, /\.mp-note-panel__input\s*\{[^}]*font-size:\s*var\(--text-body-scaled\)/);
  assert.match(globals, /\.mp-note-preview__text\s*\{[^}]*font-size:\s*var\(--text-body-scaled\)/);
  assert.match(globals, /\.student-core\s*\{[^}]*font-size:\s*var\(--text-core-scaled\)/);
  assert.match(globals, /\.student-trap\s*\{[^}]*font-size:\s*var\(--text-base-scaled\)/);
  assert.match(globals, /\.student-trap__label\s*\{[^}]*font-size:\s*var\(--text-trap-label-scaled\)/);
  assert.match(globals, /\.strip__traps p\s*\{[^}]*font-size:\s*var\(--text-sm-scaled\)/);
  assert.match(globals, /\.strip__traps ul\s*\{[^}]*font-size:\s*var\(--text-sm-scaled\)/);
  assert.match(globals, /\.mp-contrast-table\s*\{[^}]*font-size:\s*var\(--text-sm-scaled\)/);
  assert.match(globals, /\.mp-contrast-tell\s*\{[^}]*font-size:\s*var\(--text-base-scaled\)/);
  assert.match(globals, /\.mp-contrast-tell__body\s*\{[^}]*font-size:\s*var\(--text-base-scaled\)/);

  const qCss = src('app/styles/redesign-question.css');
  assert.match(qCss, /\.q2-stem\s*\{[^}]*font-size:\s*var\(--text-stem-scaled\)/);
  assert.match(qCss, /\.q2-option__text\s*\{[^}]*font-size:\s*var\(--text-option-scaled\)/);
  assert.match(qCss, /\.q2-why\s*\{[^}]*font-size:\s*var\(--text-body-scaled\)/);
  assert.match(qCss, /\.q2-why\s*\{[^}]*max-width:\s*65ch/);
  assert.match(qCss, /\.et-lab-row\s*\{[^}]*font-size:\s*var\(--text-sm-scaled\)/);
  assert.match(qCss, /\.et-lab-row__unit\s*\{[^}]*font-size:\s*var\(--text-meta-scaled\)/);

  const sCss = src('app/styles/redesign-screens.css');
  assert.match(sCss, /\.rd-saved-row__stem\s*\{[^}]*font-size:\s*var\(--text-base-scaled\)/);
  assert.match(sCss, /\.rd-contrast-card__tell\s*\{[^}]*font-size:\s*var\(--text-sm-scaled\)/);

  const kitLab = src('app/kit/KitLab.tsx');
  assert.match(kitLab, /data-text-size=\{textSize\}/);
  assert.match(kitLab, /aria-label="Reading text size"/);

  const settingsForm = src('components/student/SettingsForm.tsx');
  assert.match(settingsForm, /useSyncExternalStore\(\s*subscribeReadingPrefs,\s*readThemePref,/);
  assert.match(settingsForm, /useSyncExternalStore\(\s*subscribeReadingPrefs,\s*readTextSizePref,/);
  assert.match(settingsForm, /theme:\s*readThemePref\(\)/);
  assert.match(settingsForm, /textSize:\s*readTextSizePref\(\)/);

  assert.match(src('components/student/FocusHeader.tsx'), /<ReadingControlsButton/);
  assert.match(src('components/student/MockExamRunner.tsx'), /<ReadingControlsButton/);
  assert.match(src('components/student/ProfileScope.tsx'), /APPEARANCE_KEYS/);
  assert.match(src('components/student/shortcut-guards.ts'), /data-reading-popover="true"/);
  assert.match(src('components/student/usePracticeSession.ts'), /isReadingPopoverFocused\(/);
  assert.match(src('components/student/useReviewShortcuts.ts'), /isReadingPopoverFocused\(/);
  assert.match(src('components/student/MockReviewClient.tsx'), /hasOpenModal\(/);
});
