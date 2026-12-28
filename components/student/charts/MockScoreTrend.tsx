'use client';

import {ChevronLeft, ChevronRight} from 'lucide-react';
import {useMemo, useState, type PointerEvent} from 'react';
import {Button, LinkButton} from '../../ui/Button';
import {useAnnouncer} from '../../ui/LiveRegion';
import type {RecentMockRow} from '../../../lib/traps';
import {
  buildMockTrajectory,
  formatMockMarks,
  MAX_MOCKS_IN_TREND,
  MIN_MOCKS_FOR_TREND,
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
  const points = useMemo(() => buildMockTrajectory(mocks, MAX_MOCKS_IN_TREND), [mocks]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const hasEnough = points.length >= MIN_MOCKS_FOR_TREND;
  if (!hasEnough && !showEmptyState) return null;

  const remaining = Math.max(0, MIN_MOCKS_FOR_TREND - points.length);

  const activeIdx = useMemo(() => {
    if (!hasEnough || points.length === 0) return -1;
    if (selectedId) {
      const idx = points.findIndex((p) => p.sessionId === selectedId);
      if (idx !== -1) return idx;
    }
    return points.length - 1;
  }, [hasEnough, points, selectedId]);

  const activePoint: MockTrendPoint | null = activeIdx >= 0 ? points[activeIdx] ?? null : null;

  // SVG geometry
  const width = 580;
  const height = 166;
  const plotLeft = 36;
  const plotRight = 564;
  const xStart = 62;
  const xEnd = 532;
  const yTop = 38;
  const yBottom = 114;

  const {lo, hi} = computeAxisBounds(points);
  const xForIndex = (i: number) =>
    points.length <= 1 ? (xStart + xEnd) / 2 : xStart + (i / (points.length - 1)) * (xEnd - xStart);
  const yForPct = (pct: number) => {
    const clamped = Math.max(lo, Math.min(hi, pct));
    const ratio = (clamped - lo) / Math.max(1, hi - lo);
    return yBottom - ratio * (yBottom - yTop);
  };

  const polylinePoints = points
    .map((pt, i) => `${xForIndex(i).toFixed(1)},${yForPct(pt.plotPercentage).toFixed(1)}`)
    .join(' ');

  const first = points[0] ?? null;
  const last = points[points.length - 1] ?? null;
  const ariaLabel = hasEnough && first && last
    ? `Timed mock scores across the last ${points.length} submitted mocks, from ${first.percentage}% on ${formatDay(first.dateIso)} to ${last.percentage}% on ${formatDay(last.dateIso)}. Full mock scores are in the table below.`
    : `Timed mock trajectory. Complete at least ${MIN_MOCKS_FOR_TREND} submitted mocks to plot a score trajectory.`;

  const pillText = activePoint
    ? `${formatDay(activePoint.dateIso)} · ${activePoint.profileLabel} · ${activePoint.percentage}% (${formatMockMarks(activePoint.score)}/${formatMockMarks(activePoint.maxScore)} marks)`
    : '';
  const pillW = Math.min(340, Math.max(196, pillText.length * 6.2 + 20));
  const pillX = activeIdx >= 0
    ? Math.max(plotLeft, Math.min(plotRight - pillW, xForIndex(activeIdx) - pillW / 2))
    : plotLeft;

  const selectMockByIndex = (nextIndex: number, announce: boolean) => {
    if (points.length === 0) return;
    const clamped = Math.max(0, Math.min(points.length - 1, nextIndex));
    const pt = points[clamped];
    if (!pt) return;
    setSelectedId(pt.sessionId);
    if (announce) {
      announcePolite(
        `${formatDay(pt.dateIso)}, ${pt.profileLabel}: ${pt.percentage}% (${formatMockMarks(pt.score)} of ${formatMockMarks(pt.maxScore)} marks).`,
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

  const headerAction = hasEnough ? (
    <span className="ms2-meta ui-num">Last {points.length} submitted mocks</span>
  ) : null;

  const emptyState = !hasEnough ? (
    <p className="ms2-trend__empty-text">
      Complete {remaining} more timed {remaining === 1 ? 'mock' : 'mocks'} to plot your score trajectory.
    </p>
  ) : undefined;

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
          <span className="ms2-trend__readout ui-num" data-trend-readout="mock">
            {formatDay(activePoint.dateIso)} · {activePoint.profileLabel} · {activePoint.percentage}%
          </span>
        </div>

        <LinkButton
          variant="secondary"
          href={activePoint.reviewHref}
          className="ms2-trend__review-link ui-num"
          data-trend-review-link="primary"
        >
          {formatDay(activePoint.dateIso)} {activePoint.profileLabel} ({activePoint.percentage}%) — Review
        </LinkButton>
      </div>

      <nav className="ms2-trend__mock-links" aria-label="Submitted mock reviews">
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
        Chronological scores for the last {points.length} submitted timed mocks
      </caption>
      <thead>
        <tr>
          <th scope="col">Date</th>
          <th scope="col">Exam</th>
          <th scope="col">Score</th>
          <th scope="col">Marks</th>
          <th scope="col">Right / Wrong / Skipped</th>
          <th scope="col">Review</th>
        </tr>
      </thead>
      <tbody>
        {points.map((pt) => (
          <tr key={pt.sessionId}>
            <th scope="row">{formatDay(pt.dateIso)}</th>
            <td>
              {pt.isCustomBlock ? `Custom · ${pt.profileLabel}` : pt.profileLabel}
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
                Review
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
      emptyState={emptyState}
      viewBox={`0 0 ${width} ${height}`}
      svgAriaLabel={ariaLabel}
      svgClassName="ms2-trend__svg--scrub"
      svgProps={{
        onPointerMove: scrubFromPointer,
        onPointerDown: scrubFromPointer,
      }}
      controls={controls}
      table={table}
      className={className ? `ms2-trend--mocks ${className}` : 'ms2-trend--mocks'}
    >
      {/* Subtle horizontal guide lines */}
      <line x1={plotLeft} x2={plotRight} y1={yTop} y2={yTop} className="ms2-trend__grid-line" />
      <text x={0} y={yTop + 3.5} className="ms2-trend__axis-label">{hi}%</text>

      <line x1={plotLeft} x2={plotRight} y1={yBottom} y2={yBottom} className="ms2-trend__grid-line" />
      <text x={0} y={yBottom + 3.5} className="ms2-trend__axis-label">{lo}%</text>

      {/* Chronological trajectory polyline */}
      <polyline points={polylinePoints} className="ms2-trend__line" />

      {/* Decorative mock data points and labels (interaction lives in native HTML controls below) */}
      {points.map((pt, i) => {
        const cx = xForIndex(i);
        const cy = yForPct(pt.plotPercentage);
        const isActive = activePoint?.sessionId === pt.sessionId;
        return (
          <g key={pt.sessionId}>
            <circle
              cx={cx}
              cy={cy}
              r={isActive ? 5.5 : 4}
              className={isActive ? 'ms2-trend__dot ms2-trend__dot--active' : 'ms2-trend__dot ms2-trend__dot--hollow'}
            />
            <text x={cx} y={cy - 11} textAnchor="middle" className="ms2-trend__val-label">
              {pt.percentage}%
            </text>
            <text x={cx} y={138} textAnchor="middle" className="ms2-trend__date-label">
              {formatDay(pt.dateIso)}
            </text>
            <text x={cx} y={151} textAnchor="middle" className="ms2-trend__tag-label">
              {pt.profileLabel}
            </text>
          </g>
        );
      })}

      {/* Active mock marks detail pill */}
      {activePoint ? (
        <g transform={`translate(${pillX.toFixed(1)}, 4)`} className="ms2-trend__pill">
          <rect
            x={0}
            y={0}
            width={pillW}
            height={24}
            rx={6}
            className="ms2-trend__pill-bg"
          />
          <text x={pillW / 2} y={15.5} textAnchor="middle" className="ms2-trend__pill-text">
            {pillText}
          </text>
        </g>
      ) : null}
    </TrendChartFrame>
  );
}
