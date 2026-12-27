import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  MOCK_PROFILES,
  advanceSection,
  clearMockAnswer,
  createMockSession,
  recordQuestionTime,
  scoreMockSession,
  selectMockAnswer,
  toggleMarkForReview,
} from "../lib/mock-exam.mjs";

function makeItem(id, subject, selectionKind = "single", answerIndices = [0]) {
  return {
    itemId: `item-${id}`,
    versionId: `v-${id}`,
    selectionKind,
    reviewedAt: null,
    conceptId: `c-${id}`,
    title: `Concept ${id}`,
    stem: `Stem for question ${id}`,
    options: ["Option A", "Option B", "Option C", "Option D"],
    reviewBasis: "clinician",
    subject,
    answerIndices,
  };
}

describe("mock-exam engine", () => {
  it("creates NEET-PG and INI-CET sessions with proportional scaled sections", () => {
    const items = Array.from({ length: 10 }, (_, i) =>
      makeItem(i + 1, "Anatomy"),
    );

    const neet = createMockSession("neet-pg", items);
    assert.equal(neet.profile.sectionCount, 5);
    assert.equal(neet.sections.length, 5);
    assert.equal(neet.isScaled, true);
    assert.deepEqual(
      neet.sections.map((s) => s.itemIndices.length),
      [2, 2, 2, 2, 2],
    );
    assert.equal(MOCK_PROFILES["neet-pg"].canReopenClosedSection, false);

    const inicet = createMockSession("ini-cet", items);
    assert.equal(inicet.sections.length, 4);
    assert.deepEqual(
      inicet.sections.map((s) => s.itemIndices.length),
      [3, 3, 2, 2],
    );
  });

  it("enforces irreversible section locking and prevents edits outside active section", () => {
    const items = [
      makeItem(1, "Anatomy"),
      makeItem(2, "Physiology"),
      makeItem(3, "Pathology"),
      makeItem(4, "Pharmacology"),
    ];
    let session = createMockSession("ini-cet", items);

    // Section 0 contains index 0 only.
    session = selectMockAnswer(session, 0, 1);
    assert.deepEqual(session.responses[0], [1]);

    // Attempting to answer index 1 (in section 1) while section 0 is active is ignored.
    const unchanged = selectMockAnswer(session, 1, 2);
    assert.deepEqual(unchanged.responses[1], []);

    // Lock section 0 and advance to section 1.
    session = advanceSection(session);
    assert.equal(session.sections[0].locked, true);
    assert.equal(session.activeSectionIndex, 1);

    // Locked section 0 cannot be modified or cleared.
    const afterAttempt = selectMockAnswer(session, 0, 3);
    assert.deepEqual(afterAttempt.responses[0], [1]);
    const afterClear = clearMockAnswer(session, 0);
    assert.deepEqual(afterClear.responses[0], [1]);
  });

  it("toggles mark-for-review and tracks question time cleanly", () => {
    const items = [makeItem(1, "Anatomy"), makeItem(2, "Anatomy")];
    let session = createMockSession("neet-pg", items);

    session = toggleMarkForReview(session, 0);
    assert.equal(session.markedForReview[0], true);
    session = toggleMarkForReview(session, 0);
    assert.equal(session.markedForReview[0], false);

    session = recordQuestionTime(session, 0, 12500);
    session = recordQuestionTime(session, 0, 2500);
    assert.equal(session.timeSpentMs[0], 15000);
  });

  it("scores NEET-PG (+4/-1/0) and multi-select exact-set items with per-subject breakdown", () => {
    const items = [
      makeItem(1, "Anatomy", "single", [1]),
      makeItem(2, "Anatomy", "single", [2]),
      makeItem(3, "Pathology", "multiple", [0, 2]),
      makeItem(4, "Pathology", "multiple", [1, 3]),
      makeItem(5, "Surgery", "single", [0]),
    ];
    let session = createMockSession("neet-pg", items);

    // Section 0: item 0 correct (+4)
    session = selectMockAnswer(session, 0, 1);
    session = recordQuestionTime(session, 0, 10000);
    session = advanceSection(session);

    // Section 1: item 1 wrong (-1)
    session = selectMockAnswer(session, 1, 0);
    session = recordQuestionTime(session, 1, 20000);
    session = advanceSection(session);

    // Section 2: item 2 multi-select exact match (+4)
    session = selectMockAnswer(session, 2, 2);
    session = selectMockAnswer(session, 2, 0);
    session = advanceSection(session);

    // Section 3: item 3 multi-select partial match -> wrong (-1)
    session = selectMockAnswer(session, 3, 1);
    session = advanceSection(session);

    // Section 4: item 4 unanswered (0)
    session = advanceSection(session);
    assert.equal(session.completed, true);

    const score = scoreMockSession(session);
    assert.equal(score.correct, 2);
    assert.equal(score.incorrect, 2);
    assert.equal(score.unanswered, 1);
    assert.equal(score.marksGained, 8);
    assert.equal(score.marksLostNegative, 2);
    assert.equal(score.marksLeftUnanswered, 4);
    assert.equal(score.rawScore, 6);
    assert.equal(score.maxScore, 20);
    assert.equal(score.totalTimeMs, 30000);
    assert.equal(score.avgTimeMs, 6000);
    assert.deepEqual(score.bySubject, [
      {
        subject: "Anatomy",
        correct: 1,
        incorrect: 1,
        unanswered: 0,
        netMarks: 3,
      },
      {
        subject: "Pathology",
        correct: 1,
        incorrect: 1,
        unanswered: 0,
        netMarks: 3,
      },
      {
        subject: "Surgery",
        correct: 0,
        incorrect: 0,
        unanswered: 1,
        netMarks: 0,
      },
    ]);
  });

  it("scores INI-CET (+1 / -1/3 / 0) with 2-decimal rounding", () => {
    const items = [
      makeItem(1, "Medicine", "single", [0]),
      makeItem(2, "Medicine", "single", [1]),
      makeItem(3, "Medicine", "single", [2]),
      makeItem(4, "Medicine", "single", [3]),
    ];
    let session = createMockSession("ini-cet", items);

    session = selectMockAnswer(session, 0, 0); // +1
    session = advanceSection(session);
    session = selectMockAnswer(session, 1, 0); // -1/3
    session = advanceSection(session);
    session = selectMockAnswer(session, 2, 0); // -1/3
    session = advanceSection(session);
    // item 3 skipped (0)
    session = advanceSection(session);

    const score = scoreMockSession(session);
    assert.equal(score.correct, 1);
    assert.equal(score.incorrect, 2);
    assert.equal(score.unanswered, 1);
    assert.equal(score.rawScore, 0.33);
    assert.equal(score.marksLostNegative, 0.67);
  });
});
