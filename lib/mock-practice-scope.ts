export type MockPracticeScope =
  | "sure_wrong"
  | "wrong"
  | "skipped"
  | "marked"
  | "slow"
  | "rushed_wrong"
  | "needs_review"
  | "correct";

export type MockReviewFilter =
  | "all"
  | "wrong"
  | "skipped"
  | "marked"
  | "correct"
  | "slow"
  | "rushed_wrong"
  | "changed";

export const MOCK_PRACTICE_SCOPES: ReadonlyArray<MockPracticeScope> = [
  "sure_wrong",
  "wrong",
  "skipped",
  "marked",
  "slow",
  "rushed_wrong",
  "needs_review",
  "correct",
];

export const MOCK_SCOPE_TITLES: Record<MockPracticeScope, string> = {
  sure_wrong: "Confident misses from your mock",
  wrong: "Wrong answers from your mock",
  skipped: "Skipped questions from your mock",
  marked: "Marked questions from your mock",
  slow: "Slow questions from your mock",
  rushed_wrong: "Rushed wrong answers from your mock",
  needs_review: "Questions to review from your mock",
  correct: "Correct answers from your mock",
};

export function parseMockPracticeScope(raw?: string | null): MockPracticeScope {
  if (!raw) return "sure_wrong";
  const normalized = raw.trim().toLowerCase();
  for (const scope of MOCK_PRACTICE_SCOPES) {
    if (scope === normalized) return scope;
  }
  return "sure_wrong";
}

export type MockReviewCounts = {
  all: number;
  wrong: number;
  skipped: number;
  marked: number;
  correct: number;
  sureMisses: number;
  slow: number;
  rushedWrong: number;
  needsReview: number;
};

export type ReviewPracticeAction = {
  scope: MockPracticeScope;
  count: number;
  label: string;
  helper: string;
};

function questionWord(count: number): string {
  return count === 1 ? "question" : "questions";
}

function drillPrefix(count: number, descriptor: string): string {
  return count === 1
    ? `Drills 1 ${descriptor} question from this mock in blind practice mode`
    : `Drills all ${count} ${descriptor} questions from this mock in blind practice mode`;
}

export function resolveReviewPracticeAction(
  filter: MockReviewFilter,
  counts: MockReviewCounts,
): ReviewPracticeAction | null {
  switch (filter) {
    // Changed answers are for reading back, so this view has no matching practice set.
    case "changed":
      return null;
    case "all": {
      if (counts.needsReview <= 0) return null;
      const n = counts.needsReview;
      return {
        scope: "needs_review",
        count: n,
        label: `Practise ${n} ${questionWord(n)} to review`,
        helper:
          n === 1
            ? "Drills 1 wrong, skipped, or marked question from this mock in blind practice mode"
            : `Drills all ${n} wrong, skipped, or marked questions from this mock in blind practice mode`,
      };
    }
    case "wrong": {
      if (counts.wrong <= 0) return null;
      return {
        scope: "wrong",
        count: counts.wrong,
        label: `Practise ${counts.wrong} wrong ${questionWord(counts.wrong)}`,
        helper: drillPrefix(counts.wrong, "wrong"),
      };
    }
    case "skipped": {
      if (counts.skipped <= 0) return null;
      return {
        scope: "skipped",
        count: counts.skipped,
        label: `Practise ${counts.skipped} skipped ${questionWord(counts.skipped)}`,
        helper: drillPrefix(counts.skipped, "skipped"),
      };
    }
    case "marked": {
      if (counts.marked <= 0) return null;
      return {
        scope: "marked",
        count: counts.marked,
        label: `Practise ${counts.marked} marked ${questionWord(counts.marked)}`,
        helper: drillPrefix(counts.marked, "marked"),
      };
    }
    case "correct": {
      if (counts.correct <= 0) return null;
      return {
        scope: "correct",
        count: counts.correct,
        label: `Practise ${counts.correct} correct ${questionWord(counts.correct)}`,
        helper: drillPrefix(counts.correct, "correct"),
      };
    }
    case "slow": {
      if (counts.slow <= 0) return null;
      return {
        scope: "slow",
        count: counts.slow,
        label: `Practise ${counts.slow} slow ${questionWord(counts.slow)}`,
        helper: drillPrefix(counts.slow, "slow"),
      };
    }
    case "rushed_wrong": {
      if (counts.rushedWrong <= 0) return null;
      return {
        scope: "rushed_wrong",
        count: counts.rushedWrong,
        label: `Practise ${counts.rushedWrong} rushed wrong ${questionWord(counts.rushedWrong)}`,
        helper: drillPrefix(counts.rushedWrong, "rushed wrong"),
      };
    }
  }
}
