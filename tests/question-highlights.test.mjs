import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  MAX_QUESTION_NOTE_LENGTH,
  appendNoteSnippet,
  hasAnyQuestionHighlights,
  highlightVersionKey,
  mergeQuestionHighlights,
  normalizeQuestionHighlights,
} from '../lib/question-tools.mjs';

const DENIED = {code: '42501'};
const INVALID = {code: '22023'};
const WRONG_STATE = {code: '55000'};

const CONCEPTS = [
  {conceptId: 'MED-hl-1', subject: 'Medicine', title: 'Highlight Concept 1', aliases: []},
  {conceptId: 'PHR-hl-2', subject: 'Pharmacology', title: 'Highlight Concept 2', aliases: []},
];

const mkQ = (itemId, conceptId, stemSuffix = '') => ({
  kind: 'question',
  tier: 'C',
  body: {
    itemId,
    conceptId,
    title: `Q ${itemId}`,
    stem: `Clinical vignette for ${itemId}.${stemSuffix} Which option is right?`,
    options: [0, 1, 2, 3].map((i) => ({
      text: `Option ${i} for ${itemId}`,
      rationale: `Detailed rationale ${i} explaining why option ${i} applies.`,
    })),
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
  mkQ('MED-hl-1-q1', 'MED-hl-1'),
  mkQ('PHR-hl-2-q1', 'PHR-hl-2'),
];

test('mergeQuestionHighlights keeps ranges from both payloads and joins overlaps', () => {
  const merged = mergeQuestionHighlights(
    {stem: [{start: 0, end: 5}], rationales: {0: [{start: 2, end: 4}], 1: [{start: 0, end: 3}]}},
    {stem: [{start: 4, end: 9}, {start: 20, end: 25}], rationales: {1: [{start: 8, end: 10}]}},
  );
  assert.deepEqual(merged, {
    stem: [{start: 0, end: 9}, {start: 20, end: 25}],
    rationales: {0: [{start: 2, end: 4}], 1: [{start: 0, end: 3}, {start: 8, end: 10}]},
  });
  assert.deepEqual(mergeQuestionHighlights(null, undefined), {stem: [], rationales: {}});
});

test('highlight helpers normalize ranges, detect non-empty highlights, and enforce 1,000-char note appending', () => {
  assert.equal(highlightVersionKey('item-1', 'ver-1'), 'item-1:ver-1');

  const normalized = normalizeQuestionHighlights(
    {
      stem: [
        {start: 10, end: 20},
        {start: 15, end: 25},
        {start: -5, end: 4},
        {start: 5, end: 5},
      ],
      rationales: {
        '0': [{start: 2, end: 9}],
        '2': [{start: 0, end: 3}, {start: 2, end: 6}],
        invalid: [{start: 0, end: 3}],
        empty: [],
      },
    },
    {stemLength: 22, rationaleLengths: {'0': 10, '2': 5}},
  );

  assert.deepEqual(normalized, {
    stem: [
      {start: 0, end: 4},
      {start: 10, end: 22},
    ],
    rationales: {
      '0': [{start: 2, end: 9}],
      '2': [{start: 0, end: 5}],
    },
  });
  assert.equal(hasAnyQuestionHighlights(normalized), true);
  assert.equal(hasAnyQuestionHighlights({stem: [], rationales: {}}), false);
  assert.equal(hasAnyQuestionHighlights(null), false);

  // appendNoteSnippet: empty input
  assert.deepEqual(appendNoteSnippet('Existing', '   '), {nextNote: 'Existing', status: 'empty'});

  // appendNoteSnippet: initial note
  assert.deepEqual(appendNoteSnippet('', '  Key finding  '), {
    nextNote: 'Key finding',
    status: 'appended',
  });

  // appendNoteSnippet: newline-separated append
  assert.deepEqual(appendNoteSnippet('First pearl', 'Second pearl'), {
    nextNote: 'First pearl\nSecond pearl',
    status: 'appended',
  });

  // appendNoteSnippet: truncates cleanly at MAX_QUESTION_NOTE_LENGTH (1000)
  const base = 'a'.repeat(MAX_QUESTION_NOTE_LENGTH - 6);
  const truncated = appendNoteSnippet(base, '1234567890');
  assert.equal(truncated.status, 'truncated');
  assert.equal(truncated.nextNote.length, MAX_QUESTION_NOTE_LENGTH);
  assert.equal(truncated.nextNote, `${base}\n12345`);

  // appendNoteSnippet: reports full when no room remains
  const fullBase = 'z'.repeat(MAX_QUESTION_NOTE_LENGTH);
  assert.deepEqual(appendNoteSnippet(fullBase, 'More text'), {
    nextNote: fullBase,
    status: 'full',
  });
});

test('SQL: question_highlights CRUD, version scoping, answer/mock_review hydration, and export/delete', async (t) => {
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

  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify(CONCEPTS)]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['hl-fixture', JSON.stringify(ENTRIES)]);
  const entries = (await db.query('select item_id, version_id from gate.draft_packet_entries')).rows;
  const versions = entries.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2]) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Reviewed']);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [versions]);

  const qRows = (await db.query("select item_id, version_id from traps.published where kind = 'question' order by item_id")).rows;
  assert.equal(qRows.length, 2);
  const [q1, q2] = qRows;

  await t.test('save_question_highlights enforces role, item/version validity, range validation, upsert, clear, and isolation', async () => {
    // Non-student denied
    await assert.rejects(
      call(rev1, 'traps.save_question_highlights($1::uuid, $2::uuid, $3::jsonb, $4::jsonb)', [
        q1.item_id,
        q1.version_id,
        JSON.stringify([{start: 0, end: 8}]),
        JSON.stringify({}),
      ]),
      DENIED,
    );
    await assert.rejects(call(rev1, 'traps.get_question_highlights($1::uuid[])', [null]), DENIED);

    // Unknown item rejected
    await assert.rejects(
      call(studentA, 'traps.save_question_highlights($1::uuid, $2::uuid, $3::jsonb, $4::jsonb)', [
        crypto.randomUUID(),
        q1.version_id,
        JSON.stringify([{start: 0, end: 8}]),
        JSON.stringify({}),
      ]),
      WRONG_STATE,
    );

    // Invalid range rejected (start >= end)
    await assert.rejects(
      call(studentA, 'traps.save_question_highlights($1::uuid, $2::uuid, $3::jsonb, $4::jsonb)', [
        q1.item_id,
        q1.version_id,
        JSON.stringify([{start: 10, end: 5}]),
        JSON.stringify({}),
      ]),
      INVALID,
    );

    // Invalid rationale key rejected (non-integer option key)
    await assert.rejects(
      call(studentA, 'traps.save_question_highlights($1::uuid, $2::uuid, $3::jsonb, $4::jsonb)', [
        q1.item_id,
        q1.version_id,
        JSON.stringify([]),
        JSON.stringify({abc: [{start: 0, end: 4}]}),
      ]),
      INVALID,
    );

    // Save stem + rationale highlights for Student A
    const saved = await call(studentA, 'traps.save_question_highlights($1::uuid, $2::uuid, $3::jsonb, $4::jsonb)', [
      q1.item_id,
      q1.version_id,
      JSON.stringify([{start: 0, end: 8}, {start: 15, end: 24}]),
      JSON.stringify({'1': [{start: 0, end: 12}], '2': []}),
    ]);
    assert.equal(saved.itemId, q1.item_id);
    assert.equal(saved.versionId, q1.version_id);
    assert.deepEqual(saved.stem, [{start: 0, end: 8}, {start: 15, end: 24}]);
    assert.deepEqual(saved.rationales, {'1': [{start: 0, end: 12}]});
    assert.ok(saved.updatedAt);

    // Student B sees nothing
    const bList = await call(studentB, 'traps.get_question_highlights($1::uuid[])', [[q1.item_id]]);
    assert.deepEqual(bList, {});

    // Version scoping: returned map is keyed by itemId:versionId so a different versionId does not inherit stale offsets
    const fetched = await call(studentA, 'traps.get_question_highlights($1::uuid[])', [[q1.item_id]]);
    const key = `${q1.item_id}:${q1.version_id}`;
    const otherVersion = crypto.randomUUID();
    assert.equal(fetched[`${q1.item_id}:${otherVersion}`], undefined);
    assert.deepEqual(fetched[key].stem, [{start: 0, end: 8}, {start: 15, end: 24}]);
    assert.deepEqual(fetched[key].rationales, {'1': [{start: 0, end: 12}]});

    // Student B saves own highlight on q1
    await call(studentB, 'traps.save_question_highlights($1::uuid, $2::uuid, $3::jsonb, $4::jsonb)', [
      q1.item_id,
      q1.version_id,
      JSON.stringify([{start: 2, end: 6}]),
      JSON.stringify({}),
    ]);

    // Clearing Student A's highlights removes row without affecting Student B
    const cleared = await call(studentA, 'traps.save_question_highlights($1::uuid, $2::uuid, $3::jsonb, $4::jsonb)', [
      q1.item_id,
      q1.version_id,
      JSON.stringify([]),
      JSON.stringify({}),
    ]);
    assert.deepEqual(cleared.stem, []);
    assert.deepEqual(cleared.rationales, {});
    assert.equal(cleared.updatedAt, null);

    const aAfterClear = await call(studentA, 'traps.get_question_highlights($1::uuid[])', [[q1.item_id]]);
    assert.deepEqual(aAfterClear, {});

    const bAfterClear = await call(studentB, 'traps.get_question_highlights($1::uuid[])', [[q1.item_id]]);
    assert.deepEqual(bAfterClear[key].stem, [{start: 2, end: 6}]);
  });

  await t.test('traps.answer and traps.mock_review hydrate version-matched highlights', async () => {
    await call(studentA, 'traps.save_question_highlights($1::uuid, $2::uuid, $3::jsonb, $4::jsonb)', [
      q1.item_id,
      q1.version_id,
      JSON.stringify([{start: 0, end: 8}]),
      JSON.stringify({'1': [{start: 9, end: 18}]}),
    ]);

    const graded1 = await call(studentA, "traps.answer($1::uuid, $2::uuid, $3::int[], 'sure', 'practice', $4::uuid)", [
      q1.item_id,
      q1.version_id,
      [1],
      crypto.randomUUID(),
    ]);
    assert.deepEqual(graded1.highlights, {
      stem: [{start: 0, end: 8}],
      rationales: {'1': [{start: 9, end: 18}]},
    });

    const graded2 = await call(studentA, "traps.answer($1::uuid, $2::uuid, $3::int[], 'unsure', 'practice', $4::uuid)", [
      q2.item_id,
      q2.version_id,
      [0],
      crypto.randomUUID(),
    ]);
    assert.equal(graded2.highlights, null);

    const mock = await call(studentA, "traps.start_mock('neet-pg')");
    assert.ok(mock && mock.sessionId);
    await call(studentA, 'traps.save_mock_answer($1::uuid,$2,$3::int[],$4,$5,$6)', [
      mock.sessionId,
      mock.items[0].itemIndex,
      [1],
      'sure',
      false,
      true,
    ]);
    await call(studentA, 'traps.submit_mock($1::uuid)', [mock.sessionId]);

    const review = await call(studentA, 'traps.mock_review($1::uuid)', [mock.sessionId]);
    const item1 = review.find((r) => r.itemId === q1.item_id);
    const item2 = review.find((r) => r.itemId === q2.item_id);
    assert.ok(item1 && item2);
    assert.deepEqual(item1.highlights, {
      stem: [{start: 0, end: 8}],
      rationales: {'1': [{start: 9, end: 18}]},
    });
    assert.equal(item2.highlights, null);
  });

  await t.test('export_my_data includes questionHighlights and delete_my_data wipes only the calling student', async () => {
    const exported = await call(studentA, 'traps.export_my_data()');
    assert.ok(Array.isArray(exported.questionHighlights));
    assert.equal(exported.questionHighlights.length, 1);
    assert.equal(exported.questionHighlights[0].itemId, q1.item_id);
    assert.equal(exported.questionHighlights[0].versionId, q1.version_id);
    assert.deepEqual(exported.questionHighlights[0].stem, [{start: 0, end: 8}]);
    assert.deepEqual(exported.questionHighlights[0].rationales, {'1': [{start: 9, end: 18}]});

    await call(studentA, 'traps.delete_my_data()');
    const aAfterDelete = await call(studentA, 'traps.get_question_highlights($1::uuid[])', [null]);
    assert.deepEqual(aAfterDelete, {});

    // Student B's highlights are untouched
    const key = `${q1.item_id}:${q1.version_id}`;
    const bAfterDelete = await call(studentB, 'traps.get_question_highlights($1::uuid[])', [null]);
    assert.deepEqual(bAfterDelete[key].stem, [{start: 2, end: 6}]);
  });
});
