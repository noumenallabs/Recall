import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const DENIED = {code: '42501'};
const INVALID = {code: '22023'};
const WRONG_STATE = {code: '55000'};
const CHECK = {code: '23514'};
const DUPLICATE = {code: '23505'};

const note = (itemId, conceptId, tier = 'C') => ({kind: 'note', tier, body: {itemId, conceptId, title: `Card ${itemId}`, core: `Core of ${itemId}.`, trap: `Trap of ${itemId}.`, anchors: []}});
const question = (itemId, conceptId, answerIndex, tier = 'C') => ({kind: 'question', tier, body: {
 itemId, conceptId, title: `Question ${itemId}`, stem: `Stem for ${itemId}?`,
 options: [0, 1, 2, 3].map(i => ({text: `Option ${i} of ${itemId}`, rationale: `Rationale ${i} of ${itemId}`})),
 answerIndex, anchors: []}});

const ENTRIES = [
 note('AI-N1', 'MED-ai'),
 question('AI-Q1', 'MED-ai', 2),
 question('AI-Q2', 'MED-ai', 1),
 question('AI-Q3', 'MED-ai', 0),
 question('AI-TA1', 'MED-ai', 3, 'A'),
 question('HM-Q1', 'MED-human', 1),
 question('HM-Q2', 'MED-human', 0),
 question('HM-Q3', 'MED-human', 2),
];

const CONCEPTS = [
 {conceptId: 'MED-ai', subject: 'Medicine', title: 'AI concept', aliases: []},
 {conceptId: 'MED-human', subject: 'Medicine', title: 'Human concept', aliases: []},
];

test('AI review gate: AI reviewers, admin release and reviewBasis', async t => {
 const db = new PGlite(); t.after(() => db.close());
 await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
 for (const file of (await readdir('postgres/migrations')).filter(f => f.endsWith('.sql')).sort()) {
  await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
 }
 const today = (await db.query('select current_date::text as d')).rows[0].d;

 // Runs one statement as an app role, with the JWT subject set to who.
 const as = (who, role, sql, args = []) => db.transaction(async tx => {
  await tx.exec(`set local role ${role}`);
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: who})]);
  return tx.query(sql, args);
 });
 const call = async (who, role, expr, args = []) => (await as(who, role, `select ${expr} as r`, args)).rows[0].r;

 // A member and its auth user row (readiness joins recall_auth."user").
 const member = async ({role, model = null, verified = true}) => {
  const id = crypto.randomUUID();
  await db.query('insert into recall_auth."user" (id, name, email) values ($1, $2, $3)', [id, role, `${id}@example.test`]);
  await db.query(
   'insert into gate.members (user_id, role, model, credential_verified_at) values ($1, $2, $3, $4::timestamptz)',
   [id, role, model, verified ? new Date().toISOString() : null]);
  return id;
 };

 const agent = await member({role: 'agent_service'});
 const rev1 = await member({role: 'reviewer'});
 const rev2 = await member({role: 'reviewer'});
 const lead = await member({role: 'lead_reviewer'});
 const admin = await member({role: 'admin'});
 const student = await member({role: 'student'});
 const aiA = await member({role: 'ai_reviewer', model: 'model-a'});
 const aiA2 = await member({role: 'ai_reviewer', model: 'model-a'});
 const aiB = await member({role: 'ai_reviewer', model: 'model-b'});
 const aiC = await member({role: 'ai_reviewer', model: 'model-c'});
 const aiUnverified = await member({role: 'ai_reviewer', model: 'model-z', verified: false});

 const versionIds = {};
 const itemIds = {};
 const status = async key => (await db.query(
  'select status, basis from gate.status where id = $1', [itemIds[key]])).rows[0];
 const aiReview = (who, key, decision, answer = null, rationale = 'AI rationale') => as(who, 'recall_agent',
  'select study_api.submit_ai_review($1, $2, $3, $4)', [versionIds[key], decision, rationale, answer]);
 const humanReview = (who, key, decision) => as(who, 'recall_web',
  'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [versionIds[key], decision, 'Human rationale']);
 const reviewRows = async key => (await db.query(
  'select model, decision, ai_answer from gate.reviews where version_id = $1 order by model nulls first', [versionIds[key]])).rows;

 await t.test('members: an ai_reviewer needs a model; no other role may carry one', async () => {
  await assert.rejects(db.query('insert into gate.members (user_id, role) values ($1, $2)', [crypto.randomUUID(), 'ai_reviewer']), CHECK);
  await assert.rejects(db.query('insert into gate.members (user_id, role, model) values ($1, $2, $3)', [crypto.randomUUID(), 'student', 'model-x']), CHECK);
  await assert.rejects(db.query('insert into gate.members (user_id, role, model) values ($1, $2, $3)', [crypto.randomUUID(), 'ai_reviewer', '   ']), CHECK);
 });

 await t.test('an unverified AI reviewer and a human reviewer are refused by the AI RPC', async () => {
  await assert.rejects(call(aiUnverified, 'recall_agent', 'study_api.submit_ai_review($1, $2, $3, $4)', [crypto.randomUUID(), 'approve', 'x', 0]), DENIED);
  await assert.rejects(call(rev1, 'recall_agent', 'study_api.submit_ai_review($1, $2, $3, $4)', [crypto.randomUUID(), 'approve', 'x', 0]), DENIED);
 });

 await t.test('the packet imports once through the agent, and the concepts are catalogued', async () => {
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)',
   ['ai-review-1', JSON.stringify(ENTRIES)]);
  const rows = (await db.query('select record_key, item_id, version_id from gate.draft_packet_entries')).rows;
  assert.equal(rows.length, ENTRIES.length);
  for (const r of rows) {
   itemIds[r.record_key] = r.item_id;
   versionIds[r.record_key] = r.version_id;
  }
  assert.equal(await call(agent, 'recall_agent', 'traps.upsert_concepts($1::jsonb)', [JSON.stringify(CONCEPTS)]), 2);
 });

 await t.test('question: an AI approval must match the key; answers must be in range', async () => {
  await assert.rejects(aiReview(aiA, 'AI-Q1', 'approve', 0), INVALID);
  await assert.rejects(aiReview(aiA, 'AI-Q1', 'approve', 9), INVALID);
  await assert.rejects(aiReview(aiA, 'AI-Q1', 'reject', null), INVALID);
  await assert.rejects(aiReview(aiA, 'AI-Q1', 'reject', -1), INVALID);
  await assert.rejects(aiReview(aiA, 'AI-Q1', 'maybe', 2), INVALID);
  await assert.rejects(aiReview(aiA, 'AI-Q1', 'approve', 2, '   '), INVALID);
  assert.deepEqual(await status('AI-Q1'), {status: 'in_review', basis: null});
  assert.equal((await reviewRows('AI-Q1')).length, 0);
 });

 await t.test('note: an AI review takes no answer', async () => {
  await assert.rejects(aiReview(aiA, 'AI-N1', 'approve', 0), INVALID);
  await assert.rejects(aiReview(aiA, 'AI-N1', 'reject', 1), INVALID);
  assert.equal((await reviewRows('AI-N1')).length, 0);
 });

 await t.test('one model is not enough, and a repeated model counts once', async () => {
  await aiReview(aiA, 'AI-Q1', 'approve', 2);
  assert.deepEqual(await status('AI-Q1'), {status: 'in_review', basis: null});

  await aiReview(aiA, 'AI-Q2', 'approve', 1);
  await aiReview(aiA2, 'AI-Q2', 'approve', 1);
  assert.deepEqual(await status('AI-Q2'), {status: 'in_review', basis: null});
  await assert.rejects(aiReview(aiA, 'AI-Q2', 'approve', 1), DUPLICATE);

  await aiReview(aiB, 'AI-Q1', 'approve', 2);
  assert.deepEqual(await status('AI-Q1'), {status: 'approved', basis: 'ai'});
  assert.deepEqual(await status('AI-Q2'), {status: 'in_review', basis: null});
 });

 await t.test('one AI rejection rejects the version, whatever approvals exist', async () => {
  await aiReview(aiA, 'AI-Q3', 'approve', 0);
  assert.deepEqual(await status('AI-Q3'), {status: 'in_review', basis: null});
  await aiReview(aiB, 'AI-Q3', 'reject', 3);
  assert.deepEqual(await status('AI-Q3'), {status: 'rejected', basis: null});
  assert.equal((await reviewRows('AI-Q3')).find(r => r.decision === 'reject').ai_answer, 3);
 });

 await t.test('tier A needs three distinct models', async () => {
  await aiReview(aiA, 'AI-TA1', 'approve', 3);
  await aiReview(aiB, 'AI-TA1', 'approve', 3);
  assert.deepEqual(await status('AI-TA1'), {status: 'in_review', basis: null});
  await aiReview(aiA2, 'AI-TA1', 'approve', 3);
  assert.deepEqual(await status('AI-TA1'), {status: 'in_review', basis: null});
  await aiReview(aiC, 'AI-TA1', 'approve', 3);
  assert.deepEqual(await status('AI-TA1'), {status: 'approved', basis: 'ai'});
 });

 await t.test('a note is approved by two distinct models with no answer', async () => {
  await aiReview(aiA, 'AI-N1', 'approve');
  await aiReview(aiA2, 'AI-N1', 'approve');
  assert.deepEqual(await status('AI-N1'), {status: 'in_review', basis: null});
  await aiReview(aiB, 'AI-N1', 'approve');
  assert.deepEqual(await status('AI-N1'), {status: 'approved', basis: 'ai'});
 });

 await t.test('the human path is unchanged: two human approvals give clinician basis', async () => {
  await humanReview(rev1, 'HM-Q1', 'approve');
  assert.deepEqual(await status('HM-Q1'), {status: 'in_review', basis: null});
  await humanReview(rev2, 'HM-Q1', 'approve');
  assert.deepEqual(await status('HM-Q1'), {status: 'approved', basis: 'clinician'});
 });

 await t.test('AI rows do not count toward human approvals: one human and one AI stay in review', async () => {
  await humanReview(rev1, 'HM-Q2', 'approve');
  await aiReview(aiA, 'HM-Q2', 'approve', 0);
  assert.deepEqual(await status('HM-Q2'), {status: 'in_review', basis: null});
  assert.equal((await db.query(
   "select count(*)::int n from gate.reviews where version_id = $1 and model is null and decision = 'approve'",
   [versionIds['HM-Q2']])).rows[0].n, 1);
 });

 await t.test('two distinct AI models approve a tier C question; a repeated model does not; humans are then closed', async () => {
  await aiReview(aiA, 'HM-Q3', 'approve', 2);
  await aiReview(aiA2, 'HM-Q3', 'approve', 2);
  assert.deepEqual(await status('HM-Q3'), {status: 'in_review', basis: null});
  await aiReview(aiB, 'HM-Q3', 'approve', 2);
  assert.deepEqual(await status('HM-Q3'), {status: 'approved', basis: 'ai'});
  // Once approved, a version takes no further reviews, human or AI. This is the existing rule.
  await assert.rejects(humanReview(rev1, 'HM-Q3', 'approve'), WRONG_STATE);
  await assert.rejects(aiReview(aiC, 'HM-Q3', 'approve', 2), WRONG_STATE);
 });

 await t.test('attest and release: the student and an AI reviewer are refused, the admin may do both', async () => {
  const approved = ['AI-Q1', 'AI-N1', 'AI-TA1', 'HM-Q1', 'HM-Q3'];
  const rights = 'Synthetic rights evidence for fixture';
  await assert.rejects(as(student, 'recall_lead', 'select study_api.attest_rights($1, $2)', [versionIds['AI-Q1'], rights]), DENIED);
  await assert.rejects(as(aiA, 'recall_lead', 'select study_api.attest_rights($1, $2)', [versionIds['AI-Q1'], rights]), DENIED);
  // The attest function refuses versions that are not approved.
  await assert.rejects(as(admin, 'recall_lead', 'select study_api.attest_rights($1, $2)', [versionIds['AI-Q2'], rights]), WRONG_STATE);
  for (const key of approved) {
   await as(admin, 'recall_lead', 'select study_api.attest_rights($1, $2)', [versionIds[key], rights]);
  }
  const ids = approved.map(k => versionIds[k]);
  await assert.rejects(as(student, 'recall_lead', 'select study_api.release($1::uuid[])', [ids]), DENIED);
  await as(admin, 'recall_lead', 'select study_api.release($1::uuid[])', [ids]);
  const readiness = (await as(admin, 'recall_web', 'select * from study_api.release_readiness()')).rows[0];
  assert.equal(readiness.released, approved.length);
  await assert.rejects(as(student, 'recall_web', 'select * from study_api.release_readiness()'), DENIED);
 });

 await t.test('released AI-approved items are published to students', async () => {
  const published = (await as(student, 'recall_student', 'select item_id from study_api.published()')).rows.map(x => x.item_id);
  for (const key of ['AI-Q1', 'AI-N1', 'AI-TA1', 'HM-Q1', 'HM-Q3']) assert.ok(published.includes(itemIds[key]), key);
  assert.equal(published.includes(itemIds['AI-Q2']), false);
 });

 await t.test('quarantine: only a verified lead or admin may, and a quarantined item leaves the published set', async () => {
  await assert.rejects(as(student, 'recall_lead', 'select study_api.quarantine($1)', [itemIds['HM-Q3']]), DENIED);
  await as(admin, 'recall_lead', 'select study_api.quarantine($1)', [itemIds['HM-Q3']]);
  assert.equal((await status('HM-Q3')).status, 'quarantined');
  const published = (await as(student, 'recall_student', 'select item_id from study_api.published()')).rows.map(x => x.item_id);
  assert.equal(published.includes(itemIds['HM-Q3']), false);
 });

 await t.test('traps: next_card and hunt report the reviewBasis of each question', async () => {
  const s1 = await member({role: 'student'});
  const s2 = await member({role: 'student'});
  const gt = await call(s1, 'recall_web', 'traps.log_gt($1, $2, $3::date, null, $4, $5)', ['NEET PG portal', 'GT', today, 100, 0]);
  await call(s1, 'recall_web', 'traps.add_entry($1::uuid, $2, $3, $4, $5)', [gt, 'MED-ai', null, null, false]);

  const card = await call(s1, 'recall_web', 'traps.next_card()');
  assert.equal(card.conceptId, 'MED-ai');
  assert.equal(card.reviewBasis, 'ai');

  const expected = {[itemIds['AI-Q1']]: 'ai', [itemIds['AI-TA1']]: 'ai', [itemIds['HM-Q1']]: 'clinician'};
  const hunted = await call(s2, 'recall_web', 'traps.hunt($1, 10)', ['Medicine']);
  assert.ok(hunted.length >= 1);
  for (const q of hunted) {
   assert.ok(Object.hasOwn(q, 'reviewBasis'), q.itemId);
   assert.equal(q.reviewBasis, expected[q.itemId], q.itemId);
  }
 });
});

test('AI review queue: verified AI reviewers only; reviewed and approved items leave the queue', async t => {
 const db = new PGlite(); t.after(() => db.close());
 await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
 for (const file of (await readdir('postgres/migrations')).filter(f => f.endsWith('.sql')).sort()) {
  await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
 }
 const as = (who, role, sql, args = []) => db.transaction(async tx => {
  await tx.exec(`set local role ${role}`);
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: who})]);
  return tx.query(sql, args);
 });
 const member = async ({role, model = null, verified = true}) => {
  const id = crypto.randomUUID();
  await db.query('insert into recall_auth."user" (id, name, email) values ($1, $2, $3)', [id, role, `${id}@example.test`]);
  await db.query(
   'insert into gate.members (user_id, role, model, credential_verified_at) values ($1, $2, $3, $4::timestamptz)',
   [id, role, model, verified ? new Date().toISOString() : null]);
  return id;
 };
 const agent = await member({role: 'agent_service'});
 const reviewer = await member({role: 'reviewer'});
 const student = await member({role: 'student'});
 const aiA = await member({role: 'ai_reviewer', model: 'model-a'});
 const aiB = await member({role: 'ai_reviewer', model: 'model-b'});
 const aiC = await member({role: 'ai_reviewer', model: 'model-c'});
 const aiUnverified = await member({role: 'ai_reviewer', model: 'model-z', verified: false});

 const entries = [
  {kind: 'note', tier: 'C', body: {itemId: 'Q-N1', conceptId: 'MED-queue', title: 'Card Q-N1', core: 'Core.', trap: 'Trap.', anchors: []}},
  ...[['Q-1', 1], ['Q-2', 0], ['Q-3', 2]].map(([id, answerIndex]) => ({kind: 'question', tier: 'C', body: {
   itemId: id, conceptId: 'MED-queue', title: `Question ${id}`, stem: `Stem for ${id}?`,
   options: [0, 1, 2, 3].map(i => ({text: `Option ${i} of ${id}`, rationale: `Rationale ${i} of ${id}`})),
   answerIndex, anchors: []}})),
 ];
 await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['ai-queue-1', JSON.stringify(entries)]);
 const rows = (await db.query('select record_key, item_id, version_id from gate.draft_packet_entries')).rows;
 const itemIds = Object.fromEntries(rows.map(r => [r.record_key, r.item_id]));
 const versionIds = Object.fromEntries(rows.map(r => [r.record_key, r.version_id]));
 const queue = async who => (await as(who, 'recall_agent', 'select item_id from study_api.ai_review_queue($1)', [100])).rows.map(r => r.item_id);
 const all = Object.values(itemIds).sort();
 const submit = (who, key, decision, answer) => as(who, 'recall_agent', 'select study_api.submit_ai_review($1, $2, $3, $4)',
  [versionIds[key], decision, 'Queue test rationale', answer]);

 await t.test('an unverified AI reviewer, a human reviewer and a student are refused', async () => {
  for (const who of [aiUnverified, reviewer, student]) {
   await assert.rejects(as(who, 'recall_agent', 'select * from study_api.ai_review_queue($1)', [10]), DENIED);
  }
 });

 await t.test('the queue lists every in-review item, with its kind, tier and body', async () => {
  const rowsA = (await as(aiA, 'recall_agent', 'select * from study_api.ai_review_queue($1)', [100])).rows;
  assert.deepEqual(rowsA.map(r => r.item_id).sort(), all);
  const q1 = rowsA.find(r => r.item_id === itemIds['Q-1']);
  assert.equal(q1.version_id, versionIds['Q-1']);
  assert.equal(q1.kind, 'question');
  assert.equal(q1.tier, 'C');
  assert.equal(q1.body.stem, 'Stem for Q-1?');
 });

 await t.test('an item this reviewer has reviewed drops out of its queue but stays in another reviewer\'s', async () => {
  await submit(aiA, 'Q-3', 'approve', 2);
  assert.equal((await queue(aiA)).includes(itemIds['Q-3']), false);
  assert.equal((await queue(aiB)).includes(itemIds['Q-3']), true);
  assert.equal((await status('Q-3')).status, 'in_review');
 });

 await t.test('an approved item leaves every reviewer\'s queue', async () => {
  await submit(aiA, 'Q-1', 'approve', 1);
  await submit(aiB, 'Q-1', 'approve', 1);
  assert.deepEqual(await status('Q-1'), {status: 'approved', basis: 'ai'});
  for (const who of [aiA, aiB, aiC]) assert.equal((await queue(who)).includes(itemIds['Q-1']), false);
 });

 await t.test('the limit is clamped: zero or negative reads as one, large values are capped', async () => {
  assert.equal((await as(aiC, 'recall_agent', 'select * from study_api.ai_review_queue($1)', [0])).rows.length, 1);
  assert.equal((await as(aiC, 'recall_agent', 'select * from study_api.ai_review_queue($1)', [-5])).rows.length, 1);
  assert.equal((await as(aiC, 'recall_agent', 'select * from study_api.ai_review_queue($1)', [1000000])).rows.length, 3);
  assert.equal((await as(aiC, 'recall_agent', 'select * from study_api.ai_review_queue($1)', [2])).rows.length, 2);
 });

 async function status(key) {
  return (await db.query('select status, basis from gate.status where id = $1', [itemIds[key]])).rows[0];
 }
});
