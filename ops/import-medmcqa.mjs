#!/usr/bin/env node
// Imports the filtered MedMCQA bank into the review gate as draft packets.
//
// The questions are not in this repository. The file is built outside it (MedMCQA-final-merge.jsonl:
// Dental, untagged, near-repeat and broken questions removed, subjects retagged, every record flagged
// ai_screened_not_doctor_verified) and passed with --file.
//
// Each question keeps its conceptId when that concept exists in concepts.json. Every other question goes
// to a per-subject MedMCQA set (MED-medmcqa-001, ...), at most SET_SIZE questions each, so every packet
// stays under the importer's packet limit. All packets carry the source batch "medmcqa"
// (traps-<conceptId>-medmcqa), so the original bank's packets are never touched.
//
// The NEET PG dev split (provenance.split "validation") stays out of the study bank. It goes to
// question_reserve.past_exam_questions (collection RESERVE_COLLECTION) instead, which students never see.
// --include-neet-pg sends it to the gate with the rest.
//
// Usage:
//   node ops/import-medmcqa.mjs --file <MedMCQA-final-merge.jsonl> [--dry-run]
//   node ops/import-medmcqa.mjs --file <path> --db <postgres-url> --agent <agent-member-uuid>
//
// Question text and answers are never printed.

import {readFile} from 'node:fs/promises';
import {fileURLToPath, pathToFileURL} from 'node:url';
import path from 'node:path';
import pg from 'pg';
import {buildEntries, importInto} from './import-traps-bank.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const CONCEPTS_PATH = path.resolve(here, '../data/content/normalized/concepts.json');

export const BATCH = 'medmcqa';
export const SET_SIZE = 240;
export const RESERVE_COLLECTION = 'medmcqa-neet-pg';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Recall's 19 subjects and the conceptId prefix each uses in concepts.json.
export const SUBJECT_CODES = {
  Anatomy: 'ANA', Anaesthesia: 'ANE', Biochemistry: 'BIO', 'Community Medicine': 'COM', Dermatology: 'DER',
  ENT: 'ENT', 'Forensic Medicine': 'FMT', Medicine: 'MED', Microbiology: 'MIC', 'Obstetrics & Gynaecology': 'OBG',
  Ophthalmology: 'OPH', Orthopaedics: 'ORT', Pathology: 'PAT', Pediatrics: 'PED', Pharmacology: 'PHA',
  Physiology: 'PHY', Psychiatry: 'PSY', Radiology: 'RAD', Surgery: 'SUR',
};

function fail(message) {
  const err = new Error(message);
  err.userError = true;
  return err;
}

export function parseBank(text) {
  const rows = [];
  text.split('\n').forEach((line, i) => {
    if (!line.trim()) return;
    try {
      rows.push(JSON.parse(line));
    } catch {
      throw fail(`line ${i + 1} is not valid JSON`);
    }
  });
  return rows;
}

// Pure: turns MedMCQA records into the concepts and questions buildEntries expects.
// Returns {concepts, questions, skipped, stats}.
export function prepareMedmcqa(records, existingConcepts, {includeNeetPg = false} = {}) {
  const byId = new Map(existingConcepts.map((c) => [c.conceptId, c]));
  const skipped = [];
  const perConcept = new Map();
  const unmapped = new Map(); // subject -> questions
  const seen = new Set();
  const reserve = [];

  for (const r of records) {
    const id = r?.id ?? '(missing)';
    if (seen.has(id)) {
      skipped.push({id, reason: 'duplicate id'});
      continue;
    }
    seen.add(id);
    if (!Object.hasOwn(SUBJECT_CODES, r?.subject)) {
      skipped.push({id, reason: `unknown subject ${JSON.stringify(r?.subject)}`});
      continue;
    }
    if (r?.provenance?.split === 'validation' && !includeNeetPg) {
      reserve.push(r);
      continue;
    }
    if (!Array.isArray(r.options)) {
      skipped.push({id, reason: 'options missing'});
      continue;
    }
    const q = {
      ...r,
      options: r.options.map((o) => ({text: o?.text, rationale: typeof o?.rationale === 'string' ? o.rationale : ''})),
      anchors: Array.isArray(r.anchors) ? r.anchors : [],
      provenance: {...(r.provenance ?? {}), batch: BATCH},
    };
    const known = byId.get(q.conceptId);
    if (known && known.subject === q.subject && (perConcept.get(q.conceptId)?.length ?? 0) < SET_SIZE) {
      if (!perConcept.has(q.conceptId)) perConcept.set(q.conceptId, []);
      perConcept.get(q.conceptId).push(q);
      continue;
    }
    if (!unmapped.has(q.subject)) unmapped.set(q.subject, []);
    unmapped.get(q.subject).push(q);
  }

  const concepts = [...perConcept.keys()].sort().map((cid) => byId.get(cid));
  const questions = [...perConcept.values()].flat();
  let sets = 0;
  for (const subject of [...unmapped.keys()].sort()) {
    const list = unmapped.get(subject).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (let i = 0; i < list.length; i += SET_SIZE) {
      const n = String(i / SET_SIZE + 1).padStart(3, '0');
      const conceptId = `${SUBJECT_CODES[subject]}-medmcqa-${n}`;
      concepts.push({
        conceptId,
        subject,
        title: `MedMCQA ${subject} set ${n}`,
        aliases: [],
        card: null,
        provenance: {batch: BATCH},
      });
      for (const q of list.slice(i, i + SET_SIZE)) questions.push({...q, conceptId});
      sets++;
    }
  }
  return {
    concepts,
    questions,
    skipped,
    reserve,
    stats: {
      records: records.length,
      reserved: reserve.length,
      mappedToExistingConcepts: [...perConcept.values()].reduce((n, l) => n + l.length, 0),
      existingConcepts: perConcept.size,
      medmcqaSets: sets,
      questions: questions.length,
      skipped: skipped.length,
    },
  };
}

// Full plan: prepareMedmcqa, then the shared builder, limited to the medmcqa batch.
export function planMedmcqa(records, existingConcepts, options = {}) {
  const prep = prepareMedmcqa(records, existingConcepts, options);
  const plan = buildEntries({concepts: prep.concepts, questions: prep.questions, batch: BATCH});
  // MedMCQA sets have no card, so their missing note is expected, not a problem.
  const skipped = [...prep.skipped, ...plan.skipped.filter((s) => !/-medmcqa-\d{3}$/.test(s.id) || !s.reason.includes('note skipped'))];
  return {plan: {...plan, skipped}, prep};
}

// One row per reserved question for question_reserve.past_exam_questions.
export function reserveRows(records, collection = RESERVE_COLLECTION) {
  return records.map((r) => ({
    item_id: r.id,
    collection,
    source_id: r.provenance?.sourceId ?? 'S222',
    subject: r.subject,
    stem: r.stem,
    options: r.options.map((o) => ({text: o?.text, rationale: typeof o?.rationale === 'string' ? o.rationale : ''})),
    answer_index: r.answerIndex,
    flags: r.flags ?? [],
    provenance: r.provenance ?? {},
  }));
}

// Inserts reserved questions in one transaction; existing item_ids are left as they are.
export async function importReserve(client, rows) {
  let inserted = 0;
  await client.query('begin');
  try {
    for (const r of rows) {
      const res = await client.query(
        `insert into question_reserve.past_exam_questions
           (item_id, collection, source_id, subject, stem, options, answer_index, flags, provenance)
         values ($1, $2, $3, $4, $5, $6::jsonb, $7, array(select jsonb_array_elements_text($8::jsonb)), $9::jsonb)
         on conflict (item_id) do nothing`,
        [r.item_id, r.collection, r.source_id, r.subject, r.stem, JSON.stringify(r.options), r.answer_index, JSON.stringify(r.flags), JSON.stringify(r.provenance)],
      );
      inserted += res.rowCount ?? res.affectedRows ?? 0;
    }
    await client.query('commit');
  } catch (err) {
    await client.query('rollback').catch(() => {});
    throw fail(`reserve insert failed: ${err.code ?? ''} ${err.message}`.trim());
  }
  return {inserted, unchanged: rows.length - inserted};
}

function parseArgs(argv) {
  const opts = {file: null, db: null, agent: null, dryRun: false, includeNeetPg: false, help: false};
  const takeValue = (i, flag) => {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) throw fail(`${flag} needs a value`);
    return v;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--include-neet-pg') opts.includeNeetPg = true;
    else if (a === '--file') opts.file = takeValue(i++, a);
    else if (a === '--db') opts.db = takeValue(i++, a);
    else if (a === '--agent') opts.agent = takeValue(i++, a);
    else throw fail(`unknown argument: ${a}`);
  }
  return opts;
}

const USAGE = `Usage:
  node ops/import-medmcqa.mjs --file <MedMCQA-final-merge.jsonl> [--dry-run] [--include-neet-pg]
  node ops/import-medmcqa.mjs --file <path> --db <postgres-url> --agent <agent-member-uuid>`;

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log(USAGE);
    return 0;
  }
  if (!opts.file) throw fail('--file is required');
  if (!opts.dryRun) {
    if (!opts.db) throw fail('--db is required (or use --dry-run)');
    if (!UUID_RE.test(opts.agent ?? '')) throw fail('--agent must be a member UUID (or use --dry-run)');
  }
  const records = parseBank(await readFile(opts.file, 'utf8'));
  const existing = JSON.parse(await readFile(CONCEPTS_PATH, 'utf8'));
  const {plan, prep} = planMedmcqa(records, existing, {includeNeetPg: opts.includeNeetPg});
  console.log(`records: ${prep.stats.records}`);
  console.log(`NEET PG dev split kept apart (question_reserve.past_exam_questions): ${prep.stats.reserved}`);
  console.log(`questions on existing concepts: ${prep.stats.mappedToExistingConcepts} (${prep.stats.existingConcepts} concepts)`);
  console.log(`MedMCQA sets: ${prep.stats.medmcqaSets}`);
  console.log(`questions in plan: ${plan.stats.questions} in ${plan.stats.packets} packets`);
  console.log(`skipped: ${plan.skipped.length}`);
  for (const s of plan.skipped.slice(0, 20)) console.log(`  skipped ${s.id}: ${s.reason}`);
  if (opts.dryRun) {
    console.log('dry run: nothing written');
    return 0;
  }
  const client = new pg.Client({connectionString: opts.db});
  await client.connect();
  try {
    const result = await importInto(client, plan, {agent: opts.agent});
    const inserted = result.packets.reduce((n, p) => n + p.inserted, 0);
    const unchanged = result.packets.reduce((n, p) => n + p.unchanged, 0);
    console.log(`concepts upserted: ${result.conceptsUpserted}; packets: ${result.packets.length}; inserted ${inserted}, unchanged ${unchanged}`);
    const reserved = await importReserve(client, reserveRows(prep.reserve));
    console.log(`reserve: inserted ${reserved.inserted}, unchanged ${reserved.unchanged}`);
  } finally {
    await client.end();
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      console.error(err.userError ? err.message : `import failed: ${err.code ?? 'error'}`);
      if (!err.userError) console.error('Re-run to continue; committed packets are kept.');
      process.exitCode = 1;
    },
  );
}
