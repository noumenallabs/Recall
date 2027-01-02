import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import {readdir, readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
import {test} from 'node:test';

const routeMock = {
  restoreResult: null,
  restoreError: null,
  lastCall: null,
  revalidated: [],
  cookiesSet: [],
};

globalThis.__RECALL_BACKUP_ROUTE_TEST__ = {
  errorCode: (err) => (typeof err === 'object' && err && typeof err.code === 'string' ? err.code : undefined),
  restoreMyData: async (payload, mode, dryRun) => {
    routeMock.lastCall = {payload, mode, dryRun};
    if (routeMock.restoreError) throw routeMock.restoreError;
    return routeMock.restoreResult;
  },
  revalidatePath: (path) => {
    routeMock.revalidated.push(path);
  },
  cookies: async () => ({
    set: (name, value, opts) => {
      routeMock.cookiesSet.push({name, value, opts});
    },
  }),
};

const VIRTUAL = {
  'virtual:backup-traps': 'export const {errorCode, restoreMyData} = globalThis.__RECALL_BACKUP_ROUTE_TEST__;',
  'virtual:backup-cache': 'export const {revalidatePath} = globalThis.__RECALL_BACKUP_ROUTE_TEST__;',
  'virtual:backup-headers': 'export const {cookies} = globalThis.__RECALL_BACKUP_ROUTE_TEST__;',
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith('/app/(student)/settings/restore/route.ts')) {
      if (specifier === '../../../../lib/traps') return {url: 'virtual:backup-traps', shortCircuit: true};
      if (specifier === 'next/cache') return {url: 'virtual:backup-cache', shortCircuit: true};
      if (specifier === 'next/headers') return {url: 'virtual:backup-headers', shortCircuit: true};
      if (specifier === '../../../../lib/backup-restore' || specifier === '../../../../lib/reading-prefs') {
        return nextResolve(`${specifier}.ts`, context);
      }
    }
    if (context.parentURL?.endsWith('/lib/backup-restore.ts')) {
      if (specifier === './reminder-schedule') {
        return nextResolve(`${specifier}.mjs`, context);
      }
      if (specifier === './reading-prefs' || specifier === './focus-subjects') {
        return nextResolve(`${specifier}.ts`, context);
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url in VIRTUAL) {
      return {format: 'module', source: VIRTUAL[url], shortCircuit: true};
    }
    return nextLoad(url, context);
  },
});

const {
  BACKUP_SCHEMA_VERSION,
  checkJsonDepth,
  formatBackupByteSize,
  formatRestoreSummaryText,
  MAX_BACKUP_BYTES,
  MAX_JSON_DEPTH,
  parseBackupJsonText,
  validateBackupPayload,
} = await import('../lib/backup-restore.ts');

const {POST: postRestore} = await import('../app/(student)/settings/restore/route.ts');

const DENIED = {code: '42501'};
const INVALID = {code: '22023'};

test('lib/backup-restore validates size, depth, JSON, schema version, prefs, and strips student_id', async (t) => {
  await t.test('rejects files over 5 MB before parsing', () => {
    const res = parseBackupJsonText('{"prefs":null}', MAX_BACKUP_BYTES + 1);
    assert.equal(res.ok, false);
    assert.equal(res.code, 'FILE_TOO_LARGE');
  });

  await t.test('rejects deeply nested JSON before JSON.parse', () => {
    const deep = '['.repeat(MAX_JSON_DEPTH + 1) + ']'.repeat(MAX_JSON_DEPTH + 1);
    assert.equal(checkJsonDepth(deep).ok, false);
    const res = parseBackupJsonText(deep);
    assert.equal(res.ok, false);
    assert.equal(res.code, 'JSON_TOO_DEEP');

    // Brackets inside quoted strings do not count toward nesting depth
    const quoted = JSON.stringify({prefs: {exam: 'neetpg'}, gtLogs: [{name: '[[[[[[[[[[[[[[[[[[[['}]});
    assert.equal(checkJsonDepth(quoted).ok, true);
  });

  await t.test('rejects corrupted JSON, unsupported schema versions, and unrecognized payloads', () => {
    const badJson = parseBackupJsonText('{not valid json');
    assert.equal(badJson.ok, false);
    assert.equal(badJson.code, 'INVALID_JSON');

    const badVer = validateBackupPayload({schemaVersion: 99, prefs: null});
    assert.equal(badVer.ok, false);
    assert.equal(badVer.code, 'UNSUPPORTED_VERSION');

    const unknownObj = validateBackupPayload({hello: 'world'});
    assert.equal(unknownObj.ok, false);
    assert.equal(unknownObj.code, 'INVALID_PAYLOAD');
  });

  await t.test('accepts v1 and legacy unversioned payloads and strips student_id fields', () => {
    const legacy = validateBackupPayload({
      gtLogs: [{id: crypto.randomUUID(), student_id: 'other-student', platform: 'Marrow', name: 'GT 1', taken_on: '2026-12-01'}],
      prefs: {
        exam: 'inicet',
        showMarks: true,
        reminder: '08:30',
        reminderTz: 'Asia/Kolkata',
        reminderEnabled: true,
        reminderChannel: 'push',
        targetSitting: '2027-05-15',
        dailyMinutes: 90,
        weeklySchedule: [90, 90, 90, 90, 90, 60, 0],
        dailyNewCap: 30,
        dailyReviewCap: 150,
        desiredRetention: 90,
        leechThreshold: 6,
        leechAction: 'warn',
        theme: 'dark',
        textSize: 'l',
        onboardingStartedAt: '2026-12-01T00:00:00Z',
        onboardingCompletedAt: '2026-12-01T00:05:00Z',
        onboardingSkippedAt: null,
      },
    });
    assert.equal(legacy.ok, true);
    assert.equal(legacy.schemaVersion, null);
    assert.equal(legacy.prefsCount, 19);
    assert.equal('student_id' in legacy.payload.gtLogs[0], false);

    const v1 = validateBackupPayload({schemaVersion: BACKUP_SCHEMA_VERSION, prefs: null});
    assert.equal(v1.ok, true);
    assert.equal(v1.schemaVersion, 1);
  });

  await t.test('rejects invalid preference ranges and enums', () => {
    const badCases = [
      {exam: 'usmle'},
      {showMarks: 'yes'},
      {reminder: '25:00'},
      {reminderTz: 'Not/A_Real_Zone'},
      {reminderChannel: 'sms'},
      {targetSitting: '2027-02-30'},
      {dailyMinutes: 5},
      {weeklySchedule: [0, 0, 0, 0, 0, 0, 0]},
      {dailyNewCap: 201},
      {dailyReviewCap: 0},
      {desiredRetention: 99},
      {leechThreshold: 1},
      {leechAction: 'delete'},
      {theme: 'sepia'},
      {textSize: 'xl'},
      {onboardingCompletedAt: 'not-a-date'},
    ];
    for (const prefs of badCases) {
      const res = validateBackupPayload({prefs});
      assert.equal(res.ok, false, `expected invalid prefs for ${JSON.stringify(prefs)}`);
      assert.equal(res.code, 'INVALID_PREFS');
    }
  });

  await t.test('formats byte sizes and restore summary text cleanly', () => {
    assert.equal(formatBackupByteSize(512), '512 B');
    assert.equal(formatBackupByteSize(318 * 1024), '318 KB');
    assert.equal(formatBackupByteSize(2.5 * 1024 * 1024), '2.5 MB');

    const summary = formatRestoreSummaryText({
      dryRun: false,
      mode: 'merge',
      schemaVersion: 1,
      counts: {
        gtLogs: 1,
        entries: 2,
        studentConcepts: 2,
        attempts: 10,
        schedule: 5,
        diagnostics: 1,
        questionNotes: 3,
        questionHighlights: 2,
        bookmarkTags: 1,
        savedItemTags: 4,
        prefs: 19,
      },
      skipped: {
        total: 2,
        entries: 0,
        studentConcepts: 0,
        attempts: 1,
        schedule: 1,
        diagnostics: 0,
        questionNotes: 0,
        questionHighlights: 0,
        savedItemTags: 0,
        retiredItems: ['a', 'b'],
        retiredConcepts: [],
      },
    });
    assert.match(summary, /10 attempts/);
    assert.match(summary, /5 scheduled cards/);
    assert.match(summary, /Skipped 2 records referencing retired items\./);
  });
});

test('POST /settings/restore enforces limits, confirmation, auth, cookies, and revalidation', async (t) => {
  const prevKit = process.env.LOCAL_KIT;
  t.beforeEach(() => {
    delete process.env.LOCAL_KIT;
    routeMock.restoreError = null;
    routeMock.lastCall = null;
    routeMock.revalidated = [];
    routeMock.cookiesSet = [];
    routeMock.restoreResult = {
      dryRun: true,
      mode: 'merge',
      schemaVersion: 1,
      counts: {
        gtLogs: 0, entries: 0, studentConcepts: 0, attempts: 1, schedule: 1,
        diagnostics: 0, questionNotes: 0, questionHighlights: 0, bookmarkTags: 0, savedItemTags: 0, prefs: 2,
      },
      skipped: {
        total: 0, entries: 0, studentConcepts: 0, attempts: 0, schedule: 0,
        diagnostics: 0, questionNotes: 0, questionHighlights: 0, savedItemTags: 0,
        retiredItems: [], retiredConcepts: [],
      },
    };
  });
  t.after(() => {
    if (prevKit !== undefined) process.env.LOCAL_KIT = prevKit;
  });

  function mkReq(bodyJson, fields = {}) {
    const fd = new FormData();
    if (bodyJson !== null) {
      fd.append('file', new File([bodyJson], 'recall-my-data.json', {type: 'application/json'}));
    }
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    return new Request('http://localhost/settings/restore', {method: 'POST', body: fd});
  }

  await t.test('rejects missing file, corrupted JSON, and oversized payload without calling DB', async () => {
    const rMissing = await postRestore(mkReq(null));
    assert.equal(rMissing.status, 400);
    assert.equal(routeMock.lastCall, null);

    const rBad = await postRestore(mkReq('{corrupted'));
    assert.equal(rBad.status, 422);
    assert.equal(routeMock.lastCall, null);

    const big = ' '.repeat(MAX_BACKUP_BYTES + 10);
    const rBig = await postRestore(mkReq(big));
    assert.equal(rBig.status, 413);
    assert.equal(routeMock.lastCall, null);
  });

  await t.test('requires explicit confirmation for replace mode when dryRun=false', async () => {
    const payload = JSON.stringify({schemaVersion: 1, prefs: {exam: 'neetpg'}});
    const rUnconfirmed = await postRestore(mkReq(payload, {mode: 'replace', dryRun: 'false'}));
    assert.equal(rUnconfirmed.status, 400);
    assert.equal(routeMock.lastCall, null);
  });

  await t.test('returns 401 when unauthorized or session is null', async () => {
    const payload = JSON.stringify({schemaVersion: 1, prefs: {exam: 'neetpg'}});
    routeMock.restoreError = Object.assign(new Error('not permitted'), DENIED);
    const rDenied = await postRestore(mkReq(payload, {mode: 'merge', dryRun: 'true'}));
    assert.equal(rDenied.status, 401);

    routeMock.restoreError = null;
    routeMock.restoreResult = null;
    const rNull = await postRestore(mkReq(payload, {mode: 'merge', dryRun: 'true'}));
    assert.equal(rNull.status, 401);
  });

  await t.test('revalidates student routes and updates reading cookies on non-dry-run restore', async () => {
    const payload = JSON.stringify({schemaVersion: 1, prefs: {exam: 'inicet', theme: 'dark', textSize: 'l'}});
    routeMock.restoreResult = {...routeMock.restoreResult, dryRun: false, mode: 'replace'};
    const res = await postRestore(mkReq(payload, {mode: 'replace', dryRun: 'false', confirmReplace: 'true'}));
    assert.equal(res.status, 200);
    assert.equal(routeMock.lastCall.mode, 'replace');
    assert.equal(routeMock.lastCall.dryRun, false);
    assert.ok(routeMock.revalidated.includes('/settings'));
    assert.ok(routeMock.revalidated.includes('/'));
    assert.ok(routeMock.revalidated.includes('/progress'));
    assert.equal(routeMock.cookiesSet.length, 2);
  });
});

test('PGlite round-trip: export_my_data + restore_my_data (dry-run, replace, merge, settings, retired skips, rollback)', async (t) => {
  const db = new PGlite();
  t.after(async () => {
    await db.close();
  });

  await db.exec(await readFile(new URL('../postgres/bootstrap-roles.sql', import.meta.url), 'utf8'));
  const migDir = new URL('../postgres/migrations/', import.meta.url);
  for (const name of (await readdir(migDir)).filter((n) => n.endsWith('.sql')).sort()) {
    await db.exec(await readFile(new URL(name, migDir), 'utf8'));
  }

  const newId = async (role) => {
    const id = crypto.randomUUID();
    if (role) {
      await db.query('insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())', [id, role]);
    }
    return id;
  };
  const as = (sub, pgRole, sql, args = []) => db.transaction(async (tx) => {
    await tx.exec(`set local role ${pgRole}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [sub ? JSON.stringify({sub}) : '']);
    return tx.query(sql, args);
  });
  const call = async (sub, expr, args = [], pgRole = 'recall_web') =>
    (await as(sub, pgRole, `select ${expr} as r`, args)).rows[0].r;

  const [agent, rev1, rev2, lead, studentA, studentB] = await Promise.all([
    newId('agent_service'),
    newId('reviewer'),
    newId('reviewer'),
    newId('lead_reviewer'),
    newId('student'),
    newId('student'),
  ]);

  const CONCEPTS = [
    {conceptId: 'MED-bk-1', subject: 'Medicine', title: 'Backup Concept 1', aliases: []},
    {conceptId: 'SUR-bk-2', subject: 'Surgery', title: 'Backup Concept 2', aliases: []},
  ];
  await call(agent, 'traps.upsert_concepts($1::jsonb)', [JSON.stringify(CONCEPTS)], 'recall_agent');

  const mkQ = (itemId, conceptId) => ({
    kind: 'question',
    tier: 'C',
    body: {
      itemId,
      conceptId,
      title: `Q ${itemId}`,
      stem: `Clinical stem for ${itemId}.`,
      options: [0, 1, 2, 3].map((i) => ({text: `Opt ${i}`, rationale: `Why ${i}`})),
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
    mkQ('BK-Q1', 'MED-bk-1'),
    mkQ('BK-Q2', 'SUR-bk-2'),
  ];
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['backup-restore-v1', JSON.stringify(ENTRIES)]);
  const draftRows = (await db.query('select item_id, version_id from gate.draft_packet_entries')).rows;
  const versions = draftRows.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2]) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Reviewed']);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [versions]);

  const qRows = (await db.query("select item_id, version_id, body->>'itemId' as ext from traps.published where kind = 'question'")).rows;
  const q1 = qRows.find((r) => r.ext === 'BK-Q1');
  const q2 = qRows.find((r) => r.ext === 'BK-Q2');

  // Seed all 11 domains and all 19 preferences for studentA
  const today = (await db.query('select traps.today()::text as d')).rows[0].d;
  const gtId = await call(studentA, 'traps.log_gt($1, $2, $3::date, null, 200, 12)', ['Marrow', 'GT 14', today]);
  await call(studentA, 'traps.add_entry($1::uuid, $2, null, $3, false)', [gtId, 'MED-bk-1', 'Q42']);
  await call(studentA, 'traps.add_entry($1::uuid, null, $2, $3, true)', [gtId, 'Surgery', 'Q99']);

  await call(studentA, 'traps.answer($1::uuid, $2::uuid, array[0], $3, $4, null::uuid)', [q1.item_id, q1.version_id, 'sure', 'practice']);
  await call(studentA, 'traps.answer($1::uuid, $2::uuid, array[1], $3, $4, null::uuid)', [q2.item_id, q2.version_id, 'unsure', 'daily']);

  await db.query(
    `insert into traps.diagnostics (student_id, kind, item_ids, version_ids, started_at, finished_at)
     values ($1, 'baseline', array[$2::uuid, $3::uuid], array[$4::uuid, $5::uuid], now() - interval '2 days', now() - interval '2 days' + interval '20 minutes')`,
    [studentA, q1.item_id, q2.item_id, q1.version_id, q2.version_id],
  );

  await call(studentA, 'traps.save_question_note($1::uuid, $2)', [q1.item_id, 'Check potassium before insulin.']);
  await call(
    studentA,
    'traps.save_question_highlights($1::uuid, $2::uuid, $3::jsonb, $4::jsonb)',
    [q1.item_id, q1.version_id, JSON.stringify([{start: 0, end: 8}]), JSON.stringify({'1': [{start: 0, end: 3}]})],
  );

  await call(studentA, 'traps.toggle_saved_item($1::uuid)', [q1.item_id]);
  await call(studentA, 'traps.toggle_saved_item_tag($1::uuid, $2)', [q1.item_id, 'preset:high_yield']);
  const customTag = await call(studentA, 'traps.create_bookmark_tag($1)', ['Exam Eve']);
  await call(studentA, 'traps.toggle_saved_item_tag($1::uuid, $2)', [q1.item_id, customTag.key]);

  await call(
    studentA,
    'traps.set_prefs($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)',
    ['inicet', true, '07:45', 'Asia/Kolkata', true, 'push', 25, 140, 85, 6, 'warn', true, 'dark', 'l'],
  );
  await call(
    studentA,
    "traps.set_prefs('inicet', true, '07:45', p_focus_subjects => $1::text[], p_new_review_mix => 'interleave', p_review_sort_order => 'most_lapsed')",
    [['Medicine', 'Surgery']],
  );
  const basicCard = await call(studentA, "traps.create_flashcard(null, 'Ward pearls', 'basic', 'First-line for DKA?', 'IV fluids')");
  await call(studentA, "traps.create_flashcard(null, 'Ward pearls', 'cloze', 'DKA needs {{c1::potassium}} checks')");
  await call(studentA, "traps.review_flashcard($1, 'sure')", [basicCard.card.id]);
  await call(studentA, 'traps.save_planner($1::date, $2, $3::smallint[])', ['2027-05-15', 90, [90, 90, 90, 90, 90, 60, 0]]);
  await db.query(
    `update traps.prefs set onboarding_started_at = '2026-12-01T00:00:00Z', onboarding_completed_at = '2026-12-01T00:10:00Z' where student_id = $1`,
    [studentA],
  );

  const exported = await call(studentA, 'traps.export_my_data()');
  assert.equal(exported.schemaVersion, 1);
  assert.equal(exported.gtLogs.length, 1);
  assert.equal(exported.entries.length, 2);
  assert.equal(exported.studentConcepts.length, 1);
  assert.equal(exported.attempts.length, 2);
  assert.equal(exported.schedule.length, 2);
  assert.equal(exported.diagnostics.length, 1);
  assert.equal(exported.questionNotes.length, 1);
  assert.equal(exported.questionHighlights.length, 1);
  assert.equal(exported.bookmarkTags.length, 1);
  assert.equal(exported.savedItemTags.length, 2);
  assert.equal(Object.keys(exported.prefs).length, 22);

  await t.test('export -> delete_my_data -> replace restore recovers all 13 domains and 22 prefs with zero data loss', async () => {
    await call(studentA, 'traps.delete_my_data()');
    const empty = await call(studentA, 'traps.export_my_data()');
    assert.equal(empty.attempts.length, 0);
    assert.equal(empty.prefs, null);

    // Dry run first: writes nothing
    const dry = await call(studentA, 'traps.restore_my_data($1::jsonb, $2, $3)', [JSON.stringify(exported), 'replace', true]);
    assert.equal(dry.dryRun, true);
    assert.equal(dry.counts.attempts, 2);
    assert.equal(dry.counts.schedule, 2);
    assert.equal(dry.counts.prefs, 22);
    assert.equal(dry.skipped.total, 0);
    assert.equal((await call(studentA, 'traps.export_my_data()')).attempts.length, 0);

    // Actual replace restore
    const res = await call(studentA, 'traps.restore_my_data($1::jsonb, $2, $3)', [JSON.stringify(exported), 'replace', false]);
    assert.equal(res.dryRun, false);
    assert.equal(res.counts.gtLogs, 1);
    assert.equal(res.counts.entries, 2);
    assert.equal(res.counts.studentConcepts, 1);
    assert.equal(res.counts.attempts, 2);
    assert.equal(res.counts.schedule, 2);
    assert.equal(res.counts.diagnostics, 1);
    assert.equal(res.counts.questionNotes, 1);
    assert.equal(res.counts.questionHighlights, 1);
    assert.equal(res.counts.bookmarkTags, 1);
    assert.equal(res.counts.savedItemTags, 2);
    assert.equal(res.counts.prefs, 22);

    const restored = await call(studentA, 'traps.export_my_data()');
    assert.deepEqual(restored.prefs, exported.prefs);
    assert.equal(restored.gtLogs.length, 1);
    assert.equal(restored.entries.length, 2);
    assert.equal(restored.studentConcepts.length, 1);
    assert.equal(restored.attempts.length, 2);
    assert.equal(restored.schedule.length, 2);
    assert.equal(restored.diagnostics.length, 1);
    assert.equal(restored.questionNotes[0].note, 'Check potassium before insulin.');
    assert.deepEqual(restored.questionHighlights[0].stem, [{start: 0, end: 8}]);
    assert.equal(restored.bookmarkTags[0].label, 'Exam Eve');
    assert.equal(restored.savedItemTags.length, 2);
    assert.equal(res.counts.flashcardDecks, 1);
    assert.equal(res.counts.flashcards, 2);
    assert.deepEqual(restored.flashcardDecks, exported.flashcardDecks);
    assert.deepEqual(restored.flashcards, exported.flashcards);
    assert.deepEqual(restored.prefs.focusSubjects, ['Medicine', 'Surgery']);

    // Merging the same file again adds no second copy of a deck or card.
    const again = await call(studentA, 'traps.restore_my_data($1::jsonb, $2, $3)', [JSON.stringify(exported), 'merge', false]);
    assert.equal(again.counts.flashcards, 0);
    assert.equal((await call(studentA, 'traps.export_my_data()')).flashcards.length, 2);

    // A backup from before these settings existed keeps the current choices.
    const older = {...exported, prefs: {...exported.prefs}};
    for (const key of ['focusSubjects', 'newReviewMix', 'reviewSortOrder']) delete older.prefs[key];
    await call(studentA, 'traps.restore_my_data($1::jsonb, $2, $3)', [JSON.stringify(older), 'settings', false]);
    assert.deepEqual((await call(studentA, 'traps.export_my_data()')).prefs, exported.prefs);
  });

  await t.test('cross-profile restore ignores student_id, binds to gate.actor(), accepts legacy unversioned backup, and avoids PK collisions', async () => {
    const legacy = {...exported};
    delete legacy.schemaVersion;

    const res = await call(studentB, 'traps.restore_my_data($1::jsonb, $2, $3)', [JSON.stringify(legacy), 'replace', false]);
    assert.equal(res.schemaVersion, null);
    assert.equal(res.counts.gtLogs, 1);
    assert.equal(res.counts.entries, 2);
    assert.equal(res.counts.bookmarkTags, 1);
    assert.equal(res.counts.savedItemTags, 2);

    const bData = await call(studentB, 'traps.export_my_data()');
    assert.equal(bData.gtLogs.length, 1);
    assert.equal(bData.gtLogs[0].student_id, studentB);
    assert.equal(bData.entries[0].student_id, studentB);
    assert.equal(bData.attempts[0].student_id, studentB);
    assert.equal(bData.savedItemTags.length, 2);
    assert.deepEqual(bData.prefs, exported.prefs);

    // Student A's data remains untouched
    const aData = await call(studentA, 'traps.export_my_data()');
    assert.equal(aData.attempts.length, 2);
  });

  await t.test('merge mode adds missing history, keeps newest note/schedule, and is idempotent on repeat merge', async () => {
    // Update studentB's note to be NEWER than the backup
    await call(studentB, 'traps.save_question_note($1::uuid, $2)', [q1.item_id, 'Newer device note']);
    // Make backup note older
    const olderBackup = structuredClone(exported);
    olderBackup.questionNotes[0].updatedAt = '2020-01-01T00:00:00Z';

    // Merge again: should not duplicate attempts or overwrite newer note
    const merged = await call(studentB, 'traps.restore_my_data($1::jsonb, $2, $3)', [JSON.stringify(olderBackup), 'merge', false]);
    assert.equal(merged.counts.attempts, 0);

    const bAfter = await call(studentB, 'traps.export_my_data()');
    assert.equal(bAfter.attempts.length, 2);
    assert.equal(bAfter.questionNotes[0].note, 'Newer device note');
  });

  await t.test('settings mode updates preferences without modifying existing attempts, schedules, or notes', async () => {
    const settingsBackup = {
      schemaVersion: 1,
      attempts: [],
      schedule: [],
      questionNotes: [],
      prefs: {
        ...exported.prefs,
        exam: 'neetpg',
        theme: 'light',
        desiredRetention: 95,
      },
    };
    const res = await call(studentB, 'traps.restore_my_data($1::jsonb, $2, $3)', [JSON.stringify(settingsBackup), 'settings', false]);
    assert.equal(res.counts.prefs, 22);
    assert.equal(res.counts.attempts, 0);

    const bAfter = await call(studentB, 'traps.export_my_data()');
    assert.equal(bAfter.prefs.exam, 'neetpg');
    assert.equal(bAfter.prefs.theme, 'light');
    assert.equal(bAfter.prefs.desiredRetention, 95);
    assert.equal(bAfter.attempts.length, 2);
    assert.equal(bAfter.schedule.length, 2);
    assert.equal(bAfter.questionNotes[0].note, 'Newer device note');
  });

  await t.test('retired item_id and concept_id references are skipped safely with warning counts', async () => {
    const retiredItem = crypto.randomUUID();
    const retiredConcept = 'MED-retired-concept';
    const withRetired = structuredClone(exported);
    withRetired.attempts.push({
      ...exported.attempts[0],
      item_id: retiredItem,
      version_id: null,
      choice_indices: null,
      result_cleared: null,
    });
    withRetired.questionNotes.push({
      itemId: retiredItem,
      note: 'Note on retired question',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    });
    withRetired.studentConcepts.push({
      concept_id: retiredConcept,
      first_logged_at: '2026-12-01T00:00:00Z',
      times_logged: 1,
      cleared_at: null,
    });

    const dry = await call(studentA, 'traps.restore_my_data($1::jsonb, $2, $3)', [JSON.stringify(withRetired), 'replace', true]);
    assert.equal(dry.skipped.total, 3);
    assert.equal(dry.skipped.attempts, 1);
    assert.equal(dry.skipped.questionNotes, 1);
    assert.equal(dry.skipped.studentConcepts, 1);
    assert.ok(dry.skipped.retiredItems.includes(retiredItem));
    assert.ok(dry.skipped.retiredConcepts.includes(retiredConcept));

    const execRes = await call(studentA, 'traps.restore_my_data($1::jsonb, $2, $3)', [JSON.stringify(withRetired), 'replace', false]);
    assert.equal(execRes.skipped.total, 3);
    assert.equal(execRes.counts.attempts, 2);
  });

  await t.test('transactional rollback leaves existing student profile unchanged when an error occurs mid-restore', async () => {
    const before = await call(studentA, 'traps.export_my_data()');
    const broken = structuredClone(exported);
    // Corrupt an attempt mid-way after replace would have deleted data
    broken.attempts.push({
      ...exported.attempts[0],
      chosen: 99, // violates 0..11 check -> raises 22023
    });

    await assert.rejects(
      call(studentA, 'traps.restore_my_data($1::jsonb, $2, $3)', [JSON.stringify(broken), 'replace', false]),
      INVALID,
    );

    const after = await call(studentA, 'traps.export_my_data()');
    assert.equal(after.attempts.length, before.attempts.length);
    assert.equal(after.gtLogs.length, before.gtLogs.length);
    assert.deepEqual(after.prefs, before.prefs);
  });

  await t.test('non-students and wrong pg role are denied with 42501', async () => {
    for (const who of [agent, rev1, lead, null]) {
      await assert.rejects(
        call(who, 'traps.restore_my_data($1::jsonb, $2, $3)', [JSON.stringify({prefs: null}), 'merge', true]),
        DENIED,
      );
    }
    await assert.rejects(
      call(studentA, 'traps.restore_my_data($1::jsonb, $2, $3)', [JSON.stringify({prefs: null}), 'merge', true], 'recall_agent'),
      DENIED,
    );
  });
});
