import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const KEYS = {W5F001: 2, W5F002: 1, W5F003: 0, W5F004: 3, W5F005: 2, W5F006: 1, MB01: 1, MB02: 3};
const DENIED = {code: '42501'};
const INVALID = {code: '22023'};
const WRONG_STATE = {code: '55000'};
const NIL = '00000000-0000-0000-0000-000000000000';
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

const card = (conceptId, title) => ({kind: 'note', tier: 'C', body: {itemId: `C-${conceptId}`, conceptId, title, core: `Core of ${title}.`, trap: `Trap: ${title}.`, anchors: []}});
const question = (itemId, conceptId) => ({kind: 'question', tier: 'C', body: {
 itemId, conceptId, title: `Question ${itemId}`, stem: `Stem for ${itemId}?`,
 options: [0, 1, 2, 3].map(i => ({text: `Option ${i} of ${itemId}`, rationale: `Rationale ${i} of ${itemId}`})),
 answerIndex: KEYS[itemId], anchors: []}});

const ENTRIES = [
 card('MED-wenckebach', 'Wenckebach block'),
 ...['W5F001', 'W5F002', 'W5F003', 'W5F004', 'W5F005', 'W5F006'].map(id => question(id, 'MED-wenckebach')),
 card('MED-mobitz-ii', 'Mobitz II block'), question('MB01', 'MED-mobitz-ii'), question('MB02', 'MED-mobitz-ii'),
 card('MED-cardonly', 'Card only concept'),
];

const CONCEPTS = [
 {conceptId: 'MED-wenckebach', subject: 'Medicine', title: 'Wenckebach block', aliases: ['Mobitz I']},
 {conceptId: 'MED-mobitz-ii', subject: 'Medicine', title: 'Mobitz II block', aliases: []},
 {conceptId: 'MED-cardonly', subject: 'Medicine', title: 'Card only concept', aliases: []},
 {conceptId: 'SUR-appendicitis', subject: 'Surgery', title: 'Appendicitis', aliases: []},
];

test('traps schema, RPCs and grants', async t => {
 const db = new PGlite(); t.after(async () => { assert.equal(Number((await db.query('select traps.published_drift() as n')).rows[0].n), 0, 'traps.published drifted from the release gate'); await db.close(); });
 await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
 for (const file of (await readdir('postgres/migrations')).filter(f => f.endsWith('.sql')).sort()) {
  await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
 }
 const today = (await db.query('select current_date::text as d')).rows[0].d;

 // Runs one statement as a user: the role is the app role, the JWT carries the user id.
 const as = (who, role, sql, args = []) => db.transaction(async tx => {
  await tx.exec(`set local role ${role}`);
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: who})]);
  return tx.query(sql, args);
 });
 const call = async (who, expr, args = [], role = 'recall_web') => (await as(who, role, `select ${expr} as r`, args)).rows[0].r;
 const newId = async role => {
  const id = crypto.randomUUID();
  await db.query('insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())', [id, role]);
  return id;
 };
 const logGt = (who, platform, name, takenOn, answered, flagged) =>
  call(who, 'traps.log_gt($1, $2, $3::date, null, $4, $5)', [platform, name, takenOn, answered, flagged]);
 const addEntry = (who, gt, concept, subject = null, questionNo = null, disputed = false) =>
  call(who, 'traps.add_entry($1::uuid, $2, $3, $4, $5)', [gt, concept, subject, questionNo, disputed]);
 const logOne = async (who, concept) => {
  const gt = await logGt(who, 'NEET PG portal', 'GT', addDays(today, -1), 100, 0);
  await addEntry(who, gt, concept);
  return gt;
 };

 const agent = await newId('agent_service');
 const rev1 = await newId('reviewer');
 const rev2 = await newId('reviewer');
 const lead = await newId('lead_reviewer');
 const s1 = await newId('student');
 const s2 = await newId('student');
 const itemIds = {}, versionIds = {}, recordByItem = {};
 const answer = (who, key, chosen, confidence, mode = 'practice') =>
  call(who, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,null::uuid)', [itemIds[key],versionIds[key],[chosen],confidence,mode]);
 // Moves the student's history back together: the attempt, its schedule row and the logged
 // misses, so the miss episode still starts before the aged answer (docs/UX-AUDIT-FIXES.md).
 const age = async (who, key, days) => {
  await db.query("update traps.attempts set created_at = created_at - ($3::int * interval '1 day') where student_id = $1 and item_id = $2", [who, itemIds[key], days]);
  await db.query("update traps.item_schedule set last_at = last_at - ($3::int * interval '1 day') where student_id = $1 and item_id = $2", [who, itemIds[key], days]);
  await db.query("update traps.entries set created_at = created_at - ($2::int * interval '1 day') where student_id = $1", [who, days]);
 };
 const poolFor = async (who, concept) => (await db.query(
  `select p.item_id from traps.published_items() p
   where p.kind = 'question' and p.concept_id = $2
   order by md5($1::text || p.item_id::text) limit 2`, [who, concept])).rows.map(r => r.item_id);

 await t.test('MedMCQA withholds keys until submission and keeps question links pinned', async () => {
  const revision = 'a'.repeat(64);
  const [keyed, alias, withheld] = Array.from({length: 3}, () => crypto.randomUUID());
  await db.query(`insert into source_bank.snapshots values ($1,'fixture',3,'[]')`, [revision]);
  const insert = (id, ordinal, split, canonical, key) => db.query(`insert into source_bank.entries
   (revision,id,ordinal,split,source_line,source_hash,raw,subject,canonical,practice_group,answer)
   values ($1,$2,$3,$4,$3,repeat('b',64),$5,'Medicine',$6,$6,$7)`,
   [revision,id,ordinal,split,{id, question:'Example question', opa:'Option A', cop:key, exp:'Fixture explanation'},canonical,key]);
  await insert(keyed, 1, 'train', keyed, 0);
  await insert(alias, 2, 'train', keyed, 0);
  await assert.rejects(insert(withheld, 3, 'test', withheld, 0), {code: '23514'});
  await insert(withheld, 3, 'test', withheld, null);

  const activate = (target, current) => db.query('select source_bank.activate($1,$2)', [target,current]);
  await activate(revision, null);
  await assert.rejects(call(rev1, 'source_bank.browse(null,null,0)'), DENIED);
  await assert.rejects(as(s1, 'recall_web', 'select raw from source_bank.entries'), DENIED);
  const browse = await call(s1, 'source_bank.browse(null,$1,0)', [alias.toUpperCase()]);
  assert.deepEqual(browse.rows.map(row => row.id), [alias]);
  const detail = (id, version = null) => call(s1, 'source_bank.question($1,$2)', [version,id]);
  const grade = id => call(s1, 'source_bank.check_answer($1,$2,0)', [revision,id]);
  const q = await detail(keyed);
  for (const field of ['answerIndex', 'explanation', 'raw']) {
   assert.equal(Object.hasOwn(q, field), false);
   assert.equal(Object.hasOwn(browse.rows[0], field), false);
  }
  assert.equal(q.next, withheld);
  assert.equal((await detail(alias)).canonical, keyed);
  assert.deepEqual(await grade(keyed), {correct:true, answerIndex:0, explanation:'Fixture explanation'});
  assert.deepEqual(await grade(withheld), {correct:null, answerIndex:null, explanation:'Fixture explanation'});
  await assert.rejects(activate(null, null), WRONG_STATE);
  await activate(null, revision);
  assert.equal(await detail(keyed), null);
  assert.equal((await detail(keyed, revision)).id, keyed);
 });

 await t.test('fixture content goes through draft, two reviewers, rights and release', async () => {
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)',
   ['traps-fixture-1', JSON.stringify(ENTRIES)]);
  const rows = (await db.query('select record_key, item_id, version_id from gate.draft_packet_entries')).rows;
  assert.equal(rows.length, ENTRIES.length);
  for (const r of rows) {
   itemIds[r.record_key] = r.item_id;
   versionIds[r.record_key] = r.version_id;
   recordByItem[r.item_id] = r.record_key;
  }
  for (const key of Object.keys(versionIds)) {
   await as(rev1, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [versionIds[key], 'approve', 'Fixture rationale']);
   await as(rev2, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [versionIds[key], 'approve', 'Fixture rationale']);
   await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [versionIds[key], 'Fixture rights evidence']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [Object.values(versionIds)]);
  assert.equal((await db.query('select count(*)::int as n from traps.published_items()')).rows[0].n, ENTRIES.length);
 });

 await t.test('the concept catalogue is written only by the agent', async () => {
  assert.equal(await call(agent, 'traps.upsert_concepts($1::jsonb)', [JSON.stringify(CONCEPTS)], 'recall_agent'), 4);
  assert.equal(await call(agent, 'traps.upsert_concepts($1::jsonb)', [JSON.stringify(CONCEPTS)], 'recall_agent'), 4);
  await assert.rejects(call(s1, 'traps.upsert_concepts($1::jsonb)', [JSON.stringify(CONCEPTS)]), DENIED);
  await assert.rejects(call(agent, 'traps.upsert_concepts($1::jsonb)', ['{}'], 'recall_agent'), INVALID);
 });

 await t.test('non-students are denied every student function; tables stay private', async () => {
  const calls = [
   ['traps.log_gt($1, $2, $3::date, null, 10, 0)', ['NEET PG', 'GT', today]],
   ['traps.add_entry($1::uuid, $2, null, null, false)', [NIL, 'MED-wenckebach']],
   ['traps.remove_entry($1::uuid)', [NIL]],
   ['traps.receipt($1::uuid)', [NIL]],
   ['traps.overview()', []],
   ['traps.next_card()', []],
   ['traps.answer($1::uuid,$1::uuid,array[0],$2,$3,null::uuid)', [NIL, 'sure', 'practice']],
   ['traps.hunt($1, 3)', ['Medicine']],
   ['traps.weakest_subject()', []],
   ['traps.set_prefs($1, false, null)', ['neetpg']],
   ['traps.delete_my_data()', []],
   ['traps.export_my_data()', []],
  ];
  for (const who of [agent, rev1, lead, null]) {
   for (const [expr, args] of calls) await assert.rejects(call(who, expr, args), DENIED);
  }
  for (const [expr, args] of calls) await assert.rejects(call(s1, expr, args, 'recall_agent'), DENIED);
  await assert.rejects(as(s1, 'recall_web', 'select * from traps.attempts'), DENIED);
  await assert.rejects(as(s1, 'recall_web', 'select * from traps.concepts'), DENIED);
  assert.equal(await call(agent, 'traps.whoami()'), 'agent_service');
  assert.equal(await call(s1, 'traps.whoami()'), 'student');
  assert.equal(await call(null, 'traps.whoami()'), null);
 });

 await t.test('logging GTs validates input and enforces ownership', async () => {
  const sv = await newId('student');
  await assert.rejects(logGt(sv, 'NEET PG', 'GT', addDays(today, 2), 10, 0), INVALID);
  await assert.rejects(logGt(sv, 'NEET PG', 'GT', addDays(today, -401), 10, 0), INVALID);
  await assert.rejects(logGt(sv, '  ', 'GT', today, 10, 0), INVALID);
  await assert.rejects(logGt(sv, 'NEET PG', 'GT', today, 10, 11), INVALID);
  assert.ok(await logGt(sv, 'NEET PG', 'GT tomorrow', addDays(today, 1), 10, 0));
  const gt = await logGt(sv, 'NEET PG', 'GT', today, 10, 0);
  await assert.rejects(addEntry(sv, gt, null, null), INVALID);
  await assert.rejects(addEntry(sv, gt, 'MED-wenckebach', 'Medicine'), INVALID);
  await assert.rejects(addEntry(sv, gt, null, 'Cardiology'), INVALID);
  await assert.rejects(addEntry(sv, gt, 'MED-unknown-thing', null), {code: '23503'});
  assert.equal(await call(sv, 'traps.weakest_subject()'), null);
 });

 let gt0, gt1;
 await t.test('receipt counts, rate, repeats, bySubject and previousRate', async () => {
  gt0 = await logGt(s1, 'NEET PG portal', 'GT 0', addDays(today, -30), 100, 0);
  await addEntry(s1, gt0, 'MED-cardonly');
  gt1 = await logGt(s1, 'NEET PG portal', 'GT 1', addDays(today, -2), 200, 20);
  await addEntry(s1, gt1, 'MED-wenckebach', null, 'Q12', false);
  await addEntry(s1, gt1, 'MED-wenckebach', null, 'Q31', true);
  await addEntry(s1, gt1, 'MED-mobitz-ii', null, 'Q44', false);
  await addEntry(s1, gt1, null, 'Surgery', null, false);
  const r = await call(s1, 'traps.receipt($1::uuid)', [gt1]);
  assert.equal(r.gtId, gt1);
  assert.equal(r.takenOn, addDays(today, -2));
  assert.equal(r.traps, 4);
  assert.equal(r.notListed, 1);
  assert.equal(r.disputed, 1);
  assert.deepEqual(r.bySubject, [{subject: 'Medicine', count: 3}, {subject: 'Surgery', count: 1}]);
  assert.deepEqual(r.repeats, [{conceptId: 'MED-wenckebach', title: 'Wenckebach block', timesLogged: 2}]);
  assert.equal(r.rate, 2.2);
  assert.equal(r.previousRate, 1);
  assert.equal(r.tomorrow, 2);
  assert.deepEqual([r.readyNow, r.later, r.waiting, r.cleared, r.disputedOnly], [2, 0, 0, 0, 0]);
 });

 await t.test('a receipt counts only its own test, and never shows a rate over 100%', async () => {
  const who = await newId('student');
  const disputedOnly = await logGt(who, 'NEET PG portal', 'Disputed', addDays(today, -3), 2, 1);
  await addEntry(who, disputedOnly, 'MED-wenckebach', null, 'Q1', true);
  await addEntry(who, disputedOnly, 'MED-mobitz-ii', null, 'Q2', false);
  await addEntry(who, disputedOnly, 'MED-cardonly', null, 'Q3', false);
  const before = await call(who, 'traps.receipt($1::uuid)', [disputedOnly]);
  // 3 misses on 2 answered minus 1 flagged: no rate rather than 300%.
  assert.equal(before.rate, null);
  assert.equal(before.disputedOnly, 1);
  assert.equal(before.readyNow, 1);
  assert.equal(before.waiting, 1);
  const other = await logGt(who, 'NEET PG portal', 'Other', addDays(today, -1), 100, 0);
  await addEntry(who, other, 'MED-wenckebach', null, 'Q9', false);
  const after = await call(who, 'traps.receipt($1::uuid)', [disputedOnly]);
  assert.deepEqual([after.readyNow, after.waiting, after.disputedOnly, after.tomorrow], [before.readyNow, before.waiting, before.disputedOnly, before.tomorrow]);
  assert.equal((await call(who, 'traps.receipt($1::uuid)', [other])).readyNow, 1);
 });

 await t.test('another student cannot read or add to someone else\'s GT or entries', async () => {
  await assert.rejects(call(s2, 'traps.receipt($1::uuid)', [gt1]), DENIED);
  await assert.rejects(addEntry(s2, gt1, 'MED-mobitz-ii'), DENIED);
  const [{id}] = (await db.query('select id from traps.entries where gt_id = $1 limit 1', [gt1])).rows;
  await assert.rejects(call(s2, 'traps.remove_entry($1::uuid)', [id]), DENIED);
  assert.deepEqual((await call(s2, 'traps.overview()')).gts, []);
 });

 await t.test('overview lists uncleared concepts first, studyability and GTs newest first', async () => {
  const o = await call(s1, 'traps.overview()');
  assert.deepEqual(o.concepts.map(c => c.conceptId), ['MED-mobitz-ii', 'MED-wenckebach', 'MED-cardonly']);
  assert.deepEqual(o.concepts.map(c => c.studyable), [true, true, false]);
  assert.equal(o.concepts[1].timesLogged, 2);
  assert.equal(o.concepts[2].clearedAt, null);
  assert.deepEqual(o.gts.map(g => g.gtId), [gt1, gt0]);
  assert.deepEqual(o.gts.map(g => g.rate), [2.2, 1]);
  assert.deepEqual(o.prefs, {exam: 'neetpg', showMarks: false, reminder: null});
  assert.equal(await call(s1, 'traps.weakest_subject()'), 'Medicine');
 });

 await t.test('removing entries recomputes times_logged and drops the row at zero', async () => {
  const s4 = await newId('student');
  const gt = await logGt(s4, 'NEET PG', 'GT', today, 100, 0);
  const a = await addEntry(s4, gt, 'MED-wenckebach');
  const b = await addEntry(s4, gt, 'MED-wenckebach');
  assert.equal((await call(s4, 'traps.overview()')).concepts[0].timesLogged, 2);
  await call(s4, 'traps.remove_entry($1::uuid)', [a]);
  assert.equal((await call(s4, 'traps.overview()')).concepts[0].timesLogged, 1);
  await call(s4, 'traps.remove_entry($1::uuid)', [b]);
  assert.deepEqual((await call(s4, 'traps.overview()')).concepts, []);
 });

 await t.test('next_card never reveals the key or rationales, and holds back after a sure-correct answer', async () => {
  const s3 = await newId('student');
  await logOne(s3, 'MED-wenckebach');
  const c = await call(s3, 'traps.next_card()');
  assert.equal(c.conceptId, 'MED-wenckebach');
  assert.equal(c.mode, 'practice');
  assert.equal(c.askConfidence, true);
  assert.equal(c.queueRemaining, 1);
  assert.equal(c.card.core, 'Core of Wenckebach block.');
  assert.equal(c.options.length, 4);
  assert.ok(c.options.every(o => typeof o === 'string'));
  const raw = JSON.stringify(c);
  assert.ok(!raw.includes('answerIndex') && !raw.includes('rationale'));
  const key = recordByItem[c.itemId];
  const a = await answer(s3, key, KEYS[key], 'sure');
  assert.equal(a.correct, true);
  assert.equal(a.answerIndex, KEYS[key]);
  assert.ok(a.options.every(o => typeof o.rationale === 'string'));
  assert.equal(a.cleared, false);
  assert.equal(await call(s3, 'traps.next_card()'), null);
 });

 await t.test('answer rejects unpublished items, out-of-range choices and bad modes', async () => {
  const s3 = await newId('student');
  await logOne(s3, 'MED-wenckebach');
  await assert.rejects(call(s3, 'traps.answer($1::uuid,$1::uuid,array[0],$2,$3,null::uuid)', [NIL, 'sure', 'practice']), WRONG_STATE);
  await assert.rejects(answer(s3, 'W5F001', 4, 'sure'), INVALID);
  await assert.rejects(answer(s3, 'W5F001', -1, 'sure'), INVALID);
  await assert.rejects(answer(s3, 'W5F001', 0, 'sure', 'bogus'), INVALID);
  await assert.rejects(answer(s3, 'W5F001', 0, 'maybe'), INVALID);
  await assert.rejects(answer(s3, 'W5F001', 0, null, 'practice'), INVALID);
 });

 await t.test('clearance needs two sure-correct non-hunt answers on different items at least 7 days apart', async () => {
  const positive = await newId('student');
  await logOne(positive, 'MED-wenckebach');
  assert.equal((await answer(positive, 'W5F001', KEYS.W5F001, 'sure')).cleared, false);
  await age(positive, 'W5F001', 8);
  const cleared = await answer(positive, 'W5F002', KEYS.W5F002, 'sure');
  assert.equal(cleared.cleared, true);
  assert.equal(cleared.conceptId, 'MED-wenckebach');
  assert.equal((await call(positive, 'traps.next_card()')), null);
  const o = await call(positive, 'traps.overview()');
  assert.notEqual(o.concepts[0].clearedAt, null);
  await logOne(positive, 'MED-wenckebach');
  assert.equal((await call(positive, 'traps.overview()')).concepts[0].clearedAt, null);

  const tooSoon = await newId('student');
  await logOne(tooSoon, 'MED-wenckebach');
  await answer(tooSoon, 'W5F001', KEYS.W5F001, 'sure');
  await age(tooSoon, 'W5F001', 6);
  assert.equal((await answer(tooSoon, 'W5F002', KEYS.W5F002, 'sure')).cleared, false);

  const unsureSecond = await newId('student');
  await logOne(unsureSecond, 'MED-wenckebach');
  await answer(unsureSecond, 'W5F001', KEYS.W5F001, 'sure');
  await age(unsureSecond, 'W5F001', 8);
  assert.equal((await answer(unsureSecond, 'W5F002', KEYS.W5F002, 'unsure')).cleared, false);
  assert.equal((await answer(unsureSecond, 'W5F003', 1, 'sure')).cleared, false);

  const huntFirst = await newId('student');
  await logOne(huntFirst, 'MED-wenckebach');
  await answer(huntFirst, 'W5F001', KEYS.W5F001, 'sure', 'hunt');
  await age(huntFirst, 'W5F001', 8);
  assert.equal((await answer(huntFirst, 'W5F002', KEYS.W5F002, 'sure')).cleared, false);

  const sameItem = await newId('student');
  await logOne(sameItem, 'MED-wenckebach');
  await answer(sameItem, 'W5F001', KEYS.W5F001, 'sure');
  await age(sameItem, 'W5F001', 8);
  assert.equal((await answer(sameItem, 'W5F001', KEYS.W5F001, 'sure')).cleared, false);
 });

 await t.test('a card with no published questions is not studyable', async () => {
  const s11 = await newId('student');
  await logOne(s11, 'MED-cardonly');
  assert.equal(await call(s11, 'traps.next_card()'), null);
  const o = await call(s11, 'traps.overview()');
  assert.equal(o.concepts[0].studyable, false);
  assert.equal(o.concepts[0].clearedAt, null);
 });

 await t.test('the retest pool is used only for concepts with at least 5 questions', async () => {
  const sR = await newId('student');
  await logOne(sR, 'MED-wenckebach');
  const pool = await poolFor(sR, 'MED-wenckebach');
  assert.equal(pool.length, 2);
  for (let i = 0; i < 4; i++) {
   const c = await call(sR, 'traps.next_card()');
   assert.equal(c.mode, 'practice');
   assert.ok(!pool.includes(c.itemId));
   const key = recordByItem[c.itemId];
   await answer(sR, key, KEYS[key], i === 0 ? 'sure' : 'unsure');
   if (i === 0) await age(sR, key, 8);
  }
  const retest = await call(sR, 'traps.next_card()');
  assert.equal(retest.mode, 'retest');
  assert.ok(pool.includes(retest.itemId));

  const sM = await newId('student');
  await logOne(sM, 'MED-mobitz-ii');
  for (let i = 0; i < 3; i++) {
   const c = await call(sM, 'traps.next_card()');
   assert.equal(c.mode, 'practice');
   const key = recordByItem[c.itemId];
   await answer(sM, key, i === 0 ? KEYS[key] : 0, i === 0 ? 'sure' : 'unsure');
   if (i === 0) await age(sM, key, 8);
  }
 });

 await t.test('hunt returns choice-free questions and excludes recent attempts', async () => {
  const sH = await newId('student');
  const first = (await call(sH, 'traps.hunt($1, 3)', ['Medicine']));
  assert.equal(first.length, 3);
  for (const q of first) {
   assert.ok(q.options.every(o => typeof o === 'string'));
   assert.ok(!JSON.stringify(q).includes('answerIndex'));
  }
  await answer(sH, recordByItem[first[0].itemId], 0, 'guess', 'hunt');
  const again = await call(sH, 'traps.hunt($1, 10)', ['Medicine']);
  assert.ok(!again.some(q => q.itemId === first[0].itemId));
  assert.deepEqual(await call(sH, 'traps.hunt($1, 5)', ['Surgery']), []);
  await assert.rejects(call(sH, 'traps.hunt($1, 0)', ['Medicine']), INVALID);
 });

 await t.test('preferences, export and delete_my_data', async () => {
  const sP = await newId('student');
  const gt = await logOne(sP, 'MED-mobitz-ii');
  await answer(sP, 'MB01', KEYS.MB01, 'sure');
  await call(sP, 'traps.set_prefs($1, $2, $3)', ['inicet', true, '07:30']);
  assert.deepEqual((await call(sP, 'traps.overview()')).prefs, {exam: 'inicet', showMarks: true, reminder: '07:30'});
  await assert.rejects(call(sP, 'traps.set_prefs($1, $2, $3)', ['neetpg', false, '25:00']), INVALID);
  const x = await call(sP, 'traps.export_my_data()');
  assert.equal(x.gtLogs.length, 1);
  assert.equal(x.entries.length, 1);
  assert.equal(x.attempts.length, 1);
  assert.equal(x.studentConcepts.length, 1);
  assert.equal(x.prefs.exam, 'inicet');
  assert.equal(x.gtLogs[0].id, gt);
  await call(sP, 'traps.delete_my_data()');
  const after = await call(sP, 'traps.export_my_data()');
  assert.deepEqual([after.gtLogs, after.entries, after.attempts, after.studentConcepts, after.prefs], [[], [], [], [], null]);
  assert.equal((await call(s1, 'traps.overview()')).concepts.length, 3);
 });

 await t.test('a student may log at most 20 GTs a day', async () => {
  const s14 = await newId('student');
  for (let i = 0; i < 20; i++) await logGt(s14, 'NEET PG', `GT ${i}`, today, 100, 0);
  await assert.rejects(logGt(s14, 'NEET PG', 'GT 21', today, 100, 0), WRONG_STATE);
 });

 await t.test('quarantine removes a question from the studyable set at once', async () => {
  await call(lead, 'study_api.quarantine($1::uuid)', [itemIds.W5F006], 'recall_lead');
  const count = await db.query("select count(*)::int as n from traps.published_items() where kind = 'question' and concept_id = 'MED-wenckebach'");
  assert.equal(count.rows[0].n, 5);
  const s3 = await newId('student');
  await logOne(s3, 'MED-wenckebach');
  await assert.rejects(answer(s3, 'W5F006', KEYS.W5F006, 'sure'), WRONG_STATE);
 });
});
