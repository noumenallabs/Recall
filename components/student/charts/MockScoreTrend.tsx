'use client';

import {ChevronLeft, ChevronRight} from 'lucide-react';
import {useMemo, useState, type PointerEvent} from 'react';
import {Button, LinkButton} from '../../ui/Button';
import {Chip} from '../../ui/Chip';
import {useAnnouncer} from '../../ui/LiveRegion';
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
import {TrendChartFrame} from './TrendChartFrame';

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

function describeMock(pt: MockTrendPoint): string {
  return pt.isCustomBlock
    ? `${formatDay(pt.dateIso)} · Custom${pt.subjectSummary ? ` · ${pt.subjectSummary}` : ''} · ${pt.profileLabel}`
    : `${formatDay(pt.dateIso)} · Full mock · ${pt.profileLabel}`;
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
  const {announcePolite} = useAnnouncer();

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

  // Every hook has run by here, so the chart can appear once a second mock is submitted.
  if (!showEmptyState && totalValid < MIN_MOCKS_FOR_TREND) return null;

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
    ? `Timed mock scores across ${subtitleForMode(activeMode, points.length).toLowerCase()}, from ${first.percentage}% on ${formatDay(first.dateIso)} to ${last.percentage}% on ${formatDay(last.dateIso)}. Every score is in the table below.`
    : `Timed mock trajectory. Complete at least ${MIN_MOCKS_FOR_TREND} submitted mocks to plot a score trajectory.`;

  const selectMockByIndex = (nextIndex: number, announce: boolean) => {
    if (points.length === 0) return;
    const clamped = Math.max(0, Math.min(points.length - 1, nextIndex));
    const pt = points[clamped];
    if (!pt) return;
    setSelectedId(pt.sessionId);
    if (announce) {
      announcePolite(
        `${describeMock(pt)}: ${pt.percentage}% (${formatMockMarks(pt.score)} of ${formatMockMarks(pt.maxScore)} marks).`,
      );
    }
  };

  const scrubFromPointer = (e: PointerEvent<SVGSVGElement>) => {
    if (points.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * width;
    if (svgX < plotLeft - 12 || svgX > plotRight + 12) return;
    let nearestIdx = 0;
    let bestDist = Math.abs(xForIndex(0) - svgX);
    for (let i = 1; i < points.length; i += 1) {
      const dist = Math.abs(xForIndex(i) - svgX);
      if (dist < bestDist) {
        bestDist = dist;
        nearestIdx = i;
      }
    }
    const candidate = points[nearestIdx];
    if (candidate && candidate.sessionId !== activePoint?.sessionId) {
      setSelectedId(candidate.sessionId);
    }
  };

  const headerAction = showModeFilter ? (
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
  ) : null;

  const controls = activePoint ? (
    <>
      <div className="ms2-trend__bar-controls ms2-trend__bar-controls--mock" data-trend-controls="mock">
        <div className="ms2-trend__mock-nav">
          <Button
            variant="secondary"
            className="ms2-trend__step-btn"
            aria-label="Previous mock"
            disabled={activeIdx <= 0}
            onClick={() => selectMockByIndex(activeIdx - 1, true)}
          >
            <ChevronLeft size={18} aria-hidden="true" focusable="false" />
          </Button>
          <Button
            variant="secondary"
            className="ms2-trend__step-btn"
            aria-label="Next mock"
            disabled={activeIdx >= points.length - 1}
            onClick={() => selectMockByIndex(activeIdx + 1, true)}
          >
            <ChevronRight size={18} aria-hidden="true" focusable="false" />
          </Button>
          <div className="ms2-trend__readout" data-trend-readout="mock">
            <p className="ms2-trend__readout-title">{describeMock(activePoint)}</p>
            <p className="ms2-trend__readout-meta ui-num">
              {activePoint.percentage}% · {formatMockMarks(activePoint.score)} / {formatMockMarks(activePoint.maxScore)} marks · {activePoint.correct} right · {activePoint.wrong} wrong · {activePoint.skipped} skipped
            </p>
          </div>
        </div>

        <LinkButton
          variant="secondary"
          href={activePoint.reviewHref}
          className="ms2-trend__review-link ui-num"
          data-trend-review-link="primary"
        >
          {formatDay(activePoint.dateIso)} {activePoint.profileLabel} ({activePoint.percentage}%) — Score report
        </LinkButton>
      </div>

      <nav className="ms2-trend__mock-links" aria-label="Score reports">
        {points.map((pt) => {
          const isSelected = activePoint.sessionId === pt.sessionId;
          return (
            <LinkButton
              key={pt.sessionId}
              variant="secondary"
              href={pt.reviewHref}
              className="ms2-trend__mock-link ui-num"
              data-selected={isSelected ? 'true' : undefined}
              onMouseEnter={() => setSelectedId(pt.sessionId)}
              onFocus={() => setSelectedId(pt.sessionId)}
            >
              {formatDay(pt.dateIso)} · {pt.percentage}%
            </LinkButton>
          );
        })}
      </nav>
    </>
  ) : null;

  const table = (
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
  );

  return (
    <TrendChartFrame
      heading={heading}
      headerAction={headerAction}
      summary={hasEnough ? (
        <p className="ms2-trend__summary ui-num">{subtitleForMode(activeMode, points.length)}</p>
      ) : null}
      emptyState={hasEnough ? undefined : (
        <p className="ms2-trend__empty-text">{emptyCopyForMode(activeMode, remaining)}</p>
      )}
      viewBox={`0 0 ${width} ${height}`}
      svgAriaLabel={ariaLabel}
      svgClassName="ms2-trend__svg--scrub"
      svgProps={{onPointerMove: scrubFromPointer, onPointerDown: scrubFromPointer}}
      controls={controls}
      table={table}
      className={className ? `ms2-trend--mocks ${className}` : 'ms2-trend--mocks'}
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

      {/* Decorative points: the buttons and links below the chart do the work */}
      {points.map((pt, i) => {
        const cx = xForIndex(i);
        const cy = yForPct(pt.plotPercentage);
        const isActive = activePoint?.sessionId === pt.sessionId;
        const isEndpoint = i === 0 || i === points.length - 1;
        const showValLabel =
          points.length <= 5 ||
          isActive ||
          (isEndpoint && (activeCx < 0 || Math.abs(cx - activeCx) >= 42));
        return (
          <g key={pt.sessionId}>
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
    </TrendChartFrame>
  );
}
