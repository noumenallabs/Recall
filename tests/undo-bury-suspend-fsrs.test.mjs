import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ratingFromAttempt, scheduleFsrs} from '../lib/fsrs.mjs';
import {resolveReviewShortcut} from '../lib/review-shortcuts.mjs';

const DENIED = {code: '42501'};
const WRONG_STATE = {code: '55000'};

const CONCEPTS = [
  {conceptId: 'MED-fsrs-1', subject: 'Medicine', title: 'Medicine FSRS 1', aliases: []},
  {conceptId: 'SUR-fsrs-1', subject: 'Surgery', title: 'Surgery FSRS 1', aliases: []},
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
    body: {itemId: `N-${c.conceptId}`, conceptId: c.conceptId, title: c.title, core: 'Core concept.', trap: 'Common trap.', anchors: []},
  })),
  ...[1, 2, 3].map((n) => mkQ(`MED-fsrs-1-q${n}`, 'MED-fsrs-1')),
  ...[1, 2].map((n) => mkQ(`SUR-fsrs-1-q${n}`, 'SUR-fsrs-1')),
];

test('shared keyboard shortcut resolver across read, test, and reveal phases', () => {
  // Read phase: Space and Enter start test; B buries; Shift+S suspends
  assert.deepEqual(
    resolveReviewShortcut({key: ' '}, {phase: 'read', optionCount: 4, hasSelection: false}),
    {type: 'start_test'},
  );
  assert.deepEqual(
    resolveReviewShortcut({key: 'Enter'}, {phase: 'read', optionCount: 4, hasSelection: false}),
    {type: 'start_test'},
  );
  assert.deepEqual(
    resolveReviewShortcut({key: 'b'}, {phase: 'read', optionCount: 4, hasSelection: false, canBury: true}),
    {type: 'bury'},
  );
  assert.deepEqual(
    resolveReviewShortcut({key: 'S', shiftKey: true}, {phase: 'read', optionCount: 4, hasSelection: false, canSuspend: true}),
    {type: 'suspend'},
  );

  // Test phase: A-H and 1-9 select options; S/U/G select confidence when option selected; Enter submits
  assert.deepEqual(
    resolveReviewShortcut({key: 'a'}, {phase: 'test', optionCount: 4, hasSelection: false}),
    {type: 'option', index: 0},
  );
  assert.deepEqual(
    resolveReviewShortcut({key: 'b'}, {phase: 'test', optionCount: 4, hasSelection: false, canBury: true}),
    {type: 'option', index: 1},
  );
  assert.deepEqual(
    resolveReviewShortcut({key: '3'}, {phase: 'test', optionCount: 4, hasSelection: false}),
    {type: 'option', index: 2},
  );
  assert.equal(
    resolveReviewShortcut({key: '8'}, {phase: 'test', optionCount: 4, hasSelection: false}),
    null,
  );
  assert.equal(
    resolveReviewShortcut({key: 's'}, {phase: 'test', optionCount: 4, hasSelection: false}),
    null,
  );
  assert.deepEqual(
    resolveReviewShortcut({key: 's'}, {phase: 'test', optionCount: 4, hasSelection: true}),
    {type: 'confidence', value: 'sure'},
  );
  assert.deepEqual(
    resolveReviewShortcut({key: 'u'}, {phase: 'test', optionCount: 4, hasSelection: true}),
    {type: 'confidence', value: 'unsure'},
  );
  assert.deepEqual(
    resolveReviewShortcut({key: 'g'}, {phase: 'test', optionCount: 4, hasSelection: true}),
    {type: 'confidence', value: 'guess'},
  );
  assert.deepEqual(
    resolveReviewShortcut({key: 'B', shiftKey: true}, {phase: 'test', optionCount: 4, hasSelection: false, canBury: true}),
    {type: 'bury'},
  );
  assert.deepEqual(
    resolveReviewShortcut({key: 'S', shiftKey: true}, {phase: 'test', optionCount: 4, hasSelection: true, canSuspend: true}),
    {type: 'suspend'},
  );
  assert.deepEqual(
    resolveReviewShortcut({key: 'Enter', isInteractiveTarget: true, isConfidenceRadio: true}, {phase: 'test', optionCount: 4, hasSelection: true}),
    {type: 'submit'},
  );

  // Reveal phase: Z undoes, B buries, Shift+S suspends, Enter advances
  assert.deepEqual(
    resolveReviewShortcut({key: 'z'}, {phase: 'reveal', optionCount: 4, hasSelection: true, canUndo: true}),
    {type: 'undo'},
  );
  assert.equal(
    resolveReviewShortcut({key: 'z'}, {phase: 'reveal', optionCount: 4, hasSelection: true, canUndo: false}),
    null,
  );
  assert.deepEqual(
    resolveReviewShortcut({key: 'b'}, {phase: 'reveal', optionCount: 4, hasSelection: true, canBury: true}),
    {type: 'bury'},
  );
  assert.deepEqual(
    resolveReviewShortcut({key: 'Enter'}, {phase: 'reveal', optionCount: 4, hasSelection: true}),
    {type: 'next'},
  );

  // Editable targets and modifier keys are always ignored
  assert.equal(
    resolveReviewShortcut({key: 'z', isEditableTarget: true}, {phase: 'reveal', optionCount: 4, hasSelection: true, canUndo: true}),
    null,
  );
  assert.equal(
    resolveReviewShortcut({key: 'z', ctrlKey: true}, {phase: 'reveal', optionCount: 4, hasSelection: true, canUndo: true}),
    null,
  );
  assert.equal(
    resolveReviewShortcut({key: 'b', metaKey: true}, {phase: 'reveal', optionCount: 4, hasSelection: true, canBury: true}),
    null,
  );
  assert.equal(
    resolveReviewShortcut({key: 'a', altKey: true}, {phase: 'test', optionCount: 4, hasSelection: false}),
    null,
  );
});

test('SQL: FSRS-5 parity, deterministic SM-2 backfill, Undo, Bury, Suspend, and assessment guards', async (t) => {
  const db = new PGlite();
  t.after(async () => {
    await db.close();
  });

  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  const migrationFiles = (await readdir('postgres/migrations')).filter((f) => f.endsWith('.sql')).sort();
  const targetMigration = '202612190205_undo_bury_suspend_fsrs5.sql';
  const preMigrations = migrationFiles.filter((f) => f < targetMigration);
  const postMigrations = migrationFiles.filter((f) => f >= targetMigration);

  for (const file of preMigrations) {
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
  const legacyStudent = await newId('student');

  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify(CONCEPTS)]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['fsrs-fixture', JSON.stringify(ENTRIES)]);
  const entries = (await db.query('select item_id, version_id from gate.draft_packet_entries')).rows;
  const versionByItem = new Map(entries.map((r) => [r.item_id, r.version_id]));
  const versions = entries.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2]) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Reviewed']);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [versions]);

  const qRows = (await db.query("select item_id, version_id, concept_id from traps.published where kind = 'question' order by concept_id, item_id")).rows;

  // Seed a legacy SM-2 row BEFORE applying our FSRS-5 migration to test deterministic backfill.
  await db.query(
    `insert into traps.item_schedule (student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
     values ($1, $2, $3, 14, traps.today() + 5, 4, 2, clock_timestamp() - interval '9 days')`,
    [legacyStudent, qRows[0].item_id, qRows[0].concept_id],
  );
  const beforeBackfill = (await db.query('select due_on, reps, lapses, interval_days from traps.item_schedule where student_id = $1 and item_id = $2', [legacyStudent, qRows[0].item_id])).rows[0];

  // Now apply our FSRS-5 + undo/bury/suspend migration
  for (const file of postMigrations) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }

  const answer = (who, item, chosen, confidence, mode = 'daily') =>
    call(who, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)', [item, versionByItem.get(item), [chosen], confidence, mode, null]);

  await t.test('deterministic SM-2 backfill preserves due_on, reps, and lapses while populating stability & difficulty', async () => {
    const after = (await db.query('select due_on, reps, lapses, interval_days, stability, difficulty from traps.item_schedule where student_id = $1 and item_id = $2', [legacyStudent, qRows[0].item_id])).rows[0];
    assert.deepEqual(after.due_on, beforeBackfill.due_on);
    assert.equal(after.reps, beforeBackfill.reps);
    assert.equal(after.lapses, beforeBackfill.lapses);
    assert.equal(after.interval_days, beforeBackfill.interval_days);
    assert.equal(after.stability, 14);
    assert.ok(Math.abs(after.difficulty - (5.0 + 2 * 0.7 - 4 * 0.2)) < 1e-9);
  });

  await t.test('JS scheduleFsrs and Postgres traps.next_interval/reschedule/preview_intervals match across multi-step reviews', async () => {
    const who = await newId('student');
    const item = qRows[1].item_id;

    let jsState = null;
    const steps = [
      {correct: true, confidence: 'unsure', elapsed: 0},
      {correct: true, confidence: 'sure', elapsed: 4},
      {correct: true, confidence: 'guess', elapsed: 10},
      {correct: false, confidence: 'sure', elapsed: 7},
      {correct: true, confidence: 'unsure', elapsed: 2},
    ];

    for (const step of steps) {
      if (jsState !== null && step.elapsed > 0) {
        await db.query(
          `update traps.item_schedule set last_at = (traps.today() - $3::int)::timestamp at time zone 'Asia/Kolkata'
           where student_id = $1 and item_id = $2`,
          [who, item, step.elapsed],
        );
      }

      const preview = await call(who, 'traps.preview_intervals($1::uuid)', [item]);
      assert.equal(preview.sure, scheduleFsrs(jsState, ratingFromAttempt(true, 'sure'), step.elapsed).intervalDays);
      assert.equal(preview.unsure, scheduleFsrs(jsState, ratingFromAttempt(true, 'unsure'), step.elapsed).intervalDays);
      assert.equal(preview.guess, scheduleFsrs(jsState, ratingFromAttempt(true, 'guess'), step.elapsed).intervalDays);
      assert.equal(preview.wrong, scheduleFsrs(jsState, ratingFromAttempt(false, 'sure'), step.elapsed).intervalDays);

      await answer(who, item, step.correct ? 1 : 0, step.confidence, 'practice');
      jsState = scheduleFsrs(jsState, ratingFromAttempt(step.correct, step.confidence), step.elapsed);

      const dbRow = (await db.query(
        'select interval_days, reps, lapses, stability, difficulty from traps.item_schedule where student_id = $1 and item_id = $2',
        [who, item],
      )).rows[0];

      assert.equal(dbRow.interval_days, jsState.intervalDays);
      assert.equal(dbRow.reps, jsState.reps);
      assert.equal(dbRow.lapses, jsState.lapses);
      assert.ok(Math.abs(dbRow.stability - jsState.stability) < 1e-6, `stability mismatch: db=${dbRow.stability} js=${jsState.stability}`);
      assert.ok(Math.abs(dbRow.difficulty - jsState.difficulty) < 1e-6, `difficulty mismatch: db=${dbRow.difficulty} js=${jsState.difficulty}`);
    }
  });

  await t.test('Undo rolls back attempt, restores prior schedule (or deletes new schedule), reverts clearance, and enforces single-step', async () => {
    const who = await newId('student');
    const cId = 'MED-fsrs-1';
    const medQs = qRows.filter((r) => r.concept_id === cId);

    // 1. Undo first-ever attempt deletes item_schedule row and attempt row
    await answer(who, medQs[0].item_id, 1, 'sure', 'daily');
    assert.equal((await db.query('select count(*)::int as n from traps.item_schedule where student_id = $1 and item_id = $2', [who, medQs[0].item_id])).rows[0].n, 1);

    const undone1 = await call(who, 'traps.undo_last_attempt($1::uuid, $2)', [medQs[0].item_id, 'daily']);
    assert.equal(undone1.undone, true);
    assert.equal(undone1.itemId, medQs[0].item_id);
    assert.ok(!JSON.stringify(undone1).includes('answerIndex'));
    assert.equal((await db.query('select count(*)::int as n from traps.item_schedule where student_id = $1 and item_id = $2', [who, medQs[0].item_id])).rows[0].n, 0);
    assert.equal((await db.query('select count(*)::int as n from traps.attempts where student_id = $1', [who])).rows[0].n, 0);

    // Second undo fails (single-step only)
    await assert.rejects(call(who, 'traps.undo_last_attempt($1::uuid, $2)', [medQs[0].item_id, 'daily']), WRONG_STATE);

    // 2. Undo restores prior schedule row AND reverts concept clearance
    const gt = await call(who, 'traps.log_gt($1, $2, current_date, null, 100, 10)', ['Portal', 'GT Undo']);
    await call(who, 'traps.add_entry($1::uuid, $2, null, null, false)', [gt, cId]);
    await answer(who, medQs[0].item_id, 1, 'sure', 'practice');
    await db.query("update traps.entries set created_at = created_at - interval '10 days' where student_id = $1 and concept_id = $2", [who, cId]);
    await db.query("update traps.attempts set created_at = created_at - interval '8 days' where student_id = $1 and item_id = $2", [who, medQs[0].item_id]);

    // Answer medQs[1] wrong first to establish a prior schedule row
    await answer(who, medQs[1].item_id, 0, 'unsure', 'practice');
    await db.query("update traps.item_schedule set last_at = last_at - interval '2 days' where student_id = $1 and item_id = $2", [who, medQs[1].item_id]);
    const priorSched = (await db.query('select interval_days, due_on, reps, lapses, stability, difficulty from traps.item_schedule where student_id = $1 and item_id = $2', [who, medQs[1].item_id])).rows[0];

    // Now answer medQs[1] sure+correct -> clears concept and updates schedule
    const gClear = await answer(who, medQs[1].item_id, 1, 'sure', 'practice');
    assert.equal(gClear.cleared, true);
    assert.ok((await db.query('select cleared_at from traps.student_concepts where student_id = $1 and concept_id = $2', [who, cId])).rows[0].cleared_at);

    // Undo restores prior schedule and reverts cleared_at back to null
    await call(who, 'traps.undo_last_attempt($1::uuid, $2)', [medQs[1].item_id, 'practice']);
    const restoredSched = (await db.query('select interval_days, due_on, reps, lapses, stability, difficulty from traps.item_schedule where student_id = $1 and item_id = $2', [who, medQs[1].item_id])).rows[0];
    assert.deepEqual(restoredSched, priorSched);
    assert.equal((await db.query('select cleared_at from traps.student_concepts where student_id = $1 and concept_id = $2', [who, cId])).rows[0].cleared_at, null);
  });

  await t.test('Bury hides item from daily_set, queue_items, and next_card until next Asia/Kolkata day', async () => {
    const who = await newId('student');
    const cId = 'SUR-fsrs-1';
    const surQs = qRows.filter((r) => r.concept_id === cId);

    // Log trap so SUR-fsrs-1 is in next_card queue, and answer surQs[0] wrong so it's in recent_mistakes + confident_misses + slipping
    const gt = await call(who, 'traps.log_gt($1, $2, current_date, null, 50, 5)', ['Portal', 'GT Bury']);
    await call(who, 'traps.add_entry($1::uuid, $2, null, null, false)', [gt, cId]);
    await answer(who, surQs[0].item_id, 0, 'sure', 'practice');
    await db.query('update traps.item_schedule set due_on = traps.today() where student_id = $1 and item_id = $2', [who, surQs[0].item_id]);

    assert.equal((await call(who, 'traps.queue_counts()')).slipping, 1);
    assert.equal((await call(who, 'traps.queue_counts()')).recentMistakes, 1);
    assert.equal((await call(who, 'traps.queue_counts()')).confidentMisses, 1);

    // Bury surQs[0]
    const buried = await call(who, 'traps.bury_item($1::uuid, $2)', [surQs[0].item_id, 'daily']);
    assert.equal(buried.itemId, surQs[0].item_id);
    assert.ok(buried.buriedUntil);

    // Hidden from queue_items (all 3 queues), daily_set, and next_card
    assert.deepEqual(await call(who, 'traps.queue_counts()'), {slipping: 0, recentMistakes: 0, confidentMisses: 0});
    const dailyNow = await call(who, 'traps.daily()');
    assert.ok(!dailyNow.items.some((i) => i.itemId === surQs[0].item_id));
    const cardNow = await call(who, 'traps.next_card()');
    assert.notEqual(cardNow?.itemId, surQs[0].item_id);

    // Simulate next Asia/Kolkata day (buried_until <= today): item reappears
    await db.query('update traps.item_deferrals set buried_until = traps.today() where student_id = $1 and item_id = $2', [who, surQs[0].item_id]);
    assert.equal((await call(who, 'traps.queue_counts()')).slipping, 1);
  });

  await t.test('Suspend hides item until explicitly un-suspended and lists it in suspended_items without answer keys', async () => {
    const who = await newId('student');
    const item = qRows[2].item_id;

    await call(who, 'traps.suspend_item($1::uuid, $2)', [item, 'daily']);
    const dailySuspended = await call(who, 'traps.daily()');
    assert.ok(!dailySuspended.items.some((i) => i.itemId === item));

    const paused = await call(who, 'traps.suspended_items()');
    assert.equal(paused.length, 1);
    assert.equal(paused[0].itemId, item);
    assert.ok(!JSON.stringify(paused).includes('answerIndex'));

    await call(who, 'traps.unsuspend_item($1::uuid)', [item]);
    assert.deepEqual(await call(who, 'traps.suspended_items()'), []);
    const dailyRestored = await call(who, 'traps.daily()');
    assert.ok(dailyRestored.items.some((i) => i.itemId === item));
  });

  await t.test('Undo, Bury, and Suspend are rejected in diagnostic/recheck modes and for non-students', async () => {
    const who = await newId('student');
    const diag = await call(who, 'traps.start_diagnostic($1)', ['baseline']);
    const diagItem = diag.items[0].itemId;

    await answer(who, diagItem, 1, 'sure', 'diagnostic');

    // Undo rejected in diagnostic and recheck modes (and no snapshot recorded for diagnostic)
    await assert.rejects(call(who, 'traps.undo_last_attempt($1::uuid, $2)', [diagItem, 'diagnostic']), WRONG_STATE);
    await assert.rejects(call(who, 'traps.undo_last_attempt($1::uuid, $2)', [diagItem, 'recheck']), WRONG_STATE);
    await assert.rejects(call(who, 'traps.undo_last_attempt($1::uuid, $2)', [diagItem, 'daily']), WRONG_STATE);

    // Bury and Suspend rejected in diagnostic/recheck modes and for items in an open diagnostic
    await assert.rejects(call(who, 'traps.bury_item($1::uuid, $2)', [diagItem, 'diagnostic']), WRONG_STATE);
    await assert.rejects(call(who, 'traps.bury_item($1::uuid, $2)', [diagItem, 'recheck']), WRONG_STATE);
    await assert.rejects(call(who, 'traps.bury_item($1::uuid, $2)', [diagItem, 'daily']), WRONG_STATE);
    await assert.rejects(call(who, 'traps.suspend_item($1::uuid, $2)', [diagItem, 'diagnostic']), WRONG_STATE);
    await assert.rejects(call(who, 'traps.suspend_item($1::uuid, $2)', [diagItem, 'recheck']), WRONG_STATE);
    await assert.rejects(call(who, 'traps.suspend_item($1::uuid, $2)', [diagItem, 'daily']), WRONG_STATE);

    // Non-students cannot call any of the new RPCs
    await assert.rejects(call(rev1, 'traps.suspended_items()'), DENIED);
    await assert.rejects(call(rev1, 'traps.bury_item($1::uuid, $2)', [qRows[0].item_id, 'daily']), DENIED);
    await assert.rejects(call(rev1, 'traps.suspend_item($1::uuid, $2)', [qRows[0].item_id, 'daily']), DENIED);
    await assert.rejects(call(rev1, 'traps.unsuspend_item($1::uuid)', [qRows[0].item_id]), DENIED);
    await assert.rejects(call(rev1, 'traps.undo_last_attempt($1::uuid, $2)', [qRows[0].item_id, 'daily']), DENIED);
  });
});
