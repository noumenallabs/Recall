// Pure constants and helpers for server-graded custom timed blocks.

export const CUSTOM_BLOCK_SIZES = [10, 20, 36, 50] as const;
export type CustomBlockSize = (typeof CUSTOM_BLOCK_SIZES)[number];
export const DEFAULT_CUSTOM_BLOCK_SIZE: CustomBlockSize = 36;

/** Default time budget (minutes) per block size, matching NEET-PG section pace (42 min / 36 Q ≈ 1.17 min/Q). */
export const DEFAULT_TIME_BY_SIZE: Record<CustomBlockSize, number> = {
  10: 12,
  20: 23,
  36: 42,
  50: 58,
};

/** Editable time budget preset chips (minutes) for each block size. */
export const TIME_PRESETS_BY_SIZE: Record<CustomBlockSize, readonly [number, number, number]> = {
  10: [10, 12, 15],
  20: [15, 23, 30],
  36: [30, 42, 60],
  50: [45, 58, 75],
};

export function isCustomBlockSize(value: unknown): value is CustomBlockSize {
  return value === 10 || value === 20 || value === 36 || value === 50;
}

export function isValidCustomDuration(minutes: unknown): minutes is number {
  return typeof minutes === 'number' && Number.isInteger(minutes) && minutes >= 1 && minutes <= 240;
}

export function isValidOptionalCustomDuration(minutes: unknown): minutes is number | null | undefined {
  return minutes === null || minutes === undefined || isValidCustomDuration(minutes);
}

export function formatPacePerQuestion(durationMinutes: number, questionCount: number): string {
  if (questionCount <= 0) return '0';
  return (durationMinutes / questionCount).toFixed(2);
}

export function formatSubjectSummary(subjects: readonly string[] | null | undefined): string {
  if (!subjects || subjects.length === 0) return 'All subjects';
  const sorted = [...new Set(subjects)].sort((a, b) => a.localeCompare(b));
  if (sorted.length <= 2) return sorted.join(', ');
  return `${sorted[0]}, ${sorted[1]} +${sorted.length - 2} more`;
}
