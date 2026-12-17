import assert from 'node:assert/strict';
import {readdir, readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';

const denied = {code: '55000'};
const sourceHold = 'medmcqa_not_reworded';
const entry = (itemId, fields = {}) => ({kind: 'question', tier: 'C', body: {
  itemId, conceptId: 'MED-medmcqa-gate-fixture', title: 'Synthetic test item', stem: 'Synthetic test stem?',
  options: [{text: 'Fixture A', rationale: 'Fixture explanation A.'}, {text: 'Fixture B', rationale: 'Fixture explanation B.'}],
  answerIndex: 0, anchors: [], ...fields,
}});

test('MedMCQA reaches release only when reworded and fully explained', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  for (const f of (await readdir('postgres/migrations')).filter(f => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(`postgres/migrations/${f}`, 'utf8'));
  }
  const as = (who, role, q, p = []) => db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: who})]);
    return tx.query(q, p);
  });
  const member = async (role, model = null) => {
    const id = crypto.randomUUID();
    await db.query('insert into recall_auth."user" (id,name,email) values ($1,$2,$3)', [id, role, `${id}@example.test`]);
    await db.query('insert into gate.members(user_id,role,model,credential_verified_at) values ($1,$2,$3,now())', [id, role, model]);
    return id;
  };
  const agent = await member('agent_service'), lead = await member('lead_reviewer');
  const ai = await member('ai_reviewer', 'claude-opus-5-5');
  const clinicians = [await member('reviewer'), await member('reviewer')];
  const ordinary = entry('QA-ordinary');
  const complete = entry('QA-s222', {provenance: {sourceId: 'S222'}});
  const incomplete = entry('QA-medmcqa', {provenance: {batch: 'medmcqa'}, flags: ['key_unverified'],
    options: [{text: 'Fixture A', rationale: ' \t\n'}, {text: 'Fixture B', rationale: 'Fixture explanation B.'}]});
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1,$2::jsonb)',
    ['medmcqa-gate-fixture', JSON.stringify([ordinary, complete, incomplete])]);
  const {rows} = await db.query(`select e.record_key, e.item_id, e.version_id, gate.release_blockers(v.id,v.body) blockers
    from gate.draft_packet_entries e join gate.versions v on v.id=e.version_id where e.packet_key='medmcqa-gate-fixture'`);
  const [base, clean, held] = ['QA-ordinary', 'QA-s222', 'QA-medmcqa'].map(id => rows.find(r => r.record_key === id));
  assert.deepEqual(base.blockers, []);
  assert.deepEqual(clean.blockers, [sourceHold]);
  assert.deepEqual(held.blockers, ['key_unverified', sourceHold, 'missing_option_rationale']);
  const queue = await as(ai, 'recall_ai_reviewer', 'select version_id from study_api.ai_review_queue(25)');
  assert.deepEqual(queue.rows.map(r => r.version_id), [base.version_id]);
  await assert.rejects(as(ai, 'recall_ai_reviewer', "select study_api.submit_ai_review($1,'approve','Fixture review',0)",
    [clean.version_id]), {...denied, message: /unresolved release flags/});
  const corrected = {...complete.body, title: 'Revised fixture'};
  const {provenance, ...untagged} = corrected;
  const revise = b => as(lead, 'recall_lead', 'select study_api.revise_in_review($1,$2,$3::jsonb,$4) as v',
    [clean.item_id, clean.version_id, JSON.stringify(b), 'Synthetic correction']);
  await assert.rejects(revise(untagged), {...denied, message: /provenance must be retained/});
  const current = (await revise(corrected)).rows[0].v;
  const mark = async v => {
    for (const reviewer of clinicians) await as(reviewer, 'recall_web',
      "select study_api.submit_review($1,'approve','Synthetic review',array[true,true,true],30)", [v]);
    await as(lead, 'recall_lead', "select study_api.attest_rights($1,'Synthetic evidence for a single version')", [v]);
  };
  await mark(base.version_id);
  await mark(current);
  const release = versions => as(lead, 'recall_lead', 'select study_api.release($1::uuid[]) as r', [versions]);
  await assert.rejects(release([base.version_id, current]), denied);

  // Reworded with every option explained: no MedMCQA hold, so it can be AI-reviewed and released.
  const reworded = (await as(lead, 'recall_lead', 'select study_api.revise_approved($1,$2,$3::jsonb,$4) as v',
    [clean.item_id, current, JSON.stringify({...corrected, flags: ['reworded']}), 'Synthetic rewrite'])).rows[0].v;
  const after = await db.query('select gate.release_blockers(v.id,v.body) b from gate.versions v where v.id=$1', [reworded]);
  assert.deepEqual(after.rows[0].b, []);
  const queued = await as(ai, 'recall_ai_reviewer', 'select version_id from study_api.ai_review_queue(25)');
  assert.ok(queued.rows.some(r => r.version_id === reworded));
  await mark(reworded);
  const expected = (await release([base.version_id, reworded])).rows[0].r;
  const released = await db.query('select version_id from gate.release_items where release_id=$1 order by version_id', [expected]);
  assert.deepEqual(released.rows.map(r => r.version_id).sort(), [base.version_id, reworded].sort());

  // The reworded flag alone does not clear a missing explanation or an unverified key.
  const stillHeld = await db.query('select gate.release_blockers(null,$1::jsonb) b',
    [JSON.stringify({...incomplete.body, flags: ['key_unverified', 'reworded']})]);
  assert.deepEqual(stillHeld.rows[0].b, ['key_unverified', 'missing_option_rationale']);
});
