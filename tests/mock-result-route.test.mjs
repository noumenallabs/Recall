import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {readdir, readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('/mock/result/[session] route, MockScoreReport, and navigation links are wired cleanly', () => {
  const traps = src('lib/traps.ts');
  assert.match(
    traps,
    /export const mockResult=\(sessionId:string\)=>optionalRpc<ServerMockResult>\('select traps\.mock_result\(\$1::uuid\) as r',\[sessionId\]\);/,
  );

  const resultPage = src('app/(student)/mock/result/[session]/page.tsx');
  assert.match(resultPage, /await requireStudent\(\);/);
  assert.match(resultPage, /if \(!UUID\.test\(session\)\) notFound\(\);/);
  assert.match(resultPage, /const result = await mockResult\(session\)\.catch\(\(\) => null\);/);
  assert.match(resultPage, /if \(result === null\) notFound\(\);/);
  assert.match(resultPage, /<MockScoreReport result=\{result\} \/>/);
  assert.doesNotMatch(resultPage, /\bmockReview\b/, '/mock/result/[session] must not fetch full mockReview items');

  const reviewPage = src('app/(student)/mock/review/[session]/page.tsx');
  assert.match(reviewPage, /href=\{`\/mock\/result\/\$\{session\}`\}/);
  assert.match(reviewPage, /Score report/);

  const flow = src('components/student/ServerMockFlow.tsx');
  assert.match(flow, /router\.push\(`\/mock\/result\/\$\{submitted\.sessionId\}`\)/);
  assert.doesNotMatch(flow, /useState<ServerMockResult \| null>/);
  assert.match(flow, /href=\{`\/mock\/result\/\$\{m\.sessionId\}`\}/);
  assert.match(flow, /href=\{`\/mock\/review\/\$\{m\.sessionId\}`\}/);

  const trapsView = src('components/student/TrapsView.tsx');
  assert.match(trapsView, /href=\{`\/mock\/result\/\$\{m\.sessionId\}`\}/);

  const bottomNav = src('components/ui/BottomNav.tsx');
  assert.match(bottomNav, /'\/mock\/result'/);
});

test('traps.mock_result returns persisted scorecard only for owner submitted mocks (PGlite)', async (t) => {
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

  const concepts = [{conceptId: 'MED-mr-1', subject: 'Medicine', title: 'Medicine MR 1', aliases: []}];
  const entries = [
    {
      kind: 'note',
      tier: 'C',
      body: {itemId: 'N-MED-mr-1', conceptId: 'MED-mr-1', title: 'Medicine MR 1', core: 'Core.', trap: 'Trap.', anchors: []},
    },
    ...[1, 2].map((n) => ({
      kind: 'question',
      tier: 'C',
      body: {
        itemId: `MED-mr-1-q${n}`,
        conceptId: 'MED-mr-1',
        title: `Q${n}`,
        stem: `Stem for Q${n}.`,
        options: [0, 1, 2, 3].map((i) => ({text: `Opt ${i}`, rationale: `Rat ${i}`})),
        answerIndex: 1,
        anchors: [],
      },
    })),
  ];

  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify(concepts)]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', [
    'mock-result-route-test',
    JSON.stringify(entries),
  ]);
  const versions = (await db.query('select version_id from gate.draft_packet_entries')).rows.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2]) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Reviewed']);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [versions]);

  // Start mock -> unsubmitted session must return null from traps.mock_result
  const started = await call(student, "traps.start_mock('neet-pg')");
  assert.ok(started?.sessionId);
  const beforeSubmit = await call(student, 'traps.mock_result($1::uuid)', [started.sessionId]);
  assert.equal(beforeSubmit, null, 'active unsubmitted mock must return null');

  // Nonexistent UUID must return null
  const missing = await call(student, 'traps.mock_result($1::uuid)', [crypto.randomUUID()]);
  assert.equal(missing, null, 'unknown session ID must return null');

  // Submit mock -> owner gets persisted scorecard, other student gets null
  const submitted = await call(student, 'traps.submit_mock($1::uuid)', [started.sessionId]);
  assert.ok(submitted?.sessionId === started.sessionId);

  const fetched = await call(student, 'traps.mock_result($1::uuid)', [started.sessionId]);
  assert.equal(fetched?.sessionId, started.sessionId);
  assert.equal(fetched?.score, submitted.score);
  assert.equal(fetched?.totalItems, submitted.totalItems);

  const otherFetched = await call(other, 'traps.mock_result($1::uuid)', [started.sessionId]);
  assert.equal(otherFetched, null, 'another student must receive null');
});
