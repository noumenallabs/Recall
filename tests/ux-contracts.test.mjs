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

test('the timed mock is not offered until it is graded on the server', () => {
  assert.doesNotMatch(src('components/student/Today.tsx'), /href="\/mock"/);
  assert.doesNotMatch(src('app/(student)/mock/page.tsx'), /MockExamFlow|bankSet/);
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
