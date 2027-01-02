import {FOCUS_SUBJECTS} from './focus-subjects';
import {isValidTimeZone} from './reminder-schedule';
import {isTextSizePref, isThemePref} from './reading-prefs';

export const BACKUP_SCHEMA_VERSION = 1;
export const MAX_BACKUP_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_JSON_DEPTH = 16;

export const RESTORE_MODES = ['merge', 'replace', 'settings'] as const;
export type RestoreMode = (typeof RESTORE_MODES)[number];

export const BACKUP_ARRAY_DOMAINS = [
  'gtLogs',
  'entries',
  'studentConcepts',
  'attempts',
  'schedule',
  'diagnostics',
  'questionNotes',
  'questionHighlights',
  'bookmarkTags',
  'savedItemTags',
  'flashcardDecks',
  'flashcards',
] as const;

export type BackupArrayDomain = (typeof BACKUP_ARRAY_DOMAINS)[number];

export const BACKUP_PREF_KEYS = [
  'exam',
  'showMarks',
  'reminder',
  'reminderTz',
  'reminderEnabled',
  'reminderChannel',
  'targetSitting',
  'dailyMinutes',
  'weeklySchedule',
  'dailyNewCap',
  'dailyReviewCap',
  'desiredRetention',
  'leechThreshold',
  'leechAction',
  'theme',
  'textSize',
  'onboardingStartedAt',
  'onboardingCompletedAt',
  'onboardingSkippedAt',
  'focusSubjects',
  'newReviewMix',
  'reviewSortOrder',
] as const;

export type BackupDomainCounts = {
  gtLogs: number;
  entries: number;
  studentConcepts: number;
  attempts: number;
  schedule: number;
  diagnostics: number;
  questionNotes: number;
  questionHighlights: number;
  bookmarkTags: number;
  savedItemTags: number;
  flashcardDecks: number;
  flashcards: number;
  prefs: number;
};

export type BackupSkippedSummary = {
  total: number;
  entries: number;
  studentConcepts: number;
  attempts: number;
  schedule: number;
  diagnostics: number;
  questionNotes: number;
  questionHighlights: number;
  savedItemTags: number;
  retiredItems: string[];
  retiredConcepts: string[];
};

export type BackupRestoreResult = {
  dryRun: boolean;
  mode: RestoreMode;
  schemaVersion: number | null;
  counts: BackupDomainCounts;
  skipped: BackupSkippedSummary;
  appliedPrefs?: {
    theme?: 'system' | 'light' | 'dark';
    textSize?: 's' | 'm' | 'l';
  };
};

export type BackupParseResult =
  | {
      ok: true;
      schemaVersion: number | null;
      payload: Record<string, unknown>;
      prefsCount: number;
    }
  | {
      ok: false;
      code: 'FILE_TOO_LARGE' | 'JSON_TOO_DEEP' | 'INVALID_JSON' | 'UNSUPPORTED_VERSION' | 'INVALID_PAYLOAD' | 'INVALID_PREFS';
      error: string;
      recovery: string;
    };

const NEW_REVIEW_MIXES: readonly string[] = ['due_first', 'new_first', 'interleave'];
const REVIEW_SORT_ORDERS: readonly string[] = ['due_date', 'shortest_interval', 'most_lapsed', 'most_overdue'];
const TIME_HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidIsoDate(raw: string): boolean {
  if (!DATE_ISO.test(raw)) return false;
  const [yStr, mStr, dStr] = raw.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() === m - 1 &&
    parsed.getUTCDate() === d
  );
}

function isValidTimestamp(raw: unknown): boolean {
  return typeof raw === 'string' && raw.length <= 64 && !Number.isNaN(Date.parse(raw));
}

export function isRestoreMode(value: unknown): value is RestoreMode {
  return typeof value === 'string' && (RESTORE_MODES as readonly string[]).includes(value);
}

/**
 * Single-pass linear scanner that checks JSON container nesting depth
 * BEFORE calling JSON.parse so deeply nested payloads cannot exhaust memory or stack.
 */
export function checkJsonDepth(
  raw: string,
  maxDepth = MAX_JSON_DEPTH,
): {ok: true} | {ok: false; depth: number} {
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw.charCodeAt(i);
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === 92 /* \ */) {
        escaped = true;
      } else if (ch === 34 /* " */) {
        inString = false;
      }
      continue;
    }

    if (ch === 34 /* " */) {
      inString = true;
    } else if (ch === 123 /* { */ || ch === 91 /* [ */) {
      depth += 1;
      if (depth > maxDepth) {
        return {ok: false, depth};
      }
    } else if (ch === 125 /* } */ || ch === 93 /* ] */) {
      if (depth > 0) depth -= 1;
    }
  }

  return {ok: true};
}

function stripStudentIds(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => stripStudentIds(item));
  }
  if (!isPlainObject(value)) return value;
  const clean: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value)) {
    if (key === 'student_id' || key === 'studentId') continue;
    clean[key] = stripStudentIds(val);
  }
  return clean;
}

function validatePrefsObject(
  rawPrefs: unknown,
): {ok: true; sanitized: Record<string, unknown> | null; count: number} | {ok: false; error: string} {
  if (rawPrefs === undefined || rawPrefs === null) {
    return {ok: true, sanitized: null, count: 0};
  }
  if (!isPlainObject(rawPrefs)) {
    return {ok: false, error: 'Preferences in this backup must be a JSON object.'};
  }

  const out: Record<string, unknown> = {};
  let count = 0;

  if ('exam' in rawPrefs && rawPrefs.exam !== null && rawPrefs.exam !== undefined) {
    if (rawPrefs.exam !== 'neetpg' && rawPrefs.exam !== 'inicet') {
      return {ok: false, error: 'Backup preference "exam" must be "neetpg" or "inicet".'};
    }
    out.exam = rawPrefs.exam;
    count += 1;
  }

  if ('showMarks' in rawPrefs && rawPrefs.showMarks !== null && rawPrefs.showMarks !== undefined) {
    if (typeof rawPrefs.showMarks !== 'boolean') {
      return {ok: false, error: 'Backup preference "showMarks" must be a boolean.'};
    }
    out.showMarks = rawPrefs.showMarks;
    count += 1;
  }

  if ('reminder' in rawPrefs) {
    if (rawPrefs.reminder !== null && (typeof rawPrefs.reminder !== 'string' || !TIME_HHMM.test(rawPrefs.reminder))) {
      return {ok: false, error: 'Backup preference "reminder" must be null or HH:MM (24-hour).'};
    }
    out.reminder = rawPrefs.reminder;
    count += 1;
  }

  if ('reminderTz' in rawPrefs && rawPrefs.reminderTz !== null && rawPrefs.reminderTz !== undefined) {
    if (
      typeof rawPrefs.reminderTz !== 'string' ||
      rawPrefs.reminderTz.trim().length < 1 ||
      rawPrefs.reminderTz.trim().length > 64 ||
      !isValidTimeZone(rawPrefs.reminderTz.trim())
    ) {
      return {ok: false, error: 'Backup preference "reminderTz" is not a valid IANA timezone.'};
    }
    out.reminderTz = rawPrefs.reminderTz.trim();
    count += 1;
  }

  if ('reminderEnabled' in rawPrefs && rawPrefs.reminderEnabled !== null && rawPrefs.reminderEnabled !== undefined) {
    if (typeof rawPrefs.reminderEnabled !== 'boolean') {
      return {ok: false, error: 'Backup preference "reminderEnabled" must be a boolean.'};
    }
    out.reminderEnabled = rawPrefs.reminderEnabled;
    count += 1;
  }

  if ('reminderChannel' in rawPrefs && rawPrefs.reminderChannel !== null && rawPrefs.reminderChannel !== undefined) {
    if (rawPrefs.reminderChannel !== 'email' && rawPrefs.reminderChannel !== 'push') {
      return {ok: false, error: 'Backup preference "reminderChannel" must be "email" or "push".'};
    }
    out.reminderChannel = rawPrefs.reminderChannel;
    count += 1;
  }

  if ('targetSitting' in rawPrefs) {
    if (rawPrefs.targetSitting !== null && (typeof rawPrefs.targetSitting !== 'string' || !isValidIsoDate(rawPrefs.targetSitting))) {
      return {ok: false, error: 'Backup preference "targetSitting" must be null or a valid YYYY-MM-DD date.'};
    }
    out.targetSitting = rawPrefs.targetSitting;
    count += 1;
  }

  if ('dailyMinutes' in rawPrefs && rawPrefs.dailyMinutes !== null && rawPrefs.dailyMinutes !== undefined) {
    if (!Number.isInteger(rawPrefs.dailyMinutes) || (rawPrefs.dailyMinutes as number) < 15 || (rawPrefs.dailyMinutes as number) > 360) {
      return {ok: false, error: 'Backup preference "dailyMinutes" must be an integer between 15 and 360.'};
    }
    out.dailyMinutes = rawPrefs.dailyMinutes;
    count += 1;
  }

  if ('weeklySchedule' in rawPrefs) {
    if (rawPrefs.weeklySchedule !== null) {
      if (!Array.isArray(rawPrefs.weeklySchedule) || rawPrefs.weeklySchedule.length !== 7) {
        return {ok: false, error: 'Backup preference "weeklySchedule" must be null or a 7-day array.'};
      }
      let activeDays = 0;
      for (const day of rawPrefs.weeklySchedule) {
        if (!Number.isInteger(day) || (day !== 0 && ((day as number) < 15 || (day as number) > 360))) {
          return {ok: false, error: 'Each day in "weeklySchedule" must be 0 or between 15 and 360.'};
        }
        if ((day as number) > 0) activeDays += 1;
      }
      if (activeDays < 1) {
        return {ok: false, error: 'Backup preference "weeklySchedule" must have at least one active day.'};
      }
    }
    out.weeklySchedule = rawPrefs.weeklySchedule;
    count += 1;
  }

  if ('dailyNewCap' in rawPrefs) {
    if (
      rawPrefs.dailyNewCap !== null &&
      (!Number.isInteger(rawPrefs.dailyNewCap) || (rawPrefs.dailyNewCap as number) < 0 || (rawPrefs.dailyNewCap as number) > 200)
    ) {
      return {ok: false, error: 'Backup preference "dailyNewCap" must be null or an integer between 0 and 200.'};
    }
    out.dailyNewCap = rawPrefs.dailyNewCap;
    count += 1;
  }

  if ('dailyReviewCap' in rawPrefs) {
    if (
      rawPrefs.dailyReviewCap !== null &&
      (!Number.isInteger(rawPrefs.dailyReviewCap) || (rawPrefs.dailyReviewCap as number) < 1 || (rawPrefs.dailyReviewCap as number) > 500)
    ) {
      return {ok: false, error: 'Backup preference "dailyReviewCap" must be null or an integer between 1 and 500.'};
    }
    out.dailyReviewCap = rawPrefs.dailyReviewCap;
    count += 1;
  }

  if ('desiredRetention' in rawPrefs && rawPrefs.desiredRetention !== null && rawPrefs.desiredRetention !== undefined) {
    if (!Number.isInteger(rawPrefs.desiredRetention) || (rawPrefs.desiredRetention as number) < 75 || (rawPrefs.desiredRetention as number) > 95) {
      return {ok: false, error: 'Backup preference "desiredRetention" must be an integer between 75 and 95.'};
    }
    out.desiredRetention = rawPrefs.desiredRetention;
    count += 1;
  }

  if ('leechThreshold' in rawPrefs && rawPrefs.leechThreshold !== null && rawPrefs.leechThreshold !== undefined) {
    if (!Number.isInteger(rawPrefs.leechThreshold) || (rawPrefs.leechThreshold as number) < 2 || (rawPrefs.leechThreshold as number) > 20) {
      return {ok: false, error: 'Backup preference "leechThreshold" must be an integer between 2 and 20.'};
    }
    out.leechThreshold = rawPrefs.leechThreshold;
    count += 1;
  }

  if ('leechAction' in rawPrefs && rawPrefs.leechAction !== null && rawPrefs.leechAction !== undefined) {
    if (rawPrefs.leechAction !== 'warn' && rawPrefs.leechAction !== 'suspend' && rawPrefs.leechAction !== 'off') {
      return {ok: false, error: 'Backup preference "leechAction" must be "warn", "suspend", or "off".'};
    }
    out.leechAction = rawPrefs.leechAction;
    count += 1;
  }

  if ('theme' in rawPrefs && rawPrefs.theme !== null && rawPrefs.theme !== undefined) {
    if (!isThemePref(rawPrefs.theme)) {
      return {ok: false, error: 'Backup preference "theme" must be "system", "light", or "dark".'};
    }
    out.theme = rawPrefs.theme;
    count += 1;
  }

  if ('textSize' in rawPrefs && rawPrefs.textSize !== null && rawPrefs.textSize !== undefined) {
    if (!isTextSizePref(rawPrefs.textSize)) {
      return {ok: false, error: 'Backup preference "textSize" must be "s", "m", or "l".'};
    }
    out.textSize = rawPrefs.textSize;
    count += 1;
  }

  for (const tsKey of ['onboardingStartedAt', 'onboardingCompletedAt', 'onboardingSkippedAt'] as const) {
    if (tsKey in rawPrefs) {
      if (rawPrefs[tsKey] !== null && !isValidTimestamp(rawPrefs[tsKey])) {
        return {ok: false, error: `Backup preference "${tsKey}" must be null or a valid ISO timestamp.`};
      }
      out[tsKey] = rawPrefs[tsKey];
      count += 1;
    }
  }

  if ('focusSubjects' in rawPrefs) {
    const focus = rawPrefs.focusSubjects;
    if (
      focus !== null &&
      (!Array.isArray(focus) || focus.some((s) => typeof s !== 'string' || !(FOCUS_SUBJECTS as readonly string[]).includes(s)))
    ) {
      return {ok: false, error: 'Backup preference "focusSubjects" must be null or a list of NEET-PG subjects.'};
    }
    out.focusSubjects = focus;
    count += 1;
  }

  if ('newReviewMix' in rawPrefs && rawPrefs.newReviewMix !== null && rawPrefs.newReviewMix !== undefined) {
    if (!NEW_REVIEW_MIXES.includes(rawPrefs.newReviewMix as string)) {
      return {ok: false, error: 'Backup preference "newReviewMix" must be "due_first", "new_first", or "interleave".'};
    }
    out.newReviewMix = rawPrefs.newReviewMix;
    count += 1;
  }

  if ('reviewSortOrder' in rawPrefs && rawPrefs.reviewSortOrder !== null && rawPrefs.reviewSortOrder !== undefined) {
    if (!REVIEW_SORT_ORDERS.includes(rawPrefs.reviewSortOrder as string)) {
      return {
        ok: false,
        error: 'Backup preference "reviewSortOrder" must be "due_date", "shortest_interval", "most_lapsed", or "most_overdue".',
      };
    }
    out.reviewSortOrder = rawPrefs.reviewSortOrder;
    count += 1;
  }

  return {ok: true, sanitized: out, count};
}

export function validateBackupPayload(raw: unknown): BackupParseResult {
  if (!isPlainObject(raw)) {
    return {
      ok: false,
      code: 'INVALID_PAYLOAD',
      error: 'This file is not a valid Recall backup.',
      recovery: 'Upload a recall-my-data.json file downloaded from Recall Settings.',
    };
  }

  let schemaVersion: number | null = null;
  if ('schemaVersion' in raw && raw.schemaVersion !== undefined && raw.schemaVersion !== null) {
    if (!Number.isInteger(raw.schemaVersion) || raw.schemaVersion !== BACKUP_SCHEMA_VERSION) {
      return {
        ok: false,
        code: 'UNSUPPORTED_VERSION',
        error: `Backup schema version ${String(raw.schemaVersion)} is not supported.`,
        recovery: 'Download a fresh recall-my-data.json from Settings and try again.',
      };
    }
    schemaVersion = raw.schemaVersion as number;
  }

  const hasKnownDomain =
    BACKUP_ARRAY_DOMAINS.some((domain) => domain in raw) || 'prefs' in raw;
  if (!hasKnownDomain) {
    return {
      ok: false,
      code: 'INVALID_PAYLOAD',
      error: 'This JSON file does not contain Recall backup data.',
      recovery: 'Choose a recall-my-data.json file exported from Recall Settings.',
    };
  }

  const sanitized: Record<string, unknown> = {};
  if (schemaVersion !== null) {
    sanitized.schemaVersion = schemaVersion;
  }

  for (const domain of BACKUP_ARRAY_DOMAINS) {
    const val = raw[domain];
    if (val === undefined) {
      sanitized[domain] = [];
      continue;
    }
    if (!Array.isArray(val)) {
      return {
        ok: false,
        code: 'INVALID_PAYLOAD',
        error: `Backup section "${domain}" has an unexpected format.`,
        recovery: 'Re-export recall-my-data.json without editing the file structure.',
      };
    }
    sanitized[domain] = stripStudentIds(val);
  }

  const prefsCheck = validatePrefsObject(raw.prefs);
  if (!prefsCheck.ok) {
    return {
      ok: false,
      code: 'INVALID_PREFS',
      error: prefsCheck.error,
      recovery: 'Re-export recall-my-data.json from Recall Settings without manual edits.',
    };
  }
  sanitized.prefs = prefsCheck.sanitized;

  return {
    ok: true,
    schemaVersion,
    payload: sanitized,
    prefsCount: prefsCheck.count,
  };
}

export function parseBackupJsonText(raw: string, byteLength?: number): BackupParseResult {
  const bytes = byteLength ?? new TextEncoder().encode(raw).byteLength;
  if (bytes > MAX_BACKUP_BYTES) {
    return {
      ok: false,
      code: 'FILE_TOO_LARGE',
      error: 'This backup file exceeds the 5 MB limit.',
      recovery: 'Choose an unmodified recall-my-data.json file under 5 MB.',
    };
  }

  if (raw.trim().length === 0) {
    return {
      ok: false,
      code: 'INVALID_JSON',
      error: 'This backup file is empty.',
      recovery: 'Select a valid recall-my-data.json file downloaded from Recall Settings.',
    };
  }

  const depthCheck = checkJsonDepth(raw, MAX_JSON_DEPTH);
  if (!depthCheck.ok) {
    return {
      ok: false,
      code: 'JSON_TOO_DEEP',
      error: 'This JSON file is nested too deeply to safely parse.',
      recovery: 'Select an unmodified recall-my-data.json file downloaded from Recall Settings.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      code: 'INVALID_JSON',
      error: 'This file is not valid JSON.',
      recovery: 'Check that the file was not truncated or renamed, then upload recall-my-data.json again.',
    };
  }

  return validateBackupPayload(parsed);
}

export function formatBackupByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function formatRestoreSummaryText(result: BackupRestoreResult): string {
  if (result.mode === 'settings') {
    const prefsLabel = result.counts.prefs === 1 ? '1 study preference' : `${result.counts.prefs} study preferences`;
    return `Restored ${prefsLabel}. Your study history was not changed.`;
  }

  const parts: string[] = [];
  const {counts, skipped} = result;
  if (counts.attempts > 0) parts.push(`${counts.attempts} ${counts.attempts === 1 ? 'attempt' : 'attempts'}`);
  if (counts.schedule > 0) parts.push(`${counts.schedule} scheduled ${counts.schedule === 1 ? 'card' : 'cards'}`);
  if (counts.gtLogs > 0) parts.push(`${counts.gtLogs} GT ${counts.gtLogs === 1 ? 'log' : 'logs'}`);
  if (counts.entries > 0) parts.push(`${counts.entries} ${counts.entries === 1 ? 'trap entry' : 'trap entries'}`);
  if (counts.studentConcepts > 0) parts.push(`${counts.studentConcepts} ${counts.studentConcepts === 1 ? 'concept' : 'concepts'}`);
  if (counts.diagnostics > 0) parts.push(`${counts.diagnostics} ${counts.diagnostics === 1 ? 'diagnostic' : 'diagnostics'}`);
  if (counts.questionNotes > 0) parts.push(`${counts.questionNotes} ${counts.questionNotes === 1 ? 'note' : 'notes'}`);
  if (counts.questionHighlights > 0) parts.push(`${counts.questionHighlights} ${counts.questionHighlights === 1 ? 'highlight' : 'highlights'}`);
  if (counts.bookmarkTags > 0) parts.push(`${counts.bookmarkTags} bookmark ${counts.bookmarkTags === 1 ? 'tag' : 'tags'}`);
  if (counts.savedItemTags > 0) parts.push(`${counts.savedItemTags} saved ${counts.savedItemTags === 1 ? 'tag' : 'tags'}`);
  if (counts.flashcards > 0) parts.push(`${counts.flashcards} ${counts.flashcards === 1 ? 'flashcard' : 'flashcards'}`);
  if (counts.prefs > 0) parts.push(`${counts.prefs} ${counts.prefs === 1 ? 'preference' : 'preferences'}`);

  const base = parts.length > 0 ? `Restored ${parts.join(', ')}.` : 'Backup applied. No new records needed updating.';
  if (skipped.total > 0) {
    return `${base} Skipped ${skipped.total} ${skipped.total === 1 ? 'record' : 'records'} referencing retired items.`;
  }
  return base;
}
