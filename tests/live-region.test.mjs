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
  assert.match(uiIndex, /export \{useAnnouncer\} from '\.\/LiveRegion'/);

  const rootLayout = src('app/layout.tsx');
  assert.match(rootLayout, /LiveRegionProvider/);
  assert.match(rootLayout, /<LiveRegionProvider>[\s\S]*<\/LiveRegionProvider>/);

  const studentLayout = src('app/(student)/layout.tsx');
  assert.doesNotMatch(studentLayout, /LiveRegionProvider/);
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

test('MockExamRunner keeps timers aria-live="off" and announces 5m, 1m, and expiry milestones', () => {
  for (const file of ['components/student/MockExamRunner.tsx']) {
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
  assert.match(bank, /Searching questions…/);
  assert.match(bank, /Could not search questions\./);
  assert.match(bank, /No subjects, concepts, or questions match/);

  const palette = src('components/ui/Palette.tsx');
  assert.match(palette, /useAnnouncer/);
  assert.match(palette, /announcePolite\('No questions match this filter\.'\)/);
  assert.match(palette, /announcePolite\(`Showing \$\{count\}/);
  assert.match(palette, /'not-visited':\s*'not visited'/);
  assert.match(palette, /'not-answered':\s*'not answered'/);
  assert.match(palette, /'answered-marked':\s*'answered and marked'/);
});

test('ReconnectSyncSummary preserves region landmark, wires aria-controls, and usePracticeSession announces sync outcomes via useAnnouncer', () => {
  const syncSummary = src('components/student/ReconnectSyncSummary.tsx');
  assert.match(syncSummary, /import \{[^}]*\buseId\b[^}]*\} from 'react'/);

  assert.match(syncSummary, /<section className="mp-sync-summary" aria-label="Reconnect sync summary">/);
  assert.doesNotMatch(syncSummary, /role="status"/);
  assert.doesNotMatch(syncSummary, /aria-live=/);
  assert.match(syncSummary, /const listId = useId\(\);/);
  assert.match(syncSummary, /aria-expanded=\{expanded\}/);
  assert.match(syncSummary, /aria-controls=\{listId\}/);
  assert.match(syncSummary, /<ul id=\{listId\} className="mp-sync-summary__list">/);

  const sessionHook = src('components/student/usePracticeSession.ts');
  assert.match(sessionHook, /import \{[^}]*\buseAnnouncer\b[^}]*\} from '\.\.\/ui\/LiveRegion'/);
  assert.match(sessionHook, /const \{[^}]*\bannouncePolite\b[^}]*\} = useAnnouncer\(\);/);
  assert.match(sessionHook, /formatReconnectSyncAnnouncement/);
  assert.match(sessionHook, /announcePolite\(announcement\)/);
  assert.match(sessionHook, /\}, \[announcePolite, preview\]\);/);
});

test('GuestUpgradeForm uses TextField with error linkage and announces via useAnnouncer without role="status"', () => {
  const form = src('components/student/GuestUpgradeForm.tsx');
  assert.match(form, /TextField/);
  assert.match(form, /useAnnouncer/);
  assert.match(form, /id="upgrade-email"/);
  assert.match(form, /id="upgrade-token"/);
  assert.match(form, /error=\{emailError\}/);
  assert.match(form, /error=\{tokenError\}/);
  assert.match(form, /announceAssertive/);
  assert.match(form, /announcePolite/);
  assert.doesNotMatch(form, /role="status"/);
});

test('BulkImportReview uses SelectField for unmatched rows and assertive/coalesced announcements without role="status" footer errors', () => {
  const bulk = src('components/student/BulkImportReview.tsx');
  assert.match(bulk, /SelectField/);
  assert.match(bulk, /useAnnouncer/);
  assert.match(bulk, /error=\{needsSubject \?/);
  assert.match(bulk, /announceAssertive/);
  assert.match(bulk, /announcePolite/);
  assert.doesNotMatch(bulk, /className="ui-small student-error"[^>]*role="status"/);
});

test('BankHub announces Saved loading, load-more, unsave, and Contrast filters with post-removal focus handoff', () => {
  const savedTab = src('components/student/BankSavedTab.tsx');
  assert.match(savedTab, /useAnnouncer/);
  assert.match(savedTab, /announcePolite\('Loading saved questions…'\)/);
  assert.match(savedTab, /announcePolite\('Loading more saved questions…'\)/);
  assert.match(savedTab, /pendingSavedFocusRef/);

  const contrastTab = src('components/student/BankContrastTab.tsx');
  assert.match(contrastTab, /useAnnouncer/);
  assert.match(contrastTab, /contrastAnnounceModeRef/);
  assert.match(contrastTab, /300/);
});

test('MockReviewClient announces filter changes politely while skipping initial mount', () => {
  const review = src('components/student/MockReviewClient.tsx');
  assert.match(review, /useAnnouncer/);
  assert.match(review, /hasInteractedRef/);
  assert.match(review, /announcePolite\('No questions match this filter\.'\)/);
  assert.match(review, /announcePolite\(`Showing \$\{visible\.length\}/);
});

test('SuspendedItemsList names each Resume button, announces restoration politely, and hands off focus', () => {
  const list = src('components/student/SuspendedItemsList.tsx');
  assert.match(list, /useAnnouncer/);
  assert.match(list, /aria-label=\{`Resume \$\{item\.title\}`\}/);
  assert.match(list, /announcePolite\(/);
  assert.match(list, /pendingFocusRef/);
  // Existing visible role="alert" handles error without double-announcing via announceAssertive.
  assert.doesNotMatch(list, /announceAssertive/);
});

test('SupportCenter announces FAQ search counts via useAnnouncer, supports collapsing during search, and uses a named section landmark', () => {
  const support = src('components/student/SupportCenter.tsx');
  assert.match(support, /useAnnouncer/);
  assert.match(support, /hasSearchedRef/);
  assert.match(support, /announceModeRef/);
  assert.match(support, /announcePolite\(message,\s*debounceMs\)/);
  assert.match(support, /300/);
  assert.doesNotMatch(support, /className="support-faq-empty"[^>]*role="status"/);

  // Accordion must allow collapsing during active search instead of forcing expanded=true.
  assert.match(support, /collapsedDuringSearch/);
  assert.doesNotMatch(support, /query\.trim\(\)\.length > 0 \|\| openIds\.has/);

  // Bug report container must be a named section landmark linked to its heading.
  assert.doesNotMatch(support, /<div[^>]*aria-label="Report a bug"/);
  assert.match(support, /<section aria-labelledby="support-report-bug-heading" className="support-aside">/);
  assert.match(support, /<h2 id="support-report-bug-heading" className="support-card__title">Report a bug<\/h2>/);
});
