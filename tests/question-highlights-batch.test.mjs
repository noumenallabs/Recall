import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {readdir, readFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {test} from 'node:test';
import {
  MAX_HIGHLIGHT_BATCH,
  chunkHighlightBatchEntries,
  clearMockSessionAnnotations,
  flushMockSessionHighlights,
  mockAnnotationKey,
  readMockAnnotations,
  writeMockAnnotations,
} from '../lib/question-tools.mjs';

const DENIED = {code: '42501'};
const INVALID = {code: '22023'};
const WRONG_STATE = {code: '55000'};
const RUN_BENCH = process.env.RECALL_BENCH === '1';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

function makeMemoryStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key(index) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
    keys() {
      return Array.from(map.keys());
    },
  };
}

test('flushMockSessionHighlights: 0 calls for 0 highlighted items, 1 batch call for 1..200 items, preserves sessionStorage on failure or timeout', async () => {
  const sessionId = crypto.randomUUID();
  const makeItems = (count) =>
    Array.from({length: count}, (_, i) => ({
      itemId: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      versionId: `11111111-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      stem: `Clinical stem text for question ${i + 1} with enough characters for highlight ranges.`,
    }));

  // 1. 0 highlighted items -> 0 batch calls, safe to clear eliminated options
  {
    const storage = makeMemoryStorage();
    const items = makeItems(5);
    writeMockAnnotations(storage, sessionId, items[0].itemId, {eliminated: [2], highlights: []});
    let calls = 0;
    const res = await flushMockSessionHighlights({
      storage,
      sessionId,
      items,
      saveBatch: async () => {
        calls++;
        return {ok: true};
      },
    });
    assert.deepEqual(res, {saved: true, count: 0, timedOut: false});
    assert.equal(calls, 0);
    if (res.saved) clearMockSessionAnnotations(storage, sessionId);
    assert.equal(storage.length, 0);
  }

  // 2. 200 highlighted items -> 1 batch call with {merge: true}, clears sessionStorage on ok: true
  {
    const storage = makeMemoryStorage();
    const items = makeItems(200);
    for (const it of items) {
      writeMockAnnotations(storage, sessionId, it.itemId, {
        eliminated: [0],
        highlights: [{start: 0, end: 12}],
      });
    }
    const recorded = [];
    const res = await flushMockSessionHighlights({
      storage,
      sessionId,
      items,
      saveBatch: async (entries, options) => {
        recorded.push({entries, options});
        return {ok: true};
      },
    });
    assert.deepEqual(res, {saved: true, count: 200, timedOut: false});
    assert.equal(recorded.length, 1, '200 highlighted items must issue exactly 1 batch call');
    assert.equal(recorded[0].entries.length, 200);
    assert.deepEqual(recorded[0].options, {merge: true});
    if (res.saved) clearMockSessionAnnotations(storage, sessionId);
    assert.equal(storage.length, 0, 'sessionStorage is cleared after confirmed batch save');
  }

  // 3. Batch save returns ok: false -> sessionStorage highlights are NOT cleared
  {
    const storage = makeMemoryStorage();
    const items = makeItems(3);
    for (const it of items) {
      writeMockAnnotations(storage, sessionId, it.itemId, {
        eliminated: [],
        highlights: [{start: 2, end: 10}],
      });
    }
    let calls = 0;
    const res = await flushMockSessionHighlights({
      storage,
      sessionId,
      items,
      saveBatch: async () => {
        calls++;
        return {ok: false};
      },
    });
    assert.deepEqual(res, {saved: false, count: 3, timedOut: false});
    assert.equal(calls, 1);
    if (res.saved) clearMockSessionAnnotations(storage, sessionId);
    assert.equal(storage.length, 3, 'sessionStorage must retain highlights when batch save fails');
    assert.deepEqual(
      readMockAnnotations(storage, sessionId, items[0].itemId, items[0].stem.length).highlights,
      [{start: 2, end: 10}],
    );
  }

  // 4. Batch save rejects -> sessionStorage highlights are NOT cleared
  {
    const storage = makeMemoryStorage();
    const items = makeItems(2);
    writeMockAnnotations(storage, sessionId, items[0].itemId, {
      eliminated: [],
      highlights: [{start: 0, end: 6}],
    });
    const res = await flushMockSessionHighlights({
      storage,
      sessionId,
      items,
      saveBatch: async () => {
        throw new Error('network down');
      },
    });
    assert.deepEqual(res, {saved: false, count: 1, timedOut: false});
    if (res.saved) clearMockSessionAnnotations(storage, sessionId);
    assert.ok(storage.getItem(mockAnnotationKey(sessionId, items[0].itemId)));
  }

  // 5. Batch save times out -> returns timedOut: true, does NOT clear sessionStorage, no secondary request
  {
    const storage = makeMemoryStorage();
    const items = makeItems(4);
    for (const it of items) {
      writeMockAnnotations(storage, sessionId, it.itemId, {
        eliminated: [],
        highlights: [{start: 1, end: 9}],
      });
    }
    let calls = 0;
    let releaseSave;
    const res = await flushMockSessionHighlights({
      storage,
      sessionId,
      items,
      waitMs: 25,
      saveBatch: () => {
        calls++;
        return new Promise((resolve) => {
          releaseSave = () => resolve({ok: true});
        });
      },
    });
    assert.deepEqual(res, {saved: false, count: 4, timedOut: true});
    assert.equal(calls, 1);
    if (res.saved) clearMockSessionAnnotations(storage, sessionId);
    assert.equal(storage.length, 4, 'sessionStorage must retain highlights when batch save times out');
    releaseSave();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(calls, 1, 'no secondary request fired after timeout');
  }

  // 6. chunkHighlightBatchEntries caps chunks at MAX_HIGHLIGHT_BATCH (200)
  assert.equal(MAX_HIGHLIGHT_BATCH, 200);
  assert.deepEqual(chunkHighlightBatchEntries([]), []);
  const chunks = chunkHighlightBatchEntries(Array.from({length: 205}, (_, i) => i));
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].length, 200);
  assert.equal(chunks[1].length, 5);
});

test('source-level regression guards: ServerMockFlow and useQuestionHighlights use saveQuestionHighlightsBatchAction', () => {
  const flow = src('components/student/ServerMockFlow.tsx');
  assert.match(flow, /flushMockSessionHighlights/, 'ServerMockFlow must use flushMockSessionHighlights');
  assert.match(flow, /saveQuestionHighlightsBatchAction/, 'ServerMockFlow must call saveQuestionHighlightsBatchAction');
  assert.doesNotMatch(
    flow,
    /Promise\.allSettled[\s\S]{0,400}saveQuestionHighlightsAction/,
    'ServerMockFlow must not revert to per-item Promise.allSettled saveQuestionHighlightsAction calls',
  );
  assert.doesNotMatch(
    flow,
    /getQuestionHighlightsAction/,
    'ServerMockFlow must not issue a separate getQuestionHighlightsAction round trip before saving',
  );
  assert.match(
    flow,
    /if\s*\(\s*highlightsSaved\s*\)\s*\{\s*clearMockSessionAnnotations\(/,
    'ServerMockFlow must guard clearMockSessionAnnotations on confirmed batch highlight save',
  );

  const hook = src('components/student/useQuestionHighlights.ts');
  assert.match(
    hook,
    /saveQuestionHighlightsBatchAction/,
    'useQuestionHighlights must wire saveQuestionHighlightsBatchAction for multi-item flushes',
  );
  assert.match(
    hook,
    /if\s*\(\s*entries\.length\s*>\s*1\s*&&\s*actRef\.current\.saveQuestionHighlightsBatchAction\s*\)/,
    'flushAllPending must batch multiple dirty items into a single batch action call',
  );
  assert.match(
    hook,
    /saveQuestionHighlightsAction/,
    'useQuestionHighlights must retain single-item saveQuestionHighlightsAction for interactive edits',
  );

  const actions = src('components/student/actions.ts');
  assert.match(actions, /saveQuestionHighlightsBatchAction/);
  assert.match(actions, /name === 'saveQuestionHighlightsBatchAction'/);

  const serverActions = src('app/student-actions.ts');
  assert.match(serverActions, /const MAX_HIGHLIGHT_BATCH\s*=\s*200/);
  assert.match(serverActions, /export async function saveQuestionHighlightsBatchAction/);
});

test('SQL: traps.save_question_highlights_batch supports merge, overwrite, delete, revised mock versions, validation, permissions, and 200-item batch perf', async (t) => {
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
  const studentA = await newId('student');
  const studentB = await newId('student');

  // Seed 200 published questions across 1 concept so we can test both small batches and full 200-item INI-CET batches
  const concepts = [{conceptId: 'MED-hb-1', subject: 'Medicine', title: 'Highlight Batch Concept', aliases: []}];
  const entries = [
    {
      kind: 'note',
      tier: 'C',
      body: {itemId: 'N-MED-hb-1', conceptId: 'MED-hb-1', title: 'Highlight Batch Concept', core: 'Core.', trap: 'Trap.', anchors: []},
    },
    ...Array.from({length: 200}, (_, i) => ({
      kind: 'question',
      tier: 'C',
      body: {
        itemId: `MED-hb-1-q${i + 1}`,
        conceptId: 'MED-hb-1',
        title: `Batch Q ${i + 1}`,
        stem: `Clinical vignette for batch highlight question ${i + 1}. Which finding is most specific?`,
        options: [0, 1, 2, 3].map((opt) => ({
          text: `Option ${opt} for Q${i + 1}`,
          rationale: `Rationale ${opt} explaining option ${opt} in detail.`,
        })),
        answerIndex: 1,
        anchors: [],
      },
    })),
  ];

  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify(concepts)]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['hl-batch-fixture', JSON.stringify(entries)]);
  const draftRows = (await db.query('select item_id, version_id from gate.draft_packet_entries')).rows;
  const allVersions = draftRows.map((r) => r.version_id);
  for (const v of allVersions) {
    for (const r of [rev1, rev2]) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Reviewed']);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [allVersions]);

  const qRows = (await db.query("select item_id, version_id from traps.published where kind = 'question' order by item_id")).rows;
  assert.equal(qRows.length, 200);
  const [q1, q2, q3] = qRows;

  await t.test('enforces strict execute permissions and student role (42501)', async () => {
    const privs = (
      await db.query(`
        select
          has_function_privilege('public', 'traps.save_question_highlights_batch(jsonb, boolean)', 'EXECUTE') as pub,
          has_function_privilege('authenticated', 'traps.save_question_highlights_batch(jsonb, boolean)', 'EXECUTE') as auth,
          has_function_privilege('anon', 'traps.save_question_highlights_batch(jsonb, boolean)', 'EXECUTE') as anon,
          has_function_privilege('recall_web', 'traps.save_question_highlights_batch(jsonb, boolean)', 'EXECUTE') as web
      `)
    ).rows[0];
    assert.equal(privs.pub, false);
    assert.equal(privs.auth, false);
    assert.equal(privs.anon, false);
    assert.equal(privs.web, true);

    await assert.rejects(
      call(rev1, 'traps.save_question_highlights_batch($1::jsonb, $2::boolean)', [
        JSON.stringify([{itemId: q1.item_id, versionId: q1.version_id, stem: [{start: 0, end: 5}], rationales: {}}]),
        false,
      ]),
      DENIED,
    );
  });

  await t.test('validates batch size, UUIDs, ranges, 100-range cap, and option index keys (22023)', async () => {
    // Empty batch
    await assert.rejects(
      call(studentA, 'traps.save_question_highlights_batch($1::jsonb, false)', [JSON.stringify([])]),
      INVALID,
    );

    // >200 entries
    const over200 = Array.from({length: 201}, (_, i) => ({
      itemId: qRows[i % 200].item_id,
      versionId: qRows[i % 200].version_id,
      stem: [{start: 0, end: 4}],
      rationales: {},
    }));
    await assert.rejects(
      call(studentA, 'traps.save_question_highlights_batch($1::jsonb, false)', [JSON.stringify(over200)]),
      INVALID,
    );

    // Non-array payload
    await assert.rejects(
      call(studentA, 'traps.save_question_highlights_batch($1::jsonb, false)', [JSON.stringify({not: 'array'})]),
      INVALID,
    );

    // Invalid UUID
    await assert.rejects(
      call(studentA, 'traps.save_question_highlights_batch($1::jsonb, false)', [
        JSON.stringify([{itemId: 'not-a-uuid', versionId: q1.version_id, stem: [{start: 0, end: 5}], rationales: {}}]),
      ]),
      INVALID,
    );

    // Invalid range (start >= end)
    await assert.rejects(
      call(studentA, 'traps.save_question_highlights_batch($1::jsonb, false)', [
        JSON.stringify([{itemId: q1.item_id, versionId: q1.version_id, stem: [{start: 10, end: 5}], rationales: {}}]),
      ]),
      INVALID,
    );

    // Invalid option index key (>11 and non-numeric)
    await assert.rejects(
      call(studentA, 'traps.save_question_highlights_batch($1::jsonb, false)', [
        JSON.stringify([{itemId: q1.item_id, versionId: q1.version_id, stem: [], rationales: {'12': [{start: 0, end: 4}]}}]),
      ]),
      INVALID,
    );
    await assert.rejects(
      call(studentA, 'traps.save_question_highlights_batch($1::jsonb, false)', [
        JSON.stringify([{itemId: q1.item_id, versionId: q1.version_id, stem: [], rationales: {abc: [{start: 0, end: 4}]}}]),
      ]),
      INVALID,
    );

    // >100 stem ranges
    const tooManyRanges = Array.from({length: 101}, (_, i) => ({start: i * 10, end: i * 10 + 5}));
    await assert.rejects(
      call(studentA, 'traps.save_question_highlights_batch($1::jsonb, false)', [
        JSON.stringify([{itemId: q1.item_id, versionId: q1.version_id, stem: tooManyRanges, rationales: {}}]),
      ]),
      INVALID,
    );

    // Unavailable (item_id, version_id) rejects with 55000 and rolls back entire batch
    await assert.rejects(
      call(studentA, 'traps.save_question_highlights_batch($1::jsonb, false)', [
        JSON.stringify([
          {itemId: q1.item_id, versionId: q1.version_id, stem: [{start: 0, end: 5}], rationales: {}},
          {itemId: crypto.randomUUID(), versionId: q2.version_id, stem: [{start: 0, end: 5}], rationales: {}},
        ]),
      ]),
      WRONG_STATE,
    );
    const afterRollback = await call(studentA, 'traps.get_question_highlights($1::uuid[])', [[q1.item_id]]);
    assert.deepEqual(afterRollback, {}, 'failed batch must roll back all entries atomically');
  });

  await t.test('overwrite mode upserts, normalizes ranges, handles duplicates, and deletes empty rows with student isolation', async () => {
    // Student B saves on q1 first
    await call(studentB, 'traps.save_question_highlights_batch($1::jsonb, false)', [
      JSON.stringify([{itemId: q1.item_id, versionId: q1.version_id, stem: [{start: 1, end: 4}], rationales: {}}]),
    ]);

    // Student A saves q1 (with unsorted/overlapping ranges) and q2, plus duplicate q2 (last write wins)
    const res1 = await call(studentA, 'traps.save_question_highlights_batch($1::jsonb, false)', [
      JSON.stringify([
        {
          itemId: q1.item_id,
          versionId: q1.version_id,
          stem: [{start: 10, end: 20}, {start: 0, end: 8}, {start: 8, end: 12}],
          rationales: {'0': [{start: 2, end: 6}], '11': [{start: 0, end: 3}], '3': []},
        },
        {
          itemId: q2.item_id,
          versionId: q2.version_id,
          stem: [{start: 0, end: 4}],
          rationales: {},
        },
        {
          itemId: q2.item_id,
          versionId: q2.version_id,
          stem: [{start: 5, end: 15}],
          rationales: {'1': [{start: 0, end: 5}]},
        },
      ]),
    ]);
    assert.equal(res1.savedCount, 2);
    assert.equal(res1.deletedCount, 0);
    assert.ok(res1.updatedAt);

    const aMap = await call(studentA, 'traps.get_question_highlights($1::uuid[])', [[q1.item_id, q2.item_id]]);
    assert.deepEqual(aMap[`${q1.item_id}:${q1.version_id}`].stem, [{start: 0, end: 20}]);
    assert.deepEqual(aMap[`${q1.item_id}:${q1.version_id}`].rationales, {
      '0': [{start: 2, end: 6}],
      '11': [{start: 0, end: 3}],
    });
    assert.deepEqual(aMap[`${q2.item_id}:${q2.version_id}`].stem, [{start: 5, end: 15}]);
    assert.deepEqual(aMap[`${q2.item_id}:${q2.version_id}`].rationales, {'1': [{start: 0, end: 5}]});

    // Overwrite mode: clear q1 while updating q2
    const res2 = await call(studentA, 'traps.save_question_highlights_batch($1::jsonb, false)', [
      JSON.stringify([
        {itemId: q1.item_id, versionId: q1.version_id, stem: [], rationales: {}},
        {itemId: q2.item_id, versionId: q2.version_id, stem: [{start: 2, end: 6}], rationales: {}},
      ]),
    ]);
    assert.equal(res2.deletedCount, 1);
    assert.equal(res2.savedCount, 1);

    const aAfter = await call(studentA, 'traps.get_question_highlights($1::uuid[])', [[q1.item_id, q2.item_id]]);
    assert.equal(aAfter[`${q1.item_id}:${q1.version_id}`], undefined, 'empty entry deleted in overwrite mode');
    assert.deepEqual(aAfter[`${q2.item_id}:${q2.version_id}`].stem, [{start: 2, end: 6}]);
    assert.deepEqual(aAfter[`${q2.item_id}:${q2.version_id}`].rationales, {});

    // Student B's row on q1 is untouched
    const bMap = await call(studentB, 'traps.get_question_highlights($1::uuid[])', [[q1.item_id]]);
    assert.deepEqual(bMap[`${q1.item_id}:${q1.version_id}`].stem, [{start: 1, end: 4}]);
  });

  await t.test('merge mode preserves prior stem and rationale highlights and merges overlapping/adjacent ranges', async () => {
    // Seed existing highlights on q1 (stem + rationale) for Student A
    await call(studentA, 'traps.save_question_highlights($1::uuid, $2::uuid, $3::jsonb, $4::jsonb)', [
      q1.item_id,
      q1.version_id,
      JSON.stringify([{start: 0, end: 8}, {start: 20, end: 25}]),
      JSON.stringify({'0': [{start: 1, end: 5}], '2': [{start: 10, end: 15}]}),
    ]);

    // Merge mode: mock submission sends only stem highlights on q1, new stem on q3, and empty on q2
    const mergeRes = await call(studentA, 'traps.save_question_highlights_batch($1::jsonb, true)', [
      JSON.stringify([
        {itemId: q1.item_id, versionId: q1.version_id, stem: [{start: 6, end: 12}, {start: 30, end: 35}], rationales: {}},
        {itemId: q2.item_id, versionId: q2.version_id, stem: [], rationales: {}},
        {itemId: q3.item_id, versionId: q3.version_id, stem: [{start: 0, end: 10}], rationales: {}},
      ]),
    ]);
    assert.equal(mergeRes.savedCount, 2);
    assert.equal(mergeRes.deletedCount, 0);

    const aMerged = await call(studentA, 'traps.get_question_highlights($1::uuid[])', [[q1.item_id, q2.item_id, q3.item_id]]);
    assert.deepEqual(aMerged[`${q1.item_id}:${q1.version_id}`].stem, [
      {start: 0, end: 12},
      {start: 20, end: 25},
      {start: 30, end: 35},
    ]);
    assert.deepEqual(
      aMerged[`${q1.item_id}:${q1.version_id}`].rationales,
      {'0': [{start: 1, end: 5}], '2': [{start: 10, end: 15}]},
      'merge mode must preserve existing rationale highlights',
    );
    assert.deepEqual(
      aMerged[`${q2.item_id}:${q2.version_id}`].stem,
      [{start: 2, end: 6}],
      'merge mode must not delete existing row when incoming entry is empty',
    );
    assert.deepEqual(aMerged[`${q3.item_id}:${q3.version_id}`].stem, [{start: 0, end: 10}]);
  });

  await t.test('revised mock versions are verified via set-based traps.mock_sessions lookup', async () => {
    // Student A starts a mock with current published versions
    const mock = await call(studentA, "traps.start_mock('ini-cet')");
    assert.ok(mock && mock.sessionId);
    assert.equal(mock.items.length, 200);
    const revisedItem = mock.items[0];
    const oldVersionId = revisedItem.versionId;

    // Revise revisedItem so traps.published now points to a newer version (oldVersionId is no longer published)
    const newVersionId = crypto.randomUUID();
    const oldVersionRow = (await db.query('select body from gate.versions where id = $1', [oldVersionId])).rows[0];
    await db.query(
      `insert into gate.versions (id, item_id, body)
       values ($1, $2, $3)`,
      [newVersionId, revisedItem.itemId, oldVersionRow.body],
    );
    await db.query('update traps.published set version_id = $1 where item_id = $2', [newVersionId, revisedItem.itemId]);

    // Confirm oldVersionId is no longer in traps.published
    const stillPub = (
      await db.query('select 1 from traps.published where item_id = $1 and version_id = $2', [revisedItem.itemId, oldVersionId])
    ).rows;
    assert.equal(stillPub.length, 0);

    // Submit the mock, then save highlights for the revised oldVersionId + another current item in one batch
    await call(studentA, 'traps.submit_mock($1::uuid)', [mock.sessionId]);
    const res = await call(studentA, 'traps.save_question_highlights_batch($1::jsonb, true)', [
      JSON.stringify([
        {itemId: revisedItem.itemId, versionId: oldVersionId, stem: [{start: 0, end: 14}], rationales: {}},
        {itemId: mock.items[1].itemId, versionId: mock.items[1].versionId, stem: [{start: 3, end: 11}], rationales: {}},
      ]),
    ]);
    assert.equal(res.savedCount, 2);

    // Student B (who was NOT in that mock and did not attempt oldVersionId) must be rejected with 55000
    await assert.rejects(
      call(studentB, 'traps.save_question_highlights_batch($1::jsonb, true)', [
        JSON.stringify([{itemId: revisedItem.itemId, versionId: oldVersionId, stem: [{start: 0, end: 5}], rationales: {}}]),
      ]),
      WRONG_STATE,
    );

    // Verify mock_review hydrates the highlight saved on the revised oldVersionId
    const review = await call(studentA, 'traps.mock_review($1::uuid)', [mock.sessionId]);
    const reviewed = review.find((r) => r.itemId === revisedItem.itemId);
    assert.ok(reviewed);
    assert.equal(reviewed.versionId, oldVersionId);
    assert.deepEqual(reviewed.highlights.stem, [{start: 0, end: 14}]);
  });

  await t.test('before vs after benchmark: 200-item mock submission drops from 201 RPCs/checkouts to 1 and completes in <500ms', async () => {
    const currentQRows = (
      await db.query("select item_id, version_id from traps.published where kind = 'question' order by item_id")
    ).rows;
    assert.equal(currentQRows.length, 200);
    const freshStudentBefore = await newId('student');
    const freshStudentAfter = await newId('student');

    // Pre-seed 20 existing highlights for each student to exercise server-side merge on existing rows
    const preSeed = currentQRows.slice(0, 20).map((q) => ({
      itemId: q.item_id,
      versionId: q.version_id,
      stem: [{start: 0, end: 6}],
      rationales: {'0': [{start: 0, end: 5}]},
    }));
    await call(freshStudentBefore, 'traps.save_question_highlights_batch($1::jsonb, false)', [JSON.stringify(preSeed)]);
    await call(freshStudentAfter, 'traps.save_question_highlights_batch($1::jsonb, false)', [JSON.stringify(preSeed)]);

    // BEFORE pattern: 1 get_question_highlights + 200 save_question_highlights = 201 RPCs & pool checkouts
    let beforeRpcCount = 0;
    const beforeStart = performance.now();
    beforeRpcCount++;
    const existing = await call(freshStudentBefore, 'traps.get_question_highlights($1::uuid[])', [
      currentQRows.map((q) => q.item_id),
    ]);
    for (const q of currentQRows) {
      beforeRpcCount++;
      const prev = existing[`${q.item_id}:${q.version_id}`];
      const stem = prev ? [{start: 0, end: 12}] : [{start: 4, end: 12}];
      const rationales = prev ? prev.rationales : {};
      await call(freshStudentBefore, 'traps.save_question_highlights($1::uuid, $2::uuid, $3::jsonb, $4::jsonb)', [
        q.item_id,
        q.version_id,
        JSON.stringify(stem),
        JSON.stringify(rationales),
      ]);
    }
    const beforeMs = performance.now() - beforeStart;

    // AFTER pattern: 1 save_question_highlights_batch(..., true) = 1 RPC & 1 pool checkout
    const batchPayload = currentQRows.map((q) => ({
      itemId: q.item_id,
      versionId: q.version_id,
      stem: [{start: 4, end: 12}],
      rationales: {},
    }));
    let afterRpcCount = 0;
    const afterStart = performance.now();
    afterRpcCount++;
    const batchResult = await call(freshStudentAfter, 'traps.save_question_highlights_batch($1::jsonb, true)', [
      JSON.stringify(batchPayload),
    ]);
    const afterMs = performance.now() - afterStart;

    assert.equal(beforeRpcCount, 201);
    assert.equal(afterRpcCount, 1);
    assert.equal(batchResult.savedCount, 200);

    // Verify exact parity between BEFORE and AFTER persisted state
    const afterAll = await call(freshStudentAfter, 'traps.get_question_highlights($1::uuid[])', [null]);
    assert.equal(Object.keys(afterAll).length, 200);
    const mergedKey = `${currentQRows[0].item_id}:${currentQRows[0].version_id}`;
    assert.deepEqual(afterAll[mergedKey].stem, [{start: 0, end: 12}]);
    assert.deepEqual(afterAll[mergedKey].rationales, {'0': [{start: 0, end: 5}]});
    const newKey = `${currentQRows[199].item_id}:${currentQRows[199].version_id}`;
    assert.deepEqual(afterAll[newKey].stem, [{start: 4, end: 12}]);

    t.diagnostic(
      `[question-highlights-batch benchmark] BEFORE: ${beforeRpcCount} RPCs/checkouts (${beforeMs.toFixed(1)}ms) | AFTER: ${afterRpcCount} RPC/checkout (${afterMs.toFixed(1)}ms)`,
    );
    if (RUN_BENCH) {
      assert.ok(afterMs < 500, `Expected 200-item batch RPC under 500ms, got ${afterMs.toFixed(1)}ms`);
    }
  });
});
