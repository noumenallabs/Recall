import type { RegisterRow } from './traps';

export const WEEKDAY_LABELS: readonly string[];
export const WEEKLY_PRESET_LIGHT_WEEKDAYS: readonly number[];

export interface WeekDaySummary {
  weekdayIndex: number;
  label: string;
  minutes: number;
  questionBudget: number;
  isRest: boolean;
  isToday: boolean;
}

export interface NextStudyDay {
  weekdayIndex: number;
  label: string;
  minutes: number;
  questionBudget: number;
}

export interface CountdownPlanInput {
  examDate: string;
  today: string;
  dailyMinutes: number;
  /** Optional 7-element Mon..Sun study minutes array (0 = rest day, 15..360 = active). */
  weeklySchedule?: readonly number[] | null;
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
  todayWeekdayIndex: number;
  todayMinutes: number;
  isRestDay: boolean;
  dailyMinutes: number;
  weeklySchedule: number[];
  weeklyMinutesCapacity: number;
  weeklyQuestionCapacity: number;
  restDaysRemaining: number;
  weekSummary: WeekDaySummary[];
  nextStudyDay: NextStudyDay | null;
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

export function isoWeekdayIndex(value: string | Date): number;

export function questionBudgetForMinutes(
  minutes: number,
  minutesPerQuestion?: number
): number;

export function normalizeWeeklySchedule(
  weeklySchedule: readonly number[] | null | undefined,
  fallbackDailyMinutes: number
): number[];

export function formatRestDaysSummary(
  weeklySchedule: readonly number[] | null | undefined
): string | null;

export function findNextStudyDay(
  today: string,
  forecast: readonly { day: string; count: number }[] | null | undefined,
  weeklySchedule?: readonly number[] | null
): { day: string; reviews: number } | null;

export function buildCountdownPlan(input: CountdownPlanInput): CountdownPlan;

export function computeMissedDays(
  activityDays: readonly { day: string; answered: number }[] | null | undefined,
  today: string,
  weeklySchedule?: readonly number[] | null
): number;

export function replanAfterMissedDays(
  planInput: CountdownPlanInput,
  missedDays?: number
): CountdownPlan;
