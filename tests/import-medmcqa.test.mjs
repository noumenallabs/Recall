import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {importInto} from '../ops/import-traps-bank.mjs';
import {planMedmcqa, prepareMedmcqa, SET_SIZE} from '../ops/import-medmcqa.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function migratedDb() {
  const db = new PGlite();
  for (const role of ['authenticated', 'anon', 'recall_web', 'recall_auth_runtime', 'recall_agent', 'recall_lead', 'recall_student']) {
    await db.exec(`do $$ begin create role ${role}; exception when duplicate_object then null; end $$`);
  }
  const files = (await readdir(path.join(root, 'postgres/migrations'))).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    await db.exec(await readFile(path.join(root, 'postgres/migrations', f), 'utf8'));
  }
  return db;
}

const concepts = JSON.parse(await readFile(path.join(root, 'data/content/normalized/concepts.json'), 'utf8'));

// Synthetic records in the merge file's shape (no MedMCQA text in the repository).
function record(n, subject, {conceptId = null, split = 'train'} = {}) {
  return {
    id: `S222-test-${String(n).padStart(5, '0')}`,
    conceptId,
    subject,
    kind: 'question',
    format: 'single',
    tier: null,
    stem: `Synthetic stem ${n}?`,
    options: ['A', 'B', 'C', 'D'].map((x) => ({text: `Option ${x}${n}`, rationale: null})),
    answerIndex: n % 4,
    anchors: [],
    flags: ['ai_screened_not_doctor_verified'],
    flagNote: 'MedMCQA question, AI-screened, not doctor-verified',
    provenance: {sourceId: 'S222', split, recordId: `test-${n}`},
  };
}

test('MedMCQA prep keeps known concepts, groups the rest into sets and skips the NEET PG split', () => {
  const records = [
    record(1, 'Medicine', {conceptId: 'MED-dka'}),
    record(2, 'Pathology', {conceptId: 'MED-dka'}), // subject disagrees with the concept: goes to a set
    record(3, 'Pathology', {split: 'validation'}),
    record(4, 'Dental'),
    ...Array.from({length: SET_SIZE + 1}, (_, i) => record(100 + i, 'Pathology')),
  ];
  const prep = prepareMedmcqa(records, concepts);
  assert.equal(prep.stats.neetPgSkipped, 1);
  assert.equal(prep.stats.mappedToExistingConcepts, 1);
  assert.equal(prep.stats.medmcqaSets, 2);
  assert.deepEqual(prep.skipped.map((s) => s.reason), ['unknown subject "Dental"']);
  assert.deepEqual(
    prep.concepts.map((c) => c.conceptId),
    ['MED-dka', 'PAT-medmcqa-001', 'PAT-medmcqa-002'],
  );
  assert.ok(prep.questions.every((q) => q.options.every((o) => o.rationale === '') && q.provenance.batch === 'medmcqa'));
  assert.equal(prepareMedmcqa(records, concepts, {includeNeetPg: true}).stats.neetPgSkipped, 0);

  const {plan} = planMedmcqa(records, concepts);
  assert.equal(plan.stats.questions, SET_SIZE + 3);
  assert.equal(plan.stats.notes, 0);
  assert.deepEqual(plan.packets.map((p) => p.key).sort(), ['traps-med-dka-medmcqa', 'traps-pat-medmcqa-001-medmcqa', 'traps-pat-medmcqa-002-medmcqa']);
  assert.ok(plan.packets.every((p) => p.entries.length <= 250));
});

test('MedMCQA packets import into the gate as drafts and re-run idempotently', async (t) => {
  const db = await migratedDb();
  t.after(() => db.close());
  const agent = crypto.randomUUID();
  await db.query('insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())', [agent, 'agent_service']);

  const records = [record(1, 'Medicine', {conceptId: 'MED-dka'}), record(2, 'Surgery'), record(3, 'Surgery')];
  const {plan} = planMedmcqa(records, concepts);
  const first = await importInto(db, plan, {agent});
  assert.equal(first.packets.reduce((n, p) => n + p.inserted, 0), 3);
  const {rows} = await db.query("select count(*)::int as n from traps.concepts where concept_id = 'SUR-medmcqa-001'");
  assert.equal(rows[0].n, 1);

  const second = await importInto(db, plan, {agent});
  assert.equal(second.packets.reduce((n, p) => n + p.inserted, 0), 0);
  assert.equal(second.packets.reduce((n, p) => n + p.unchanged, 0), 3);
});
