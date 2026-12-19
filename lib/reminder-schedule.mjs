const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Kathmandu',
  'Asia/Colombo',
  'Asia/Dhaka',
  'Europe/London',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Australia/Sydney',
  'UTC',
];

/**
 * Check whether an IANA timezone string is accepted by Intl.DateTimeFormat.
 * @param {string} tz
 * @returns {boolean}
 */
export function isValidTimeZone(tz) {
  if (typeof tz !== 'string') return false;
  const trimmed = tz.trim();
  if (trimmed.length < 1 || trimmed.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', {timeZone: trimmed});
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
  const safeTz = isValidTimeZone(timeZone) ? timeZone.trim() : 'Asia/Kolkata';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(nowUtc);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const year = map.year;
  const month = map.month;
  const day = map.day;
  const hour = Number(map.hour === '24' ? '0' : map.hour);
  const minute = Number(map.minute);
  if (!year || !month || !day || !Number.isFinite(hour) || !Number.isFinite(minute)) {
    return null;
  }
  return {
    localDate: `${year}-${month}-${day}`,
    localMinutes: hour * 60 + minute,
    localTime: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  };
}

/**
 * Decide whether a student should receive a study reminder right now.
 * Enforces:
 *  - at most one reminder per local calendar day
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
 * }} candidate
 * @param {Date} [nowUtc=new Date()]
 * @param {number} [windowMinutes=60]
 * @returns {{ due: boolean, localDate: string | null, reason: string }}
 */
export function isReminderDue(candidate, nowUtc = new Date(), windowMinutes = 60) {
  if (!candidate || typeof candidate.reminder !== 'string') {
    return {due: false, localDate: null, reason: 'no_time'};
  }
  const match = TIME_RE.exec(candidate.reminder);
  if (!match) {
    return {due: false, localDate: null, reason: 'invalid_time'};
  }

  const local = localDateTimeInTz(nowUtc, candidate.reminderTz || 'Asia/Kolkata');
  if (!local) {
    return {due: false, localDate: null, reason: 'invalid_tz'};
  }

  if (candidate.lastRemindedOn === local.localDate) {
    return {due: false, localDate: local.localDate, reason: 'already_reminded_today'};
  }

  const dailySize = Math.max(1, Number(candidate.dailySize) || 20);
  const dailyDone = Math.max(0, Number(candidate.dailyDoneToday) || 0);
  if (dailyDone >= dailySize) {
    return {due: false, localDate: local.localDate, reason: 'daily_goal_met'};
  }

  const dueNow = Math.max(0, Number(candidate.dueNow) || 0);
  if (dueNow <= 0) {
    return {due: false, localDate: local.localDate, reason: 'no_due_questions'};
  }

  const targetMinutes = Number(match[1]) * 60 + Number(match[2]);
  const safeWindow = Math.max(1, Math.min(180, Math.trunc(Number(windowMinutes) || 60)));
  const delta = local.localMinutes - targetMinutes;
  if (delta < 0 || delta >= safeWindow) {
    return {due: false, localDate: local.localDate, reason: 'outside_window'};
  }

  return {due: true, localDate: local.localDate, reason: 'due'};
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
export function buildReminderMessage(candidate, origin = 'https://recall.local') {
  const dueNow = Math.max(0, Number(candidate.dueNow) || 0);
  const dailySize = Math.max(1, Number(candidate.dailySize) || 20);
  const dailyDone = Math.max(0, Number(candidate.dailyDoneToday) || 0);
  const remaining = Math.max(0, dailySize - dailyDone);
  const examLabel = candidate.exam === 'inicet' ? 'INI-CET' : 'NEET-PG';
  const dueWord = dueNow === 1 ? 'review is' : 'reviews are';
  const practiceUrl = `${origin.replace(/\/$/, '')}/practice`;

  const subject = `Recall: ${dueNow} ${dueNow === 1 ? 'review' : 'reviews'} due for ${examLabel}`;
  const body = `${dueNow} ${dueWord} due today (${remaining} of ${dailySize} left in today’s split). Pick up where you left off.`;
  const text = `${body}\n\nOpen today’s paper: ${practiceUrl}\n\nTo change your study time or pause reminders, visit ${origin.replace(/\/$/, '')}/settings.`;

  return {
    title: subject,
    subject,
    body,
    text,
    url: '/practice',
  };
}
