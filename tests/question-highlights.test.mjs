import {PGlite} from '@electric-sql/pglite';
import {readFileSync, existsSync} from 'node:fs';
import {readdir, readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import React from 'react';
import {createRoot} from 'react-dom/client';
import {transformSync} from 'next/dist/build/swc/index.js';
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

  await t.test('daily_set, bank_page, next_card, and hunt embed version-matched highlights, isolate students/versions, and keep grants intact', async () => {
    const expectedQ1 = {
      stem: [{start: 0, end: 8}],
      rationales: {'1': [{start: 9, end: 18}]},
    };

    // Use a fresh studentC with no attempts so hunt (14-day filter), daily_set, bank_page, and next_card all return q1 and q2
    const studentC = await newId('student');
    const studentD = await newId('student');

    await call(studentC, 'traps.save_question_highlights($1::uuid, $2::uuid, $3::jsonb, $4::jsonb)', [
      q1.item_id,
      q1.version_id,
      JSON.stringify(expectedQ1.stem),
      JSON.stringify(expectedQ1.rationales),
    ]);

    // 1. traps.daily_set (uses traps.question_views)
    const dailyC = await call(studentC, 'traps.daily_set(false)');
    const dailyQ1 = dailyC.items.find((it) => it.itemId === q1.item_id);
    const dailyQ2 = dailyC.items.find((it) => it.itemId === q2.item_id);
    assert.ok(dailyQ1 && dailyQ2);
    assert.deepEqual(dailyQ1.highlights, expectedQ1);
    assert.equal(dailyQ2.highlights, null);

    // Cross-student isolation: studentD sees null for q1
    const dailyD = await call(studentD, 'traps.daily_set(false)');
    const dailyDQ1 = dailyD.items.find((it) => it.itemId === q1.item_id);
    assert.ok(dailyDQ1);
    assert.equal(dailyDQ1.highlights, null);

    // 2. traps.bank_page (uses traps.question_views)
    const bankC = await call(
      studentC,
      'traps.bank_page($1::text[],$2,$3::text[],$4,$5,$6,$7::uuid,$8,$9::text[])',
      [null, null, ['all'], 'any', '0123456789abcdef0123456789abcdef', null, null, 10, null],
    );
    const bankQ1 = bankC.items.find((it) => it.itemId === q1.item_id);
    const bankQ2 = bankC.items.find((it) => it.itemId === q2.item_id);
    assert.ok(bankQ1 && bankQ2);
    assert.deepEqual(bankQ1.highlights, expectedQ1);
    assert.equal(bankQ2.highlights, null);

    // 3. traps.hunt (uses traps.question_view)
    const huntMed = await call(studentC, "traps.hunt('Medicine', 5)");
    const huntPhr = await call(studentC, "traps.hunt('Pharmacology', 5)");
    const huntQ1 = [...huntMed, ...huntPhr].find((it) => it.itemId === q1.item_id);
    const huntQ2 = [...huntMed, ...huntPhr].find((it) => it.itemId === q2.item_id);
    assert.ok(huntQ1 && huntQ2);
    assert.deepEqual(huntQ1.highlights, expectedQ1);
    assert.equal(huntQ2.highlights, null);

    // 4. traps.next_card (uses traps.question_view)
    const q1Concept = (await db.query('select concept_id from traps.published where item_id = $1', [q1.item_id])).rows[0]
      .concept_id;
    const q2Concept = (await db.query('select concept_id from traps.published where item_id = $1', [q2.item_id])).rows[0]
      .concept_id;
    const gtC = await call(studentC, "traps.log_gt('Recall', 'HL GT', current_date, null::date, 2, 0, $1::uuid)", [
      crypto.randomUUID(),
    ]);
    await call(studentC, 'traps.add_entry($1::uuid, $2, null, $3, false, $4::uuid)', [
      gtC,
      q1Concept,
      '1',
      crypto.randomUUID(),
    ]);
    const cardC = await call(studentC, 'traps.next_card()');
    assert.ok(cardC && cardC.itemId === q1.item_id);
    assert.deepEqual(cardC.highlights, expectedQ1);

    const gtD = await call(studentD, "traps.log_gt('Recall', 'HL GT D', current_date, null::date, 2, 0, $1::uuid)", [
      crypto.randomUUID(),
    ]);
    await call(studentD, 'traps.add_entry($1::uuid, $2, null, $3, false, $4::uuid)', [
      gtD,
      q2Concept,
      '1',
      crypto.randomUUID(),
    ]);
    const cardD = await call(studentD, 'traps.next_card()');
    assert.ok(cardD && cardD.itemId === q2.item_id);
    assert.equal(cardD.highlights, null);

    // 5. Null actor (no JWT claims) returns highlights: null
    const unauthViews = (await db.query('select view from traps.question_views($1::uuid[])', [[q1.item_id]])).rows;
    assert.equal(unauthViews.length, 1);
    assert.equal(unauthViews[0].view.highlights, null);
    const unauthView = (
      await db.query("select traps.question_view($1::uuid, $2, '{}'::jsonb) as view", [q1.item_id, q1Concept])
    ).rows[0].view;
    assert.equal(unauthView.highlights, null);

    // 6. Grants remain intact: recall_web cannot execute internal question_views / question_view directly
    await assert.rejects(
      as(studentC, 'recall_web', 'select * from traps.question_views($1::uuid[])', [[q1.item_id]]),
      DENIED,
    );
    await assert.rejects(
      as(studentC, 'recall_web', "select traps.question_view($1::uuid, $2, '{}'::jsonb)", [q1.item_id, q1Concept]),
      DENIED,
    );

    // 7. Version scoping: saving highlights on a non-active version does not leak onto the active version
    const q1Body = (await db.query('select body from traps.published where item_id = $1', [q1.item_id])).rows[0].body;
    const revisedBody = {...q1Body, stem: `${q1Body.stem} (revised)`};
    const newVersionId = (
      await db.query(
        'insert into gate.versions (item_id, body) values ($1, $2::jsonb) returning id',
        [q1.item_id, JSON.stringify(revisedBody)],
      )
    ).rows[0].id;
    await db.query('update traps.published set version_id = $1, body = $2::jsonb where item_id = $3', [
      newVersionId,
      JSON.stringify(revisedBody),
      q1.item_id,
    ]);
    try {
      const dailyAfterRev = await call(studentC, 'traps.daily_set(false)');
      const revQ1 = dailyAfterRev.items.find((it) => it.itemId === q1.item_id);
      assert.ok(revQ1);
      assert.equal(revQ1.versionId, newVersionId);
      assert.equal(revQ1.highlights, null);

      const huntAfterRev = await call(studentC, "traps.hunt('Medicine', 5)");
      const huntRevQ1 = huntAfterRev.find((it) => it.itemId === q1.item_id);
      if (huntRevQ1) {
        assert.equal(huntRevQ1.versionId, newVersionId);
        assert.equal(huntRevQ1.highlights, null);
      }
    } finally {
      // Restore original published version for subsequent subtests
      await db.query('update traps.published set version_id = $1, body = $2::jsonb where item_id = $3', [
        q1.version_id,
        JSON.stringify(q1Body),
        q1.item_id,
      ]);
    }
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

// ---------- Hook unit & regression tests for useQuestionHighlights ----------

const REPO_ROOT = path.resolve(new URL('..', import.meta.url).pathname);

function loadTsModule(relPath) {
  const nodeRequire = createRequire(import.meta.url);
  const cache = new Map();
  function resolveFile(fromDir, spec) {
    const base = path.resolve(fromDir, spec);
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}.mjs`, `${base}.js`]) {
      if (existsSync(candidate)) return candidate;
    }
    return null;
  }
  function load(absPath) {
    if (cache.has(absPath)) return cache.get(absPath).exports;
    const mod = {exports: {}};
    cache.set(absPath, mod);
    const source = readFileSync(absPath, 'utf8');
    const isTs = absPath.endsWith('.ts') || absPath.endsWith('.tsx');
    const {code} = transformSync(source, {
      filename: absPath,
      jsc: {
        parser: isTs ? {syntax: 'typescript', tsx: absPath.endsWith('.tsx')} : {syntax: 'ecmascript'},
        target: 'es2022',
      },
      module: {type: 'commonjs'},
    });
    const dir = path.dirname(absPath);
    const localRequire = (spec) => {
      if (spec.startsWith('.')) {
        const resolved = resolveFile(dir, spec);
        if (resolved) return load(resolved);
      }
      return nodeRequire(spec);
    };
    const fn = vm.runInThisContext(`(function(exports, require, module, __filename, __dirname) {\n${code}\n})`, {
      filename: absPath,
    });
    fn(mod.exports, localRequire, mod, absPath, dir);
    return mod.exports;
  }
  return load(path.join(REPO_ROOT, relPath));
}

function createTinyDom() {
  class MiniNode {
    constructor(nodeType, nodeName, ownerDocument) {
      this.nodeType = nodeType;
      this.nodeName = nodeName;
      this.ownerDocument = ownerDocument;
      this.parentNode = null;
      this.childNodes = [];
    }
    appendChild(child) {
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }
    removeChild(child) {
      const idx = this.childNodes.indexOf(child);
      if (idx !== -1) this.childNodes.splice(idx, 1);
      child.parentNode = null;
      return child;
    }
    insertBefore(child, before) {
      if (!before) return this.appendChild(child);
      const idx = this.childNodes.indexOf(before);
      child.parentNode = this;
      if (idx === -1) this.childNodes.push(child);
      else this.childNodes.splice(idx, 0, child);
      return child;
    }
  }
  class MiniElement extends MiniNode {
    constructor(tag, doc) {
      super(1, tag.toUpperCase(), doc);
      this.tagName = tag.toUpperCase();
      this.style = {};
      this.namespaceURI = 'http://www.w3.org/1999/xhtml';
    }
    setAttribute() {}
    removeAttribute() {}
    addEventListener() {}
    removeEventListener() {}
  }
  const document = {
    nodeType: 9,
    activeElement: null,
    createElement(tag) {
      return new MiniElement(tag, document);
    },
    createTextNode(text) {
      const n = new MiniNode(3, '#text', document);
      n.nodeValue = String(text);
      return n;
    },
    createComment(text) {
      const n = new MiniNode(8, '#comment', document);
      n.nodeValue = String(text);
      return n;
    },
    addEventListener() {},
    removeEventListener() {},
  };
  document.documentElement = new MiniElement('html', document);
  document.body = new MiniElement('body', document);
  class MiniIFrameElement extends MiniElement {}
  const window = {
    document,
    navigator: {userAgent: 'node'},
    HTMLElement: MiniElement,
    HTMLIFrameElement: MiniIFrameElement,
    Element: MiniElement,
    Node: MiniNode,
    addEventListener() {},
    removeEventListener() {},
  };
  document.defaultView = window;
  return {window, document, MiniElement, MiniIFrameElement, MiniNode};
}

async function withHookHarness(fn) {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevHTMLElement = globalThis.HTMLElement;
  const prevHTMLIFrameElement = globalThis.HTMLIFrameElement;
  const prevElement = globalThis.Element;
  const prevNode = globalThis.Node;
  const prevActEnv = globalThis.IS_REACT_ACT_ENVIRONMENT;
  const {window, document, MiniElement, MiniIFrameElement, MiniNode} = createTinyDom();
  globalThis.window = window;
  globalThis.document = document;
  globalThis.HTMLElement = MiniElement;
  globalThis.HTMLIFrameElement = MiniIFrameElement;
  globalThis.Element = MiniElement;
  globalThis.Node = MiniNode;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await fn({root});
  } finally {
    await React.act(async () => {
      root.unmount();
    });
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
    globalThis.HTMLElement = prevHTMLElement;
    globalThis.HTMLIFrameElement = prevHTMLIFrameElement;
    globalThis.Element = prevElement;
    globalThis.Node = prevNode;
    globalThis.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
  }
}

test('useQuestionHighlights hydrates embedded highlights synchronously with zero fallback calls and falls back only when undefined', async () => {
  const {
    useQuestionHighlights,
    shouldFetchQuestionHighlights,
    resolveInitialQuestionHighlights,
  } = loadTsModule('components/student/useQuestionHighlights.ts');

  // Pure helper checks mirroring lib/interval-preview.ts
  const embedded = {stem: [{start: 0, end: 10}], rationales: {'1': [{start: 2, end: 8}]}};
  assert.equal(shouldFetchQuestionHighlights(embedded), false);
  assert.equal(shouldFetchQuestionHighlights(null), false);
  assert.equal(shouldFetchQuestionHighlights(undefined), true);
  assert.deepEqual(resolveInitialQuestionHighlights(embedded), embedded);
  assert.equal(resolveInitialQuestionHighlights(null), null);
  assert.equal(resolveInitialQuestionHighlights(undefined), null);
  assert.equal(resolveInitialQuestionHighlights({stem: [], rationales: {}}), null);

  await withHookHarness(async ({root}) => {
    const getCalls = [];
    const saveCalls = [];
    const firstRenderSnapshots = [];
    let latest;

    const actStub = {
      getQuestionHighlightsAction: async (ids) => {
        getCalls.push(ids);
        return {
          ok: true,
          data: {
            'item-undef:ver-u': {
              itemId: 'item-undef',
              versionId: 'ver-u',
              stem: [{start: 5, end: 12}],
              rationales: {},
              updatedAt: '2026-12-31T00:00:00Z',
            },
          },
        };
      },
      saveQuestionHighlightsAction: async (itemId, versionId, data) => {
        saveCalls.push({itemId, versionId, data});
        return {ok: true, data: {itemId, versionId, ...data, updatedAt: '2026-12-31T00:00:00Z'}};
      },
    };

    function Harness(props) {
      const result = useQuestionHighlights({act: actStub, ...props});
      if (!firstRenderSnapshots.some((s) => s.key === `${props.itemId}:${props.versionId}`)) {
        firstRenderSnapshots.push({
          key: `${props.itemId}:${props.versionId}`,
          highlights: result.highlights,
          syncStatus: result.syncStatus,
        });
      }
      latest = result;
      return null;
    }

    // 1. Embedded non-null highlights: synchronously visible on first render, zero getQuestionHighlightsAction calls
    await React.act(async () => {
      root.render(
        React.createElement(Harness, {
          active: true,
          itemId: 'item-1',
          versionId: 'ver-1',
          initialHighlights: embedded,
        }),
      );
    });
    assert.deepEqual(firstRenderSnapshots[0], {
      key: 'item-1:ver-1',
      highlights: embedded,
      syncStatus: 'saved',
    });
    assert.deepEqual(latest.highlights, embedded);
    assert.equal(latest.syncStatus, 'saved');
    assert.equal(getCalls.length, 0);

    // Immediate rationale edit preserves embedded stem highlights
    await React.act(async () => {
      latest.updateRationaleHighlights('item-1', 'ver-1', 2, [{start: 0, end: 6}]);
    });
    assert.deepEqual(latest.highlights, {
      stem: [{start: 0, end: 10}],
      rationales: {'1': [{start: 2, end: 8}], '2': [{start: 0, end: 6}]},
    });

    // Post-answer hydrateHighlights does not overwrite dirty edits
    await React.act(async () => {
      latest.hydrateHighlights('item-1', 'ver-1', {stem: [{start: 0, end: 10}], rationales: {}});
    });
    assert.deepEqual(latest.highlights.rationales['2'], [{start: 0, end: 6}]);

    // 2. Explicit null highlights: zero getQuestionHighlightsAction calls
    await React.act(async () => {
      root.render(
        React.createElement(Harness, {
          active: true,
          itemId: 'item-2',
          versionId: 'ver-2',
          initialHighlights: null,
        }),
      );
    });
    assert.deepEqual(latest.highlights, {stem: [], rationales: {}});
    assert.equal(latest.syncStatus, 'idle');
    assert.equal(getCalls.length, 0);

    // Post-answer hydrateHighlights still reconciles non-dirty items
    await React.act(async () => {
      latest.hydrateHighlights('item-2', 'ver-2', {stem: [{start: 1, end: 4}], rationales: {}});
    });
    assert.deepEqual(latest.highlights, {stem: [{start: 1, end: 4}], rationales: {}});
    assert.equal(latest.syncStatus, 'saved');

    // 3. Rolling-deploy fallback: initialHighlights === undefined triggers getQuestionHighlightsAction once
    await React.act(async () => {
      root.render(
        React.createElement(Harness, {
          active: true,
          itemId: 'item-undef',
          versionId: 'ver-u',
          initialHighlights: undefined,
        }),
      );
    });
    assert.deepEqual(getCalls, [['item-undef']]);
    assert.deepEqual(latest.highlights, {stem: [{start: 5, end: 12}], rationales: {}});
    assert.equal(latest.syncStatus, 'saved');

    // 4. Rolling-deploy fallback preserves dirtyKeysRef conflict merging if learner edits before fetch resolves
    let resolveDeferred;
    actStub.getQuestionHighlightsAction = (ids) => {
      getCalls.push(ids);
      return new Promise((resolve) => {
        resolveDeferred = resolve;
      });
    };
    await React.act(async () => {
      root.render(
        React.createElement(Harness, {
          active: true,
          itemId: 'item-race',
          versionId: 'ver-r',
          initialHighlights: undefined,
        }),
      );
    });
    await React.act(async () => {
      latest.updateStemHighlights('item-race', 'ver-r', [{start: 20, end: 26}]);
    });
    await React.act(async () => {
      resolveDeferred({
        ok: true,
        data: {
          'item-race:ver-r': {
            itemId: 'item-race',
            versionId: 'ver-r',
            stem: [{start: 0, end: 4}],
            rationales: {},
            updatedAt: '2026-12-31T00:00:00Z',
          },
        },
      });
      await Promise.resolve();
    });
    assert.deepEqual(latest.highlights, {
      stem: [
        {start: 0, end: 4},
        {start: 20, end: 26},
      ],
      rationales: {},
    });
  });
});

test('regression: stepping through a 20-question session with embedded highlights issues zero getQuestionHighlightsAction calls', async () => {
  const {useQuestionHighlights} = loadTsModule('components/student/useQuestionHighlights.ts');

  await withHookHarness(async ({root}) => {
    let fetchCount = 0;
    let latest;
    const actStub = {
      getQuestionHighlightsAction: async () => {
        fetchCount += 1;
        throw new Error('Regression: getQuestionHighlightsAction must not be called when embedded highlights are present');
      },
      saveQuestionHighlightsAction: async () => ({ok: true}),
    };

    function Harness(props) {
      latest = useQuestionHighlights({act: actStub, ...props});
      return null;
    }

    for (let i = 0; i < 20; i++) {
      const initialHighlights = i % 2 === 0 ? {stem: [{start: 0, end: 5 + i}], rationales: {}} : null;
      await React.act(async () => {
        root.render(
          React.createElement(Harness, {
            active: true,
            itemId: `daily-item-${i}`,
            versionId: `daily-ver-${i}`,
            initialHighlights,
          }),
        );
      });
      if (initialHighlights) {
        assert.deepEqual(latest.highlights, initialHighlights);
      } else {
        assert.deepEqual(latest.highlights, {stem: [], rationales: {}});
      }
    }

    assert.equal(fetchCount, 0);
  });
});

test('QuizFlow, StudyFlow, HuntFlow, and usePracticeSession wire initialHighlights into useQuestionHighlights', () => {
  const practiceSession = readFileSync(new URL('../components/student/usePracticeSession.ts', import.meta.url), 'utf8');
  const quizFlow = readFileSync(new URL('../components/student/QuizFlow.tsx', import.meta.url), 'utf8');
  const studyFlow = readFileSync(new URL('../components/student/StudyFlow.tsx', import.meta.url), 'utf8');
  const huntFlow = readFileSync(new URL('../components/student/HuntFlow.tsx', import.meta.url), 'utf8');

  assert.match(practiceSession, /initialHighlights\?:\s*QuestionHighlights\s*\|\s*null/);
  assert.match(practiceSession, /useQuestionHighlights\(\{[\s\S]*?initialHighlights[\s\S]*?\}\)/);
  assert.match(quizFlow, /initialHighlights:\s*currentItem\?\.highlights/);
  assert.match(studyFlow, /initialHighlights:\s*card\?\.highlights/);
  assert.match(huntFlow, /initialHighlights:\s*currentItem\?\.highlights/);
});
