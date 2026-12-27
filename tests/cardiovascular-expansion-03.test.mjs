import assert from "node:assert/strict";
import { test } from "node:test";
import {
  concepts,
  evidence,
  records,
} from "../content/cardiovascular-draft/expansion-03.mjs";

test("CV31–CV40 reviewer drafts keep evidence, scope and independent slot keys", () => {
  assert.deepEqual(
    concepts.map((row) => row[0]),
    Array.from({ length: 10 }, (_, i) => "CV" + (i + 31)),
  );
  const seen = new Set(),
    stems = new Set(),
    positions = [0, 0, 0, 0];
  for (const [id] of concepts) {
    const rows = records.filter(({ body }) => body.unitId === id);
    assert.equal(rows.length, 6);
    assert.equal(rows[0].kind, "note");
    const wc = rows[0].body.note.trim().split(/\s+/).length;
    assert.ok(wc >= 150 && wc <= 300, id + " note length");
    assert.deepEqual(
      rows.slice(1).map((r) => r.body.slot),
      [
        "diagnostic-proposal",
        "practice-proposal",
        "practice-proposal",
        "practice-proposal",
        "transfer-proposal",
      ],
    );
    for (const { kind, tier, body } of rows) {
      assert.equal(tier, "A");
      assert.equal(body.status, "web_checked_draft");
      assert.ok(!seen.has(body.itemId));
      seen.add(body.itemId);
      assert.ok(body.anchors.length >= 2);
      for (const a of body.anchors) {
        assert.equal(new URL(a.url).protocol, "https:");
        assert.ok(a.locator && a.label && a.checkedOn === "2026-12-06");
        assert.ok(
          Object.values(evidence).some(
            (x) => x.url === a.url && x.locator === a.locator,
          ),
        );
      }
      assert.doesNotMatch(
        JSON.stringify(body),
        /\b\d+(?:\.\d+)?\s*(?:mg|mcg|mmol)\b/iu,
      );
      if (kind !== "question") continue;
      assert.ok(!stems.has(body.stem));
      stems.add(body.stem);
      assert.equal(body.options.length, 4);
      assert.equal(new Set(body.options.map((o) => o.text)).size, 4);
      assert.equal(new Set(body.options.map((o) => o.rationale)).size, 4);
      assert.ok(body.options.every((o) => o.text.trim() && o.rationale.trim()));
      assert.equal(body.answer, "ABCD"[body.answerIndex]);
      positions[body.answerIndex]++;
    }
  }
  assert.equal(seen.size, 60);
  assert.equal(stems.size, 50);
  assert.ok(Math.max(...positions) - Math.min(...positions) <= 1);
});

test("CV39 numeric answer keys agree with independent volume and fraction calculations", () => {
  const byId = (id) => records.find((x) => x.body.itemId === id).body;
  const key = (q) => q.options[q.answerIndex].text;
  const edv = 150,
    esv = 90,
    sv = edv - esv;
  assert.equal(key(byId("CV39-Q2")), sv + " mL and " + (100 * sv) / edv + "%");
  assert.equal(
    key(byId("CV39-Q5")),
    "They eject " + 0.5 * 120 + " mL and " + 0.5 * 70 + " mL, respectively",
  );
});
