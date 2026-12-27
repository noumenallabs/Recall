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
import { submitReview } from "./ai-review.mjs";
import {
  sameQuestion,
  fixedQuestion,
  fixedCard,
  pyDumps,
  parseArgs,
  readRows,
  loadBank,
  patchBank,
  asLead,
  formatReviewSummary,
  runReviewApply,
  runReviewCli,
} from "./review-apply-lib.mjs";

export {
  fixedQuestion,
  fixedCard,
  pyDumps,
  readRows,
  loadBank,
  asLead,
  parseArgs,
};

// Decides what to do with one row, given the current in-review version (or none) and the bank entry.
export function planRow(kind, row, cur, bankEntry) {
  const d = row?.decision;
  if (!["keep", "fix", "drop"].includes(d)) return { skip: "invalid" };
  if (!cur) return { skip: "not_in_review" };
  if (kind === "question") {
    if (!bankEntry) return { skip: "not_in_bank" };
    if (d === "drop")
      return sameQuestion(cur.body, bankEntry)
        ? { action: "drop" }
        : { skip: "changed" };
    if (d === "keep") {
      if (!sameQuestion(cur.body, bankEntry)) return { skip: "changed" };
      return row.answer === cur.body.answerIndex
        ? { action: "approve", answer: row.answer }
        : { skip: "answer_not_key" };
    }
    const done = fixedQuestion(bankEntry, row.fix);
    if (!done) return { skip: "invalid_fix" };
    if (row.answer !== done.answerIndex) return { skip: "answer_not_key" };
    // A rerun: the stored version may already be the corrected one.
    if (sameQuestion(cur.body, done))
      return { action: "approve", answer: row.answer };
    if (!sameQuestion(cur.body, bankEntry)) return { skip: "changed" };
    return {
      action: "revise_approve",
      body: fixedQuestion(cur.body, row.fix),
      answer: row.answer,
    };
  }
  // card
  if (!bankEntry) return { skip: "not_in_bank" };
  const bank = { core: bankEntry.card.core, trap: bankEntry.card.trap };
  const isBank = cur.body.core === bank.core && cur.body.trap === bank.trap;
  if (d === "fix") {
    const done = fixedCard(bank, row.fix);
    if (!done) return { skip: "invalid_fix" };
    if (cur.body.core === done.core && cur.body.trap === done.trap)
      return { action: "approve", answer: null };
    return isBank
      ? {
          action: "revise_approve",
          body: fixedCard(cur.body, row.fix),
          answer: null,
        }
      : { skip: "changed" };
  }
  if (!isBank) return { skip: "changed" };
  return d === "drop"
    ? { action: "drop" }
    : { action: "approve", answer: null };
}

export async function run({
  db = process.env.STAGING_OWNER_DATABASE_URL,
  reviewer,
  admin,
  dir = "reviews/final",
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
    statuses: ["in_review"],
    kinds: ["question", "card"],
    prefixCounters: true,
    done: { approved: 0, revised: 0, quarantined: 0, held: 0, failed: 0 },
    plan: planRow,
    reviseAction: "revise_approve",
    reviseFn: "revise_in_review",
    reviseNote: (w) =>
      `final review fix: ${
        String(w.row.note ?? "")
          .trim()
          .slice(0, 900) || "corrected"
      }`,
    afterRevise: async ({ pool, reviewer: rev, item: w, versionId, done }) => {
      const r = await submitReview(
        pool,
        rev,
        versionId,
        "approve",
        formatReviewSummary({
          label: "final review",
          decision: w.row.decision,
          note: w.row.note,
        }),
        w.answer,
      );
      if (r === "stale") done.held += 1;
      else done.approved += 1;
    },
  });
}

// Brings the bank files in line with the decisions (fixes applied, drops held).
export async function writeBank({ dir = "reviews/final" } = {}) {
  const [rows, bank] = await Promise.all([readRows(dir), loadBank()]);
  return patchBank({
    rows,
    bank,
    transformQuestion: fixedQuestion,
    dropKey: "questionsHeld",
    updateCards: true,
  });
}

await runReviewCli(import.meta.url, { run, writeBank });
