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
});

test('LogFlow Step 1 enables submit-on-click validation with required cues and auto-expansion', () => {
  const log = src('components/student/LogFlow.tsx');
  assert.doesNotMatch(log, /disabled=\{!detailsValid \|\| !ready\}/);
  assert.match(log, /disabled=\{!ready\} loading=\{busy\}/);
  assert.match(log, /<RadioGroup[\s\S]*?aria-required[\s>]/);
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

test('ServerMockFlow exposes h1 heading and accessible urgent timer', () => {
  const serverMock = src('components/student/ServerMockFlow.tsx');
  assert.match(serverMock, /<h1 className="ui-small ui-num mp-mock-bar__title">/);
  assert.match(serverMock, /role="timer"/);
  assert.match(serverMock, /aria-live="off"/);
  assert.match(serverMock, /<span className="sr-only">Time remaining: <\/span>/);
  assert.match(serverMock, /Low time/);
  assert.match(serverMock, /role="status"/);
});

test('Timeline exposes aria-current="step" and sr-only step states', () => {
  const timeline = src('components/ui/Timeline.tsx');
  assert.match(timeline, /aria-current=\{step\.state === 'current' \? 'step' : undefined\}/);
  assert.match(timeline, /done: 'Completed'/);
  assert.match(timeline, /current: 'Current step'/);
  assert.match(timeline, /pending: 'Pending'/);
  assert.match(timeline, /<span className="sr-only">\{STATE_LABEL\[step\.state\]\}: <\/span>/);
});

test('Field.tsx exports useFieldIds, merges caller aria-describedby, and announces errors with role="alert"', () => {
  const field = src('components/ui/Field.tsx');
  const uiIndex = src('components/ui/index.ts');
  assert.match(field, /export type FieldIds =/);
  assert.match(field, /export function useFieldIds\(/);
  assert.match(field, /extraDescribedBy\?: string/);
  assert.match(field, /'aria-describedby': ariaDescribedBy/);
  assert.match(field, /useFieldIds\(id, hint, error, ariaDescribedBy\)/);
  assert.match(field, /className="ui-field__error" role="alert"/);
  assert.match(uiIndex, /\buseFieldIds\b/);
  assert.match(uiIndex, /\bFieldIds\b/);
});

test('SettingsForm Spaced Repetition inputs use NumberField, per-field errors, and field hints', () => {
  const settings = src('components/student/SettingsForm.tsx');
  assert.match(settings, /import \{[^}]*\bNumberField\b[^}]*\} from '\.\.\/ui\/Field'/);
  assert.doesNotMatch(settings, /\bsrError\b/);
  assert.doesNotMatch(settings, /\bsetSrError\b/);
  assert.match(settings, /id="sr-caps-hint"/);
  assert.match(
    settings,
    /<NumberField[\s\S]*?id="new-questions-per-day"[\s\S]*?error=\{newCapError\}[\s\S]*?aria-describedby="sr-caps-hint"/,
  );
  assert.match(
    settings,
    /<NumberField[\s\S]*?id="max-reviews-per-day"[\s\S]*?error=\{reviewCapError\}[\s\S]*?aria-describedby="sr-caps-hint"/,
  );
  assert.match(settings, /id="leech-threshold-desc"/);
  assert.match(settings, /id="leech-threshold-unit"/);
  assert.match(
    settings,
    /<NumberField[\s\S]*?id="leech-threshold"[\s\S]*?error=\{leechThresholdError\}[\s\S]*?aria-describedby="leech-threshold-desc leech-threshold-unit"/,
  );
});

test('Access sign-in form uses TextField, noValidate, useAnnouncer, and typed error guidance', () => {
  const access = src('app/access.tsx');
  assert.match(access, /import \{TextField\} from '\.\.\/components\/ui\/Field'/);
  assert.match(access, /import \{useAnnouncer\} from '\.\.\/components\/ui\/LiveRegion'/);
  assert.match(access, /<form className="accessform" action=\{act\} noValidate>/);
  assert.match(access, /<TextField[\s\S]*?id="email"[\s\S]*?label="Invited email"[\s\S]*?required[\s\S]*?error=\{emailError\}/);
  assert.match(
    access,
    /<TextField[\s\S]*?id="token"[\s\S]*?label="Email code"[\s\S]*?hint="6 to 10 digits from your sign-in email\."[\s\S]*?inputMode="numeric"[\s\S]*?autoComplete="one-time-code"[\s\S]*?maxLength=\{10\}[\s\S]*?required[\s\S]*?error=\{tokenError\}/,
  );
  assert.match(access, /announceAssertive\(state\.message\)/);
  assert.match(access, /announcePolite\(state\.message\)/);
  assert.match(access, /formNoValidate/);
  assert.doesNotMatch(access, /role="status"/);

  const actions = src('app/actions.ts');
  assert.match(actions, /type SignInState=\{[^}]*tone\?:'ok'\|'error'/);
  assert.match(actions, /return \{step:'email',tone:'error',message:'Enter your invited email address\.'\}/);
  assert.match(actions, /return \{step:'code',email,tone:'ok',message:'If this address is invited, a code will arrive shortly\.'\}/);
  assert.match(actions, /return \{step,email,tone:'error',message:'Enter the 6 to 10 digit numeric code from your email\.'\}/);
  assert.match(actions, /return \{step,email,tone:'error',message:'That code is invalid or expired\. Try again or request a new code\.'\}/);
});

test('BookmarkTagBar wires inline tag input to its error alert with useFieldIds', () => {
  const tagBar = src('components/student/BookmarkTagBar.tsx');
  assert.match(tagBar, /import \{[^}]*\buseFieldIds\b[^}]*\} from '\.\.\/ui\/Field'/);
  assert.match(tagBar, /const fieldIds = useFieldIds\(undefined, undefined, localError\)/);
  assert.match(
    tagBar,
    /<input[\s\S]*?className="mp-tag-bar__input"[\s\S]*?aria-invalid=\{fieldIds\.invalid \|\| undefined\}[\s\S]*?aria-describedby=\{fieldIds\.describedBy\}/,
  );
  assert.match(
    tagBar,
    /<p id=\{localError \? fieldIds\.errorId : undefined\} className="mp-tag-bar__error" role="alert">/,
  );
});

test('ManageTagsSheet tracks error source and wires create and rename inputs with useFieldIds', () => {
  const sheet = src('components/student/ManageTagsSheet.tsx');
  assert.match(sheet, /import \{[^}]*\buseFieldIds\b[^}]*\} from '\.\.\/ui\/Field'/);
  assert.match(sheet, /source: 'create' \| 'rename' \| 'delete'/);
  assert.match(sheet, /const createFieldIds = useFieldIds\(undefined, undefined, createError\)/);
  assert.match(sheet, /const renameFieldIds = useFieldIds\(undefined, undefined, renameError\)/);
  assert.match(
    sheet,
    /<input[\s\S]*?aria-label="New custom tag name"[\s\S]*?aria-invalid=\{createFieldIds\.invalid \|\| undefined\}[\s\S]*?aria-describedby=\{createFieldIds\.describedBy\}/,
  );
  assert.match(
    sheet,
    /<input[\s\S]*?aria-label=\{`Rename \$\{tag\.label\}`\}[\s\S]*?aria-invalid=\{renameFieldIds\.invalid \|\| undefined\}[\s\S]*?aria-describedby=\{renameFieldIds\.describedBy\}/,
  );
  assert.match(sheet, /<p id=\{alertErrorId\} className="rd-manage-tags__error" role="alert">/);
});
