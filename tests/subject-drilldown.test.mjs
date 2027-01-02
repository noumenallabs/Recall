import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  conceptPracticeHref,
  MAX_INLINE_CONCEPTS,
  parsePracticeOrigin,
  practiceHref,
  rankWeakConcepts,
  resolveSubjectPracticeAction,
  subjectConceptMapHref,
  subjectConfidentMissesHref,
  subjectFixMistakesHref,
} from '../lib/bank-links.ts';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('rankWeakConcepts sorts by highest wrong count, then lowest accuracy, then title', () => {
  const concepts = [
    {conceptId: 'PHR-opioid', title: 'Opioid receptor subtypes', total: 6, answered: 6, correct: 3, wrong: 3},
    {conceptId: 'PHR-unseen', title: 'Aminoglycoside toxicity', total: 5, answered: 0, correct: 0, wrong: 0},
    {conceptId: 'PHR-beta', title: 'Beta-lactam resistance mechanisms', total: 6, answered: 6, correct: 2, wrong: 4},
    {conceptId: 'PHR-perfect', title: 'NSAIDs COX selectivity', total: 4, answered: 4, correct: 4, wrong: 0},
    {conceptId: 'PHR-cholin', title: 'Autonomic cholinergic agonists', total: 5, answered: 5, correct: 1, wrong: 4},
    {conceptId: 'PHR-antiarr', title: 'Antiarrhythmic Vaughan Williams classes', total: 5, answered: 5, correct: 2, wrong: 3},
  ];

  const ranked = rankWeakConcepts(concepts);
  assert.deepEqual(
    ranked.map((c) => c.conceptId),
    ['PHR-cholin', 'PHR-beta', 'PHR-antiarr', 'PHR-opioid', 'PHR-perfect', 'PHR-unseen'],
  );
  // Original array is not mutated
  assert.equal(concepts[0].conceptId, 'PHR-opioid');
  assert.equal(MAX_INLINE_CONCEPTS, 8);
});

test('drilldown link helpers build canonical practice and bank URLs', () => {
  assert.equal(
    conceptPracticeHref('Pharmacology', {conceptId: 'PHR-cholin', total: 5, answered: 5, correct: 1, wrong: 4}),
    '/bank/practice?subject=Pharmacology&concept=PHR-cholin&filter=wrong',
  );
  assert.equal(
    conceptPracticeHref('Pharmacology', {conceptId: 'PHR-unseen', total: 5, answered: 2, correct: 2, wrong: 0}),
    '/bank/practice?subject=Pharmacology&concept=PHR-unseen&filter=unseen',
  );
  assert.equal(
    conceptPracticeHref('Pharmacology', {conceptId: 'PHR-done', total: 4, answered: 4, correct: 4, wrong: 0}),
    '/bank/practice?subject=Pharmacology&concept=PHR-done&filter=all',
  );
  assert.equal(subjectFixMistakesHref('Obstetrics & Gynaecology'), '/bank/practice?subject=Obstetrics+%26+Gynaecology&filter=wrong');
  assert.equal(
    subjectFixMistakesHref('Obstetrics & Gynaecology', 'progress'),
    '/bank/practice?subject=Obstetrics+%26+Gynaecology&filter=wrong&from=progress',
  );
  assert.equal(
    conceptPracticeHref('Pharmacology', {conceptId: 'PHR-cholin', total: 5, answered: 5, correct: 1, wrong: 4}, 'progress'),
    '/bank/practice?subject=Pharmacology&concept=PHR-cholin&filter=wrong&from=progress',
  );
  assert.equal(
    practiceHref({subject: 'Medicine'}, 'unseen', 20, 'progress'),
    '/bank/practice?subject=Medicine&filter=unseen&size=20&from=progress',
  );
  assert.equal(
    practiceHref({subject: 'Medicine'}, 'unseen', 20),
    '/bank/practice?subject=Medicine&filter=unseen&size=20',
  );
  assert.equal(
    subjectConfidentMissesHref('Obstetrics & Gynaecology'),
    '/practice?queue=confident_misses&subject=Obstetrics%20%26%20Gynaecology',
  );
  assert.equal(subjectConceptMapHref('Obstetrics & Gynaecology'), '/bank/Obstetrics%20%26%20Gynaecology');
});

test('resolveSubjectPracticeAction adapts to wrong, unseen, all, and empty states with optional origin', () => {
  // Wrong answers exist -> Fix mistakes (N)
  assert.deepEqual(
    resolveSubjectPracticeAction(
      'Pharmacology',
      [
        {total: 5, answered: 5, wrong: 2},
        {total: 4, answered: 1, wrong: 1},
      ],
      'progress',
    ),
    {
      filter: 'wrong',
      count: 3,
      label: 'Fix mistakes (3)',
      href: '/bank/practice?subject=Pharmacology&filter=wrong&from=progress',
    },
  );

  // Zero wrong and unseen questions exist -> New questions (N)
  assert.deepEqual(
    resolveSubjectPracticeAction(
      'Anatomy',
      [
        {total: 5, answered: 5, wrong: 0},
        {total: 6, answered: 2, wrong: 0},
      ],
      'progress',
    ),
    {
      filter: 'unseen',
      count: 4,
      label: 'New questions (4)',
      href: '/bank/practice?subject=Anatomy&filter=unseen&from=progress',
    },
  );

  // Zero wrong and zero unseen -> Practise all (N)
  assert.deepEqual(
    resolveSubjectPracticeAction(
      'Biochemistry',
      [
        {total: 5, answered: 5, wrong: 0},
        {total: 3, answered: 3, wrong: 0},
      ],
      'progress',
    ),
    {
      filter: 'all',
      count: 8,
      label: 'Practise all (8)',
      href: '/bank/practice?subject=Biochemistry&filter=all&from=progress',
    },
  );

  // Omitting origin omits from=progress
  assert.deepEqual(
    resolveSubjectPracticeAction('Biochemistry', [{total: 5, answered: 2, wrong: 0}]),
    {
      filter: 'unseen',
      count: 3,
      label: 'New questions (3)',
      href: '/bank/practice?subject=Biochemistry&filter=unseen',
    },
  );

  // Empty concepts or zero total questions -> null
  assert.equal(resolveSubjectPracticeAction('Pathology', [], 'progress'), null);
  assert.equal(resolveSubjectPracticeAction('Pathology', [{total: 0, answered: 0, wrong: 0}], 'progress'), null);
});

test('parsePracticeOrigin strictly allowlists progress and rejects unknown or external values', () => {
  assert.equal(parsePracticeOrigin('progress'), 'progress');
  assert.equal(parsePracticeOrigin(undefined), null);
  assert.equal(parsePracticeOrigin(null), null);
  assert.equal(parsePracticeOrigin(''), null);
  assert.equal(parsePracticeOrigin('review'), null);
  assert.equal(parsePracticeOrigin('/progress'), null);
  assert.equal(parsePracticeOrigin('https://evil.example'), null);
  assert.equal(parsePracticeOrigin('//evil.example'), null);
});

test('Mark sheet drilldown preserves on-demand loading, ARIA disclosure attributes, and 44px targets', () => {
  // progressBundle must not eagerly load bank_concepts
  const trapsLib = src('lib/traps.ts');
  const bundleStart = trapsLib.indexOf('export async function progressBundle');
  const bundleEnd = trapsLib.indexOf('export type SettingsBundle', bundleStart);
  assert.ok(bundleStart > 0 && bundleEnd > bundleStart);
  assert.doesNotMatch(trapsLib.slice(bundleStart, bundleEnd), /bank_concepts|bankConcepts/);

  // Interactive triggers across all 4 Mark sheet subject surfaces
  const drilldown = src('components/student/SubjectDrilldown.tsx');
  assert.match(drilldown, /aria-expanded=\{isOpen\}/);
  assert.match(drilldown, /aria-controls=\{panelId\}/);
  assert.match(drilldown, /bankConceptsAction\(subject\)/);
  assert.match(drilldown, /import\('\.\/SubjectDrilldownDrawer'\)/);
  assert.match(drilldown, /<LazySubjectDrilldownDrawer/);

  const drawer = src('components/student/SubjectDrilldownDrawer.tsx');
  assert.match(drawer, /role="alert"/);
  assert.match(drawer, />[\s\n]*Retry[\s\n]*</);
  assert.match(drawer, /slice\(0,\s*MAX_INLINE_CONCEPTS\)/);
  assert.match(drawer, /resolveSubjectPracticeAction\(subject,\s*entry\.concepts,\s*'progress'\)/);
  assert.match(drawer, /conceptPracticeHref\(subject,\s*c,\s*'progress'\)/);
  assert.doesNotMatch(drawer, /subjectFixMistakesHref/);
  assert.match(drawer, /isLoading \?\s*\(\s*<Skeleton/);

  const bankPracticePage = src('app/(student)/bank/practice/page.tsx');
  assert.match(bankPracticePage, /parsePracticeOrigin\(one\(q\.from\)\)/);
  assert.match(bankPracticePage, /origin === 'progress' \? '\/progress' : subjectHref/);
  assert.match(bankPracticePage, /origin === 'progress' \? 'Back to Mark sheet'/);
  assert.match(bankPracticePage, /origin \?\? undefined/);

  const progressTabs = src('components/student/ProgressTabs.tsx');
  assert.match(progressTabs, /aria-expanded=\{isOpen\}/);
  assert.match(progressTabs, /aria-controls=\{panelId\}/);
  assert.match(progressTabs, /<LazySubjectDrilldownDrawer/);

  const coach = src('components/student/CalibrationCoach.tsx');
  assert.match(coach, /aria-expanded=\{isOpen\}/);
  assert.match(coach, /aria-controls=\{panelId\}/);
  assert.match(coach, /<LazySubjectDrilldownDrawer/);

  const practicePage = src('app/(student)/practice/page.tsx');
  assert.match(practicePage, /subject\?:\s*string/);
  assert.match(practicePage, /queueSet\(queue,\s*10,\s*subject\)/);
});

test('traps.queue_set filters confident_misses by subject and keeps no stale overload', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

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

  const concepts = [
    {conceptId: 'PHR-qset-1', subject: 'Pharmacology', title: 'Cholinergic agonists', aliases: []},
    {conceptId: 'PAT-qset-1', subject: 'Pathology', title: 'Amyloidosis', aliases: []},
  ];
  const mkQ = (itemId, conceptId) => ({
    kind: 'question',
    tier: 'C',
    body: {
      itemId,
      conceptId,
      title: `Q ${itemId}`,
      stem: `Clinical vignette for ${itemId}. What is the answer?`,
      options: [0, 1, 2, 3].map((i) => ({text: `Option ${i}`, rationale: `Rationale ${i}`})),
      answerIndex: 1,
      anchors: [],
    },
  });
  const entries = [
    ...concepts.map((c) => ({
      kind: 'note',
      tier: 'C',
      body: {itemId: `N-${c.conceptId}`, conceptId: c.conceptId, title: c.title, core: 'Core.', trap: 'Trap.', anchors: []},
    })),
    mkQ('PHR-qset-1-q1', 'PHR-qset-1'),
    mkQ('PHR-qset-1-q2', 'PHR-qset-1'),
    mkQ('PAT-qset-1-q1', 'PAT-qset-1'),
  ];

  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify(concepts)]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['qset-subject-fixture', JSON.stringify(entries)]);
  const packetEntries = (await db.query('select item_id, version_id from gate.draft_packet_entries')).rows;
  const versionByItem = new Map(packetEntries.map((r) => [r.item_id, r.version_id]));
  const versions = packetEntries.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2]) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Reviewed']);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [versions]);

  const qs = (await db.query("select item_id, concept_id from traps.published where kind = 'question' order by concept_id, item_id")).rows;
  for (const q of qs) {
    // Answer every question wrong with 'sure' confidence so all enter confident_misses
    await call(student, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)', [
      q.item_id,
      versionByItem.get(q.item_id),
      [0],
      'sure',
      'practice',
      null,
    ]);
  }

  // Unfiltered 2-arg call returns all 3 confident misses
  const all2 = await call(student, 'traps.queue_set($1,$2)', ['confident_misses', 10]);
  assert.equal(all2.length, 3);

  // Unfiltered 3-arg call with null returns all 3
  const all3 = await call(student, 'traps.queue_set($1,$2,$3)', ['confident_misses', 10, null]);
  assert.equal(all3.length, 3);

  // Filtered to Pharmacology returns only the 2 Pharmacology confident misses
  const pharm = await call(student, 'traps.queue_set($1,$2,$3)', ['confident_misses', 10, 'Pharmacology']);
  assert.equal(pharm.length, 2);
  assert.ok(pharm.every((item) => item.subject === 'Pharmacology'));

  // Filtered to Pathology returns only the 1 Pathology confident miss
  const path = await call(student, 'traps.queue_set($1,$2,$3)', ['confident_misses', 10, 'Pathology']);
  assert.equal(path.length, 1);
  assert.equal(path[0].subject, 'Pathology');

  // Filtered to a subject with no confident misses returns empty array
  const anat = await call(student, 'traps.queue_set($1,$2,$3)', ['confident_misses', 10, 'Anatomy']);
  assert.deepEqual(anat, []);

  // Only one traps.queue_set function exists (no stale overload)
  const overloads = (await db.query(
    `select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'traps' and p.proname = 'queue_set'`,
  )).rows[0].n;
  assert.equal(overloads, 1);
});
