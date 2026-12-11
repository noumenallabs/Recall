import type { RegisterRow } from './traps';

export interface CountdownPlanInput {
  examDate: string;
  today: string;
  dailyMinutes: number;
  register: readonly RegisterRow[];
  minutesPerQuestion?: number;
  bufferDays?: number;
  missedDays?: number;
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

export function replanAfterMissedDays(
  planInput: CountdownPlanInput,
  missedDays?: number
): CountdownPlan;
