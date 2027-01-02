import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {formatCustomRunTitle, MAX_CUSTOM_RUN_CONCEPTS} from '../lib/custom-runs.ts';

async function initDb() {
  const db = new PGlite();
  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  for (const file of (await readdir('postgres/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }
  return db;
}

const as = (db, who, role, sql, args = []) =>
  db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: who})]);
    return tx.query(sql, args);
  });

const call = async (db, who, expr, args = [], role = 'recall_web') =>
  (await as(db, who, role, `select ${expr} as r`, args)).rows[0].r;

async function newMember(db, role) {
  const id = crypto.randomUUID();
  await db.query('insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())', [id, role]);
  return id;
}

async function seedQuestions(db, specs) {
  const concepts = specs.map((s) => ({
    conceptId: s.conceptId,
    subject: s.subject,
    title: s.title ?? `Concept ${s.conceptId}`,
  }));
  await db.query(
    `insert into traps.concepts (concept_id, subject, title, aliases)
     select x->>'conceptId', x->>'subject', x->>'title', '{}'::text[]
     from jsonb_array_elements($1::jsonb) x
     on conflict (concept_id) do nothing`,
    [JSON.stringify(concepts)],
  );

  const items = [];
  for (const s of specs) {
    for (let i = 0; i < s.count; i++) {
      const itemId = crypto.randomUUID();
      const versionId = crypto.randomUUID();
      items.push({
        itemId,
        versionId,
        conceptId: s.conceptId,
        subject: s.subject,
        body: JSON.stringify({
          itemId: `${s.conceptId}-q${i + 1}`,
          conceptId: s.conceptId,
          title: `Q ${s.conceptId} #${i + 1}`,
          stem: `Clinical vignette for ${s.conceptId} #${i + 1}.`,
          options: [
            {text: 'Opt A', rationale: 'R0'},
            {text: 'Opt B', rationale: 'R1'},
            {text: 'Opt C', rationale: 'R2'},
            {text: 'Opt D', rationale: 'R3'},
          ],
          answerIndex: 1,
          anchors: [],
        }),
      });
    }
  }

  await db.query(
    `insert into gate.items (id, kind, tier, purpose)
     select u.item_id, 'question', 'C', 'normal'
     from unnest($1::uuid[]) u(item_id)`,
    [items.map((x) => x.itemId)],
  );
  await db.query(
    `insert into gate.versions (id, item_id, body, body_hash)
     select u.version_id, u.item_id, u.body::jsonb, ''
     from unnest($1::uuid[], $2::uuid[], $3::text[]) u(version_id, item_id, body)`,
    [items.map((x) => x.versionId), items.map((x) => x.itemId), items.map((x) => x.body)],
  );
  await db.query(
    `insert into traps.published (item_id, version_id, kind, concept_id, body)
     select u.item_id, u.version_id, 'question', u.concept_id, u.body::jsonb
     from unnest($1::uuid[], $2::uuid[], $3::text[], $4::text[]) u(item_id, version_id, concept_id, body)`,
    [items.map((x) => x.itemId), items.map((x) => x.versionId), items.map((x) => x.conceptId), items.map((x) => x.body)],
  );

  return items;
}

test('formatCustomRunTitle includes topic context when concepts or conceptTitles are present', () => {
  assert.equal(
    formatCustomRunTitle({
      subjects: ['Medicine'],
      concepts: ['MED-aki', 'MED-ag'],
      conceptTitles: ['Acute kidney injury (AKI)', 'Anion gap'],
      sources: ['unseen', 'wrong'],
      difficulty: 'any',
      savedTags: null,
    }),
    'Medicine · Acute kidney injury (AKI), Anion gap · Unseen, Wrong',
  );

  assert.equal(
    formatCustomRunTitle({
      subjects: ['Medicine', 'Pathology'],
      concepts: ['MED-1', 'MED-2', 'PAT-1'],
      conceptTitles: ['Acute kidney injury (AKI)', 'Anion gap', 'ARDS and pulmonary oedema'],
      sources: ['all'],
      difficulty: 'hard',
      savedTags: null,
    }),
    'Medicine, Pathology · Acute kidney injury (AKI), Anion gap +1 more · Hard',
  );

  // Fallback when conceptTitles are not provided
  assert.equal(
    formatCustomRunTitle({
      subjects: ['Medicine'],
      concepts: ['MED-aki'],
      sources: ['unseen'],
      difficulty: 'any',
      savedTags: null,
    }),
    'Medicine · 1 topic · Unseen',
  );

  // Backward compatibility when concepts is null
  assert.equal(
    formatCustomRunTitle({
      subjects: ['Medicine'],
      concepts: null,
      sources: ['unseen'],
      difficulty: 'any',
      savedTags: null,
    }),
    'Medicine · Unseen',
  );
});

test('multi-concept SQL filtering: source counts, bookmark tags, bank_page, custom_runs, and timed blocks', async (t) => {
  const db = await initDb();
  t.after(() => db.close());

  const student = await newMember(db, 'student');
  const items = await seedQuestions(db, [
    {conceptId: 'MED-aki', subject: 'Medicine', title: 'Acute kidney injury (AKI)', count: 4},
    {conceptId: 'MED-ag', subject: 'Medicine', title: 'Anion gap', count: 3},
    {conceptId: 'MED-ards', subject: 'Medicine', title: 'ARDS', count: 3},
    {conceptId: 'PAT-ards', subject: 'Pathology', title: 'ARDS and pulmonary oedema', count: 3},
  ]);

  const byConcept = (cid) => items.filter((it) => it.conceptId === cid);
  const aki = byConcept('MED-aki');
  const ag = byConcept('MED-ag');
  const medArds = byConcept('MED-ards');
  const patArds = byConcept('PAT-ards');

  // Record one wrong attempt on aki[0], save aki[1] with preset:high_yield, save ag[0] untagged,
  // and hold aki[3] in an open baseline diagnostic.
  await db.query(
    `insert into traps.attempts (student_id, concept_id, item_id, chosen, correct, confidence, mode, created_at)
     values ($1, $2, $3, 0, false, 'sure', 'practice', '2026-12-01T10:00:00Z')`,
    [student, aki[0].conceptId, aki[0].itemId],
  );
  await call(db, student, 'traps.toggle_saved_item_tag($1::uuid, $2)', [aki[1].itemId, 'preset:high_yield']);
  await call(db, student, 'traps.toggle_saved_item($1::uuid)', [ag[0].itemId]);
  await call(db, student, 'traps.toggle_saved_item($1::uuid)', [medArds[0].itemId]);
  await db.query(
    `insert into traps.diagnostics (student_id, kind, item_ids, version_ids, started_at)
     values ($1, 'baseline', $2::uuid[], $3::uuid[], clock_timestamp())`,
    [student, [aki[3].itemId], [aki[3].versionId]],
  );

  await t.test('1. bank_pool_source_counts and list_bookmark_tags recalculate accurately for multi-concept subsets', async () => {
    // Subject-only Medicine (10 total - 1 held = 9)
    const medOnly = await call(db, student, "traps.bank_pool_source_counts($1::text[], null, 'any', null, null)", [['Medicine']]);
    assert.equal(medOnly.all, 9);
    assert.equal(medOnly.unseen, 8);
    assert.equal(medOnly.wrong, 1);
    assert.equal(medOnly.saved, 3);

    // Scoped to MED-aki + MED-ag: 7 total - 1 held = 6 (1 wrong, 5 unseen, 2 saved)
    const akiAg = await call(db, student, "traps.bank_pool_source_counts($1::text[], null, 'any', null, $2::text[])", [
      ['Medicine'],
      ['MED-aki', 'MED-ag'],
    ]);
    assert.equal(akiAg.all, 6);
    assert.equal(akiAg.unseen, 5);
    assert.equal(akiAg.wrong, 1);
    assert.equal(akiAg.confident_miss, 1);
    assert.equal(akiAg.saved, 2);

    // Bookmark tags scoped to MED-aki + MED-ag: totalSaved=2, high_yield=1, untagged=1
    const tagsAkiAg = await call(db, student, "traps.list_bookmark_tags($1::text[], 'any', $2::text[])", [
      ['Medicine'],
      ['MED-aki', 'MED-ag'],
    ]);
    assert.equal(tagsAkiAg.totalSaved, 2);
    assert.equal(tagsAkiAg.untaggedCount, 1);
    const highYield = tagsAkiAg.tags.find((x) => x.key === 'preset:high_yield');
    assert.equal(highYield.count, 1);

    // Cross-subject ARDS (MED-ards + PAT-ards): 6 questions total, 1 saved
    const ardsCounts = await call(db, student, "traps.bank_pool_source_counts($1::text[], null, 'any', null, $2::text[])", [
      ['Medicine', 'Pathology'],
      ['MED-ards', 'PAT-ards'],
    ]);
    assert.equal(ardsCounts.all, 6);
    assert.equal(ardsCounts.unseen, 6);
    assert.equal(ardsCounts.saved, 1);

    // Rejects > 50 concepts
    const tooMany = Array.from({length: MAX_CUSTOM_RUN_CONCEPTS + 1}, (_, i) => `MED-c-${i}`);
    await assert.rejects(
      call(db, student, "traps.bank_pool_source_counts(null, null, 'any', null, $1::text[])", [tooMany]),
      {code: '22023'},
    );
  });

  await t.test('2. bank_page and custom_runs persist concepts, conceptTitles, and filter paged items strictly', async () => {
    const run = await call(
      db,
      student,
      'traps.create_custom_run($1::text[], $2::text[], $3, $4, $5, $6::text[], p_concepts => $7::text[])',
      [['Medicine', 'Pathology'], ['unseen'], 'any', 20, null, null, ['PAT-ards', 'MED-ards']],
    );
    assert.deepEqual(run.concepts, ['MED-ards', 'PAT-ards']);
    assert.deepEqual(run.conceptTitles, ['ARDS', 'ARDS and pulmonary oedema']);

    const fetched = await call(db, student, 'traps.get_custom_run($1::uuid)', [run.runId]);
    assert.deepEqual(fetched.concepts, ['MED-ards', 'PAT-ards']);
    assert.deepEqual(fetched.conceptTitles, ['ARDS', 'ARDS and pulmonary oedema']);

    const recent = await call(db, student, 'traps.recent_custom_runs(5)');
    assert.equal(recent[0].runId, run.runId);
    assert.deepEqual(recent[0].concepts, ['MED-ards', 'PAT-ards']);
    assert.deepEqual(recent[0].conceptTitles, ['ARDS', 'ARDS and pulmonary oedema']);

    const page = await call(
      db,
      student,
      "traps.bank_page($1::text[], null, $2::text[], 'any', $3, null, null, 10, null, $4::text[])",
      [['Medicine', 'Pathology'], ['unseen'], run.seed, run.concepts],
    );
    assert.equal(page.remainingFromPosition, 6);
    assert.equal(page.items.length, 6);
    const allowedIds = new Set([...medArds, ...patArds].map((x) => x.itemId));
    assert.ok(page.items.every((it) => allowedIds.has(it.itemId)));

    // Existing null-concept custom run remains backward compatible
    const legacyRun = await call(
      db,
      student,
      'traps.create_custom_run($1::text[], $2::text[], $3, $4, $5)',
      [['Medicine'], ['all'], 'any', 20, null],
    );
    assert.equal(legacyRun.concepts, null);
    assert.equal(legacyRun.conceptTitles, null);
  });

  await t.test('3. start_mock custom timed blocks draw strictly from selected concepts on both all and filtered paths', async () => {
    // Fast path: sources=['all'], difficulty='any'
    const blockAll = await call(db, student, 'traps.start_mock($1, $2::jsonb)', [
      'neet-pg',
      JSON.stringify({
        subjects: ['Medicine', 'Pathology'],
        concepts: ['MED-ards', 'PAT-ards'],
        sources: ['all'],
        difficulty: 'any',
        count: 10,
        durationMinutes: 12,
      }),
    ]);
    assert.equal(blockAll.totalItems, 6);
    const ardsIds = new Set([...medArds, ...patArds].map((x) => x.itemId));
    assert.ok(blockAll.items.every((it) => ardsIds.has(it.itemId)));
    assert.deepEqual(blockAll.customBlock.concepts, ['MED-ards', 'PAT-ards']);
    await call(db, student, 'traps.submit_mock($1::uuid)', [blockAll.sessionId]);

    // Filtered path: sources=['wrong'], scoped to MED-aki + MED-ag -> only aki[0]
    const blockWrong = await call(db, student, 'traps.start_mock($1, $2::jsonb)', [
      'neet-pg',
      JSON.stringify({
        subjects: ['Medicine'],
        concepts: ['MED-aki', 'MED-ag'],
        sources: ['wrong'],
        difficulty: 'any',
        count: 10,
        durationMinutes: 10,
      }),
    ]);
    assert.equal(blockWrong.totalItems, 1);
    assert.equal(blockWrong.items[0].itemId, aki[0].itemId);
    await call(db, student, 'traps.submit_mock($1::uuid)', [blockWrong.sessionId]);
  });

  await t.test('4. pass-reset watermarks still apply when filtering by concepts', async () => {
    await db.query(
      `insert into traps.qbank_resets (student_id, subject, reset_at) values ($1, 'Medicine', '2026-12-02T00:00:00Z')`,
      [student],
    );
    const afterReset = await call(db, student, "traps.bank_pool_source_counts($1::text[], null, 'any', null, $2::text[])", [
      ['Medicine'],
      ['MED-aki'],
    ]);
    // 4 AKI items - 1 held = 3; after Medicine reset, aki[0] is unseen again while confident_miss stays all-time
    assert.equal(afterReset.all, 3);
    assert.equal(afterReset.unseen, 3);
    assert.equal(afterReset.wrong, 0);
    assert.equal(afterReset.confident_miss, 1);
  });
});
