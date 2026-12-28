// Pure trend calculations for Mark sheet and Timed mock charts. Zero I/O, client-safe.
import type {ActivityDay, MockProfileId, RecentMockRow} from './traps';

export type TrendWindow = 14 | 30 | 60;
export type MockTrendMode = 'full' | 'custom' | 'all';

export const TREND_WINDOWS: ReadonlyArray<TrendWindow> = [14, 30, 60];
export const MOCK_TREND_MODES: ReadonlyArray<{id: MockTrendMode; label: string}> = [
  {id: 'full', label: 'Full mocks'},
  {id: 'custom', label: 'Custom blocks'},
  {id: 'all', label: 'All'},
];
export const MIN_ACTIVE_DAYS_FOR_TREND = 3;
export const MIN_MOCKS_FOR_TREND = 2;
export const MAX_MOCKS_IN_TREND = 10;

export type AccuracyPoint = {
  /** Calendar date in YYYY-MM-DD (UTC). */
  day: string;
  /** Index within the requested window [0 .. windowDays - 1]. */
  index: number;
  answered: number;
  correct: number;
  /** Rounded daily accuracy percentage (0-100), or null on days with zero answers. */
  dailyAccuracy: number | null;
  /**
   * 7-day rolling accuracy percentage (0-100) computed across active days in the trailing
   * 7 calendar days ending on `day`, or null when `answered === 0` so missed days never
   * drop the curve to zero.
   */
  rolling7d: number | null;
};

export type AccuracySeries = {
  windowDays: TrendWindow;
  points: AccuracyPoint[];
  /** Active days (answered > 0) within the selected window. */
  activeDaysInWindow: number;
  /** Active days (answered > 0) across all supplied activityDays (up to 60d). */
  totalActiveDays: number;
  maxAnswered: number;
  /** Weighted accuracy over the latest 7 calendar days ending on `today` (null if 0 answers). */
  latest7dPct: number | null;
  /** Weighted accuracy over the prior 7 calendar days [today-13 .. today-7] (null if 0 answers). */
  prior7dPct: number | null;
  /** latest7dPct - prior7dPct when both exist, else null. */
  deltaPct: number | null;
  /** Contiguous runs of active points (broken only if consecutive active days are > 7 days apart). */
  segments: AccuracyPoint[][];
};

export type MockTrendPoint = {
  sessionId: string;
  profileId: MockProfileId;
  profileLabel: string;
  /** Distinct session mode label ('Custom' for custom blocks, 'NEET-PG' or 'INI-CET' for full mocks). */
  modeLabel: string;
  isCustomBlock: boolean;
  subjectSummary: string | null;
  submittedAt: string;
  dateIso: string;
  score: number;
  maxScore: number;
  /** Normalized percentage score (rounded integer; clamped to 0..100 for plotting). */
  percentage: number;
  /** Clamped 0..100 percentage for Y-axis positioning. */
  plotPercentage: number;
  correct: number;
  wrong: number;
  skipped: number;
  totalItems: number;
  reviewHref: string;
};

function parseIsoUtc(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
}

function addDaysUtc(base: Date, delta: number): string {
  const d = new Date(base.getTime() + delta * 86_400_000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function weightedPct(days: ReadonlyArray<{answered: number; correct: number}>): number | null {
  let answered = 0;
  let correct = 0;
  for (const d of days) {
    if (d.answered > 0) {
      answered += d.answered;
      correct += d.correct;
    }
  }
  return answered > 0 ? Math.round((correct * 100) / answered) : null;
}

/**
 * Builds the chronological daily accuracy + 7-day rolling accuracy series for `windowDays`
 * ending on `today`. Uses up to 6 days prior to the window start (when present in `activityDays`)
 * so the left edge of 14d/30d rolling averages reflects real prior study history.
 */
export function buildAccuracySeries(
  activityDays: ReadonlyArray<ActivityDay>,
  today: string,
  windowDays: TrendWindow,
): AccuracySeries {
  const todayIso = today.slice(0, 10);
  const todayDate = parseIsoUtc(todayIso);

  const byDay = new Map<string, {answered: number; correct: number}>();
  let totalActiveDays = 0;
  for (const row of activityDays) {
    const key = row.day.slice(0, 10);
    const answered = Math.max(0, Number(row.answered) || 0);
    const correct = Math.max(0, Math.min(answered, Number(row.correct) || 0));
    byDay.set(key, {answered, correct});
    if (answered > 0) totalActiveDays += 1;
  }

  // Build lookback + window sequence: 6 extra days before window start for rolling-7d warmup.
  const warmup = 6;
  const totalSpan = windowDays + warmup;
  const full: Array<{day: string; answered: number; correct: number}> = [];
  for (let offset = -(totalSpan - 1); offset <= 0; offset += 1) {
    const day = addDaysUtc(todayDate, offset);
    const rec = byDay.get(day);
    full.push({
      day,
      answered: rec?.answered ?? 0,
      correct: rec?.correct ?? 0,
    });
  }

  const points: AccuracyPoint[] = [];
  let activeDaysInWindow = 0;
  let maxAnswered = 0;

  for (let i = warmup; i < full.length; i += 1) {
    const rec = full[i];
    const index = i - warmup;
    if (rec.answered > maxAnswered) maxAnswered = rec.answered;

    if (rec.answered === 0) {
      points.push({
        day: rec.day,
        index,
        answered: 0,
        correct: 0,
        dailyAccuracy: null,
        rolling7d: null,
      });
      continue;
    }

    activeDaysInWindow += 1;
    const trailing = full.slice(Math.max(0, i - 6), i + 1);
    const rolling7d = weightedPct(trailing);
    points.push({
      day: rec.day,
      index,
      answered: rec.answered,
      correct: rec.correct,
      dailyAccuracy: Math.round((rec.correct * 100) / rec.answered),
      rolling7d,
    });
  }

  // Group active points into smooth curve segments, breaking only across >7-day inactivity gaps.
  const segments: AccuracyPoint[][] = [];
  let current: AccuracyPoint[] = [];
  let prevActiveIndex = -1;
  for (const pt of points) {
    if (pt.rolling7d === null) continue;
    if (current.length > 0 && pt.index - prevActiveIndex > 7) {
      segments.push(current);
      current = [];
    }
    current.push(pt);
    prevActiveIndex = pt.index;
  }
  if (current.length > 0) segments.push(current);

  // Latest 7 calendar days [today-6 .. today] vs prior 7 calendar days [today-13 .. today-7].
  const latest7: Array<{answered: number; correct: number}> = [];
  const prior7: Array<{answered: number; correct: number}> = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    const rec = byDay.get(addDaysUtc(todayDate, offset));
    if (rec) latest7.push(rec);
  }
  for (let offset = -13; offset <= -7; offset += 1) {
    const rec = byDay.get(addDaysUtc(todayDate, offset));
    if (rec) prior7.push(rec);
  }

  const latest7dPct = weightedPct(latest7);
  const prior7dPct = weightedPct(prior7);
  const deltaPct = latest7dPct !== null && prior7dPct !== null ? latest7dPct - prior7dPct : null;

  return {
    windowDays,
    points,
    activeDaysInWindow,
    totalActiveDays,
    maxAnswered,
    latest7dPct,
    prior7dPct,
    deltaPct,
    segments,
  };
}

/**
 * Formats mock marks cleanly (integer or up to 2 decimals without trailing zeros).
 */
export function formatMockMarks(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

/**
 * Chooses the default mock trajectory filter: 'full' when at least MIN_MOCKS_FOR_TREND
 * full mocks exist, otherwise 'all'.
 */
export function resolveDefaultMockTrendMode(
  mocks: ReadonlyArray<RecentMockRow>,
): MockTrendMode {
  let fullCount = 0;
  for (const m of mocks) {
    if (m && m.sessionId && m.submittedAt && !m.customBlock) {
      fullCount += 1;
      if (fullCount >= MIN_MOCKS_FOR_TREND) return 'full';
    }
  }
  return 'all';
}

/**
 * Converts recent submitted mocks (newest-first from traps.recent_mocks) into a chronological
 * oldest-to-newest trajectory of up to `limit` (default 10) sessions, optionally filtered by mode.
 */
export function buildMockTrajectory(
  mocks: ReadonlyArray<RecentMockRow>,
  limit = MAX_MOCKS_IN_TREND,
  mode: MockTrendMode = 'all',
): MockTrendPoint[] {
  return [...mocks]
    .filter((m) => {
      if (!m || !m.sessionId || !m.submittedAt) return false;
      const isCustom = Boolean(m.customBlock);
      if (mode === 'full') return !isCustom;
      if (mode === 'custom') return isCustom;
      return true;
    })
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
    .slice(0, Math.max(1, limit))
    .reverse()
    .map((m) => {
      const rawPct = m.maxScore > 0 ? Math.round((m.score * 100) / m.maxScore) : 0;
      const plotPercentage = Math.max(0, Math.min(100, rawPct));
      const profileLabel = m.profileId === 'ini-cet' ? 'INI-CET' : 'NEET-PG';
      const isCustomBlock = Boolean(m.customBlock);
      return {
        sessionId: m.sessionId,
        profileId: m.profileId,
        profileLabel,
        modeLabel: isCustomBlock ? 'Custom' : profileLabel,
        isCustomBlock,
        subjectSummary: m.customBlock?.subjectSummary ?? null,
        submittedAt: m.submittedAt,
        dateIso: m.submittedAt.slice(0, 10),
        score: m.score,
        maxScore: m.maxScore,
        percentage: rawPct,
        plotPercentage,
        correct: m.correct,
        wrong: m.wrong,
        skipped: m.skipped,
        totalItems: m.totalItems,
        reviewHref: `/mock/review/${m.sessionId}`,
      };
    });
}
