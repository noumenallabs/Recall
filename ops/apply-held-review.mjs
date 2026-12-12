// Applies the held-questions round (docs/HELD-REVIEW.md): reviews/held/<CODE>-<from>-<to>.jsonl.
// The owner decided there is no human step, so the AI verdict is the last check for these flags.
//
//   keep: the admin clears each flag that allows it (key_doubtful, multi_key, chatgpt_clinical_gate) on the
//         current version, citing the review (study_api.resolve_release_hold_ai). If the question is still in
//         review, External reviewer 1 then approves it. An image_ref question cannot be kept: it stays held.
//   fix:  the admin writes the corrected text as a new version (revise_in_review or revise_approved). If the
//         fix rewrites the stem, the image_ref flag is taken off the new version. Then the flags are cleared
//         on that version and External reviewer 1 approves it.
//   drop: the admin quarantines the question (reversible).
//
// Usage:
//   node ops/apply-held-review.mjs --reviewer UUID --admin UUID [--dir reviews/held] [--dry-run] [--concurrency 6]
//   node ops/apply-held-review.mjs --write-bank [--dir reviews/held]
//
// A question is touched only if its stored text is the bank text the reviewer saw, or already the corrected
// text (a rerun). Each step is its own transaction, so a rerun picks up whatever a dropped connection left.
// Output: one JSON summary of counts. Never prints question text.
import pg from 'pg';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {ownerUrl} from './staging-owner.mjs';
import {submitReview, reviewerModel} from './ai-review.mjs';
import {sameQuestion} from './import-external-review.mjs';
import {fixedQuestion, readRows, loadBank, asLead, pyDumps, parseArgs} from './apply-final-review.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const QDIR = new URL('../data/content/normalized/questions/', import.meta.url);
const CLEARABLE = ['key_doubtful', 'multi_key', 'chatgpt_clinical_gate'];
const fail = (m) => Object.assign(new Error(m), {usage: true});

// The corrected body. A fix that rewrites the stem also answers image_ref (the stem must now stand alone).
export function heldTarget(body, fix) {
  const t = fixedQuestion(body, fix);
  if (!t) return null;
  if ('stem' in fix && Array.isArray(t.flags)) t.flags = t.flags.filter((f) => f !== 'image_ref');
  return t;
}

const sameHeld = (a, b) => sameQuestion(a, b) && JSON.stringify(a.flags ?? []) === JSON.stringify(b.flags ?? []);

// Decides what to do with one row, given the current version (or none) and the bank entry.
export function planHeld(row, cur, bankEntry) {
  const d = row?.decision;
  if (!['keep', 'fix', 'drop'].includes(d)) return {skip: 'invalid'};
  if (!cur) return {skip: 'not_current'};
  if (!bankEntry) return {skip: 'not_in_bank'};
  if (d === 'drop') return sameQuestion(cur.body, bankEntry) ? {action: 'drop'} : {skip: 'changed'};
  if (d === 'keep') {
    if (!sameQuestion(cur.body, bankEntry)) return {skip: 'changed'};
    if (row.answer !== cur.body.answerIndex) return {skip: 'answer_not_key'};
    return (cur.body.flags ?? []).includes('image_ref') ? {skip: 'image_ref_needs_fix'} : {action: 'finish', answer: row.answer};
  }
  const done = heldTarget(bankEntry, row.fix);
  if (!done) return {skip: 'invalid_fix'};
  if (row.answer !== done.answerIndex) return {skip: 'answer_not_key'};
  if (sameHeld(cur.body, done)) return {action: 'finish', answer: row.answer};
  if (!sameQuestion(cur.body, bankEntry)) return {skip: 'changed'};
  return {action: 'revise_finish', body: heldTarget(cur.body, row.fix), answer: row.answer};
}

const summary = (decision, note) => `model: external-1\nheld review: ${decision}\nnote: ${String(note ?? '').trim().slice(0, 300) || '(none)'}`;

export async function run({db = process.env.STAGING_OWNER_DATABASE_URL, reviewer, admin, dir = 'reviews/held', dryRun = false, concurrency = 6}) {
  if (!UUID_RE.test(reviewer ?? '') || !UUID_RE.test(admin ?? '')) throw fail('--reviewer and --admin must be member uuids');
  const [{question: rows}, bank] = await Promise.all([readRows(dir), loadBank()]);
  const pool = new pg.Pool({connectionString: ownerUrl(db), max: concurrency});
  pool.on('error', () => {});
  const out = {planned: {}, skipped: {}, done: {approved: 0, revised: 0, cleared: 0, quarantined: 0, stillHeld: 0, failed: 0}};
  const count = (o, k) => { o[k] = (o[k] ?? 0) + 1; };
  try {
    await reviewerModel(pool, reviewer);
    const {rows: cur} = await pool.query(`select i.id as item_id, v.id as version_id, v.body, s.status
      from gate.items i join gate.versions v on v.id = i.current_version_id join gate.status s on s.id = i.id
      where i.kind = 'question' and i.purpose = 'normal' and i.quarantined_at is null and i.retired_at is null
        and s.status in ('in_review', 'approved')`);
    const byId = new Map(cur.map((r) => [r.body.itemId, r]));
    const work = [];
    for (const row of rows) {
      const c = byId.get(row.id);
      const p = planHeld(row, c, bank.byId.get(row.id));
      if (p.skip) { count(out.skipped, p.skip); continue; }
      count(out.planned, p.action);
      work.push({...p, row, cur: c});
    }
    if (dryRun) return out;

    // Clears what the AI verdict may clear on one version, then approves it if it is in review.
    const finish = async (w, versionId) => {
      const {rows: [v]} = await pool.query(`select gate.release_blockers(v.id, v.body) b, s.status,
          exists(select 1 from gate.reviews r where r.version_id = v.id and r.reviewer_id = $2) reviewed
        from gate.versions v join gate.items i on i.current_version_id = v.id join gate.status s on s.id = i.id where v.id = $1`, [versionId, reviewer]);
      for (const flag of v.b.filter((f) => CLEARABLE.includes(f))) {
        await asLead(pool, admin, (c) => c.query('select study_api.resolve_release_hold_ai($1::uuid, $2, $3)',
          [versionId, flag, `${w.row.decision}: ${String(w.row.note ?? '').trim().slice(0, 900) || '(no note)'}`]));
        out.done.cleared += 1;
      }
      if (v.b.some((f) => !CLEARABLE.includes(f))) { out.done.stillHeld += 1; return; }
      if (v.status === 'in_review' && !v.reviewed) {
        const r = await submitReview(pool, reviewer, versionId, 'approve', summary(w.row.decision, w.row.note), w.answer);
        if (r === 'stale') out.done.stillHeld += 1; else out.done.approved += 1;
      }
    };
    const apply = async (w) => {
      if (w.action === 'drop') {
        await asLead(pool, admin, (c) => c.query('select study_api.quarantine($1::uuid)', [w.cur.item_id]));
        out.done.quarantined += 1;
        return;
      }
      let versionId = w.cur.version_id;
      if (w.action === 'revise_finish') {
        const fn = w.cur.status === 'approved' ? 'revise_approved' : 'revise_in_review';
        versionId = await asLead(pool, admin, async (c) => (await c.query(`select study_api.${fn}($1::uuid, $2::uuid, $3::jsonb, $4) as v`,
          [w.cur.item_id, w.cur.version_id, JSON.stringify(w.body), `held review fix: ${String(w.row.note ?? '').trim().slice(0, 900) || 'corrected'}`])).rows[0].v);
        out.done.revised += 1;
      }
      await finish(w, versionId);
    };
    let next = 0;
    const worker = async () => {
      while (next < work.length) {
        const w = work[next++];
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

// Brings the bank files in line with the decisions: fixes applied, image_ref dropped where the stem was
// rewritten, held_editorial added to dropped questions. The other flags stay; the database records why
// they no longer hold a question back.
export async function writeBank({dir = 'reviews/held'} = {}) {
  const [{question: rows}, bank] = await Promise.all([readRows(dir), loadBank()]);
  const out = {questionsFixed: 0, questionsDropped: 0, skipped: 0};
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const [f, list] of bank.files) {
    let changed = false;
    for (const q of list) {
      const r = byId.get(q.id);
      if (!r) continue;
      if (r.decision === 'fix') {
        const t = heldTarget({stem: q.stem, options: q.options.map((o) => ({text: o.text, rationale: o.rationale})), answerIndex: q.answerIndex, flags: q.flags ?? []}, r.fix);
        if (!t || r.answer !== t.answerIndex) { out.skipped += 1; continue; }
        q.stem = t.stem; q.options = q.options.map((o, i) => ({...o, text: t.options[i].text, rationale: t.options[i].rationale})); q.answerIndex = t.answerIndex;
        if ('flags' in q) q.flags = t.flags;
        out.questionsFixed += 1; changed = true;
      } else if (r.decision === 'drop') {
        q.flags = [...new Set([...(q.flags ?? []), 'held_editorial'])];
        out.questionsDropped += 1; changed = true;
      }
    }
    if (changed) await writeFile(new URL(f, QDIR), list.map((x) => pyDumps(x)).join('\n') + '\n');
  }
  return out;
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
