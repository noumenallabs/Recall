import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const TARGET_MIGRATION = '202612200221_question_view_sql_plan_cache.sql';

const CONCEPTS = [
  {conceptId: 'MED-qv-1', subject: 'Medicine', title: 'Medicine QV 1', aliases: []},
  {conceptId: 'MED-qv-2', subject: 'Medicine', title: 'Medicine QV 2', aliases: []},
  {conceptId: 'PHR-qv-1', subject: 'Pharmacology', title: 'Pharmacology QV 1', aliases: []},
];

const mkQ = (itemId, conceptId) => ({
  kind: 'question',
  tier: 'C',
  body: {
    itemId,
    conceptId,
    title: `Q ${itemId}`,
    stem: `A 45-year-old patient presents with ${itemId}. What is the best next step?`,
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
  ...CONCEPTS.flatMap((c) => [1, 2, 3].map((n) => mkQ(`${c.conceptId}-q${n}`, c.conceptId))),
];

async function setupDb(applyTargetMigration) {
  const db = new PGlite();
  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  const files = (await readdir('postgres/migrations')).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    if (!applyTargetMigration && file === TARGET_MIGRATION) break;
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }

  const as = (who, role, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      if (who === null) {
        await tx.query("select set_config('request.jwt.claims', '', true)");
      } else {
        await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: who})]);
      }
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
  const student = await newId('student');

  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify(CONCEPTS)]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['qv-fixture', JSON.stringify(ENTRIES)]);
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

  const qRows = (
    await db.query("select item_id, version_id, concept_id, body from traps.published where kind = 'question' order by concept_id, body->>'itemId'")
  ).rows;

  return {db, as, call, student, qRows, versionByItem};
}

test('question_view and next_interval pg_proc contract, inlining, and caller plan_cache_mode', async (t) => {
  const {db, student, qRows} = await setupDb(true);
  t.after(async () => {
    await db.close();
  });

  const qv = (
    await db.query(
      `select l.lanname, p.prosecdef, p.provolatile, p.proconfig
       from pg_proc p join pg_language l on l.oid = p.prolang
       where p.oid = 'traps.question_view(uuid,text,jsonb)'::regprocedure`,
    )
  ).rows[0];
  assert.equal(qv.lanname, 'sql', 'traps.question_view must be language sql');
  assert.equal(qv.prosecdef, true, 'traps.question_view must stay security definer');
  assert.equal(qv.provolatile, 's', 'traps.question_view must stay stable');
  assert.ok((qv.proconfig ?? []).includes('plan_cache_mode=auto'), 'traps.question_view must set plan_cache_mode=auto');
  assert.ok(
    (qv.proconfig ?? []).some((c) => c.startsWith('search_path=')),
    'traps.question_view must pin search_path',
  );

  const ni = (
    await db.query(
      `select l.lanname, p.prosecdef, p.provolatile, p.proconfig,
              has_function_privilege('recall_web', p.oid, 'execute') as web_exec
       from pg_proc p join pg_language l on l.oid = p.prolang
       where p.oid = 'traps.next_interval(traps.item_schedule,boolean,text,date,integer)'::regprocedure`,
    )
  ).rows[0];
  assert.equal(ni.lanname, 'sql', 'traps.next_interval must be language sql');
  assert.equal(ni.prosecdef, false, 'traps.next_interval must not be security definer so Postgres can inline it');
  assert.equal(ni.provolatile, 'i', 'traps.next_interval must be immutable');
  assert.equal(ni.proconfig, null, 'traps.next_interval must have no SET clause so Postgres can inline it');
  assert.equal(ni.web_exec, false, 'traps.next_interval must stay closed to recall_web');

  // Callers must retain force_custom_plan.
  const callers = (
    await db.query(
      `select p.proname, p.proconfig
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'traps' and p.proname in ('daily_set', 'bank_page')`,
    )
  ).rows;
  assert.equal(callers.length, 2);
  for (const c of callers) {
    assert.ok((c.proconfig ?? []).includes('plan_cache_mode=force_custom_plan'), `${c.proname} must keep force_custom_plan`);
  }

  // Verify traps.next_interval is inlined and item_schedule is scanned at most once.
  const planLines = (
    await db.query(
      `explain (costs off)
       select case
        when ctx.student_id is null then null
        else (
         select jsonb_build_object(
          'sure', ni_sure.interval_days,
          'unsure', ni_unsure.interval_days,
          'guess', ni_guess.interval_days,
          'wrong', ni_wrong.interval_days,
          'sameDay', ni_sure.same_day
         )
         from traps.next_interval(sched, true, 'sure', ctx.today) ni_sure,
              traps.next_interval(sched, true, 'unsure', ctx.today) ni_unsure,
              traps.next_interval(sched, true, 'guess', ctx.today) ni_guess,
              traps.next_interval(sched, false, 'sure', ctx.today) ni_wrong
        )
       end
       from traps.published p
       cross join (select $1::uuid as student_id, traps.today() as today) ctx
       left join traps.item_schedule sched
         on sched.student_id = ctx.student_id and sched.item_id = p.item_id
       where p.item_id = $2::uuid and p.kind = 'question'`,
      [student, qRows[0].item_id],
    )
  ).rows.map((r) => r['QUERY PLAN']);
  const planText = planLines.join('\n');
  assert.doesNotMatch(planText, /Function Scan on next_interval/i, 'traps.next_interval must be inlined');
  const scheduleScans = planLines.filter((l) => /\bitem_schedule\b/.test(l));
  assert.equal(scheduleScans.length, 1, 'traps.item_schedule must be queried at most once per call');
});

test('SQL question_view and next_interval match PL/pgSQL output across new, scheduled, same-day, capped, and null actor cases', async (t) => {
  const {db, call, student, qRows, versionByItem} = await setupDb(false);
  t.after(async () => {
    await db.close();
  });

  // Prepare diverse item_schedule states on the same database:
  // qRows[0]: unseen (new)
  // qRows[1]: lapsed (reps=0, interval_days=1, 2 days ago)
  // qRows[2]: aged (reps=2, interval_days=8, 2 days ago) -> sure=20, unsure=12
  // qRows[3]: capped (reps=5, interval_days=150, 5 days ago) -> sure=180, unsure=180
  // qRows[4]: same-day (reps=2, interval_days=10, today) -> sure=10, unsure=10, guess=1, wrong=1, sameDay=true
  await db.query(
    `insert into traps.item_schedule (student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
     values
      ($1, $2, $3, 1, traps.today() - 1, 0, 1, clock_timestamp() - interval '2 days'),
      ($1, $4, $5, 8, traps.today() - 1, 2, 0, clock_timestamp() - interval '2 days'),
      ($1, $6, $7, 150, traps.today() - 1, 5, 0, clock_timestamp() - interval '5 days'),
      ($1, $8, $9, 10, traps.today() + 10, 2, 0, clock_timestamp())`,
    [
      student,
      qRows[1].item_id, qRows[1].concept_id,
      qRows[2].item_id, qRows[2].concept_id,
      qRows[3].item_id, qRows[3].concept_id,
      qRows[4].item_id, qRows[4].concept_id,
    ],
  );

  const callQuestionView = (who, row) =>
    db.transaction(async (tx) => {
      if (who === null) {
        await tx.query("select set_config('request.jwt.claims', '', true)");
      } else {
        await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: who})]);
      }
      return (await tx.query('select traps.question_view($1::uuid, $2, $3::jsonb) as r', [row.item_id, row.concept_id, JSON.stringify(row.body)])).rows[0].r;
    });

  const seedHex = '0123456789abcdef0123456789abcdef';
  const snapshotAll = async () => ({
    qvNew: await callQuestionView(student, qRows[0]),
    qvLapsed: await callQuestionView(student, qRows[1]),
    qvAged: await callQuestionView(student, qRows[2]),
    qvCapped: await callQuestionView(student, qRows[3]),
    qvSameDay: await callQuestionView(student, qRows[4]),
    qvNullActor: await callQuestionView(null, qRows[2]),
    qvMissing: (await db.query("select traps.question_view($1::uuid, 'MED-qv-1', '{}'::jsonb) as r", [crypto.randomUUID()])).rows[0].r,
    previewNew: await call(student, 'traps.preview_intervals($1::uuid)', [qRows[0].item_id]),
    previewLapsed: await call(student, 'traps.preview_intervals($1::uuid)', [qRows[1].item_id]),
    previewAged: await call(student, 'traps.preview_intervals($1::uuid)', [qRows[2].item_id]),
    previewCapped: await call(student, 'traps.preview_intervals($1::uuid)', [qRows[3].item_id]),
    previewSameDay: await call(student, 'traps.preview_intervals($1::uuid)', [qRows[4].item_id]),
    dailyFalse: await call(student, 'traps.daily_set(false)'),
    dailyTrue: await call(student, 'traps.daily_set(true)'),
    bankPage: await call(student, "traps.bank_page(null, null, array['all'], 'any', $1, null, null, 10)", [seedHex]),
  });

  const before = await snapshotAll();

  // Apply the SQL rewrite migration in place and capture the identical snapshot.
  await db.exec(await readFile(`postgres/migrations/${TARGET_MIGRATION}`, 'utf8'));
  const after = await snapshotAll();

  assert.deepEqual(after.qvNew, before.qvNew, 'question_view new item mismatch');
  assert.deepEqual(after.qvLapsed, before.qvLapsed, 'question_view lapsed item mismatch');
  assert.deepEqual(after.qvAged, before.qvAged, 'question_view aged item mismatch');
  assert.deepEqual(after.qvCapped, before.qvCapped, 'question_view capped item mismatch');
  assert.deepEqual(after.qvSameDay, before.qvSameDay, 'question_view same-day item mismatch');
  assert.deepEqual(after.qvNullActor, before.qvNullActor, 'question_view null actor mismatch');
  assert.equal(after.qvNullActor.intervalPreview, null, 'null actor must yield null intervalPreview');
  assert.equal(after.qvMissing, null, 'missing item must yield null');
  assert.deepEqual(after.previewNew, before.previewNew, 'preview_intervals new mismatch');
  assert.deepEqual(after.previewLapsed, before.previewLapsed, 'preview_intervals lapsed mismatch');
  assert.deepEqual(after.previewAged, before.previewAged, 'preview_intervals aged mismatch');
  assert.deepEqual(after.previewCapped, before.previewCapped, 'preview_intervals capped mismatch');
  assert.deepEqual(after.previewSameDay, before.previewSameDay, 'preview_intervals same-day mismatch');
  assert.deepEqual(after.dailyFalse, before.dailyFalse, 'daily_set(false) mismatch');
  assert.deepEqual(after.dailyTrue, before.dailyTrue, 'daily_set(true) mismatch');
  assert.deepEqual(after.bankPage, before.bankPage, 'bank_page mismatch');

  // Verify explicit expected values on intervalPreview.
  assert.deepEqual(after.qvNew.intervalPreview, {sure: 3, unsure: 2, guess: 1, wrong: 1, sameDay: false});
  assert.deepEqual(after.qvLapsed.intervalPreview, {sure: 3, unsure: 2, guess: 1, wrong: 1, sameDay: false});
  assert.deepEqual(after.qvAged.intervalPreview, {sure: 20, unsure: 12, guess: 1, wrong: 1, sameDay: false});
  assert.deepEqual(after.qvCapped.intervalPreview, {sure: 180, unsure: 180, guess: 1, wrong: 1, sameDay: false});
  assert.deepEqual(after.qvSameDay.intervalPreview, {sure: 10, unsure: 10, guess: 1, wrong: 1, sameDay: true});

  // Verify traps.reschedule (via traps.answer) uses the SQL traps.next_interval accurately.
  // 1) New item answered sure -> interval 3, reps 1, lapses 0
  await call(student, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)', [
    qRows[0].item_id, versionByItem.get(qRows[0].item_id), [1], 'sure', 'practice', null,
  ]);
  const sNew = (await db.query('select interval_days, (due_on - traps.today())::int as diff, reps, lapses from traps.item_schedule where student_id=$1 and item_id=$2', [student, qRows[0].item_id])).rows[0];
  assert.deepEqual(sNew, {interval_days: 3, diff: 3, reps: 1, lapses: 0});

  // 2) Same-day repeat answered sure -> unchanged (same_day = true)
  await call(student, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)', [
    qRows[0].item_id, versionByItem.get(qRows[0].item_id), [1], 'sure', 'practice', null,
  ]);
  const sSame = (await db.query('select interval_days, (due_on - traps.today())::int as diff, reps, lapses from traps.item_schedule where student_id=$1 and item_id=$2', [student, qRows[0].item_id])).rows[0];
  assert.deepEqual(sSame, {interval_days: 3, diff: 3, reps: 1, lapses: 0});

  // 3) Aged item answered unsure -> interval 12, reps 3, lapses 0
  await call(student, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)', [
    qRows[2].item_id, versionByItem.get(qRows[2].item_id), [1], 'unsure', 'practice', null,
  ]);
  const sAged = (await db.query('select interval_days, (due_on - traps.today())::int as diff, reps, lapses from traps.item_schedule where student_id=$1 and item_id=$2', [student, qRows[2].item_id])).rows[0];
  assert.deepEqual(sAged, {interval_days: 12, diff: 12, reps: 3, lapses: 0});

  // 4) Capped item answered wrong -> interval 1, reps 0, lapses 1
  await call(student, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)', [
    qRows[3].item_id, versionByItem.get(qRows[3].item_id), [0], 'sure', 'practice', null,
  ]);
  const sWrong = (await db.query('select interval_days, (due_on - traps.today())::int as diff, reps, lapses from traps.item_schedule where student_id=$1 and item_id=$2', [student, qRows[3].item_id])).rows[0];
  assert.deepEqual(sWrong, {interval_days: 1, diff: 1, reps: 0, lapses: 1});
});

test('traps.question_views contract, byte-for-byte parity with question_view, and batch RPC callers', async (t) => {
  const {db, as, call, student, qRows, versionByItem} = await setupDb(true);
  t.after(async () => {
    await db.close();
  });

  // 1. Verify pg_proc contract and revoked permissions on traps.question_views(uuid[]).
  const qvs = (
    await db.query(
      `select l.lanname, p.prosecdef, p.provolatile, p.proconfig, p.proretset
       from pg_proc p join pg_language l on l.oid = p.prolang
       where p.oid = 'traps.question_views(uuid[])'::regprocedure`,
    )
  ).rows[0];
  assert.equal(qvs.lanname, 'sql', 'traps.question_views must be language sql');
  assert.equal(qvs.prosecdef, true, 'traps.question_views must be security definer');
  assert.equal(qvs.provolatile, 's', 'traps.question_views must be stable');
  assert.equal(qvs.proretset, true, 'traps.question_views must be a table-valued (set-returning) function');
  assert.ok((qvs.proconfig ?? []).includes('plan_cache_mode=auto'), 'traps.question_views must set plan_cache_mode=auto');
  assert.ok(
    (qvs.proconfig ?? []).some((c) => c.startsWith('search_path=')),
    'traps.question_views must pin search_path',
  );

  const openRoles = (
    await db.query(
      `select r.rolname
       from (values ('recall_web'), ('recall_student'), ('recall_agent'), ('recall_lead'), ('recall_auth_runtime')) r(rolname)
       where has_function_privilege(r.rolname, 'traps.question_views(uuid[])'::regprocedure, 'execute')`,
    )
  ).rows;
  assert.deepEqual(openRoles, [], 'traps.question_views must stay closed to non-owner roles');

  // 2. Verify updated multi-item RPCs invoke traps.question_views and keep caller plan_cache_mode.
  const batchRpcs = ['daily_set', 'bank_page', 'queue_set', 'recheck_dropped_set', 'mock_misses_set', 'start_diagnostic'];
  const defs = (
    await db.query(
      `select p.proname, pg_get_functiondef(p.oid) as def
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'traps' and p.proname = any($1::text[])`,
      [batchRpcs],
    )
  ).rows;
  assert.equal(defs.length, batchRpcs.length, 'all target batch RPCs must exist');
  for (const row of defs) {
    assert.match(row.def, /traps\.question_views\s*\(/, `${row.proname} must call traps.question_views`);
    assert.doesNotMatch(row.def, /traps\.question_view\s*\(/, `${row.proname} must not call per-row traps.question_view`);
  }

  // 3. Publish an additional multi-select question so both single-select and multi-select are covered.
  const multiBody = {
    itemId: 'MED-qv-multi-1',
    conceptId: 'MED-qv-1',
    title: 'Multi Select Q',
    stem: 'Select all true statements about this condition.',
    options: [0, 1, 2, 3].map((i) => ({text: `Multi option ${i}`, rationale: `Rationale ${i}`})),
    formatVersion: 1,
    selectionKind: 'multiple',
    answerIndices: [0, 2],
    anchors: [],
  };
  const agent = (await db.query("select user_id from gate.members where role = 'agent_service' limit 1")).rows[0].user_id;
  const reviewers = (await db.query("select user_id from gate.members where role = 'reviewer'")).rows.map((r) => r.user_id);
  const lead = (await db.query("select user_id from gate.members where role = 'lead_reviewer' limit 1")).rows[0].user_id;
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', [
    'qv-multi-fixture',
    JSON.stringify([{kind: 'question', tier: 'C', body: multiBody}]),
  ]);
  const prevVersions = [...versionByItem.values()];
  const multiVersion = (
    await db.query(
      'select version_id from gate.draft_packet_entries where version_id <> all($1::uuid[])',
      [prevVersions],
    )
  ).rows[0].version_id;
  for (const r of reviewers) {
    await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [multiVersion, 'approve', 'Reviewed']);
  }
  await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [multiVersion, 'Rights verified']);
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [[...prevVersions, multiVersion]]);

  const allQRows = (
    await db.query("select item_id, version_id, concept_id, body from traps.published where kind = 'question' order by concept_id, body->>'itemId'")
  ).rows;
  const multiRow = allQRows.find((r) => r.body.selectionKind === 'multiple');
  assert.ok(multiRow, 'multi-select question must be published');

  // Seed diverse schedule states: new (qRows[0]), lapsed (qRows[1]), aged (qRows[2]),
  // capped (qRows[3]), same-day (qRows[4]), and multi-select aged (multiRow).
  await db.query(
    `insert into traps.item_schedule (student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
     values
      ($1, $2, $3, 1, traps.today() - 1, 0, 1, clock_timestamp() - interval '2 days'),
      ($1, $4, $5, 8, traps.today() - 1, 2, 0, clock_timestamp() - interval '2 days'),
      ($1, $6, $7, 150, traps.today() - 1, 5, 0, clock_timestamp() - interval '5 days'),
      ($1, $8, $9, 10, traps.today() + 10, 2, 0, clock_timestamp()),
      ($1, $10, $11, 6, traps.today() - 1, 2, 0, clock_timestamp() - interval '3 days')`,
    [
      student,
      qRows[1].item_id, qRows[1].concept_id,
      qRows[2].item_id, qRows[2].concept_id,
      qRows[3].item_id, qRows[3].concept_id,
      qRows[4].item_id, qRows[4].concept_id,
      multiRow.item_id, multiRow.concept_id,
    ],
  );

  const fetchBatchAndSingle = async (who, rows) =>
    db.transaction(async (tx) => {
      if (who === null) {
        await tx.query("select set_config('request.jwt.claims', '', true)");
      } else {
        await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: who})]);
      }
      const ids = rows.map((r) => r.item_id);
      const batchRows = (await tx.query('select item_id, view from traps.question_views($1::uuid[])', [ids])).rows;
      const batchMap = new Map(batchRows.map((r) => [r.item_id, r.view]));
      const singleMap = new Map();
      for (const r of rows) {
        const single = (
          await tx.query('select traps.question_view($1::uuid, $2, $3::jsonb) as v', [r.item_id, r.concept_id, JSON.stringify(r.body)])
        ).rows[0].v;
        singleMap.set(r.item_id, single);
      }
      return {batchMap, singleMap};
    });

  // 4. Verify byte-for-byte parity at default retention (90), custom retentions (80, 95), and null actor.
  const testRows = [qRows[0], qRows[1], qRows[2], qRows[3], qRows[4], multiRow];
  for (const retention of [90, 80, 95]) {
    await call(student, 'traps.set_prefs($1, $2, $3, p_desired_retention => $4)', ['neetpg', true, null, retention]);
    const {batchMap, singleMap} = await fetchBatchAndSingle(student, testRows);
    assert.equal(batchMap.size, testRows.length);
    for (const r of testRows) {
      assert.equal(
        JSON.stringify(batchMap.get(r.item_id)),
        JSON.stringify(singleMap.get(r.item_id)),
        `byte-for-byte mismatch for item ${r.item_id} at desired_retention=${retention}`,
      );
    }
  }

  // Null actor parity
  const nullActorRes = await fetchBatchAndSingle(null, testRows);
  for (const r of testRows) {
    assert.equal(
      JSON.stringify(nullActorRes.batchMap.get(r.item_id)),
      JSON.stringify(nullActorRes.singleMap.get(r.item_id)),
      `null-actor mismatch for item ${r.item_id}`,
    );
    assert.equal(nullActorRes.batchMap.get(r.item_id).intervalPreview, null);
  }

  // Empty and missing IDs return zero rows cleanly
  const emptyRes = (await db.query('select * from traps.question_views($1::uuid[])', [[]])).rows;
  assert.deepEqual(emptyRes, []);
  const missingRes = (await db.query('select * from traps.question_views($1::uuid[])', [[crypto.randomUUID()]])).rows;
  assert.deepEqual(missingRes, []);

  // 5. Verify live RPC outputs (daily_set, bank_page, queue_set, recheck_dropped_set) match traps.question_view.
  await call(student, 'traps.set_prefs($1, $2, $3, p_desired_retention => $4)', ['neetpg', true, null, 85]);
  const verifyItemsMatchQuestionView = async (items, label, stripKeys = []) => {
    assert.ok(items.length > 0, `${label} must return at least one item`);
    const {singleMap} = await fetchBatchAndSingle(
      student,
      items.map((it) => allQRows.find((r) => r.item_id === it.itemId)),
    );
    for (const it of items) {
      const actual = {...it};
      for (const k of stripKeys) delete actual[k];
      assert.equal(
        JSON.stringify(actual),
        JSON.stringify(singleMap.get(it.itemId)),
        `${label} payload mismatch for ${it.itemId}`,
      );
    }
  };

  const dailyRes = await call(student, 'traps.daily_set(false)');
  await verifyItemsMatchQuestionView(dailyRes.items, 'daily_set(false)');

  const seedHex = '0123456789abcdef0123456789abcdef';
  const bankRes = await call(student, "traps.bank_page(null, null, array['all'], 'any', $1, null, null, 10)", [seedHex]);
  await verifyItemsMatchQuestionView(bankRes.items, 'bank_page', ['posHash']);

  // Trigger a recent mistake so queue_set('recent_mistakes') returns an item
  await call(student, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)', [
    qRows[5].item_id, versionByItem.get(qRows[5].item_id), [0], 'sure', 'practice', null,
  ]);
  const queueRes = await call(student, "traps.queue_set('recent_mistakes', 10)");
  await verifyItemsMatchQuestionView(queueRes, 'queue_set(recent_mistakes)');

  // Complete a baseline + 30-day recheck with a Sure-at-baseline / missed-at-recheck item
  const diagStudent = crypto.randomUUID();
  await db.query("insert into gate.members (user_id, role, credential_verified_at) values ($1, 'student', now())", [diagStudent]);
  const baseDiag = await call(diagStudent, "traps.start_diagnostic('baseline')");
  assert.ok(baseDiag.items.length > 0, 'start_diagnostic(baseline) must return items');
  for (const it of baseDiag.items) {
    const row = allQRows.find((r) => r.item_id === it.itemId);
    const ans = row.body.answerIndices ?? [row.body.answerIndex];
    await call(diagStudent, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)', [
      it.itemId, it.versionId, ans, 'sure', 'diagnostic', null,
    ]);
  }
  await db.query(
    "update traps.attempts set created_at = created_at - interval '31 days' where student_id = $1 and mode = 'diagnostic'",
    [diagStudent],
  );
  await db.query(
    "update traps.diagnostics set started_at = started_at - interval '31 days', finished_at = finished_at - interval '31 days' where student_id = $1 and kind = 'baseline'",
    [diagStudent],
  );
  const recheckDiag = await call(diagStudent, "traps.start_diagnostic('recheck')");
  assert.ok(recheckDiag.items.length > 0, 'start_diagnostic(recheck) must return items');
  for (let i = 0; i < recheckDiag.items.length; i++) {
    const it = recheckDiag.items[i];
    const row = allQRows.find((r) => r.item_id === it.itemId);
    const correctAns = row.body.answerIndices ?? [row.body.answerIndex];
    const wrongAns = row.body.selectionKind === 'multiple' ? [1, 3] : [0];
    await call(diagStudent, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)', [
      it.itemId, it.versionId, i === 0 ? wrongAns : correctAns, 'sure', 'recheck', null,
    ]);
  }
  const droppedRes = await call(diagStudent, 'traps.recheck_dropped_set(20)');
  assert.equal(droppedRes.length, 1, 'recheck_dropped_set must return the dropped item');
  const {singleMap: droppedSingle} = await fetchBatchAndSingle(
    diagStudent,
    droppedRes.map((it) => allQRows.find((r) => r.item_id === it.itemId)),
  );
  assert.equal(
    JSON.stringify(droppedRes[0]),
    JSON.stringify(droppedSingle.get(droppedRes[0].itemId)),
    'recheck_dropped_set payload must match traps.question_view',
  );
});

test('traps.question_views and traps.question_view read cached review metadata without touching gate.status or gate.reviews', async (t) => {
  const {db} = await setupDb(true);
  t.after(async () => {
    await db.close();
  });

  const qvsDef = (
    await db.query("select pg_get_functiondef('traps.question_views(uuid[])'::regprocedure) as def")
  ).rows[0].def;
  assert.doesNotMatch(qvsDef, /gate\.status\b/i, 'traps.question_views must not reference gate.status');
  assert.doesNotMatch(qvsDef, /gate\.reviews\b/i, 'traps.question_views must not reference gate.reviews');

  const qvDef = (
    await db.query("select pg_get_functiondef('traps.question_view(uuid,text,jsonb)'::regprocedure) as def")
  ).rows[0].def;
  assert.doesNotMatch(qvDef, /gate\.status\b/i, 'traps.question_view must not reference gate.status');
  assert.doesNotMatch(qvDef, /gate\.reviews\b/i, 'traps.question_view must not reference gate.reviews');
});

test('traps.published review_basis and reviewed_at update atomically across AI-to-clinician upgrades, later approvals, policy changes, disables, rejections, and release switches', async (t) => {
  const {db, as, student, qRows} = await setupDb(true);
  t.after(async () => {
    assert.equal(Number((await db.query('select traps.published_drift() as n')).rows[0].n), 0, 'traps.published must stay at 0 drift');
    await db.close();
  });

  const drift = async () => Number((await db.query('select traps.published_drift() as n')).rows[0].n);
  const member = async ({role, model = null}) => {
    const id = crypto.randomUUID();
    await db.query('insert into recall_auth."user" (id, name, email) values ($1, $2, $3)', [id, role, `${id}@example.test`]);
    await db.query(
      'insert into gate.members (user_id, role, model, credential_verified_at) values ($1, $2, $3, now())',
      [id, role, model],
    );
    return id;
  };

  const agent = (await db.query("select user_id from gate.members where role = 'agent_service' limit 1")).rows[0].user_id;
  const rev1 = (await db.query("select user_id from gate.members where role = 'reviewer' order by user_id limit 1")).rows[0].user_id;
  const rev2 = (await db.query("select user_id from gate.members where role = 'reviewer' order by user_id offset 1 limit 1")).rows[0].user_id;
  const rev3 = await member({role: 'reviewer'});
  const lead = (await db.query("select user_id from gate.members where role = 'lead_reviewer' limit 1")).rows[0].user_id;
  const admin = await member({role: 'admin'});
  const ai1 = await member({role: 'ai_reviewer', model: 'claude-opus-5-5'});
  const ai2 = await member({role: 'ai_reviewer', model: 'claude-sonnet-5-5'});

  // Import a fresh question and approve it via two AI model families first.
  const aiBody = mkQ('MED-qv-ai-upgrade', 'MED-qv-1');
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', [
    'qv-ai-upgrade',
    JSON.stringify([aiBody]),
  ]);
  const {item_id: itemId, version_id: versionId} = (
    await db.query("select item_id, version_id from gate.draft_packet_entries where record_key = 'MED-qv-ai-upgrade'")
  ).rows[0];

  await as(ai1, 'recall_ai_reviewer', 'select study_api.submit_ai_review($1, $2, $3, $4)', [versionId, 'approve', 'AI 1 ok', 1]);
  await as(ai2, 'recall_ai_reviewer', 'select study_api.submit_ai_review($1, $2, $3, $4)', [versionId, 'approve', 'AI 2 ok', 1]);
  await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [versionId, 'Rights ok']);

  const allVersions = (await db.query('select version_id from gate.draft_packet_entries')).rows.map((r) => r.version_id);
  await as(admin, 'recall_lead', 'select study_api.release($1::uuid[])', [allVersions]);
  assert.equal(await drift(), 0, 'drift must be 0 after initial AI release');

  const readPublishedAndView = async (id) => {
    const pub = (await db.query('select review_basis, reviewed_at, concept_id, body from traps.published where item_id = $1', [id])).rows[0] ?? null;
    const views = await db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: student})]);
      const batch = (await tx.query('select view from traps.question_views($1::uuid[])', [[id]])).rows[0]?.view ?? null;
      const single = pub
        ? (await tx.query('select traps.question_view($1::uuid, $2, $3::jsonb) as v', [id, pub.concept_id, JSON.stringify(pub.body)])).rows[0]?.v ?? null
        : (await tx.query("select traps.question_view($1::uuid, 'MED-qv-1', '{}'::jsonb) as v", [id])).rows[0]?.v ?? null;
      return {batch, single};
    });
    assert.equal(JSON.stringify(views.batch), JSON.stringify(views.single), 'batch and single question view must match');
    return {pub, view: views.batch};
  };

  const afterAi = await readPublishedAndView(itemId);
  assert.equal(afterAi.pub.review_basis, 'ai');
  assert.equal(afterAi.view.reviewBasis, 'ai');
  const aiReviewedAt = new Date(afterAi.pub.reviewed_at).getTime();
  assert.ok(Number.isFinite(aiReviewedAt), 'AI-approved item must have a non-null reviewed_at');
  assert.equal(new Date(afterAi.view.reviewedAt).getTime(), aiReviewedAt);

  // 1. Clinician approvals upgrade review_basis from 'ai' to 'clinician' and advance reviewed_at atomically.
  await db.query(
    `insert into gate.reviews (version_id, reviewer_id, lead_at_review, decision, rationale, created_at)
     values ($1, $2, false, 'approve', 'Clinician 1 ok', now() + interval '1 minute')`,
    [versionId, rev1],
  );
  assert.equal(await drift(), 0, 'drift must be 0 after first clinician approval');
  const afterFirstClinician = await readPublishedAndView(itemId);
  assert.equal(afterFirstClinician.pub.review_basis, 'ai', 'single clinician review keeps basis as ai');
  const firstClinicianAt = new Date(afterFirstClinician.pub.reviewed_at).getTime();
  assert.ok(firstClinicianAt > aiReviewedAt, 'later approval must advance reviewed_at immediately');
  assert.equal(new Date(afterFirstClinician.view.reviewedAt).getTime(), firstClinicianAt);

  await db.query(
    `insert into gate.reviews (version_id, reviewer_id, lead_at_review, decision, rationale, created_at)
     values ($1, $2, false, 'approve', 'Clinician 2 ok', now() + interval '2 minutes')`,
    [versionId, rev2],
  );
  assert.equal(await drift(), 0, 'drift must be 0 after second clinician approval');
  const afterClinicianUpgrade = await readPublishedAndView(itemId);
  assert.equal(afterClinicianUpgrade.pub.review_basis, 'clinician', 'two clinician approvals must upgrade review_basis to clinician');
  assert.equal(afterClinicianUpgrade.view.reviewBasis, 'clinician');
  const clinicianAt = new Date(afterClinicianUpgrade.pub.reviewed_at).getTime();
  assert.ok(clinicianAt > firstClinicianAt, 'reviewed_at must reflect the latest approval');

  // 2. Adding an even later approval timestamp updates reviewed_at atomically.
  await db.query(
    `insert into gate.reviews (version_id, reviewer_id, lead_at_review, decision, rationale, created_at)
     values ($1, $2, false, 'approve', 'Clinician 3 ok', now() + interval '5 minutes')`,
    [versionId, rev3],
  );
  assert.equal(await drift(), 0, 'drift must be 0 after third approval timestamp advance');
  const afterLaterApproval = await readPublishedAndView(itemId);
  assert.ok(
    new Date(afterLaterApproval.pub.reviewed_at).getTime() > clinicianAt,
    'later approval timestamp must update traps.published.reviewed_at',
  );
  assert.equal(
    new Date(afterLaterApproval.view.reviewedAt).getTime(),
    new Date(afterLaterApproval.pub.reviewed_at).getTime(),
  );

  // 3. AI policy tightening, AI reviewer disable, rejection, and release switch all preserve 0 drift.
  await db.query('update gate.ai_policy set min_families = 3');
  assert.equal(await drift(), 0, 'drift must be 0 after AI policy update');
  await db.query('update gate.ai_policy set min_families = 2');
  assert.equal(await drift(), 0, 'drift must be 0 after AI policy restore');

  await db.query('update recall_auth."user" set "disabledAt" = now() where id = $1', [ai1]);
  assert.equal(await drift(), 0, 'drift must be 0 after disabling AI reviewer');

  // Rejecting the item removes it from traps.published with 0 drift.
  const rev4 = await member({role: 'reviewer'});
  await db.query(
    `insert into gate.reviews (version_id, reviewer_id, lead_at_review, decision, rationale, created_at)
     values ($1, $2, false, 'reject', 'Needs revision', now() + interval '6 minutes')`,
    [versionId, rev4],
  );
  assert.equal(await drift(), 0, 'drift must be 0 after rejection');
  const afterReject = await readPublishedAndView(itemId);
  assert.equal(afterReject.pub, null, 'rejected item must be removed from traps.published');
  assert.equal(afterReject.view, null);

  // Release switch back to original versions keeps 0 drift.
  const originalVersions = qRows.map((r) => r.version_id);
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [originalVersions]);
  assert.equal(await drift(), 0, 'drift must be 0 after release switch');
});

