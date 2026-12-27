import type { RegisterRow } from "./traps";

export interface CountdownPlanInput {
  examDate: string;
  today: string;
  dailyMinutes: number;
  register: readonly RegisterRow[];
  minutesPerQuestion?: number;
  bufferDays?: number;
  missedDays?: number;
  /** Questions due today; when given, today's review target uses it instead of the 7-day count. */
  dueNow?: number | null;
  /** Optional explicit daily cap on new questions (0..200). */
  dailyNewCap?: number | null;
  /** Optional explicit daily cap on due reviews (1..500). */
  dailyReviewCap?: number | null;
}

export interface PrioritySubject {
  subject: string;
  score: number;
  slipping: number;
  unseen: number;
  dailyShare: number;
  reason: string;
}

export interface CountdownPlan {
  examDate: string;
  today: string;
  dailyMinutes: number;
  minutesPerQuestion: number;
  bufferDays: number;
  missedDays: number;
  daysLeft: number;
  effectiveStudyDays: number;
  dailyQuestionBudget: number;
  dailyNewCap: number | null;
  dailyReviewCap: number | null;
  hasCustomCaps: boolean;
  totalUnseen: number;
  totalSlipping: number;
  totalHolding: number;
  totalSolid: number;
  totalBank: number;
  dailyReviewTarget: number;
  dailyNewTarget: number;
  dailyTotalTarget: number;
  onTrack: boolean;
  neededMinutesPerDay: number | null;
  inBufferWindow: boolean;
  isMaintenanceMode: boolean;
  prioritySubjects: PrioritySubject[];
  replanNote: string | null;
}

export function addDaysIso(isoDate: string, days: number): string;

export function buildCountdownPlan(input: CountdownPlanInput): CountdownPlan;

export function computeMissedDays(
  activityDays: readonly { day: string; answered: number }[] | null | undefined,
  today: string,
): number;

export function replanAfterMissedDays(
  planInput: CountdownPlanInput,
  missedDays?: number,
): CountdownPlan;
