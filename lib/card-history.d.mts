export type CardHistorySchedule = {
  intervalDays: number;
  dueOn: string;
  reps: number;
  lapses: number;
  lastAt: string;
};

export type CardHistoryAttempt = {
  createdAt: string;
  correct: boolean;
  confidence: 'sure' | 'unsure' | 'guess' | null;
  mode: string;
};

export function formatIntervalDays(days: number | null | undefined): string;
export function formatHistoryDate(iso: string | null | undefined): string;
export function formatAttemptMode(mode: string | null | undefined): string;
export function formatConfidenceLabel(confidence: 'sure' | 'unsure' | 'guess' | null | undefined): string;
export function describeSchedulingReason(
  schedule: CardHistorySchedule | null | undefined,
  attempts: ReadonlyArray<CardHistoryAttempt> | null | undefined,
): string;
