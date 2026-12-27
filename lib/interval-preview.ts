import type { ConfidencePreview } from "../components/ui/ConfidenceStrip";

export type IntervalPreviewSource = {
  itemId: string;
  intervalPreview?: ConfidencePreview | null;
};

export type FetchedIntervalPreview = {
  itemId: string;
  preview: ConfidencePreview;
};

export type IntervalPreviewContext = {
  preview: boolean;
  finished: boolean;
  checkpointOpen: boolean;
};

/**
 * Whether QuizFlow needs to call previewIntervalsAction for the current item.
 * Skips the Server Action whenever the RPC already embedded `intervalPreview`
 * (including an explicit `null`), and falls back only when the field is absent
 * (e.g. during a rolling deploy before the SQL migration runs).
 */
export function shouldFetchIntervalPreview(
  currentItem: IntervalPreviewSource | undefined,
  ctx: IntervalPreviewContext,
): boolean {
  if (ctx.preview || !currentItem || ctx.finished || ctx.checkpointOpen) {
    return false;
  }
  return currentItem.intervalPreview === undefined;
}

/**
 * Synchronously resolves the interval preview to render for the current item,
 * avoiding a `null` flash on initial render or question transitions whenever
 * `currentItem.intervalPreview` is embedded by `traps.question_view`.
 */
export function resolveIntervalPreview(
  currentItem: IntervalPreviewSource | undefined,
  ctx: IntervalPreviewContext,
  fetched: FetchedIntervalPreview | null,
): ConfidencePreview | null {
  if (ctx.preview || !currentItem || ctx.finished || ctx.checkpointOpen) {
    return null;
  }
  if (currentItem.intervalPreview !== undefined) {
    return currentItem.intervalPreview;
  }
  return fetched && fetched.itemId === currentItem.itemId
    ? fetched.preview
    : null;
}
