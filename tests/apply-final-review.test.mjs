import test from "node:test";
import assert from "node:assert/strict";
import {
  fixedQuestion,
  fixedCard,
  planRow,
  pyDumps,
  parseArgs,
} from "../ops/apply-final-review.mjs";

const opts = (n = 4) =>
  Array.from({ length: n }, (_, i) => ({ text: `o${i}`, rationale: `r${i}` }));
const bank = {
  id: "Q-1",
  stem: "stem",
  options: opts(),
  answerIndex: 2,
  flags: [],
};
const body = {
  itemId: "Q-1",
  stem: "stem",
  options: opts(),
  answerIndex: 2,
  flags: ["x"],
};
const cur = { item_id: "i", version_id: "v", body };

test("fixedQuestion applies only valid, complete fixes and keeps other fields", () => {
  const t = fixedQuestion(body, { stem: "new", answerIndex: 1 });
  assert.equal(t.stem, "new");
  assert.equal(t.answerIndex, 1);
  assert.deepEqual(t.flags, ["x"]);
  assert.equal(fixedQuestion(body, {}), null);
  assert.equal(fixedQuestion(body, { title: "x" }), null);
  assert.equal(fixedQuestion(body, { stem: " " }), null);
  assert.equal(fixedQuestion(body, { options: opts(3) }), null);
  assert.equal(
    fixedQuestion(body, { options: [...opts(3), { text: "a" }] }),
    null,
  );
  assert.equal(fixedQuestion(body, { answerIndex: 4 }), null);
});

test("fixedCard changes only core and trap", () => {
  assert.deepEqual(
    fixedCard({ core: "a", trap: "b", title: "t" }, { trap: "c" }),
    { core: "a", trap: "c", title: "t" },
  );
  assert.equal(fixedCard({ core: "a" }, { title: "x" }), null);
  assert.equal(fixedCard({ core: "a" }, { core: "" }), null);
});

test("planRow decides keep, fix and drop for questions, and reruns are safe", () => {
  assert.deepEqual(
    planRow("question", { decision: "keep", answer: 2 }, cur, bank),
    { action: "approve", answer: 2 },
  );
  assert.deepEqual(
    planRow("question", { decision: "keep", answer: 1 }, cur, bank),
    { skip: "answer_not_key" },
  );
  assert.deepEqual(planRow("question", { decision: "drop" }, cur, bank), {
    action: "drop",
  });
  assert.deepEqual(
    planRow("question", { decision: "keep", answer: 2 }, null, bank),
    { skip: "not_in_review" },
  );
  assert.deepEqual(planRow("question", { decision: "maybe" }, cur, bank), {
    skip: "invalid",
  });
  const fix = { decision: "fix", answer: 2, fix: { stem: "better" } };
  const p = planRow("question", fix, cur, bank);
  assert.equal(p.action, "revise_approve");
  assert.equal(p.body.stem, "better");
  assert.deepEqual(p.body.flags, ["x"]);
  assert.deepEqual(planRow("question", { ...fix, answer: 1 }, cur, bank), {
    skip: "answer_not_key",
  });
  // already revised on an earlier run: approve only
  assert.deepEqual(planRow("question", fix, { ...cur, body: p.body }, bank), {
    action: "approve",
    answer: 2,
  });
  // changed by someone else since the review
  assert.deepEqual(
    planRow(
      "question",
      fix,
      { ...cur, body: { ...body, stem: "other" } },
      bank,
    ),
    { skip: "changed" },
  );
  assert.deepEqual(
    planRow(
      "question",
      { decision: "drop" },
      { ...cur, body: { ...body, stem: "other" } },
      bank,
    ),
    { skip: "changed" },
  );
});

test("planRow decides cards", () => {
  const entry = { conceptId: "C", card: { core: "a", trap: "b" } };
  const c = {
    item_id: "i",
    version_id: "v",
    body: { itemId: "C-C", core: "a", trap: "b" },
  };
  assert.deepEqual(planRow("card", { decision: "keep" }, c, entry), {
    action: "approve",
    answer: null,
  });
  const p = planRow("card", { decision: "fix", fix: { core: "A" } }, c, entry);
  assert.equal(p.action, "revise_approve");
  assert.deepEqual(p.body, { itemId: "C-C", core: "A", trap: "b" });
  assert.deepEqual(
    planRow(
      "card",
      { decision: "fix", fix: { core: "A" } },
      { ...c, body: p.body },
      entry,
    ),
    { action: "approve", answer: null },
  );
  assert.deepEqual(
    planRow("card", { decision: "keep" }, { ...c, body: p.body }, entry),
    { skip: "changed" },
  );
});

test("pyDumps matches Python json.dumps(ensure_ascii=False)", () => {
  assert.equal(
    pyDumps({ a: [1, "é"], b: {}, c: null, d: true }),
    '{"a": [1, "é"], "b": {}, "c": null, "d": true}',
  );
  assert.equal(pyDumps([{ a: 1 }], 1), '[\n {\n  "a": 1\n }\n]');
  assert.equal(pyDumps('line\nbreak "q"'), '"line\\nbreak \\"q\\""');
});

test("parseArgs", () => {
  assert.deepEqual(
    parseArgs(["--reviewer", "r", "--dry-run", "--concurrency", "4"]),
    { reviewer: "r", dryRun: true, concurrency: 4 },
  );
  assert.throws(() => parseArgs(["--nope"]));
});
