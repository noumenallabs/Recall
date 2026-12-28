import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {readdir, readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  MOCK_PRACTICE_SCOPES,
  MOCK_REVIEW_FILTERS,
  MOCK_SCOPE_TITLES,
  buildMockPracticeHref,
  buildMockReviewQuery,
  formatMockPracticeTitle,
  parseMockPracticeScope,
  parseMockReviewFilter,

  parseMockSectionParam,
  resolveReviewPracticeAction,
} from '../lib/mock-practice-scope.ts';

const INVALID = {code: '22023'};
const WRONG_STATE = {code: '55000'};

test('parseMockPracticeScope normalizes valid scopes and defaults to sure_wrong', () => {
  for (const scope of MOCK_PRACTICE_SCOPES) {
    assert.equal(parseMockPracticeScope(scope), scope);
    assert.equal(parseMockPracticeScope(`  ${scope.toUpperCase()}  `), scope);
  }
  assert.equal(parseMockPracticeScope(undefined), 'sure_wrong');
  assert.equal(parseMockPracticeScope(null), 'sure_wrong');
  assert.equal(parseMockPracticeScope(''), 'sure_wrong');
  assert.equal(parseMockPracticeScope('unknown_scope'), 'sure_wrong');
});

test('MOCK_SCOPE_TITLES preserves sure_wrong heading and defines headings for every scope', () => {
  assert.equal(MOCK_SCOPE_TITLES.sure_wrong, 'Confident misses from your mock');
  assert.equal(MOCK_SCOPE_TITLES.wrong, 'Wrong answers from your mock');
  assert.equal(MOCK_SCOPE_TITLES.marked, 'Marked questions from your mock');
  assert.equal(MOCK_SCOPE_TITLES.wrong_or_skipped, 'Wrong & skipped questions from your mock');
  assert.equal(MOCK_SCOPE_TITLES.changed, 'Changed answers from your mock');
  for (const scope of MOCK_PRACTICE_SCOPES) {
    assert.ok(MOCK_SCOPE_TITLES[scope].length > 0, `missing heading for ${scope}`);
  }
});

test('parseMockReviewFilter and review URL helpers validate filters and preserve round-trip links', () => {
  const sid = '00000000-0000-4000-8000-000000000001';
  for (const filter of MOCK_REVIEW_FILTERS) {
    assert.equal(parseMockReviewFilter(filter), filter);
    assert.equal(parseMockReviewFilter(`  ${filter.toUpperCase()}  `), filter);
  }
  assert.equal(parseMockReviewFilter(undefined), 'all');
  assert.equal(parseMockReviewFilter(null), 'all');
  assert.equal(parseMockReviewFilter(''), 'all');
  assert.equal(parseMockReviewFilter('bogus_filter'), 'all');

  // 'all' stays out of both links; other filters survive the trip to practice and back.
  assert.equal(buildMockPracticeHref({sessionId: sid, scope: 'needs_review', filter: 'all'}), `/practice?mock=${sid}&scope=needs_review&from=review`);
  assert.equal(buildMockReviewQuery({filter: 'all'}), '');
  for (const filter of ['slow', 'changed']) {
    assert.equal(
      buildMockPracticeHref({sessionId: sid, scope: filter, filter}),
      `/practice?mock=${sid}&scope=${filter}&from=review&filter=${filter}`,
    );
    assert.equal(buildMockReviewQuery({filter}), `filter=${filter}`);
  }
});

test('resolveReviewPracticeAction syncs label, count, helper, and scope across all filter chips', () => {
  const counts = {
    all: 50,
    wrong: 18,
    skipped: 6,
    marked: 9,
    correct: 26,
    sureMisses: 0,
    slow: 7,
    rushedWrong: 4,
    needsReview: 25,
    changed: 5,
  };

  const allAction = resolveReviewPracticeAction('all', counts);
  assert.equal(allAction?.scope, 'needs_review');
  assert.equal(allAction?.count, 25);
  assert.equal(allAction?.label, 'Practise 25 questions to review');

  const wrongAction = resolveReviewPracticeAction('wrong', counts);
  assert.equal(wrongAction?.scope, 'wrong');
  assert.equal(wrongAction?.count, 18);
  assert.equal(wrongAction?.label, 'Practise 18 wrong questions');
  assert.equal(wrongAction?.helper, 'Drills all 18 wrong questions from this mock in blind practice mode');

  const skippedAction = resolveReviewPracticeAction('skipped', counts);
  assert.equal(skippedAction?.scope, 'skipped');
  assert.equal(skippedAction?.label, 'Practise 6 skipped questions');

  const markedAction = resolveReviewPracticeAction('marked', counts);
  assert.equal(markedAction?.scope, 'marked');
  assert.equal(markedAction?.label, 'Practise 9 marked questions');

  const correctAction = resolveReviewPracticeAction('correct', counts);
  assert.equal(correctAction?.scope, 'correct');
  assert.equal(correctAction?.label, 'Practise 26 correct questions');

  const slowAction = resolveReviewPracticeAction('slow', counts);
  assert.equal(slowAction?.scope, 'slow');
  assert.equal(slowAction?.label, 'Practise 7 slow questions');

  const rushedAction = resolveReviewPracticeAction('rushed_wrong', counts);
  assert.equal(rushedAction?.scope, 'rushed_wrong');
  assert.equal(rushedAction?.label, 'Practise 4 rushed wrong questions');

  const changedAction = resolveReviewPracticeAction('changed', counts);
  assert.equal(changedAction?.scope, 'changed');
  assert.equal(changedAction?.count, 5);
  assert.equal(changedAction?.label, 'Practise 5 changed questions');
  assert.equal(changedAction?.helper, 'Drills all 5 changed questions from this mock in blind practice mode');

  // Singular wording
  const oneWrong = resolveReviewPracticeAction('wrong', {...counts, wrong: 1});
  assert.equal(oneWrong?.label, 'Practise 1 wrong question');
  assert.equal(oneWrong?.helper, 'Drills 1 wrong question from this mock in blind practice mode');

  const oneChanged = resolveReviewPracticeAction('changed', {...counts, changed: 1});
  assert.equal(oneChanged?.label, 'Practise 1 changed question');
  assert.equal(oneChanged?.helper, 'Drills 1 changed question from this mock in blind practice mode');

  // 100% score with 0 marked hides CTA on All, while empty filter chips hide CTA
  const perfect = {
    all: 10,
    wrong: 0,
    skipped: 0,
    marked: 0,
    correct: 10,
    sureMisses: 0,
    slow: 0,
    rushedWrong: 0,
    needsReview: 0,
    changed: 0,
  };
  assert.equal(resolveReviewPracticeAction('all', perfect), null);
  assert.equal(resolveReviewPracticeAction('wrong', perfect), null);
  assert.equal(resolveReviewPracticeAction('skipped', perfect), null);
  assert.equal(resolveReviewPracticeAction('marked', perfect), null);
  assert.equal(resolveReviewPracticeAction('slow', perfect), null);
  assert.equal(resolveReviewPracticeAction('rushed_wrong', perfect), null);
  assert.equal(resolveReviewPracticeAction('changed', perfect), null);
  assert.equal(resolveReviewPracticeAction('correct', perfect)?.scope, 'correct');
});

test('resolveReviewPracticeAction and helpers support subject and section scoping', () => {
  const counts = {
    all: 24,
    wrong: 9,
    skipped: 2,
    marked: 3,
    correct: 13,
    sureMisses: 4,
    slow: 5,
    rushedWrong: 1,
    needsReview: 12,
  };

  const subjWrong = resolveReviewPracticeAction('wrong', counts, {subject: 'Pharmacology'});
  assert.equal(subjWrong?.scope, 'wrong');
  assert.equal(subjWrong?.label, 'Practise 9 wrong Pharmacology questions');
  assert.equal(
    subjWrong?.helper,
    'Drills all 9 wrong Pharmacology questions from this mock in blind practice mode',
  );

  const subjOne = resolveReviewPracticeAction('rushed_wrong', counts, {subject: 'Pharmacology'});
  assert.equal(subjOne?.label, 'Practise 1 rushed wrong Pharmacology question');
  assert.equal(
    subjOne?.helper,
    'Drills 1 rushed wrong Pharmacology question from this mock in blind practice mode',
  );

  const secOnly = resolveReviewPracticeAction('all', counts, {sectionIndex: 3});
  assert.equal(secOnly?.scope, 'needs_review');
  assert.equal(secOnly?.label, 'Practise 12 Section 4 questions to review');
  assert.equal(
    secOnly?.helper,
    'Drills all 12 wrong, skipped, or marked Section 4 questions from this mock in blind practice mode',
  );

  const combined = resolveReviewPracticeAction('wrong', counts, {
    subject: 'Pharmacology',
    sectionIndex: 3,
  });
  assert.equal(combined?.label, 'Practise 9 wrong Pharmacology questions (Section 4)');
  assert.equal(
    combined?.helper,
    'Drills all 9 wrong Pharmacology questions in Section 4 from this mock in blind practice mode',
  );

  assert.equal(parseMockSectionParam('4'), 3);
  assert.equal(parseMockSectionParam('1'), 0);
  assert.equal(parseMockSectionParam('0'), null);
  assert.equal(parseMockSectionParam('-2'), null);
  assert.equal(parseMockSectionParam('abc'), null);

  assert.equal(formatMockPracticeTitle('wrong'), 'Wrong answers from your mock');
  assert.equal(
    formatMockPracticeTitle('wrong', {subject: 'Pharmacology'}),
    'Wrong answers from your mock · Pharmacology',
  );
  assert.equal(
    formatMockPracticeTitle('wrong', {sectionIndex: 3, subject: 'Pharmacology'}),
    'Wrong answers from your mock · Section 4 · Pharmacology',
  );

  assert.equal(
    buildMockReviewQuery({filter: 'wrong', sectionIndex: 3, subject: 'Pharmacology', q: 160}),
    'filter=wrong&section=4&subject=Pharmacology&q=160',
  );
  assert.equal(buildMockReviewQuery({filter: 'all', sectionIndex: null, subject: null}), '');

  assert.equal(
    buildMockPracticeHref({
      sessionId: '00000000-0000-4000-8000-000000000001',
      scope: 'wrong',
      filter: 'wrong',
      sectionIndex: 3,
      subject: 'Pharmacology',
    }),
    '/practice?mock=00000000-0000-4000-8000-000000000001&scope=wrong&from=review&filter=wrong&section=4&subject=Pharmacology',
  );
});

test('MockReviewClient, MockReviewPage, ServerMockFlow, and practice page wire filter-synced drill sets', () => {
  const reviewPage = readFileSync(new URL('../app/(student)/mock/review/[session]/page.tsx', import.meta.url), 'utf8');
  assert.match(reviewPage, /parseMockReviewFilter\(sp\.filter\)/);
  assert.match(reviewPage, /<MockReviewClient sessionId=\{session\} items=\{items\} initialFilter=\{initialFilter\} \/>/);

  const review = readFileSync(new URL('../components/student/MockReviewClient.tsx', import.meta.url), 'utf8');
  assert.match(review, /initialFilter\s*=\s*'all'/);
  assert.match(review, /history\.replaceState/);
  assert.match(review, /resolveReviewPracticeAction\(filter, counts, \{subject, sectionIndex: section\}\)/);
  assert.match(review, /buildMockPracticeHref\(\{/);
  assert.match(review, /visible\.length > 0 \? resolveReviewPracticeAction\(filter, counts, \{subject, sectionIndex: section\}\) : null/);

  const result = readFileSync(new URL('../components/student/MockScoreReport.tsx', import.meta.url), 'utf8');
  assert.match(result, /href=\{`\/practice\?mock=\$\{result\.sessionId\}&scope=wrong`\}/);
  assert.match(result, /href=\{`\/practice\?mock=\$\{result\.sessionId\}&scope=wrong_or_skipped`\}/);
  assert.match(result, /href=\{`\/practice\?mock=\$\{result\.sessionId\}&scope=sure_wrong`\}/);

  const practice = readFileSync(new URL('../app/(student)/practice/page.tsx', import.meta.url), 'utf8');
  assert.match(practice, /parseMockPracticeScope\(params\.scope\)/);
  assert.match(practice, /mockMissesSet\(fromMock, 200, mockScope, mockSubject, mockSectionIndex\)/);
  assert.match(practice, /formatMockPracticeTitle\(mockScope, \{subject: mockSubject, sectionIndex: mockSectionIndex\}\)/);
  assert.match(practice, /params\.from === 'review'/);
  assert.match(practice, /reviewReturnQuery/);
});

test('traps.mock_misses_set supports all 10 scopes, pacing thresholds, 200-item limit, and withdrawals', async (t) => {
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
  const call = async (who, expr, args = [], role = 'recall_web') => (await as(who, role, `select ${expr} as r`, args)).rows[0].r;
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
  const other = await newId('student');

  const concepts = [
    {conceptId: 'MED-scope-1', subject: 'Medicine', title: 'Medicine Scope 1', aliases: []},
    {conceptId: 'PHR-scope-1', subject: 'Pharmacology', title: 'Pharmacology Scope 1', aliases: []},
  ];
  const entries = [
    ...concepts.map((c) => ({
      kind: 'note',
      tier: 'C',
      body: {itemId: `N-${c.conceptId}`, conceptId: c.conceptId, title: c.title, core: 'Core.', trap: 'Trap.', anchors: []},
    })),
    ...Array.from({length: 80}, (_, i) => ({
      kind: 'question',
      tier: 'C',
      body: {
        itemId: `Q-scope-${i + 1}`,
        conceptId: concepts[i % 2].conceptId,
        title: `Scope Q ${i + 1}`,
        stem: `Clinical vignette for scope question ${i + 1}.`,
        options: [0, 1, 2, 3].map((opt) => ({text: `Option ${opt}`, rationale: `Rationale ${opt}`})),
        answerIndex: 1,
        anchors: [],
      },
    })),
  ];

  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify(concepts)]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['scope-fixture', JSON.stringify(entries)]);
  const versions = (await db.query('select version_id from gate.draft_packet_entries')).rows.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2]) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Reviewed']);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [versions]);

  // Start a NEET-PG custom block with 8 questions so we can verify every scope & 63s threshold.
  const neetMock = await call(student, 'traps.start_mock($1, $2::jsonb)', [
    'neet-pg',
    JSON.stringify({subjects: null, sources: ['all'], difficulty: 'any', count: 8, durationMinutes: 15}),
  ]);
  assert.equal(neetMock.items.length, 8);

  // Unsubmitted mock is refused for any scope.
  await assert.rejects(call(student, 'traps.mock_misses_set($1::uuid, $2, $3)', [neetMock.sessionId, 200, 'wrong']), WRONG_STATE);

  // Answer pattern (key is always index 1):
  // 0: Sure wrong, 15s, switched 1->0 (right_to_wrong -> changed, rushed_wrong, sure_wrong, wrong, wrong_or_skipped, needs_review)
  // 1: Unsure wrong, 70s, switched 0->2 (wrong_to_wrong -> changed, slow for NEET-PG >63s, wrong, wrong_or_skipped, needs_review)
  // 2: Guess wrong, 30s, marked, kept initial [3] (unchanged, wrong, marked, wrong_or_skipped, needs_review)
  // 3: Skipped with empty answer, 58s, had initial [0] then cleared (skipped, wrong_or_skipped, needs_review; NOT changed because final is empty; NOT slow for NEET-PG <=63s)
  // 4: Correct, 64s, marked, switched 0->1 (wrong_to_right -> changed, correct, marked, slow, needs_review; NOT in wrong_or_skipped)
  // 5: Correct, 12s, kept initial [1] (correct; NOT changed; NOT rushed_wrong because correct)
  // 6: Unvisited (no mock_answers row -> skipped, wrong_or_skipped, needs_review)
  // 7: Wrong, 40s, switched 1->0 (will be withdrawn after submit to test traps.published filtering across wrong, wrong_or_skipped, and changed)
  await call(student, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [
    neetMock.sessionId,
    JSON.stringify([
      {itemIndex: 0, selectedIndices: [0], initialSelectedIndices: [1], changeCount: 1, confidence: 'sure', marked: false, visited: true, elapsedMs: 15000},
      {itemIndex: 1, selectedIndices: [2], initialSelectedIndices: [0], changeCount: 1, confidence: 'unsure', marked: false, visited: true, elapsedMs: 70000},
      {itemIndex: 2, selectedIndices: [3], initialSelectedIndices: [3], changeCount: 0, confidence: 'guess', marked: true, visited: true, elapsedMs: 30000},
      {itemIndex: 3, selectedIndices: [], initialSelectedIndices: [0], changeCount: 0, confidence: null, marked: false, visited: true, elapsedMs: 58000},
      {itemIndex: 4, selectedIndices: [1], initialSelectedIndices: [0], changeCount: 1, confidence: 'sure', marked: true, visited: true, elapsedMs: 64000},
      {itemIndex: 5, selectedIndices: [1], initialSelectedIndices: [1], changeCount: 0, confidence: 'sure', marked: false, visited: true, elapsedMs: 12000},
      {itemIndex: 7, selectedIndices: [0], initialSelectedIndices: [1], changeCount: 1, confidence: 'unsure', marked: false, visited: true, elapsedMs: 40000},
    ]),
  ]);
  await call(student, 'traps.submit_mock($1::uuid)', [neetMock.sessionId]);

  // Withdraw item 7 by deleting its published row (simulating withdrawal after mock submission).
  const withdrawnItemId = neetMock.items[7].itemId;
  await db.query('delete from traps.published where item_id = $1::uuid', [withdrawnItemId]);

  const ids = (rows) => rows.map((r) => r.itemId);
  const itemAt = (idx) => neetMock.items[idx].itemId;

  // Backward-compatible 2-arg call defaults to sure_wrong.
  const defaultSet = await call(student, 'traps.mock_misses_set($1::uuid, $2)', [neetMock.sessionId, 20]);
  assert.deepEqual(ids(defaultSet), [itemAt(0)]);

  // Explicit scopes (item 7 excluded as withdrawn).
  assert.deepEqual(ids(await call(student, 'traps.mock_misses_set($1::uuid, $2, $3)', [neetMock.sessionId, 200, 'sure_wrong'])), [itemAt(0)]);
  assert.deepEqual(ids(await call(student, 'traps.mock_misses_set($1::uuid, $2, $3)', [neetMock.sessionId, 200, 'wrong'])), [itemAt(0), itemAt(1), itemAt(2)]);
  assert.deepEqual(ids(await call(student, 'traps.mock_misses_set($1::uuid, $2, $3)', [neetMock.sessionId, 200, 'skipped'])), [itemAt(3), itemAt(6)]);
  assert.deepEqual(ids(await call(student, 'traps.mock_misses_set($1::uuid, $2, $3)', [neetMock.sessionId, 200, 'marked'])), [itemAt(2), itemAt(4)]);
  assert.deepEqual(ids(await call(student, 'traps.mock_misses_set($1::uuid, $2, $3)', [neetMock.sessionId, 200, 'slow'])), [itemAt(1), itemAt(4)]);
  assert.deepEqual(ids(await call(student, 'traps.mock_misses_set($1::uuid, $2, $3)', [neetMock.sessionId, 200, 'rushed_wrong'])), [itemAt(0)]);
  assert.deepEqual(ids(await call(student, 'traps.mock_misses_set($1::uuid, $2, $3)', [neetMock.sessionId, 200, 'needs_review'])), [itemAt(0), itemAt(1), itemAt(2), itemAt(3), itemAt(4), itemAt(6)]);
  // wrong_or_skipped excludes marked correct item 4 and withdrawn item 7.
  assert.deepEqual(ids(await call(student, 'traps.mock_misses_set($1::uuid, $2, $3)', [neetMock.sessionId, 200, 'wrong_or_skipped'])), [itemAt(0), itemAt(1), itemAt(2), itemAt(3), itemAt(6)]);
  assert.deepEqual(ids(await call(student, 'traps.mock_misses_set($1::uuid, $2, $3)', [neetMock.sessionId, 200, 'correct'])), [itemAt(4), itemAt(5)]);
  // changed includes right_to_wrong (0), wrong_to_wrong (1), wrong_to_right (4), excluding unchanged (2, 5), skipped-after-pick (3), unvisited (6), and withdrawn (7).
  assert.deepEqual(ids(await call(student, 'traps.mock_misses_set($1::uuid, $2, $3)', [neetMock.sessionId, 200, 'changed'])), [itemAt(0), itemAt(1), itemAt(4)]);

  // Invalid scope and cross-student access are refused.
  await assert.rejects(call(student, 'traps.mock_misses_set($1::uuid, $2, $3)', [neetMock.sessionId, 200, 'bogus']), INVALID);
  await assert.rejects(call(other, 'traps.mock_misses_set($1::uuid, $2, $3)', [neetMock.sessionId, 200, 'wrong']), WRONG_STATE);

  // INI-CET uses 54s threshold (so 58s is slow on INI-CET even though it was on pace for NEET-PG)
  // and returns >50 wrong items (75 wrong items) without truncating at 20 or 50.
  const inicetMock = await call(student, 'traps.start_mock($1, $2::jsonb)', [
    'ini-cet',
    JSON.stringify({subjects: null, sources: ['all'], difficulty: 'any', count: 75, durationMinutes: 90}),
  ]);
  assert.equal(inicetMock.items.length, 75);

  const bulkAnswers = inicetMock.items.map((_, idx) => ({
    itemIndex: idx,
    selectedIndices: [0],
    confidence: 'unsure',
    marked: false,
    visited: true,
    elapsedMs: idx === 0 ? 58000 : 30000,
  }));
  await call(student, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [inicetMock.sessionId, JSON.stringify(bulkAnswers)]);
  await call(student, 'traps.submit_mock($1::uuid)', [inicetMock.sessionId]);

  const all75Wrong = await call(student, 'traps.mock_misses_set($1::uuid, $2, $3)', [inicetMock.sessionId, 200, 'wrong']);
  assert.equal(all75Wrong.length, 75);

  const inicetSlow = await call(student, 'traps.mock_misses_set($1::uuid, $2, $3)', [inicetMock.sessionId, 200, 'slow']);
  assert.deepEqual(ids(inicetSlow), [inicetMock.items[0].itemId]);

  // Zero Sure misses and zero changed answers on this mock -> empty sets while wrong returns all 75.
  const zeroSure = await call(student, 'traps.mock_misses_set($1::uuid, $2, $3)', [inicetMock.sessionId, 200, 'sure_wrong']);
  assert.equal(zeroSure.length, 0);
  const zeroChanged = await call(student, 'traps.mock_misses_set($1::uuid, $2, $3)', [inicetMock.sessionId, 200, 'changed']);
  assert.equal(zeroChanged.length, 0);

  // Subject and section filtering on traps.mock_misses_set (case-insensitive subject + section_index).
  const reviewRows = await call(student, 'traps.mock_review($1::uuid)', [neetMock.sessionId]);
  const wrongBySubject = (subj) =>
    reviewRows
      .filter((r) => r.outcome === 'wrong' && r.subject === subj && r.itemId !== withdrawnItemId)
      .sort((a, b) => a.itemIndex - b.itemIndex)
      .map((r) => r.itemId);

  const medWrong = await call(student, 'traps.mock_misses_set($1::uuid, $2, $3, $4, $5)', [
    neetMock.sessionId,
    200,
    'wrong',
    'Medicine',
    null,
  ]);
  assert.deepEqual(ids(medWrong), wrongBySubject('Medicine'));

  const pharmWrongLower = await call(student, 'traps.mock_misses_set($1::uuid, $2, $3, $4, $5)', [
    neetMock.sessionId,
    200,
    'wrong',
    '  pharmacology  ',
    null,
  ]);
  assert.deepEqual(ids(pharmWrongLower), wrongBySubject('Pharmacology'));

  // Split neetMock into two sections (0: items 0..3, 1: items 4..7) to test section_index filtering.
  await db.query(
    `update traps.mock_sessions
     set sections = $2::jsonb
     where id = $1::uuid`,
    [
      neetMock.sessionId,
      JSON.stringify([
        {index: 0, label: 'Section 1', startIndex: 0, endIndex: 4, durationSeconds: 450},
        {index: 1, label: 'Section 2', startIndex: 4, endIndex: 8, durationSeconds: 450},
      ]),
    ],
  );

  const sec0NeedsReview = await call(student, 'traps.mock_misses_set($1::uuid, $2, $3, $4, $5)', [
    neetMock.sessionId,
    200,
    'needs_review',
    null,
    0,
  ]);
  assert.deepEqual(ids(sec0NeedsReview), [itemAt(0), itemAt(1), itemAt(2), itemAt(3)]);

  const sec1NeedsReview = await call(student, 'traps.mock_misses_set($1::uuid, $2, $3, $4, $5)', [
    neetMock.sessionId,
    200,
    'needs_review',
    null,
    1,
  ]);
  assert.deepEqual(ids(sec1NeedsReview), [itemAt(4), itemAt(6)]);

  // Combined subject + section filter.
  const sec0Med = await call(student, 'traps.mock_misses_set($1::uuid, $2, $3, $4, $5)', [
    neetMock.sessionId,
    200,
    'wrong',
    'Medicine',
    0,
  ]);
  assert.deepEqual(
    ids(sec0Med),
    reviewRows
      .filter((r) => r.outcome === 'wrong' && r.subject === 'Medicine' && r.itemIndex < 4)
      .sort((a, b) => a.itemIndex - b.itemIndex)
      .map((r) => r.itemId),
  );

  // Negative section index is rejected.
  await assert.rejects(
    call(student, 'traps.mock_misses_set($1::uuid, $2, $3, $4, $5)', [neetMock.sessionId, 200, 'wrong', null, -1]),
    INVALID,
  );
});
