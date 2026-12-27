// Applies the rejected-items round (docs/REJECTED-REVIEW.md): reviews/rejected/questions.jsonl and
// reviews/rejected/cards-*.jsonl. These are the items an AI reviewer rejected; a reject is final for a
// version, so every kept or fixed item gets a new version that is then reviewed afresh.
//
//   keep: the admin writes the same text as a new version (study_api.revise_rejected), the clearable
//         release flags on it are cleared citing the review, and the reviewer approves it.
//   fix:  the same, with the corrected text. A fix that rewrites the stem also takes off image_ref.
//   drop: the admin quarantines the item (reversible).
//
// Usage:
//   node ops/apply-rejected-review.mjs --reviewer UUID --admin UUID [--dir reviews/rejected] [--dry-run] [--concurrency 6]
//   node ops/apply-rejected-review.mjs --write-bank [--dir reviews/rejected]
//
// An item is touched only if its stored text is the bank text the reviewer saw (still rejected), or already
// the new version (a rerun: in review or approved). Each step is its own transaction, so a rerun picks up
// whatever a dropped connection left. Output: one JSON summary of counts. Never prints item text.
import pg from "pg";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { ownerUrl } from "./staging-owner.mjs";
import { reviewerModel } from "./ai-review.mjs";
import {
  UUID_RE,
  fail,
  sameQuestion,
  fixedCard,
  heldTarget,
  loadBank,
  patchBank,
  parseArgs,
  runPool,
  finishHold,
  applyItem,
  runCli,
} from "./review-apply-lib.mjs";

export async function readRejected(dir) {
  const out = { question: [], card: [] };
  for (const f of (await readdir(dir))
    .filter((f) => f.endsWith(".jsonl"))
    .sort()) {
    const kind = f.startsWith("cards-")
      ? "card"
      : f === "questions.jsonl"
        ? "question"
        : null;
    if (!kind) continue;
    (await readFile(path.join(dir, f), "utf8")).split("\n").forEach((l, i) => {
      if (!l.trim()) return;
      let r;
      try {
        r = JSON.parse(l);
      } catch {
        throw fail(`${f} line ${i + 1} is not valid JSON`);
      }
      if (kind === "card")
        r = { ...r, conceptId: String(r.item ?? "").replace(/^C-/, "") };
      out[kind].push(r);
    });
  }
  return out;
}

const sameCard = (a, b) => a.core === b.core && a.trap === b.trap;

// The body the item should end with, from the bank text the reviewer saw; null if the fix is unusable.
function target(kind, row, base) {
  if (row.decision === "keep") return base;
  if (kind === "question") return heldTarget(base, row.fix);
  return fixedCard(base, row.fix);
}

// Decides what to do with one row, given the current version (with its status) and the bank entry.
export function planRejected(kind, row, cur, bankEntry) {
  const d = row?.decision;
  if (!["keep", "fix", "drop"].includes(d)) return { skip: "invalid" };
  if (!cur) return { skip: "not_current" };
  if (!bankEntry) return { skip: "not_in_bank" };
  const bank =
    kind === "question"
      ? bankEntry
      : { core: bankEntry.card.core, trap: bankEntry.card.trap };
  const isBank =
    kind === "question"
      ? sameQuestion(cur.body, bank)
      : sameCard(cur.body, bank);
  if (d === "drop")
    return cur.status === "rejected" && isBank
      ? { action: "drop" }
      : { skip: "changed" };
  if (cur.status === "rejected") {
    if (!isBank) return { skip: "changed" };
    // Built on the stored body so fields the bank does not carry are kept.
    const t = target(kind, row, cur.body);
    if (!t) return { skip: "invalid_fix" };
    if (kind === "question" && row.answer !== t.answerIndex)
      return { skip: "answer_not_key" };
    return {
      action: "revise_finish",
      body: t,
      answer: kind === "question" ? row.answer : null,
    };
  }
  // A rerun: the new version is already written.
  const want = target(
    kind,
    row,
    kind === "question" ? { ...bank, flags: cur.body.flags } : bank,
  );
  if (!want) return { skip: "invalid_fix" };
  const done =
    kind === "question"
      ? sameQuestion(cur.body, want) &&
        (row.decision === "keep" ||
          !("stem" in row.fix) ||
          !(cur.body.flags ?? []).includes("image_ref"))
      : sameCard(cur.body, want);
  if (!done) return { skip: "changed" };
  if (kind === "question" && row.answer !== cur.body.answerIndex)
    return { skip: "answer_not_key" };
  return { action: "finish", answer: kind === "question" ? row.answer : null };
}

const summary = (model, decision, note) =>
  `model: ${model}\nrejected-items review: ${decision}\nnote: ${
    String(note ?? "")
      .trim()
      .slice(0, 300) || "(none)"
  }`;

export async function run({
  db = process.env.STAGING_OWNER_DATABASE_URL,
  reviewer,
  admin,
  dir = "reviews/rejected",
  dryRun = false,
  concurrency = 6,
}) {
  if (!UUID_RE.test(reviewer ?? "") || !UUID_RE.test(admin ?? ""))
    throw fail("--reviewer and --admin must be member uuids");
  const [rows, bank] = await Promise.all([readRejected(dir), loadBank()]);
  const pool = new pg.Pool({
    connectionString: ownerUrl(db),
    max: concurrency,
  });
  pool.on("error", () => {});
  const out = {
    planned: {},
    skipped: {},
    done: {
      approved: 0,
      revised: 0,
      cleared: 0,
      quarantined: 0,
      stillHeld: 0,
      failed: 0,
    },
  };
  const count = (o, k) => {
    o[k] = (o[k] ?? 0) + 1;
  };
  try {
    const model = await reviewerModel(pool, reviewer);
    const { rows: cur } =
      await pool.query(`select i.id as item_id, i.kind, v.id as version_id, v.body, s.status
      from gate.items i join gate.versions v on v.id = i.current_version_id join gate.status s on s.id = i.id
      where i.purpose = 'normal' and i.quarantined_at is null and i.retired_at is null
        and s.status in ('rejected', 'in_review', 'approved')`);
    const q = new Map(),
      n = new Map();
    for (const r of cur)
      r.kind === "question"
        ? q.set(r.body.itemId, r)
        : n.set(r.body.conceptId, r);
    const work = [];
    for (const [kind, list] of [
      ["question", rows.question],
      ["card", rows.card],
    ]) {
      for (const row of list) {
        const key = kind === "question" ? row.id : row.conceptId;
        const c = (kind === "question" ? q : n).get(key);
        const p = planRejected(
          kind,
          row,
          c,
          kind === "question" ? bank.byId.get(key) : bank.cards.get(key),
        );
        if (p.skip) {
          count(out.skipped, `${kind}:${p.skip}`);
          continue;
        }
        count(out.planned, `${kind}:${p.action}`);
        work.push({ ...p, kind, row, cur: c });
      }
    }
    if (dryRun) return out;

    await runPool(
      work,
      concurrency,
      (item) =>
        applyItem({
          pool,
          admin,
          item,
          done: out.done,
          reviseAction: "revise_finish",
          reviseFn: "revise_rejected",
          reviseNote: (w) =>
            `rejected-items review ${w.row.decision}: ${
              String(w.row.note ?? "")
                .trim()
                .slice(0, 900) || "reviewed"
            }`,
          afterRevise: (w, versionId) =>
            finishHold({
              pool,
              admin,
              reviewer,
              item: w,
              versionId,
              done: out.done,
              holdNote: (r) =>
                `rejected-items review ${r.decision}: ${
                  String(r.note ?? "")
                    .trim()
                    .slice(0, 900) || "(no note)"
                }`,
              reviewSummary: (r) => summary(model, r.decision, r.note),
            }),
        }),
      {
        onError: () => {
          out.done.failed += 1;
        },
      },
    );
    return out;
  } finally {
    await pool.end();
  }
}

// Brings the bank in line: question fixes (image_ref dropped where the stem was rewritten), held_editorial
// on dropped questions, card fixes in concepts.json.
export async function writeBank({ dir = "reviews/rejected" } = {}) {
  const [rows, bank] = await Promise.all([readRejected(dir), loadBank()]);
  return patchBank({
    rows,
    bank,
    transformQuestion: heldTarget,
    dropKey: "questionsDropped",
    updateCards: true,
  });
}

await runCli(import.meta.url, (argv) => {
  const o = parseArgs(argv);
  return o.writeBank ? writeBank(o) : run(o);
});
