import test from "node:test";
import assert from "node:assert/strict";
import { heldTarget, planHeld } from "../ops/apply-held-review.mjs";

const opts = () =>
  [0, 1, 2, 3].map((i) => ({ text: `o${i}`, rationale: `r${i}` }));
const bank = {
  id: "Q",
  stem: "s",
  options: opts(),
  answerIndex: 1,
  flags: ["chatgpt_clinical_gate"],
};
const cur = (body = {}) => ({
  item_id: "i",
  version_id: "v",
  status: "approved",
  body: {
    itemId: "Q",
    stem: "s",
    options: opts(),
    answerIndex: 1,
    flags: ["chatgpt_clinical_gate"],
    ...body,
  },
});

test("heldTarget drops image_ref only when the stem is rewritten", () => {
  const b = { ...bank, flags: ["image_ref", "multi_key"] };
  assert.deepEqual(heldTarget(b, { stem: "Described in words" }).flags, [
    "multi_key",
  ]);
  assert.deepEqual(heldTarget(b, { answerIndex: 2 }).flags, [
    "image_ref",
    "multi_key",
  ]);
  assert.deepEqual(b.flags, ["image_ref", "multi_key"]);
  assert.equal(heldTarget(b, {}), null);
});

test("planHeld: keep, fix, drop, reruns and refusals", () => {
  assert.deepEqual(planHeld({ decision: "keep", answer: 1 }, cur(), bank), {
    action: "finish",
    answer: 1,
  });
  assert.deepEqual(planHeld({ decision: "keep", answer: 0 }, cur(), bank), {
    skip: "answer_not_key",
  });
  assert.deepEqual(
    planHeld({ decision: "keep", answer: 1 }, cur({ flags: ["image_ref"] }), {
      ...bank,
      flags: ["image_ref"],
    }),
    { skip: "image_ref_needs_fix" },
  );
  assert.deepEqual(planHeld({ decision: "drop" }, cur(), bank), {
    action: "drop",
  });
  assert.deepEqual(planHeld({ decision: "drop" }, null, bank), {
    skip: "not_current",
  });
  const fix = { decision: "fix", answer: 2, fix: { answerIndex: 2 } };
  const p = planHeld(fix, cur(), bank);
  assert.equal(p.action, "revise_finish");
  assert.equal(p.body.answerIndex, 2);
  assert.deepEqual(planHeld({ ...fix, answer: 1 }, cur(), bank), {
    skip: "answer_not_key",
  });
  assert.deepEqual(planHeld(fix, cur({ answerIndex: 2 }), bank), {
    action: "finish",
    answer: 2,
  });
  assert.deepEqual(planHeld(fix, cur({ stem: "other" }), bank), {
    skip: "changed",
  });
  const img = { ...bank, flags: ["image_ref"] };
  const imgFix = { decision: "fix", answer: 1, fix: { stem: "Words" } };
  assert.equal(
    planHeld(imgFix, cur({ flags: ["image_ref"] }), img).action,
    "revise_finish",
  );
  assert.deepEqual(planHeld(imgFix, cur({ stem: "Words", flags: [] }), img), {
    action: "finish",
    answer: 1,
  });
});
