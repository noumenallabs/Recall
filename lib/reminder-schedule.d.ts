export const COMMON_TIMEZONES: readonly string[];

export interface ReminderCandidateSchedule {
  exam?: string;
  reminder: string | null;
  reminderTz: string;
  lastRemindedOn: string | null;
  dailyDoneToday: number;
  dailySize: number;
  dueNow: number;
  targetSitting?: string | null;
}

export function isValidTimeZone(tz: string): boolean;

export function localDateTimeInTz(
  nowUtc: Date,
  timeZone: string
): { localDate: string; localMinutes: number; localTime: string } | null;

export function isReminderDue(
  candidate: ReminderCandidateSchedule,
  nowUtc?: Date,
  windowMinutes?: number
): { due: boolean; localDate: string | null; reason: string };

export function buildReminderMessage(
  candidate: {
    exam?: string;
    dueNow: number;
    dailyDoneToday: number;
    dailySize: number;
    targetSitting?: string | null;
  },
  origin?: string
): {
  title: string;
  subject: string;
  body: string;
  text: string;
  url: string;
};
