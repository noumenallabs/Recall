// Pure formatting and plain-language scheduling reason helpers for Card info -> Scheduling & history.

const MODE_LABELS = {
  retest: 'Study',
  practice: 'Practice',
  daily: 'Daily',
  diagnostic: 'Baseline',
  recheck: 'Recheck',
  hunt: 'Hunt',
};

const CONFIDENCE_LABELS = {
  sure: 'Sure',
  unsure: 'Unsure',
  guess: 'Guess',
};

/**
 * Formats an interval length in days (e.g. "1 day", "6 days").
 * @param {number | null | undefined} days
 * @returns {string}
 */
export function formatIntervalDays(days) {
  if (typeof days !== 'number' || !Number.isFinite(days) || days < 0) return '—';
  const n = Math.round(days);
  return `${n} ${n === 1 ? 'day' : 'days'}`;
}

/**
 * Formats an ISO date ("YYYY-MM-DD") or ISO timestamp as a short UTC date (e.g. "Jan 4, 2027").
 * Always formats in UTC so server, tests, and browser agree.
 * @param {string | null | undefined} iso
 * @returns {string}
 */
export function formatHistoryDate(iso) {
  if (!iso || typeof iso !== 'string') return '—';
  const datePart = /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : null;
  const parsed = datePart ? new Date(`${datePart}T00:00:00Z`) : new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Maps an attempt mode to a short label for the recent attempts table.
 * @param {string | null | undefined} mode
 * @returns {string}
 */
export function formatAttemptMode(mode) {
  if (!mode || typeof mode !== 'string') return 'Practice';
  return MODE_LABELS[mode] ?? 'Practice';
}

/**
 * Maps an attempt confidence value to a short label.
 * @param {'sure' | 'unsure' | 'guess' | null | undefined} confidence
 * @returns {string}
 */
export function formatConfidenceLabel(confidence) {
  if (!confidence) return '—';
  return CONFIDENCE_LABELS[confidence] ?? '—';
}

/**
 * Produces a concise, plain-language explanation for a card's current scheduling interval.
 * @param {{intervalDays: number; dueOn: string; reps: number; lapses: number; lastAt: string} | null | undefined} schedule
 * @param {ReadonlyArray<{createdAt: string; correct: boolean; confidence: 'sure' | 'unsure' | 'guess' | null; mode: string}> | null | undefined} attempts
 * @returns {string}
 */
export function describeSchedulingReason(schedule, attempts) {
  const list = Array.isArray(attempts) ? attempts : [];
  if (!schedule) {
    return 'No graded attempts yet. Scheduling starts after your first graded answer.';
  }

  const intervalText = formatIntervalDays(schedule.intervalDays);
  const latest = list[0] ?? null;

  if (latest) {
    if (!latest.correct) {
      if (schedule.intervalDays <= 1) {
        return 'Missed on your last attempt. Interval reset to 1 day so you review it again tomorrow.';
      }
      return `Missed on your last attempt. Next review scheduled in ${intervalText}.`;
    }

    if (latest.confidence === 'guess') {
      return `Answered correctly as a Guess. Interval kept at ${intervalText} to confirm recall.`;
    }

    const confText = latest.confidence === 'sure' ? ' with Sure confidence' : latest.confidence === 'unsure' ? ' with Unsure confidence' : '';
    if (schedule.intervalDays >= 180) {
      return `Answered correctly${confText}. Interval reached the 180-day maximum.`;
    }
    if (schedule.reps <= 1) {
      return `Answered correctly${confText}. Initial interval set to ${intervalText}.`;
    }
    return `Answered correctly${confText}. Interval extended to ${intervalText}.`;
  }

  return `Scheduled every ${intervalText} based on your review history.`;
}
