import assert from "node:assert/strict";
import { test } from "node:test";
import { records as original } from "../content/cardiovascular-draft/draft.mjs";
import { records as first } from "../content/cardiovascular-draft/expansion-01.mjs";
import {
  records,
  concepts,
  checkedOn,
  evidence,
} from "../content/cardiovascular-draft/expansion-02.mjs";
test("pathology packet is independently scoped and preserves clinical review tiers", () => {
  const all = [...original, ...first, ...records];
  assert.equal(records.length, 60);
  assert.equal(all.filter((r) => r.kind === "note").length, 30);
  assert.equal(all.filter((r) => r.kind === "question").length, 130);
  assert.equal(new Set(all.map((r) => r.body.itemId)).size, 160);
  assert.equal(
    new Set(all.filter((r) => r.kind === "question").map((r) => r.body.stem))
      .size,
    130,
  );
  assert.deepEqual(
    concepts.map((c) => c[0]),
    Array.from({ length: 10 }, (_, i) => "CV" + (21 + i)),
  );
  const expectsA = new Set(["CV23", "CV26", "CV27", "CV28", "CV29", "CV30"]);
  const keys = [0, 0, 0, 0];
  for (const [id] of concepts) {
    const units = records.filter((r) => r.body.unitId === id);
    assert.equal(units.length, 6);
    assert.equal(units.filter((r) => r.kind === "note").length, 1);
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
    for (const { kind, tier, body } of units) {
      assert.equal(tier, expectsA.has(id) ? "A" : "B");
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
      if (kind === "note") {
        const words = body.note.trim().split(/\s+/).length;
        assert.ok(words >= 150 && words <= 300, `${id} has ${words} words`);
        continue;
      }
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
  }
  assert.ok(Math.max(...keys) - Math.min(...keys) <= 1, keys.join("/"));
});
test("net shunt direction follows independently computed Qp minus Qs in the toy case", () => {
  const q = records.find((r) => r.body.itemId === "CV30-Q3").body;
  assert.equal(
    q.options[q.answerIndex].text,
    8 - 5 > 0 ? "Net left-to-right" : "Net right-to-left",
  );
});
