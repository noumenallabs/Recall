import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const DENIED = {code: '42501'};
const INVALID = {code: '22023'};

const CONCEPTS = [
  {conceptId: 'MED-nephrotic', subject: 'Medicine', title: 'Minimal Change Nephrotic Syndrome', aliases: ['MCNS', 'lipoid nephrosis']},
  {conceptId: 'PHR-rifampin', subject: 'Pharmacology', title: 'Rifampicin Mechanism and Toxicity', aliases: ['rifampin']},
  {conceptId: 'SUR-hernia', subject: 'Surgery', title: 'Direct vs Indirect Inguinal Hernia', aliases: ['Hesselbach triangle']},
  {conceptId: 'MED-unreleased', subject: 'Medicine', title: 'Unreleased Draft Syndrome', aliases: ['secret draft']},
];

const mkQ = (itemId, conceptId, stem, rationale, extra = {}) => ({
  kind: 'question',
  tier: 'C',
  body: {
    itemId,
    conceptId,
    title: `Question ${itemId}`,
    stem,
    options: [
      {text: `Option A for ${itemId}`, rationale: `Wrong rationale A for ${itemId}`},
      {text: `Option B for ${itemId}`, rationale},
      {text: `Option C for ${itemId}`, rationale: `Wrong rationale C for ${itemId}`},
      {text: `Option D for ${itemId}`, rationale: `Wrong rationale D for ${itemId}`},
    ],
    answerIndex: 1,
    anchors: [],
    ...extra,
  },
});

const RELEASED_ENTRIES = [
  ...CONCEPTS.slice(0, 3).map((c) => ({
    kind: 'note',
    tier: 'C',
    body: {itemId: `N-${c.conceptId}`, conceptId: c.conceptId, title: c.title, core: 'Core.', trap: 'Trap.', anchors: []},
  })),
  mkQ(
    'MED-nephrotic-q1',
    'MED-nephrotic',
    'A 6-year-old boy presents with periorbital edema and heavy proteinuria. Electron microscopy shows podocyte effacement.',
    'KEY_SECRET_EXPLANATION_STEROID_RESPONSIVE_PODOCYTOPATHY: prednisolone induces remission.',
    {pyqExam: 'NEET PG', pyqYear: 2023, highYield: true, authorDifficulty: 'hard'},
  ),
  mkQ(
    'PHR-rifampin-q1',
    'PHR-rifampin',
    'A patient on antitubercular therapy develops orange-red discoloration of urine and tears.',
    'KEY_SECRET_EXPLANATION_RNAPOL: Rifampicin inhibits DNA-dependent RNA polymerase and induces CYP450.',
    {pyqExam: 'INI-CET', pyqYear: 2024, highYield: true, difficulty: 'easy'},
  ),
  mkQ(
    'SUR-hernia-q1',
    'SUR-hernia',
    'Which anatomical boundary forms the lateral border of Hesselbach triangle in direct inguinal hernia?',
    'KEY_SECRET_EXPLANATION_EPIGASTRIC: Inferior epigastric vessels form the lateral border.',
    {pyqExam: 'FMGE', pyqYear: 2022, highYield: false, difficulty: 'medium'},
  ),
  // Untagged question: no pyqExam, no highYield, no authorDifficulty
  mkQ(
    'MED-nephrotic-q2',
    'MED-nephrotic',
    'Which lipid abnormality is most characteristic in persistent nephrotic syndrome?',
    'KEY_SECRET_EXPLANATION_LIPIDS: Hypercholesterolemia with oval fat bodies in urine.',
  ),
];

const UNRELEASED_ENTRIES = [
  mkQ(
    'MED-unreleased-q1',
    'MED-unreleased',
    'Unreviewed quarantine canary stem with zyxwvutsrqponmlk marker.',
    'Never visible.',
    {pyqExam: 'NEET PG', pyqYear: 2025, highYield: true, authorDifficulty: 'hard'},
  ),
];

test('full-text search, PYQ tags, high-yield, and hybrid difficulty SQL', async (t) => {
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
  const student = await newId('student');

  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify(CONCEPTS)]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['search-released', JSON.stringify(RELEASED_ENTRIES)]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['search-unreleased', JSON.stringify(UNRELEASED_ENTRIES)]);

  const releasedRows = (
    await db.query("select record_key, item_id, version_id from gate.draft_packet_entries where packet_key = 'search-released'")
  ).rows;
  const itemByKey = new Map(releasedRows.map((r) => [r.record_key, r]));

  for (const row of releasedRows) {
    for (const r of [rev1, rev2]) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [row.version_id, 'approve', 'OK']);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [row.version_id, 'Verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [releasedRows.map((r) => r.version_id)]);

  await t.test('1. Zero-rewrite schema: traps.published untouched, sparse traps.question_tags, computed expression GIN indexes, and _v2 inlinability', async () => {
    // traps.published must NOT have added metadata or search_tsv columns (no table rewrite!)
    const pubCols = (
      await db.query(
        `select column_name from information_schema.columns
         where table_schema = 'traps' and table_name = 'published'`,
      )
    ).rows.map((r) => r.column_name);
    for (const forbidden of ['pyq_exam', 'pyq_year', 'high_yield', 'author_difficulty', 'search_tsv']) {
      assert.ok(!pubCols.includes(forbidden), `traps.published must not add column ${forbidden}`);
    }

    // traps.question_tags is sparse: 3 tagged questions have rows, untagged MED-nephrotic-q2 does NOT
    const tagRows = (await db.query('select item_id from traps.question_tags')).rows;
    assert.equal(tagRows.length, 3);
    assert.ok(!tagRows.some((r) => r.item_id === itemByKey.get('MED-nephrotic-q2').item_id));

    // Computed expression GIN indexes exist
    const idx = (
      await db.query(
        `select schemaname, tablename, indexname, indexdef
         from pg_indexes
         where schemaname = 'traps' and indexname in ('published_question_search_idx', 'concepts_search_tsv_idx')
         order by indexname`,
      )
    ).rows;
    assert.equal(idx.length, 2);
    for (const row of idx) {
      assert.match(row.indexdef, /USING gin/i, row.indexname);
    }

    // New _v2 pool helpers stay inlinable and closed to recall_web; public _v2 RPCs force custom plan
    const helpers = (
      await db.query(
        `select p.proname, l.lanname, p.prosecdef, p.proconfig, p.provolatile,
           has_function_privilege('recall_web', p.oid, 'execute') web
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang
         where n.nspname = 'traps' and p.proname in ('bank_pool_v2', 'bank_pool_flags_v2')`,
      )
    ).rows;
    assert.equal(helpers.length, 2);
    for (const r of helpers) {
      assert.equal(r.lanname, 'sql', r.proname);
      assert.equal(r.prosecdef, false, r.proname);
      assert.equal(r.proconfig, null, r.proname);
      assert.notEqual(r.provolatile, 'v', r.proname);
      assert.equal(r.web, false, r.proname);
    }
    const pubV2 = (
      await db.query(
        `select p.proname, p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'traps' and p.proname in ('bank_page_v2', 'bank_pool_count_v2', 'bank_pool_source_counts_v2', 'search_bank')`,
      )
    ).rows;
    assert.equal(pubV2.length, 4);
    for (const r of pubV2) assert.ok((r.proconfig ?? []).includes('plan_cache_mode=force_custom_plan'), r.proname);
  });

  await t.test('2. search_bank returns ranked subjects, concepts, and stems without leaking keys or explanations', async () => {
    // Prefix stem + concept match
    const res1 = await call(student, 'traps.search_bank($1, $2)', ['nephrot', 8]);
    assert.ok(res1.concepts.some((c) => c.id === 'MED-nephrotic'));
    assert.ok(res1.questions.some((q) => q.itemId === itemByKey.get('MED-nephrotic-q1').item_id));
    assert.ok(res1.questions.some((q) => q.itemId === itemByKey.get('MED-nephrotic-q2').item_id));

    // Subject match
    const resSub = await call(student, 'traps.search_bank($1, $2)', ['Pharmacology', 8]);
    assert.ok(resSub.subjects.some((s) => s.subject === 'Pharmacology' && s.total === 1));

    // Match via indexed answer explanation term (CYP450) — finds question WITHOUT returning rationale or key!
    const resExp = await call(student, 'traps.search_bank($1, $2)', ['CYP450', 8]);
    assert.equal(resExp.questions.length, 1);
    assert.equal(resExp.questions[0].itemId, itemByKey.get('PHR-rifampin-q1').item_id);
    assert.equal(resExp.questions[0].pyqExam, 'ini_cet');
    assert.equal(resExp.questions[0].pyqYear, 2024);
    assert.equal(resExp.questions[0].highYield, true);
    assert.equal(resExp.questions[0].authorDifficulty, 'easy');

    const serialized = JSON.stringify([res1, resSub, resExp]);
    assert.ok(!serialized.includes('answerIndex'));
    assert.ok(!serialized.includes('KEY_SECRET_EXPLANATION'));
    assert.ok(!serialized.includes('Wrong rationale'));
    assert.ok(!serialized.includes('Option A for'));
  });

  await t.test('3. Unreleased items never appear in search_bank', async () => {
    const unreleased = await call(student, 'traps.search_bank($1, $2)', ['zyxwvutsrqponmlk', 8]);
    assert.equal(unreleased.questions.length, 0);
    assert.equal(unreleased.concepts.length, 0);
  });

  await t.test('4. Non-students denied and invalid queries rejected', async () => {
    await assert.rejects(call(rev1, 'traps.search_bank($1, $2)', ['nephrotic', 8]), DENIED);
    await assert.rejects(call(student, 'traps.search_bank($1, $2)', ['a', 8]), INVALID);
    await assert.rejects(call(student, 'traps.search_bank($1, $2)', ['nephrotic', 25]), INVALID);
    await assert.rejects(
      call(student, 'traps.bank_pool_source_counts_v2($1::text[], $2, $3, $4::text[], $5)', [null, null, 'any', ['bad_exam'], false]),
      INVALID,
    );
  });

  await t.test('5. PYQ exam filters, high-yield filter, and untagged defaults work in pool counts and pages', async () => {
    const seed = '1234567890abcdef1234567890abcdef';
    const allCounts = await call(student, 'traps.bank_pool_source_counts_v2($1::text[], $2, $3, $4::text[], $5)', [null, null, 'any', null, false]);
    assert.equal(allCounts.all, 4);
    assert.deepEqual(allCounts.byPyq, {neet_pg: 1, ini_cet: 1, fmge: 1});
    assert.equal(allCounts.highYield, 2);
    assert.deepEqual(allCounts.byDifficulty, {any: 4, easy: 1, medium: 1, hard: 1});

    // Filter by NEET PG + INI-CET PYQs
    const pyqPage = await call(
      student,
      'traps.bank_page_v2($1::text[], $2, $3::text[], $4, $5, $6, $7::uuid, $8, $9::text[], $10)',
      [null, null, ['all'], 'any', seed, null, null, 10, ['neet_pg', 'ini_cet'], false],
    );
    assert.equal(pyqPage.items.length, 2);
    assert.deepEqual(
      pyqPage.items.map((x) => x.pyqExam).sort(),
      ['ini_cet', 'neet_pg'],
    );

    // Filter by high-yield only
    const hyCounts = await call(student, 'traps.bank_pool_source_counts_v2($1::text[], $2, $3, $4::text[], $5)', [null, null, 'any', null, true]);
    assert.equal(hyCounts.all, 2);
    assert.deepEqual(hyCounts.byDifficulty, {any: 2, easy: 1, medium: 0, hard: 1});

    // Untagged question (MED-nephrotic-q2) is excluded from PYQ and Easy/Medium/Hard, included in Any
    const untaggedId = itemByKey.get('MED-nephrotic-q2').item_id;
    const anyPage = await call(
      student,
      'traps.bank_page_v2($1::text[], $2, $3::text[], $4, $5, $6, $7::uuid, $8, $9::text[], $10)',
      [null, null, ['all'], 'any', seed, null, null, 10, null, false],
    );
    assert.ok(anyPage.items.some((x) => x.itemId === untaggedId && x.pyqExam === null && x.highYield === false && x.authorDifficulty === null));
  });

  await t.test('6. Hybrid difficulty uses author_difficulty under 50 attempts and switches to crowd accuracy at 50+', async () => {
    const seed = 'fedcba0987654321fedcba0987654321';
    const hardItem = itemByKey.get('MED-nephrotic-q1');

    // With 0 attempts (author_difficulty = 'hard'): appears in Hard, NOT Easy
    const hardBefore = await call(
      student,
      'traps.bank_page_v2($1::text[], $2, $3::text[], $4, $5, $6, $7::uuid, $8, $9::text[], $10)',
      [null, null, ['all'], 'hard', seed, null, null, 10, null, false],
    );
    assert.deepEqual(hardBefore.items.map((x) => x.itemId), [hardItem.item_id]);

    // With 49 attempts (still < 50) even at 100% accuracy: still uses author_difficulty = 'hard'
    await db.query(
      'insert into traps.option_share_totals (version_id, attempts, correct_picks) values ($1, 49, 49)',
      [hardItem.version_id],
    );
    const counts49 = await call(student, 'traps.bank_pool_source_counts_v2($1::text[], $2, $3, $4::text[], $5)', [null, null, 'any', null, false]);
    assert.deepEqual(counts49.byDifficulty, {any: 4, easy: 1, medium: 1, hard: 1});

    // At 50 attempts with 42/50 = 84% accuracy (> 70%): switches from authored Hard to crowd Easy!
    await db.query(
      'update traps.option_share_totals set attempts = 50, correct_picks = 42 where version_id = $1',
      [hardItem.version_id],
    );
    const counts50 = await call(student, 'traps.bank_pool_source_counts_v2($1::text[], $2, $3, $4::text[], $5)', [null, null, 'any', null, false]);
    assert.deepEqual(counts50.byDifficulty, {any: 4, easy: 2, medium: 1, hard: 0});

    const easyAfter = await call(
      student,
      'traps.bank_page_v2($1::text[], $2, $3::text[], $4, $5, $6, $7::uuid, $8, $9::text[], $10)',
      [null, null, ['all'], 'easy', seed, null, null, 10, null, false],
    );
    assert.ok(easyAfter.items.some((x) => x.itemId === hardItem.item_id));

    const hardAfter = await call(
      student,
      'traps.bank_page_v2($1::text[], $2, $3::text[], $4, $5, $6, $7::uuid, $8, $9::text[], $10)',
      [null, null, ['all'], 'hard', seed, null, null, 10, null, false],
    );
    assert.equal(hardAfter.items.length, 0);
  });

  await t.test('7. Quarantining a question immediately removes it from search_bank and traps.question_tags', async () => {
    const herniaItem = itemByKey.get('SUR-hernia-q1').item_id;
    const before = await call(student, 'traps.search_bank($1, $2)', ['Hesselbach', 8]);
    assert.ok(before.questions.some((q) => q.itemId === herniaItem));

    await as(lead, 'recall_lead', 'select study_api.quarantine($1::uuid)', [herniaItem]);
    const afterQuarantine = await call(student, 'traps.search_bank($1, $2)', ['Hesselbach', 8]);
    assert.equal(afterQuarantine.questions.length, 0);
    assert.equal(afterQuarantine.concepts.length, 0);

    const remainingTag = (await db.query('select 1 from traps.question_tags where item_id = $1', [herniaItem])).rows;
    assert.equal(remainingTag.length, 0);
  });
});

test('source-level contracts for global search, bank search, and subject redirect', () => {
  const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

  // Global search stays hidden on focus paths
  const appBar = src('components/ui/StudentAppBar.tsx');
  assert.match(appBar, /if \(isFocusPath\(pathname\)\) return null;/);
  assert.match(appBar, /<GlobalSearch \/>/);

  // Today.tsx links weakest-subject directly to /bank/[subject]
  const today = src('components/student/Today.tsx');
  assert.doesNotMatch(today, /\/bank\?subject=/);
  assert.match(today, /href=\{`\/bank\/\$\{encodeURIComponent\(weakestSubjectRow\.subject\)\}`\}/);

  // /bank/page.tsx reads searchParams.subject and redirects valid subjects to /bank/[subject]
  const bankPage = src('app/(student)/bank/page.tsx');
  assert.match(bankPage, /subject\?:\s*string \| string\[\]/);
  assert.match(bankPage, /redirect\(`\/bank\/\$\{encodeURIComponent\(matched\.subject\)\}`\)/);

  // useBankSearch combines static concepts, /api/released-concept-labels, and /api/bank-search
  const hook = src('components/student/useBankSearch.ts');
  assert.match(hook, /searchConcepts/);
  assert.match(hook, /\/api\/released-concept-labels/);
  assert.match(hook, /\/api\/bank-search/);
});
