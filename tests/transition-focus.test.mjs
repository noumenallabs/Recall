import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const TARGET_FILES = [
  'components/ui/useTransitionFocus.ts',
  'components/ui/Sheet.tsx',
  'components/student/QuestionView.tsx',
  'components/student/QuizFlow.tsx',
  'components/student/StudyFlow.tsx',
  'components/student/HuntFlow.tsx',
  'components/student/MockExamFlow.tsx',
  'components/student/ServerMockFlow.tsx',
  'app/access.tsx',
];

test('useTransitionFocus is defined and exported from components/ui/index.ts with skipInitial default', () => {
  const hook = src('components/ui/useTransitionFocus.ts');
  assert.match(hook, /export function useTransitionFocus/);
  assert.match(hook, /skipInitial = true/);
  assert.match(hook, /preventScroll = false/);
  const uiIndex = src('components/ui/index.ts');
  assert.match(uiIndex, /export \{useTransitionFocus\} from '\.\/useTransitionFocus'/);
});

test('no positive tabIndex values exist in transition-focus components (W3C Failure F44)', () => {
  for (const file of TARGET_FILES) {
    assert.doesNotMatch(src(file), /tabIndex=\{\s*[1-9]\d*\s*\}/, file);
    assert.doesNotMatch(src(file), /tabIndex="[1-9]\d*"/, file);
  }
});

test('Sheet records document.activeElement before showModal and restores focus on close', () => {
  const sheet = src('components/ui/Sheet.tsx');
  assert.match(sheet, /document\.activeElement instanceof HTMLElement/);
  assert.match(sheet, /opener\.isConnected/);
  assert.match(sheet, /opener\.focus\(\)/);
});

test('QuizFlow renders Sources and Report in modal Sheets and QuestionView removes reverse-DOM .q2-meta-panel', () => {
  const quiz = src('components/student/QuizFlow.tsx');
  assert.match(quiz, /aria-haspopup="dialog"/);
  assert.match(quiz, /<Sheet open=\{sourcesOpen\} onClose=\{\(\) => setSourcesOpen\(false\)\} title="Review and sources">/);
  assert.match(quiz, /<Sheet open=\{reportOpen\} onClose=\{\(\) => setReportOpen\(false\)\} title="Report question issue">/);
  assert.match(quiz, /if \(finished \|\| checkpointOpen \|\| sourcesOpen \|\| reportOpen\) return;/);
  assert.match(quiz, /if \(target\?\.closest\('dialog'\)\) return;/);
  assert.doesNotMatch(quiz, /querySelector<HTMLElement>\('\.student-reveal__verdict'\)/);

  const qv = src('components/student/QuestionView.tsx');
  assert.doesNotMatch(qv, /q2-meta-panel/);
  assert.match(qv, /useTransitionFocus\(verdictRef, reveal, \{enabled: Boolean\(reveal\), preventScroll: true\}\)/);
});

test('StudyFlow, HuntFlow, MockExamFlow, ServerMockFlow, and Access wire useTransitionFocus', () => {
  const study = src('components/student/StudyFlow.tsx');
  assert.match(study, /useTransitionFocus\(headingRef,/);
  assert.match(study, /useTransitionFocus\(stem,/);
  assert.match(study, /<h1 className="student-h1" tabIndex=\{-1\} ref=\{headingRef\}>Clear\. Nothing left for today\.<\/h1>/);

  const hunt = src('components/student/HuntFlow.tsx');
  assert.match(hunt, /useTransitionFocus\(headingRef, phase,/);
  assert.match(hunt, /useTransitionFocus\(stem, `\$\{phase\}:\$\{index\}`/);

  const mock = src('components/student/MockExamFlow.tsx');
  assert.match(mock, /<h2[\s\S]*?ref=\{stemRef\}[\s\S]*?tabIndex=\{-1\}/);
  assert.match(mock, /useTransitionFocus\(confirmActionRef, confirmSubmit/);
  assert.match(mock, /useTransitionFocus\(headingRef, phase/);

  const serverMock = src('components/student/ServerMockFlow.tsx');
  assert.match(serverMock, /<h2 className="student-stem" tabIndex=\{-1\} ref=\{stemRef\}>/);
  assert.match(serverMock, /useTransitionFocus\(confirmActionRef, confirmSubmit/);
  assert.match(serverMock, /useTransitionFocus\(headingRef, phase/);

  const access = src('app/access.tsx');
  assert.match(access, /useTransitionFocus\(emailRef,\s*state\.step/);
  assert.match(access, /useTransitionFocus\(tokenRef,\s*state\.step/);
});
