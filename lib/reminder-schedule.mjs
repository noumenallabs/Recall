const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const COMMON_TIMEZONES = [
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Kathmandu",
  "Asia/Colombo",
  "Asia/Dhaka",
  "Europe/London",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Australia/Sydney",
  "UTC",
];

/**
 * Check whether an IANA timezone string is accepted by Intl.DateTimeFormat.
 * @param {string} tz
 * @returns {boolean}
 */
export function isValidTimeZone(tz) {
  if (typeof tz !== "string") return false;
  const trimmed = tz.trim();
  if (trimmed.length < 1 || trimmed.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolve the local YYYY-MM-DD date and minutes-since-midnight in `timeZone`.
 * @param {Date} nowUtc
 * @param {string} timeZone
 * @returns {{ localDate: string, localMinutes: number, localTime: string } | null}
 */
export function localDateTimeInTz(nowUtc, timeZone) {
  const safeTz = isValidTimeZone(timeZone) ? timeZone.trim() : "Asia/Kolkata";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(nowUtc);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const year = map.year;
  const month = map.month;
  const day = map.day;
  const hour = Number(map.hour === "24" ? "0" : map.hour);
  const minute = Number(map.minute);
  if (
    !year ||
    !month ||
    !day ||
    !Number.isFinite(hour) ||
    !Number.isFinite(minute)
  ) {
    return null;
  }
  return {
    localDate: `${year}-${month}-${day}`,
    localMinutes: hour * 60 + minute,
    localTime: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

/**
 * Convert a YYYY-MM-DD date string to a 0-based ISO weekday index (0 = Mon .. 6 = Sun).
 * @param {string} isoDate
 * @returns {number}
 */
function isoWeekdayIndexFromDate(isoDate) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/**
 * Decide whether a student should receive a study reminder right now.
 * Enforces:
 *  - at most one reminder per local calendar day
 *  - suppressed on scheduled rest days in the learner's local timezone
 *  - suppressed if daily goal is already met
 *  - suppressed if no due review questions remain
 *  - triggers when local time is within [targetMinutes, targetMinutes + windowMinutes)
 *
 * @param {{
 *   reminder: string | null,
 *   reminderTz: string,
 *   lastRemindedOn: string | null,
 *   dailyDoneToday: number,
 *   dailySize: number,
 *   dueNow: number,
 *   weeklySchedule?: readonly number[] | null,
 * }} candidate
 * @param {Date} [nowUtc=new Date()]
 * @param {number} [windowMinutes=60]
 * @returns {{ due: boolean, localDate: string | null, reason: string }}
 */
export function isReminderDue(
  candidate,
  nowUtc = new Date(),
  windowMinutes = 60,
) {
  if (!candidate || typeof candidate.reminder !== "string") {
    return { due: false, localDate: null, reason: "no_time" };
  }
  const match = TIME_RE.exec(candidate.reminder);
  if (!match) {
    return { due: false, localDate: null, reason: "invalid_time" };
  }

  const local = localDateTimeInTz(
    nowUtc,
    candidate.reminderTz || "Asia/Kolkata",
  );
  if (!local) {
    return { due: false, localDate: null, reason: "invalid_tz" };
  }

  if (
    Array.isArray(candidate.weeklySchedule) &&
    candidate.weeklySchedule.length === 7 &&
    Number(
      candidate.weeklySchedule[isoWeekdayIndexFromDate(local.localDate)],
    ) === 0
  ) {
    return { due: false, localDate: local.localDate, reason: "rest_day" };
  }

  if (candidate.lastRemindedOn === local.localDate) {
    return {
      due: false,
      localDate: local.localDate,
      reason: "already_reminded_today",
    };
  }

  const dailySize = Math.max(1, Number(candidate.dailySize) || 20);
  const dailyDone = Math.max(0, Number(candidate.dailyDoneToday) || 0);
  if (dailyDone >= dailySize) {
    return { due: false, localDate: local.localDate, reason: "daily_goal_met" };
  }

  const dueNow = Math.max(0, Number(candidate.dueNow) || 0);
  if (dueNow <= 0) {
    return {
      due: false,
      localDate: local.localDate,
      reason: "no_due_questions",
    };
  }

  const targetMinutes = Number(match[1]) * 60 + Number(match[2]);
  const safeWindow = Math.max(
    1,
    Math.min(180, Math.trunc(Number(windowMinutes) || 60)),
  );
  const delta = local.localMinutes - targetMinutes;
  if (delta < 0 || delta >= safeWindow) {
    return { due: false, localDate: local.localDate, reason: "outside_window" };
  }

  return { due: true, localDate: local.localDate, reason: "due" };
}

/**
 * Build concise, calm email & push copy for a due study reminder.
 * @param {{
 *   exam?: string,
 *   dueNow: number,
 *   dailyDoneToday: number,
 *   dailySize: number,
 *   targetSitting?: string | null,
 * }} candidate
 * @param {string} [origin='https://recall.local']
 */
export function buildReminderMessage(
  candidate,
  origin = "https://recall.local",
) {
  const dueNow = Math.max(0, Number(candidate.dueNow) || 0);
  const dailySize = Math.max(1, Number(candidate.dailySize) || 20);
  const dailyDone = Math.max(0, Number(candidate.dailyDoneToday) || 0);
  const remaining = Math.max(0, dailySize - dailyDone);
  const examLabel = candidate.exam === "inicet" ? "INI-CET" : "NEET-PG";
  const dueWord = dueNow === 1 ? "review is" : "reviews are";
  const practiceUrl = `${origin.replace(/\/$/, "")}/practice`;

  const subject = `Recall: ${dueNow} ${dueNow === 1 ? "review" : "reviews"} due for ${examLabel}`;
  const body = `${dueNow} ${dueWord} due today (${remaining} of ${dailySize} left in today’s split). Pick up where you left off.`;
  const text = `${body}\n\nOpen today’s paper: ${practiceUrl}\n\nTo change your study time or pause reminders, visit ${origin.replace(/\/$/, "")}/settings.`;

  return {
    title: subject,
    subject,
    body,
    text,
    url: "/practice",
  };
}

/**
 * Return whether the student can toggle daily study reminders (i.e. has a study
 * time set and at least one ready delivery channel: signed-in email or push).
 * @param {{ reminder: string, guest: boolean, pushSubscribed: boolean }} state
 * @returns {boolean}
 */
export function canToggleStudyReminders({ reminder, guest, pushSubscribed }) {
  return Boolean(reminder) && (!guest || Boolean(pushSubscribed));
}

/**
 * Compute the next `reminderEnabled` value when the preferred study time changes.
 * Moving from an empty study time to a valid time auto-enables reminders when a
 * delivery channel is ready (signed-in or push-subscribed guest). Guests without
 * push remain disabled until they link email or enable browser push.
 * @param {{
 *   prevReminder: string,
 *   nextReminder: string,
 *   reminderEnabled: boolean,
 *   guest: boolean,
 *   pushSubscribed: boolean,
 * }} input
 * @returns {boolean}
 */
export function computeNextReminderEnabled({
  prevReminder,
  nextReminder,
  reminderEnabled,
  guest,
  pushSubscribed,
}) {
  if (!nextReminder) return false;
  const channelReady = !guest || Boolean(pushSubscribed);
  if (!channelReady) return false;
  if (!prevReminder) return true;
  return Boolean(reminderEnabled);
}

/**
 * Compute the collapsed row subtitle for Study time & reminders in SettingsForm.
 * Ensures guests without push always see the setup prompt and never a paused
 * prompt without an available toggle.
 * @param {{
 *   reminder: string,
 *   reminderTz: string,
 *   reminderEnabled: boolean,
 *   reminderChannel: 'email' | 'push',
 *   guest: boolean,
 *   pushSubscribed: boolean,
 * }} state
 * @returns {string}
 */
export function getReminderRowSummary({
  reminder,
  reminderTz,
  reminderEnabled,
  reminderChannel,
  guest,
  pushSubscribed,
}) {
  if (!reminder) {
    return "Get a daily nudge when reviews are due.";
  }
  if (guest && !pushSubscribed) {
    return "Link an email or enable push to send reminders";
  }
  if (reminderEnabled) {
    const channelLabel = guest || reminderChannel === "push" ? "push" : "email";
    return `Daily ${channelLabel} reminder (${reminderTz})`;
  }
  return "Reminders paused · tap to enable";
}

/**
 * Compute the next `reminderEnabled` value after disconnecting browser push.
 * Preserves enabled state only when a signed-in student is actively using email.
 * @param {{
 *   reminderEnabled: boolean,
 *   reminderChannel: 'email' | 'push',
 *   guest: boolean,
 * }} state
 * @returns {boolean}
 */
export function nextReminderEnabledOnPushDisconnect({
  reminderEnabled,
  reminderChannel,
  guest,
}) {
  if (!guest && reminderChannel === "email") {
    return Boolean(reminderEnabled);
  }
  return false;
}

/**
 * Orchestrate disconnecting browser push with rollback on server or prefs failure.
 * @template TPrefs
 * @param {{
 *   preview: boolean,
 *   prevPrefs: TPrefs & { reminderEnabled: boolean, reminderChannel: 'email' | 'push' },
 *   prevPushSubscribed: boolean,
 *   guest: boolean,
 *   getBrowserSubscription?: () => Promise<{ endpoint?: string | null, unsubscribe?: () => Promise<unknown> } | null>,
 *   deletePushSubscription: (endpoint: string | null) => Promise<{ ok: boolean, message?: string }>,
 *   savePrefs: (next: TPrefs, prev: TPrefs) => Promise<boolean>,
 *   applyState: (next: { pushSubscribed: boolean, reminderEnabled: boolean }) => void,
 *   restoreState: (prev: { pushSubscribed: boolean, prefs: TPrefs }) => void,
 *   onSuccess: (message: string) => void,
 *   onError: (message: string) => void,
 * }} params
 * @returns {Promise<boolean>}
 */
export async function executePushDisconnect({
  preview,
  prevPrefs,
  prevPushSubscribed,
  guest,
  getBrowserSubscription,
  deletePushSubscription,
  savePrefs,
  applyState,
  restoreState,
  onSuccess,
  onError,
}) {
  let browserSub = null;
  let endpoint = null;
  if (!preview && typeof getBrowserSubscription === "function") {
    try {
      browserSub = await getBrowserSubscription();
      endpoint =
        typeof browserSub?.endpoint === "string" && browserSub.endpoint
          ? browserSub.endpoint
          : null;
    } catch {
      browserSub = null;
      endpoint = null;
    }
  }

  let deleted;
  try {
    deleted = await deletePushSubscription(endpoint);
  } catch {
    restoreState({ pushSubscribed: prevPushSubscribed, prefs: prevPrefs });
    onError(
      "Could not disconnect browser push notifications. Check your connection and try again.",
    );
    return false;
  }

  if (!deleted?.ok) {
    restoreState({ pushSubscribed: prevPushSubscribed, prefs: prevPrefs });
    onError(
      deleted?.message || "Could not disconnect browser push notifications.",
    );
    return false;
  }

  const nextEnabled = nextReminderEnabledOnPushDisconnect({
    reminderEnabled: prevPrefs.reminderEnabled,
    reminderChannel: prevPrefs.reminderChannel,
    guest,
  });

  applyState({ pushSubscribed: false, reminderEnabled: nextEnabled });

  if (nextEnabled !== prevPrefs.reminderEnabled) {
    let prefsSaved = false;
    try {
      prefsSaved = await savePrefs(
        { ...prevPrefs, reminderEnabled: nextEnabled },
        prevPrefs,
      );
    } catch {
      prefsSaved = false;
    }
    if (!prefsSaved) {
      restoreState({ pushSubscribed: prevPushSubscribed, prefs: prevPrefs });
      onError(
        "Could not update reminder settings after disconnecting browser push. Please try again.",
      );
      return false;
    }
  }

  if (browserSub && typeof browserSub.unsubscribe === "function") {
    try {
      await browserSub.unsubscribe();
    } catch {
      // Server subscription is already removed; ignore browser unsubscribe failures.
    }
  }

  onSuccess("Browser push reminders disconnected on this device.");
  return true;
}
