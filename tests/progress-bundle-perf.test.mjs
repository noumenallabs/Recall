import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const OPT_MIGRATION = '202612290105_consolidate_progress_bundle_and_subject_readiness.sql';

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

function parseSharedHits(rows) {
  const line = rows.map((r) => r['QUERY PLAN']).find((l) => /^\s*Buffers:/.test(l));
  const m = line && /shared hit=(\d+)/.exec(line);
  return m ? Number(m[1]) : Infinity;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function buildProgressBundleExplainQuery(fnDef) {
  const withIdx = fnDef.indexOf('with my_attempts as materialized');
  assert.ok(withIdx !== -1, 'expected with my_attempts as materialized in progress_bundle');
  const intoIdx = fnDef.indexOf('into\n', withIdx);
  const intoPos = intoIdx !== -1 ? intoIdx : fnDef.indexOf('into ', withIdx);
  assert.ok(intoPos !== -1, 'expected into clause in progress_bundle');
  const fromIdx = fnDef.indexOf('from recent_days rd', intoPos);
  assert.ok(fromIdx !== -1, 'expected from recent_days rd in progress_bundle');
  const endIdx = fnDef.indexOf(';', fromIdx);
  assert.ok(endIdx !== -1, 'expected statement terminator after from recent_days rd');

  const rawQuery = `${fnDef.slice(withIdx, intoPos)}\n${fnDef.slice(fromIdx, endIdx)}`;
  return rawQuery
    .replaceAll('v_student', '$1::uuid')
    .replaceAll('v_today', 'traps.today()')
    .replaceAll('v_now', 'now()')
    .replaceAll('v_day_start', "(traps.today()::timestamp at time zone 'Asia/Kolkata')")
    .replaceAll('v_day_end', "((traps.today() + 1)::timestamp at time zone 'Asia/Kolkata')")
    .replaceAll('v_activity_start', "((traps.today() - 59)::timestamp at time zone 'Asia/Kolkata')")
    .replaceAll('v_rushed_ms', '20000')
    .replaceAll('v_target_ms', '63000')
    .replaceAll('v_target_sec', '63')
    .replaceAll('v_horizon', '30');
}

function buildSubjectReadinessExplainQuery(fnDef) {
  const withIdx = fnDef.indexOf('with totals as');
  assert.ok(withIdx !== -1, 'expected with totals as in subject_readiness');
  const endIdx = fnDef.indexOf("), '[]'::jsonb);", withIdx);
  assert.ok(endIdx !== -1, 'expected end of subject_readiness query');

  return fnDef
    .slice(withIdx, endIdx)
    .replaceAll('v_student', '$1::uuid')
    .replaceAll('v_today', 'traps.today()')
    .replaceAll('v_horizon', '30');
}

test('progress_bundle consolidation & subject_readiness inversion: parity, EXPLAIN invariants, buffer hits, and p50 speedup', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  const allMigrations = (await readdir('postgres/migrations')).filter((f) => f.endsWith('.sql')).sort();
  const optIndex = allMigrations.indexOf(OPT_MIGRATION);
  assert.ok(optIndex > 0, `expected ${OPT_MIGRATION} in postgres/migrations`);

  for (const file of allMigrations.slice(0, optIndex)) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }

  // Snapshot pre-migration subject_readiness() and progress_bundle() into pg_temp for exact parity & benchmark comparison.
  const baseReadinessDef = (
    await db.query("select pg_get_functiondef('traps.subject_readiness()'::regprocedure) as def")
  ).rows[0].def;
  const baseReadinessTempDef = baseReadinessDef.replace(
    'FUNCTION traps.subject_readiness()',
    'FUNCTION pg_temp.subject_readiness_baseline()',
  );
  await db.exec(baseReadinessTempDef);
  await db.exec('grant execute on function pg_temp.subject_readiness_baseline() to recall_web, recall_student;');

  const baseBundleDef = (
    await db.query("select pg_get_functiondef('traps.progress_bundle()'::regprocedure) as def")
  ).rows[0].def;
  const baseBundleTempDef = baseBundleDef
    .replace('FUNCTION traps.progress_bundle()', 'FUNCTION pg_temp.progress_bundle_baseline()')
    .replace('traps.subject_readiness()', 'pg_temp.subject_readiness_baseline()');
  await db.exec(baseBundleTempDef);
  await db.exec('grant execute on function pg_temp.progress_bundle_baseline() to recall_web, recall_student;');

  // Apply the consolidation migration and any subsequent migrations.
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

  // Seed 10 subjects, 50 concepts, and 1,000 published questions (matching Phase 1 benchmark scale).
  const subjects = [
    'Medicine', 'Surgery', 'Pathology', 'Pharmacology', 'Anatomy',
    'Physiology', 'Biochemistry', 'Microbiology', 'Pediatrics', 'Ophthalmology',
  ];
  for (let c = 0; c < 50; c++) {
    await db.query(
      'insert into traps.concepts(concept_id, subject, title) values($1, $2, $3)',
      [`PBF-c-${c}`, subjects[c % subjects.length], `PB concept ${c}`],
    );
  }

  const items = [];
  const itemIds = [];
  const versionIds = [];
  const conceptIds = [];
  const bodies = [];
  for (let i = 0; i < 1000; i++) {
    const itemId = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    const conceptId = `PBF-c-${i % 50}`;
    const subject = subjects[(i % 50) % subjects.length];
    const isMulti = i % 25 === 24;
    const body = isMulti
      ? {
          itemId: `PB-q${i}`,
          conceptId,
          title: `PB Q${i}`,
          stem: `Multi-select clinical vignette ${i}.`,
          formatVersion: 1,
          selectionKind: 'multiple',
          options: [0, 1, 2, 3].map((k) => ({text: `Option ${k}`, rationale: `Rationale ${k}`})),
          answerIndices: [1, 3],
          anchors: [],
        }
      : {
          itemId: `PB-q${i}`,
          conceptId,
          title: `PB Q${i}`,
          stem: `Clinical vignette ${i}.`,
          options: [0, 1, 2, 3].map((k) => ({text: `Option ${k}`, rationale: `Rationale ${k}`})),
          answerIndex: 1,
          anchors: [],
        };
    items.push({itemId, versionId, conceptId, subject, isMulti, key: isMulti ? [1, 3] : [1]});
    itemIds.push(itemId);
    versionIds.push(versionId);
    conceptIds.push(conceptId);
    bodies.push(JSON.stringify(body));
  }

  await db.query(
    `insert into gate.items(id, kind, tier, purpose)
     select id, 'question', 'C', 'normal' from unnest($1::uuid[]) as id`,
    [itemIds],
  );
  await db.query(
    `insert into gate.versions(id, item_id, body)
     select v, i, b::jsonb from unnest($1::uuid[], $2::uuid[], $3::text[]) as t(v, i, b)`,
    [versionIds, itemIds, bodies],
  );
  await db.query(
    `insert into traps.published(item_id, kind, concept_id, body, version_id)
     select i, 'question', c, b::jsonb, v from unnest($1::uuid[], $2::text[], $3::text[], $4::uuid[]) as t(i, c, b, v)`,
    [itemIds, conceptIds, bodies, versionIds],
  );

  // Unmapped-concept question for mock answer parity ('General' subject fallback).
  const generalItemId = crypto.randomUUID();
  const generalVersionId = crypto.randomUUID();
  const generalBody = {
    itemId: 'PB-general-q',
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
    const [optBundle, baseBundle, optReadiness, baseReadiness] = await Promise.all([
      as(studentId, 'traps.progress_bundle()').then((r) => r.rows[0].res),
      as(studentId, 'pg_temp.progress_bundle_baseline()').then((r) => r.rows[0].res),
      as(studentId, 'traps.subject_readiness()').then((r) => r.rows[0].res),
      as(studentId, 'pg_temp.subject_readiness_baseline()').then((r) => r.rows[0].res),
    ]);
    assert.deepEqual(optReadiness, baseReadiness, `traps.subject_readiness() mismatch for ${label}`);
    assert.deepEqual(optBundle, baseBundle, `traps.progress_bundle() mismatch for ${label}`);
    assert.deepEqual(optBundle.readiness, optReadiness, `progress_bundle().readiness mismatch for ${label}`);
    return optBundle;
  };

  await t.test('function definitions and grants satisfy structural invariants', async () => {
    const readinessDef = (
      await db.query("select pg_get_functiondef('traps.subject_readiness()'::regprocedure) as def")
    ).rows[0].def;
    assert.doesNotMatch(readinessDef, /from\s+pub\b[\s\S]*left\s+join/i, 'subject_readiness must not left-join full published bank');
    assert.match(readinessDef, /\bsqrt\s*\(/i, 'subject_readiness must use sqrt(');
    assert.doesNotMatch(readinessDef, /\bpower\s*\(/i, 'subject_readiness must not use power(');

    const bundleDef = (
      await db.query("select pg_get_functiondef('traps.progress_bundle()'::regprocedure) as def")
    ).rows[0].def;
    assert.doesNotMatch(bundleDef, /\bover\s*\(/i, 'progress_bundle must not use window functions');
    assert.match(bundleDef, /\bsqrt\s*\(/i, 'progress_bundle readiness must use sqrt(');
    assert.doesNotMatch(bundleDef, /\bpower\s*\(/i, 'progress_bundle must not use power(');

    // Role grants: recall_web and recall_student have execute on progress_bundle(); recall_web can call standalone RPCs.
    const student = await mkActor('student');
    const privRows = (await db.query(
      `select r.rolname,
         has_function_privilege(r.rolname, 'traps.progress_bundle()'::regprocedure, 'execute') as bundle_exec,
         has_function_privilege(r.rolname, 'traps.subject_readiness()'::regprocedure, 'execute') as readiness_exec
       from (values ('recall_web'), ('recall_student'), ('public')) r(rolname)`,
    )).rows;
    const privByRole = Object.fromEntries(privRows.map((r) => [r.rolname, r]));
    assert.equal(privByRole.recall_web.bundle_exec, true);
    assert.equal(privByRole.recall_student.bundle_exec, true);
    assert.equal(privByRole.public.bundle_exec, false);
    assert.equal(privByRole.recall_web.readiness_exec, true);
    assert.equal(privByRole.public.readiness_exec, false);

    const byWebRole = (await as(student, 'traps.progress_bundle()', [], 'recall_web')).rows[0].res;
    assert.ok(byWebRole.progress && byWebRole.home && byWebRole.readiness && byWebRole.activity);
    assert.ok((await as(student, 'traps.progress()')).rows[0].res);
    assert.ok((await as(student, 'traps.activity(60)')).rows[0].res);
    assert.ok((await as(student, 'traps.subject_readiness()')).rows[0].res);
  });

  await t.test('exact JSONB parity across empty, partial, deferred, and mock-attempt student states', async () => {
    // 1. Empty / fresh student
    const emptyStudent = await mkActor('student');
    const emptyRes = await assertParity(emptyStudent, 'empty student');
    assert.equal(emptyRes.progress.answered, 0);
    assert.equal(emptyRes.progress.dueToday, 0);
    assert.equal(emptyRes.home.dueNow, 0);
    assert.equal(emptyRes.home.blindSpots.count, 0);
    assert.deepEqual(emptyRes.home.missReasons, {});
    assert.equal(emptyRes.activity.length, 60);
    assert.ok(emptyRes.readiness.every((r) => r.band === 'insufficient' && r.total === 100));

    // 2. Partial + deferred + mock-attempt student
    const student = await mkActor('student');
    const today = (await db.query('select traps.today()::text as d')).rows[0].d;

    const insertAttempt = (item, opts) =>
      db.query(
        `insert into traps.attempts
           (student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, miss_reason, mode, result_cleared, elapsed_ms, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, false, $11, (traps.today()::timestamp at time zone 'Asia/Kolkata') + $12::interval)`,
        [
          student,
          item.conceptId,
          item.itemId,
          opts.nullVersion ? null : item.versionId,
          opts.correct ? 1 : 0,
          opts.nullVersion ? null : [opts.correct ? 1 : 0],
          opts.correct,
          opts.confidence ?? 'sure',
          opts.missReason ?? null,
          opts.mode ?? 'practice',
          opts.elapsedMs ?? null,
          opts.offset,
        ],
      );

    const insertSchedule = (item, intervalDays, dueOffsetDays, lastOffsetDays) =>
      db.query(
        `insert into traps.item_schedule(student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
         values ($1, $2, $3, $4, traps.today() + $5::int, 2, 0, (traps.today()::timestamp at time zone 'Asia/Kolkata') - ($6::int || ' days')::interval)`,
        [student, item.itemId, item.conceptId, intervalDays, dueOffsetDays, lastOffsetDays],
      );

    // Medicine: 12 studied items -> ready band (>=80), varied due dates, plus 1 suspended and 1 active buried and 1 expired buried.
    const medItems = items.filter((it) => it.subject === 'Medicine');
    for (let i = 0; i < 12; i++) {
      const it = medItems[i];
      await insertAttempt(it, {
        correct: i < 10,
        confidence: 'sure',
        missReason: i === 10 ? 'trap' : i === 11 ? 'misread' : null,
        mode: i < 4 ? 'daily' : 'practice',
        elapsedMs: 15000 + i * 5000,
        offset: i === 0 ? '2 hours' : `-${i} days + 1 hour`,
      });
      await insertSchedule(it, 120, i < 5 ? 0 : i < 8 ? 3 : 25, i);
    }
    // 7-day retention revisit on medItems[0]
    await insertAttempt(medItems[0], {correct: false, elapsedMs: 30000, offset: '-14 days'});
    // Old miss reason (> 30 days ago, must be excluded from missReasons)
    await insertAttempt(medItems[12], {correct: false, confidence: 'guess', missReason: 'didnt_know', offset: '-45 days'});

    // Deferrals on due Medicine items (including a blind spot item medItems[10] & medItems[11]):
    // - medItems[0]: due today, suspended -> excluded from home.dueNow, included in progress.dueToday & readiness[].dueNow
    await db.query(
      `insert into traps.item_deferrals(student_id, item_id, suspended_at, suspend_reason)
       values ($1, $2, now(), 'manual')`,
      [student, medItems[0].itemId],
    );
    // - medItems[1]: due today, active buried (buried_until > today) -> excluded from home.dueNow
    await db.query(
      `insert into traps.item_deferrals(student_id, item_id, buried_until)
       values ($1, $2, $3::date + 2)`,
      [student, medItems[1].itemId, today],
    );
    // - medItems[2]: due today, expired buried (buried_until <= today) -> INCLUDED in home.dueNow
    await db.query(
      `insert into traps.item_deferrals(student_id, item_id, buried_until)
       values ($1, $2, $3::date)`,
      [student, medItems[2].itemId, today],
    );
    // - medItems[10]: confident miss (blind spot), suspended -> excluded from home.blindSpots
    await db.query(
      `insert into traps.item_deferrals(student_id, item_id, suspended_at, suspend_reason)
       values ($1, $2, now(), 'manual')`,
      [student, medItems[10].itemId],
    );

    // Surgery: 10 studied items with short intervals -> weak band (<60)
    const surgItems = items.filter((it) => it.subject === 'Surgery');
    for (let i = 0; i < 10; i++) {
      await insertAttempt(surgItems[i], {
        correct: false,
        confidence: 'sure',
        missReason: 'mixed_up',
        elapsedMs: 70000,
        offset: `-${i + 1} days`,
      });
      await insertSchedule(surgItems[i], 1, -1, 5);
    }

    // Pathology: 10 studied items with medium intervals -> close band (60..79)
    const pathItems = items.filter((it) => it.subject === 'Pathology');
    for (let i = 0; i < 10; i++) {
      await insertAttempt(pathItems[i], {
        correct: true,
        confidence: 'sure',
        elapsedMs: 40000,
        offset: `-${i + 2} days`,
      });
      await insertSchedule(pathItems[i], 15, 10, 2);
    }

    // Pharmacology: 9 studied items -> insufficient (<10)
    const pharmItems = items.filter((it) => it.subject === 'Pharmacology');
    for (let i = 0; i < 9; i++) {
      await insertAttempt(pharmItems[i], {correct: true, elapsedMs: 30000, offset: `-${i + 1} days`});
      await insertSchedule(pharmItems[i], 30, 15, 1);
    }

    // Submitted mock with tracked answer changes + unmapped concept ('General') + null elapsed_ms
    const mockId = crypto.randomUUID();
    const mItems = [medItems[0].itemId, medItems[1].itemId, surgItems[0].itemId, generalItemId];
    const mVersions = [medItems[0].versionId, medItems[1].versionId, surgItems[0].versionId, generalVersionId];
    await db.query(
      `insert into traps.mock_sessions
         (id, student_id, profile_id, started_at, deadline_at, submitted_at, item_ids, version_ids, sections)
       values ($1, $2, 'neet-pg', now() - interval '2 hours', now() - interval '1 hour', now() - interval '90 minutes', $3::uuid[], $4::uuid[], $5::jsonb)`,
      [mockId, student, mItems, mVersions, JSON.stringify([{index: 0, label: 'Part A', startIndex: 0, endIndex: 3}])],
    );
    await db.query(
      `insert into traps.mock_answers(session_id, item_index, item_id, version_id, selected_indices, initial_selected_indices, change_count, confidence, marked, visited, elapsed_ms)
       values
         ($1, 0, $2, $3, '{0}', '{1}', 1, 'sure', false, true, 25000),
         ($1, 1, $4, $5, '{1}', '{0}', 1, 'unsure', false, true, null),
         ($1, 2, $6, $7, '{2}', '{0}', 1, 'guess', false, true, 68000),
         ($1, 3, $8, $9, '{2}', '{2}', 0, 'sure', false, true, 18000)`,
      [mockId, mItems[0], mVersions[0], mItems[1], mVersions[1], mItems[2], mVersions[2], mItems[3], mVersions[3]],
    );

    const resDefault = await assertParity(student, 'deferred + mock student (default neetpg, 30d horizon)');
    assert.ok(resDefault.progress.dueToday > resDefault.home.dueNow, 'progress.dueToday must remain un-deferred while home.dueNow excludes active deferrals');
    assert.equal(resDefault.progress.dueToday - resDefault.home.dueNow, 2, '1 suspended + 1 active buried excluded from home.dueNow');
    const medReadiness = resDefault.readiness.find((r) => r.subject === 'Medicine');
    assert.equal(medReadiness.dueNow, 5, 'readiness[].dueNow must remain un-deferred');
    assert.equal(medReadiness.band, 'ready');
    assert.equal(resDefault.readiness.find((r) => r.subject === 'Surgery').band, 'weak');
    assert.equal(resDefault.readiness.find((r) => r.subject === 'Pharmacology').band, 'insufficient');
    assert.equal(resDefault.home.blindSpots.subjects.find((s) => s.subject === 'Medicine')?.count, 1, 'suspended blind spot excluded, active blind spot retained');
    assert.equal(resDefault.progress.answerChanges.mocksTracked, 1);

    // Switch to inicet + custom target_sitting (15 days out) and >365 days out
    await db.query(
      `insert into traps.prefs(student_id, exam, target_sitting)
       values ($1, 'inicet', $2::date + 15)
       on conflict (student_id) do update set exam = excluded.exam, target_sitting = excluded.target_sitting`,
      [student, today],
    );
    await assertParity(student, 'inicet + 15d target_sitting');

    await db.query('update traps.prefs set target_sitting = $2::date + 500 where student_id = $1', [student, today]);
    await assertParity(student, 'inicet + >365d clamped target_sitting');
  });

  await t.test('heavy-history parity, EXPLAIN (ANALYZE, BUFFERS) single-scan invariants, and PGlite p50 benchmark', async () => {
    const seedHeavyStudent = async (attemptCount, scheduleCount) => {
      const s = await mkActor('student');
      await db.query(
        `insert into traps.attempts
           (student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, miss_reason, mode, result_cleared, elapsed_ms, created_at)
         select
           $1,
           'PBF-c-' || ((g % 50)::text),
           ($2::uuid[])[(g % 1000) + 1],
           ($3::uuid[])[(g % 1000) + 1],
           case when g % 3 = 0 then 0 else 1 end,
           array[case when g % 3 = 0 then 0 else 1 end],
           (g % 3 <> 0),
           case when g % 4 = 0 then 'sure' else 'guess' end,
           case when g % 3 = 0 then (array['trap', 'didnt_know', 'misread', 'mixed_up'])[(g % 4) + 1] else null end,
           case when g % 5 = 0 then 'daily' else 'practice' end,
           false,
           15000 + (g % 70) * 1000,
           (traps.today()::timestamp at time zone 'Asia/Kolkata') - (((g % 90)::text || ' days')::interval) + (((g % 12)::text || ' hours')::interval)
         from generate_series(0, $4 - 1) g`,
        [s, itemIds, versionIds, attemptCount],
      );
      await db.query(
        `insert into traps.item_schedule
           (student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
         select
           $1,
           ($2::uuid[])[g + 1],
           'PBF-c-' || ((g % 50)::text),
           1 + (g % 60),
           traps.today() + ((g % 30) - 10),
           1 + (g % 5),
           g % 3,
           (traps.today()::timestamp at time zone 'Asia/Kolkata') - (((g % 20)::text || ' days')::interval)
         from generate_series(0, $3 - 1) g`,
        [s, itemIds, scheduleCount],
      );
      await db.exec('analyze traps.attempts; analyze traps.item_schedule; analyze traps.published; analyze traps.concepts; analyze traps.item_deferrals;');
      return s;
    };

    // Scale 1: Seeded benchmark scale (1,000 questions, 400 attempts, 250 scheduled)
    const seededStudent = await seedHeavyStudent(400, 250);
    await assertParity(seededStudent, 'seeded scale (1,000 Q / 400 attempts)');

    // EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) on consolidated progress_bundle query
    const bundleFnDef = (
      await db.query("select pg_get_functiondef('traps.progress_bundle()'::regprocedure) as def")
    ).rows[0].def;
    const bundleExplainSql = buildProgressBundleExplainQuery(bundleFnDef);
    const bundlePlan = (
      await db.query(`explain (analyze, buffers, format json) ${bundleExplainSql}`, [seededStudent])
    ).rows[0]['QUERY PLAN'][0].Plan;

    const attemptScans = countPlanNodes(bundlePlan, (n) => n['Relation Name'] === 'attempts');
    const scheduleScans = countPlanNodes(bundlePlan, (n) => n['Relation Name'] === 'item_schedule');
    const windowNodes = countPlanNodes(bundlePlan, (n) => n['Node Type'] === 'WindowAgg');
    const totalsCteNodes = findPlanNodes(bundlePlan, (n) => n['Subplan Name'] === 'CTE totals');
    const totalsPubScans = totalsCteNodes.reduce(
      (sum, cte) => sum + countPlanNodes(cte, (n) => n['Relation Name'] === 'published'),
      0,
    );
    const fullBankLeftJoins = findPlanNodes(
      bundlePlan,
      (n) => n['Join Type'] === 'Left' && (n['Actual Rows'] ?? 0) >= 500,
    );
    assert.equal(attemptScans, 1, `expected 1 scan of traps.attempts in progress_bundle, got ${attemptScans}`);
    assert.equal(scheduleScans, 1, `expected 1 scan of traps.item_schedule in progress_bundle, got ${scheduleScans}`);
    assert.equal(windowNodes, 0, `expected 0 WindowAgg nodes in progress_bundle, got ${windowNodes}`);
    assert.equal(totalsCteNodes.length, 1, `expected 1 totals CTE in progress_bundle, got ${totalsCteNodes.length}`);
    assert.equal(totalsPubScans, 1, `expected 1 traps.published scan inside totals CTE, got ${totalsPubScans}`);
    assert.equal(fullBankLeftJoins.length, 0, `expected 0 full-bank Left Joins in progress_bundle, got ${fullBankLeftJoins.length}`);

    // EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) on inverted subject_readiness query
    const readinessFnDef = (
      await db.query("select pg_get_functiondef('traps.subject_readiness()'::regprocedure) as def")
    ).rows[0].def;
    const readinessExplainSql = buildSubjectReadinessExplainQuery(readinessFnDef);
    const readinessPlan = (
      await db.query(`explain (analyze, buffers, format json) ${readinessExplainSql}`, [seededStudent])
    ).rows[0]['QUERY PLAN'][0].Plan;
    const readinessLeftJoins = findPlanNodes(readinessPlan, (n) => n['Join Type'] === 'Left');
    assert.ok(readinessLeftJoins.length >= 1, 'expected subject-level Left Join in subject_readiness');
    for (const lj of readinessLeftJoins) {
      assert.ok(
        lj['Actual Rows'] <= subjects.length,
        `subject_readiness Left Join must operate at subject granularity (<= ${subjects.length} rows), got ${lj['Actual Rows']}`,
      );
    }

    // Shared buffer hit comparison (baseline vs optimized)
    const explainHits = async (studentId, expr) => {
      const res = await db.transaction(async (tx) => {
        await tx.exec('set local role recall_web');
        await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: studentId})]);
        return tx.query(`explain (analyze, buffers) select ${expr} as r`);
      });
      return parseSharedHits(res.rows);
    };

    const baseBundleHits = await explainHits(seededStudent, 'pg_temp.progress_bundle_baseline()');
    const optBundleHits = await explainHits(seededStudent, 'traps.progress_bundle()');
    const baseReadinessHits = await explainHits(seededStudent, 'pg_temp.subject_readiness_baseline()');
    const optReadinessHits = await explainHits(seededStudent, 'traps.subject_readiness()');

    assert.ok(
      optBundleHits < baseBundleHits,
      `expected progress_bundle shared hits (${optBundleHits}) < baseline (${baseBundleHits})`,
    );
    assert.ok(
      optReadinessHits < baseReadinessHits,
      `expected subject_readiness shared hits (${optReadinessHits}) < baseline (${baseReadinessHits})`,
    );

    // PGlite latency benchmark at seeded scale (400 attempts) and heavy scale (2,000 attempts)
    const measureP50 = async (studentId, expr, runs = 9) => {
      // Warmup
      await as(studentId, expr);
      const times = [];
      for (let i = 0; i < runs; i++) {
        const t0 = performance.now();
        await as(studentId, expr);
        times.push(performance.now() - t0);
      }
      return median(times);
    };

    const baseSeededP50 = await measureP50(seededStudent, 'pg_temp.progress_bundle_baseline()');
    const optSeededP50 = await measureP50(seededStudent, 'traps.progress_bundle()');
    const baseReadinessP50 = await measureP50(seededStudent, 'pg_temp.subject_readiness_baseline()');
    const optReadinessP50 = await measureP50(seededStudent, 'traps.subject_readiness()');

    const heavyStudent = await seedHeavyStudent(2000, 500);
    await assertParity(heavyStudent, 'heavy scale (1,000 Q / 2,000 attempts)');
    const baseHeavyP50 = await measureP50(heavyStudent, 'pg_temp.progress_bundle_baseline()');
    const optHeavyP50 = await measureP50(heavyStudent, 'traps.progress_bundle()');

    t.diagnostic(
      `seeded(1000Q/400A) progress_bundle p50: ${baseSeededP50.toFixed(2)}ms -> ${optSeededP50.toFixed(2)}ms (${(baseSeededP50 / optSeededP50).toFixed(2)}x), buffers: ${baseBundleHits} -> ${optBundleHits}`,
    );
    t.diagnostic(
      `seeded(1000Q/400A) subject_readiness p50: ${baseReadinessP50.toFixed(2)}ms -> ${optReadinessP50.toFixed(2)}ms (${(baseReadinessP50 / optReadinessP50).toFixed(2)}x), buffers: ${baseReadinessHits} -> ${optReadinessHits}`,
    );
    t.diagnostic(
      `heavy(1000Q/2000A) progress_bundle p50: ${baseHeavyP50.toFixed(2)}ms -> ${optHeavyP50.toFixed(2)}ms (${(baseHeavyP50 / optHeavyP50).toFixed(2)}x)`,
    );

    // Wall-clock comparisons run only under `npm run test:bench`; the plan and buffer checks above always run.
    if (process.env.RECALL_BENCH === '1') {
      assert.ok(
        optSeededP50 < baseSeededP50,
        `expected seeded progress_bundle p50 (${optSeededP50.toFixed(2)}ms) < baseline (${baseSeededP50.toFixed(2)}ms)`,
      );
      assert.ok(
        optHeavyP50 < baseHeavyP50,
        `expected heavy progress_bundle p50 (${optHeavyP50.toFixed(2)}ms) < baseline (${baseHeavyP50.toFixed(2)}ms)`,
      );
    }
  });
});
