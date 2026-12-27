import { test } from "node:test";
import assert from "node:assert/strict";
import {
  concepts,
  evidence,
  records,
  checkedOn,
} from "../content/cardiovascular-draft/expansion-04.mjs";

test("CV41–50 expansion has 10 original notes and 50 draft items without visibility or approval", () => {
  assert.deepEqual(
    concepts.map((c) => c[0]),
    Array.from({ length: 10 }, (_, i) => "CV" + (i + 41)),
  );
  assert.equal(records.length, 60);
  const ids = new Set(),
    stemKeys = new Set(),
    answers = [0, 0, 0, 0];
  for (const [unitId, title, refs, note, , questions] of concepts) {
    const subset = records.filter((x) => x.body.unitId === unitId);
    assert.equal(subset.length, 6);
    assert.equal(subset[0].kind, "note");
    assert.equal(subset[0].body.title, title);
    assert.ok(
      note.trim().split(/\s+/).length >= 150 &&
        note.trim().split(/\s+/).length <= 300,
    );
    assert.equal(questions.length, 5);
    assert.deepEqual(
      subset.slice(1).map((row) => row.body.slot),
      [
        "diagnostic-proposal",
        "practice-proposal",
        "practice-proposal",
        "practice-proposal",
        "transfer-proposal",
      ],
    );
    for (const { kind, tier, body } of subset) {
      assert.equal(tier, ["CV46", "CV49", "CV50"].includes(unitId) ? "A" : "B");
      assert.equal(body.status, "web_checked_draft");
      assert.ok(!ids.has(body.itemId));
      ids.add(body.itemId);
      assert.deepEqual(
        body.anchors,
        refs.map((k) => ({ ...evidence[k], checkedOn })),
      );
      assert.ok(
        body.anchors.every(
          (a) => new URL(a.url).protocol === "https:" && a.locator.length > 15,
        ),
      );
      assert.equal(Object.hasOwn(body, "approval"), false);
      assert.equal(Object.hasOwn(body, "published"), false);
      if (kind === "note") continue;
      assert.ok(!stemKeys.has(body.stem.toLowerCase()));
      stemKeys.add(body.stem.toLowerCase());
      assert.equal(body.options.length, 4);
      assert.equal(
        new Set(body.options.map((o) => o.text.trim().toLowerCase())).size,
        4,
      );
      assert.equal(
        new Set(body.options.map((o) => o.rationale.trim().toLowerCase())).size,
        4,
      );
      assert.equal(body.answer, "ABCD"[body.answerIndex]);
      answers[body.answerIndex]++;
      if (body.slot === "transfer-proposal")
        assert.match(body.releaseCaveat, /Do not promote/);
    }
  }
  assert.ok(Math.max(...answers) - Math.min(...answers) <= 2);
  assert.equal(new Set(Object.values(evidence).map((x) => x.url)).size, 15);
});

test("CV42 proposed rate answers independently recompute from stated units", () => {
  const choice = (n) => {
    const q = records.find((r) => r.body.itemId === "CV42-Q" + n).body;
    return q.options[q.answerIndex].text;
  };
  assert.equal(choice(1), `${60 / 0.75} beats/minute`);
  assert.equal(choice(2), `${(12 * 60) / 10} beats/minute`);
  assert.match(choice(4), /half the cycle duration/);
});
