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
  weeklySchedule?: readonly number[] | null;
}

export function isValidTimeZone(tz: string): boolean;

export function localDateTimeInTz(
  nowUtc: Date,
  timeZone: string,
): { localDate: string; localMinutes: number; localTime: string } | null;

export function isReminderDue(
  candidate: ReminderCandidateSchedule,
  nowUtc?: Date,
  windowMinutes?: number,
): { due: boolean; localDate: string | null; reason: string };

export function buildReminderMessage(
  candidate: {
    exam?: string;
    dueNow: number;
    dailyDoneToday: number;
    dailySize: number;
    targetSitting?: string | null;
  },
  origin?: string,
): {
  title: string;
  subject: string;
  body: string;
  text: string;
  url: string;
};

export function canToggleStudyReminders(state: {
  reminder: string;
  guest: boolean;
  pushSubscribed: boolean;
}): boolean;

export function computeNextReminderEnabled(input: {
  prevReminder: string;
  nextReminder: string;
  reminderEnabled: boolean;
  guest: boolean;
  pushSubscribed: boolean;
}): boolean;

export function getReminderRowSummary(state: {
  reminder: string;
  reminderTz: string;
  reminderEnabled: boolean;
  reminderChannel: "email" | "push";
  guest: boolean;
  pushSubscribed: boolean;
}): string;

export function nextReminderEnabledOnPushDisconnect(state: {
  reminderEnabled: boolean;
  reminderChannel: "email" | "push";
  guest: boolean;
}): boolean;

export function executePushDisconnect<
  TPrefs extends {
    reminderEnabled: boolean;
    reminderChannel: "email" | "push";
  },
>(params: {
  preview: boolean;
  prevPrefs: TPrefs;
  prevPushSubscribed: boolean;
  guest: boolean;
  getBrowserSubscription?: () => Promise<{
    endpoint?: string | null;
    unsubscribe?: () => Promise<unknown>;
  } | null>;
  deletePushSubscription: (
    endpoint: string | null,
  ) => Promise<{ ok: boolean; message?: string }>;
  savePrefs: (next: TPrefs, prev: TPrefs) => Promise<boolean>;
  applyState: (next: {
    pushSubscribed: boolean;
    reminderEnabled: boolean;
  }) => void;
  restoreState: (prev: { pushSubscribed: boolean; prefs: TPrefs }) => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}): Promise<boolean>;
