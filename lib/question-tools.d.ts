export type TextRange = {
  start: number;
  end: number;
};

export type StemWordToken = {
  index: number;
  start: number;
  end: number;
  text: string;
};

export type StemSegment = {
  start: number;
  end: number;
  text: string;
  userHighlightIndex: number | null;
  isFinding: boolean;
};

export type MockItemAnnotations = {
  eliminated: number[];
  highlights: TextRange[];
};

export function normalizeHighlightRanges(
  ranges: readonly TextRange[] | null | undefined,
  textLength: number,
): TextRange[];

export function addHighlightRange(
  ranges: readonly TextRange[],
  nextRange: TextRange,
  textLength: number,
): TextRange[];

export function removeHighlightRange(
  ranges: readonly TextRange[],
  index: number,
): TextRange[];

export function segmentStemText(
  stem: string,
  userHighlights?: readonly TextRange[] | null,
  serverFindings?: readonly TextRange[] | null,
): StemSegment[];

export function tokenizeStemWords(stem: string): StemWordToken[];

export function buildWordSelectionRange(
  tokens: readonly StemWordToken[],
  anchorIndex: number,
  targetIndex: number,
): TextRange | null;

export function toggleEliminatedOption(
  eliminated: readonly number[],
  index: number,
): number[];

export function applyOptionSelection(
  selected: readonly number[],
  eliminated: readonly number[],
  index: number,
  multiple?: boolean,
): {selected: number[]; eliminated: number[]};

export function applyOptionElimination(
  selected: readonly number[],
  eliminated: readonly number[],
  index: number,
): {selected: number[]; eliminated: number[]};

export function mockAnnotationKey(sessionId: string, itemId: string): string;

export function readMockAnnotations(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  sessionId: string,
  itemId: string,
  stemLength?: number,
): MockItemAnnotations;

export function writeMockAnnotations(
  storage: Pick<Storage, 'setItem' | 'removeItem'> | null | undefined,
  sessionId: string,
  itemId: string,
  annotations: MockItemAnnotations,
): void;

export function clearMockSessionAnnotations(
  storage: Pick<Storage, 'length' | 'key' | 'removeItem'> | null | undefined,
  sessionId: string,
): void;

export type QuestionHighlights = {
  stem: TextRange[];
  rationales: Record<string, TextRange[]>;
};

export function highlightVersionKey(itemId: string, versionId: string): string;

export function normalizeQuestionHighlights(
  raw: {
    stem?: readonly TextRange[] | null;
    rationales?: Readonly<Record<string, readonly TextRange[] | null>> | null;
  } | null | undefined,
  limits?: {stemLength?: number; rationaleLengths?: Record<string, number>},
): QuestionHighlights;

export function hasAnyQuestionHighlights(
  highlights: {
    stem?: readonly TextRange[] | null;
    rationales?: Readonly<Record<string, readonly TextRange[] | null>> | null;
  } | null | undefined,
): boolean;

export function mergeQuestionHighlights(
  first: Parameters<typeof normalizeQuestionHighlights>[0],
  second: Parameters<typeof normalizeQuestionHighlights>[0],
): QuestionHighlights;

export const MAX_QUESTION_NOTE_LENGTH: number;

export type AppendNoteStatus = 'appended' | 'truncated' | 'full' | 'empty';

export function appendNoteSnippet(
  existingNote: string | null | undefined,
  snippet: string,
  maxLength?: number,
): {nextNote: string; status: AppendNoteStatus};

export const MAX_HIGHLIGHT_BATCH: number;

export function chunkHighlightBatchEntries<T>(entries: readonly T[], maxBatchSize?: number): T[][];

export function flushMockSessionHighlights(input: {
  storage: Pick<Storage, 'getItem'> | null | undefined;
  sessionId: string;
  items: readonly {itemId: string; versionId?: string | null; stem: string}[];
  saveBatch: (
    entries: {itemId: string; versionId: string; stem: TextRange[]; rationales: Record<string, TextRange[]>}[],
    options: {merge: boolean},
  ) => Promise<{ok: boolean} | null | undefined>;
  waitMs?: number;
}): Promise<{saved: boolean; count: number; timedOut: boolean}>;

