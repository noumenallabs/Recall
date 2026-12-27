export type Confidence = "sure" | "unsure" | "guess";

export type FsrsRating = 1 | 2 | 3 | 4;

export type MemoryStatus = "strong" | "watch" | "risk" | "unstarted";

export interface FsrsCardState {
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
}

export interface FsrsScheduleResult extends FsrsCardState {
  intervalDays: number;
  retrievabilityNow: number;
}

export interface RegisterRowLike {
  subject: string;
  total: number;
  unseen: number;
  slipping: number;
  solid: number;
  holding: number;
}

export interface SubjectMemoryProjection extends RegisterRowLike {
  recallTodayPct: number;
  recallExamDayPct: number;
  dueWithin7Days: number;
  statusToday: MemoryStatus;
  status: MemoryStatus;
}

export declare const FSRS_DEFAULT_WEIGHTS: readonly number[];

export declare function ratingFromAttempt(
  correct: boolean,
  confidence?: Confidence | null,
): FsrsRating;

export declare function retrievability(
  elapsedDays: number,
  stability: number,
): number;

export declare function nextInterval(
  stability: number,
  targetRetention?: number,
): number;

export declare function scheduleFsrs(
  state: FsrsCardState | null | undefined,
  rating: FsrsRating,
  elapsedDays?: number,
  targetRetention?: number,
  weights?: readonly number[],
): FsrsScheduleResult;

export declare function memoryStatus(
  recallPct: number,
  seenCount: number,
): MemoryStatus;

export declare function projectSubjectMemory(
  rows: readonly RegisterRowLike[],
  daysUntilExam?: number,
): SubjectMemoryProjection[];
