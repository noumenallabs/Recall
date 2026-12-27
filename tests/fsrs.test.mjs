import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  FSRS_DEFAULT_WEIGHTS,
  memoryStatus,
  nextInterval,
  projectSubjectMemory,
  ratingFromAttempt,
  retrievability,
  scheduleFsrs,
} from "../lib/fsrs.mjs";

describe("fsrs-5 core scheduler", () => {
  it("exposes 19 standard FSRS-5 default weights", () => {
    assert.equal(FSRS_DEFAULT_WEIGHTS.length, 19);
    assert.ok(Object.isFrozen(FSRS_DEFAULT_WEIGHTS));
  });

  it("maps all (correct, confidence) pairs to FSRS ratings 1..4", () => {
    assert.equal(ratingFromAttempt(false, "sure"), 1);
    assert.equal(ratingFromAttempt(false, "unsure"), 1);
    assert.equal(ratingFromAttempt(false, "guess"), 1);
    assert.equal(ratingFromAttempt(false, null), 1);

    assert.equal(ratingFromAttempt(true, "guess"), 2);
    assert.equal(ratingFromAttempt(true, "unsure"), 3);
    assert.equal(ratingFromAttempt(true, "sure"), 4);
    assert.equal(ratingFromAttempt(true, null), 4);
  });

  it("computes monotonically decaying retrievability bounded to [0, 1]", () => {
    assert.equal(retrievability(0, 10), 1);
    assert.equal(retrievability(-3, 10), 1);
    assert.equal(retrievability(5, 0), 0);
    assert.equal(retrievability(5, -2), 0);

    const r1 = retrievability(1, 10);
    const r10 = retrievability(10, 10);
    const r30 = retrievability(30, 10);

    assert.ok(r1 > r10 && r10 > r30);
    assert.ok(
      Math.abs(r10 - 0.9) < 0.001,
      `expected R(S, S) ≈ 0.9, got ${r10}`,
    );
    assert.ok(r30 > 0 && r30 < 1);
  });

  it("computes nextInterval inverse to retrievability and clamps >= 1", () => {
    assert.equal(nextInterval(0), 1);
    assert.equal(nextInterval(10, 0.9), 10);
    assert.ok(nextInterval(10, 0.85) > nextInterval(10, 0.9));
    assert.ok(nextInterval(10, 0.95) < nextInterval(10, 0.9));
  });

  it("initializes new cards and grows stability on Good/Easy while resetting on Again", () => {
    const newGood = scheduleFsrs(null, 3);
    assert.equal(newGood.reps, 1);
    assert.equal(newGood.lapses, 0);
    assert.equal(newGood.retrievabilityNow, 1);
    assert.ok(newGood.stability > 0);
    assert.ok(newGood.intervalDays >= 1);

    const newEasy = scheduleFsrs(null, 4);
    assert.ok(newEasy.stability > newGood.stability);

    const afterGood = scheduleFsrs(newGood, 3, 5);
    assert.equal(afterGood.reps, 2);
    assert.equal(afterGood.lapses, 0);
    assert.ok(afterGood.stability > newGood.stability);

    const afterEasy = scheduleFsrs(newGood, 4, 5);
    assert.ok(afterEasy.stability > afterGood.stability);

    const afterLapse = scheduleFsrs(afterEasy, 1, 10);
    assert.equal(afterLapse.reps, 3);
    assert.equal(afterLapse.lapses, 1);
    assert.equal(afterLapse.intervalDays, 1);
    assert.ok(afterLapse.stability < afterEasy.stability);
  });

  it("projects subject memory decay from today to exam day", () => {
    const rows = [
      {
        subject: "Anatomy",
        total: 100,
        unseen: 0,
        slipping: 5,
        solid: 75,
        holding: 20,
      },
      {
        subject: "Pharmacology",
        total: 100,
        unseen: 60,
        slipping: 20,
        solid: 5,
        holding: 15,
      },
      {
        subject: "Dermatology",
        total: 50,
        unseen: 50,
        slipping: 0,
        solid: 0,
        holding: 0,
      },
    ];

    const projected = projectSubjectMemory(rows, 30);
    assert.equal(projected.length, 3);

    const anatomy = projected[0];
    assert.ok(anatomy.recallTodayPct > anatomy.recallExamDayPct);
    assert.equal(anatomy.statusToday, "strong");
    assert.equal(anatomy.dueWithin7Days, 5);

    const pharm = projected[1];
    assert.equal(pharm.status, "risk");

    const derm = projected[2];
    assert.equal(derm.status, "unstarted");
    assert.equal(derm.recallTodayPct, 0);
    assert.equal(derm.recallExamDayPct, 0);
    assert.equal(memoryStatus(80, 10), "strong");
    assert.equal(memoryStatus(60, 10), "watch");
    assert.equal(memoryStatus(30, 10), "risk");
    assert.equal(memoryStatus(90, 0), "unstarted");
  });
});
