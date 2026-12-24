// Contract tests for the shared LiveRegionProvider, useAnnouncer hook,
// and WCAG 2.2 4.1.3 / 4.1.2 fixes across student and UI components.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('LiveRegion exports LiveRegionProvider and useAnnouncer with polite and assertive channels', () => {
  const live = src('components/ui/LiveRegion.tsx');
  assert.match(live, /'use client'/);
  assert.match(live, /export function LiveRegionProvider/);
  assert.match(live, /export function useAnnouncer/);
  assert.match(live, /role="status"/);
  assert.match(live, /aria-live="polite"/);
  assert.match(live, /role="alert"/);
  assert.match(live, /aria-live="assertive"/);
  assert.match(live, /aria-atomic="true"/);
  assert.match(live, /className="sr-only"/);
  assert.match(live, /requestAnimationFrame/);
  assert.match(live, /NOOP_ANNOUNCER/);

  const uiIndex = src('components/ui/index.ts');
  assert.match(uiIndex, /export \{LiveRegionProvider, useAnnouncer\} from '\.\/LiveRegion'/);

  const layout = src('app/(student)/layout.tsx');
  assert.match(layout, /LiveRegionProvider/);
  assert.match(layout, /<LiveRegionProvider>[\s\S]*<\/LiveRegionProvider>/);
});

test('PwaManager never wraps interactive buttons inside role="status" and uses useAnnouncer', () => {
  const pwa = src('components/ui/PwaManager.tsx');
  assert.match(pwa, /useAnnouncer/);
  assert.doesNotMatch(pwa, /role="status"/);
  assert.doesNotMatch(pwa, /aria-live=/);
  assert.match(pwa, /announceAssertive/);
  assert.match(pwa, /announcePolite/);
});

test('SettingsForm keeps h2 heading semantics, places tipsResetNotice outside button, and uses useAnnouncer', () => {
  const settings = src('components/student/SettingsForm.tsx');
  assert.match(settings, /useAnnouncer/);
  assert.doesNotMatch(settings, /id="deleted-heading"[^>]*role="status"/);
  assert.doesNotMatch(settings, /role="status"/);
  assert.match(settings, /announcePolite\('Your study data was deleted\.'\)/);
  assert.match(settings, /<\/button>\s*\{tipsResetNotice \?/);
});

test('QuestionView, QuizFlow, QuestionIssueForm, and LogFlow emit updates via useAnnouncer without conditional live regions', () => {
  const qv = src('components/student/QuestionView.tsx');
  assert.match(qv, /useAnnouncer/);
  assert.doesNotMatch(qv, /role="status"/);
  assert.doesNotMatch(qv, /aria-live=/);
  assert.match(qv, /announcePolite\(verdictAnnouncement\)/);

  const qf = src('components/student/PracticeSessionShell.tsx');
  assert.match(qf, /useAnnouncer/);
  assert.doesNotMatch(qf, /className="q2-miss__note"[^>]*aria-live/);
  assert.match(qf, /announcePolite\('Noted\.'\)/);

  const issue = src('components/student/QuestionIssueForm.tsx');
  assert.match(issue, /useAnnouncer/);
  assert.doesNotMatch(issue, /role="status"/);
  assert.match(issue, /announcePolite/);
  assert.match(issue, /announceAssertive/);

  const log = src('components/student/LogFlow.tsx');
  assert.match(log, /useAnnouncer/);
  assert.doesNotMatch(log, /className="student-notice"[^>]*role="status"/);
  assert.doesNotMatch(log, /className="student-error"[^>]*role="alert"[^>]*style=\{\{marginTop: 12\}\}/);
  assert.match(log, /announcePolite\(restoredNotice\)/);
  assert.match(log, /announceAssertive\(r\.message\)/);
});

test('MockExamFlow and ServerMockFlow keep timers aria-live="off" and announce 5m, 1m, and expiry milestones', () => {
  for (const file of ['components/student/MockExamFlow.tsx', 'components/student/ServerMockFlow.tsx']) {
    const code = src(file);
    assert.match(code, /useAnnouncer/, file);
    assert.match(code, /aria-live="off"/, file);
    assert.match(code, /5 minutes remaining/, file);
    assert.match(code, /1 minute remaining/, file);
    assert.match(code, /Time expired\./, file);
    assert.match(code, /announcePolite/, file);
    assert.match(code, /announceAssertive/, file);
  }
});

test('BankFilterList and Palette announce updated filter counts and empty states via useAnnouncer', () => {
  const bank = src('components/student/BankFilterList.tsx');
  assert.match(bank, /useAnnouncer/);
  assert.match(bank, /announcePolite\(message,\s*debounceMs\)/);
  assert.match(bank, /300/);
  assert.match(bank, /No subjects in this filter yet\./);

  const palette = src('components/ui/Palette.tsx');
  assert.match(palette, /useAnnouncer/);
  assert.match(palette, /announcePolite\('No questions match this filter\.'\)/);
  assert.match(palette, /announcePolite\(`Showing \$\{count\}/);
});

test('ReconnectSyncSummary preserves region landmark, wires aria-controls, and usePracticeSession announces sync outcomes via useAnnouncer', () => {
  const quizFlow = src('components/student/QuizFlow.tsx');
  assert.match(quizFlow, /import \{[^}]*\buseId\b[^}]*\} from 'react'/);
  const startIdx = quizFlow.indexOf('function ReconnectSyncSummary');
  const endIdx = quizFlow.indexOf('function Summary', startIdx);
  assert.ok(startIdx >= 0 && endIdx > startIdx, 'ReconnectSyncSummary should exist in QuizFlow.tsx');
  const syncSummary = quizFlow.slice(startIdx, endIdx);

  assert.match(syncSummary, /<section className="mp-sync-summary" aria-label="Reconnect sync summary">/);
  assert.doesNotMatch(syncSummary, /role="status"/);
  assert.doesNotMatch(syncSummary, /aria-live=/);
  assert.match(syncSummary, /const listId = useId\(\);/);
  assert.match(syncSummary, /aria-expanded=\{expanded\}/);
  assert.match(syncSummary, /aria-controls=\{listId\}/);
  assert.match(syncSummary, /<ul id=\{listId\} className="mp-sync-summary__list">/);

  const sessionHook = src('components/student/usePracticeSession.ts');
  assert.match(sessionHook, /import \{[^}]*\buseAnnouncer\b[^}]*\} from '\.\.\/ui'/);
  assert.match(sessionHook, /const \{announcePolite\} = useAnnouncer\(\);/);
  assert.match(sessionHook, /formatReconnectSyncAnnouncement/);
  assert.match(sessionHook, /announcePolite\(announcement\)/);
  assert.match(sessionHook, /\}, \[announcePolite, preview\]\);/);
});
