'use client';

import {ChevronLeft, ChevronRight} from 'lucide-react';
import {useId, useMemo, useState, type PointerEvent} from 'react';
import {Button} from '../../ui/Button';
import {Chip} from '../../ui/Chip';
import {useAnnouncer} from '../../ui/LiveRegion';
import type {ActivityDay} from '../../../lib/traps';
import {
  buildAccuracySeries,
  MIN_ACTIVE_DAYS_FOR_TREND,
  TREND_WINDOWS,
  type AccuracyPoint,
  type TrendWindow,
} from '../../../lib/trends';
import {formatDay} from '../format';
import {TrendChartFrame} from './TrendChartFrame';

function smoothPath(coords: ReadonlyArray<{x: number; y: number}>): string {
  if (coords.length === 0) return '';
  if (coords.length === 1) return `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  const parts = [`M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`];
  for (let i = 0; i < coords.length - 1; i += 1) {
    const p0 = coords[Math.max(0, i - 1)];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[Math.min(coords.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    parts.push(
      `C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`,
    );
  }
  return parts.join(' ');
}

function selectTickIndices(count: number): number[] {
  if (count <= 5) return Array.from({length: count}, (_, i) => i);
  const last = count - 1;
  return [0, Math.round(last * 0.25), Math.round(last * 0.5), Math.round(last * 0.75), last];
}

export function AccuracyTrend({
  days,
  today,
  defaultWindow = 30,
}: {
  days: ReadonlyArray<ActivityDay>;
  today: string;
  defaultWindow?: TrendWindow;
}) {
  const uid = useId().replace(/:/g, '');
  const rangeId = `acc-trend-range-${uid}`;
  const {announcePolite} = useAnnouncer();

  const [windowDays, setWindowDays] = useState<TrendWindow>(defaultWindow);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const series = useMemo(
    () => buildAccuracySeries(days, today, windowDays),
    [days, today, windowDays],
  );

  const activePoints = useMemo(
    () => series.points.filter((p) => p.answered > 0 && p.rolling7d !== null),
    [series.points],
  );

  const hasEnough = series.activeDaysInWindow >= MIN_ACTIVE_DAYS_FOR_TREND;
  const remainingDays = Math.max(0, MIN_ACTIVE_DAYS_FOR_TREND - series.activeDaysInWindow);

  // Default highlight to the latest active day unless the user scrubbed or stepped to another day.
  const activeIndex = useMemo(() => {
    if (!hasEnough || activePoints.length === 0) return -1;
    if (selectedDay) {
      const idx = activePoints.findIndex((p) => p.day === selectedDay);
      if (idx !== -1) return idx;
    }
    return activePoints.length - 1;
  }, [hasEnough, activePoints, selectedDay]);

  const activePoint: AccuracyPoint | null = activeIndex >= 0 ? activePoints[activeIndex] ?? null : null;

  // SVG geometry
  const width = 580;
  const height = 188;
  const plotLeft = 36;
  const plotRight = 568;
  const plotW = plotRight - plotLeft;
  const baselineY = 152;
  const topY = 34;
  const maxBarH = 42;
  const barW = windowDays === 14 ? 14 : windowDays === 30 ? 9 : 5;

  const rollingValues = activePoints.map((p) => p.rolling7d as number);
  const minRolling = rollingValues.length > 0 ? Math.min(...rollingValues) : 50;
  const maxRolling = rollingValues.length > 0 ? Math.max(...rollingValues) : 75;
  const yMin = minRolling >= 45 ? 30 : 0;
  const yMax = maxRolling <= 80 ? 85 : 100;
  const guideTicks = yMin === 30 ? [75, 50] : yMax === 100 && maxRolling > 85 ? [100, 75, 50, 25] : [75, 50, 25];

  const xForIndex = (index: number) => plotLeft + ((index + 0.5) / series.windowDays) * plotW;
  const yForPct = (pct: number) => {
    const clamped = Math.max(yMin, Math.min(yMax, pct));
    const ratio = (clamped - yMin) / Math.max(1, yMax - yMin);
    return baselineY - ratio * (baselineY - topY);
  };

  const tickIndices = selectTickIndices(series.points.length);

  const firstActive = activePoints[0] ?? null;
  const lastActive = activePoints[activePoints.length - 1] ?? null;
  const ariaLabel = hasEnough && firstActive && lastActive
    ? `7-day rolling accuracy over the last ${windowDays} days across ${series.activeDaysInWindow} active study days, from ${firstActive.rolling7d}% on ${formatDay(firstActive.day)} to ${lastActive.rolling7d}% on ${formatDay(lastActive.day)}. Full daily data is in the table below.`
    : `Accuracy over time over the last ${windowDays} days. Fewer than ${MIN_ACTIVE_DAYS_FOR_TREND} active study days recorded.`;

  const formatReadout = (pt: AccuracyPoint) =>
    `${formatDay(pt.day)} · ${pt.rolling7d}% · ${pt.correct} of ${pt.answered} right`;

  const formatAnnouncement = (pt: AccuracyPoint) =>
    `${formatDay(pt.day)}: ${pt.rolling7d}% 7-day rolling accuracy, ${pt.dailyAccuracy}% daily (${pt.correct} of ${pt.answered} right).`;

  const pillText = activePoint ? formatReadout(activePoint) : '';
  const pillW = Math.min(250, Math.max(168, pillText.length * 6.4 + 20));
  const pillX = activePoint
    ? Math.max(plotLeft, Math.min(plotRight - pillW, xForIndex(activePoint.index) - pillW / 2))
    : plotLeft;

  const selectByActiveIndex = (nextIndex: number, announce: boolean) => {
    if (activePoints.length === 0) return;
    const clamped = Math.max(0, Math.min(activePoints.length - 1, nextIndex));
    const pt = activePoints[clamped];
    if (!pt) return;
    setSelectedDay(pt.day);
    if (announce) {
      announcePolite(formatAnnouncement(pt));
    }
  };

  const scrubFromPointer = (e: PointerEvent<SVGSVGElement>) => {
    if (activePoints.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * width;
    if (svgX < plotLeft - 12 || svgX > plotRight + 12) return;
    let nearest = activePoints[0];
    let bestDist = Math.abs(xForIndex(nearest.index) - svgX);
    for (let i = 1; i < activePoints.length; i += 1) {
      const candidate = activePoints[i];
      const dist = Math.abs(xForIndex(candidate.index) - svgX);
      if (dist < bestDist) {
        bestDist = dist;
        nearest = candidate;
      }
    }
    if (nearest.day !== activePoint?.day) {
      setSelectedDay(nearest.day);
    }
  };

  const headerAction = (
    <div className="ms2-trend__chips" role="group" aria-label="Timeframe">
      {TREND_WINDOWS.map((w) => (
        <Chip
          key={w}
          selected={windowDays === w}
          showCheck={false}
          onClick={() => {
            setWindowDays(w);
            setSelectedDay(null);
          }}
        >
          {w}d
        </Chip>
      ))}
    </div>
  );

  const summary = series.latest7dPct !== null ? (
    <p className="ms2-trend__summary ui-num">
      <strong className="ms2-trend__summary-val">{series.latest7dPct}%</strong> last 7 days
      {series.deltaPct !== null ? (
        <>
          {' · '}
          <span
            className="ms2-trend__delta"
            data-tone={series.deltaPct > 0 ? 'up' : 'neutral'}
          >
            {series.deltaPct > 0 ? `+${series.deltaPct}%` : `${series.deltaPct}%`}
          </span>{' '}
          vs prior week
        </>
      ) : null}
    </p>
  ) : hasEnough ? (
    <p className="ms2-trend__summary">No answers in the last 7 days.</p>
  ) : null;

  const emptyState = !hasEnough ? (
    <p className="ms2-trend__empty-text">
      {series.totalActiveDays >= MIN_ACTIVE_DAYS_FOR_TREND
        ? `Answer on ${remainingDays} more ${remainingDays === 1 ? 'day' : 'days'} in the last ${windowDays} days to plot this window, or switch to a wider timeframe.`
        : `Answer on ${remainingDays} more ${remainingDays === 1 ? 'day' : 'days'} to plot your 7-day rolling accuracy trend.`}
    </p>
  ) : undefined;

  const controls = activePoint ? (
    <div className="ms2-trend__bar-controls" data-trend-controls="accuracy">
      <Button
        variant="secondary"
        className="ms2-trend__step-btn"
        aria-label="Previous day"
        disabled={activeIndex <= 0}
        onClick={() => selectByActiveIndex(activeIndex - 1, true)}
      >
        <ChevronLeft size={18} aria-hidden="true" focusable="false" />
      </Button>

      <div className="ms2-trend__range-wrap">
        <label className="sr-only" htmlFor={rangeId}>
          Select day in {windowDays}-day accuracy history
        </label>
        <input
          id={rangeId}
          type="range"
          className="ms2-trend__range"
          min={0}
          max={Math.max(0, activePoints.length - 1)}
          step={1}
          value={activeIndex}
          aria-valuetext={pillText}
          onChange={(e) => selectByActiveIndex(Number(e.currentTarget.value), true)}
        />
      </div>

      <Button
        variant="secondary"
        className="ms2-trend__step-btn"
        aria-label="Next day"
        disabled={activeIndex >= activePoints.length - 1}
        onClick={() => selectByActiveIndex(activeIndex + 1, true)}
      >
        <ChevronRight size={18} aria-hidden="true" focusable="false" />
      </Button>

      <div className="ms2-trend__readout ui-num" data-trend-readout="accuracy">
        {pillText}
      </div>
    </div>
  ) : null;

  const table = (
    <table>
      <caption className="sr-only">
        Daily and 7-day rolling accuracy over the last {windowDays} days
      </caption>
      <thead>
        <tr>
          <th scope="col">Day</th>
          <th scope="col">Answered</th>
          <th scope="col">Right</th>
          <th scope="col">Daily accuracy</th>
          <th scope="col">7-day rolling</th>
        </tr>
      </thead>
      <tbody>
        {activePoints.map((pt) => (
          <tr key={pt.day}>
            <th scope="row">
              {formatDay(pt.day)}
              {pt.day === today.slice(0, 10) ? ' (Today)' : ''}
            </th>
            <td>{pt.answered.toLocaleString('en-IN')}</td>
            <td>{pt.correct.toLocaleString('en-IN')}</td>
            <td>{pt.dailyAccuracy !== null ? `${pt.dailyAccuracy}%` : '–'}</td>
            <td>{pt.rolling7d !== null ? `${pt.rolling7d}%` : '–'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <TrendChartFrame
      heading="Accuracy over time"
      headerAction={headerAction}
      summary={summary}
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
    >
      {/* Horizontal dashed reference lines */}
      {guideTicks.map((tick) => {
        const y = yForPct(tick);
        return (
          <g key={tick}>
            <line
              x1={plotLeft}
              x2={plotRight}
              y1={y}
              y2={y}
              className="ms2-trend__grid-line"
            />
            <text x={0} y={y + 3.5} className="ms2-trend__axis-label">
              {tick}%
            </text>
          </g>
        );
      })}

      {/* Baseline */}
      <line
        x1={plotLeft}
        x2={plotRight}
        y1={baselineY}
        y2={baselineY}
        className="ms2-trend__baseline"
      />

      {/* Subtle daily question-volume bars (quiet gap on missed days) */}
      {series.points.map((pt) => {
        if (pt.answered === 0) return null;
        const cx = xForIndex(pt.index);
        const h = Math.max(4, (pt.answered / Math.max(1, series.maxAnswered)) * maxBarH);
        const isSelected = activePoint?.day === pt.day;
        return (
          <rect
            key={`bar-${pt.day}`}
            x={cx - barW / 2}
            y={baselineY - h}
            width={barW}
            height={h}
            rx={1.5}
            className={isSelected ? 'ms2-trend__bar ms2-trend__bar--active' : 'ms2-trend__bar'}
          />
        );
      })}

      {/* 7-day rolling accuracy curve (skips missed days cleanly) */}
      {series.segments.map((seg, segIdx) => {
        if (seg.length < 2) return null;
        const coords = seg.map((pt) => ({
          x: xForIndex(pt.index),
          y: yForPct(pt.rolling7d as number),
        }));
        return (
          <path
            key={`seg-${segIdx}`}
            d={smoothPath(coords)}
            className="ms2-trend__line"
          />
        );
      })}

      {/* Vertical guide & active point dot for selected day */}
      {activePoint ? (
        <>
          <line
            x1={xForIndex(activePoint.index)}
            x2={xForIndex(activePoint.index)}
            y1={yForPct(activePoint.rolling7d as number)}
            y2={baselineY}
            className="ms2-trend__guide"
          />
          <circle
            cx={xForIndex(activePoint.index)}
            cy={yForPct(activePoint.rolling7d as number)}
            r={5}
            className="ms2-trend__dot ms2-trend__dot--active"
          />
        </>
      ) : null}

      {/* Readout pill */}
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

      {/* Date ticks along bottom */}
      {tickIndices.map((idx, pos) => {
        const pt = series.points[idx];
        if (!pt) return null;
        const x = xForIndex(pt.index);
        const anchor = pos === 0 ? 'start' : pos === tickIndices.length - 1 ? 'end' : 'middle';
        return (
          <text
            key={`tick-${pt.day}`}
            x={x}
            y={172}
            textAnchor={anchor}
            className="ms2-trend__axis-label"
          >
            {formatDay(pt.day)}
          </text>
        );
      })}
    </TrendChartFrame>
  );
}
