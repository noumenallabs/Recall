export const MAX_ANSWER_CHANGE_COUNT: number;

export type AnswerChangeKind =
  | "right_to_wrong"
  | "wrong_to_right"
  | "wrong_to_wrong";

export function normalizeSelectedIndices(
  indices: readonly number[] | null | undefined,
): number[];
export function sameSelectedIndices(
  a: readonly number[] | null | undefined,
  b: readonly number[] | null | undefined,
): boolean;
export function clampChangeCount(count: unknown): number;

export function trackAnswerSelection(
  prev: {
    selectedIndices?: readonly number[];
    initialSelectedIndices?: readonly number[] | null;
    lastNonEmptySelectedIndices?: readonly number[] | null;
    changeCount?: number;
  },
  nextSelectedRaw: readonly number[],
): {
  selectedIndices: number[];
  initialSelectedIndices: number[] | null;
  lastNonEmptySelectedIndices: number[] | null;
  changeCount: number;
};

export function formatOptionLetters(
  indices: readonly number[] | null | undefined,
): string;
export function formatMarkAmount(n: number): string;
export function formatSignedMarks(n: number): string;

export function isChangedReviewItem(item: {
  selectedIndices?: readonly number[];
  initialSelectedIndices?: readonly number[] | null;
  answerChange?: AnswerChangeKind | null;
}): boolean;

export function classifyReviewAnswerChange(item: {
  selectedIndices?: readonly number[];
  initialSelectedIndices?: readonly number[] | null;
  answerIndices?: readonly number[];
  answerChange?: AnswerChangeKind | null;
}): AnswerChangeKind | null;

export function mockSwitchTakeaway(summary: {
  totalChanged: number;
  netMarks: number;
}): string;
export function progressSwitchTakeaway(summary: {
  mocksTracked: number;
  totalChanged: number;
  netMarks: number;
}): string;
