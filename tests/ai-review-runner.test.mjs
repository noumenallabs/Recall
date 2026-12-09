import Anthropic from '@anthropic-ai/sdk';
import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
 SYSTEM_BLIND, SYSTEM_VERIFY_QUESTION, SYSTEM_VERIFY_NOTE,
 buildBlindPrompt, buildVerifyPrompt, decide, summarise, parseMessage, evaluate, parseArgs, runReview, SCHEMAS,
} from '../ops/ai-review.mjs';

const CHECK = {code: '23514'};

// ---- fixtures -------------------------------------------------------------

const QUESTION_A = {kind: 'question', tier: 'C', body: {
 itemId: 'Q-A', conceptId: 'MED-run', title: 'Question Q-A', stem: 'Stem for Q-A?',
 options: [0, 1, 2, 3].map(i => ({text: `Option ${i} of Q-A`, rationale: `SECRET RATIONALE ${i} of Q-A`})),
 answerIndex: 1, anchors: []}};
const QUESTION_B = {kind: 'question', tier: 'C', body: {
 itemId: 'Q-B', conceptId: 'MED-run', title: 'Question Q-B', stem: 'Stem for Q-B?',
 options: [0, 1, 2, 3].map(i => ({text: `Option ${i} of Q-B`, rationale: `SECRET RATIONALE ${i} of Q-B`})),
 answerIndex: 2, anchors: []}};
const NOTE_1 = {kind: 'note', tier: 'C', body: {
 itemId: 'N-1', conceptId: 'MED-run', title: 'Card N-1', core: 'Core statement of N-1.', trap: 'Trap statement of N-1.', anchors: []}};
const ENTRIES = [NOTE_1, QUESTION_A, QUESTION_B];

// Answers per item key. The fake client matches the key by the stem or card title in the prompt.
// Fields: blind (answer index), keyOk, rationaleOk, well, factual, trap, refuse ('blind' | 'verify').
const judge = spec => (kind, text) => {
 const key = Object.keys(spec).find(k => text.includes(`Stem for ${k}?`) || text.includes(`Title: Card ${k}\n`));
 const s = spec[key];
 if (!s) throw new Error(`no spec for prompt (${kind})`);
 if (s.throws === kind) throw new Error('simulated transport failure');
 const stop = s.refuse === 'blind' && kind === 'blind' || s.refuse === 'verify' && kind !== 'blind' ? 'refusal' : 'end_turn';
 if (kind === 'blind') return {stop, obj: {answer_index: s.blind, well_formed: s.well ?? true, issues: ''}};
 if (kind === 'verify-q') return {stop, obj: {key_correct: s.keyOk ?? true, rationale_correct: s.rationaleOk ?? true, issues: ''}};
 return {stop, obj: {factually_correct: s.factual ?? true, trap_correct: s.trap ?? true, issues: ''}};
};

const message = ({stop, obj}) => ({
 id: 'msg_fake', type: 'message', role: 'assistant', stop_reason: stop,
 content: [{type: 'thinking', thinking: '', signature: ''}, {type: 'text', text: JSON.stringify(obj)}],
});

const kindOf = params => (params.system === SYSTEM_BLIND ? 'blind'
 : params.system === SYSTEM_VERIFY_QUESTION ? 'verify-q' : 'verify-n');

// A fake Anthropic client. Sync calls go to messages.create; batch calls go to messages.batches.
// Batch results are returned in reverse order, so pairing must rely on custom_id.
function fakeClient(answer) {
 const client = {calls: [], batchesCreated: [], lastRequests: null};
 const respond = params => {
  client.calls.push(params);
  const kind = kindOf(params);
  const r = answer(kind === 'verify-n' ? 'verify-n' : kind, params.messages[0].content);
  return message(r);
 };
 client.respond = respond;
 client.messages = {
  create: async params => respond(params),
  batches: {
   create: async ({requests}) => {
    client.batchesCreated.push(requests);
    client.lastRequests = requests;
    return {id: `msgbatch_${client.batchesCreated.length}`, processing_status: 'in_progress'};
   },
   retrieve: async () => ({processing_status: 'ended'}),
   results: async () => {
    const out = client.lastRequests.map(r => ({custom_id: r.custom_id, result: {type: 'succeeded', message: respond(r.params)}}));
    return (async function* () { for (const x of out.reverse()) yield x; })();
   },
  },
 };
 return client;
}

// ---- database helpers -----------------------------------------------------

async function freshDb() {
 const db = new PGlite();
 await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
 for (const file of (await readdir('postgres/migrations')).filter(f => f.endsWith('.sql')).sort()) {
  await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
 }
 return db;
}

const asRole = (db, who, role, sql, args = []) => db.transaction(async tx => {
 await tx.exec(`set local role ${role}`);
 await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: who})]);
 return tx.query(sql, args);
});

async function addMember(db, {role, model = null, verified = true}) {
 const id = crypto.randomUUID();
 await db.query('insert into recall_auth."user" (id, name, email) values ($1, $2, $3)', [id, role, `${id}@example.test`]);
 await db.query(
  'insert into gate.members (user_id, role, model, credential_verified_at) values ($1, $2, $3, $4::timestamptz)',
  [id, role, model, verified ? new Date().toISOString() : null]);
 return id;
}

// Imports the fixtures as an agent. Returns item and version ids keyed by record key.
async function seedItems(db, entries = ENTRIES) {
 const agent = await addMember(db, {role: 'agent_service'});
 await asRole(db, agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)',
  ['runner-fixture', JSON.stringify(entries)]);
 const rows = (await db.query('select record_key, item_id, version_id from gate.draft_packet_entries')).rows;
 return {
  itemIds: Object.fromEntries(rows.map(r => [r.record_key, r.item_id])),
  versionIds: Object.fromEntries(rows.map(r => [r.record_key, r.version_id])),
 };
}

const statusOf = async (db, itemId) => (await db.query('select status, basis from gate.status where id = $1', [itemId])).rows[0];
const reviewsOf = async (db, versionId) => (await db.query(
 'select model, decision, ai_answer from gate.reviews where version_id = $1 order by model', [versionId])).rows;

// ---- pure functions -------------------------------------------------------

test('blind prompt: stem and options only; never the key, answerIndex or any rationale', () => {
 const {system, text} = buildBlindPrompt(QUESTION_A.body);
 assert.equal(system, SYSTEM_BLIND);
 assert.ok(text.includes('Stem for Q-A?'));
 assert.ok(text.includes('A. Option 0 of Q-A'));
 assert.equal(text.includes('SECRET RATIONALE'), false);
 assert.equal(/answerIndex/.test(text), false);
 assert.equal(/keyed/i.test(text), false);
});

test('verify prompt: shows the keyed letter and its rationale; a note shows its card', () => {
 const q = buildVerifyPrompt(QUESTION_A.body);
 assert.equal(q.system, SYSTEM_VERIFY_QUESTION);
 assert.ok(q.text.includes('Keyed answer: B (index 1).'));
 assert.ok(q.text.includes('SECRET RATIONALE 1 of Q-A'));
 const n = buildVerifyPrompt(NOTE_1.body);
 assert.equal(n.system, SYSTEM_VERIFY_NOTE);
 assert.ok(n.text.includes('Core: Core statement of N-1.'));
 assert.ok(n.text.includes('Trap: Trap statement of N-1.'));
});

test('decide: question approves only when every check holds and the blind answer is the key', () => {
 const ok = {answer_index: 1, well_formed: true, issues: ''};
 const pass = {key_correct: true, rationale_correct: true, issues: ''};
 assert.equal(decide('question', QUESTION_A.body, ok, pass), 'approve');
 assert.equal(decide('question', QUESTION_A.body, {...ok, answer_index: 0}, pass), 'reject');
 assert.equal(decide('question', QUESTION_A.body, {...ok, well_formed: false}, pass), 'reject');
 assert.equal(decide('question', QUESTION_A.body, ok, {...pass, key_correct: false}), 'reject');
 assert.equal(decide('question', QUESTION_A.body, ok, {...pass, rationale_correct: false}), 'reject');
});

test('decide: note approves only when the card and the trap are both correct', () => {
 const v = (factually_correct, trap_correct) => ({factually_correct, trap_correct, issues: ''});
 assert.equal(decide('note', NOTE_1.body, null, v(true, true)), 'approve');
 assert.equal(decide('note', NOTE_1.body, null, v(false, true)), 'reject');
 assert.equal(decide('note', NOTE_1.body, null, v(true, false)), 'reject');
 assert.equal(decide('note', NOTE_1.body, null, v(false, false)), 'reject');
});

test('parseMessage: refusal and max_tokens are reported, not parsed; malformed output is an error', () => {
 const good = {answer_index: 1, well_formed: true, issues: ''};
 assert.deepEqual(parseMessage(message({stop: 'refusal', obj: good}), SCHEMAS.blind), {ok: false, reason: 'refusal'});
 assert.deepEqual(parseMessage(message({stop: 'max_tokens', obj: good}), SCHEMAS.blind), {ok: false, reason: 'max_tokens'});
 assert.equal(parseMessage(message({stop: 'end_turn', obj: good}), SCHEMAS.blind).ok, true);
 assert.deepEqual(parseMessage(message({stop: 'end_turn', obj: {...good, extra: 1}}), SCHEMAS.blind), {ok: false, reason: 'error'});
 assert.deepEqual(parseMessage(message({stop: 'end_turn', obj: {answer_index: '1', well_formed: true, issues: ''}}), SCHEMAS.blind), {ok: false, reason: 'error'});
 assert.deepEqual(parseMessage(null, SCHEMAS.blind), {ok: false, reason: 'error'});
});

test('summarise: stays within 3500 characters even with long issues', () => {
 const long = 'x'.repeat(5000);
 const text = summarise({model: 'claude-opus-5-5', kind: 'question', body: QUESTION_A.body,
  blind: {answer_index: 1, well_formed: true, issues: long}, verify: {key_correct: true, rationale_correct: true, issues: long}, decision: 'approve'});
 assert.ok(text.length <= 3500);
 assert.ok(text.includes('model: claude-opus-5-5'));
 assert.ok(text.includes('keyed answer: B'));
});

test('argument parsing: the database and reviewer are required; an API key flag is refused', () => {
 const reviewer = crypto.randomUUID();
 assert.throws(() => parseArgs(['--reviewer', reviewer]), /--db is required/);
 assert.throws(() => parseArgs(['--db', 'postgres://o@localhost/x', '--reviewer', 'nope']), /--reviewer/);
 assert.throws(() => parseArgs(['--db', 'postgres://o@localhost/x', '--reviewer', reviewer, '--api-key', 'k']), /unknown argument/);
 assert.throws(() => parseArgs(['--db', 'postgres://o@localhost/x', '--reviewer', reviewer, '--resume', 'b1', '--mode', 'sync']), /batch mode/);
 const ok = parseArgs(['--db', 'postgres://o@localhost/x', '--reviewer', reviewer, '--limit', '20']);
 assert.equal(ok.limit, 20);
 assert.equal(ok.mode, 'batch');
});

// ---- end to end against PGlite ----------------------------------------------

test('sync run: two models that agree approve an item with basis ai; a disagreement rejects it', async t => {
 const db = await freshDb(); t.after(() => db.close());
 const {itemIds, versionIds} = await seedItems(db);
 const aiA = await addMember(db, {role: 'ai_reviewer', model: 'claude-opus-5-5'});
 const aiB = await addMember(db, {role: 'ai_reviewer', model: 'claude-sonnet-5-5'});
 const agreeing = judge({'Q-A': {blind: 1}, 'Q-B': {blind: 2}, 'N-1': {}});

 const runA = await runReview({db, anthropic: fakeClient(agreeing), reviewer: aiA, mode: 'sync', concurrency: 2});
 assert.equal(runA.fetched, 3);
 assert.equal(runA.approved, 3);
 assert.deepEqual(await statusOf(db, itemIds['Q-A']), {status: 'in_review', basis: null});

 const fakeB = fakeClient(agreeing);
 const runB = await runReview({db, anthropic: fakeB, reviewer: aiB, mode: 'sync', concurrency: 2});
 assert.equal(runB.approved, 3);
 assert.deepEqual(await statusOf(db, itemIds['Q-A']), {status: 'approved', basis: 'ai'});
 assert.deepEqual(await statusOf(db, itemIds['N-1']), {status: 'approved', basis: 'ai'});
 // A second run by the same reviewer finds nothing left to do.
 assert.equal((await runReview({db, anthropic: fakeClient(agreeing), reviewer: aiB, mode: 'sync'})).fetched, 0);
 assert.deepEqual(await reviewsOf(db, versionIds['Q-A']), [
  {model: 'claude-opus-5-5', decision: 'approve', ai_answer: 1},
  {model: 'claude-sonnet-5-5', decision: 'approve', ai_answer: 1},
 ]);
 // Each run is one model: the reviewer's model, read from gate.members, is what every call carries.
 assert.ok(fakeB.calls.every(p => p.model === 'claude-sonnet-5-5'));
 assert.equal(fakeB.calls.length, 5); // two calls for each question and one for the note
});

test('sync run: a disagreeing model rejects the item, whatever the other model approved', async t => {
 const db = await freshDb(); t.after(() => db.close());
 const {itemIds, versionIds} = await seedItems(db);
 const aiA = await addMember(db, {role: 'ai_reviewer', model: 'claude-opus-5-5'});
 const aiB = await addMember(db, {role: 'ai_reviewer', model: 'claude-sonnet-5-5'});
 await runReview({db, anthropic: fakeClient(judge({'Q-A': {blind: 1}, 'Q-B': {blind: 2}, 'N-1': {}})), reviewer: aiA, mode: 'sync'});
 // Model B's blind answer differs from the key: the question is rejected and the rejection is recorded.
 await runReview({db, anthropic: fakeClient(judge({'Q-A': {blind: 0}, 'Q-B': {blind: 2}, 'N-1': {}})), reviewer: aiB, mode: 'sync'});
 assert.deepEqual(await statusOf(db, itemIds['Q-A']), {status: 'rejected', basis: null});
 assert.equal((await reviewsOf(db, versionIds['Q-A'])).find(r => r.model === 'claude-sonnet-5-5').decision, 'reject');
 assert.deepEqual(await statusOf(db, itemIds['N-1']), {status: 'approved', basis: 'ai'});
});

test('refusal: no review row is written and the item is counted as skipped; one item error does not stop the run', async t => {
 const db = await freshDb(); t.after(() => db.close());
 const {itemIds, versionIds} = await seedItems(db);
 const ai = await addMember(db, {role: 'ai_reviewer', model: 'claude-opus-5-5'});
 const client = fakeClient(judge({'Q-A': {blind: 1, refuse: 'blind'}, 'Q-B': {blind: 2, throws: 'blind'}, 'N-1': {}}));
 const summary = await runReview({db, anthropic: client, reviewer: ai, mode: 'sync', concurrency: 1});
 assert.equal(summary.skipped.refusal, 1);
 assert.equal(summary.skipped.error, 1);
 assert.equal(summary.approved, 1);
 assert.equal((await reviewsOf(db, versionIds['Q-A'])).length, 0);
 assert.equal((await reviewsOf(db, versionIds['Q-B'])).length, 0);
 assert.equal((await reviewsOf(db, versionIds['N-1'])).length, 1);
 assert.equal((await statusOf(db, itemIds['Q-A'])).status, 'in_review');
});

test('batch run: results returned out of order are paired by custom_id', async t => {
 const db = await freshDb(); t.after(() => db.close());
 const {itemIds, versionIds} = await seedItems(db);
 const ai = await addMember(db, {role: 'ai_reviewer', model: 'claude-opus-5-5'});
 // Q-B's verify call disagrees with its key. The reverse ordering would swap items if pairing were by position.
 const client = fakeClient(judge({'Q-A': {blind: 1}, 'Q-B': {blind: 2, keyOk: false}, 'N-1': {}}));
 const batchIds = [];
 const summary = await runReview({db, anthropic: client, reviewer: ai, mode: 'batch', pollIntervalMs: 0, sleep: async () => {},
  onBatch: id => batchIds.push(id)});
 assert.equal(client.batchesCreated.length, 1);
 assert.deepEqual(batchIds, ['msgbatch_1']);
 const ids = client.batchesCreated[0].map(r => r.custom_id);
 assert.ok(ids.includes(`${versionIds['Q-A']}:blind`));
 assert.ok(ids.includes(`${versionIds['N-1']}:verify`));
 assert.equal(summary.approved, 2);
 assert.equal(summary.rejected, 1);
 assert.equal((await reviewsOf(db, versionIds['Q-A']))[0].decision, 'approve');
 assert.equal((await reviewsOf(db, versionIds['Q-B']))[0].decision, 'reject');
 assert.equal((await reviewsOf(db, versionIds['N-1']))[0].decision, 'approve');
 assert.equal((await statusOf(db, itemIds['Q-B'])).status, 'rejected');
});

test('dry run makes zero client calls and submits nothing', async t => {
 const db = await freshDb(); t.after(() => db.close());
 const {itemIds, versionIds} = await seedItems(db);
 const ai = await addMember(db, {role: 'ai_reviewer', model: 'claude-opus-5-5'});
 const client = fakeClient(judge({'Q-A': {blind: 1}, 'Q-B': {blind: 2}, 'N-1': {}}));
 const summary = await runReview({db, reviewer: ai, dryRun: true, mode: 'batch', anthropic: client});
 assert.equal(client.calls.length, 0);
 assert.equal(client.batchesCreated.length, 0);
 assert.equal(summary.dryRun, true);
 assert.equal(summary.fetched, 3);
 assert.equal(summary.calls, 5); // two calls for each question, one for the note
 // The first queued item may be a note or a question; either preview carries no rationale.
 assert.ok([SYSTEM_BLIND, SYSTEM_VERIFY_QUESTION, SYSTEM_VERIFY_NOTE].includes(summary.preview.system));
 assert.ok(summary.preview.user.length > 0);
 assert.equal(summary.preview.user.includes('SECRET RATIONALE'), false);
 assert.equal((await reviewsOf(db, versionIds['Q-A'])).length, 0);
 assert.equal((await statusOf(db, itemIds['Q-A'])).status, 'in_review');
});

test('the reviewer must be a verified ai_reviewer with a model', async t => {
 const db = await freshDb(); t.after(() => db.close());
 await seedItems(db);
 const human = await addMember(db, {role: 'reviewer'});
 const unverified = await addMember(db, {role: 'ai_reviewer', model: 'claude-haiku-5-5', verified: false});
 for (const who of [human, unverified]) {
  await assert.rejects(runReview({db, anthropic: fakeClient(judge({})), reviewer: who, dryRun: true}), /verified ai_reviewer/);
 }
 await assert.rejects(db.query('insert into gate.members (user_id, role) values ($1, $2)', [crypto.randomUUID(), 'ai_reviewer']), CHECK);
});

test('an authentication failure stops the run instead of skipping every item', async t => {
 const db = await freshDb(); t.after(() => db.close());
 await seedItems(db);
 const ai = await addMember(db, {role: 'ai_reviewer', model: 'claude-opus-5-5'});
 const client = {messages: {create: async () => {
  throw new Anthropic.AuthenticationError(401, undefined, 'unauthorized', undefined);
 }}};
 await assert.rejects(runReview({db, anthropic: client, reviewer: ai, mode: 'sync'}), /not authenticated/);
 assert.equal((await db.query('select count(*)::int n from gate.reviews')).rows[0].n, 0);
});
