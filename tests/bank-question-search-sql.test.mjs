import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const TARGET_MIGRATION = '202612290100_published_stem_tsv_search.sql';

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const DENIED = {code: '42501'};
const INVALID = {code: '22023'};

const CONCEPTS = [
  {conceptId: 'MED-dka-potassium', subject: 'Medicine', title: 'Diabetic ketoacidosis potassium', aliases: []},
  {conceptId: 'PAT-hodgkin', subject: 'Pathology', title: 'Hodgkin lymphoma', aliases: []},
  {conceptId: 'PHR-vancomycin', subject: 'Pharmacology', title: 'Vancomycin infusion reaction', aliases: []},
];

const LONG_STEM =
  'A 52-year-old woman with HbA1c > 6.5% and polyuria presents with serum potassium 3.1 mEq/L, Na+/K+-ATPase shift, and severe anion-gap metabolic acidosis before starting intravenous regular insulin infusion in the emergency department. What is the most appropriate immediate management step?';

const ENTRIES = [
  ...CONCEPTS.map((c) => ({
    kind: 'note',
    tier: 'C',
    body: {itemId: `N-${c.conceptId}`, conceptId: c.conceptId, title: c.title, core: 'Core note.', trap: 'Trap note.', anchors: []},
  })),
  {
    kind: 'question',
    tier: 'C',
    body: {
      itemId: 'MED-dka-q1',
      conceptId: 'MED-dka-potassium',
      title: 'DKA potassium',
      stem: LONG_STEM,
      options: [
        {text: 'Start insulin immediately', rationale: 'SECRET_RATIONALE_INSULIN'},
        {text: 'Replete potassium first', rationale: 'SECRET_RATIONALE_POTASSIUM'},
        {text: 'Give bicarbonate bolus', rationale: 'SECRET_RATIONALE_BICARB'},
        {text: 'Restrict fluids', rationale: 'SECRET_RATIONALE_FLUIDS'},
      ],
      answerIndex: 1,
      anchors: [],
    },
  },
  {
    kind: 'question',
    tier: 'C',
    body: {
      itemId: 'PAT-hodgkin-q1',
      conceptId: 'PAT-hodgkin',
      title: 'Hodgkin biopsy',
      stem: 'Excisional biopsy of a painless cervical lymph node reveals binucleate Reed-Sternberg cells with owl-eye nucleoli.',
      options: [
        {text: 'CD15 and CD30 positive', rationale: 'SECRET_RATIONALE_CD15'},
        {text: 'CD20 strongly positive', rationale: 'SECRET_RATIONALE_CD20'},
        {text: 't(14;18) translocation', rationale: 'SECRET_RATIONALE_BCL2'},
        {text: 'Starry-sky macrophages', rationale: 'SECRET_RATIONALE_BURKITT'},
      ],
      answerIndex: 0,
      anchors: [],
    },
  },
  {
    kind: 'question',
    tier: 'C',
    body: {
      itemId: 'PHR-vanco-q1',
      conceptId: 'PHR-vancomycin',
      title: 'Vancomycin flushing',
      stem: 'During rapid intravenous vancomycin infusion, a patient develops erythematous flushing over the face, neck, and upper torso.',
      options: [
        {text: 'IgE-mediated anaphylaxis', rationale: 'SECRET_RATIONALE_IGE'},
        {text: 'Direct mast cell degranulation', rationale: 'SECRET_RATIONALE_MAST'},
        {text: 'Immune complex deposition', rationale: 'SECRET_RATIONALE_IC'},
        {text: 'T-cell mediated hypersensitivity', rationale: 'SECRET_RATIONALE_TCELL'},
      ],
      answerIndex: 1,
      anchors: [],
    },
  },
];

test('traps.search_bank_questions SQL contract', async (t) => {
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
  const student1 = await newId('student');
  const student2 = await newId('student');
  const unknownUser = crypto.randomUUID();

  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify(CONCEPTS)]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['stem-search-fixture', JSON.stringify(ENTRIES)]);
  const entries = (await db.query('select item_id, version_id from gate.draft_packet_entries')).rows;
  const versions = entries.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2]) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Reviewed']);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [versions]);

  const search = (who, query, limit = 8) =>
    call(who, 'traps.search_bank_questions($1, $2)', [query, limit]);

  await t.test('1. Matches stems, truncates stemPreview to 160 chars, and never exposes keys or rationales', async () => {
    const matches = await search(student1, 'owl-eye nucleoli');
    assert.equal(matches.length, 1);
    assert.equal(matches[0].conceptId, 'PAT-hodgkin');
    assert.equal(matches[0].subject, 'Pathology');
    assert.equal(matches[0].title, 'Hodgkin lymphoma');
    assert.match(matches[0].stemPreview, /Reed-Sternberg cells/);
    assert.deepEqual(Object.keys(matches[0]).sort(), ['conceptId', 'itemId', 'stemPreview', 'subject', 'title']);

    const longMatches = await search(student1, 'metabolic acidosis insulin');
    assert.equal(longMatches.length, 1);
    assert.equal(longMatches[0].conceptId, 'MED-dka-potassium');
    assert.ok(longMatches[0].stemPreview.length <= 160, `expected <= 160 chars, got ${longMatches[0].stemPreview.length}`);

    const serialized = JSON.stringify([...matches, ...longMatches]);
    assert.ok(!serialized.includes('answerIndex'));
    assert.ok(!serialized.includes('answerIndices'));
    assert.ok(!serialized.includes('SECRET_RATIONALE'));
    assert.ok(!serialized.includes('options'));
  });

  await t.test('2. Handles punctuation, medical symbols, short queries, and overly long queries safely', async () => {
    const hba1c = await search(student1, 'HbA1c > 6.5%');
    assert.equal(hba1c.length, 1);
    assert.equal(hba1c[0].conceptId, 'MED-dka-potassium');

    const pump = await search(student1, 'Na+/K+-ATPase');
    assert.equal(pump.length, 1);
    assert.equal(pump[0].conceptId, 'MED-dka-potassium');

    // Pure punctuation or stop-words must return [] without raising syntax errors.
    assert.deepEqual(await search(student1, '!!! ??? ---'), []);
    assert.deepEqual(await search(student1, 'a'), []);
    assert.deepEqual(await search(student1, '   '), []);

    // Queries over 120 chars are rejected with 22023.
    await assert.rejects(search(student1, 'x'.repeat(121)), INVALID);
  });

  await t.test('3. Excludes items held in an open diagnostic for that student only', async () => {
    const diag = await call(student1, "traps.start_diagnostic('baseline')");
    const heldIds = new Set(diag.items.map((item) => item.itemId));
    assert.ok(heldIds.size > 0, 'baseline diagnostic should hold published questions');

    // Held items must not appear in search results for student1 while diagnostic is open.
    const s1Results = await search(student1, 'Reed-Sternberg');
    assert.equal(s1Results.length, 0);

    // Another student without an open diagnostic still sees the published question.
    const s2Results = await search(student2, 'Reed-Sternberg');
    assert.equal(s2Results.length, 1);
    assert.equal(s2Results[0].conceptId, 'PAT-hodgkin');

    // Once student1 finishes the diagnostic, the item becomes searchable again.
    await db.query('update traps.diagnostics set finished_at = now() where student_id = $1', [student1]);
    const s1After = await search(student1, 'Reed-Sternberg');
    assert.equal(s1After.length, 1);
  });

  await t.test('4. Enforces student role guard (42501 for non-students)', async () => {
    await assert.rejects(search(rev1, 'vancomycin'), DENIED);
    await assert.rejects(search(lead, 'vancomycin'), DENIED);
    await assert.rejects(search(agent, 'vancomycin'), DENIED);
    await assert.rejects(search(unknownUser, 'vancomycin'), DENIED);
  });

  await t.test('5. Maintains stored stem_tsv, partial GIN index, and zero published_drift on publish and update', async () => {
    assert.equal(Number((await db.query('select traps.published_drift() as n')).rows[0].n), 0);

    const col = (await db.query(
      `select a.attgenerated, format_type(a.atttypid, a.atttypmod) as typ
       from pg_attribute a
       join pg_class c on c.oid = a.attrelid
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'traps' and c.relname = 'published' and a.attname = 'stem_tsv' and not a.attisdropped`,
    )).rows[0];
    assert.deepEqual(col, {attgenerated: 's', typ: 'tsvector'});

    const tsvCounts = (await db.query(
      `select
         count(*) filter (where kind = 'question' and stem_tsv is not null)::int as question_with_tsv,
         count(*) filter (where kind = 'question' and stem_tsv is null)::int as question_null_tsv,
         count(*) filter (where kind <> 'question' and stem_tsv is not null)::int as non_question_with_tsv
       from traps.published`,
    )).rows[0];
    assert.equal(tsvCounts.question_with_tsv, 3);
    assert.equal(tsvCounts.question_null_tsv, 0);
    assert.equal(tsvCounts.non_question_with_tsv, 0);

    const indexes = (await db.query(
      `select indexname, indexdef from pg_indexes
       where schemaname = 'traps' and tablename = 'published'
         and indexname in ('published_question_stem_tsv_idx', 'published_question_stem_fts_idx')
       order by indexname`,
    )).rows;
    assert.equal(indexes.length, 1);
    assert.equal(indexes[0].indexname, 'published_question_stem_tsv_idx');
    assert.match(indexes[0].indexdef, /USING gin \(stem_tsv\)/i);
    assert.match(indexes[0].indexdef, /WHERE \(kind = 'question'::text\)/i);

    // Revising and re-releasing a published question refreshes traps.published,
    // automatically updates stem_tsv, and keeps traps.published_drift() at 0.
    const vancoRow = (await db.query(
      `select p.item_id, p.version_id, p.body
       from traps.published p
       where p.kind = 'question' and p.concept_id = 'PHR-vancomycin'`,
    )).rows[0];
    const updatedBody = {
      ...vancoRow.body,
      stem: 'Rapid intravenous vancomycin infusion causes pruritic erythematous flushing known as red-man syndrome.',
    };
    const revisedVersion = (await as(
      lead,
      'recall_lead',
      'select study_api.revise_approved($1, $2, $3::jsonb, $4) as v',
      [vancoRow.item_id, vancoRow.version_id, JSON.stringify(updatedBody), 'Clarify stem wording'],
    )).rows[0].v;
    for (const r of [rev1, rev2]) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [revisedVersion, 'approve', 'Reviewed']);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [revisedVersion, 'Rights verified']);
    const nextVersions = versions.map((v) => (v === vancoRow.version_id ? revisedVersion : v));
    await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [nextVersions]);

    assert.equal(Number((await db.query('select traps.published_drift() as n')).rows[0].n), 0);
    const updatedMatches = await search(student1, 'pruritic flushing');
    assert.equal(updatedMatches.length, 1);
    assert.equal(updatedMatches[0].itemId, vancoRow.item_id);
    assert.match(updatedMatches[0].stemPreview, /red-man syndrome/);
  });
});

test('traps.search_bank_questions stem_tsv EXPLAIN plan, parity, and 1,000-stem latency benchmark', async (t) => {
  const db = new PGlite();
  t.after(async () => {
    await db.close();
  });

  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  const allMigrations = (await readdir('postgres/migrations')).filter((f) => f.endsWith('.sql')).sort();
  const targetIdx = allMigrations.indexOf(TARGET_MIGRATION);
  assert.ok(targetIdx > 0, `expected ${TARGET_MIGRATION} in postgres/migrations/`);

  // Apply all migrations prior to TARGET_MIGRATION to capture baseline output and latency.
  for (const file of allMigrations.slice(0, targetIdx)) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }

  const studentId = crypto.randomUUID();
  await db.query(
    "insert into gate.members (user_id, role, credential_verified_at) values ($1, 'student', now())",
    [studentId],
  );

  const subjects = ['Medicine', 'Pathology', 'Pharmacology', 'Surgery', 'Pediatrics'];
  const conceptRows = [];
  for (let i = 0; i < 20; i++) {
    const cid = `MED-bench-${String(i).padStart(2, '0')}`;
    conceptRows.push({
      conceptId: cid,
      subject: subjects[i % subjects.length],
      title: `Bench Concept ${String(i).padStart(2, '0')}`,
    });
  }
  await db.query(
    `insert into traps.concepts (concept_id, subject, title)
     select x->>'conceptId', x->>'subject', x->>'title'
     from jsonb_array_elements($1::jsonb) as x`,
    [JSON.stringify(conceptRows)],
  );

  // Seed 1,000 published questions that all match 'fever', with varied term frequency
  // and multi-line whitespace to exercise ranking, tie-breaking, and preview formatting.
  const extras = [
    'hypotension tachycardia sepsis',
    'cough dyspnea consolidation',
    'rash arthralgia lymphadenopathy',
    'jaundice hepatomegaly',
    'headache photophobia rigidity',
  ];
  const itemRows = [];
  for (let i = 0; i < 1000; i++) {
    const itemId = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    const conceptId = conceptRows[i % conceptRows.length].conceptId;
    const extra = extras[i % extras.length];
    const repeatedFever = i % 50 === 0 ? 'High-grade fever with recurrent fever spikes and persistent fever. ' : '';
    const stem =
      `${repeatedFever}A ${25 + (i % 45)}-year-old patient presents with   acute   fever\n` +
      `and ${extra} lasting ${2 + (i % 7)} days. Physical examination reveals elevated inflammatory markers ` +
      `and clinical findings typical of case #${i} in the emergency ward. What is the next best step?`;
    const body = {
      itemId: `BENCH-q-${String(i).padStart(4, '0')}`,
      conceptId,
      title: `Bench Q ${i}`,
      stem,
      options: [
        {text: 'Option A', rationale: 'SECRET_A'},
        {text: 'Option B', rationale: 'SECRET_B'},
      ],
      answerIndex: 0,
      anchors: [],
    };
    itemRows.push({itemId, versionId, conceptId, body});
  }

  // Insert in bulk for fast test setup.
  await db.query(
    `insert into gate.items (id, kind, tier, purpose)
     select (x->>'itemId')::uuid, 'question', 'C', 'normal'
     from jsonb_array_elements($1::jsonb) as x`,
    [JSON.stringify(itemRows)],
  );
  await db.query(
    `insert into gate.versions (id, item_id, body)
     select (x->>'versionId')::uuid, (x->>'itemId')::uuid, x->'body'
     from jsonb_array_elements($1::jsonb) as x`,
    [JSON.stringify(itemRows)],
  );
  await db.query(
    `insert into traps.published (item_id, kind, concept_id, body, version_id)
     select (x->>'itemId')::uuid, 'question', x->>'conceptId', x->'body', (x->>'versionId')::uuid
     from jsonb_array_elements($1::jsonb) as x`,
    [JSON.stringify(itemRows)],
  );
  await db.exec('analyze traps.published; analyze traps.concepts;');

  const search = (query, limit = 8) =>
    db.transaction(async (tx) => {
      await tx.exec('set local role recall_web');
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: studentId})]);
      return (await tx.query('select traps.search_bank_questions($1, $2) as r', [query, limit])).rows[0].r;
    });

  const testQueries = ['fever', 'fever hypotension', 'fever cough', 'persistent fever'];
  const baselineResults = new Map();
  for (const q of testQueries) {
    const res = await search(q, 8);
    assert.equal(res.length, 8, `expected 8 baseline results for "${q}"`);
    baselineResults.set(q, res);
  }

  const measureMedianMs = async (query, runs = 15) => {
    await search(query, 8); // warmup
    const samples = [];
    for (let i = 0; i < runs; i++) {
      const t0 = performance.now();
      await search(query, 8);
      samples.push(performance.now() - t0);
    }
    return median(samples);
  };

  const benchEnabled = process.env.RECALL_BENCH === '1';
  const beforeMedianMs = benchEnabled ? await measureMedianMs('fever', 15) : null;

  // Apply TARGET_MIGRATION (and any subsequent migrations).
  for (const file of allMigrations.slice(targetIdx)) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }
  await db.exec('analyze traps.published;');

  // 1. Exact parity on all test queries across 1,000 matching stems.
  for (const q of testQueries) {
    const afterRes = await search(q, 8);
    assert.deepEqual(afterRes, baselineResults.get(q), `search results diverged for "${q}"`);
  }

  // 2. Function definition uses p.stem_tsv and never calls to_tsvector.
  const fnDef = (await db.query(
    "select pg_get_functiondef('traps.search_bank_questions(text, int)'::regprocedure) as def",
  )).rows[0].def;
  assert.match(fnDef, /p\.stem_tsv @@ v_tsq/);
  assert.match(fnDef, /ts_rank_cd\(p\.stem_tsv,\s*v_tsq\)/);
  assert.doesNotMatch(fnDef, /to_tsvector\s*\(/i);

  // 3. EXPLAIN (ANALYZE, VERBOSE) uses stem_tsv via published_question_stem_tsv_idx,
  // does not call to_tsvector, and evaluates regexp_replace only after Limit.
  const planLines = (await db.query(
    `explain (analyze, verbose)
     select jsonb_agg(
       jsonb_build_object(
         'itemId', m.item_id,
         'conceptId', m.concept_id,
         'title', coalesce(c.title, m.body->>'title'),
         'subject', c.subject,
         'stemPreview', left(btrim(regexp_replace(coalesce(m.body->>'stem', ''), '\\s+', ' ', 'g')), 160)
       )
       order by m.rank desc, m.item_id asc
     )
     from (
       select
         p.item_id,
         p.concept_id,
         p.body,
         ts_rank_cd(p.stem_tsv, websearch_to_tsquery('english', 'fever')) as rank
       from traps.published p
       where p.kind = 'question'
         and p.stem_tsv @@ websearch_to_tsquery('english', 'fever')
         and exists (
           select 1 from traps.concepts c
           where c.concept_id = p.concept_id
         )
         and not exists (
           select 1 from traps.diagnostics dg
           where dg.student_id = $1::uuid
             and dg.finished_at is null
             and p.item_id = any(dg.item_ids)
         )
       order by rank desc, p.item_id asc
       limit 8
     ) m
     join traps.concepts c on c.concept_id = m.concept_id`,
    [studentId],
  )).rows.map((r) => r['QUERY PLAN']);
  const planText = planLines.join('\n');

  assert.match(planText, /stem_tsv/, `expected plan to reference stem_tsv:\n${planText}`);
  assert.doesNotMatch(planText, /to_tsvector\s*\(/i, `expected plan not to call to_tsvector:\n${planText}`);

  const regexpLineIdx = planLines.findIndex((l) => /regexp_replace/i.test(l));
  const limitLineIdx = planLines.findIndex((l) => /\bLimit\b/.test(l));
  assert.ok(regexpLineIdx >= 0, `expected regexp_replace in VERBOSE plan:\n${planText}`);
  assert.ok(limitLineIdx >= 0, `expected Limit node in plan:\n${planText}`);
  assert.ok(
    regexpLineIdx < limitLineIdx,
    `expected regexp_replace (line ${regexpLineIdx}) to execute above Limit (line ${limitLineIdx}):\n${planText}`,
  );

  // 4. Latency benchmark gated behind RECALL_BENCH=1 for deterministic CI runs.
  if (benchEnabled) {
    const afterMedianMs = await measureMedianMs('fever', 15);
    assert.ok(
      afterMedianMs < 10,
      `expected median latency < 10 ms at 1,000 matching stems, got ${afterMedianMs.toFixed(2)} ms (baseline ${beforeMedianMs.toFixed(2)} ms)`,
    );
    assert.ok(
      afterMedianMs < beforeMedianMs * 0.25,
      `expected >75% latency reduction (before=${beforeMedianMs.toFixed(2)} ms, after=${afterMedianMs.toFixed(2)} ms)`,
    );
  }
});
