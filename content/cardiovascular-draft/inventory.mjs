import { access } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const specs = [
  ["cardiovascular-foundations-draft-v1", "draft.mjs", true],
  ["cardiovascular-foundations-supplement-00-v1", "expansion-00.mjs", false],
  ["cardiovascular-expansion-01-v1", "expansion-01.mjs", true],
  ["cardiovascular-expansion-02-v1", "expansion-02.mjs", false],
  ["cardiovascular-expansion-03-v1", "expansion-03.mjs", false],
  ["cardiovascular-expansion-04-v1", "expansion-04.mjs", false],
];
const norm = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const summary = (rows) => ({
  notes: rows.filter((x) => x.kind === "note").length,
  questions: rows.filter((x) => x.kind === "question").length,
});
const isText = (s) => typeof s === "string" && s.trim().length > 0;

export async function collectPackets() {
  const packets = [],
    missing = [];
  for (const [key, name, required] of specs) {
    const path = new URL(name, import.meta.url);
    try {
      await access(path);
    } catch (e) {
      if (e.code !== "ENOENT" || required) throw e;
      missing.push(name);
      continue;
    }
    const { records } = await import(path);
    assert.ok(
      Array.isArray(records) && records.length > 0,
      key + " must contain a nonempty records array",
    );
    packets.push({
      key,
      name,
      records,
      digest: createHash("sha256")
        .update(JSON.stringify(records))
        .digest("hex"),
    });
  }
  const ids = new Set(),
    stems = new Set(),
    refs = new Set(),
    units = new Map();
  for (const { records } of packets) {
    for (const row of records) {
      assert.ok(["note", "question"].includes(row.kind));
      assert.ok(["A", "B", "C"].includes(row.tier));
      const b = row.body;
      assert.match(b.unitId, /^CV(?:0[1-9]|[1-4][0-9]|50)$/);
      assert.match(b.itemId, new RegExp("^" + b.unitId + "-(?:N|Q[0-9]+)$"));
      assert.ok(!ids.has(b.itemId), "duplicate item " + b.itemId);
      ids.add(b.itemId);
      assert.ok(isText(b.title), b.itemId + " title");
      assert.ok(
        !Object.keys(b).some((k) =>
          /^(approved|released|reviewed|published)$/i.test(k),
        ),
        b.itemId + " is authoring-only",
      );
      assert.ok(
        Array.isArray(b.anchors) && b.anchors.length,
        b.itemId + " sources",
      );
      for (const a of b.anchors) {
        const url = new URL(a.url);
        assert.equal(url.protocol, "https:", b.itemId + " anchor protocol");
        assert.ok(
          !url.username &&
            !url.password &&
            isText(a.label) &&
            isText(a.locator),
          b.itemId + " anchor provenance",
        );
        assert.match(a.checkedOn, /^\d{4}-\d{2}-\d{2}$/);
        refs.add(a.url);
      }
      const unit = units.get(b.unitId) ?? {
        notes: 0,
        questions: 0,
        diagnostic: 0,
        practice: 0,
        transfer: 0,
        noteWords: 0,
      };
      if (row.kind === "note") {
        assert.ok(isText(b.note) && isText(b.reviewTrap));
        assert.equal(unit.notes, 0, b.itemId + " duplicate note");
        unit.notes++;
        unit.noteWords = b.note.trim().split(/\s+/).length;
      } else {
        assert.ok(isText(b.stem));
        const k = norm(b.stem);
        assert.ok(!stems.has(k), "duplicate question stem " + b.itemId);
        stems.add(k);
        assert.ok(
          Array.isArray(b.options) &&
            b.options.length === 4 &&
            b.options.every((o) => isText(o.text) && isText(o.rationale)),
          b.itemId + " options",
        );
        assert.equal(
          new Set(b.options.map((o) => norm(o.text))).size,
          4,
          b.itemId + " duplicate option",
        );
        assert.ok(
          Number.isInteger(b.answerIndex) &&
            b.answerIndex >= 0 &&
            b.answerIndex <= 3 &&
            b.answer === "ABCD"[b.answerIndex],
          b.itemId + " answer map",
        );
        assert.match(
          b.slot,
          /^(diagnostic|practice|transfer)-proposal$/,
          b.itemId + " proposal slot",
        );
        unit[b.slot.split("-")[0]]++;
        unit.questions++;
      }
      units.set(b.unitId, unit);
    }
  }
  const rows = packets.flatMap((p) => p.records);
  const conceptStats = Object.fromEntries(
    [...units].sort(([a], [b]) => a.localeCompare(b)),
  );
  for (const [id, u] of units) assert.equal(u.notes, 1, id + " missing note");
  return {
    packets,
    inventory: {
      ...summary(rows),
      uniqueConcepts: units.size,
      exactReferenceUrls: refs.size,
      packets: packets.map(({ key, name, digest, records }) => ({
        key,
        name,
        digest,
        ...summary(records),
      })),
      missing,
      conceptStats,
      validatedSlotMix: [...units.values()].filter(
        (u) =>
          u.questions === 5 &&
          u.diagnostic === 1 &&
          u.practice === 3 &&
          u.transfer === 1,
      ).length,
      notesInProposedLength: [...units.values()].filter(
        (u) => u.noteWords >= 150 && u.noteWords <= 300,
      ).length,
      interpretation:
        "Counts reflect source-anchored authoring drafts only. This run does not verify medical correctness, reviewer credentials, rights, holdout eligibility, publication, or pilot outcomes.",
    },
  };
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  const { inventory } = await collectPackets();
  console.log(JSON.stringify(inventory, null, 2));
}
