import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  buildAccuracySeries,
  buildMockTrajectory,
  formatMockMarks,
  MAX_MOCKS_IN_TREND,
  MIN_ACTIVE_DAYS_FOR_TREND,
  MIN_MOCKS_FOR_TREND,
  MOCK_TREND_MODES,
  resolveDefaultMockTrendMode,
} from '../lib/trends.ts';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('buildAccuracySeries skips zero-answer days and computes 7-day rolling accuracy without drops to zero', () => {
  const days = [
    {day: '2026-12-01', answered: 20, correct: 10}, // 50%
    {day: '2026-12-02', answered: 0, correct: 0},   // missed day
    {day: '2026-12-03', answered: 20, correct: 14}, // 70%
    {day: '2026-12-04', answered: 0, correct: 0},   // missed day
    {day: '2026-12-05', answered: 10, correct: 8},  // 80%
  ];

  const series = buildAccuracySeries(days, '2026-12-05', 14);
  assert.equal(series.windowDays, 14);
  assert.equal(series.points.length, 14);
  assert.equal(series.activeDaysInWindow, 3);
  assert.equal(series.activeDaysInWindow >= MIN_ACTIVE_DAYS_FOR_TREND, true);

  const byDay = new Map(series.points.map((p) => [p.day, p]));
  assert.equal(byDay.get('2026-12-02')?.dailyAccuracy, null);
  assert.equal(byDay.get('2026-12-02')?.rolling7d, null);
  assert.equal(byDay.get('2026-12-04')?.rolling7d, null);

  // Dec 5 rolling 7d includes Dec 1 (10/20), Dec 3 (14/20), Dec 5 (8/10) => 32/50 = 64%
  assert.equal(byDay.get('2026-12-05')?.dailyAccuracy, 80);
  assert.equal(byDay.get('2026-12-05')?.rolling7d, 64);

  // Gaps <= 7 days stay in a single smooth segment without zero-filled drops
  assert.equal(series.segments.length, 1);
  assert.equal(series.segments[0].length, 3);
});

test('buildAccuracySeries splits segments across >7-day inactivity gaps and compares latest vs prior 7 days', () => {
  const days = [
    // Earlier cluster (>7 days before Dec 14)
    {day: '2026-12-01', answered: 10, correct: 6},
    // Prior 7 days: Dec 8..14 -> 12/20 = 60%
    {day: '2026-12-12', answered: 20, correct: 12},
    // Latest 7 days: Dec 15..21 -> 30/40 = 75%
    {day: '2026-12-18', answered: 20, correct: 14},
    {day: '2026-12-21', answered: 20, correct: 16},
  ];

  const series = buildAccuracySeries(days, '2026-12-21', 30);
  assert.equal(series.segments.length, 2);
  assert.equal(series.latest7dPct, 75);
  assert.equal(series.prior7dPct, 60);
  assert.equal(series.deltaPct, 15);
});

test('buildAccuracySeries supports 14d, 30d, and 60d windows and uses warmup days at left edge', () => {
  const days = [
    {day: '2026-12-05', answered: 10, correct: 5},  // 50%, before 14d start (Dec 8)
    {day: '2026-12-08', answered: 10, correct: 9},  // 90%, first day of 14d window
    {day: '2026-12-15', answered: 10, correct: 8},
    {day: '2026-12-21', answered: 10, correct: 7},
  ];

  const s14 = buildAccuracySeries(days, '2026-12-21', 14);
  const s30 = buildAccuracySeries(days, '2026-12-21', 30);
  const s60 = buildAccuracySeries(days, '2026-12-21', 60);

  assert.equal(s14.points.length, 14);
  assert.equal(s30.points.length, 30);
  assert.equal(s60.points.length, 60);

  // Dec 8 rolling 7d includes Dec 5 warmup (5/10 + 9/10 = 14/20 = 70%)
  const dec8 = s14.points.find((p) => p.day === '2026-12-08');
  assert.equal(dec8?.dailyAccuracy, 90);
  assert.equal(dec8?.rolling7d, 70);
});

test('buildMockTrajectory orders chronologically, caps at 10 mocks, and computes normalized percentages', () => {
  const mocks = Array.from({length: 12}, (_, i) => ({
    sessionId: `sess-${String(i + 1).padStart(2, '0')}`,
    profileId: i % 2 === 0 ? 'neet-pg' : 'ini-cet',
    startedAt: `2026-11-${String(10 + i).padStart(2, '0')}T06:00:00Z`,
    submittedAt: `2026-11-${String(10 + i).padStart(2, '0')}T09:00:00Z`,
    score: i === 0 ? -12 : 400 + i * 20,
    maxScore: 720,
    correct: 100 + i * 5,
    wrong: 20,
    skipped: 10,
    totalItems: 180,
  }));

  const pts = buildMockTrajectory(mocks);
  assert.equal(pts.length, MAX_MOCKS_IN_TREND);
  // Oldest of the 10 most recent is sess-03 (Nov 12), newest is sess-12 (Nov 21)
  assert.equal(pts[0].sessionId, 'sess-03');
  assert.equal(pts[pts.length - 1].sessionId, 'sess-12');
  assert.equal(pts[0].reviewHref, '/mock/result/sess-03');
  assert.ok(pts.length >= MIN_MOCKS_FOR_TREND);

  // Negative score clamps plotPercentage to 0 while keeping raw percentage
  const neg = buildMockTrajectory([mocks[0], mocks[1]]);
  assert.equal(neg[0].plotPercentage, 0);
  assert.equal(neg[0].percentage, -2);
  assert.equal(formatMockMarks(129.33), '129.33');
  assert.equal(formatMockMarks(480), '480');
});

test('buildMockTrajectory filters full mocks vs custom blocks and assigns distinct modeLabel values', () => {
  // 20 mixed rows: 10 full mocks interleaved with 10 custom blocks
  const mixed = Array.from({length: 20}, (_, i) => {
    const isCustom = i % 2 === 1;
    return {
      sessionId: `mix-${String(i + 1).padStart(2, '0')}`,
      profileId: i % 4 === 0 ? 'ini-cet' : 'neet-pg',
      customBlock: isCustom
        ? {subjects: ['Anatomy'], sources: ['all'], count: 20, minutes: 20, subjectSummary: 'Anatomy'}
        : null,
      startedAt: `2026-12-${String(1 + i).padStart(2, '0')}T06:00:00Z`,
      submittedAt: `2026-12-${String(1 + i).padStart(2, '0')}T09:00:00Z`,
      score: isCustom ? 64 : 480 + i * 5,
      maxScore: isCustom ? 80 : 720,
      correct: isCustom ? 17 : 125,
      wrong: isCustom ? 3 : 20,
      skipped: 0,
      totalItems: isCustom ? 20 : 180,
    };
  });

  // Full mocks filter retains all 10 full mocks even when interleaved with 10 custom blocks
  const fullOnly = buildMockTrajectory(mixed, MAX_MOCKS_IN_TREND, 'full');
  assert.equal(fullOnly.length, 10);
  assert.ok(fullOnly.every((p) => !p.isCustomBlock));
  assert.ok(fullOnly.every((p) => p.modeLabel === 'NEET-PG' || p.modeLabel === 'INI-CET'));

  // Custom blocks filter returns only custom blocks with distinct 'Custom' modeLabel
  const customOnly = buildMockTrajectory(mixed, MAX_MOCKS_IN_TREND, 'custom');
  assert.equal(customOnly.length, 10);
  assert.ok(customOnly.every((p) => p.isCustomBlock));
  assert.ok(customOnly.every((p) => p.modeLabel === 'Custom'));
  assert.equal(customOnly[0].subjectSummary, 'Anatomy');

  // All filter keeps both modes and never gives custom blocks identical modeLabel as full mocks
  const all = buildMockTrajectory(mixed, MAX_MOCKS_IN_TREND, 'all');
  assert.equal(all.length, 10);
  for (const pt of all) {
    if (pt.isCustomBlock) assert.equal(pt.modeLabel, 'Custom');
    else assert.equal(pt.modeLabel, pt.profileLabel);
  }

  // Default mode resolution: 'full' when >= 2 full mocks exist, otherwise 'all'
  assert.equal(resolveDefaultMockTrendMode(mixed), 'full');
  assert.equal(resolveDefaultMockTrendMode([mixed[0], mixed[1], mixed[3]]), 'all');
  assert.equal(resolveDefaultMockTrendMode([mixed[1], mixed[3]]), 'all');
  assert.deepEqual(MOCK_TREND_MODES.map((m) => m.id), ['full', 'custom', 'all']);
});

test('Trends tab and charts satisfy accessibility, linking, and integration contracts', () => {
  const tabs = src('components/student/ProgressTabs.tsx');
  assert.match(tabs, /id:\s*'trends'/);
  assert.match(tabs, /label:\s*'Trends'/);
  assert.match(tabs, /import\('\.\/ProgressTrendsPanel'\)/);
  assert.match(tabs, /<LazyTrendsPanel\b/);

  const trendsPanel = src('components/student/ProgressTrendsPanel.tsx');
  assert.match(trendsPanel, /<AccuracyTrend\b/);
  assert.match(trendsPanel, /<MockScoreTrend\b/);

  const frame = src('components/student/charts/TrendChartFrame.tsx');
  assert.match(frame, /role="img"/);
  assert.match(frame, /aria-describedby=\{table \? tableSummaryId : undefined\}/);
  assert.match(frame, /<details className="chart-table ms2-trend__table">/);
  assert.match(frame, /<summary id=\{tableSummaryId\}>\{tableSummaryLabel\}<\/summary>/);
  assert.match(
    frame,
    /<div[\s\S]*?className="msheet-table-wrap"[\s\S]*?role="group"[\s\S]*?tabIndex=\{0\}[\s\S]*?aria-label=\{`\$\{heading\} data table, scrollable`\}[\s\S]*?>\s*\{table\}\s*<\/div>/,
  );

  const acc = src('components/student/charts/AccuracyTrend.tsx');
  assert.match(acc, /defaultWindow\s*=\s*30/);
  assert.match(acc, /<TrendChartFrame\b/);
  assert.match(acc, /<Chip[\s\S]*?selected=\{windowDays === w\}/);
  assert.match(acc, /type="range"/);
  assert.match(acc, /aria-label="Previous day"/);
  assert.match(acc, /aria-label="Next day"/);
  assert.match(acc, /useAnnouncer/);
  assert.doesNotMatch(acc, /tabIndex=\{0\}/, 'AccuracyTrend must not nest focusable SVG nodes');
  assert.doesNotMatch(acc, /role="button"/, 'AccuracyTrend must not nest role="button" inside SVG');

  const mockChart = src('components/student/charts/MockScoreTrend.tsx');
  assert.match(mockChart, /<Chip[\s\S]*?selected=\{activeMode === m\.id\}/);
  assert.doesNotMatch(mockChart, /role="button"/, 'MockScoreTrend must not nest role="button" inside SVG');
  assert.match(mockChart, /<TrendChartFrame\b/);
  assert.match(mockChart, /aria-label="Previous mock"/);
  assert.match(mockChart, /aria-label="Next mock"/);
  assert.match(mockChart, /<LinkButton[\s\S]*?href=\{activePoint\.reviewHref\}/);
  assert.match(mockChart, /<LinkButton[\s\S]*?href=\{pt\.reviewHref\}/);
  assert.match(mockChart, /useAnnouncer/);
  assert.doesNotMatch(mockChart, /<a\b[^>]*className="ms2-trend__link"/, 'MockScoreTrend must not nest <a> links inside SVG');

  const mockFlow = src('components/student/ServerMockFlow.tsx');
  assert.match(mockFlow, /recentList\.length >= 2/);
  assert.match(mockFlow, /import\('\.\/charts\/MockScoreTrend'\)/);
  assert.match(mockFlow, /<LazyScoreTrend\b/);
});
