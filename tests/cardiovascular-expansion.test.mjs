import assert from "node:assert/strict";
import { test } from "node:test";
import { records as original } from "../content/cardiovascular-draft/draft.mjs";
import {
  records,
  concepts,
  checkedOn,
  evidence,
} from "../content/cardiovascular-draft/expansion-01.mjs";

test("expansion proposes 10 new notes and 50 original draft questions without modifying the first packet", () => {
  assert.equal(original.length, 40);
  assert.equal(concepts.length, 10);
  assert.equal(records.length, 60);
  assert.equal(
    new Set([...original, ...records].map((x) => x.body.itemId)).size,
    100,
  );
  assert.equal(
    new Set(
      [...original, ...records]
        .filter((x) => x.kind === "question")
        .map((x) => x.body.stem.toLowerCase()),
    ).size,
    80,
  );
  assert.deepEqual(
    concepts.map((c) => c[0]),
    Array.from({ length: 10 }, (_, i) => "CV" + (11 + i)),
  );
  for (const [id] of concepts) {
    const units = records.filter((r) => r.body.unitId === id);
    const notes = units.filter((r) => r.kind === "note");
    assert.equal(notes.length, 1);
    const words = notes[0].body.note.trim().split(/\s+/).length;
    assert.ok(words >= 150 && words <= 300, `${id} has ${words} words`);
    assert.deepEqual(
      units.filter((r) => r.kind === "question").map((r) => r.body.slot),
      [
        "diagnostic-proposal",
        "practice-proposal",
        "practice-proposal",
        "practice-proposal",
        "transfer-proposal",
      ],
    );
  }
  const keys = [0, 0, 0, 0];
  for (const { kind, tier, body } of records) {
    assert.equal(tier, "B");
    assert.equal(body.status, "web_checked_draft");
    assert.ok(body.anchors.length >= 2);
    for (const a of body.anchors) {
      assert.equal(new URL(a.url).protocol, "https:");
      assert.ok(
        Object.values(evidence).some(
          (e) => e.url === a.url && e.locator === a.locator,
        ),
      );
      assert.equal(a.checkedOn, checkedOn);
    }
    if (kind !== "question") continue;
    assert.equal(body.options.length, 4);
    assert.equal(
      new Set(body.options.map((o) => o.text.toLowerCase())).size,
      4,
    );
    assert.equal(
      new Set(body.options.map((o) => o.rationale.toLowerCase())).size,
      4,
    );
    assert.ok(body.options.every((o) => o.rationale.length >= 20));
    assert.ok(
      Number.isInteger(body.answerIndex) &&
        body.answerIndex >= 0 &&
        body.answerIndex < 4,
    );
    assert.equal(body.answer, "ABCD"[body.answerIndex]);
    keys[body.answerIndex]++;
  }
  assert.ok(Math.max(...keys) - Math.min(...keys) <= 1, keys.join("/"));
});

test("independent arithmetic for the expansion packet", () => {
  const by = Object.fromEntries(records.map((r) => [r.body.itemId, r.body]));
  for (const [id, expected] of [
    ["CV16-Q4", (14 - 4) / 2],
    ["CV18-Q4", 138 - 56],
  ]) {
    const q = by[id];
    assert.equal(parseFloat(q.options[q.answerIndex].text), expected, id);
  }
});
