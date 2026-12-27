import type { QuizItem } from "./traps";

export type MockProfileId = "neet-pg" | "ini-cet";

export interface MockItem extends QuizItem {
  answerIndices?: number[];
}

export interface MockProfile {
  readonly id: MockProfileId;
  readonly label: string;
  readonly shortLabel: string;
  readonly sectionCount: number;
  readonly questionsPerSection: number;
  readonly totalQuestions: number;
  readonly sectionDurationMinutes: number;
  readonly sectionDurationMs: number;
  readonly marksCorrect: number;
  readonly marksWrong: number;
  readonly marksUnanswered: number;
  readonly canReopenClosedSection: false;
}

export interface MockSection {
  index: number;
  label: string;
  startIndex: number;
  endIndex: number;
  itemIndices: number[];
  durationMs: number;
  locked: boolean;
  completedAt: string | null;
}

export interface MockSession {
  profileId: MockProfileId;
  profile: MockProfile;
  items: MockItem[];
  sections: MockSection[];
  activeSectionIndex: number;
  isScaled: boolean;
  completed: boolean;
  responses: number[][];
  markedForReview: boolean[];
  visited: boolean[];
  timeSpentMs: number[];
  startedAt: string;
  completedAt: string | null;
}

export interface SubjectScoreBreakdown {
  subject: string;
  correct: number;
  incorrect: number;
  unanswered: number;
  netMarks: number;
}

export interface MockScoreResult {
  rawScore: number;
  maxScore: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  marksGained: number;
  marksLostNegative: number;
  marksLeftUnanswered: number;
  totalTimeMs: number;
  avgTimeMs: number;
  bySubject: SubjectScoreBreakdown[];
}

export type MockAnswerKey =
  | Record<string, number[] | number>
  | Map<string, number[] | number>
  | ((item: MockItem, selectedIndices: number[]) => boolean);

export declare const MOCK_PROFILES: Readonly<
  Record<MockProfileId, MockProfile>
>;

export declare function createMockSession(
  profileId: MockProfileId,
  items: readonly MockItem[],
): MockSession;

export declare function markQuestionVisited(
  session: MockSession,
  index: number,
): MockSession;

export declare function selectMockAnswer(
  session: MockSession,
  index: number,
  optionIndex: number | null | undefined,
): MockSession;

export declare function clearMockAnswer(
  session: MockSession,
  index: number,
): MockSession;

export declare function toggleMarkForReview(
  session: MockSession,
  index: number,
): MockSession;

export declare function recordQuestionTime(
  session: MockSession,
  index: number,
  elapsedMs: number,
): MockSession;

export declare function advanceSection(session: MockSession): MockSession;

export declare function scoreMockSession(
  session: MockSession,
  answerKeyByItemId?: MockAnswerKey,
): MockScoreResult;
