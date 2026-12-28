'use client';

import {useId, useMemo, useState} from 'react';
import {Chip} from '../../ui/Chip';
import type {RecentMockRow} from '../../../lib/traps';
import {
  buildMockTrajectory,
  formatMockMarks,
  MAX_MOCKS_IN_TREND,
  MIN_MOCKS_FOR_TREND,
  MOCK_TREND_MODES,
  resolveDefaultMockTrendMode,
  type MockTrendMode,
  type MockTrendPoint,
} from '../../../lib/trends';
import {formatDay} from '../format';

function computeAxisBounds(points: ReadonlyArray<MockTrendPoint>): {lo: number; hi: number} {
  if (points.length === 0) return {lo: 50, hi: 75};
  const vals = points.map((p) => p.plotPercentage);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  let lo = Math.max(0, Math.floor((minV - 5) / 5) * 5);
  let hi = Math.min(100, Math.ceil((maxV + 5) / 5) * 5);
  if (hi - lo < 20) {
    const mid = Math.round((lo + hi) / 2 / 5) * 5;
    lo = Math.max(0, mid - 10);
    hi = Math.min(100, lo + 20);
    if (hi - lo < 20) lo = Math.max(0, hi - 20);
  }
  return {lo, hi};
}

function selectMockTickIndices(count: number): number[] {
  if (count <= 5) return Array.from({length: count}, (_, i) => i);
  const last = count - 1;
  return Array.from(new Set([0, Math.round(last / 3), Math.round((last * 2) / 3), last]));
}

function subtitleForMode(mode: MockTrendMode, count: number): string {
  if (mode === 'full') return `Last ${count} full ${count === 1 ? 'mock' : 'mocks'}`;
  if (mode === 'custom') return `Last ${count} custom ${count === 1 ? 'block' : 'blocks'}`;
  return `Last ${count} submitted ${count === 1 ? 'mock' : 'mocks'}`;
}

function emptyCopyForMode(mode: MockTrendMode, remaining: number): string {
  if (mode === 'full') {
    return `Complete ${remaining} more full timed ${remaining === 1 ? 'mock' : 'mocks'} to plot your score trajectory.`;
  }
  if (mode === 'custom') {
    return `Complete ${remaining} more custom timed ${remaining === 1 ? 'block' : 'blocks'} to plot your custom block trajectory.`;
  }
  return `Complete ${remaining} more timed ${remaining === 1 ? 'mock' : 'mocks'} to plot your score trajectory.`;
}

export function MockScoreTrend({
  mocks,
  heading = 'Timed mock trajectory',
  showEmptyState = true,
  className,
}: {
  mocks: ReadonlyArray<RecentMockRow>;
  heading?: string;
  showEmptyState?: boolean;
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const headingId = `mock-trend-h-${uid}`;
  const tableSummaryId = `mock-trend-table-${uid}`;

  const {hasFullMocks, hasCustomBlocks, totalValid} = useMemo(() => {
    let full = false;
    let custom = false;
    let valid = 0;
    for (const m of mocks) {
      if (!m || !m.sessionId || !m.submittedAt) continue;
      valid += 1;
      if (m.customBlock) custom = true;
      else full = true;
    }
    return {hasFullMocks: full, hasCustomBlocks: custom, totalValid: valid};
  }, [mocks]);

  const showModeFilter = hasFullMocks && hasCustomBlocks;
  const defaultMode = useMemo(() => resolveDefaultMockTrendMode(mocks), [mocks]);
  const [selectedMode, setSelectedMode] = useState<MockTrendMode | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const activeMode: MockTrendMode = showModeFilter
    ? (selectedMode ?? defaultMode)
    : hasFullMocks && !hasCustomBlocks
      ? 'full'
      : hasCustomBlocks && !hasFullMocks
        ? 'custom'
        : 'all';

  const points = useMemo(
    () => buildMockTrajectory(mocks, MAX_MOCKS_IN_TREND, activeMode),
    [mocks, activeMode],
  );

  const hasEnough = points.length >= MIN_MOCKS_FOR_TREND;
  if (!showEmptyState && totalValid < MIN_MOCKS_FOR_TREND) return null;

  const remaining = Math.max(0, MIN_MOCKS_FOR_TREND - points.length);
  const activePoint = useMemo(() => {
    if (!hasEnough || points.length === 0) return null;
    if (selectedId) {
      const match = points.find((p) => p.sessionId === selectedId);
      if (match) return match;
    }
    return points[points.length - 1];
  }, [hasEnough, points, selectedId]);

  // SVG geometry
  const width = 580;
  const height = 136;
  const plotLeft = 36;
  const plotRight = 564;
  const xStart = 58;
  const xEnd = 542;
  const yTop = 26;
  const yBottom = 98;

  const {lo, hi} = computeAxisBounds(points);
  const xForIndex = (i: number) =>
    points.length <= 1 ? (xStart + xEnd) / 2 : xStart + (i / (points.length - 1)) * (xEnd - xStart);
  const yForPct = (pct: number) => {
    const clamped = Math.max(lo, Math.min(hi, pct));
    const ratio = (clamped - lo) / Math.max(1, hi - lo);
    return yBottom - ratio * (yBottom - yTop);
  };

  // In 'all' mode, connect only full mocks with the primary readiness line so custom blocks
  // never distort the full-mock slope.
  const lineEntries = useMemo(() => {
    const indexed = points.map((pt, i) => ({pt, i}));
    return activeMode === 'all' ? indexed.filter(({pt}) => !pt.isCustomBlock) : indexed;
  }, [points, activeMode]);

  const polylinePoints = lineEntries
    .map(({pt, i}) => `${xForIndex(i).toFixed(1)},${yForPct(pt.plotPercentage).toFixed(1)}`)
    .join(' ');

  const tickIndices = selectMockTickIndices(points.length);
  const activeIdx = activePoint
    ? points.findIndex((p) => p.sessionId === activePoint.sessionId)
    : -1;
  const activeCx = activeIdx >= 0 ? xForIndex(activeIdx) : -1;

  const first = points[0] ?? null;
  const last = points[points.length - 1] ?? null;
  const ariaLabel = hasEnough && first && last
    ? `Timed mock scores across ${subtitleForMode(activeMode, points.length).toLowerCase()}, from ${first.percentage}% on ${formatDay(first.dateIso)} to ${last.percentage}% on ${formatDay(last.dateIso)}. Select any point to inspect details or open the table below.`
    : `Timed mock trajectory. Complete at least ${MIN_MOCKS_FOR_TREND} submitted mocks to plot a score trajectory.`;

  const readoutTitle = activePoint
    ? activePoint.isCustomBlock
      ? `${formatDay(activePoint.dateIso)} · Custom${activePoint.subjectSummary ? ` · ${activePoint.subjectSummary}` : ''} · ${activePoint.profileLabel}`
      : `${formatDay(activePoint.dateIso)} · Full mock · ${activePoint.profileLabel}`
    : '';

  return (
    <section
      className={className ? `ms2-trend ms2-trend--mocks ${className}` : 'ms2-trend ms2-trend--mocks'}
      aria-labelledby={headingId}
    >
      <div className="ms2-trend__head">
        <h2 id={headingId} className="ms2-h2">{heading}</h2>
        {showModeFilter ? (
          <div className="ms2-trend__chips" role="group" aria-label="Mock type filter">
            {MOCK_TREND_MODES.map((m) => (
              <Chip
                key={m.id}
                size="compact"
                selected={activeMode === m.id}
                showCheck={false}
                onClick={() => {
                  setSelectedMode(m.id);
                  setSelectedId(null);
                }}
              >
                {m.label}
              </Chip>
            ))}
          </div>
        ) : null}
      </div>

      {hasEnough ? (
        <p className="ms2-trend__summary ui-num">{subtitleForMode(activeMode, points.length)}</p>
      ) : null}

      {!hasEnough ? (
        <div className="ms2-trend__empty">
          <p className="ms2-trend__empty-text">{emptyCopyForMode(activeMode, remaining)}</p>
        </div>
      ) : (
        <>
          <div className="ms2-trend__chart">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              role="img"
              aria-label={ariaLabel}
              aria-describedby={tableSummaryId}
              className="ms2-trend__svg"
            >
              {/* Horizontal reference line (top) and baseline (bottom) */}
              <line x1={plotLeft} x2={plotRight} y1={yTop} y2={yTop} className="ms2-trend__grid-line" />
              <text x={0} y={yTop + 3.5} className="ms2-trend__axis-label">{hi}%</text>

              <line x1={plotLeft} x2={plotRight} y1={yBottom} y2={yBottom} className="ms2-trend__baseline" />
              <text x={0} y={yBottom + 3.5} className="ms2-trend__axis-label">{lo}%</text>

              {/* Chronological trajectory polyline (full mocks only in 'all' view) */}
              {lineEntries.length >= 2 ? (
                <polyline points={polylinePoints} className="ms2-trend__line" />
              ) : null}

              {/* Focusable & tap-to-inspect mock points */}
              {points.map((pt, i) => {
                const cx = xForIndex(i);
                const cy = yForPct(pt.plotPercentage);
                const isActive = activePoint?.sessionId === pt.sessionId;
                const isEndpoint = i === 0 || i === points.length - 1;
                const showValLabel =
                  points.length <= 5 ||
                  isActive ||
                  (isEndpoint && (activeCx < 0 || Math.abs(cx - activeCx) >= 42));
                const marksStr = `${formatMockMarks(pt.score)} of ${formatMockMarks(pt.maxScore)} marks`;
                const modeDesc = pt.isCustomBlock
                  ? `Custom block${pt.subjectSummary ? ` (${pt.subjectSummary})` : ''}, ${pt.profileLabel}`
                  : `Full mock, ${pt.profileLabel}`;
                const label = `${formatDay(pt.dateIso)}, ${modeDesc}: ${pt.percentage}% (${marksStr}, ${pt.correct} right, ${pt.wrong} wrong, ${pt.skipped} skipped).`;
                return (
                  <g
                    key={pt.sessionId}
                    role="button"
                    tabIndex={0}
                    aria-label={label}
                    aria-pressed={isActive}
                    className="ms2-trend__point"
                    onMouseEnter={() => setSelectedId(pt.sessionId)}
                    onFocus={() => setSelectedId(pt.sessionId)}
                    onClick={() => setSelectedId(pt.sessionId)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedId(pt.sessionId);
                      }
                    }}
                  >
                    <circle cx={cx} cy={cy} r={18} fill="transparent" />
                    {isActive ? (
                      <circle cx={cx} cy={cy} r={9} className="ms2-trend__dot-ring" />
                    ) : null}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isActive ? 4.5 : 3.75}
                      className={
                        pt.isCustomBlock
                          ? 'ms2-trend__dot ms2-trend__dot--custom'
                          : 'ms2-trend__dot ms2-trend__dot--solid'
                      }
                    />
                    {showValLabel ? (
                      <text
                        x={cx}
                        y={cy - (isActive ? 14 : 11)}
                        textAnchor="middle"
                        className={
                          isActive
                            ? 'ms2-trend__val-label ms2-trend__val-label--active'
                            : 'ms2-trend__val-label'
                        }
                      >
                        {pt.percentage}%
                      </text>
                    ) : null}
                  </g>
                );
              })}

              {/* Adaptively thinned x-axis date ticks */}
              {tickIndices.map((idx) => {
                const pt = points[idx];
                if (!pt) return null;
                const cx = xForIndex(idx);
                const isActive = activePoint?.sessionId === pt.sessionId;
                return (
                  <text
                    key={`tick-${pt.sessionId}`}
                    x={cx}
                    y={122}
                    textAnchor="middle"
                    className={
                      isActive
                        ? 'ms2-trend__date-label ms2-trend__date-label--active'
                        : 'ms2-trend__date-label'
                    }
                  >
                    {formatDay(pt.dateIso)}
                  </text>
                );
              })}
            </svg>
          </div>

          {activePoint ? (
            <div className="ms2-trend__readout" aria-live="polite">
              <div className="ms2-trend__readout-body">
                <p className="ms2-trend__readout-title">{readoutTitle}</p>
                <p className="ms2-trend__readout-meta ui-num">
                  {activePoint.percentage}% · {formatMockMarks(activePoint.score)} / {formatMockMarks(activePoint.maxScore)} marks · {activePoint.correct} right · {activePoint.wrong} wrong · {activePoint.skipped} skipped
                </p>
              </div>
              <a href={activePoint.reviewHref} className="ms2-trend__readout-link">
                Review mock <span aria-hidden="true">→</span>
              </a>
            </div>
          ) : null}

          <details className="chart-table ms2-trend__table">
            <summary id={tableSummaryId}>Show as table</summary>
            <table>
              <caption className="sr-only">
                Chronological scores for {subtitleForMode(activeMode, points.length).toLowerCase()}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Exam</th>
                  <th scope="col">Score</th>
                  <th scope="col">Marks</th>
                  <th scope="col">Right / Wrong / Skipped</th>
                  <th scope="col">Report</th>
                </tr>
              </thead>
              <tbody>
                {points.map((pt) => (
                  <tr key={pt.sessionId}>
                    <th scope="row">{formatDay(pt.dateIso)}</th>
                    <td>
                      {pt.isCustomBlock
                        ? `${pt.modeLabel}${pt.subjectSummary ? ` · ${pt.subjectSummary}` : ''} · ${pt.profileLabel}`
                        : pt.profileLabel}
                    </td>
                    <td>{pt.percentage}%</td>
                    <td>
                      {formatMockMarks(pt.score)} / {formatMockMarks(pt.maxScore)}
                    </td>
                    <td>
                      {pt.correct} / {pt.wrong} / {pt.skipped}
                    </td>
                    <td>
                      <a href={pt.reviewHref} className="ms2-trend__table-link">
                        Score report
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}
