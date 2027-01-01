import {PGlite} from '@electric-sql/pglite';
import {existsSync, readFileSync} from 'node:fs';
import {readdir, readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {transformSync} from 'next/dist/build/swc/index.js';

const REPO_ROOT = path.resolve(new URL('..', import.meta.url).pathname);

// ---------- 1. SQL contract tests for traps.answer and traps.mock_review ----------

const CONCEPTS = [
  {conceptId: 'MED-cs-1', subject: 'Medicine', title: 'Beta-lactam resistance', aliases: []},
  {conceptId: 'PHR-cs-2', subject: 'Pharmacology', title: 'Aminoglycoside toxicity', aliases: []},
];

const mkQ = (itemId, conceptId) => ({
  kind: 'question',
  tier: 'C',
  body: {
    itemId,
    conceptId,
    title: `Q ${itemId}`,
    stem: `Clinical vignette for ${itemId}. Which option is right?`,
    options: [0, 1, 2, 3].map((i) => ({
      text: `Option ${i} for ${itemId}`,
      rationale: `Rationale ${i} for ${itemId}.`,
    })),
    answerIndex: 1,
    anchors: [],
  },
});

// MED-cs-1 has a published note; PHR-cs-2 deliberately has no published note.
const ENTRIES = [
  {
    kind: 'note',
    tier: 'C',
    body: {
      itemId: 'N-MED-cs-1',
      conceptId: 'MED-cs-1',
      title: 'Beta-lactam resistance mechanisms',
      core: 'ESBLs hydrolyze third-generation cephalosporins and aztreonam, while carbapenems remain stable.',
      trap: 'Do not pick aztreonam for ESBL-producing Gram-negative rods; only carbapenems resist hydrolysis.',
      anchors: [],
    },
  },
  mkQ('MED-cs-1-q1', 'MED-cs-1'),
  mkQ('PHR-cs-2-q1', 'PHR-cs-2'),
];

test('SQL: traps.answer and traps.mock_review return conceptSummary when published note exists and null when absent', async (t) => {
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
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', [
    'concept-summary-fixture',
    JSON.stringify(ENTRIES),
  ]);
  const versions = (await db.query('select version_id from gate.draft_packet_entries')).rows.map((r) => r.version_id);
  for (const v of versions) {
    await as(rev1, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 12)', [v, 'approve', 'Ok']);
    await as(rev2, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 12)', [v, 'approve', 'Ok']);
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [versions]);

  const qRows = (
    await db.query(
      "select item_id, version_id, concept_id from traps.published where kind = 'question' order by concept_id",
    )
  ).rows;
  const qWithNote = qRows.find((r) => r.concept_id === 'MED-cs-1');
  const qWithoutNote = qRows.find((r) => r.concept_id === 'PHR-cs-2');
  assert.ok(qWithNote && qWithoutNote, 'both test questions should be published');

  // 1. traps.answer returns conceptSummary when a published note exists.
  const ansWithNote = await call(
    student,
    'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int,$8::uuid,$9,$10::uuid)',
    [qWithNote.item_id, qWithNote.version_id, [0], 'sure', 'practice', crypto.randomUUID(), 12000, null, null, null],
  );
  assert.equal(ansWithNote.conceptId, 'MED-cs-1');
  assert.deepEqual(ansWithNote.conceptSummary, {
    title: 'Beta-lactam resistance mechanisms',
    core: 'ESBLs hydrolyze third-generation cephalosporins and aztreonam, while carbapenems remain stable.',
    trap: 'Do not pick aztreonam for ESBL-producing Gram-negative rods; only carbapenems resist hydrolysis.',
  });

  // 2. traps.answer returns conceptSummary: null when no published note exists.
  const ansWithoutNote = await call(
    student,
    'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int,$8::uuid,$9,$10::uuid)',
    [qWithoutNote.item_id, qWithoutNote.version_id, [1], 'sure', 'practice', crypto.randomUUID(), 9000, null, null, null],
  );
  assert.equal(ansWithoutNote.conceptId, 'PHR-cs-2');
  assert.equal(ansWithoutNote.conceptSummary, null);

  // 3. traps.mock_review returns conceptId and conceptSummary for every item (null when absent).
  const mockSession = await call(student, 'traps.start_mock($1)', ['neet-pg']);
  assert.ok(mockSession?.sessionId, 'mock session should start');
  await call(student, 'traps.submit_mock($1::uuid)', [mockSession.sessionId]);

  const reviewItems = await call(student, 'traps.mock_review($1::uuid)', [mockSession.sessionId]);
  assert.equal(reviewItems.length, 2);

  const reviewWithNote = reviewItems.find((r) => r.itemId === qWithNote.item_id);
  const reviewWithoutNote = reviewItems.find((r) => r.itemId === qWithoutNote.item_id);
  assert.ok(reviewWithNote && reviewWithoutNote);

  assert.equal(reviewWithNote.conceptId, 'MED-cs-1');
  assert.deepEqual(reviewWithNote.conceptSummary, {
    title: 'Beta-lactam resistance mechanisms',
    core: 'ESBLs hydrolyze third-generation cephalosporins and aztreonam, while carbapenems remain stable.',
    trap: 'Do not pick aztreonam for ESBL-producing Gram-negative rods; only carbapenems resist hydrolysis.',
  });

  assert.equal(reviewWithoutNote.conceptId, 'PHR-cs-2');
  assert.equal(reviewWithoutNote.conceptSummary, null);

  // 4. Permissions remain restricted to recall_web (not public/anon/authenticated).
  const privRows = (
    await db.query(
      `select p.proname,
              has_function_privilege('recall_web', p.oid, 'execute') as web_ok,
              has_function_privilege('anon', p.oid, 'execute') as anon_ok,
              has_function_privilege('authenticated', p.oid, 'execute') as auth_ok
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'traps'
         and ((p.proname = 'answer' and p.pronargs = 10) or p.proname = 'mock_review')
       order by p.proname`,
    )
  ).rows;
  assert.deepEqual(privRows, [
    {proname: 'answer', web_ok: true, anon_ok: false, auth_ok: false},
    {proname: 'mock_review', web_ok: true, anon_ok: false, auth_ok: false},
  ]);
});

// ---------- 2. UI contract tests for ConceptSummaryCard, QuestionView, and MockReviewClient ----------

function loadTsxModule(relPath) {
  const nodeRequire = createRequire(import.meta.url);
  const moduleCache = new Map();

  function resolveLocal(fromFile, spec) {
    const base = path.resolve(path.dirname(fromFile), spec);
    const candidates = [
      base,
      `${base}.tsx`,
      `${base}.ts`,
      `${base}.mjs`,
      `${base}.js`,
      path.join(base, 'index.tsx'),
      path.join(base, 'index.ts'),
    ];
    for (const candidate of candidates) {
      if (existsSync(candidate)) return candidate;
    }
    return null;
  }

  function loadFile(absPath) {
    if (moduleCache.has(absPath)) return moduleCache.get(absPath).exports;
    const mod = {exports: {}};
    moduleCache.set(absPath, mod);

    const source = readFileSync(absPath, 'utf8');
    const isTsx = absPath.endsWith('.tsx');
    const transformed = transformSync(source, {
      filename: absPath,
      jsc: {
        parser: {syntax: 'typescript', tsx: isTsx},
        transform: {react: {runtime: 'automatic'}},
        target: 'es2022',
      },
      module: {type: 'commonjs'},
    });

    const localRequire = (spec) => {
      if (spec === 'next/link') {
        return {
          __esModule: true,
          default: ({href, children, ...rest}) => React.createElement('a', {href, ...rest}, children),
          useLinkStatus: () => ({pending: false}),
        };
      }
      if (spec === 'next/navigation') {
        return {
          useRouter: () => ({push: () => {}, replace: () => {}, refresh: () => {}}),
          usePathname: () => '/practice',
          useSearchParams: () => new URLSearchParams(),
        };
      }
      if (spec === 'next/dynamic') {
        return {
          __esModule: true,
          default: () => () => null,
        };
      }
      if (spec === 'lucide-react') {
        return new Proxy(
          {},
          {
            get: (_target, prop) =>
              ({size, ...rest}) =>
                React.createElement('svg', {'data-icon': String(prop), width: size ?? 16, height: size ?? 16, ...rest}),
          },
        );
      }
      if (spec === 'server-only') return {};
      if (spec.startsWith('.')) {
        const resolved = resolveLocal(absPath, spec);
        if (!resolved) throw new Error(`Cannot resolve ${spec} from ${absPath}`);
        if (resolved.endsWith('.ts') || resolved.endsWith('.tsx') || resolved.endsWith('.mjs')) {
          return loadFile(resolved);
        }
        return nodeRequire(resolved);
      }
      return nodeRequire(spec);
    };

    const fn = vm.runInThisContext(`(function(exports, require, module, __filename, __dirname) {\n${transformed.code}\n})`, {
      filename: absPath,
    });
    fn(mod.exports, localRequire, mod, absPath, path.dirname(absPath));
    return mod.exports;
  }

  return loadFile(path.join(REPO_ROOT, relPath));
}

test('UI: ConceptSummaryCard handles populated summary, empty sub-blocks, link-only fallback, and preview routing', () => {
  const {ConceptSummaryCard} = loadTsxModule('components/student/ConceptSummaryCard.tsx');

  // Populated card with title, core, trap, and live concept link.
  const fullHtml = renderToStaticMarkup(
    React.createElement(ConceptSummaryCard, {
      summary: {
        title: 'Beta-lactam resistance',
        core: 'Carbapenems resist ESBL hydrolysis.',
        trap: 'Do not pick aztreonam for ESBL.',
      },
      conceptId: 'MED/esbl 1',
    }),
  );
  assert.match(fullHtml, /Concept takeaway/);
  assert.match(fullHtml, /Beta-lactam resistance/);
  assert.match(fullHtml, /Carbapenems resist ESBL hydrolysis\./);
  assert.match(fullHtml, /The trap/);
  assert.match(fullHtml, /Do not pick aztreonam for ESBL\./);
  assert.match(fullHtml, /href="\/traps\/MED%2Fesbl%201"/);
  assert.match(fullHtml, /Open concept card/);

  // Preview mode routes concept link to /preview/trap-concept.
  const previewHtml = renderToStaticMarkup(
    React.createElement(ConceptSummaryCard, {
      summary: {title: 'Preview concept', core: 'Core text.', trap: 'Trap text.'},
      conceptId: 'FIX-a',
      preview: true,
    }),
  );
  assert.match(previewHtml, /href="\/preview\/trap-concept"/);

  // Whitespace-only trap hides The trap sub-block while keeping core.
  const coreOnlyHtml = renderToStaticMarkup(
    React.createElement(ConceptSummaryCard, {
      summary: {title: 'Core only', core: 'Core takeaway.', trap: '   '},
      conceptId: 'MED-1',
    }),
  );
  assert.match(coreOnlyHtml, /Core takeaway\./);
  assert.doesNotMatch(coreOnlyHtml, /The trap/);

  // Whitespace-only core hides core paragraph while keeping trap.
  const trapOnlyHtml = renderToStaticMarkup(
    React.createElement(ConceptSummaryCard, {
      summary: {title: 'Trap only', core: '   ', trap: 'Watch out for this.'},
      conceptId: 'MED-1',
    }),
  );
  assert.match(trapOnlyHtml, /The trap/);
  assert.match(trapOnlyHtml, /Watch out for this\./);
  assert.doesNotMatch(trapOnlyHtml, /q2-concept-summary__core/);

  // Missing summary omits summary box while still linking to /traps/[concept] when conceptId is non-empty.
  const linkOnlyHtml = renderToStaticMarkup(
    React.createElement(ConceptSummaryCard, {
      summary: null,
      conceptId: 'PHR-2',
    }),
  );
  assert.doesNotMatch(linkOnlyHtml, /q2-concept-summary"/);
  assert.doesNotMatch(linkOnlyHtml, /Concept takeaway/);
  assert.match(linkOnlyHtml, /href="\/traps\/PHR-2"/);
  assert.match(linkOnlyHtml, /Open concept card/);

  // Missing both summary and conceptId renders nothing.
  const emptyHtml = renderToStaticMarkup(
    React.createElement(ConceptSummaryCard, {
      summary: null,
      conceptId: null,
    }),
  );
  assert.equal(emptyHtml, '');
});

test('UI: QuestionView renders ConceptSummaryCard on reveal when present and omits summary box when absent', () => {
  const {QuestionView} = loadTsxModule('components/student/QuestionView.tsx');
  const {LiveRegionProvider} = loadTsxModule('components/ui/LiveRegion.tsx');

  const baseProps = {
    stem: 'Which beta-lactam remains active against ESBL producers?',
    options: ['Ceftriaxone', 'Meropenem', 'Aztreonam', 'Cefotaxime'],
    selected: [0],
    onSelect: () => {},
    askConfidence: true,
    confidence: 'sure',
    onConfidence: () => {},
    externalMetaControls: true,
  };

  const withSummaryHtml = renderToStaticMarkup(
    React.createElement(
      LiveRegionProvider,
      null,
      React.createElement(QuestionView, {
        ...baseProps,
        reveal: {
          correct: false,
          versionId: 'v-1',
          answerIndex: 1,
          answerIndices: [1],
          dueOn: '2027-01-01',
          cleared: false,
          conceptId: 'MED-cs-1',
          conceptSummary: {
            title: 'Beta-lactam resistance',
            core: 'Carbapenems remain stable against ESBLs.',
            trap: 'Aztreonam is hydrolyzed by ESBLs.',
          },
          options: baseProps.options.map((text, i) => ({text, rationale: `Rationale ${i}`})),
          sources: [],
        },
      }),
    ),
  );
  assert.match(withSummaryHtml, /q2-concept-summary/);
  assert.match(withSummaryHtml, /Beta-lactam resistance/);
  assert.match(withSummaryHtml, /Carbapenems remain stable against ESBLs\./);
  assert.match(withSummaryHtml, /Aztreonam is hydrolyzed by ESBLs\./);
  assert.match(withSummaryHtml, /href="\/traps\/MED-cs-1"/);

  const withoutSummaryHtml = renderToStaticMarkup(
    React.createElement(
      LiveRegionProvider,
      null,
      React.createElement(QuestionView, {
        ...baseProps,
        reveal: {
          correct: true,
          versionId: 'v-2',
          answerIndex: 1,
          answerIndices: [1],
          dueOn: '2027-01-05',
          cleared: false,
          conceptId: 'PHR-cs-2',
          conceptSummary: null,
          options: baseProps.options.map((text, i) => ({text, rationale: `Rationale ${i}`})),
          sources: [],
        },
      }),
    ),
  );
  assert.doesNotMatch(withoutSummaryHtml, /Concept takeaway/);
  assert.match(withoutSummaryHtml, /href="\/traps\/PHR-cs-2"/);
  assert.match(withoutSummaryHtml, /Open concept card/);
});

test('UI: MockReviewClient renders ConceptSummaryCard when present and omits it cleanly when absent', () => {
  const {MockReviewClient} = loadTsxModule('components/student/MockReviewClient.tsx');
  const {LiveRegionProvider} = loadTsxModule('components/ui/LiveRegion.tsx');

  const items = [
    {
      itemIndex: 0,
      itemId: '00000000-0000-4000-8000-000000000001',
      versionId: '11111111-0000-4000-8000-000000000001',
      sectionIndex: 0,
      conceptId: 'MED-cs-1',
      conceptSummary: {
        title: 'Beta-lactam resistance',
        core: 'Carbapenems remain stable against ESBLs.',
        trap: 'Aztreonam is hydrolyzed by ESBLs.',
      },
      title: 'Beta-lactam resistance',
      subject: 'Medicine',
      stem: 'Stem 1',
      options: [
        {text: 'Opt A', rationale: 'Why not A'},
        {text: 'Opt B', rationale: 'Why B'},
      ],
      selectedIndices: [0],
      answerIndices: [1],
      confidence: 'sure',
      marked: false,
      outcome: 'wrong',
    },
    {
      itemIndex: 1,
      itemId: '00000000-0000-4000-8000-000000000002',
      versionId: '11111111-0000-4000-8000-000000000002',
      sectionIndex: 0,
      conceptId: null,
      conceptSummary: null,
      title: 'Unlinked concept',
      subject: 'Pharmacology',
      stem: 'Stem 2',
      options: [
        {text: 'Opt A', rationale: 'Why A'},
        {text: 'Opt B', rationale: 'Why not B'},
      ],
      selectedIndices: [0],
      answerIndices: [0],
      confidence: 'sure',
      marked: false,
      outcome: 'correct',
    },
  ];

  const html = renderToStaticMarkup(
    React.createElement(
      LiveRegionProvider,
      null,
      React.createElement(MockReviewClient, {
        sessionId: '00000000-0000-4000-8000-000000000099',
        items,
      }),
    ),
  );
  assert.match(html, /q2-concept-summary/);
  assert.match(html, /Carbapenems remain stable against ESBLs\./);
  assert.match(html, /Aztreonam is hydrolyzed by ESBLs\./);
  assert.match(html, /href="\/traps\/MED-cs-1"/);
  // Only one concept link should appear (item 2 has neither summary nor conceptId).
  assert.equal((html.match(/Open concept card/g) ?? []).length, 1);
});
