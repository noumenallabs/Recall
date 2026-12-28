/**
 * Shared pacing constants, duration formatters, and visibility-safe active question timer
 * for Recall timed mocks, practice sessions, mock review, and the Mark sheet.
 */

export const MAX_QUESTION_ELAPSED_MS = 600_000;
const RUSHED_THRESHOLD_MS = 20_000;
export const NEET_PG_TARGET_SEC = 63;
export const INI_CET_TARGET_SEC = 54;

/**
 * Returns the exam target pace in seconds per question.
 * NEET-PG: 200 questions / 210 minutes = 63s.
 * INI-CET: 200 questions / 180 minutes = 54s.
 * @param {string | null | undefined} examOrProfile
 * @returns {number}
 */
export function getTargetSeconds(examOrProfile) {
  if (examOrProfile === 'ini-cet' || examOrProfile === 'inicet') {
    return INI_CET_TARGET_SEC;
  }
  return NEET_PG_TARGET_SEC;
}

/**
 * Clamps an elapsed duration in milliseconds to [0, MAX_QUESTION_ELAPSED_MS].
 * Returns null for null, undefined, or non-finite inputs.
 * @param {unknown} ms
 * @returns {number | null}
 */
export function clampElapsedMs(ms) {
  if (ms === null || ms === undefined) return null;
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return null;
  if (ms <= 0) return 0;
  return Math.min(MAX_QUESTION_ELAPSED_MS, Math.round(ms));
}

/**
 * Formats a per-question elapsed duration in milliseconds for compact badges/tables.
 * Examples: 14000 -> "14s", 79000 -> "1m 19s", 120000 -> "2m 00s".
 * @param {number | null | undefined} ms
 * @returns {string}
 */
export function formatQuestionDuration(ms) {
  const clamped = clampElapsedMs(ms);
  if (clamped === null) return '–';
  const totalSec = Math.round(clamped / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

/**
 * Formats a total or section duration in milliseconds.
 * Examples: 45000 -> "45s", 2530000 -> "42m 10s", 6120000 -> "1h 42m".
 * @param {number | null | undefined} ms
 * @returns {string}
 */
export function formatTotalDuration(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '–';
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  return s > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${m}m`;
}

/**
 * Formats an allotted section duration in seconds (e.g. 2520 -> "42m").
 * @param {number | null | undefined} seconds
 * @returns {string}
 */
export function formatAllottedSeconds(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '–';
  return formatTotalDuration(seconds * 1000);
}

/**
 * Classifies a single question's pace against the target threshold.
 * @param {number | null | undefined} elapsedMs
 * @param {number} [targetSec]
 * @param {'wrong' | 'correct' | 'skipped' | null} [outcome]
 * @returns {'rushed_wrong' | 'rushed' | 'overtime' | 'on_pace' | null}
 */
export function classifyPace(elapsedMs, targetSec = NEET_PG_TARGET_SEC, outcome = null) {
  const clamped = clampElapsedMs(elapsedMs);
  if (clamped === null) return null;
  if (clamped < RUSHED_THRESHOLD_MS) {
    return outcome === 'wrong' ? 'rushed_wrong' : 'rushed';
  }
  if (clamped > targetSec * 1000) {
    return 'overtime';
  }
  return 'on_pace';
}

/**
 * Formats a compact duration + pace badge payload for reveal/review UIs.
 * Examples: 42000 -> {label: "42s", pace: "ok"},
 *           78000 (overtime) -> {label: "1m 18s · Slow", pace: "slow"},
 *           14000 (wrong) -> {label: "14s · Rushed", pace: "rushed"}.
 * @param {number | null | undefined} elapsedMs
 * @param {number} [targetSec]
 * @param {'wrong' | 'correct' | 'skipped' | null} [outcome]
 * @returns {{label: string; pace: 'ok' | 'slow' | 'rushed'} | null}
 */
export function formatPaceBadge(elapsedMs, targetSec = NEET_PG_TARGET_SEC, outcome = null) {
  const clamped = clampElapsedMs(elapsedMs);
  if (clamped === null) return null;
  const duration = formatQuestionDuration(clamped);
  const pace = classifyPace(clamped, targetSec, outcome);
  if (pace === 'overtime') {
    return {label: `${duration} · Slow`, pace: 'slow'};
  }
  if (pace === 'rushed_wrong') {
    return {label: `${duration} · Rushed`, pace: 'rushed'};
  }
  return {label: duration, pace: 'ok'};
}

/**
 * Creates a visibility-safe active question timer without using setInterval.
 * Call pause() when the tab hides and start()/resume() when it becomes visible.
 * @param {() => number} [now]
 */
export function createActiveQuestionTimer(now = () => Date.now()) {
  /** @type {number | null} */
  let startedAt = null;

  function start() {
    if (startedAt === null) {
      startedAt = now();
    }
  }

  function pause() {
    if (startedAt === null) return 0;
    const delta = Math.max(0, Math.round(now() - startedAt));
    startedAt = null;
    return delta;
  }

  function consume() {
    if (startedAt === null) return 0;
    const current = now();
    const delta = Math.max(0, Math.round(current - startedAt));
    startedAt = current;
    return delta;
  }

  function peek() {
    if (startedAt === null) return 0;
    return Math.max(0, Math.round(now() - startedAt));
  }

  function reset(active = true) {
    startedAt = active ? now() : null;
  }

  function isRunning() {
    return startedAt !== null;
  }

  return {start, pause, consume, peek, reset, isRunning};
}
