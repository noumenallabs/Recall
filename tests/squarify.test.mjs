import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { squarify, squarifyWithFloor } from "../lib/squarify.ts";

describe("squarify treemap layout", () => {
  it("returns empty for empty input or non-positive bounds", () => {
    assert.deepEqual(squarify([], 350, 184), []);
    assert.deepEqual(squarify([{ id: "a", value: 10 }], 0, 184), []);
    assert.deepEqual(
      squarify(
        [
          { id: "a", value: 0 },
          { id: "b", value: -5 },
        ],
        350,
        184,
      ),
      [],
    );
  });

  it("fills the entire container for a single item", () => {
    const rects = squarify([{ id: "Anatomy", value: 223 }], 350, 184);
    assert.equal(rects.length, 1);
    assert.equal(rects[0].x, 0);
    assert.equal(rects[0].y, 0);
    assert.equal(rects[0].width, 350);
    assert.equal(rects[0].height, 184);
  });

  it("preserves exact area proportionality and non-overlapping bounds across 19 subjects", () => {
    const subjects = [
      ["OBG", 3252],
      ["Pediatrics", 3045],
      ["Medicine", 2806],
      ["Pathology", 2583],
      ["Pharmacology", 2507],
      ["Physiology", 2418],
      ["Surgery", 2353],
      ["Biochemistry", 2300],
      ["Anatomy", 2239],
      ["Community Medicine", 2193],
      ["Microbiology", 2139],
      ["Ophthalmology", 2034],
      ["ENT", 1937],
      ["Orthopaedics", 1186],
      ["Dermatology", 1079],
      ["Psychiatry", 1045],
      ["Anaesthesia", 1037],
      ["Radiology", 1005],
      ["Forensic Medicine", 949],
    ].map(([id, value]) => ({ id, value }));

    const W = 350;
    const H = 184;
    const rects = squarify(subjects, W, H);
    assert.equal(rects.length, subjects.length);

    const totalValue = subjects.reduce((s, x) => s + x.value, 0);
    const totalArea = W * H;
    let sumArea = 0;

    for (const r of rects) {
      assert.ok(
        r.x >= -1e-6 && r.y >= -1e-6,
        `rect ${r.id} starts inside bounds`,
      );
      assert.ok(r.x + r.width <= W + 1e-6, `rect ${r.id} ends within width`);
      assert.ok(r.y + r.height <= H + 1e-6, `rect ${r.id} ends within height`);
      assert.ok(
        r.width > 0 && r.height > 0,
        `rect ${r.id} has positive dimensions`,
      );
      const area = r.width * r.height;
      const expectedArea = (r.value / totalValue) * totalArea;
      assert.ok(
        Math.abs(area - expectedArea) < 1e-4,
        `area matches value proportion for ${r.id}`,
      );
      sumArea += area;
    }

    assert.ok(
      Math.abs(sumArea - totalArea) < 1e-3,
      "sum of tile areas equals container area",
    );

    // Pairwise non-overlap check
    const eps = 1e-4;
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        const overlapsX =
          a.x + eps < b.x + b.width && b.x + eps < a.x + a.width;
        const overlapsY =
          a.y + eps < b.y + b.height && b.y + eps < a.y + a.height;
        assert.equal(
          overlapsX && overlapsY,
          false,
          `${a.id} and ${b.id} must not overlap`,
        );
      }
    }
  });

  it("enforces minimum width and height floor on heavily skewed datasets while preserving values", () => {
    const subjects = [
      ["Medicine", 1171],
      ["Pathology", 593],
      ["Pharmacology", 568],
      ["Physiology", 394],
      ["Anatomy", 223],
      ["Radiology", 11],
    ].map(([id, value]) => ({
      id,
      value,
      data: { subject: id, total: value },
    }));

    const W = 350;
    const H = 184;
    const minWidth = 30;
    const minHeight = 28;
    const { rects, overflow } = squarifyWithFloor(subjects, W, H, {
      minWidth,
      minHeight,
    });

    assert.equal(overflow.length, 0);
    assert.equal(rects.length, subjects.length);

    let sumArea = 0;
    for (const r of rects) {
      assert.ok(
        r.width >= minWidth - 1e-6,
        `${r.id} width ${r.width} meets floor ${minWidth}`,
      );
      assert.ok(
        r.height >= minHeight - 1e-6,
        `${r.id} height ${r.height} meets floor ${minHeight}`,
      );
      assert.ok(r.x >= -1e-6 && r.y >= -1e-6);
      assert.ok(r.x + r.width <= W + 1e-6);
      assert.ok(r.y + r.height <= H + 1e-6);
      sumArea += r.width * r.height;
    }
    assert.ok(Math.abs(sumArea - W * H) < 1e-3);

    const radio = rects.find((r) => r.id === "Radiology");
    assert.ok(radio);
    assert.equal(radio.value, 11);
    assert.deepEqual(radio.data, { subject: "Radiology", total: 11 });
  });

  it("moves excess subjects to overflow when too many items exist to keep every tile above floor", () => {
    const many = Array.from({ length: 60 }, (_, i) => ({
      id: `Subject-${i + 1}`,
      value: Math.max(5, 1000 - i * 16),
      data: { rank: i + 1 },
    }));

    const W = 350;
    const H = 184;
    const minWidth = 40;
    const minHeight = 40;
    const { rects, overflow } = squarifyWithFloor(many, W, H, {
      minWidth,
      minHeight,
    });

    assert.ok(rects.length > 0, "at least one tile fits in the treemap");
    assert.ok(overflow.length > 0, "excess subjects spill into overflow");
    assert.equal(
      rects.length + overflow.length,
      many.length,
      "no subjects are lost",
    );

    for (const r of rects) {
      assert.ok(
        r.width >= minWidth - 1e-6,
        `${r.id} width ${r.width} meets floor ${minWidth}`,
      );
      assert.ok(
        r.height >= minHeight - 1e-6,
        `${r.id} height ${r.height} meets floor ${minHeight}`,
      );
    }

    // Overflow items are sorted descending by value
    for (let i = 1; i < overflow.length; i++) {
      assert.ok(overflow[i - 1].value >= overflow[i].value);
    }
  });
});
