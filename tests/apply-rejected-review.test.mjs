import test from "node:test";
import assert from "node:assert/strict";
import { planRejected } from "../ops/apply-rejected-review.mjs";

const opts = () =>
  [0, 1, 2, 3].map((i) => ({ text: `o${i}`, rationale: `r${i}` }));
const bank = {
  id: "Q",
  stem: "s",
  options: opts(),
  answerIndex: 1,
  flags: ["key_doubtful"],
};
const cur = (status, body = {}) => ({
  item_id: "i",
  version_id: "v",
  status,
  body: {
    itemId: "Q",
    stem: "s",
    options: opts(),
    answerIndex: 1,
    flags: ["key_doubtful"],
    ...body,
  },
});

test("planRejected: questions", () => {
  const keep = { decision: "keep", answer: 1 };
  const k = planRejected("question", keep, cur("rejected"), bank);
  assert.equal(k.action, "revise_finish");
  assert.equal(k.body.stem, "s");
  assert.deepEqual(
    planRejected(
      "question",
      { decision: "keep", answer: 0 },
      cur("rejected"),
      bank,
    ),
    { skip: "answer_not_key" },
  );
  assert.deepEqual(planRejected("question", keep, cur("in_review"), bank), {
    action: "finish",
    answer: 1,
  });
  assert.deepEqual(
    planRejected("question", keep, cur("rejected", { stem: "x" }), bank),
    { skip: "changed" },
  );
  assert.deepEqual(
    planRejected("question", { decision: "drop" }, cur("rejected"), bank),
    { action: "drop" },
  );
  assert.deepEqual(
    planRejected("question", { decision: "drop" }, cur("in_review"), bank),
    { skip: "changed" },
  );
  assert.deepEqual(planRejected("question", keep, null, bank), {
    skip: "not_current",
  });
  const fix = { decision: "fix", answer: 0, fix: { answerIndex: 0 } };
  assert.equal(
    planRejected("question", fix, cur("rejected"), bank).body.answerIndex,
    0,
  );
  assert.deepEqual(
    planRejected("question", fix, cur("in_review", { answerIndex: 0 }), bank),
    { action: "finish", answer: 0 },
  );
  assert.deepEqual(planRejected("question", fix, cur("approved"), bank), {
    skip: "changed",
  });
  const img = { ...bank, flags: ["image_ref"] };
  const imgFix = { decision: "fix", answer: 1, fix: { stem: "Words" } };
  const p = planRejected(
    "question",
    imgFix,
    cur("rejected", { flags: ["image_ref"] }),
    img,
  );
  assert.deepEqual(p.body.flags, []);
  assert.deepEqual(
    planRejected(
      "question",
      imgFix,
      cur("in_review", { stem: "Words", flags: [] }),
      img,
    ),
    { action: "finish", answer: 1 },
  );
  assert.deepEqual(
    planRejected(
      "question",
      imgFix,
      cur("in_review", { stem: "Words", flags: ["image_ref"] }),
      img,
    ),
    { skip: "changed" },
  );
});

test("planRejected: cards", () => {
  const b = { conceptId: "C", card: { core: "c", trap: "t" } };
  const c = (status, body = {}) => ({
    status,
    body: { conceptId: "C", core: "c", trap: "t", ...body },
  });
  const fix = { decision: "fix", fix: { trap: "T2" } };
  const p = planRejected("card", fix, c("rejected"), b);
  assert.equal(p.action, "revise_finish");
  assert.equal(p.body.trap, "T2");
  assert.equal(p.body.conceptId, "C");
  assert.deepEqual(
    planRejected("card", fix, c("in_review", { trap: "T2" }), b),
    { action: "finish", answer: null },
  );
  assert.deepEqual(
    planRejected("card", { decision: "keep" }, c("rejected"), b).answer,
    null,
  );
  assert.deepEqual(
    planRejected(
      "card",
      { decision: "fix", fix: { other: "x" } },
      c("rejected"),
      b,
    ),
    { skip: "invalid_fix" },
  );
});
