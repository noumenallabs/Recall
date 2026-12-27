import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as mockExamModule from "../lib/mock-exam.mjs";
import { MOCK_PROFILES } from "../lib/mock-exam.mjs";

describe("MOCK_PROFILES", () => {
  it("exports only MOCK_PROFILES from lib/mock-exam.mjs", () => {
    assert.deepEqual(Object.keys(mockExamModule), ["MOCK_PROFILES"]);
    assert.deepEqual(Object.keys(MOCK_PROFILES), ["neet-pg", "ini-cet"]);
  });

  it("defines NEET-PG structure and marking rules", () => {
    const neet = MOCK_PROFILES["neet-pg"];
    assert.equal(neet.id, "neet-pg");
    assert.equal(neet.label, "NEET-PG");
    assert.equal(neet.shortLabel, "NEET-PG (5×36, +4/-1)");
    assert.equal(neet.sectionCount, 5);
    assert.equal(neet.questionsPerSection, 36);
    assert.equal(
      neet.totalQuestions,
      neet.sectionCount * neet.questionsPerSection,
    );
    assert.equal(neet.totalQuestions, 180);
    assert.equal(neet.sectionDurationMinutes, 42);
    assert.equal(neet.sectionDurationMs, 42 * 60 * 1000);
    assert.equal(neet.marksCorrect, 4);
    assert.equal(neet.marksWrong, -1);
    assert.equal(neet.marksUnanswered, 0);
    assert.equal(neet.canReopenClosedSection, false);
  });

  it("defines INI-CET structure and marking rules", () => {
    const inicet = MOCK_PROFILES["ini-cet"];
    assert.equal(inicet.id, "ini-cet");
    assert.equal(inicet.label, "INI-CET");
    assert.equal(inicet.shortLabel, "INI-CET (4×50, +1/-⅓)");
    assert.equal(inicet.sectionCount, 4);
    assert.equal(inicet.questionsPerSection, 50);
    assert.equal(
      inicet.totalQuestions,
      inicet.sectionCount * inicet.questionsPerSection,
    );
    assert.equal(inicet.totalQuestions, 200);
    assert.equal(inicet.sectionDurationMinutes, 45);
    assert.equal(inicet.sectionDurationMs, 45 * 60 * 1000);
    assert.equal(inicet.marksCorrect, 1);
    assert.equal(inicet.marksWrong, -1 / 3);
    assert.equal(inicet.marksUnanswered, 0);
    assert.equal(inicet.canReopenClosedSection, false);
  });

  it("freezes the profile registry and each profile entry", () => {
    assert.equal(Object.isFrozen(MOCK_PROFILES), true);
    assert.equal(Object.isFrozen(MOCK_PROFILES["neet-pg"]), true);
    assert.equal(Object.isFrozen(MOCK_PROFILES["ini-cet"]), true);
    assert.throws(() => {
      // @ts-expect-error runtime immutability check
      MOCK_PROFILES["neet-pg"].marksCorrect = 99;
    }, TypeError);
  });
});
