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
import {
  sameQuestion,
  heldTarget,
  readRows,
  loadBank,
  patchBank,
  finishHold,
  formatReviewSummary,
  runReviewApply,
  runReviewCli,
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

export async function run({
  db = process.env.STAGING_OWNER_DATABASE_URL,
  reviewer,
  admin,
  dir = "reviews/held",
  dryRun = false,
  concurrency = 6,
}) {
  return runReviewApply({
    db,
    reviewer,
    admin,
    dir,
    dryRun,
    concurrency,
    statuses: ["in_review", "approved"],
    kindFilter: "question",
    kinds: ["question"],
    prefixCounters: false,
    done: {
      approved: 0,
      revised: 0,
      cleared: 0,
      quarantined: 0,
      stillHeld: 0,
      failed: 0,
    },
    plan: (_kind, row, cur, bankEntry) => planHeld(row, cur, bankEntry),
    reviseAction: "revise_finish",
    reviseFn: (w) =>
      w.cur.status === "approved" ? "revise_approved" : "revise_in_review",
    reviseNote: (w) =>
      `held review fix: ${
        String(w.row.note ?? "")
          .trim()
          .slice(0, 900) || "corrected"
      }`,
    afterRevise: ({
      pool,
      admin: lead,
      reviewer: rev,
      item: w,
      versionId,
      done,
    }) =>
      finishHold({
        pool,
        admin: lead,
        reviewer: rev,
        item: w,
        versionId,
        done,
        holdNote: (r) =>
          `${r.decision}: ${
            String(r.note ?? "")
              .trim()
              .slice(0, 900) || "(no note)"
          }`,
        reviewSummary: (r) =>
          formatReviewSummary({
            label: "held review",
            decision: r.decision,
            note: r.note,
          }),
      }),
  });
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

await runReviewCli(import.meta.url, { run, writeBank });
