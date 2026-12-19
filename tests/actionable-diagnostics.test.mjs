import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {missReasonHref, practiceHref, subjectPracticeHref} from '../lib/bank-links.ts';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('subjectPracticeHref builds targeted custom or fallback subject drill links', () => {
  assert.equal(
    subjectPracticeHref('Physiology', {hasWrong: true, hasDue: true}),
    '/bank/practice?custom=1&subjects=Physiology&sources=wrong%2Cdue_week',
  );
  assert.equal(
    subjectPracticeHref('Pathology', {hasWrong: true, hasDue: false}),
    '/bank/practice?custom=1&subjects=Pathology&sources=wrong',
  );
  assert.equal(
    subjectPracticeHref('Anatomy', {hasWrong: false, hasDue: true}),
    '/bank/practice?custom=1&subjects=Anatomy&sources=due_week',
  );
  assert.equal(
    subjectPracticeHref('Medicine', {confidentMissOnly: true}),
    '/bank/practice?custom=1&subjects=Medicine&sources=confident_miss',
  );
  assert.equal(
    subjectPracticeHref('Obstetrics & Gynaecology', {hasWrong: false, hasDue: false}),
    '/bank/practice?subject=Obstetrics+%26+Gynaecology&filter=all',
  );
  assert.equal(
    practiceHref({subject: 'Pathology', concept: 'c-123'}, 'all'),
    '/bank/practice?subject=Pathology&concept=c-123&filter=all',
  );
});

test('missReasonHref routes Mixed it up to /contrast and other reasons to mistake drills', () => {
  assert.equal(missReasonHref('mixed_up'), '/contrast');
  assert.equal(missReasonHref('trap'), '/bank/practice?custom=1&sources=confident_miss,wrong');
  assert.equal(missReasonHref('didnt_know'), '/bank/practice?custom=1&sources=wrong');
  assert.equal(missReasonHref('misread'), '/bank/practice?custom=1&sources=wrong');
});

test('Mark sheet tiles, subject rows, readiness, calibration, and miss reasons are actionable and guard zero counts', () => {
  const progressView = src('components/student/ProgressView.tsx');
  assert.match(progressView, /blindCount > 0 \?/);
  assert.match(progressView, /href="\/blind"/);
  assert.match(progressView, /Redo misses/);
  assert.match(progressView, /progress\.dueToday > 0 \?/);
  assert.match(progressView, /href="\/practice"/);
  assert.match(progressView, /Start due set/);
  assert.match(progressView, /subjectPracticeHref\(s\.subject/);
  assert.match(progressView, /missReasonHref\(r\.key\)/);
  assert.match(progressView, /Browse look-alikes/);
  assert.match(progressView, /href="\/contrast" className="ms2-link-row"/);

  const progressTabs = src('components/student/ProgressTabs.tsx');
  assert.match(progressTabs, /subjectPracticeHref\(row\.subject/);
  assert.match(progressTabs, /className="student-row student-row--link"/);

  const calib = src('components/student/CalibrationCoach.tsx');
  assert.match(calib, /subjectPracticeHref\(item\.subject, \{ confidentMissOnly: true \}\)/);
  assert.match(calib, /className="student-item student-item--link calib-subject"/);
});

test('QuizFlow summaries link trapped concepts, contrast cards, and baseline Subjects to watch', () => {
  const quiz = src('components/student/QuizFlow.tsx');
  assert.match(quiz, /function TrappedConceptsNote/);
  assert.match(quiz, /practiceHref\(\{subject: t\.subject, concept: t\.conceptId\}, 'all'\)/);
  assert.match(quiz, /href=\{`\/contrast\/\$\{card\.cardId\}`\}/);
  assert.match(quiz, /href="\/contrast" className="student-link">Browse look-alikes/);
  assert.match(quiz, /subjectPracticeHref\(s\.subject, \{hasWrong: s\.correct < s\.answered\}\)/);
});

test('Mock reports persist Where the marks went on /mock/review/[session] with actionable drill links', () => {
  const reviewPage = src('app/(student)/mock/review/[session]/page.tsx');
  assert.match(reviewPage, /mockResult\(session\)/);
  assert.match(reviewPage, /mockReview\(session\)/);
  assert.match(reviewPage, /<MockBreakdown result=\{result\}/);

  const breakdown = src('components/student/MockBreakdown.tsx');
  assert.match(breakdown, /Where the marks went/);
  assert.match(breakdown, /practiceHref\(\{subject: t\.subject, concept: t\.conceptId\}, 'all'\)/);
  assert.match(breakdown, /subjectPracticeHref\(s\.subject, \{hasWrong: s\.wrong > 0\}\)/);

  const mockFlow = src('components/student/ServerMockFlow.tsx');
  assert.match(mockFlow, /<MockBreakdown result=\{result\} showReviewLink \/>/);
  assert.match(mockFlow, /href=\{`\/mock\/review\/\$\{m\.sessionId\}`\}/);
  assert.doesNotMatch(mockFlow, /\{m\.wrong > 0 \?\s*\(\s*<LinkButton href=\{`\/mock\/review/);
});

test('/contrast index route is backed by listReleasedContrasts with subject filtering and links from Questions', () => {
  const contrastPage = src('app/(student)/contrast/page.tsx');
  assert.match(contrastPage, /requireStudent\(\)/);
  assert.match(contrastPage, /listReleasedContrasts\(\)/);
  assert.match(contrastPage, /<ContrastIndex cards=\{cards\} \/>/);

  const contrastIndex = src('components/student/ContrastIndex.tsx');
  assert.match(contrastIndex, /Filter look-alike pairs by subject/);
  assert.match(contrastIndex, /href=\{`\/contrast\/\$\{card\.cardId\}`\}/);
  assert.match(contrastIndex, /href=\{`\/contrast\/\$\{card\.cardId\}\?practice=1`\}/);

  const bankPage = src('app/(student)/bank/page.tsx');
  assert.match(bankPage, /href="\/contrast" className="rd-link">Look-alikes/);
});
