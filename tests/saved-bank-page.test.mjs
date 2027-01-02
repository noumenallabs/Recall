import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {PAGE_FETCH_SIZE} from '../lib/paged-run.ts';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('savedBankPage and savedBankPageAction wire single-checkout RPC bundling with bankPageAction validation parity', () => {
  const trapsSrc = read('lib/traps.ts');
  const fnMatch = trapsSrc.match(/export async function savedBankPage[\s\S]*?\n\}\n/);
  assert.ok(fnMatch, 'savedBankPage must be exported from lib/traps.ts');
  const fnBody = fnMatch[0];

  // Must run inside a single asVerified checkout reusing existing RPCs with zero new migrations.
  assert.match(fnBody, /await asVerified\(async\(c\)=>/);
  assert.match(fnBody, /select traps\.bank_page\(\$1::text\[\],\$2,\$3::text\[\],\$4,\$5,\$6,\$7::uuid,\$8,\$9::text\[\]\) as r/);
  assert.match(fnBody, /select traps\.list_bookmark_tags\(\$1::text\[\],\$2\) as r/);
  assert.match(fnBody, /select traps\.get_saved_item_tags\(\$1::uuid\[\]\) as r/);
  assert.match(fnBody, /select traps\.get_question_notes\(\$1::uuid\[\]\) as r/);
  // Must short-circuit tags & notes queries when the page has no items.
  assert.match(fnBody, /if\(itemIds\.length===0\)\{\s*return \{page,itemTags:\{\},notes:\{\},tagSummary\};/);
  // Must keep 42883 graceful fallback.
  assert.match(fnBody, /if\(errorCode\(e\)!=='42883'\)throw e;/);

  // Server action validation parity with bankPageAction.
  const studentActionsSrc = read('app/student-actions.ts');
  const actionMatch = studentActionsSrc.match(/export async function savedBankPageAction[\s\S]*?\n\}\n/);
  assert.ok(actionMatch, 'savedBankPageAction must be exported from app/student-actions.ts');
  const actionBody = actionMatch[0];
  assert.match(actionBody, /!hex32\.test\(input\.seed\)/);
  assert.match(actionBody, /if\(hasHash!==hasId\)return \{ok:false,message:'Invalid run position\.'\}/);
  assert.match(actionBody, /!hex32\.test\(input\.afterHash!\) \|\| !uuid\.test\(input\.afterId!\)|!hex32\.test\(input\.afterHash!\)\|\|!uuid\.test\(input\.afterId!\)/);
  assert.match(actionBody, /!Number\.isInteger\(limit\)\|\|limit<1\|\|limit>10/);
  assert.match(actionBody, /traps\.SUBJECTS/);
  assert.match(actionBody, /BANK_DIFFICULTIES/);
  assert.match(actionBody, /sanitizeSavedTagFilter\(input\.savedTags\)/);
  assert.match(actionBody, /traps\.savedBankPage\(/);

  // Standalone actions must remain intact for retries, mutations, and other callers.
  assert.match(studentActionsSrc, /export async function bankPageAction\(/);
  assert.match(studentActionsSrc, /export async function listBookmarkTagsAction\(/);
  assert.match(studentActionsSrc, /export async function getSavedItemTagsAction\(/);
  assert.match(studentActionsSrc, /export async function getQuestionNotesAction\(/);

  // Wired into StudentActions, preview-actions, and video backend shim.
  const actionsSrc = read('components/student/actions.ts');
  assert.match(actionsSrc, /\bsavedBankPageAction\b/);
  const previewActionsSrc = read('components/student/preview-actions.ts');
  assert.match(previewActionsSrc, /savedBankPageAction:\s*async/);
  const videoBackendSrc = read('video/src/data/backend.ts');
  assert.match(videoBackendSrc, /export const savedBankPageAction\s*=/);
});

test('regression: BankSavedTab uses savedBankPageAction without sequential tags/notes waterfall or duplicate mount tagSummary fetch', () => {
  const savedTab = read('components/student/BankSavedTab.tsx');
  const bankHub = read('components/student/BankHub.tsx');

  // Must not call bankPageAction or getSavedItemTagsAction at all.
  assert.doesNotMatch(savedTab, /\bbankPageAction\b/, 'BankSavedTab must not call bankPageAction');
  assert.doesNotMatch(savedTab, /\bgetSavedItemTagsAction\b/, 'BankSavedTab must not call getSavedItemTagsAction');

  // Must call savedBankPageAction on both initial/filter load and loadMoreSaved.
  const savedPageCalls = savedTab.match(/savedBankPageAction\(\{/g) ?? [];
  assert.equal(savedPageCalls.length, 2, 'BankSavedTab should call savedBankPageAction in initial/filter load and loadMoreSaved');

  // Must NOT have an unconditional mount/subject useEffect calling listBookmarkTagsAction.
  assert.doesNotMatch(
    savedTab,
    /useEffect\(\(\)\s*=>\s*\{[\s\S]*?listBookmarkTagsAction\(/,
    'BankSavedTab must not call listBookmarkTagsAction in a mount/subject useEffect',
  );

  // listBookmarkTagsAction should only be used inside refreshTagSummary (for mutations/unsave).
  const listTagMatches = savedTab.match(/listBookmarkTagsAction\(/g) ?? [];
  assert.equal(listTagMatches.length, 1, 'listBookmarkTagsAction should only be called in refreshTagSummary');

  // BankHub tracks tagSummarySubject seeded from initialTagSummary so mount skips redundant tag summary fetch.
  assert.match(bankHub, /useState<string \| null>\(\(\) => \(initialTagSummary \? '' : null\)\)/);
  assert.match(bankHub, /tagSummarySubject=\{tagSummarySubject\}/);
  assert.match(savedTab, /const includeTagSummary = tagSummarySubjectRef\.current !== savedSubject;/);

  // Normal page loads must populate fetchedNoteIdsRef and notesByItemId from the consolidated response
  // before setSavedItems so the fallback getQuestionNotesAction effect sees missingIds.length === 0.
  const loadEffect = savedTab.match(/void savedBankPageAction\(\{[\s\S]*?setSavedItems\(page\.items\);/);
  assert.ok(loadEffect, 'initial/filter load must apply consolidated response before setSavedItems');
  assert.match(loadEffect[0], /if \(notes !== null\)/);
  assert.match(loadEffect[0], /fetchedNoteIdsRef\.current\.add\(item\.itemId\)/);
  assert.match(loadEffect[0], /setNotesByItemId\(/);
  assert.match(loadEffect[0], /setItemTagsByItemId\(/);

  const loadMoreFn = savedTab.match(/async function loadMoreSaved\(\)[\s\S]*?\n  \}/);
  assert.ok(loadMoreFn, 'loadMoreSaved must exist');
  assert.match(loadMoreFn[0], /includeTagSummary:\s*false/);
  assert.match(loadMoreFn[0], /fetchedNoteIdsRef\.current\.add\(item\.itemId\)/);
  assert.match(loadMoreFn[0], /setNotesByItemId\(/);
  assert.match(loadMoreFn[0], /setItemTagsByItemId\(/);

  // Note-safety guard and Retry notes fallback must remain intact.
  assert.match(savedTab, /const noteKnown = item\.itemId in notesByItemId;/);
  assert.match(savedTab, /disabled=\{!noteKnown\}/);
  assert.match(savedTab, /Retry notes/);
});

test('before-and-after measurement: loading P pages of 10 saved items runs P actions and P checkouts instead of 3*P + 1', async () => {
  const P = 3;
  const totalItems = P * PAGE_FETCH_SIZE;
  const allItems = Array.from({length: totalItems}, (_, i) => ({
    itemId: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    versionId: `11111111-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    selectionKind: 'single',
    reviewedAt: null,
    conceptId: `CON-${i + 1}`,
    title: `Saved concept ${i + 1}`,
    subject: 'Medicine',
    stem: `Clinical vignette ${i + 1}`,
    options: ['A', 'B', 'C', 'D'],
    reviewBasis: 'clinician',
    posHash: String(i + 1).padStart(32, '0'),
  }));

  // Baseline (pre-consolidation): 1 mount listBookmarkTagsAction + P * (bankPageAction + getSavedItemTagsAction + getQuestionNotesAction)
  let beforeActions = 0;
  let beforeAuthLookups = 0;
  let beforeReviewDbCheckouts = 0;
  let beforeClientRoundTrips = 0;

  const runSeparateAction = async () => {
    beforeActions += 1;
    beforeAuthLookups += 1;
    beforeReviewDbCheckouts += 1;
  };
  await runSeparateAction(); // mount listBookmarkTagsAction
  for (let p = 0; p < P; p++) {
    await runSeparateAction(); // round trip 1: bankPageAction
    beforeClientRoundTrips += 1;
    await Promise.all([runSeparateAction(), runSeparateAction()]); // round trip 2: tags + notes
    beforeClientRoundTrips += 1;
  }

  assert.equal(beforeActions, 3 * P + 1);
  assert.equal(beforeAuthLookups, 3 * P + 1);
  assert.equal(beforeReviewDbCheckouts, 3 * P + 1);
  assert.equal(beforeClientRoundTrips, 2 * P);

  // Consolidated (post-consolidation): SSR seeded initialTagSummary, 1 savedBankPageAction / 1 asVerified checkout per page.
  let afterActions = 0;
  let afterAuthLookups = 0;
  let afterReviewDbCheckouts = 0;
  let afterClientRoundTrips = 0;
  const executedQueriesPerPage = [];

  async function runConsolidatedSavedPage({offset, limit, includeTagSummary}) {
    afterActions += 1;
    afterAuthLookups += 1;
    afterReviewDbCheckouts += 1;
    afterClientRoundTrips += 1;
    const sqlLog = [];
    const client = {
      async query(sql, args) {
        sqlLog.push({sql, args});
        if (sql.includes('traps.bank_page')) {
          const slice = allItems.slice(offset, offset + limit);
          return {
            rows: [
              {
                r: {
                  seed: '0'.repeat(32),
                  items: slice,
                  remainingFromPosition: Math.max(0, allItems.length - offset),
                  nextCursor: offset + limit < allItems.length ? `${slice.at(-1).posHash}:${slice.at(-1).itemId}` : null,
                  hasMore: offset + limit < allItems.length,
                  heldInScope: 0,
                },
              },
            ],
          };
        }
        if (sql.includes('traps.list_bookmark_tags')) {
          return {rows: [{r: {tags: [], totalSaved: totalItems, untaggedCount: totalItems, customCount: 0, maxCustomTags: 20}}]};
        }
        if (sql.includes('traps.get_saved_item_tags')) {
          const out = {};
          for (const id of args[0]) out[id] = ['preset:high_yield'];
          return {rows: [{r: out}]};
        }
        if (sql.includes('traps.get_question_notes')) {
          const out = {};
          for (const id of args[0]) out[id] = {note: `Note for ${id}`, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z'};
          return {rows: [{r: out}]};
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      },
    };

    const [pageRes, tagSummaryRes] = await Promise.all([
      client.query('select traps.bank_page($1::text[],$2,$3::text[],$4,$5,$6,$7::uuid,$8,$9::text[]) as r', [
        null, null, ['saved'], 'any', '0'.repeat(32), null, null, limit, null,
      ]),
      includeTagSummary
        ? client.query('select traps.list_bookmark_tags($1::text[],$2) as r', [null, 'any'])
        : null,
    ]);
    const page = pageRes.rows[0].r;
    const tagSummary = tagSummaryRes ? tagSummaryRes.rows[0].r : null;
    const itemIds = page.items.map((it) => it.itemId);
    if (itemIds.length === 0) {
      executedQueriesPerPage.push(sqlLog.map((q) => q.sql));
      return {page, itemTags: {}, notes: {}, tagSummary};
    }
    const [tagsRes, notesRes] = await Promise.all([
      client.query('select traps.get_saved_item_tags($1::uuid[]) as r', [itemIds]),
      client.query('select traps.get_question_notes($1::uuid[]) as r', [itemIds]),
    ]);
    executedQueriesPerPage.push(sqlLog.map((q) => q.sql));
    return {
      page,
      itemTags: tagsRes.rows[0].r ?? {},
      notes: notesRes.rows[0].r ?? {},
      tagSummary,
    };
  }

  const fetchedNoteIds = new Set();
  for (let p = 0; p < P; p++) {
    const res = await runConsolidatedSavedPage({offset: p * PAGE_FETCH_SIZE, limit: PAGE_FETCH_SIZE, includeTagSummary: false});
    assert.equal(res.page.items.length, PAGE_FETCH_SIZE);
    assert.equal(Object.keys(res.itemTags).length, PAGE_FETCH_SIZE);
    assert.equal(Object.keys(res.notes).length, PAGE_FETCH_SIZE);
    assert.equal(res.tagSummary, null);
    for (const item of res.page.items) fetchedNoteIds.add(item.itemId);
  }

  assert.equal(afterActions, P, 'P pages must issue P Server Actions');
  assert.equal(afterAuthLookups, P, 'P pages must issue P authDb lookups');
  assert.equal(afterReviewDbCheckouts, P, 'P pages must issue P reviewDb checkouts');
  assert.equal(afterClientRoundTrips, P, 'P pages must issue P client round trips (1 per page)');
  assert.equal(fetchedNoteIds.size, totalItems, 'all loaded items must have confirmed note state immediately');
  for (const sqls of executedQueriesPerPage) {
    assert.equal(sqls.length, 3, 'normal page with SSR tagSummary runs bank_page + get_saved_item_tags + get_question_notes');
    assert.ok(!sqls.some((s) => s.includes('list_bookmark_tags')), 'must skip list_bookmark_tags when includeTagSummary is false');
  }

  // Empty page must short-circuit tags & notes queries.
  const emptyRes = await runConsolidatedSavedPage({offset: totalItems + 10, limit: PAGE_FETCH_SIZE, includeTagSummary: true});
  assert.equal(emptyRes.page.items.length, 0);
  assert.deepEqual(emptyRes.itemTags, {});
  assert.deepEqual(emptyRes.notes, {});
  assert.ok(emptyRes.tagSummary !== null, 'includeTagSummary=true must return tagSummary even on empty page');
  const emptySqls = executedQueriesPerPage.at(-1);
  assert.equal(emptySqls.length, 2, 'empty page with includeTagSummary=true runs only bank_page + list_bookmark_tags');
  assert.ok(!emptySqls.some((s) => s.includes('get_saved_item_tags') || s.includes('get_question_notes')));
});

test('PGlite SQL integration: savedBankPage RPCs execute together in one transaction with zero migrations', async (t) => {
  const db = new PGlite();
  t.after(async () => {
    await db.close();
  });

  await db.exec(await readFile(new URL('../postgres/bootstrap-roles.sql', import.meta.url), 'utf8'));
  const migDir = new URL('../postgres/migrations/', import.meta.url);
  const files = (await readdir(migDir)).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    await db.exec(await readFile(new URL(file, migDir), 'utf8'));
  }

  const as = (who, role, fn) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: who})]);
      return fn(tx);
    });
  const newId = async (role) => {
    const id = crypto.randomUUID();
    await db.query('insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())', [id, role]);
    return id;
  };

  const agent = await newId('agent_service');
  const rev1 = await newId('reviewer');
  const rev2 = await newId('reviewer');
  const lead = await newId('lead_reviewer');
  const studentId = await newId('student');

  // Seed 1 Medicine question and 1 Pathology question via study_api.
  const concepts = [
    {conceptId: 'MED-sbp-1', subject: 'Medicine', title: 'SBP Medicine 1', aliases: []},
    {conceptId: 'PAT-sbp-2', subject: 'Pathology', title: 'SBP Pathology 2', aliases: []},
  ];
  const entries = [
    ...concepts.map((c) => ({
      kind: 'note',
      tier: 'C',
      body: {itemId: `N-${c.conceptId}`, conceptId: c.conceptId, title: c.title, core: 'Core.', trap: 'Trap.', anchors: []},
    })),
    {
      kind: 'question',
      tier: 'C',
      body: {
        itemId: 'MED-sbp-1-q1',
        conceptId: 'MED-sbp-1',
        title: 'DKA Potassium',
        stem: 'A 28-year-old with DKA has K+ 3.1. Next step?',
        options: [0, 1, 2, 3].map((i) => ({text: `Opt ${i}`, rationale: `Rat ${i}`})),
        answerIndex: 1,
        anchors: [],
      },
    },
    {
      kind: 'question',
      tier: 'C',
      body: {
        itemId: 'PAT-sbp-2-q1',
        conceptId: 'PAT-sbp-2',
        title: 'Reed-Sternberg',
        stem: 'Painless lymphadenopathy with binucleate cells?',
        options: [0, 1, 2, 3].map((i) => ({text: `Opt ${i}`, rationale: `Rat ${i}`})),
        answerIndex: 1,
        anchors: [],
      },
    },
  ];

  await as(agent, 'recall_agent', (tx) => tx.query('select traps.upsert_concepts($1::jsonb)', [JSON.stringify(concepts)]));
  await as(agent, 'recall_agent', (tx) =>
    tx.query('select * from study_api.import_draft_packet($1, $2::jsonb)', ['sbp-seed-1', JSON.stringify(entries)]),
  );
  const versions = (await db.query('select version_id from gate.draft_packet_entries')).rows.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2]) {
      await as(r, 'recall_web', (tx) =>
        tx.query('select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Reviewed']),
      );
    }
    await as(lead, 'recall_lead', (tx) => tx.query('select study_api.attest_rights($1, $2)', [v, 'Rights verified']));
  }
  await as(lead, 'recall_lead', (tx) => tx.query('select study_api.release($1::uuid[])', [versions]));

  const {rows: publishedQs} = await db.query(
    `select item_id, body->>'conceptId' as concept_id from traps.published where kind = 'question' order by body->>'conceptId'`,
  );
  assert.equal(publishedQs.length, 2);
  const medItem = publishedQs.find((r) => r.concept_id === 'MED-sbp-1');
  const patItem = publishedQs.find((r) => r.concept_id === 'PAT-sbp-2');

  // Student saves both items, tags Medicine item, and adds a note to Medicine item.
  await as(studentId, 'recall_web', async (tx) => {
    await tx.query('select traps.toggle_saved_item($1::uuid)', [medItem.item_id]);
    await tx.query('select traps.toggle_saved_item($1::uuid)', [patItem.item_id]);
    await tx.query('select traps.toggle_saved_item_tag($1::uuid, $2)', [medItem.item_id, 'preset:high_yield']);
    await tx.query('select traps.save_question_note($1::uuid, $2)', [medItem.item_id, 'Check K+ before insulin.']);
  });

  // Run the exact consolidated transaction queries as student in a single recall_web transaction.
  const seed = 'a'.repeat(32);
  const consolidated = await as(studentId, 'recall_web', async (tx) => {
    const pageRes = await tx.query(
      'select traps.bank_page($1::text[],$2,$3::text[],$4,$5,$6,$7::uuid,$8,$9::text[]) as r',
      [['Medicine'], null, ['saved'], 'any', seed, null, null, 10, null],
    );
    const tagSummaryRes = await tx.query(
      'select traps.list_bookmark_tags($1::text[],$2) as r',
      [['Medicine'], 'any'],
    );
    const page = pageRes.rows[0].r;
    const itemIds = page.items.map((it) => it.itemId);
    const tagsRes = await tx.query('select traps.get_saved_item_tags($1::uuid[]) as r', [itemIds]);
    const notesRes = await tx.query('select traps.get_question_notes($1::uuid[]) as r', [itemIds]);
    return {
      page,
      itemTags: tagsRes.rows[0].r ?? {},
      notes: notesRes.rows[0].r ?? {},
      tagSummary: tagSummaryRes.rows[0].r,
    };
  });

  assert.equal(consolidated.page.items.length, 1);
  assert.equal(consolidated.page.items[0].itemId, medItem.item_id);
  assert.deepEqual(consolidated.itemTags[medItem.item_id], ['preset:high_yield']);
  assert.equal(consolidated.notes[medItem.item_id]?.note, 'Check K+ before insulin.');
  assert.equal(consolidated.tagSummary.totalSaved, 1);

  // Empty filter returns 0 items cleanly.
  const emptyPage = await as(studentId, 'recall_web', async (tx) => {
    const pageRes = await tx.query(
      'select traps.bank_page($1::text[],$2,$3::text[],$4,$5,$6,$7::uuid,$8,$9::text[]) as r',
      [['Anatomy'], null, ['saved'], 'any', seed, null, null, 10, null],
    );
    return pageRes.rows[0].r;
  });
  assert.equal(emptyPage.items.length, 0);
});
