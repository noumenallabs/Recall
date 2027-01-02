import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  CUSTOM_BLOCK_SIZES,
  DEFAULT_CUSTOM_BLOCK_SIZE,
  DEFAULT_TIME_BY_SIZE,
  TIME_PRESETS_BY_SIZE,
  formatPacePerQuestion,
  formatSubjectSummary,
  isCustomBlockSize,
  isValidCustomDuration,
  isValidOptionalCustomDuration,
} from '../lib/custom-block.ts';

const INVALID = {code: '22023'};
const WRONG_STATE = {code: '55000'};

test('custom-block pure helpers enforce sizes, NEET-PG pacing defaults, and subject summaries', () => {
  assert.deepEqual([...CUSTOM_BLOCK_SIZES], [10, 20, 36, 50]);
  assert.equal(DEFAULT_CUSTOM_BLOCK_SIZE, 36);
  assert.deepEqual(DEFAULT_TIME_BY_SIZE, {10: 12, 20: 23, 36: 42, 50: 58});
  assert.deepEqual([...TIME_PRESETS_BY_SIZE[36]], [30, 42, 60]);

  assert.equal(isCustomBlockSize(36), true);
  assert.equal(isCustomBlockSize(25), false);
  assert.equal(isValidCustomDuration(42), true);
  assert.equal(isValidCustomDuration(0), false);
  assert.equal(isValidCustomDuration(241), false);
  assert.equal(isValidOptionalCustomDuration(null), true);
  assert.equal(isValidOptionalCustomDuration(undefined), true);
  assert.equal(isValidOptionalCustomDuration(42), true);
  assert.equal(isValidOptionalCustomDuration(0), false);
  assert.equal(isValidOptionalCustomDuration(241), false);
  assert.equal(formatPacePerQuestion(42, 36), '1.17');

  assert.equal(formatSubjectSummary(null), 'All subjects');
  assert.equal(formatSubjectSummary([]), 'All subjects');
  assert.equal(formatSubjectSummary(['Pharmacology']), 'Pharmacology');
  assert.equal(formatSubjectSummary(['Pharmacology', 'Pathology']), 'Pathology, Pharmacology');
  assert.equal(
    formatSubjectSummary(['Surgery', 'Pharmacology', 'Pathology', 'Medicine']),
    'Medicine, Pathology +2 more',
  );
});

test('SetBuilder and ServerMockFlow wire decoupled Feedback and Timing controls across all 4 study modes', () => {
  const setBuilder = readFileSync(new URL('../components/student/SetBuilder.tsx', import.meta.url), 'utf8');
  const serverMock = readFileSync(new URL('../components/student/ServerMockFlow.tsx', import.meta.url), 'utf8');
  const runner = readFileSync(new URL('../components/student/MockExamRunner.tsx', import.meta.url), 'utf8');

  // Default combination is Untimed Tutor and routes to /bank/practice?custom=1 unchanged.
  assert.match(setBuilder, /useState<FeedbackMode>\('tutor'\)/);
  assert.match(setBuilder, /useState<TimingMode>\('untimed'\)/);
  assert.match(setBuilder, /router\.push\(`\/bank\/practice\?\$\{params\.toString\(\)\}`\)/);
  // Independent Feedback (Tutor | Exam) and Timing (Untimed | Timed) selectors with dynamic CTA labels.
  assert.match(setBuilder, /aria-label="Feedback"/);
  assert.match(setBuilder, /aria-label="Timing"/);
  assert.match(setBuilder, /Start timed \$\{isCramPractice \? 'cram' : 'tutor'\}/);
  assert.match(setBuilder, /Start untimed exam/);
  assert.match(setBuilder, /Start timed exam/);
  assert.match(setBuilder, /startCustomBlockAction/);
  assert.match(setBuilder, /router\.push\('\/mock'\)/);
  assert.match(setBuilder, /Resume active mock/);

  // ServerMockFlow renders custom block header, untimed elapsed timer, and Recent mocks custom label + subject summary.
  assert.match(serverMock, /Custom block/);
  assert.match(runner, /Untimed exam block/);
  assert.match(runner, /MockElapsedTimer/);
  assert.match(serverMock, /m\.customBlock\?\.subjectSummary/);
});

const CONCEPTS = [
  ...Array.from({length: 3}, (_, i) => ({conceptId: `PHR-cb-${i + 1}`, subject: 'Pharmacology', title: `Pharmacology CB ${i + 1}`, aliases: []})),
  ...Array.from({length: 3}, (_, i) => ({conceptId: `PAT-cb-${i + 1}`, subject: 'Pathology', title: `Pathology CB ${i + 1}`, aliases: []})),
  ...Array.from({length: 2}, (_, i) => ({conceptId: `MED-cb-${i + 1}`, subject: 'Medicine', title: `Medicine CB ${i + 1}`, aliases: []})),
];

const mkQ = (itemId, conceptId) => ({
  kind: 'question',
  tier: 'C',
  body: {
    itemId,
    conceptId,
    title: `Q ${itemId}`,
    stem: `Clinical vignette for ${itemId}. What is the most likely mechanism?`,
    options: [0, 1, 2, 3].map((i) => ({text: `Choice ${i} (${itemId})`, rationale: `Secret rationale ${i}`})),
    answerIndex: 1,
    anchors: [],
  },
});

const ENTRIES = [
  ...CONCEPTS.map((c) => ({
    kind: 'note',
    tier: 'C',
    body: {itemId: `N-${c.conceptId}`, conceptId: c.conceptId, title: c.title, core: 'Core rule.', trap: 'Trap rule.', anchors: []},
  })),
  // 6 Pharmacology + 6 Pathology + 4 Medicine = 16 questions total
  ...CONCEPTS.flatMap((c) => [1, 2].map((n) => mkQ(`${c.conceptId}-q${n}`, c.conceptId))),
];

test('custom timed blocks SQL end-to-end (PGlite)', async (t) => {
  const db = new PGlite();
  t.after(async () => {
    await db.close();
  });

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
  const call = async (who, expr, args = [], role = 'recall_web') => (await as(who, role, `select ${expr} as r`, args)).rows[0].r;
  const newId = async (role) => {
    const id = crypto.randomUUID();
    await db.query('insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())', [id, role]);
    return id;
  };

  const agent = await newId('agent_service');
  const rev1 = await newId('reviewer');
  const rev2 = await newId('reviewer');
  const lead = await newId('lead_reviewer');

  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify(CONCEPTS)]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['cb-fixture', JSON.stringify(ENTRIES)]);
  const entries = (await db.query('select item_id, version_id from gate.draft_packet_entries')).rows;
  const versions = entries.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2]) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Reviewed']);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [versions]);

  await t.test('filters by subjects/sources/count, hides keys, restores on active_mock, grades on submit, and populates recent_mocks', async () => {
    const student = await newId('student');

    const session = await call(student, 'traps.start_mock($1, $2::jsonb)', [
      'neet-pg',
      JSON.stringify({
        subjects: ['Pharmacology', 'Pathology'],
        sources: ['unseen'],
        difficulty: 'any',
        count: 10,
        durationMinutes: 12,
      }),
    ]);

    assert.equal(session.profileId, 'neet-pg');
    assert.equal(session.totalItems, 10);
    assert.equal(session.items.length, 10);
    assert.equal(session.sections.length, 1);
    assert.equal(session.sections[0].label, 'Custom block');
    assert.equal(session.sections[0].durationSeconds, 12 * 60);
    assert.equal(session.customBlock.subjectSummary, 'Pathology, Pharmacology');
    assert.equal(session.customBlock.durationMinutes, 12);
    assert.equal(session.customBlock.requestedCount, 10);

    // Only Pharmacology and Pathology items are served (zero Medicine items).
    for (const item of session.items) {
      assert.ok(['Pharmacology', 'Pathology'].includes(item.subject), `Unexpected subject ${item.subject}`);
    }

    // Answer keys and rationales must never appear in the pre-submit payload.
    const serialized = JSON.stringify(session);
    assert.doesNotMatch(serialized, /answerIndex|answerIndices|Secret rationale/);

    // Mock review is refused before submission.
    await assert.rejects(call(student, 'traps.mock_review($1::uuid)', [session.sessionId]), WRONG_STATE);

    // Flush answers in a batch and verify active_mock restores deadline, answers, and lastVisitedIndex.
    const saved = await call(student, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [
      session.sessionId,
      JSON.stringify([
        {itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: false, visited: true},
        {itemIndex: 1, selectedIndices: [0], confidence: 'sure', marked: true, visited: true},
        {itemIndex: 2, selectedIndices: [1], confidence: 'guess', marked: false, visited: true},
      ]),
    ]);
    assert.equal(saved.ok, true);
    assert.equal(saved.savedCount, 3);

    const restored = await call(student, 'traps.active_mock()');
    assert.equal(restored.sessionId, session.sessionId);
    assert.equal(restored.deadlineAt, session.deadlineAt);
    assert.equal(restored.customBlock.subjectSummary, 'Pathology, Pharmacology');
    assert.deepEqual(restored.items[0].selectedIndices, [1]);
    assert.equal(restored.items[0].confidence, 'sure');
    assert.equal(restored.items[1].marked, true);
    assert.doesNotMatch(JSON.stringify(restored), /answerIndex|answerIndices|Secret rationale/);

    // Manual submit grades on server (+4/-1): 2 right (+8), 1 wrong (-1) = +7; 7 skipped.
    const result = await call(student, 'traps.submit_mock($1::uuid)', [session.sessionId]);
    assert.equal(result.score, 7);
    assert.equal(result.maxScore, 40);
    assert.equal(result.correct, 2);
    assert.equal(result.wrong, 1);
    assert.equal(result.skipped, 7);
    assert.equal(result.byConfidence.sure.right, 1);
    assert.equal(result.byConfidence.sure.wrong, 1);
    assert.equal(result.byConfidence.guess.right, 1);
    assert.equal(result.customBlock.subjectSummary, 'Pathology, Pharmacology');

    // Review unlocks after submit with keys and rationales.
    const review = await call(student, 'traps.mock_review($1::uuid)', [session.sessionId]);
    assert.equal(review.length, 10);
    assert.ok(review[0].options.some((o) => o.rationale && o.rationale.includes('Secret rationale')));

    // Recent mocks includes customBlock label + subjectSummary.
    const recent = await call(student, 'traps.recent_mocks($1)', [5]);
    assert.equal(recent.length, 1);
    assert.equal(recent[0].sessionId, session.sessionId);
    assert.equal(recent[0].customBlock.subjectSummary, 'Pathology, Pharmacology');
  });

  await t.test('refuses to overwrite an active full-length mock and grades INI-CET custom blocks on timer expiry', async () => {
    const student = await newId('student');

    // Start a full-length NEET-PG mock.
    const fullMock = await call(student, 'traps.start_mock($1)', ['neet-pg']);
    assert.equal(fullMock.customBlock, null);

    // Attempting to start a custom block while full mock is active fails with 'active mock in progress'.
    await assert.rejects(
      call(student, 'traps.start_mock($1, $2::jsonb)', [
        'ini-cet',
        JSON.stringify({subjects: ['Medicine'], sources: ['all'], difficulty: 'any', count: 4, durationMinutes: 5}),
      ]),
      (err) => err?.code === '55000' && /active mock in progress/.test(err.message),
    );

    // The active full-length mock is untouched.
    const stillActive = await call(student, 'traps.active_mock()');
    assert.equal(stillActive.sessionId, fullMock.sessionId);

    // Submit the full mock so the student can start a custom INI-CET block.
    await call(student, 'traps.submit_mock($1::uuid)', [fullMock.sessionId]);

    // Start an INI-CET custom block for Medicine.
    const customInicet = await call(student, 'traps.start_mock($1, $2::jsonb)', [
      'ini-cet',
      JSON.stringify({subjects: ['Medicine'], sources: ['all'], difficulty: 'any', count: 4, durationMinutes: 5}),
    ]);
    assert.equal(customInicet.profileId, 'ini-cet');
    assert.equal(customInicet.totalItems, 4);
    assert.equal(customInicet.customBlock.subjectSummary, 'Medicine');

    // Starting a full-length mock while custom block is active is also refused.
    await assert.rejects(
      call(student, 'traps.start_mock($1)', ['neet-pg']),
      (err) => err?.code === '55000' && /active mock in progress/.test(err.message),
    );

    // Save 1 right, 1 wrong answer.
    await call(student, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [
      customInicet.sessionId,
      JSON.stringify([
        {itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: false, visited: true},
        {itemIndex: 1, selectedIndices: [2], confidence: 'unsure', marked: false, visited: true},
      ]),
    ]);

    // Expire the server deadline; active_mock auto-submits and grades with INI-CET (+1 / -1/3 = 0.67).
    await db.query(
      `update traps.mock_sessions
       set deadline_at = now() - interval '5 seconds',
           sections = jsonb_set(sections, '{0,deadlineAt}', to_jsonb(now() - interval '5 seconds'))
       where id = $1`,
      [customInicet.sessionId],
    );
    assert.equal(await call(student, 'traps.active_mock()'), null);

    const recent = await call(student, 'traps.recent_mocks($1)', [5]);
    const row = recent.find((r) => r.sessionId === customInicet.sessionId);
    assert.ok(row, 'Expired custom block should appear in recent_mocks');
    assert.equal(row.profileId, 'ini-cet');
    assert.equal(row.score, 0.67);
    assert.equal(row.maxScore, 4);
    assert.equal(row.customBlock.subjectSummary, 'Medicine');
  });

  await t.test('rejects invalid custom block parameters cleanly', async () => {
    const student = await newId('student');
    await assert.rejects(
      call(student, 'traps.start_mock($1, $2::jsonb)', ['neet-pg', JSON.stringify({count: 0, durationMinutes: 10})]),
      INVALID,
    );
    await assert.rejects(
      call(student, 'traps.start_mock($1, $2::jsonb)', ['neet-pg', JSON.stringify({count: 10, durationMinutes: 0})]),
      INVALID,
    );
    await assert.rejects(
      call(student, 'traps.start_mock($1, $2::jsonb)', [
        'neet-pg',
        JSON.stringify({subjects: ['Anatomy'], sources: ['all'], difficulty: 'any', count: 10, durationMinutes: 12}),
      ]),
      (err) => err?.code === '55000' && /no matching questions/.test(err.message),
    );
  });

  await t.test('supports untimed exam custom blocks (null durationMinutes) with locked keys, pause/resume, and manual submit only', async () => {
    const student = await newId('student');

    const session = await call(student, 'traps.start_mock($1, $2::jsonb)', [
      'neet-pg',
      JSON.stringify({
        subjects: ['Pharmacology', 'Pathology'],
        sources: ['all'],
        difficulty: 'any',
        count: 10,
        durationMinutes: null,
      }),
    ]);

    assert.equal(session.profileId, 'neet-pg');
    assert.equal(session.totalItems, 10);
    assert.equal(session.deadlineAt, null);
    assert.equal(session.sections.length, 1);
    assert.equal(session.sections[0].deadlineAt, null);
    assert.equal(session.sections[0].durationSeconds, null);
    assert.equal(session.customBlock.durationMinutes, null);
    assert.equal(session.customBlock.requestedCount, 10);

    // Keys and rationales stay hidden before submit.
    assert.doesNotMatch(JSON.stringify(session), /answerIndex|answerIndices|Secret rationale/);
    await assert.rejects(call(student, 'traps.mock_review($1::uuid)', [session.sessionId]), WRONG_STATE);

    // Both single and batch answer saves work without a deadline.
    await call(student, 'traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)', [
      session.sessionId,
      0,
      [1],
      'sure',
      false,
      true,
    ]);
    const saved = await call(student, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [
      session.sessionId,
      JSON.stringify([
        {itemIndex: 1, selectedIndices: [0], confidence: 'unsure', marked: true, visited: true, elapsedMs: 15000},
      ]),
    ]);
    assert.equal(saved.ok, true);

    // active_mock / sync_mock_session never auto-submits untimed sessions.
    const active = await call(student, 'traps.active_mock()');
    assert.equal(active.sessionId, session.sessionId);
    assert.equal(active.deadlineAt, null);
    assert.deepEqual(active.items[0].selectedIndices, [1]);
    assert.deepEqual(active.items[1].selectedIndices, [0]);

    // Suspend and resume preserve untimed state (deadline stays null).
    const paused = await call(student, 'traps.pause_mock($1::uuid)', [session.sessionId]);
    assert.ok(paused.pausedAt);
    assert.equal(paused.pausedRemainingMs, null);
    assert.equal(paused.deadlineAt, null);

    const resumed = await call(student, 'traps.resume_mock($1::uuid)', [session.sessionId]);
    assert.equal(resumed.pausedAt, null);
    assert.equal(resumed.deadlineAt, null);
    assert.equal(resumed.sections[0].deadlineAt, null);

    // Manual submit grades accurately (+4 - 1 = 3) and unlocks review.
    const result = await call(student, 'traps.submit_mock($1::uuid)', [session.sessionId]);
    assert.equal(result.score, 3);
    assert.equal(result.correct, 1);
    assert.equal(result.wrong, 1);
    assert.equal(result.skipped, 8);

    const review = await call(student, 'traps.mock_review($1::uuid)', [session.sessionId]);
    assert.equal(review.length, 10);
    assert.ok(review[0].options.some((o) => o.rationale && o.rationale.includes('Secret rationale')));
  });
});
