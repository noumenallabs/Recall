export type MockProfileId = "neet-pg" | "ini-cet";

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

export declare const MOCK_PROFILES: Readonly<
  Record<MockProfileId, MockProfile>
>;
