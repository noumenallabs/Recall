export const MAX_QUESTION_ELAPSED_MS: number;
export const NEET_PG_TARGET_SEC: number;
export const INI_CET_TARGET_SEC: number;

export type PaceCategory = 'rushed_wrong' | 'rushed' | 'overtime' | 'on_pace';

export function getTargetSeconds(examOrProfile?: string | null): number;
export function clampElapsedMs(ms: unknown): number | null;
export function formatQuestionDuration(ms: number | null | undefined): string;
export function formatTotalDuration(ms: number | null | undefined): string;
export function formatAllottedSeconds(seconds: number | null | undefined): string;
export function classifyPace(
  elapsedMs: number | null | undefined,
  targetSec?: number,
  outcome?: 'wrong' | 'correct' | 'skipped' | null,
): PaceCategory | null;

export type PaceBadge = {
  label: string;
  pace: 'ok' | 'slow' | 'rushed';
};

export function formatPaceBadge(
  elapsedMs: number | null | undefined,
  targetSec?: number,
  outcome?: 'wrong' | 'correct' | 'skipped' | null,
): PaceBadge | null;

export interface ActiveQuestionTimer {
  start(): void;
  pause(): number;
  consume(): number;
  peek(): number;
  reset(active?: boolean): void;
  isRunning(): boolean;
}

export function createActiveQuestionTimer(now?: () => number): ActiveQuestionTimer;
