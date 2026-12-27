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

export function normalizeOptionIndices(
  indices: readonly number[] | null | undefined,
): number[];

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
