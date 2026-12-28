import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const OPT_MIGRATION = '202612280100_optimize_progress_with_plan.sql';

function countPlanNodes(node, pred) {
  if (!node) return 0;
  return (pred(node) ? 1 : 0) + (node.Plans ?? []).reduce((sum, child) => sum + countPlanNodes(child, pred), 0);
}

function findPlanNodes(node, pred, out = []) {
  if (!node) return out;
  if (pred(node)) out.push(node);
  for (const child of node.Plans ?? []) findPlanNodes(child, pred, out);
  return out;
}

/**
 * Extracts the main WITH ... SELECT ... FROM ... query inside traps.progress_with_plan
 * and replaces PL/pgSQL local variables with literal/parameterized values so EXPLAIN (ANALYZE, BUFFERS)
 * can inspect the exact SQL execution plan.
 */
function buildExplainQuery(fnDef) {
  const withIdx = fnDef.indexOf('with my_attempts as materialized');
  assert.ok(withIdx !== -1, 'expected with my_attempts as materialized in progress_with_plan');
  const intoIdx = fnDef.indexOf('into v_days', withIdx);
  assert.ok(intoIdx !== -1, 'expected into v_days in progress_with_plan');
  const endIdx = fnDef.indexOf(';', intoIdx);
  assert.ok(endIdx !== -1, 'expected statement terminator after into v_days');

  const beforeInto = fnDef.slice(withIdx, intoIdx);
  const fromClause = fnDef.slice(fnDef.indexOf('from ', intoIdx), endIdx);
  const rawQuery = `${beforeInto}\n${fromClause}`;

  return rawQuery
    .replaceAll('p_student', '$1::uuid')
    .replaceAll('v_now', 'now()')
    .replaceAll('v_day_start', "(traps.today()::timestamp at time zone 'Asia/Kolkata')")
    .replaceAll('v_day_end', "((traps.today() + 1)::timestamp at time zone 'Asia/Kolkata')")
    .replaceAll('v_rushed_ms', '20000')
    .replaceAll('v_target_ms', '63000')
    .replaceAll('v_target_sec', '63');
}

test('progress_with_plan optimization: exact JSONB parity across edge cases, EXPLAIN plan invariants, and scaling speedup', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  const allMigrations = (await readdir('postgres/migrations')).filter((f) => f.endsWith('.sql')).sort();
  const optIndex = allMigrations.indexOf(OPT_MIGRATION);
  assert.ok(optIndex > 0, `expected ${OPT_MIGRATION} in postgres/migrations`);

  for (const file of allMigrations.slice(0, optIndex)) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }

  // Snapshot the pre-optimization traps.progress_with_plan definition into pg_temp for exact parity & benchmark comparison.
  const baselineDef = (
    await db.query("select pg_get_functiondef('traps.progress_with_plan(uuid,int,int)'::regprocedure) as def")
  ).rows[0].def;
  const baselineTempDef = baselineDef.replace(
    'FUNCTION traps.progress_with_plan(',
    'FUNCTION pg_temp.progress_with_plan_baseline(',
  );
  await db.exec(baselineTempDef);
  await db.exec(`
    create function pg_temp.progress_baseline() returns jsonb
    language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
    declare
      v_student uuid;
      v_plan record;
    begin
      if gate.role_of() is distinct from 'student' then
        raise exception 'not permitted' using errcode = '42501';
      end if;
      v_student := gate.actor();
      select * into v_plan from traps.adaptive_daily_plan(v_student);
      return pg_temp.progress_with_plan_baseline(v_student, v_plan.daily_target, v_plan.missed_days);
    end;
    $$;
    grant execute on function pg_temp.progress_baseline() to recall_web, recall_student;
  `);

  // Apply the optimization migration and any subsequent migrations.
  for (const file of allMigrations.slice(optIndex)) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }

  const mkActor = async (role = 'student') => {
    const id = crypto.randomUUID();
    await db.query(
      'insert into gate.members(user_id, role, credential_verified_at) values($1, $2, now())',
      [id, role],
    );
    return id;
  };

  const as = (user, expr, args = [], role = 'recall_web') =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: user})]);
      return tx.query(`select ${expr} as res`, args);
    });

  // Seed 10 subjects, 20 concepts, and 200 published questions (plus 1 unmapped-concept mock question).
  const subjects = [
    'Medicine', 'Surgery', 'Pathology', 'Pharmacology', 'Anatomy',
    'Physiology', 'Biochemistry', 'Microbiology', 'Pediatrics', 'Ophthalmology',
  ];
  for (let c = 0; c < 20; c++) {
    await db.query(
      'insert into traps.concepts(concept_id, subject, title) values($1, $2, $3)',
      [`OPT-c-${c}`, subjects[c % subjects.length], `Opt concept ${c}`],
    );
  }

  const items = [];
  for (let i = 0; i < 200; i++) {
    const itemId = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    const conceptId = `OPT-c-${i % 20}`;
    const isMulti = i % 10 === 9;
    const body = isMulti
      ? {
          itemId: `OPT-q${i}`,
          conceptId,
          title: `Opt Q${i}`,
          stem: `Multi-select vignette ${i}.`,
          formatVersion: 1,
          selectionKind: 'multiple',
          options: [0, 1, 2, 3].map((k) => ({text: `Option ${k}`, rationale: `Rationale ${k}`})),
          answerIndices: [1, 3],
          anchors: [],
        }
      : {
          itemId: `OPT-q${i}`,
          conceptId,
          title: `Opt Q${i}`,
          stem: `Clinical vignette ${i}.`,
          options: [0, 1, 2, 3].map((k) => ({text: `Option ${k}`, rationale: `Rationale ${k}`})),
          answerIndex: 1,
          anchors: [],
        };
    items.push({itemId, versionId, conceptId, isMulti, key: isMulti ? [1, 3] : [1]});
    await db.query("insert into gate.items(id, kind, tier, purpose) values($1, 'question', 'C', 'normal')", [itemId]);
    await db.query('insert into gate.versions(id, item_id, body) values($1, $2, $3::jsonb)', [versionId, itemId, JSON.stringify(body)]);
    await db.query(
      "insert into traps.published(item_id, kind, concept_id, body, version_id) values($1, 'question', $2, $3::jsonb, $4)",
      [itemId, conceptId, JSON.stringify(body), versionId],
    );
  }

  // Also create a version whose conceptId is not in traps.concepts to test coalesce(c.subject, 'General').
  const generalItemId = crypto.randomUUID();
  const generalVersionId = crypto.randomUUID();
  const generalBody = {
    itemId: 'OPT-general-q',
    conceptId: 'UNMAPPED-CONCEPT',
    title: 'General Q',
    stem: 'Unmapped concept vignette.',
    options: [0, 1, 2, 3].map((k) => ({text: `Option ${k}`, rationale: `Rationale ${k}`})),
    answerIndex: 2,
    anchors: [],
  };
  await db.query("insert into gate.items(id, kind, tier, purpose) values($1, 'question', 'C', 'normal')", [generalItemId]);
  await db.query('insert into gate.versions(id, item_id, body) values($1, $2, $3::jsonb)', [generalVersionId, generalItemId, JSON.stringify(generalBody)]);

  const assertParity = async (studentId, label) => {
    const [optRes, baseRes, bundleRes] = await Promise.all([
      as(studentId, 'traps.progress()').then((r) => r.rows[0].res),
      as(studentId, 'pg_temp.progress_baseline()').then((r) => r.rows[0].res),
      as(studentId, 'traps.progress_bundle()').then((r) => r.rows[0].res),
    ]);
    assert.deepEqual(optRes, baseRes, `traps.progress() mismatch for ${label}`);
    assert.deepEqual(bundleRes.progress, baseRes, `traps.progress_bundle().progress mismatch for ${label}`);
    return optRes;
  };

  await t.test('privileges remain revoked and function definition removes window sort and duplicate key parse', async () => {
    const s = await mkActor('student');
    for (const role of ['recall_web', 'recall_student', 'recall_agent', 'recall_lead', 'recall_auth_runtime']) {
      await assert.rejects(as(s, 'traps.progress_with_plan($1::uuid, 20, 0)', [s], role), {code: '42501'});
    }
    const optDef = (
      await db.query("select pg_get_functiondef('traps.progress_with_plan(uuid,int,int)'::regprocedure) as def")
    ).rows[0].def;
    assert.doesNotMatch(optDef, /\bover\s*\(/i, 'progress_with_plan must not use window functions');
    const keyParseMatches = optDef.match(/question_answer_indices\s*\(/gi) ?? [];
    assert.equal(keyParseMatches.length, 1, `expected exactly 1 question_answer_indices call, got ${keyParseMatches.length}`);
  });

  await t.test('exact JSONB parity across all edge cases (empty, single-attempt, 7d retention, null version/elapsed, legacy & tracked mocks, neetpg/inicet)', async () => {
    // 1. Zero attempts & zero mocks.
    const emptyStudent = await mkActor('student');
    const emptyProg = await assertParity(emptyStudent, 'empty dataset');
    assert.equal(emptyProg.answered, 0);
    assert.equal(emptyProg.pacing.measuredCount, 0);
    assert.equal(emptyProg.pacing.avgSecPerQuestion, null);
    assert.deepEqual(emptyProg.pacing.bySubject, []);
    assert.equal(emptyProg.answerChanges.mocksTracked, 0);

    // 2. Rich edge-case student.
    const edgeStudent = await mkActor('student');
    const insertAttempt = (item, opts) =>
      db.query(
        `insert into traps.attempts
           (student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_cleared, elapsed_ms, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, 'sure', $8, $9, $10, (traps.today()::timestamp at time zone 'Asia/Kolkata') + $11::interval)`,
        [
          edgeStudent,
          item.conceptId,
          item.itemId,
          opts.nullVersion ? null : item.versionId,
          opts.correct ? 1 : 0,
          opts.nullVersion ? null : [opts.correct ? 1 : 0],
          opts.correct,
          opts.mode ?? 'practice',
          opts.nullVersion ? null : false,
          opts.elapsedMs ?? null,
          opts.offset,
        ],
      );

    // Single-attempt versions with boundary elapsed_ms values (19999, 20000, 54000, 54001, 63000, 63001) and null elapsed_ms.
    await insertAttempt(items[0], {correct: true, mode: 'daily', elapsedMs: 19999, offset: '1 hour'});
    await insertAttempt(items[1], {correct: false, mode: 'daily', elapsedMs: 20000, offset: '2 hours'});
    await insertAttempt(items[2], {correct: true, mode: 'practice', elapsedMs: 54000, offset: '-1 day + 2 hours'});
    await insertAttempt(items[3], {correct: false, mode: 'practice', elapsedMs: 54001, offset: '-2 days + 2 hours'});
    await insertAttempt(items[4], {correct: true, mode: 'practice', elapsedMs: 63000, offset: '-3 days + 2 hours'});
    await insertAttempt(items[5], {correct: false, mode: 'practice', elapsedMs: 63001, offset: '-4 days + 2 hours'});
    await insertAttempt(items[6], {correct: true, mode: 'practice', elapsedMs: null, offset: '-5 days + 2 hours'});

    // Null version_id attempts separated by > 7 days (must be excluded from retention).
    await insertAttempt(items[7], {nullVersion: true, correct: true, elapsedMs: 30000, offset: '-20 days'});
    await insertAttempt(items[7], {nullVersion: true, correct: true, elapsedMs: null, offset: '-10 days'});

    // 7-day retention revisits: < 7d excluded, exact 7d included, > 7d included, multiple revisits.
    await insertAttempt(items[8], {correct: false, elapsedMs: 40000, offset: '-15 days'});
    await insertAttempt(items[8], {correct: true, elapsedMs: 35000, offset: '-8 days - 1 minute'}); // 6d 23h 59m: excluded
    await insertAttempt(items[8], {correct: true, elapsedMs: 32000, offset: '-8 days'}); // exact 7d: included (correct)
    await insertAttempt(items[8], {correct: false, elapsedMs: 18000, offset: '-2 days'}); // 13d: included (wrong)

    // Submitted mock #1 (NEET-PG): tracked initial_selected_indices, includes R->W, W->R, W->W, unchanged, multi-select, null elapsed_ms with initial_selected_indices, unanswered row, and unmapped concept ('General').
    const mock1 = crypto.randomUUID();
    const sections = JSON.stringify([{index: 0, label: 'Part A', startIndex: 0, endIndex: 7}]);
    const m1Items = [...items.slice(0, 6).map((x) => x.itemId), items[9].itemId, generalItemId];
    const m1Versions = [...items.slice(0, 6).map((x) => x.versionId), items[9].versionId, generalVersionId];
    await db.query(
      `insert into traps.mock_sessions(id, student_id, profile_id, started_at, deadline_at, submitted_at, item_ids, version_ids, sections)
       values($1, $2, 'neet-pg', now() - interval '5 days', now() - interval '5 days' + interval '3 hours', now() - interval '5 days' + interval '2 hours', $3::uuid[], $4::uuid[], $5::jsonb)`,
      [mock1, edgeStudent, m1Items, m1Versions, sections],
    );
    await db.query(
      `insert into traps.mock_answers(session_id, item_index, item_id, version_id, selected_indices, initial_selected_indices, change_count, confidence, marked, visited, elapsed_ms)
       values
         ($1, 0, $2, $3, array[0], array[1], 1, 'sure', false, true, 15000),      -- R->W (-5), rushed wrong
         ($1, 1, $4, $5, array[1], array[0], 1, 'unsure', false, true, 45000),    -- W->R (+5), onPace correct
         ($1, 2, $6, $7, array[2], array[0], 1, 'guess', false, true, 70000),     -- W->W (0), overtime wrong
         ($1, 3, $8, $9, array[1], array[1], 0, 'sure', false, true, 55000),      -- unchanged, onPace (neetpg) / overtime (inicet)
         ($1, 4, $10, $11, array[0], array[1], 1, 'sure', false, true, null),     -- R->W (-5), null elapsed_ms (switch only, not pacing)
         ($1, 5, $12, $13, '{}'::int[], array[1], 1, 'sure', false, true, 25000), -- unanswered (excluded from both)
         ($1, 6, $14, $15, array[1,3], array[1], 1, 'sure', false, true, 50000),  -- multi-select W->R (+5)
         ($1, 7, $16, $17, array[2], array[0], 1, 'sure', false, true, 80000)`,   // General subject W->R (+5), overtime correct
      [
        mock1,
        items[0].itemId, items[0].versionId,
        items[1].itemId, items[1].versionId,
        items[2].itemId, items[2].versionId,
        items[3].itemId, items[3].versionId,
        items[4].itemId, items[4].versionId,
        items[5].itemId, items[5].versionId,
        items[9].itemId, items[9].versionId,
        generalItemId, generalVersionId,
      ],
    );

    // Submitted mock #2 (INI-CET): legacy mock with NULL initial_selected_indices (pacing only, excluded from answerChanges).
    const mock2 = crypto.randomUUID();
    await db.query(
      `insert into traps.mock_sessions(id, student_id, profile_id, started_at, deadline_at, submitted_at, item_ids, version_ids, sections)
       values($1, $2, 'ini-cet', now() - interval '3 days', now() - interval '3 days' + interval '3 hours', now() - interval '3 days' + interval '2 hours', $3::uuid[], $4::uuid[], $5::jsonb)`,
      [mock2, edgeStudent, [items[10].itemId, items[11].itemId], [items[10].versionId, items[11].versionId], JSON.stringify([{index: 0, label: 'Part A', startIndex: 0, endIndex: 1}])],
    );
    await db.query(
      `insert into traps.mock_answers(session_id, item_index, item_id, version_id, selected_indices, initial_selected_indices, change_count, confidence, marked, visited, elapsed_ms)
       values
         ($1, 0, $2, $3, array[1], null, 0, 'sure', false, true, 19000),
         ($1, 1, $4, $5, array[0], null, 0, 'sure', false, true, null)`,
      [mock2, items[10].itemId, items[10].versionId, items[11].itemId, items[11].versionId],
    );

    // Submitted mock #3 (INI-CET): tracked switches to verify INI-CET 4/3 flip_marks rounding.
    const mock3 = crypto.randomUUID();
    await db.query(
      `insert into traps.mock_sessions(id, student_id, profile_id, started_at, deadline_at, submitted_at, item_ids, version_ids, sections)
       values($1, $2, 'ini-cet', now() - interval '2 days', now() - interval '2 days' + interval '3 hours', now() - interval '2 days' + interval '2 hours', $3::uuid[], $4::uuid[], $5::jsonb)`,
      [mock3, edgeStudent, [items[12].itemId], [items[12].versionId], JSON.stringify([{index: 0, label: 'Part A', startIndex: 0, endIndex: 0}])],
    );
    await db.query(
      `insert into traps.mock_answers(session_id, item_index, item_id, version_id, selected_indices, initial_selected_indices, change_count, confidence, marked, visited, elapsed_ms)
       values ($1, 0, $2, $3, array[0], array[1], 1, 'sure', false, true, 54001)`,
      [mock3, items[12].itemId, items[12].versionId],
    );

    // Unsubmitted mock #4 (must be completely ignored).
    const mock4 = crypto.randomUUID();
    await db.query(
      `insert into traps.mock_sessions(id, student_id, profile_id, started_at, deadline_at, submitted_at, item_ids, version_ids, sections)
       values($1, $2, 'neet-pg', now() - interval '1 hour', now() + interval '2 hours', null, $3::uuid[], $4::uuid[], $5::jsonb)`,
      [mock4, edgeStudent, [items[13].itemId], [items[13].versionId], JSON.stringify([{index: 0, label: 'Part A', startIndex: 0, endIndex: 0}])],
    );
    await db.query(
      `insert into traps.mock_answers(session_id, item_index, item_id, version_id, selected_indices, initial_selected_indices, change_count, confidence, marked, visited, elapsed_ms)
       values ($1, 0, $2, $3, array[0], array[1], 1, 'sure', false, true, 12000)`,
      [mock4, items[13].itemId, items[13].versionId],
    );

    // Test with NEET-PG preference (targetSec = 63).
    await as(edgeStudent, 'traps.set_prefs($1, $2, $3)', ['neetpg', true, null]);
    const neetProg = await assertParity(edgeStudent, 'edge cases (neetpg)');
    assert.equal(neetProg.pacing.targetSec, 63);
    assert.deepEqual(neetProg.retention, {answered: 2, correct: 1});
    assert.equal(neetProg.answerChanges.mocksTracked, 2);
    assert.equal(neetProg.answerChanges.trackedCount, 8);
    assert.ok(neetProg.pacing.bySubject.some((s) => s.subject === 'General'));

    // Test with INI-CET preference (targetSec = 54).
    await as(edgeStudent, 'traps.set_prefs($1, $2, $3)', ['inicet', true, null]);
    const inicetProg = await assertParity(edgeStudent, 'edge cases (inicet)');
    assert.equal(inicetProg.pacing.targetSec, 54);
    assert.ok(inicetProg.pacing.buckets.overtime.count > neetProg.pacing.buckets.overtime.count);
  });

  await t.test('EXPLAIN (ANALYZE, BUFFERS) eliminates WindowAgg, attempt Sort, and duplicate mock scan at 2,000 and 10,000 attempts with 5 mocks', async () => {
    const optDef = (
      await db.query("select pg_get_functiondef('traps.progress_with_plan(uuid,int,int)'::regprocedure) as def")
    ).rows[0].def;
    const explainSql = buildExplainQuery(optDef);

    const seedHeavyStudent = async (attemptCount, mockCount) => {
      const student = await mkActor('student');
      // Bulk insert attempts via generate_series for speed.
      await db.query(
        `with q as (
           select item_id, version_id, concept_id, row_number() over (order by item_id) - 1 as idx
           from traps.published where kind = 'question'
         ),
         qc as (select count(*)::int as n from q)
         insert into traps.attempts
           (student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_cleared, elapsed_ms, created_at)
         select
           $1,
           q.concept_id,
           q.item_id,
           case when g % 50 = 0 then null else q.version_id end,
           case when g % 3 = 0 then 0 else 1 end,
           case when g % 50 = 0 then null else array[case when g % 3 = 0 then 0 else 1 end] end,
           (g % 3 <> 0),
           'sure',
           case when g % 2 = 0 then 'daily' else 'practice' end,
           case when g % 50 = 0 then null else false end,
           case when g % 25 = 0 then null else 15000 + (g % 75) * 1000 end,
           (traps.today()::timestamp at time zone 'Asia/Kolkata') - ((($2 - g) * interval '12 minutes'))
         from generate_series(1, $2) g
         cross join qc
         join q on q.idx = (g % qc.n)`,
        [student, attemptCount],
      );

      const allItemIds = items.map((x) => x.itemId);
      const allVersionIds = items.map((x) => x.versionId);
      const sections = JSON.stringify([{index: 0, label: 'Part A', startIndex: 0, endIndex: items.length - 1}]);
      for (let m = 0; m < mockCount; m++) {
        const sessionId = crypto.randomUUID();
        const profile = m % 2 === 0 ? 'neet-pg' : 'ini-cet';
        await db.query(
          `insert into traps.mock_sessions(id, student_id, profile_id, started_at, deadline_at, submitted_at, item_ids, version_ids, sections)
           values($1, $2, $3, now() - interval '${10 + m} days', now() - interval '${10 + m} days' + interval '3 hours', now() - interval '${10 + m} days' + interval '2 hours', $4::uuid[], $5::uuid[], $6::jsonb)`,
          [sessionId, student, profile, allItemIds, allVersionIds, sections],
        );
        const mockVals = [];
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          const sel = i % 3 === 0 ? 'array[0]' : `array[${it.key.join(',')}]`;
          const initSel = m === 0 ? 'null' : (i % 5 === 0 ? 'array[0]' : `array[${it.key.join(',')}]`);
          const elapsed = 15000 + (i % 70) * 1000;
          mockVals.push(`('${sessionId}', ${i}, '${it.itemId}', '${it.versionId}', ${sel}, ${initSel}, ${i % 5 === 0 ? 1 : 0}, 'sure', false, true, ${elapsed})`);
        }
        await db.exec(
          `insert into traps.mock_answers(session_id, item_index, item_id, version_id, selected_indices, initial_selected_indices, change_count, confidence, marked, visited, elapsed_ms)
           values ${mockVals.join(',')}`,
        );
      }

      await db.exec('analyze traps.attempts; analyze traps.mock_sessions; analyze traps.mock_answers; analyze gate.versions;');
      return student;
    };

    for (const [attemptCount, mockCount] of [[2000, 5], [10000, 5]]) {
      const student = await seedHeavyStudent(attemptCount, mockCount);
      await assertParity(student, `${attemptCount} attempts, ${mockCount} mocks`);

      const plan = (await db.query(`explain (analyze, buffers, format json) ${explainSql}`, [student])).rows[0]['QUERY PLAN'][0];
      const windowNodes = countPlanNodes(plan.Plan, (n) => n['Node Type'] === 'WindowAgg');
      const mockAnswerScans = countPlanNodes(plan.Plan, (n) => n['Relation Name'] === 'mock_answers');
      const versionScans = countPlanNodes(plan.Plan, (n) => n['Relation Name'] === 'versions');
      const attemptScans = countPlanNodes(plan.Plan, (n) => n['Relation Name'] === 'attempts');
      // Ensure no Sort node sorts the full attempt stream (actual rows > 100).
      const heavySortNodes = findPlanNodes(
        plan.Plan,
        (n) => n['Node Type'] === 'Sort' && (n['Actual Rows'] ?? 0) > 100,
      );

      assert.equal(windowNodes, 0, `expected 0 WindowAgg nodes at ${attemptCount} attempts, got ${windowNodes}`);
      assert.equal(heavySortNodes.length, 0, `expected 0 full-attempt Sort nodes at ${attemptCount} attempts, got ${JSON.stringify(heavySortNodes)}`);
      assert.equal(mockAnswerScans, 1, `expected 1 scan of mock_answers at ${attemptCount} attempts, got ${mockAnswerScans}`);
      assert.equal(versionScans, 1, `expected 1 scan of gate.versions at ${attemptCount} attempts, got ${versionScans}`);
      assert.equal(attemptScans, 1, `expected 1 scan of traps.attempts at ${attemptCount} attempts, got ${attemptScans}`);

      if (process.env.RECALL_BENCH === '1') {
        // Warm up both functions once, then measure 5 alternating iterations.
        await as(student, 'pg_temp.progress_baseline()');
        await as(student, 'traps.progress()');
        const baseSamples = [];
        const optSamples = [];
        for (let r = 0; r < 5; r++) {
          const t0 = performance.now();
          await as(student, 'pg_temp.progress_baseline()');
          baseSamples.push(performance.now() - t0);

          const t1 = performance.now();
          await as(student, 'traps.progress()');
          optSamples.push(performance.now() - t1);
        }
        const median = (arr) => [...arr].sort((a, b) => a - b)[Math.floor(arr.length / 2)];
        const baseP50 = median(baseSamples);
        const optP50 = median(optSamples);
        assert.ok(
          optP50 < baseP50 * 0.6,
          `expected >=40% p50 speedup at ${attemptCount} attempts + ${mockCount} mocks: baseline=${baseP50.toFixed(2)}ms, optimized=${optP50.toFixed(2)}ms`,
        );
      }
    }
  });
});
