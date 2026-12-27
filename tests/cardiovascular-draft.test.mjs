import assert from "node:assert/strict";
import { test } from "node:test";
import {
  records,
  concepts,
  checkedOn,
  evidence,
} from "../content/cardiovascular-draft/draft.mjs";

test("review draft scope, citation anchors, answer and rationale structure", () => {
  assert.equal(concepts.length, 10);
  assert.equal(records.length, 40);
  assert.equal(new Set(records.map((r) => r.body.itemId)).size, 40);
  const keys = new Set();
  for (const r of records) {
    assert.ok(["B", "C"].includes(r.tier));
    assert.equal(r.body.status, "web_checked_draft");
    assert.ok(r.body.anchors.length > 0);
    for (const anchor of r.body.anchors) {
      assert.ok(Object.values(evidence).some((x) => x.url === anchor.url));
      assert.match(anchor.url, /^https:/);
      assert.ok(anchor.locator);
      assert.equal(anchor.checkedOn, checkedOn);
    }
    if (r.kind === "note") {
      assert.ok(r.body.note.length > 350);
      continue;
    }
    assert.equal(r.body.options.length, 4);
    assert.equal(new Set(r.body.options.map((o) => o.text)).size, 4);
    assert.ok(r.body.options.every((o) => o.rationale.length > 12));
    assert.ok(r.body.answerIndex >= 0 && r.body.answerIndex < 4);
    assert.equal(r.body.answer, "ABCD"[r.body.answerIndex]);
    keys.add(r.body.answer);
  }
  assert.equal(keys.size, 4);
  assert.equal(
    records.filter((x) => x.body.slot === "transfer-proposal").length,
    10,
  );
});
test("recompute all numerical teaching examples independently", () => {
  const by = Object.fromEntries(records.map((x) => [x.body.itemId, x.body]));
  const nums = {
    "CV06-Q1": 140 - 50,
    "CV06-Q2": (75 * 80) / 1000,
    "CV06-Q3": ((160 - 80) / 160) * 100,
    "CV08-Q1": 126 - 78,
    "CV08-Q2": 72 + (114 - 72) / 3,
    "CV09-Q2": 2 ** 4,
  };
  for (const [id, n] of Object.entries(nums)) {
    const q = by[id];
    assert.equal(parseFloat(q.options[q.answerIndex].text), n, id);
  }
});
