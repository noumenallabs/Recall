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
import pg from "pg";
import { ownerUrl } from "./staging-owner.mjs";
import { reviewerModel } from "./ai-review.mjs";
import {
  UUID_RE,
  fail,
  sameQuestion,
  heldTarget,
  readRows,
  loadBank,
  patchBank,
  parseArgs,
  runPool,
  finishHold,
  applyItem,
  runCli,
} from "./review-apply-lib.mjs";

export { heldTarget };

const sameHeld = (a, b) =>
  sameQuestion(a, b) &&
  JSON.stringify(a.flags ?? []) === JSON.stringify(b.flags ?? []);

// Decides what to do with one row, given the current version (or none) and the bank entry.
export function planHeld(row, cur, bankEntry) {
  const d = row?.decision;
  if (!["keep", "fix", "drop"].includes(d)) return { skip: "invalid" };
  if (!cur) return { skip: "not_current" };
  if (!bankEntry) return { skip: "not_in_bank" };
  if (d === "drop")
    return sameQuestion(cur.body, bankEntry)
      ? { action: "drop" }
      : { skip: "changed" };
  if (d === "keep") {
    if (!sameQuestion(cur.body, bankEntry)) return { skip: "changed" };
    if (row.answer !== cur.body.answerIndex) return { skip: "answer_not_key" };
    return (cur.body.flags ?? []).includes("image_ref")
      ? { skip: "image_ref_needs_fix" }
      : { action: "finish", answer: row.answer };
  }
  const done = heldTarget(bankEntry, row.fix);
  if (!done) return { skip: "invalid_fix" };
  if (row.answer !== done.answerIndex) return { skip: "answer_not_key" };
  if (sameHeld(cur.body, done)) return { action: "finish", answer: row.answer };
  if (!sameQuestion(cur.body, bankEntry)) return { skip: "changed" };
  return {
    action: "revise_finish",
    body: heldTarget(cur.body, row.fix),
    answer: row.answer,
  };
}

const summary = (decision, note) =>
  `model: external-1\nheld review: ${decision}\nnote: ${
    String(note ?? "")
      .trim()
      .slice(0, 300) || "(none)"
  }`;

export async function run({
  db = process.env.STAGING_OWNER_DATABASE_URL,
  reviewer,
  admin,
  dir = "reviews/held",
  dryRun = false,
  concurrency = 6,
}) {
  if (!UUID_RE.test(reviewer ?? "") || !UUID_RE.test(admin ?? ""))
    throw fail("--reviewer and --admin must be member uuids");
  const [{ question: rows }, bank] = await Promise.all([
    readRows(dir),
    loadBank(),
  ]);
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
    await reviewerModel(pool, reviewer);
    const { rows: cur } =
      await pool.query(`select i.id as item_id, v.id as version_id, v.body, s.status
      from gate.items i join gate.versions v on v.id = i.current_version_id join gate.status s on s.id = i.id
      where i.kind = 'question' and i.purpose = 'normal' and i.quarantined_at is null and i.retired_at is null
        and s.status in ('in_review', 'approved')`);
    const byId = new Map(cur.map((r) => [r.body.itemId, r]));
    const work = [];
    for (const row of rows) {
      const c = byId.get(row.id);
      const p = planHeld(row, c, bank.byId.get(row.id));
      if (p.skip) {
        count(out.skipped, p.skip);
        continue;
      }
      count(out.planned, p.action);
      work.push({ ...p, row, cur: c });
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
          reviseFn: (w) =>
            w.cur.status === "approved"
              ? "revise_approved"
              : "revise_in_review",
          reviseNote: (w) =>
            `held review fix: ${
              String(w.row.note ?? "")
                .trim()
                .slice(0, 900) || "corrected"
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
                `${r.decision}: ${
                  String(r.note ?? "")
                    .trim()
                    .slice(0, 900) || "(no note)"
                }`,
              reviewSummary: (r) => summary(r.decision, r.note),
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

// Brings the bank files in line with the decisions: fixes applied, image_ref dropped where the stem was
// rewritten, held_editorial added to dropped questions. The other flags stay; the database records why
// they no longer hold a question back.
export async function writeBank({ dir = "reviews/held" } = {}) {
  const [rows, bank] = await Promise.all([readRows(dir), loadBank()]);
  return patchBank({
    rows,
    bank,
    transformQuestion: heldTarget,
    dropKey: "questionsDropped",
    updateCards: false,
  });
}

await runCli(import.meta.url, (argv) => {
  const o = parseArgs(argv);
  return o.writeBank ? writeBank(o) : run(o);
});
