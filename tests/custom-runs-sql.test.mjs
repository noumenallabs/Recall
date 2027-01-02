import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const DENIED = {code: '42501'};
const INVALID = {code: '22023'};
const STATE_ERR = {code: '55000'};

const CONCEPTS = [
  {conceptId: 'MED-cr-1', subject: 'Medicine', title: 'Medicine Custom Run 1', aliases: []},
  {conceptId: 'PHR-cr-1', subject: 'Pharmacology', title: 'Pharmacology Custom Run 1', aliases: []},
];

const mkQ = (itemId, conceptId) => ({
  kind: 'question',
  tier: 'C',
  body: {
    itemId,
    conceptId,
    title: `Q ${itemId}`,
    stem: `Clinical vignette for ${itemId}. What is the best next step?`,
    options: [0, 1, 2, 3].map((i) => ({text: `Option ${i} for ${itemId}`, rationale: `Rationale ${i}`})),
    answerIndex: 1,
    anchors: [],
  },
});

const ENTRIES = [
  ...CONCEPTS.map((c) => ({
    kind: 'note',
    tier: 'C',
    body: {itemId: `N-${c.conceptId}`, conceptId: c.conceptId, title: c.title, core: 'Core.', trap: 'Trap.', anchors: []},
  })),
  ...[1, 2, 3, 4, 5].map((n) => mkQ(`MED-cr-1-q${n}`, 'MED-cr-1')),
  ...[1, 2, 3].map((n) => mkQ(`PHR-cr-1-q${n}`, 'PHR-cr-1')),
];

test('server-backed custom runs SQL: lifecycle, ownership, validation, and paging resume', async (t) => {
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
  const call = async (who, expr, args = [], role = 'recall_web') =>
    (await as(who, role, `select ${expr} as r`, args)).rows[0].r;
  const newId = async (role) => {
    const id = crypto.randomUUID();
    await db.query('insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())', [id, role]);
    return id;
  };

  const agent = await newId('agent_service');
  const rev1 = await newId('reviewer');
  const rev2 = await newId('reviewer');
  const lead = await newId('lead_reviewer');
  const s1 = await newId('student');
  const s2 = await newId('student');

  // Seed 8 released questions (5 Medicine, 3 Pharmacology)
  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify(CONCEPTS)]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['custom-runs-fixture', JSON.stringify(ENTRIES)]);
  const entries = (await db.query('select item_id, version_id from gate.draft_packet_entries')).rows;
  const versions = entries.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2]) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Reviewed']);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [versions]);

  // 1. Create active custom run with generated seed
  const run1 = await call(s1, 'traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)', [
    ['Medicine', 'Pharmacology'],
    ['unseen'],
    'any',
    20,
    null,
  ]);
  assert.match(run1.runId, /^[0-9a-f-]{36}$/);
  assert.match(run1.seed, /^[0-9a-f]{32}$/);
  assert.deepEqual(run1.subjects, ['Medicine', 'Pharmacology']);
  assert.deepEqual(run1.sources, ['unseen']);
  assert.equal(run1.difficulty, 'any');
  assert.equal(run1.checkpointSize, 20);
  assert.equal(run1.status, 'active');
  assert.equal(run1.answeredCount, 0);
  assert.equal(run1.correctCount, 0);
  assert.equal(run1.resumeHash, null);
  assert.equal(run1.resumeItemId, null);

  // 2. Fetch page 1 via bank_page using run1.seed, advance to item 3, persist cursor, and resume at item 4
  const page1 = await call(s1, 'traps.bank_page($1::text[],$2,$3::text[],$4,$5,$6,$7::uuid,$8)', [
    run1.subjects,
    null,
    run1.sources,
    run1.difficulty,
    run1.seed,
    null,
    null,
    8,
  ]);
  assert.equal(page1.items.length, 8);
  const thirdItem = page1.items[2];
  const fourthItem = page1.items[3];

  const updated1 = await call(s1, 'traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6)', [
    run1.runId,
    thirdItem.posHash,
    thirdItem.itemId,
    3,
    2,
    null,
  ]);
  assert.equal(updated1.answeredCount, 3);
  assert.equal(updated1.correctCount, 2);
  assert.equal(updated1.resumeHash, thirdItem.posHash);
  assert.equal(updated1.resumeItemId, thirdItem.itemId);
  assert.equal(updated1.status, 'active');

  const reloaded = await call(s1, 'traps.get_custom_run($1::uuid)', [run1.runId]);
  assert.equal(reloaded.resumeHash, thirdItem.posHash);
  assert.equal(reloaded.resumeItemId, thirdItem.itemId);
  assert.equal(reloaded.answeredCount, 3);

  const resumedPage = await call(s1, 'traps.bank_page($1::text[],$2,$3::text[],$4,$5,$6,$7::uuid,$8)', [
    reloaded.subjects,
    null,
    reloaded.sources,
    reloaded.difficulty,
    reloaded.seed,
    reloaded.resumeHash,
    reloaded.resumeItemId,
    8,
  ]);
  assert.equal(resumedPage.items.length, 5);
  assert.equal(resumedPage.items[0].itemId, fourthItem.itemId);

  // 3. Complete run1 and verify status cannot be downgraded back to active
  const completed1 = await call(s1, 'traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6)', [
    run1.runId,
    page1.items[7].posHash,
    page1.items[7].itemId,
    8,
    6,
    'completed',
  ]);
  assert.equal(completed1.status, 'completed');
  assert.ok(completed1.completedAt);

  const stillCompleted = await call(s1, 'traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6)', [
    run1.runId,
    page1.items[7].posHash,
    page1.items[7].itemId,
    8,
    6,
    'active',
  ]);
  assert.equal(stillCompleted.status, 'completed');

  // 4. Create a second run (with one hard-calibrated question) and verify recent_custom_runs ordering and dismiss
  await db.query(
    'insert into traps.option_share_totals (version_id, attempts, correct_picks) values ($1, 60, 10)',
    [page1.items[0].versionId],
  );
  const run2 = await call(s1, 'traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)', [
    null,
    ['all'],
    'hard',
    10,
    'abcdef0123456789abcdef0123456789',
  ]);
  const recent = await call(s1, 'traps.recent_custom_runs($1)', [5]);
  assert.equal(recent.length, 2);
  assert.equal(recent[0].runId, run2.runId);
  assert.equal(recent[1].runId, run1.runId);

  // 4b. Zero-match filters raise SQLSTATE 55000 ('no matching questions') and insert no row
  const countRuns = async (studentId) =>
    (await db.query('select count(*)::int as n from traps.custom_runs where student_id = $1', [studentId])).rows[0].n;
  const runsBeforeEmpty = await countRuns(s1);
  const NO_MATCH = (err) => err?.code === '55000' && /no matching questions/.test(err.message);
  await assert.rejects(
    () => call(s1, 'traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)', [null, ['all'], 'easy', 20, null]),
    NO_MATCH,
  );
  await assert.rejects(
    () => call(s1, 'traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)', [null, ['wrong'], 'any', 20, null]),
    NO_MATCH,
  );
  await assert.rejects(
    () => call(s1, 'traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)', [['Surgery'], ['all'], 'any', 20, null]),
    NO_MATCH,
  );
  await assert.rejects(
    () =>
      call(s1, 'traps.create_custom_run($1::text[],$2::text[],$3,$4,$5,$6::text[])', [
        null,
        ['saved'],
        'any',
        20,
        null,
        ['00000000-0000-4000-8000-000000000999'],
      ]),
    NO_MATCH,
  );
  assert.equal(await countRuns(s1), runsBeforeEmpty);

  // 5. Cross-student ownership isolation & role enforcement
  assert.equal(await call(s2, 'traps.get_custom_run($1::uuid)', [run2.runId]), null);
  assert.deepEqual(await call(s2, 'traps.recent_custom_runs($1)', [5]), []);
  await assert.rejects(
    () => call(s2, 'traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6)', [run2.runId, null, null, 1, 1, null]),
    STATE_ERR,
  );
  await assert.rejects(() => call(s2, 'traps.dismiss_custom_run($1::uuid)', [run2.runId]), STATE_ERR);
  await assert.rejects(
    () => call(rev1, 'traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)', [null, ['all'], 'any', 20, null]),
    DENIED,
  );
  await assert.rejects(() => call(rev1, 'traps.recent_custom_runs($1)', [5]), DENIED);
  await assert.rejects(() => call(lead, 'traps.get_custom_run($1::uuid)', [run2.runId]), DENIED);

  // 6. Dismiss run2 and verify it disappears from get_custom_run and recent_custom_runs
  const dismissed = await call(s1, 'traps.dismiss_custom_run($1::uuid)', [run2.runId]);
  assert.equal(dismissed, true);
  assert.equal(await call(s1, 'traps.get_custom_run($1::uuid)', [run2.runId]), null);
  const recentAfterDismiss = await call(s1, 'traps.recent_custom_runs($1)', [5]);
  assert.equal(recentAfterDismiss.length, 1);
  assert.equal(recentAfterDismiss[0].runId, run1.runId);

  // 7. Validation checks (invalid seed, cursor, sources, difficulty, checkpoint size, counters)
  await assert.rejects(
    () => call(s1, 'traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)', [null, ['all'], 'any', 20, 'not-a-hex-seed']),
    INVALID,
  );
  await assert.rejects(
    () => call(s1, 'traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)', [null, ['bogus'], 'any', 20, null]),
    INVALID,
  );
  await assert.rejects(
    () => call(s1, 'traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)', [null, ['all'], 'extreme', 20, null]),
    INVALID,
  );
  await assert.rejects(
    () => call(s1, 'traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)', [null, ['all'], 'any', 15, null]),
    INVALID,
  );
  await assert.rejects(
    () => call(s1, 'traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6)', [run1.runId, 'bad-hash', thirdItem.itemId, 1, 1, null]),
    INVALID,
  );
  await assert.rejects(
    () => call(s1, 'traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6)', [run1.runId, thirdItem.posHash, null, 1, 1, null]),
    INVALID,
  );
  await assert.rejects(
    () => call(s1, 'traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6)', [run1.runId, null, null, 3, 4, null]),
    INVALID,
  );
  await assert.rejects(
    () => call(s1, 'traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6)', [run1.runId, null, null, -1, 0, null]),
    INVALID,
  );
  await assert.rejects(
    () => call(s1, 'traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6)', [run1.runId, null, null, 1, 1, 'paused']),
    INVALID,
  );

  // 8. Timed Tutor custom runs persist blockSize, durationMinutes, and remainingMs across create/update/get/recent
  const timedTutor = await call(s1, 'traps.create_custom_run($1::text[],$2::text[],$3,$4,$5,$6::text[],$7,$8)', [
    ['Medicine'],
    ['unseen'],
    'any',
    20,
    null,
    null,
    36,
    42,
  ]);
  assert.equal(timedTutor.blockSize, 36);
  assert.equal(timedTutor.durationMinutes, 42);
  assert.equal(timedTutor.remainingMs, 42 * 60000);
  assert.equal(timedTutor.status, 'active');

  const updatedTimed = await call(s1, 'traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6,$7)', [
    timedTutor.runId,
    thirdItem.posHash,
    thirdItem.itemId,
    4,
    3,
    null,
    1800000,
  ]);
  assert.equal(updatedTimed.blockSize, 36);
  assert.equal(updatedTimed.durationMinutes, 42);
  assert.equal(updatedTimed.remainingMs, 1800000);

  const fetchedTimed = await call(s1, 'traps.get_custom_run($1::uuid)', [timedTutor.runId]);
  assert.equal(fetchedTimed.blockSize, 36);
  assert.equal(fetchedTimed.durationMinutes, 42);
  assert.equal(fetchedTimed.remainingMs, 1800000);

  const recentWithTimed = await call(s1, 'traps.recent_custom_runs($1)', [5]);
  const timedRow = recentWithTimed.find((r) => r.runId === timedTutor.runId);
  assert.ok(timedRow);
  assert.equal(timedRow.blockSize, 36);
  assert.equal(timedRow.durationMinutes, 42);
  assert.equal(timedRow.remainingMs, 1800000);

  // Timed Tutor validation rejects partial or out-of-range parameters
  await assert.rejects(
    () => call(s1, 'traps.create_custom_run($1::text[],$2::text[],$3,$4,$5,$6::text[],$7,$8)', [null, ['all'], 'any', 20, null, null, 36, null]),
    INVALID,
  );
  await assert.rejects(
    () => call(s1, 'traps.create_custom_run($1::text[],$2::text[],$3,$4,$5,$6::text[],$7,$8)', [null, ['all'], 'any', 20, null, null, 0, 42]),
    INVALID,
  );
  await assert.rejects(
    () => call(s1, 'traps.create_custom_run($1::text[],$2::text[],$3,$4,$5,$6::text[],$7,$8)', [null, ['all'], 'any', 20, null, null, 36, 300]),
    INVALID,
  );
  await assert.rejects(
    () => call(s1, 'traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6,$7)', [timedTutor.runId, null, null, 4, 3, null, -1]),
    INVALID,
  );

  // 9. delete_my_data removes student 1's custom runs without affecting student 2
  const s2Run = await call(s2, 'traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)', [null, ['all'], 'any', 20, null]);
  await call(s1, 'traps.delete_my_data()');
  assert.deepEqual(await call(s1, 'traps.recent_custom_runs($1)', [5]), []);
  assert.equal((await call(s2, 'traps.get_custom_run($1::uuid)', [s2Run.runId])).runId, s2Run.runId);
});

test('traps.answer consolidates custom run progress and wrong-answer contrast card lookup', async (t) => {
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
  const call = async (who, expr, args = [], role = 'recall_web') =>
    (await as(who, role, `select ${expr} as r`, args)).rows[0].r;
  const newId = async (role) => {
    const id = crypto.randomUUID();
    await db.query('insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())', [id, role]);
    return id;
  };

  const agent = await newId('agent_service');
  const rev1 = await newId('reviewer');
  const rev2 = await newId('reviewer');
  const lead = await newId('lead_reviewer');
  const s1 = await newId('student');
  const s2 = await newId('student');

  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify(CONCEPTS)]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['custom-runs-answer-fixture', JSON.stringify(ENTRIES)]);
  const entries = (await db.query('select item_id, version_id from gate.draft_packet_entries')).rows;
  const versions = entries.map((r) => r.version_id);

  // Seed a released contrast card pairing MED-cr-1 and PHR-cr-1
  const contrastBody = {
    conceptA: 'MED-cr-1',
    conceptB: 'PHR-cr-1',
    titleA: 'Medicine Custom Run 1',
    titleB: 'Pharmacology Custom Run 1',
    subject: 'Medicine',
    rows: [
      {feature: 'Mechanism', a: 'Mechanism A', b: 'Mechanism B'},
      {feature: 'Key finding', a: 'Finding A', b: 'Finding B'},
      {feature: 'First-line', a: 'Drug A', b: 'Drug B'},
      {feature: 'Trap', a: 'Trap A', b: 'Trap B'},
    ],
    tell: 'Distinguish by mechanism A vs B.',
    sources: [],
  };
  const cardItemId = (
    await as(agent, 'recall_agent', 'select study_api.draft($1, $2, $3, $4::jsonb)', ['contrast', 'C', 'normal', JSON.stringify(contrastBody)])
  ).rows[0].draft;
  const cardVerId = (await db.query('select current_version_id from gate.items where id = $1', [cardItemId])).rows[0].current_version_id;

  const allVersions = [...versions, cardVerId];
  for (const v of allVersions) {
    for (const r of [rev1, rev2]) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Reviewed']);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [allVersions]);

  const run1 = await call(s1, 'traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)', [
    ['Medicine', 'Pharmacology'],
    ['unseen'],
    'any',
    20,
    null,
  ]);
  const page = await call(s1, 'traps.bank_page($1::text[],$2,$3::text[],$4,$5,$6,$7::uuid,$8)', [
    run1.subjects,
    null,
    run1.sources,
    run1.difficulty,
    run1.seed,
    null,
    null,
    8,
  ]);
  assert.equal(page.items.length, 8);
  const [q0, q1, q2, q3, q4, q5, q6, q7] = page.items;

  // 1. Correct answer atomically updates custom_runs and returns contrastCard: null, customRunUpdated: true
  const key0 = crypto.randomUUID();
  const r0 = await call(s1, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int,$8::uuid,$9,$10::uuid)', [
    q0.itemId, q0.versionId, [1], 'sure', 'practice', key0, 12000, run1.runId, q0.posHash, q0.itemId,
  ]);
  assert.equal(r0.correct, true);
  assert.equal(r0.contrastCard, null);
  assert.equal(r0.customRunUpdated, true);

  let runState = await call(s1, 'traps.get_custom_run($1::uuid)', [run1.runId]);
  assert.equal(runState.answeredCount, 1);
  assert.equal(runState.correctCount, 1);
  assert.equal(runState.resumeHash, q0.posHash);
  assert.equal(runState.resumeItemId, q0.itemId);

  // 2. Idempotent requestKey replay does not double-count answered_count or correct_count
  const r0Replay = await call(s1, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int,$8::uuid,$9,$10::uuid)', [
    q0.itemId, q0.versionId, [1], 'sure', 'practice', key0, 12000, run1.runId, q0.posHash, q0.itemId,
  ]);
  assert.equal(r0Replay.correct, true);
  assert.equal(r0Replay.contrastCard, null);
  assert.equal(r0Replay.customRunUpdated, true);

  runState = await call(s1, 'traps.get_custom_run($1::uuid)', [run1.runId]);
  assert.equal(runState.answeredCount, 1);
  assert.equal(runState.correctCount, 1);

  // 3. First wrong answer: contrastCard is null (< 2 misses in 30 days), counters increment
  const r1 = await call(s1, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int,$8::uuid,$9,$10::uuid)', [
    q1.itemId, q1.versionId, [0], 'unsure', 'practice', crypto.randomUUID(), 9500, run1.runId, q1.posHash, q1.itemId,
  ]);
  assert.equal(r1.correct, false);
  assert.equal(r1.contrastCard, null);
  assert.equal(r1.customRunUpdated, true);

  runState = await call(s1, 'traps.get_custom_run($1::uuid)', [run1.runId]);
  assert.equal(runState.answeredCount, 2);
  assert.equal(runState.correctCount, 1);
  assert.equal(runState.resumeHash, q1.posHash);
  assert.equal(runState.resumeItemId, q1.itemId);

  // 4. Second wrong answer within 30 days projects contrastCard in the same RPC
  const r2 = await call(s1, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int,$8::uuid,$9,$10::uuid)', [
    q2.itemId, q2.versionId, [0], 'guess', 'practice', crypto.randomUUID(), 8000, run1.runId, q2.posHash, q2.itemId,
  ]);
  assert.equal(r2.correct, false);
  assert.equal(r2.contrastCard?.cardId, cardItemId);
  assert.equal(r2.contrastCard?.titleA, 'Medicine Custom Run 1');
  assert.equal(r2.contrastCard?.titleB, 'Pharmacology Custom Run 1');
  assert.equal(r2.customRunUpdated, true);

  runState = await call(s1, 'traps.get_custom_run($1::uuid)', [run1.runId]);
  assert.equal(runState.answeredCount, 3);
  assert.equal(runState.correctCount, 1);

  // 5. Correct answer after 2 misses still returns contrastCard: null (never runs lookup on correct answers)
  const r3 = await call(s1, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int,$8::uuid,$9,$10::uuid)', [
    q3.itemId, q3.versionId, [1], 'sure', 'practice', crypto.randomUUID(), 7000, run1.runId, q3.posHash, q3.itemId,
  ]);
  assert.equal(r3.correct, true);
  assert.equal(r3.contrastCard, null);
  assert.equal(r3.customRunUpdated, true);

  runState = await call(s1, 'traps.get_custom_run($1::uuid)', [run1.runId]);
  assert.equal(runState.answeredCount, 4);
  assert.equal(runState.correctCount, 2);

  // 6. Dismissed, completed, nonexistent, or cross-student custom run does not fail grading
  await call(s1, 'traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6)', [
    run1.runId, q3.posHash, q3.itemId, 4, 2, 'completed',
  ]);
  const rCompleted = await call(s1, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int,$8::uuid,$9,$10::uuid)', [
    q4.itemId, q4.versionId, [1], 'sure', 'practice', crypto.randomUUID(), 5000, run1.runId, q4.posHash, q4.itemId,
  ]);
  assert.equal(rCompleted.correct, true);
  assert.equal(rCompleted.customRunUpdated, false);

  const s2Run = await call(s2, 'traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)', [null, ['all'], 'any', 20, null]);
  const rOtherOwner = await call(s1, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int,$8::uuid,$9,$10::uuid)', [
    q5.itemId, q5.versionId, [1], 'sure', 'practice', crypto.randomUUID(), 5000, s2Run.runId, q5.posHash, q5.itemId,
  ]);
  assert.equal(rOtherOwner.correct, true);
  assert.equal(rOtherOwner.customRunUpdated, false);
  assert.equal((await call(s2, 'traps.get_custom_run($1::uuid)', [s2Run.runId])).answeredCount, 0);

  // 7. Rolling-deploy 6-arg and 7-arg wrappers preserve compatibility and project contrastCard
  const r6 = await call(s1, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)', [
    q6.itemId, q6.versionId, [0], 'unsure', 'practice', crypto.randomUUID(),
  ]);
  assert.equal(r6.correct, false);
  assert.equal(r6.contrastCard?.cardId, cardItemId);
  assert.equal(r6.customRunUpdated, false);

  const r7 = await call(s1, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int)', [
    q7.itemId, q7.versionId, [1], 'sure', 'practice', crypto.randomUUID(), 6000,
  ]);
  assert.equal(r7.correct, true);
  assert.equal(r7.contrastCard, null);
  assert.equal(r7.customRunUpdated, false);

  // 8. Validation rejects malformed custom run cursors and non-student callers
  await assert.rejects(
    () => call(s1, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int,$8::uuid,$9,$10::uuid)', [
      q0.itemId, q0.versionId, [1], 'sure', 'practice', crypto.randomUUID(), 5000, s2Run.runId, 'not-hex', q0.itemId,
    ]),
    INVALID,
  );
  await assert.rejects(
    () => call(s1, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int,$8::uuid,$9,$10::uuid)', [
      q0.itemId, q0.versionId, [1], 'sure', 'practice', crypto.randomUUID(), 5000, s2Run.runId, q0.posHash, null,
    ]),
    INVALID,
  );
  await assert.rejects(
    () => call(s1, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int,$8::uuid,$9,$10::uuid)', [
      q0.itemId, q0.versionId, [1], 'sure', 'practice', crypto.randomUUID(), 5000, null, q0.posHash, q0.itemId,
    ]),
    INVALID,
  );
  await assert.rejects(
    () => call(rev1, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int,$8::uuid,$9,$10::uuid)', [
      q0.itemId, q0.versionId, [1], 'sure', 'practice', crypto.randomUUID(), 5000, null, null, null,
    ]),
    DENIED,
  );
});
