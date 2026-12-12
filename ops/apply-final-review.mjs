// Applies the final review round (docs/FINAL-REVIEW.md): reviews/final/<CODE>-<from>-<to>.jsonl for
// questions and reviews/final/CARDS-<from>-<to>.jsonl for concept cards.
//
//   keep: approve the current version as the external reviewer.
//   fix:  the admin writes the corrected text as a new version (study_api.revise_in_review, logged
//         with the reviewer's note), then the external reviewer approves that version.
//   drop: the admin quarantines the item, so it is never released (reversible; no answer is invented).
//
// Usage:
//   node ops/apply-final-review.mjs --reviewer UUID --admin UUID [--dir reviews/final] [--dry-run] [--concurrency 6]
//   node ops/apply-final-review.mjs --write-bank [--dir reviews/final]
//     Writes the fixes into data/content/normalized (questions/<CODE>.jsonl and concepts.json) and adds
//     the flag held_editorial to dropped questions, so the bank matches the database. No database access.
//
// An item is touched only if it is in review and its stored text is the bank text the reviewer saw
// (or, on a rerun, already the corrected text). A question approval needs the reviewer's answer to equal
// the key. Items held by a release flag stay in review (the database refuses AI approval for them).
// Output: one JSON summary of counts. Never prints question text.
import pg from 'pg';
import {readFile, readdir, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {ownerUrl} from './staging-owner.mjs';
import {submitReview, reviewerModel} from './ai-review.mjs';
import {sameQuestion} from './import-external-review.mjs';

const ROOT = new URL('../', import.meta.url);
const QDIR = new URL('data/content/normalized/questions/', ROOT);
const CONCEPTS = new URL('data/content/normalized/concepts.json', ROOT);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (m) => Object.assign(new Error(m), {usage: true});
const str = (s) => typeof s === 'string' && s.trim().length > 0;

export function fixedQuestion(body, fix) {
  if (!fix || typeof fix !== 'object' || !Object.keys(fix).length) return null;
  if (Object.keys(fix).some((k) => !['stem', 'options', 'answerIndex'].includes(k))) return null;
  const next = {...body};
  if ('stem' in fix) { if (!str(fix.stem)) return null; next.stem = fix.stem; }
  if ('options' in fix) {
    const o = fix.options;
    if (!Array.isArray(o) || o.length !== body.options.length) return null;
    if (o.some((x) => !x || Object.keys(x).sort().join() !== 'rationale,text' || !str(x.text) || !str(x.rationale))) return null;
    next.options = o.map((x) => ({text: x.text, rationale: x.rationale}));
  }
  if ('answerIndex' in fix) {
    if (!Number.isInteger(fix.answerIndex) || fix.answerIndex < 0 || fix.answerIndex >= next.options.length) return null;
    next.answerIndex = fix.answerIndex;
  }
  return next;
}

export function fixedCard(body, fix) {
  if (!fix || typeof fix !== 'object' || !Object.keys(fix).length) return null;
  if (Object.keys(fix).some((k) => !['core', 'trap'].includes(k))) return null;
  if (Object.values(fix).some((v) => !str(v))) return null;
  return {...body, ...fix};
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Decides what to do with one row, given the current in-review version (or none) and the bank entry.
export function planRow(kind, row, cur, bankEntry) {
  const d = row?.decision;
  if (!['keep', 'fix', 'drop'].includes(d)) return {skip: 'invalid'};
  if (!cur) return {skip: 'not_in_review'};
  if (kind === 'question') {
    if (!bankEntry) return {skip: 'not_in_bank'};
    if (d === 'drop') return sameQuestion(cur.body, bankEntry) ? {action: 'drop'} : {skip: 'changed'};
    if (d === 'keep') {
      if (!sameQuestion(cur.body, bankEntry)) return {skip: 'changed'};
      return row.answer === cur.body.answerIndex ? {action: 'approve', answer: row.answer} : {skip: 'answer_not_key'};
    }
    const done = fixedQuestion(bankEntry, row.fix);
    if (!done) return {skip: 'invalid_fix'};
    if (row.answer !== done.answerIndex) return {skip: 'answer_not_key'};
    // A rerun: the stored version may already be the corrected one.
    if (sameQuestion(cur.body, done)) return {action: 'approve', answer: row.answer};
    if (!sameQuestion(cur.body, bankEntry)) return {skip: 'changed'};
    return {action: 'revise_approve', body: fixedQuestion(cur.body, row.fix), answer: row.answer};
  }
  // card
  if (!bankEntry) return {skip: 'not_in_bank'};
  const bank = {core: bankEntry.card.core, trap: bankEntry.card.trap};
  const isBank = cur.body.core === bank.core && cur.body.trap === bank.trap;
  if (d === 'fix') {
    const done = fixedCard(bank, row.fix);
    if (!done) return {skip: 'invalid_fix'};
    if (cur.body.core === done.core && cur.body.trap === done.trap) return {action: 'approve', answer: null};
    return isBank ? {action: 'revise_approve', body: fixedCard(cur.body, row.fix), answer: null} : {skip: 'changed'};
  }
  if (!isBank) return {skip: 'changed'};
  return d === 'drop' ? {action: 'drop'} : {action: 'approve', answer: null};
}

// The bank files are written by Python's json.dumps(ensure_ascii=False): ", " and ": " separators,
// non-ASCII kept as is. pyDumps reproduces that byte for byte, so rewriting a file changes only edited rows.
export function pyDumps(x, indent = null, level = 0) {
  if (x === null || typeof x !== 'object') {
    if (typeof x === 'number' && !Number.isInteger(x)) throw new Error('non-integer numbers are not expected in the bank');
    return JSON.stringify(x);
  }
  const arr = Array.isArray(x);
  const items = arr ? x.map((v) => pyDumps(v, indent, level + 1)) : Object.entries(x).map(([k, v]) => `${JSON.stringify(k)}: ${pyDumps(v, indent, level + 1)}`);
  const [o, c] = arr ? ['[', ']'] : ['{', '}'];
  if (!items.length) return o + c;
  if (indent === null) return o + items.join(', ') + c;
  const pad = ' '.repeat(indent * (level + 1));
  return `${o}\n${pad}${items.join(`,\n${pad}`)}\n${' '.repeat(indent * level)}${c}`;
}

export async function readRows(dir) {
  const out = {question: [], card: []};
  for (const f of (await readdir(dir)).filter((f) => f.endsWith('.jsonl')).sort()) {
    const kind = f.startsWith('CARDS-') ? 'card' : 'question';
    (await readFile(path.join(dir, f), 'utf8')).split('\n').forEach((l, i) => {
      if (!l.trim()) return;
      try { out[kind].push(JSON.parse(l)); } catch { throw fail(`${f} line ${i + 1} is not valid JSON`); }
    });
  }
  return out;
}

export async function loadBank() {
  const files = new Map();
  const byId = new Map();
  for (const f of (await readdir(QDIR)).filter((f) => f.endsWith('.jsonl')).sort()) {
    const rows = (await readFile(new URL(f, QDIR), 'utf8')).split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
    files.set(f, rows);
    for (const q of rows) byId.set(q.id, q);
  }
  const concepts = JSON.parse(await readFile(CONCEPTS, 'utf8'));
  return {files, byId, concepts, cards: new Map(concepts.map((c) => [c.conceptId, c]))};
}

const summary = (decision, note) => `model: external-1\nfinal review: ${decision}\nnote: ${String(note ?? '').trim().slice(0, 300) || '(none)'}`;

export async function asLead(pool, admin, fn) {
  const c = await pool.connect();
  c.on('error', () => {}); // a dropped connection fails the query in hand, not the process
  try {
    await c.query('begin');
    await c.query('set local role recall_lead');
    await c.query("select set_config('request.jwt.claims', json_build_object('sub', $1::text)::text, true)", [admin]);
    const out = await fn(c);
    await c.query('commit');
    return out;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

export async function run({db = process.env.STAGING_OWNER_DATABASE_URL, reviewer, admin, dir = 'reviews/final', dryRun = false, concurrency = 6}) {
  if (!UUID_RE.test(reviewer ?? '') || !UUID_RE.test(admin ?? '')) throw fail('--reviewer and --admin must be member uuids');
  const [rows, bank] = await Promise.all([readRows(dir), loadBank()]);
  const pool = new pg.Pool({connectionString: ownerUrl(db), max: concurrency});
  // An idle connection that drops must not end the run; the next query opens a new one.
  pool.on('error', () => {});
  const out = {planned: {}, skipped: {}, done: {approved: 0, revised: 0, quarantined: 0, held: 0, failed: 0}};
  const count = (o, k) => { o[k] = (o[k] ?? 0) + 1; };
  try {
    await reviewerModel(pool, reviewer);
    const {rows: cur} = await pool.query(`select i.id as item_id, i.kind, v.id as version_id, v.body
      from gate.items i join gate.versions v on v.id = i.current_version_id join gate.status s on s.id = i.id
      where s.status = 'in_review' and i.purpose = 'normal' and i.quarantined_at is null and i.retired_at is null`);
    const q = new Map(), n = new Map();
    for (const r of cur) (r.kind === 'question' ? q.set(r.body.itemId, r) : n.set(r.body.conceptId, r));
    const work = [];
    for (const [kind, list] of [['question', rows.question], ['card', rows.card]]) {
      for (const row of list) {
        const key = kind === 'question' ? row.id : row.conceptId;
        const c = (kind === 'question' ? q : n).get(key);
        const p = planRow(kind, row, c, kind === 'question' ? bank.byId.get(key) : bank.cards.get(key));
        if (p.skip) { count(out.skipped, `${kind}:${p.skip}`); continue; }
        count(out.planned, `${kind}:${p.action}`);
        work.push({...p, kind, row, cur: c});
      }
    }
    if (dryRun) return out;
    const apply = async (w) => {
      if (w.action === 'drop') {
        await asLead(pool, admin, (c) => c.query('select study_api.quarantine($1::uuid)', [w.cur.item_id]));
        out.done.quarantined += 1;
        return;
      }
      let versionId = w.cur.version_id;
      if (w.action === 'revise_approve') {
        versionId = await asLead(pool, admin, async (c) => (await c.query('select study_api.revise_in_review($1::uuid, $2::uuid, $3::jsonb, $4) as v',
          [w.cur.item_id, w.cur.version_id, JSON.stringify(w.body), `final review fix: ${String(w.row.note ?? '').trim().slice(0, 900) || 'corrected'}`])).rows[0].v);
        out.done.revised += 1;
      }
      const r = await submitReview(pool, reviewer, versionId, 'approve', summary(w.row.decision, w.row.note), w.answer);
      if (r === 'stale') out.done.held += 1; else out.done.approved += 1;
    };
    let next = 0;
    const worker = async () => {
      while (next < work.length) {
        const w = work[next++];
        // A dropped connection fails only this item; a rerun picks it up (each step is its own transaction).
        try { await apply(w); } catch (e) {
          if (e.code) throw e;
          out.done.failed += 1;
        }
      }
    };
    await Promise.all(Array.from({length: Math.max(1, Math.min(concurrency, 16))}, worker));
    return out;
  } finally {
    await pool.end();
  }
}

// Brings the bank files in line with the decisions (fixes applied, drops held).
export async function writeBank({dir = 'reviews/final'} = {}) {
  const [rows, bank] = await Promise.all([readRows(dir), loadBank()]);
  const out = {questionsFixed: 0, questionsHeld: 0, cardsFixed: 0, skipped: 0};
  const qd = new Map(rows.question.map((r) => [r.id, r]));
  for (const [f, list] of bank.files) {
    let changed = false;
    for (const qq of list) {
      const r = qd.get(qq.id);
      if (!r) continue;
      if (r.decision === 'fix') {
        const t = fixedQuestion({stem: qq.stem, options: qq.options.map((o) => ({text: o.text, rationale: o.rationale})), answerIndex: qq.answerIndex}, r.fix);
        if (!t || r.answer !== t.answerIndex) { out.skipped += 1; continue; }
        qq.stem = t.stem; qq.options = qq.options.map((o, i) => ({...o, text: t.options[i].text, rationale: t.options[i].rationale})); qq.answerIndex = t.answerIndex;
        out.questionsFixed += 1; changed = true;
      } else if (r.decision === 'drop') {
        qq.flags = [...new Set([...(qq.flags ?? []), 'held_editorial'])];
        out.questionsHeld += 1; changed = true;
      }
    }
    if (changed) await writeFile(new URL(f, QDIR), list.map((x) => pyDumps(x)).join('\n') + '\n');
  }
  let cardsChanged = false;
  for (const r of rows.card) {
    const c = bank.cards.get(r.conceptId);
    if (!c || r.decision !== 'fix') continue;
    const t = fixedCard({core: c.card.core, trap: c.card.trap}, r.fix);
    if (!t) { out.skipped += 1; continue; }
    c.card.core = t.core; c.card.trap = t.trap; out.cardsFixed += 1; cardsChanged = true;
  }
  if (cardsChanged) await writeFile(CONCEPTS, pyDumps(bank.concepts, 1));
  return out;
}

export function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') o.dryRun = true;
    else if (a === '--write-bank') o.writeBank = true;
    else if (['--reviewer', '--admin', '--dir', '--db', '--concurrency'].includes(a)) o[a.slice(2)] = argv[++i];
    else throw fail(`unknown argument ${a}`);
  }
  if (o.concurrency) o.concurrency = Number(o.concurrency);
  return o;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const o = parseArgs(process.argv.slice(2));
    console.log(JSON.stringify(o.writeBank ? await writeBank(o) : await run(o)));
  } catch (e) {
    console.error(e.usage ? e.message : `stopped: ${e.code ?? 'error'} ${e.message ?? ''}`.slice(0, 300));
    process.exitCode = 1;
  }
}
