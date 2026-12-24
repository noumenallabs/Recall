import type {MockProfileId, MockStanding, RecentMockRow} from './traps';

export function mockProfileLabel(profileId: MockProfileId): string {
  return profileId === 'ini-cet' ? 'INI-CET' : 'NEET-PG';
}

export function formatOrdinalPercentile(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  const whole = Math.floor(Math.abs(rounded));
  const hasDecimal = Math.abs(rounded - whole) > 1e-6;
  const text = hasDecimal ? rounded.toFixed(1) : String(whole);
  if (hasDecimal) return `${text}th`;
  const mod100 = whole % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${text}th`;
  const mod10 = whole % 10;
  if (mod10 === 1) return `${text}st`;
  if (mod10 === 2) return `${text}nd`;
  if (mod10 === 3) return `${text}rd`;
  return `${text}th`;
}

export function formatRankNumber(n: number): string {
  return Math.max(1, Math.round(n)).toLocaleString('en-US');
}

export function formatRankBand(low: number, high: number): string {
  const safeLow = Math.max(1, Math.round(Math.min(low, high)));
  const safeHigh = Math.max(safeLow + 1, Math.round(Math.max(low, high)));
  return `Est. rank ${formatRankNumber(safeLow)} – ${formatRankNumber(safeHigh)}`;
}

export function hasLiveCohort(standing: MockStanding | null | undefined): standing is MockStanding & {
  cohortSize: number;
  cohortPercentile: number;
  cohortMedianScore: number;
  cohortTop10Score: number;
} {
  return Boolean(
    standing &&
      standing.isFullLength &&
      typeof standing.cohortSize === 'number' &&
      standing.cohortSize >= 50 &&
      typeof standing.cohortPercentile === 'number',
  );
}

export function displayPercentile(standing: MockStanding | null | undefined): number | null {
  if (!standing || !standing.isFullLength) return null;
  if (hasLiveCohort(standing)) return standing.cohortPercentile;
  return standing.calibratedPercentile;
}

export function formatScoreShort(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}

export type MockTrendPoint = {
  sessionId: string;
  profileId: MockProfileId;
  submittedAt: string;
  score: number;
  maxScore: number;
  normalizedPct: number;
  percentile: number | null;
};

/** Orders mocks chronologically (oldest -> newest) and caps to the most recent `limit`. */
export function buildMockTrendPoints(
  mocks: ReadonlyArray<RecentMockRow>,
  limit = 12,
): MockTrendPoint[] {
  const ordered = [...mocks]
    .sort((a, b) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt))
    .slice(-Math.max(1, limit));

  return ordered.map((m) => {
    const fallbackPct = m.maxScore > 0 ? Math.max(0, Math.min(100, Math.round((m.score / m.maxScore) * 1000) / 10)) : 0;
    return {
      sessionId: m.sessionId,
      profileId: m.profileId,
      submittedAt: m.submittedAt,
      score: m.score,
      maxScore: m.maxScore,
      normalizedPct: m.standing?.normalizedPct ?? fallbackPct,
      percentile: displayPercentile(m.standing),
    };
  });
}

export type MockDelta = {
  label: string;
  positive: boolean;
  neutral: boolean;
};

/** Computes a compact delta string comparing the latest mock to the previous mock. */
export function computeStandingDelta(
  latest: MockTrendPoint,
  previous: MockTrendPoint | null,
): MockDelta | null {
  if (!previous) return null;
  if (latest.profileId === previous.profileId) {
    const diff = Math.round((latest.score - previous.score) * 10) / 10;
    if (diff === 0) return {label: '0 vs previous', positive: false, neutral: true};
    const sign = diff > 0 ? '+' : '−';
    return {
      label: `${sign}${formatScoreShort(Math.abs(diff))} vs previous`,
      positive: diff > 0,
      neutral: false,
    };
  }
  const pctDiff = Math.round((latest.normalizedPct - previous.normalizedPct) * 10) / 10;
  if (pctDiff === 0) return {label: '0% vs previous', positive: false, neutral: true};
  const sign = pctDiff > 0 ? '+' : '−';
  return {
    label: `${sign}${formatScoreShort(Math.abs(pctDiff))} pts vs previous`,
    positive: pctDiff > 0,
    neutral: false,
  };
}
