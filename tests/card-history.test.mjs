import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  describeSchedulingReason,
  formatAttemptMode,
  formatConfidenceLabel,
  formatHistoryDate,
  formatIntervalDays,
} from '../lib/card-history.mjs';
import {resolveReviewShortcut} from '../lib/review-shortcuts.mjs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('lib/card-history formatting helpers and scheduling reasons', () => {
  assert.equal(formatIntervalDays(1), '1 day');
  assert.equal(formatIntervalDays(6), '6 days');
  assert.equal(formatIntervalDays(null), '—');

  assert.equal(formatHistoryDate('2027-01-04'), 'Jan 4, 2027');
  assert.equal(formatHistoryDate('2026-12-29T09:15:00.000Z'), 'Dec 29, 2026');
  assert.equal(formatHistoryDate(null), '—');

  assert.equal(formatAttemptMode('retest'), 'Study');
  assert.equal(formatAttemptMode('practice'), 'Practice');
  assert.equal(formatAttemptMode('daily'), 'Daily');
  assert.equal(formatAttemptMode('diagnostic'), 'Baseline');
  assert.equal(formatAttemptMode('recheck'), 'Recheck');
  assert.equal(formatAttemptMode('hunt'), 'Hunt');

  assert.equal(formatConfidenceLabel('sure'), 'Sure');
  assert.equal(formatConfidenceLabel('unsure'), 'Unsure');
  assert.equal(formatConfidenceLabel('guess'), 'Guess');
  assert.equal(formatConfidenceLabel(null), '—');

  assert.match(describeSchedulingReason(null, []), /first graded answer/i);

  assert.match(
    describeSchedulingReason(
      {intervalDays: 1, dueOn: '2026-12-30', reps: 0, lapses: 1, lastAt: '2026-12-29T09:00:00Z'},
      [{createdAt: '2026-12-29T09:00:00Z', correct: false, confidence: 'unsure', mode: 'practice'}],
    ),
    /Missed on your last attempt\. Interval reset to 1 day/,
  );

  assert.match(
    describeSchedulingReason(
      {intervalDays: 1, dueOn: '2026-12-30', reps: 0, lapses: 0, lastAt: '2026-12-29T09:00:00Z'},
      [{createdAt: '2026-12-29T09:00:00Z', correct: true, confidence: 'guess', mode: 'daily'}],
    ),
    /Answered correctly as a Guess\. Interval kept at 1 day/,
  );

  assert.match(
    describeSchedulingReason(
      {intervalDays: 3, dueOn: '2027-01-01', reps: 1, lapses: 0, lastAt: '2026-12-29T09:00:00Z'},
      [{createdAt: '2026-12-29T09:00:00Z', correct: true, confidence: 'sure', mode: 'retest'}],
    ),
    /Answered correctly with Sure confidence\. Initial interval set to 3 days\./,
  );

  assert.match(
    describeSchedulingReason(
      {intervalDays: 6, dueOn: '2027-01-04', reps: 4, lapses: 1, lastAt: '2026-12-29T09:00:00Z'},
      [{createdAt: '2026-12-29T09:00:00Z', correct: true, confidence: 'sure', mode: 'retest'}],
    ),
    /Answered correctly with Sure confidence\. Interval extended to 6 days\./,
  );

  assert.match(
    describeSchedulingReason(
      {intervalDays: 180, dueOn: '2027-06-27', reps: 9, lapses: 0, lastAt: '2026-12-29T09:00:00Z'},
      [{createdAt: '2026-12-29T09:00:00Z', correct: true, confidence: 'sure', mode: 'daily'}],
    ),
    /180-day maximum/,
  );
});

test('resolveReviewShortcut supports P in read phase while respecting shift and shortcutsEnabled', () => {
  assert.deepEqual(resolveReviewShortcut({key: 'p'}, {phase: 'read', optionCount: 4, hasSelection: false}), {type: 'prev'});
  assert.equal(resolveReviewShortcut({key: 'P', shiftKey: true}, {phase: 'read', optionCount: 4, hasSelection: false}), null);
  assert.equal(resolveReviewShortcut({key: 'p'}, {phase: 'read', optionCount: 4, hasSelection: false, shortcutsEnabled: false}), null);
});

test('StudyFlow, PracticeStickyFooter, PracticeSessionShell, and usePracticeSession wire in-session navigation and Scheduling & history', () => {
  const study = src('components/student/StudyFlow.tsx');
  assert.match(study, /type StudySessionEntry/);
  assert.match(study, /type AnsweredSnapshot/);
  assert.match(study, /type DraftSnapshot/);
  assert.match(study, /function goToIndex\(targetIndex: number\)/);
  assert.match(study, /latestAnsweredSlotId/);
  assert.match(study, /canPrev=\{canPrev\}/);
  assert.match(study, /onPrev=\{\(\) => goToIndex\(index - 1\)\}/);
  assert.match(study, /onSelectQuestion=\{goToIndex\}/);
  assert.match(study, /navigableCount=\{entries\.length\}/);
  assert.match(study, /segmentStates=\{segmentStates\}/);

  const footer = src('components/student/PracticeStickyFooter.tsx');
  assert.match(footer, /export type PracticeMorePanel = 'note' \| 'sources' \| 'report' \| 'history'/);
  assert.match(footer, /history:\s*'Scheduling & history'/);
  assert.match(footer, /Scheduling &amp; history/);
  assert.match(footer, /historyPanel\?: ReactNode/);

  const shell = src('components/student/PracticeSessionShell.tsx');
  assert.match(shell, /loadCardHistoryPanel/);
  assert.match(shell, /historyOpen=\{historyOpen\}/);
  assert.match(shell, /onToggleHistory=\{onToggleHistory\}/);
  assert.match(shell, /historyPanel=\{historyPanel\}/);

  const hook = src('components/student/usePracticeSession.ts');
  assert.match(hook, /const \[historyOpen, setHistoryOpen\] = useState\(false\)/);
  assert.match(hook, /const toggleHistory = useCallback/);
  assert.match(hook, /onToggleHistory: toggleHistory/);
});

test('traps.card_history enforces student-only actor scoping, returns schedule and up to 10 attempts, and reflects undo', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  for (const file of (await readdir('postgres/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }

  const as = (who, role, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: who})]);
      return tx.query(sql, args);
    });
  const call = async (who, expr, args = []) => (await as(who, 'recall_web', `select ${expr} as r`, args)).rows[0].r;
  const newId = async (role) => {
    const id = crypto.randomUUID();
    await db.query('insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())', [id, role]);
    return id;
  };

  const concept = {conceptId: 'PHA-loop-oto', subject: 'Pharmacology', title: 'Loop diuretic ototoxicity', aliases: []};
  const agent = await newId('agent_service');
  const reviewers = [await newId('reviewer'), await newId('reviewer')];
  const lead = await newId('lead_reviewer');
  const studentA = await newId('student');
  const studentB = await newId('student');

  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify([concept])]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', [
    'card-history-fixture',
    JSON.stringify([
      {
        kind: 'question',
        tier: 'C',
        body: {
          itemId: 'PHA-loop-oto-q1',
          conceptId: concept.conceptId,
          title: concept.title,
          stem: 'A 64-year-old man develops tinnitus after high-dose furosemide. Mechanism?',
          options: [0, 1, 2, 3].map((i) => ({text: `Option ${i}`, rationale: `Rationale ${i}`})),
          answerIndex: 1,
          anchors: [],
        },
      },
    ]),
  ]);

  const versions = (await db.query('select version_id from gate.draft_packet_entries')).rows.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of reviewers) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Reviewed']);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [versions]);

  const q = (await db.query("select item_id, version_id from traps.published where kind = 'question'")).rows[0];

  // Non-student roles are denied
  await assert.rejects(call(reviewers[0], 'traps.card_history($1::uuid)', [q.item_id]), {code: '42501'});
  await assert.rejects(call(lead, 'traps.card_history($1::uuid)', [q.item_id]), {code: '42501'});
  await assert.rejects(call(studentA, 'traps.card_history($1::uuid)', [null]), {code: '22023'});

  // First-time card returns null schedule and empty attempts
  const empty = await call(studentA, 'traps.card_history($1::uuid)', [q.item_id]);
  assert.equal(empty.itemId, q.item_id);
  assert.match(empty.today, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(empty.schedule, null);
  assert.deepEqual(empty.attempts, []);

  // Answer once wrong, then once right with sure confidence
  await call(studentA, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)', [
    q.item_id,
    q.version_id,
    [0],
    'unsure',
    'practice',
    crypto.randomUUID(),
  ]);
  // Move last_at back 2 days so the next answer extends the interval instead of being same-day
  await db.query(
    "update traps.item_schedule set last_at = now() - interval '2 days' where student_id = $1 and item_id = $2",
    [studentA, q.item_id],
  );
  await call(studentA, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)', [
    q.item_id,
    q.version_id,
    [1],
    'sure',
    'retest',
    crypto.randomUUID(),
  ]);

  const historyA = await call(studentA, 'traps.card_history($1::uuid)', [q.item_id]);
  assert.ok(historyA.schedule);
  assert.equal(historyA.schedule.intervalDays, 3);
  assert.equal(historyA.schedule.reps, 1);
  assert.equal(historyA.schedule.lapses, 1);
  assert.equal(historyA.attempts.length, 2);
  assert.equal(historyA.attempts[0].correct, true);
  assert.equal(historyA.attempts[0].confidence, 'sure');
  assert.equal(historyA.attempts[0].mode, 'retest');
  assert.equal(historyA.attempts[1].correct, false);
  assert.equal(historyA.attempts[1].confidence, 'unsure');
  assert.equal(historyA.attempts[1].mode, 'practice');

  // Actor scoping: student B sees no schedule or attempts for student A's card
  const historyB = await call(studentB, 'traps.card_history($1::uuid)', [q.item_id]);
  assert.equal(historyB.schedule, null);
  assert.deepEqual(historyB.attempts, []);

  // Undo restores previous schedule and removes the undone attempt
  await call(studentA, 'traps.undo_last_attempt($1::uuid, $2)', [q.item_id, 'retest']);
  const afterUndo = await call(studentA, 'traps.card_history($1::uuid)', [q.item_id]);
  assert.equal(afterUndo.schedule.intervalDays, 1);
  assert.equal(afterUndo.schedule.reps, 0);
  assert.equal(afterUndo.schedule.lapses, 1);
  assert.equal(afterUndo.attempts.length, 1);
  assert.equal(afterUndo.attempts[0].correct, false);

  // Caps returned attempts at 10 newest-first
  for (let i = 0; i < 12; i++) {
    await call(studentA, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)', [
      q.item_id,
      q.version_id,
      [1],
      'sure',
      'practice',
      crypto.randomUUID(),
    ]);
  }
  const capped = await call(studentA, 'traps.card_history($1::uuid)', [q.item_id]);
  assert.equal(capped.attempts.length, 10);
  assert.ok(capped.attempts[0].createdAt >= capped.attempts[9].createdAt);
});
