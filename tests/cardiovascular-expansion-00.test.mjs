import { test } from "node:test";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import {
  concepts,
  evidence,
  records as base,
} from "../content/cardiovascular-draft/draft.mjs";
import { records } from "../content/cardiovascular-draft/expansion-00.mjs";

test("CV01–CV10 supplement adds only distinct private practice questions", () => {
  const existing = new Set(base.map((r) => r.body.itemId));
  const normalized = (x) => x.toLowerCase().trim().replace(/\s+/g, " ");
  const stems = new Set(
    base
      .filter((r) => r.kind === "question")
      .map((r) => normalized(r.body.stem)),
  );
  const slots = [0, 0, 0, 0];
  assert.equal(records.length, 20);
  for (const r of records) {
    const b = r.body;
    assert.equal(r.kind, "question");
    assert.equal(r.tier, "B");
    assert.equal(b.slot, "practice-proposal");
    assert.equal(b.status, "web_checked_draft");
    assert.ok(!existing.has(b.itemId));
    assert.ok(!stems.has(normalized(b.stem)));
    assert.equal(b.options.length, 4);
    assert.equal(new Set(b.options.map((o) => normalized(o.text))).size, 4);
    assert.ok(b.options.every((o) => o.rationale.length > 15));
    assert.equal(b.answer, "ABCD"[b.answerIndex]);
    assert.ok(b.answerIndex >= 0 && b.answerIndex < 4);
    assert.ok(
      b.anchors.length &&
        b.anchors.every(
          (a) =>
            a.url.startsWith("https://") &&
            a.locator &&
            a.checkedOn === "2026-12-06",
        ),
    );
    slots[b.answerIndex]++;
    existing.add(b.itemId);
    stems.add(normalized(b.stem));
  }
  for (const [id] of concepts) {
    assert.deepEqual(
      records.filter((r) => r.body.unitId === id).map((r) => r.body.itemId),
      [id + "-Q4", id + "-Q5"],
    );
    assert.equal(
      [...base, ...records].filter(
        (r) => r.kind === "question" && r.body.unitId === id,
      ).length,
      5,
    );
  }
  assert.deepEqual(slots, [5, 5, 5, 5]);
});
test("CV01–CV10 supplement computations agree with the selected answers", () => {
  const answer = (id) => {
    const { body } = records.find((r) => r.body.itemId === id);
    return body.options[body.answerIndex].text;
  };
  assert.equal(answer("CV05-Q4"), `${160 - 0} ms and ${160 - 90} ms`);
  assert.equal(answer("CV06-Q4"), `${(150 - 100) * 0.6} mL`);
  assert.equal(60 * 90, 90 * 60);
  assert.equal(
    answer("CV06-Q5"),
    `Minute output stays at ${(60 * 90) / 1000} L/min`,
  );
  assert.equal((120 * 1 + 80 * 3) / 4, 90);
  assert.equal(answer("CV08-Q5"), "90 mmHg");
  assert.equal(0.25 * 2 ** 4, 4);
  assert.equal(answer("CV09-Q4"), "Four times as much");
  assert.equal(answer("CV09-Q5"), "Double the pressure drop");
});

test("replacement notes are an unimported, source-cited proposal for the existing concepts", async () => {
  const text = await readFile(
    new URL(
      "../content/cardiovascular-draft/base-note-replacement-proposals.md",
      import.meta.url,
    ),
    "utf8",
  );
  assert.ok(
    text.includes(
      "not ten new concepts, import records, or reviewed materials",
    ),
  );
  const sections = [
    ...text.matchAll(/^## (CV\d{2}).*?\n([\s\S]*?)(?=^## |(?![\s\S]))/gm),
  ];
  assert.deepEqual(
    sections.map((m) => m[1]),
    concepts.map(([id]) => id),
  );
  const checked = new Set(Object.values(evidence).map((v) => v.url));
  for (const [, id, section] of sections) {
    const body = section
      .split(/^Sources?: /m)[0]
      .trim()
      .split(/\s+/);
    assert.ok(body.length >= 150 && body.length <= 300, id);
    const urls = [...section.matchAll(/\]\((https:[^)]+)\)/g)].map((m) => m[1]);
    assert.ok(urls.length > 0 && urls.every((url) => checked.has(url)), id);
  }
  assert.ok(records.every((r) => r.kind !== "note"));
});
