// Source-level guards for WCAG 2.2 Level A inline validation and semantic ARIA fixes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('Field.tsx supports required indicator, aria-required, and TextareaField', () => {
  const field = src('components/ui/Field.tsx');
  assert.match(field, /required\?: boolean/);
  assert.match(field, /ui-field__req/);
  assert.match(field, /aria-required=\{required \|\| undefined\}/);
  assert.match(field, /export function TextareaField/);
  assert.match(src('components/ui/index.ts'), /TextareaField/);
});

test('LogFlow Step 1 enables submit-on-click validation with required cues and auto-expansion', () => {
  const log = src('components/student/LogFlow.tsx');
  assert.doesNotMatch(log, /disabled=\{!detailsValid \|\| !ready\}/);
  assert.match(log, /disabled=\{!ready\} loading=\{busy\}/);
  assert.match(log, /(?:role="radiogroup"|<RadioGroup)[\s\S]*aria-required="true"/);
  assert.match(log, /id="log-test-name"[\s\S]*label="Test name"[\s\S]*required/);
  assert.match(log, /id="log-platform-name"[\s\S]*label="Platform name"[\s\S]*required/);
  assert.match(log, /id="log-taken-on"[\s\S]*label="Date taken"[\s\S]*required/);
  assert.match(log, /if \(nextErrors\.takenOn \|\| nextErrors\.nextOn\) setDateOpen\(true\)/);
  assert.match(log, /if \(nextErrors\.answered \|\| nextErrors\.flagged\) setScoreOpen\(true\)/);
});

test('ReviewDesk enables submit-on-click validation, uses TextareaField, and removes generic aria-label', () => {
  const desk = src('app/review-desk.tsx');
  assert.match(desk, /import \{TextareaField\} from '\.\.\/components\/ui\/Field'/);
  assert.match(desk, /<TextareaField id="reason"[\s\S]*required/);
  assert.doesNotMatch(desk, /disabled=\{pending\|\|!reason\.trim\(\)/);
  assert.doesNotMatch(desk, /<span className="timer" aria-label=/);
  assert.match(desk, /<span className="sr-only">Elapsed review time: <\/span>/);
  assert.match(desk, /id="checklist-hint"/);
  assert.match(desk, /id="checklist-error"/);
});

test('prohibited aria-label attributes are removed from generic divs and spans', () => {
  const shareBar = src('components/ui/ShareBar.tsx');
  assert.match(shareBar, /role="meter"/);
  assert.match(shareBar, /aria-valuemin=\{0\}/);
  assert.match(shareBar, /aria-valuemax=\{100\}/);
  assert.match(shareBar, /aria-valuenow=\{clamped\}/);
  assert.match(shareBar, /mp-sharebar__pct ui-num" aria-hidden="true"/);

  const qv = src('components/student/QuestionView.tsx');
  assert.doesNotMatch(qv, /<div className="q2-why-list" aria-label="Explanation">/);
  assert.match(qv, /<section className="q2-why-list" aria-label="Explanation">/);

  const pv = src('components/student/ProgressView.tsx');
  assert.doesNotMatch(pv, /<div className="ms2-tile" aria-label=/);
  assert.match(pv, /<span aria-hidden="true">–<\/span>/);
  assert.match(pv, /<span className="sr-only">No total yet<\/span>/);

  const charts = src('components/svg/Charts.tsx');
  const scoreMarkStart = charts.indexOf('export function ExaminerScoreMark');
  assert.notEqual(scoreMarkStart, -1);
  const nextExport = charts.indexOf('\nexport function ', scoreMarkStart + 1);
  const scoreMarkFn = charts.slice(scoreMarkStart, nextExport === -1 ? charts.length : nextExport);
  assert.doesNotMatch(scoreMarkFn, /aria-label=/);
  assert.match(scoreMarkFn, /<span className="sr-only">Score \{score\} out of \{total\}<\/span>/);
});

test('ServerMockFlow and MockExamFlow expose h1 headings and accessible urgent timer', () => {
  const serverMock = src('components/student/ServerMockFlow.tsx');
  assert.match(serverMock, /<h1 className="ui-small ui-num mp-mock-bar__title">/);
  assert.match(serverMock, /role="timer"/);
  assert.match(serverMock, /aria-live="off"/);
  assert.match(serverMock, /<span className="sr-only">Time remaining: <\/span>/);
  assert.match(serverMock, /Low time/);
  assert.match(serverMock, /role="status"/);

  const mockExam = src('components/student/MockExamFlow.tsx');
  assert.match(mockExam, /<h1 style=\{\{ margin: 0, fontSize: 'inherit', lineHeight: 'inherit', fontWeight: 700 \}\}>/);
});

test('Timeline exposes aria-current="step" and sr-only step states', () => {
  const timeline = src('components/ui/Timeline.tsx');
  assert.match(timeline, /aria-current=\{step\.state === 'current' \? 'step' : undefined\}/);
  assert.match(timeline, /done: 'Completed'/);
  assert.match(timeline, /current: 'Current step'/);
  assert.match(timeline, /pending: 'Pending'/);
  assert.match(timeline, /<span className="sr-only">\{STATE_LABEL\[step\.state\]\}: <\/span>/);
});
