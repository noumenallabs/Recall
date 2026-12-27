import test from "node:test";
import assert from "node:assert/strict";
import {
  plan,
  sameQuestion,
  validReview,
} from "../ops/import-external-review.mjs";

const q = {
  id: "Q1",
  stem: "s",
  answerIndex: 1,
  options: [
    { text: "a", rationale: "ra" },
    { text: "b", rationale: "rb" },
  ],
};
const body = {
  itemId: "Q1",
  stem: "s",
  answerIndex: 1,
  options: [
    { text: "a", rationale: "ra" },
    { text: "b", rationale: "rb" },
  ],
};
const ok = {
  id: "Q1",
  answer: 1,
  well_formed: true,
  key_correct: true,
  rationale_correct: true,
  explanations_correct: true,
  issues: "",
};
const bank = new Map([["Q1", q]]);
const current = new Map([["Q1", { versionId: "v1", body }]]);

test("validReview checks the exact shape", () => {
  assert.equal(validReview(ok), true);
  assert.equal(validReview({ ...ok, extra: 1 }), false);
  assert.equal(validReview({ ...ok, key_correct: "yes" }), false);
  assert.equal(validReview({ ...ok, answer: -1 }), false);
});

test("sameQuestion catches any edit to stem, key, option text or rationale", () => {
  assert.equal(sameQuestion(body, q), true);
  assert.equal(sameQuestion({ ...body, answerIndex: 0 }, q), false);
  assert.equal(
    sameQuestion(
      {
        ...body,
        options: [body.options[0], { text: "b", rationale: "changed" }],
      },
      q,
    ),
    false,
  );
});

test("plan approves, rejects, holds flagged items and skips the rest", () => {
  assert.deepEqual(plan([ok], bank, current, { approveOnly: false }).counts, {
    approve: 1,
    reject: 0,
  });
  const bad = { ...ok, explanations_correct: false };
  assert.deepEqual(plan([bad], bank, current, { approveOnly: false }).counts, {
    approve: 0,
    reject: 1,
  });
  const held = plan([bad], bank, current, { approveOnly: true });
  assert.deepEqual(held.counts, { approve: 0, reject: 0 });
  assert.equal(held.skipped.held_flagged, 1);
  assert.equal(
    plan([{ ...ok, answer: 0 }], bank, current, { approveOnly: false }).counts
      .reject,
    1,
  );
  assert.equal(
    plan([ok], bank, new Map(), { approveOnly: true }).skipped
      .not_in_review_or_already_reviewed,
    1,
  );
  assert.equal(
    plan([{ id: "Q1", skip: "x" }], bank, current, { approveOnly: true })
      .skipped.reviewer_skipped,
    1,
  );
  assert.equal(
    plan([ok, ok], bank, current, { approveOnly: true }).skipped.duplicate,
    1,
  );
  const changed = new Map([
    ["Q1", { versionId: "v1", body: { ...body, stem: "edited" } }],
  ]);
  assert.equal(
    plan([ok], bank, changed, { approveOnly: true }).skipped
      .changed_since_review,
    1,
  );
});
