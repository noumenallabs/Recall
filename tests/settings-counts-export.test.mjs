import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readdir, readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
import {test} from 'node:test';
import {buildAnkiTsv} from '../lib/calibration.mjs';
import {ANKI_COUNT_DEBOUNCE_MS, buildAnkiCountCacheKey} from '../lib/anki-export.ts';

const DENIED = {code: '42501'};
const UNDEFINED_FUNCTION = {code: '42883'};

const routeMockState = {
  exportItems: null,
  exportError: null,
  exportCount: null,
  exportCountError: null,
  lastItemsArgs: null,
  lastCountArgs: null,
  itemsCalls: 0,
  countCalls: 0,
};

globalThis.__RECALL_ANKI_ROUTE_TEST__ = {
  errorCode: (err) => (typeof err === 'object' && err && typeof err.code === 'string' ? err.code : undefined),
  ankiExportItems: async (opts) => {
    routeMockState.itemsCalls += 1;
    routeMockState.lastItemsArgs = opts;
    if (routeMockState.exportError) throw routeMockState.exportError;
    return routeMockState.exportItems;
  },
  ankiExportCount: async (opts) => {
    routeMockState.countCalls += 1;
    routeMockState.lastCountArgs = opts;
    if (routeMockState.exportCountError) throw routeMockState.exportCountError;
    return routeMockState.exportCount;
  },

  flashcardDeckExport: async () => ({deck: {id: '00000000-0000-0000-0000-000000000001', name: 'Test Deck'}, cards: []}),
};

const VIRTUAL_MODULES = {
  'virtual:anki-route-traps': 'export const {errorCode, ankiExportItems, ankiExportCount, flashcardDeckExport} = globalThis.__RECALL_ANKI_ROUTE_TEST__;',
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith('/app/(student)/settings/export/anki/route.ts')) {
      if (specifier === '../../../../../lib/traps') {
        return {url: 'virtual:anki-route-traps', shortCircuit: true};
      }
      if (
        specifier === '../../../../../lib/anki-apkg' ||
        specifier === '../../../../../lib/anki-export' ||
        specifier === '../../../../../lib/bookmark-tags' ||
        specifier === '../../../../../lib/flashcards'
      ) {
        return nextResolve(`${specifier}.ts`, context);
      }
      if (specifier === '../../../../../lib/calibration') {
        return nextResolve(`${specifier}.mjs`, context);
      }
    }
    if (context.parentURL?.endsWith('/lib/anki-apkg.ts') && specifier === './bulk-import') {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url in VIRTUAL_MODULES) {
      return {format: 'module', source: VIRTUAL_MODULES[url], shortCircuit: true};
    }
    return nextLoad(url, context);
  },
});

const {GET: getAnkiExport} = await import('../app/(student)/settings/export/anki/route.ts');
const {
  MAX_ANKI_EXPORT_CARDS,
  buildAnkiExportQueryParams,
  capAnkiExportCount,
  parseAnkiExportError,
} = await import('../lib/anki-export.ts');

const SAMPLE_CONCEPTS = [
  {
    conceptId: 'MED-pheochromocytoma',
    title: 'Pheochromocytoma',
    subject: 'Medicine',
    timesLogged: 3,
    firstLoggedAt: '2026-12-01T00:00:00Z',
    clearedAt: null,
    studyable: true,
    sureCorrect: 1,
  },
  {
    conceptId: 'OBG-preeclampsia',
    title: 'Preeclampsia',
    subject: 'Obstetrics & Gynaecology',
    timesLogged: 2,
    firstLoggedAt: '2026-12-02T00:00:00Z',
    clearedAt: '2026-12-10T00:00:00Z',
    studyable: true,
    sureCorrect: 2,
  },
];

test('/settings/export/anki route serves TSV, APKG, and count with pool/subject/tag filters and auth guards', async (t) => {
  t.beforeEach(() => {
    routeMockState.exportError = null;
    routeMockState.exportCountError = null;
    routeMockState.lastItemsArgs = null;
    routeMockState.lastCountArgs = null;
    routeMockState.itemsCalls = 0;
    routeMockState.countCalls = 0;
    routeMockState.exportItems = SAMPLE_CONCEPTS;
    routeMockState.exportCount = SAMPLE_CONCEPTS.length;
  });

  await t.test('returns TSV with headers, card count, and exact buildAnkiTsv output for format=tsv', async () => {
    const res = await getAnkiExport(new Request('http://localhost/settings/export/anki?format=tsv'));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'text/tab-separated-values; charset=utf-8');
    assert.equal(res.headers.get('content-disposition'), 'attachment; filename="recall-traps-anki.tsv"');
    assert.equal(res.headers.get('x-recall-card-count'), '2');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(await res.text(), buildAnkiTsv(SAMPLE_CONCEPTS));
    assert.equal(routeMockState.itemsCalls, 1);
    assert.equal(routeMockState.countCalls, 0);
  });

  await t.test('returns APKG by default with x-recall-card-count header', async () => {
    const res = await getAnkiExport(new Request('http://localhost/settings/export/anki'));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/octet-stream');
    assert.equal(res.headers.get('content-disposition'), 'attachment; filename="recall-traps.apkg"');
    assert.equal(res.headers.get('x-recall-card-count'), '2');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const buf = Buffer.from(await res.arrayBuffer());
    assert.equal(buf.readUInt32LE(0), 0x04034b50);
    assert.equal(routeMockState.itemsCalls, 1);
    assert.equal(routeMockState.countCalls, 0);
  });

  await t.test('format=count invokes ankiExportCount instead of ankiExportItems and forwards parsed filters', async () => {
    routeMockState.exportCount = 17;
    const res = await getAnkiExport(
      new Request(
        'http://localhost/settings/export/anki?format=count&sources=confident_miss,noted,saved&subjects=Medicine&tags=preset:high_yield',
      ),
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-recall-card-count'), '17');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await res.json(), {count: 17, totalMatching: 17, capped: false});
    assert.equal(routeMockState.countCalls, 1);
    assert.equal(routeMockState.itemsCalls, 0);
    assert.deepEqual(routeMockState.lastCountArgs, {
      sources: ['confident_miss', 'noted', 'saved'],
      subjects: ['Medicine'],
      savedTags: ['preset:high_yield'],
      limit: 100000,
    });
  });

  await t.test('format=count falls back to ankiExportItems when ankiExportCount returns null or throws 42883', async () => {
    // optionalRpc returns null on 42883 during rolling deploy
    routeMockState.exportCount = null;
    const rNullFallback = await getAnkiExport(
      new Request('http://localhost/settings/export/anki?format=count&sources=traps,saved'),
    );
    assert.equal(rNullFallback.status, 200);
    assert.equal(rNullFallback.headers.get('x-recall-card-count'), '2');
    assert.equal(rNullFallback.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await rNullFallback.json(), {count: 2, totalMatching: 2, capped: false});
    assert.equal(routeMockState.countCalls, 1);
    assert.equal(routeMockState.itemsCalls, 1);

    // Direct 42883 throw also falls back safely
    routeMockState.countCalls = 0;
    routeMockState.itemsCalls = 0;
    routeMockState.exportCountError = Object.assign(new Error('function does not exist'), UNDEFINED_FUNCTION);
    const rErrFallback = await getAnkiExport(
      new Request('http://localhost/settings/export/anki?format=count&sources=traps'),
    );
    assert.equal(rErrFallback.status, 200);
    assert.equal(rErrFallback.headers.get('x-recall-card-count'), '2');
    assert.deepEqual(await rErrFallback.json(), {count: 2, totalMatching: 2, capped: false});
    assert.equal(routeMockState.countCalls, 1);
    assert.equal(routeMockState.itemsCalls, 1);
  });

  await t.test('rejects 0-card TSV and APKG exports with HTTP 422 EMPTY_EXPORT while allowing format=count', async () => {
    routeMockState.exportItems = [];
    routeMockState.exportCount = 0;

    const countRes = await getAnkiExport(new Request('http://localhost/settings/export/anki?format=count'));
    assert.equal(countRes.status, 200);
    assert.equal(countRes.headers.get('x-recall-card-count'), '0');
    assert.deepEqual(await countRes.json(), {count: 0, totalMatching: 0, capped: false});

    const tsvRes = await getAnkiExport(new Request('http://localhost/settings/export/anki?format=tsv'));
    assert.equal(tsvRes.status, 422);
    assert.equal(tsvRes.headers.get('x-recall-card-count'), '0');
    assert.equal(tsvRes.headers.get('cache-control'), 'no-store');
    const tsvBody = await tsvRes.json();
    assert.equal(tsvBody.code, 'EMPTY_EXPORT');
    assert.ok(typeof tsvBody.error === 'string' && tsvBody.error.length > 0);

    const apkgRes = await getAnkiExport(new Request('http://localhost/settings/export/anki?format=apkg'));
    assert.equal(apkgRes.status, 422);
    assert.equal(apkgRes.headers.get('x-recall-card-count'), '0');
    assert.equal(apkgRes.headers.get('cache-control'), 'no-store');
    const apkgBody = await apkgRes.json();
    assert.equal(apkgBody.code, 'EMPTY_EXPORT');
    assert.ok(typeof apkgBody.error === 'string' && apkgBody.error.length > 0);
  });

  await t.test('caps format=count and TSV export at MAX_ANKI_EXPORT_CARDS when items exceed 2000', async () => {
    routeMockState.exportItems = Array.from({length: MAX_ANKI_EXPORT_CARDS + 340}, (_, i) => ({
      ...SAMPLE_CONCEPTS[0],
      conceptId: `MED-cap-${i}`,
      title: `Concept ${i}`,
    }));
    routeMockState.exportCount = MAX_ANKI_EXPORT_CARDS + 340;

    const countRes = await getAnkiExport(new Request('http://localhost/settings/export/anki?format=count'));
    assert.equal(countRes.status, 200);
    assert.equal(countRes.headers.get('x-recall-card-count'), String(MAX_ANKI_EXPORT_CARDS));
    assert.deepEqual(await countRes.json(), {
      count: MAX_ANKI_EXPORT_CARDS,
      totalMatching: MAX_ANKI_EXPORT_CARDS + 340,
      capped: true,
    });

    const tsvRes = await getAnkiExport(new Request('http://localhost/settings/export/anki?format=tsv'));
    assert.equal(tsvRes.status, 200);
    assert.equal(tsvRes.headers.get('x-recall-card-count'), String(MAX_ANKI_EXPORT_CARDS));
  });

  await t.test('rejects unsupported formats and invalid sources with 400', async () => {
    const res = await getAnkiExport(new Request('http://localhost/settings/export/anki?format=xml'));
    assert.equal(res.status, 400);
    assert.equal(res.headers.get('cache-control'), 'no-store');

    const badSrc = await getAnkiExport(new Request('http://localhost/settings/export/anki?sources=unseen'));
    assert.equal(badSrc.status, 400);
    assert.equal(badSrc.headers.get('cache-control'), 'no-store');

    const badCountSrc = await getAnkiExport(
      new Request('http://localhost/settings/export/anki?format=count&sources=unseen'),
    );
    assert.equal(badCountSrc.status, 400);
    assert.equal(badCountSrc.headers.get('cache-control'), 'no-store');
  });

  await t.test('returns 404 for 42501 non-students or signed-out null responses, and rethrows backend outages', async () => {
    routeMockState.exportError = Object.assign(new Error('not permitted'), DENIED);
    const rRev = await getAnkiExport(new Request('http://localhost/settings/export/anki?format=tsv'));
    assert.equal(rRev.status, 404);
    assert.equal(rRev.headers.get('cache-control'), 'no-store');

    routeMockState.exportCountError = Object.assign(new Error('not permitted'), DENIED);
    routeMockState.itemsCalls = 0;
    const rCountRev = await getAnkiExport(new Request('http://localhost/settings/export/anki?format=count'));
    assert.equal(rCountRev.status, 404);
    assert.equal(rCountRev.headers.get('cache-control'), 'no-store');
    assert.equal(routeMockState.itemsCalls, 0);

    routeMockState.exportError = null;
    routeMockState.exportCountError = null;
    routeMockState.exportItems = null;
    routeMockState.exportCount = null;
    const rNull = await getAnkiExport(new Request('http://localhost/settings/export/anki?format=tsv'));
    assert.equal(rNull.status, 404);
    assert.equal(rNull.headers.get('cache-control'), 'no-store');

    const rCountNull = await getAnkiExport(new Request('http://localhost/settings/export/anki?format=count'));
    assert.equal(rCountNull.status, 404);
    assert.equal(rCountNull.headers.get('cache-control'), 'no-store');

    routeMockState.exportError = new Error('reviewDb outage');
    await assert.rejects(
      () => getAnkiExport(new Request('http://localhost/settings/export/anki?format=tsv')),
      /reviewDb outage/,
    );

    routeMockState.exportCountError = new Error('count db outage');
    await assert.rejects(
      () => getAnkiExport(new Request('http://localhost/settings/export/anki?format=count')),
      /count db outage/,
    );
  });
});

test('Anki filter count cache key normalizes pool order and SettingsForm debounces + caches format=count', () => {
  assert.equal(ANKI_COUNT_DEBOUNCE_MS, 150);
  const k1 = buildAnkiCountCacheKey({
    sources: ['noted', 'traps', 'saved', 'traps'],
    subject: 'Medicine',
    bookmarkTag: 'preset:high_yield',
  });
  const k2 = buildAnkiCountCacheKey({
    sources: ['traps', 'saved', 'noted'],
    subject: 'Medicine',
    bookmarkTag: 'preset:high_yield',
  });
  assert.equal(k1, k2);
  assert.equal(k1, 'sources=traps%2Csaved%2Cnoted&subjects=Medicine&tags=preset%3Ahigh_yield');
  assert.equal(
    buildAnkiCountCacheKey({sources: ['wrong', 'confident_miss'], subject: 'all', bookmarkTag: 'all'}),
    'sources=confident_miss%2Cwrong',
  );

  const formSrc = readFileSync(new URL('../components/student/SettingsForm.tsx', import.meta.url), 'utf8');
  assert.match(formSrc, /ANKI_COUNT_DEBOUNCE_MS/);
  assert.match(formSrc, /buildAnkiCountCacheKey/);
  assert.match(formSrc, /ankiCountCacheRef\.current\.clear\(\)/);
  assert.match(formSrc, /window\.setTimeout\(/);
  assert.match(formSrc, /window\.clearTimeout\(/);
  assert.match(formSrc, /controller\.abort\(\)/);
});

test('lib/anki-export helpers scope bookmark tags to saved pool, cap counts at 2000, and parse structured export errors', async () => {
  assert.equal(
    buildAnkiExportQueryParams({
      sources: ['wrong', 'noted'],
      subject: 'Medicine',
      bookmarkTag: 'preset:high_yield',
    }),
    'sources=wrong%2Cnoted&subjects=Medicine',
  );
  assert.equal(
    buildAnkiExportQueryParams({
      sources: ['wrong', 'saved'],
      subject: 'all',
      bookmarkTag: 'preset:high_yield',
    }),
    'sources=wrong%2Csaved&tags=preset%3Ahigh_yield',
  );

  assert.deepEqual(capAnkiExportCount(0), {count: 0, totalMatching: 0, capped: false});
  assert.deepEqual(capAnkiExportCount(2000), {count: 2000, totalMatching: 2000, capped: false});
  assert.deepEqual(capAnkiExportCount(2340), {count: 2000, totalMatching: 2340, capped: true});

  const queueFullRes = Response.json(
    {
      error: 'The Anki processing queue is currently at capacity.',
      recovery: 'Wait a few seconds and try your Anki import or export again.',
      code: 'QUEUE_FULL',
    },
    {status: 503, headers: {'retry-after': '5'}},
  );
  assert.deepEqual(await parseAnkiExportError(queueFullRes, 'Fallback'), {
    error: 'The Anki processing queue is currently at capacity.',
    recovery: 'Wait a few seconds and try your Anki import or export again.',
    code: 'QUEUE_FULL',
    retryAfterSeconds: 5,
  });

  const emptyRes = Response.json(
    {error: 'No cards match your current pool and filter selection.', code: 'EMPTY_EXPORT'},
    {status: 422},
  );
  assert.deepEqual(await parseAnkiExportError(emptyRes, 'Fallback'), {
    error: 'No cards match your current pool and filter selection.',
    recovery: null,
    code: 'EMPTY_EXPORT',
    retryAfterSeconds: null,
  });

  const plainRes = new Response('Bad gateway', {status: 502});
  assert.deepEqual(await parseAnkiExportError(plainRes, 'Fallback message'), {
    error: 'Fallback message',
    recovery: null,
    code: null,
    retryAfterSeconds: null,
  });
});

test('static contract: /settings page uses settingsCounts() and never calls overview() or suspendedItems()', () => {
  const pageSrc = readFileSync(new URL('../app/(student)/settings/page.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(pageSrc, /\boverview\s*\(/);
  assert.doesNotMatch(pageSrc, /\bsuspendedItems\s*\(/);
  assert.match(pageSrc, /\bsettingsBundle\s*\(/);
  const bundleSrc = readFileSync(new URL('../lib/traps.ts', import.meta.url), 'utf8').match(/export async function settingsBundle[\s\S]*?\n\}\n/)[0];
  assert.match(bundleSrc, /settings_counts\(\)/);
  assert.doesNotMatch(bundleSrc, /traps\.overview|suspended_items/);
  assert.match(pageSrc, /\bconceptCount=\{conceptCount\}/);
  assert.doesNotMatch(pageSrc, /\bconcepts=\{/);

  const formSrc = readFileSync(new URL('../components/student/SettingsForm.tsx', import.meta.url), 'utf8');
  assert.match(formSrc, /\/settings\/export\/anki\?format=tsv/);
  assert.match(formSrc, /x-recall-card-count/);
  assert.match(formSrc, /conceptCount\?: number/);
});

test('traps.settings_counts() parity, role guards, and PGlite payload/latency benchmark', async (t) => {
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

  const [agent, rev1, rev2, lead, student] = await Promise.all([
    newId('agent_service'),
    newId('reviewer'),
    newId('reviewer'),
    newId('lead_reviewer'),
    newId('student'),
  ]);

  const CONCEPTS = [
    {conceptId: 'MED-sc-1', subject: 'Medicine', title: 'Settings Count Concept 1', aliases: []},
    {conceptId: 'MED-sc-2', subject: 'Medicine', title: 'Settings Count Concept 2', aliases: []},
    {conceptId: 'SUR-sc-1', subject: 'Surgery', title: 'Settings Count Concept 3', aliases: []},
  ];
  assert.equal(
    await call(agent, 'traps.upsert_concepts($1::jsonb)', [JSON.stringify(CONCEPTS)], 'recall_agent'),
    3,
  );

  const mkQ = (itemId, conceptId) => ({
    kind: 'question',
    tier: 'C',
    body: {
      itemId,
      conceptId,
      title: `Q ${itemId}`,
      stem: `Clinical vignette for ${itemId}. ${'Detail sentence. '.repeat(12)}`,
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
    mkQ('SC-Q1', 'MED-sc-1'),
    mkQ('SC-Q2', 'MED-sc-1'),
    mkQ('SC-Q3', 'SUR-sc-1'),
  ];
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['settings-counts-v1', JSON.stringify(ENTRIES)]);
  const entries = (await db.query('select item_id, version_id from gate.draft_packet_entries')).rows;
  const versions = entries.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2]) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Reviewed']);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [versions]);

  const qRows = (await db.query("select item_id, body->>'itemId' as ext from traps.published where kind = 'question'")).rows;
  const itemIds = Object.fromEntries(qRows.map((r) => [r.ext, r.item_id]));

  await t.test('matches overview().concepts.length, suspended_items().length, and QBank pool counts across states', async () => {
    const assertParity = async (who, expected) => {
      const counts = await call(who, 'traps.settings_counts()');
      const ov = await call(who, 'traps.overview()');
      const paused = await call(who, 'traps.suspended_items()');
      assert.equal(counts.conceptCount, expected.conceptCount);
      assert.equal(counts.pausedCount, expected.pausedCount);
      assert.equal(counts.conceptCount, ov.concepts.length);
      assert.equal(counts.pausedCount, paused.length);
      if (expected.ankiPools) {
        assert.deepEqual(counts.ankiPools, expected.ankiPools);
      }
      if (expected.bookmarkTags) {
        assert.deepEqual(counts.bookmarkTags, expected.bookmarkTags);
      }
      if (expected.untaggedSavedCount !== undefined) {
        assert.equal(counts.untaggedSavedCount, expected.untaggedSavedCount);
      }
    };

    // Empty state
    await assertParity(student, {
      conceptCount: 0,
      pausedCount: 0,
      ankiPools: {traps: 0, confident_miss: 0, wrong: 0, saved: 0, noted: 0, totalUnique: 0},
      bookmarkTags: [],
      untaggedSavedCount: 0,
    });

    // QBank-only activity before logging any traps: confident miss, wrong, bookmark + tag, personal note
    const q1Ver = (await db.query("select version_id from traps.published where item_id = $1::uuid", [itemIds['SC-Q1']])).rows[0].version_id;
    const q2Ver = (await db.query("select version_id from traps.published where item_id = $1::uuid", [itemIds['SC-Q2']])).rows[0].version_id;
    await call(
      student,
      'traps.answer($1::uuid, $2::uuid, array[0], $3, $4, null::uuid)',
      [itemIds['SC-Q1'], q1Ver, 'sure', 'practice'],
    );
    await call(
      student,
      'traps.answer($1::uuid, $2::uuid, array[0], $3, $4, null::uuid)',
      [itemIds['SC-Q2'], q2Ver, 'unsure', 'practice'],
    );
    await call(student, 'traps.toggle_saved_item($1::uuid)', [itemIds['SC-Q1']]);
    await call(student, 'traps.toggle_saved_item($1::uuid)', [itemIds['SC-Q3']]);
    await call(student, 'traps.toggle_saved_item_tag($1::uuid, $2)', [itemIds['SC-Q1'], 'preset:high_yield']);
    const customTag = await call(student, 'traps.create_bookmark_tag($1)', ['Exam Eve']);
    await call(student, 'traps.toggle_saved_item_tag($1::uuid, $2)', [itemIds['SC-Q1'], customTag.key]);
    await call(student, 'traps.save_question_note($1::uuid, $2)', [itemIds['SC-Q1'], 'Always check serum potassium first.']);

    // SC-Q3 is saved but unanswered: its card would give away the answer, so it is not exportable yet.
    await assertParity(student, {
      conceptCount: 0,
      pausedCount: 0,
      ankiPools: {traps: 0, confident_miss: 1, wrong: 2, saved: 1, noted: 1, totalUnique: 2},
      untaggedSavedCount: 0,
    });
    assert.deepEqual(
      (await call(student, 'traps.anki_export_items()')).map((x) => x.itemId).sort(),
      [itemIds['SC-Q1'], itemIds['SC-Q2']].sort(),
    );

    const q3Ver = (await db.query("select version_id from traps.published where item_id = $1::uuid", [itemIds['SC-Q3']])).rows[0].version_id;
    await call(
      student,
      'traps.answer($1::uuid, $2::uuid, array[1], $3, $4, null::uuid)',
      [itemIds['SC-Q3'], q3Ver, 'sure', 'practice'],
    );

    await assertParity(student, {
      conceptCount: 0,
      pausedCount: 0,
      ankiPools: {traps: 0, confident_miss: 1, wrong: 2, saved: 2, noted: 1, totalUnique: 3},
      bookmarkTags: [
        {key: 'preset:high_yield', label: 'High-yield', count: 1},
        {key: customTag.key, label: 'Exam Eve', count: 1},
      ],
      untaggedSavedCount: 1,
    });

    // traps.anki_export_items for QBank-only student
    const allQbankItems = await call(student, 'traps.anki_export_items()');
    assert.equal(allQbankItems.length, 3);
    const q1Card = allQbankItems.find((x) => x.itemId === itemIds['SC-Q1']);
    assert.ok(q1Card);
    assert.equal(q1Card.kind, 'question');
    assert.equal(q1Card.subject, 'Medicine');
    assert.equal(q1Card.correctAnswer, 'Option 1 for SC-Q1');
    assert.equal(q1Card.explanation, 'Rationale 1');
    assert.equal(q1Card.personalNote, 'Always check serum potassium first.');
    assert.deepEqual(q1Card.sources, ['confident_miss', 'wrong', 'saved', 'noted']);
    assert.deepEqual(q1Card.bookmarkTags, ['High-yield', 'Exam Eve']);

    // Filter by subject and bookmark tag
    const surgeryOnly = await call(student, 'traps.anki_export_items($1::text[], $2::text[], $3::text[], 2000)', [
      ['saved'],
      ['Surgery'],
      ['untagged'],
    ]);
    assert.equal(surgeryOnly.length, 1);
    assert.equal(surgeryOnly[0].itemId, itemIds['SC-Q3']);

    // Empty sources returns [] and invalid source raises 22023
    assert.deepEqual(
      await call(student, 'traps.anki_export_items($1::text[], null, null, 2000)', [[]]),
      [],
    );
    await assert.rejects(
      call(student, 'traps.anki_export_items($1::text[], null, null, 2000)', [['unseen']]),
      {code: '22023'},
    );

    // A question in an open or paused mock stays out until the mock is submitted, even if answered before.
    const mockId = crypto.randomUUID();
    await db.query(
      `insert into traps.mock_sessions (id, student_id, profile_id, deadline_at, item_ids, version_ids)
       values ($1, $2, 'neet-pg', now() + interval '1 hour', array[$3::uuid], array[$4::uuid])`,
      [mockId, student, itemIds['SC-Q3'], q3Ver],
    );
    const exportedIds = async () => (await call(student, 'traps.anki_export_items()')).map((x) => x.itemId);
    assert.ok(!(await exportedIds()).includes(itemIds['SC-Q3']));
    assert.equal((await call(student, 'traps.settings_counts()')).ankiPools.saved, 1);
    await db.query('update traps.mock_sessions set paused_at = now(), paused_remaining_ms = 1000 where id = $1', [mockId]);
    assert.ok(!(await exportedIds()).includes(itemIds['SC-Q3']));
    await db.query('update traps.mock_sessions set paused_at = null, paused_remaining_ms = null, submitted_at = now() where id = $1', [mockId]);
    assert.ok((await exportedIds()).includes(itemIds['SC-Q3']));

    // Another student sees zero items (row-level isolation)
    const otherStudent = await newId('student');
    assert.deepEqual(await call(otherStudent, 'traps.anki_export_items()'), []);

    // Log 2 concepts (hybrid student)
    const today = (await db.query('select traps.today()::text as d')).rows[0].d;
    const gtId = await call(
      student,
      'traps.log_gt($1, $2, $3::date, null, 100, 5)',
      ['NEET PG', 'GT 1', today],
    );
    await call(student, 'traps.add_entry($1::uuid, $2, null, null, false)', [gtId, 'MED-sc-1']);
    await call(student, 'traps.add_entry($1::uuid, $2, null, null, false)', [gtId, 'MED-sc-2']);
    await assertParity(student, {
      conceptCount: 2,
      pausedCount: 0,
      ankiPools: {traps: 2, confident_miss: 1, wrong: 2, saved: 2, noted: 1, totalUnique: 5},
    });

    const hybridItems = await call(student, 'traps.anki_export_items($1::text[], null, null, 2000)', [
      ['traps', 'noted'],
    ]);
    assert.equal(hybridItems.length, 3);
    assert.equal(hybridItems.filter((x) => x.kind === 'concept').length, 2);
    assert.equal(hybridItems.filter((x) => x.kind === 'question').length, 1);

    // Buried item must NOT count as paused
    await call(student, 'traps.bury_item($1::uuid, $2)', [itemIds['SC-Q1'], 'daily']);
    await assertParity(student, {conceptCount: 2, pausedCount: 0});

    // Suspending two questions increments pausedCount to 2
    await call(student, 'traps.suspend_item($1::uuid, $2)', [itemIds['SC-Q2'], 'daily']);
    await call(student, 'traps.suspend_item($1::uuid, $2)', [itemIds['SC-Q3'], 'daily']);
    await assertParity(student, {conceptCount: 2, pausedCount: 2});

    // Unsuspending one decrements pausedCount to 1
    await call(student, 'traps.unsuspend_item($1::uuid)', [itemIds['SC-Q2']]);
    await assertParity(student, {conceptCount: 2, pausedCount: 1});

    // Non-students and wrong pg role are denied for settings_counts, anki_export_items, and anki_export_count
    for (const who of [agent, rev1, lead, null]) {
      await assert.rejects(call(who, 'traps.settings_counts()'), DENIED);
      await assert.rejects(call(who, 'traps.anki_export_items()'), DENIED);
      await assert.rejects(call(who, 'traps.anki_export_count()'), DENIED);
    }
    await assert.rejects(call(student, 'traps.settings_counts()', [], 'recall_agent'), DENIED);
    await assert.rejects(call(student, 'traps.anki_export_items()', [], 'recall_agent'), DENIED);
    await assert.rejects(call(student, 'traps.anki_export_count()', [], 'recall_agent'), DENIED);

    // Exhaustive parity between traps.anki_export_count() and traps.anki_export_items().length
    const assertCountParity = async (who, sources, subjects, savedTags, limit = 2000) => {
      const [items, count] = await Promise.all([
        call(who, 'traps.anki_export_items($1::text[], $2::text[], $3::text[], $4::int)', [
          sources,
          subjects,
          savedTags,
          limit,
        ]),
        call(who, 'traps.anki_export_count($1::text[], $2::text[], $3::text[], $4::int)', [
          sources,
          subjects,
          savedTags,
          limit,
        ]),
      ]);
      assert.equal(count, items.length, `parity mismatch for ${JSON.stringify({sources, subjects, savedTags, limit})}`);
      return count;
    };

    const filterCases = [
      [null, null, null, 2000],
      [[], null, null, 2000],
      [['traps'], null, null, 2000],
      [['confident_miss'], null, null, 2000],
      [['wrong'], null, null, 2000],
      [['saved'], null, null, 2000],
      [['noted'], null, null, 2000],
      [['traps', 'noted'], null, null, 2000],
      [['confident_miss', 'saved'], null, null, 2000],
      [['wrong', 'saved', 'noted'], ['Medicine'], null, 2000],
      [['traps', 'saved'], ['Surgery'], null, 2000],
      [['saved'], null, ['preset:high_yield'], 2000],
      [['saved'], null, [customTag.key], 2000],
      [['saved'], null, ['untagged'], 2000],
      [['saved'], ['Surgery'], ['untagged'], 2000],
      [['traps', 'saved'], ['Medicine'], ['preset:high_yield'], 2000],
      [['traps', 'wrong', 'saved'], null, null, 2],
      [['traps', 'wrong', 'saved'], null, null, 0],
    ];
    for (const [sources, subjects, savedTags, limit] of filterCases) {
      await assertCountParity(student, sources, subjects, savedTags, limit);
    }
    assert.equal(await assertCountParity(otherStudent, null, null, null, 2000), 0);

    // Invalid source and invalid saved tag raise 22023 on anki_export_count
    await assert.rejects(
      call(student, 'traps.anki_export_count($1::text[], null, null, 2000)', [['unseen']]),
      {code: '22023'},
    );
    await assert.rejects(
      call(student, 'traps.anki_export_count($1::text[], null, $2::text[], 2000)', [['saved'], ['not-a-valid-tag']]),
      {code: '22023'},
    );

    // Held diagnostic items are excluded equally from anki_export_count and anki_export_items
    const diagId = crypto.randomUUID();
    await db.query(
      `insert into traps.diagnostics (id, student_id, kind, item_ids)
       values ($1, $2, 'baseline', array[$3::uuid])`,
      [diagId, student, itemIds['SC-Q1']],
    );
    assert.equal(await assertCountParity(student, ['confident_miss', 'wrong', 'saved', 'noted'], null, null, 2000), 2);
    assert.equal(await assertCountParity(student, ['saved'], null, ['preset:high_yield'], 2000), 0);
    await db.query('update traps.diagnostics set finished_at = now() where id = $1', [diagId]);
    assert.equal(await assertCountParity(student, ['confident_miss', 'wrong', 'saved', 'noted'], null, null, 2000), 3);
  });

  await t.test('benchmark & 2,000-card cap: anki_export_count beats anki_export_items at 1,500 items', async () => {
    const sAnki = await newId('student');

    // Seed 600 concepts (300 Medicine, 300 Surgery) and 1,500 exportable questions across pools
    await db.query(
      `insert into traps.concepts (concept_id, subject, title, aliases)
       select
         case when g % 2 = 0 then 'MED' else 'SUR' end || '-anki-' || lpad(g::text, 4, '0'),
         case when g % 2 = 0 then 'Medicine' else 'Surgery' end,
         'Anki Bench Concept ' || g,
         '{}'::text[]
       from generate_series(1, 600) g
       on conflict do nothing`,
    );
    await db.query(
      `insert into traps.student_concepts (student_id, concept_id, times_logged)
       select
         $1::uuid,
         case when g % 2 = 0 then 'MED' else 'SUR' end || '-anki-' || lpad(g::text, 4, '0'),
         (g % 3) + 1
       from generate_series(1, 600) g`,
      [sAnki],
    );

    const {rows: seededQs} = await db.query(
      `select
         g,
         gen_random_uuid() as item_id,
         gen_random_uuid() as version_id,
         case when ((g - 1) % 600 + 1) % 2 = 0 then 'MED' else 'SUR' end
           || '-anki-' || lpad(((g - 1) % 600 + 1)::text, 4, '0') as concept_id
       from generate_series(1, 1500) g`,
    );
    assert.equal(seededQs.length, 1500);

    const qItemIds = seededQs.map((r) => r.item_id);
    const qVerIds = seededQs.map((r) => r.version_id);
    const qConceptIds = seededQs.map((r) => r.concept_id);
    const qNums = seededQs.map((r) => r.g);

    await db.query(
      `insert into gate.items (id, kind, tier, purpose)
       select u.item_id, 'question', 'C', 'normal'
       from unnest($1::uuid[]) u(item_id)`,
      [qItemIds],
    );
    await db.query(
      `insert into traps.published (item_id, version_id, kind, concept_id, body)
       select
         u.item_id,
         u.version_id,
         'question',
         u.concept_id,
         jsonb_build_object(
           'itemId', 'ANKI-Q-' || u.g,
           'conceptId', u.concept_id,
           'title', 'Anki Bench Q ' || u.g,
           'stem', 'Clinical vignette for question ' || u.g || '. ' || repeat('Detail sentence. ', 12),
           'options', jsonb_build_array(
             jsonb_build_object('text', 'Option A for ' || u.g, 'rationale', 'Rationale A for ' || u.g),
             jsonb_build_object('text', 'Option B for ' || u.g, 'rationale', 'Rationale B for ' || u.g),
             jsonb_build_object('text', 'Option C for ' || u.g, 'rationale', 'Rationale C for ' || u.g),
             jsonb_build_object('text', 'Option D for ' || u.g, 'rationale', 'Rationale D for ' || u.g)
           ),
           'answerIndex', 1
         )
       from unnest($1::uuid[], $2::uuid[], $3::text[], $4::int[]) u(item_id, version_id, concept_id, g)`,
      [qItemIds, qVerIds, qConceptIds, qNums],
    );

    await db.query(
      `insert into traps.attempts (student_id, item_id, concept_id, chosen, correct, confidence, mode)
       select
         $1::uuid,
         p.item_id,
         p.concept_id,
         0,
         false,
         case when row_number() over (order by p.item_id) % 3 = 0 then 'sure' else 'unsure' end,
         'practice'
       from traps.published p
       where p.kind = 'question' and p.body->>'itemId' like 'ANKI-Q-%'`,
      [sAnki],
    );
    await db.query(
      `insert into traps.saved_items (student_id, item_id)
       select $1::uuid, p.item_id
       from traps.published p
       where p.kind = 'question' and p.body->>'itemId' like 'ANKI-Q-%'
       limit 500`,
      [sAnki],
    );
    await db.query(
      `insert into traps.question_notes (student_id, item_id, note)
       select $1::uuid, p.item_id, 'Personal study note for ' || (p.body->>'itemId')
       from traps.published p
       where p.kind = 'question' and p.body->>'itemId' like 'ANKI-Q-%'
       limit 300`,
      [sAnki],
    );

    // 2,000-card cap parity: 600 concepts + 1,500 questions = 2,100 eligible, capped at 2,000
    const cappedCount = await call(sAnki, 'traps.anki_export_count($1::text[], null, null, 2000)', [
      ['traps', 'confident_miss', 'wrong', 'saved', 'noted'],
    ]);
    assert.equal(cappedCount, 2000);
    const cappedItems = await call(sAnki, 'traps.anki_export_items($1::text[], null, null, 2000)', [
      ['traps', 'confident_miss', 'wrong', 'saved', 'noted'],
    ]);
    assert.equal(cappedItems.length, 2000);

    // 1,500-item benchmark (QBank pools without traps -> exactly 1,500 exportable items)
    const qbankSources = ['confident_miss', 'wrong', 'saved', 'noted'];
    await call(sAnki, 'traps.anki_export_items($1::text[], null, null, 2000)', [qbankSources]);
    await call(sAnki, 'traps.anki_export_count($1::text[], null, null, 2000)', [qbankSources]);

    const runs = 5;
    let itemsOut = null;
    const tItems0 = performance.now();
    for (let i = 0; i < runs; i++) {
      itemsOut = await call(sAnki, 'traps.anki_export_items($1::text[], null, null, 2000)', [qbankSources]);
    }
    const itemsMs = (performance.now() - tItems0) / runs;
    const itemsBytes = Buffer.byteLength(JSON.stringify(itemsOut), 'utf8');

    let countOut = null;
    const tCount0 = performance.now();
    for (let i = 0; i < runs; i++) {
      countOut = await call(sAnki, 'traps.anki_export_count($1::text[], null, null, 2000)', [qbankSources]);
    }
    const countMs = (performance.now() - tCount0) / runs;

    t.diagnostic(
      `benchmark (1,500 exportable items, ${runs}-run avg): ` +
      `anki_export_items=${(itemsBytes / 1024).toFixed(1)}KiB / ${itemsMs.toFixed(2)}ms | ` +
      `anki_export_count=4B / ${countMs.toFixed(2)}ms ` +
      `(${(itemsMs / countMs).toFixed(1)}x faster)`,
    );

    assert.equal(countOut, 1500);
    assert.equal(itemsOut.length, 1500);
    assert.ok(itemsBytes > 500_000, `expected large JSONB payload (${itemsBytes}B)`);
    if (process.env.RECALL_BENCH === '1') {
      assert.ok(countMs < 30, `expected anki_export_count (${countMs.toFixed(2)}ms) < 30ms`);
      assert.ok(countMs * 5 < itemsMs, `expected anki_export_count (${countMs.toFixed(2)}ms) to be >5x faster than items (${itemsMs.toFixed(2)}ms)`);
    }
  });

  await t.test('benchmark: settings_counts beats overview + suspended_items on 200 concepts, 20 GTs, 40 paused cards', async () => {
    const sBench = await newId('student');
    const today = (await db.query('select traps.today()::text as d')).rows[0].d;

    for (let i = 1; i <= 200; i++) {
      const cid = `MED-sbench-${String(i).padStart(3, '0')}`;
      await db.query(
        "insert into traps.concepts (concept_id, subject, title, aliases) values ($1, 'Medicine', $2, '{}') on conflict do nothing",
        [cid, `Settings Bench Concept ${i}`],
      );
      await db.query(
        'insert into traps.student_concepts (student_id, concept_id, times_logged) values ($1, $2, $3)',
        [sBench, cid, (i % 4) + 1],
      );
    }

    for (let i = 0; i < 20; i++) {
      const {rows: [{id: gtId}]} = await db.query(
        `insert into traps.gt_logs (student_id, platform, name, taken_on, answered, flagged)
         values ($1, 'NEET PG portal', $2, ($3::date - ($4 || ' days')::interval)::date, 200, 10) returning id`,
        [sBench, `Settings Bench GT ${i + 1}`, today, String(20 - i)],
      );
      const cA = `MED-sbench-${String((i * 2) % 200 + 1).padStart(3, '0')}`;
      const cB = `MED-sbench-${String((i * 2 + 1) % 200 + 1).padStart(3, '0')}`;
      await db.query(
        'insert into traps.entries (gt_id, student_id, concept_id) values ($1, $2, $3), ($1, $2, $4)',
        [gtId, sBench, cA, cB],
      );
    }

    // Seed 40 published questions and suspend them for sBench
    for (let i = 1; i <= 40; i++) {
      const cid = `MED-sbench-${String(i).padStart(3, '0')}`;
      const qId = (await db.query('select gen_random_uuid() as id')).rows[0].id;
      const vId = (await db.query('select gen_random_uuid() as id')).rows[0].id;
      const body = {
        itemId: `SB-Q${i}`,
        conceptId: cid,
        title: `Settings Bench Question ${i}`,
        stem: `Long clinical stem for paused question ${i}. ${'Extra clinical vignette text. '.repeat(8)}`,
        options: ['A', 'B', 'C', 'D'].map((o) => ({text: `Opt ${o}`, rationale: `Why ${o}`})),
        answerIndex: 0,
      };
      await db.query(
        "insert into gate.items (id, kind, tier, purpose) values ($1::uuid, 'question', 'C', 'normal')",
        [qId],
      );
      await db.query(
        `insert into traps.published (item_id, version_id, kind, concept_id, body)
         values ($1::uuid, $2::uuid, 'question', $3, $4::jsonb)`,
        [qId, vId, cid, JSON.stringify(body)],
      );
      await db.query(
        `insert into traps.item_deferrals (student_id, item_id, suspended_at)
         values ($1::uuid, $2::uuid, now())`,
        [sBench, qId],
      );
    }

    const measureBoth = async () => {
      await call(sBench, 'traps.overview()');
      await call(sBench, 'traps.suspended_items()');
      const runs = 10;
      let ov = null;
      let paused = null;
      const t0 = performance.now();
      for (let i = 0; i < runs; i++) {
        ov = await call(sBench, 'traps.overview()');
        paused = await call(sBench, 'traps.suspended_items()');
      }
      const ms = (performance.now() - t0) / runs;
      const bytes =
        Buffer.byteLength(JSON.stringify(ov), 'utf8') +
        Buffer.byteLength(JSON.stringify(paused), 'utf8');
      return {ms, bytes, ov, paused};
    };

    const measureNarrow = async () => {
      await call(sBench, 'traps.settings_counts()');
      const runs = 10;
      let res = null;
      const t0 = performance.now();
      for (let i = 0; i < runs; i++) {
        res = await call(sBench, 'traps.settings_counts()');
      }
      const ms = (performance.now() - t0) / runs;
      const bytes = Buffer.byteLength(JSON.stringify(res), 'utf8');
      return {ms, bytes, res};
    };

    const before = await measureBoth();
    const after = await measureNarrow();

    t.diagnostic(
      `benchmark (200 concepts, 20 GTs, 40 paused, 10-run avg): ` +
      `overview+suspended_items=${before.bytes}B / ${before.ms.toFixed(2)}ms | ` +
      `settings_counts=${after.bytes}B / ${after.ms.toFixed(2)}ms ` +
      `(${(before.bytes / after.bytes).toFixed(1)}x smaller, ${(before.ms / after.ms).toFixed(1)}x faster)`,
    );

    assert.equal(after.res.conceptCount, 200);
    assert.equal(after.res.pausedCount, 40);
    assert.deepEqual(after.res.ankiPools, {
      traps: 200,
      confident_miss: 0,
      wrong: 0,
      saved: 0,
      noted: 0,
      totalUnique: 200,
    });
    assert.equal(before.ov.concepts.length, 200);
    assert.equal(before.paused.length, 40);
    assert.ok(after.bytes < before.bytes, `expected settings_counts bytes (${after.bytes}) < before (${before.bytes})`);
    if (process.env.RECALL_BENCH === '1') {
      assert.ok(after.ms < before.ms, `expected settings_counts ms (${after.ms.toFixed(2)}) < before (${before.ms.toFixed(2)})`);
    }
  });

  await t.test('lossless Anki round-trip SQL: anki_export_items includes item_schedule and add_entries_batch persists notes, seeds clamped schedules without overwriting newer activity, and lifts cap only for Anki', async () => {
    const student = await newId('student');
    const publishedQs = (
      await db.query("select item_id, version_id, concept_id from traps.published where kind = 'question' order by concept_id, item_id")
    ).rows;
    const q0 = publishedQs.find((q) => q.concept_id === 'MED-sc-1');
    const q1 = publishedQs.find((q) => q.concept_id === 'MED-sc-1' && q.item_id !== q0.item_id) ?? q0;
    const q2 = publishedQs.find((q) => q.concept_id === 'SUR-sc-1');
    assert.ok(q0 && q1 && q2, 'Expected released questions for MED-sc-1 and SUR-sc-1');

    // 1. Seed a scheduled answer on q0 and check traps.anki_export_items() returns schedule metadata.
    await call(student, 'traps.answer($1::uuid, $2::uuid, $3::int[], $4, $5, $6::uuid)', [
      q0.item_id,
      q0.version_id,
      [0],
      'sure',
      'practice',
      crypto.randomUUID(),
    ]);
    await db.query(
      `update traps.item_schedule
       set interval_days = 14, due_on = traps.today() + 14, reps = 6, lapses = 1
       where student_id = $1 and item_id = $2`,
      [student, q0.item_id],
    );
    const exported = await call(student, 'traps.anki_export_items($1::text[], null, null, 200)', [['wrong', 'confident_miss']]);
    const expQ0 = exported.find((c) => c.itemId === q0.item_id);
    assert.ok(expQ0, 'Expected q0 in anki_export_items');
    assert.equal(expQ0.intervalDays, 14);
    assert.equal(expQ0.reps, 6);
    assert.equal(expQ0.lapses, 1);
    assert.ok(typeof expQ0.dueOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(expQ0.dueOn));
    assert.ok(typeof expQ0.lastAt === 'string' && expQ0.lastAt.length > 0);

    // 2. Give q1 a brand-new Recall schedule (now) and q2 an old Recall schedule (100 days ago).
    await db.query(
      `insert into traps.item_schedule (student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
       values
         ($1, $2, $3, 5, traps.today() + 5, 2, 0, now()),
         ($1, $4, $5, 2, traps.today() - 90, 1, 0, now() - interval '100 days')`,
      [student, q1.item_id, q1.concept_id, q2.item_id, q2.concept_id],
    );
    // Give q1 an existing personal note that must not be overwritten.
    await call(student, 'traps.save_question_note($1::uuid, $2)', [q1.item_id, 'Keep my existing Recall note']);

    // 3. Import into an Anki GT with >60 entries across sequential chunks (75 rows total).
    const today = (await db.query('select traps.today()::text as d')).rows[0].d;
    const ankiGt = await call(student, 'traps.log_gt($1, $2, $3::date, null, null, null, $4::uuid)', [
      'Anki',
      'Large Cloze Deck',
      today,
      crypto.randomUUID(),
    ]);

    const firstChunk = [
      {
        conceptId: q1.concept_id,
        notListedSubject: null,
        questionNo: null,
        keyDisputed: false,
        requestKey: crypto.randomUUID(),
        backText: 'Imported note should not overwrite q1 existing note',
        reviewMeta: {intervalDays: 30, reps: 8, lapses: 2, due: 30},
      },
      {
        conceptId: q2.concept_id,
        notListedSubject: null,
        questionNo: null,
        keyDisputed: false,
        requestKey: crypto.randomUUID(),
        backText: 'Imported card-back note for q2',
        reviewMeta: {intervalDays: 400, reps: 10, lapses: 1, due: 400}, // > 180 -> must clamp to 180
      },
      ...Array.from({length: 58}, () => ({
        conceptId: null,
        notListedSubject: 'Medicine',
        questionNo: null,
        keyDisputed: false,
        requestKey: crypto.randomUUID(),
        backText: 'Extra Anki card back',
      })),
    ];
    const res1 = await call(student, 'traps.add_entries_batch($1::uuid, $2::jsonb)', [
      ankiGt,
      JSON.stringify(firstChunk),
    ]);
    assert.equal(res1.length, 60);
    assert.ok(res1.every((r) => r.ok));

    const secondChunk = Array.from({length: 15}, () => ({
      conceptId: null,
      notListedSubject: 'Medicine',
      questionNo: null,
      keyDisputed: false,
      requestKey: crypto.randomUUID(),
      backText: 'Chunk 2 note',
    }));
    const res2 = await call(student, 'traps.add_entries_batch($1::uuid, $2::jsonb)', [
      ankiGt,
      JSON.stringify(secondChunk),
    ]);
    assert.equal(res2.length, 15);
    assert.ok(res2.every((r) => r.ok), 'Anki GT must allow >60 entries across sequential chunks');

    // Verify backText stored on traps.entries.note and seeded into traps.question_notes without overwriting q1.
    const entryNotes = (await db.query('select count(*)::int as n from traps.entries where gt_id = $1 and note is not null', [ankiGt])).rows[0].n;
    assert.equal(entryNotes, 75);
    const q1Note = (await db.query('select note from traps.question_notes where student_id = $1 and item_id = $2', [student, q1.item_id])).rows[0]?.note;
    assert.equal(q1Note, 'Keep my existing Recall note');
    const q2Note = (await db.query('select note from traps.question_notes where student_id = $1 and item_id = $2', [student, q2.item_id])).rows[0]?.note;
    assert.equal(q2Note, 'Imported card-back note for q2');

    // Verify q1's more recent Recall schedule was NOT overwritten, while q2's old schedule WAS updated & clamped to 180.
    const q1Sched = (await db.query('select interval_days, reps, lapses from traps.item_schedule where student_id = $1 and item_id = $2', [student, q1.item_id])).rows[0];
    assert.deepEqual(q1Sched, {interval_days: 5, reps: 2, lapses: 0});
    const q2Sched = (await db.query('select interval_days, reps, lapses from traps.item_schedule where student_id = $1 and item_id = $2', [student, q2.item_id])).rows[0];
    assert.deepEqual(q2Sched, {interval_days: 180, reps: 10, lapses: 1});

    // 4. Non-Anki GT must still enforce the 60-entry ceiling!
    const marrowGt = await call(student, 'traps.log_gt($1, $2, $3::date, null, null, null, $4::uuid)', [
      'Marrow',
      'GT 1',
      today,
      crypto.randomUUID(),
    ]);
    const sixtyNonAnki = Array.from({length: 60}, () => ({
      conceptId: null,
      notListedSubject: 'Medicine',
      questionNo: null,
      keyDisputed: false,
      requestKey: crypto.randomUUID(),
    }));
    const nonAnkiRes1 = await call(student, 'traps.add_entries_batch($1::uuid, $2::jsonb)', [
      marrowGt,
      JSON.stringify(sixtyNonAnki),
    ]);
    assert.ok(nonAnkiRes1.every((r) => r.ok));
    const nonAnkiRes2 = await call(student, 'traps.add_entries_batch($1::uuid, $2::jsonb)', [
      marrowGt,
      JSON.stringify([{conceptId: null, notListedSubject: 'Medicine', questionNo: null, keyDisputed: false, requestKey: crypto.randomUUID()}]),
    ]);
    assert.equal(nonAnkiRes2[0].ok, false);
    assert.equal(nonAnkiRes2[0].error, 'too many entries for this GT');
  });
});
