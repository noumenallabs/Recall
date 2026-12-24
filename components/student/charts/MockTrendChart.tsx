'use client';

import type {RecentMockRow} from '../../../lib/traps';
import {
  buildMockTrendPoints,
  computeStandingDelta,
  formatOrdinalPercentile,
  formatScoreShort,
  mockProfileLabel,
  type MockTrendPoint,
} from '../../../lib/mock-standing';

function computeBounds(values: number[], isPercent: boolean): {min: number; mid: number; max: number} {
  if (isPercent) {
    const rawMin = Math.min(...values);
    const rawMax = Math.max(...values);
    const pad = Math.max(5, Math.round((rawMax - rawMin) * 0.15));
    const min = Math.max(0, Math.floor((rawMin - pad) / 5) * 5);
    const max = Math.min(100, Math.ceil((rawMax + pad) / 5) * 5);
    const safeMax = max <= min ? Math.min(100, min + 10) : max;
    return {min, mid: Math.round((min + safeMax) / 2), max: safeMax};
  }
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const span = Math.max(10, rawMax - rawMin);
  const step = span > 120 ? 20 : span > 40 ? 10 : 5;
  const min = Math.floor((rawMin - span * 0.1) / step) * step;
  const max = Math.ceil((rawMax + span * 0.1) / step) * step;
  const safeMax = max <= min ? min + step : max;
  return {min, mid: Math.round((min + safeMax) / 2), max: safeMax};
}

export function MockTrendChart({
  mocks,
  variant = 'full',
  limit,
  heading = 'Recent mock trend',
}: {
  mocks: ReadonlyArray<RecentMockRow>;
  variant?: 'compact' | 'full';
  limit?: number;
  heading?: string;
}) {
  const maxPoints = limit ?? (variant === 'compact' ? 5 : 12);
  const points: MockTrendPoint[] = buildMockTrendPoints(mocks, maxPoints);
  if (points.length < 2) return null;

  const latest = points[points.length - 1];
  const previous = points.length >= 2 ? points[points.length - 2] : null;
  const delta = computeStandingDelta(latest, previous);

  const singleProfile = points.every((p) => p.profileId === points[0].profileId);
  const plotPercent = !singleProfile;
  const values = points.map((p) => (plotPercent ? p.normalizedPct : p.score));
  const bounds = computeBounds(values, plotPercent);

  const hasPercentiles = points.some((p) => p.percentile !== null);

  const width = variant === 'compact' ? 320 : 540;
  const height = variant === 'compact' ? 120 : hasPercentiles ? 156 : 140;
  const leftPad = variant === 'compact' ? 30 : 38;
  const rightPad = 18;
  const topY = 16;
  const bottomY = variant === 'compact' ? 92 : 108;
  const midY = Math.round((topY + bottomY) / 2);
  const plotW = width - leftPad - rightPad;
  const innerInset = variant === 'compact' ? 14 : 18;

  const coords = points.map((p, idx) => {
    const t = points.length === 1 ? 0.5 : idx / (points.length - 1);
    const x = leftPad + innerInset + t * Math.max(1, plotW - innerInset * 2);
    const val = plotPercent ? p.normalizedPct : p.score;
    const norm = bounds.max === bounds.min ? 0.5 : (val - bounds.min) / (bounds.max - bounds.min);
    const y = bottomY - Math.max(0, Math.min(1, norm)) * (bottomY - topY);
    return {
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      label: plotPercent ? `${formatScoreShort(p.normalizedPct)}%` : formatScoreShort(p.score),
      point: p,
    };
  });

  const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const yLabel = (n: number) => (plotPercent ? `${n}%` : String(n));

  const ariaItems = points
    .map((p) => {
      const scoreText = plotPercent
        ? `${formatScoreShort(p.normalizedPct)}% (${mockProfileLabel(p.profileId)})`
        : `${formatScoreShort(p.score)}/${formatScoreShort(p.maxScore)}`;
      const pctText = p.percentile !== null ? `, ${formatOrdinalPercentile(p.percentile)} percentile` : '';
      return `${scoreText}${pctText}`;
    })
    .join('; ');

  const ariaLabel = `Line chart of last ${points.length} mocks: ${ariaItems}.`;

  // Show every X label in compact mode or when <= 7 points; otherwise show sparse labels including first & last.
  const showXLabel = (idx: number) => {
    if (points.length <= 7) return true;
    if (idx === 0 || idx === points.length - 1) return true;
    return idx % 2 === 0 && idx !== points.length - 2;
  };

  return (
    <div className={variant === 'compact' ? 'mp-trend mp-trend--compact' : 'mp-trend mp-trend--full'}>
      <div className="mp-trend__head">
        <h3 className="mp-trend__title">{heading}</h3>
        {delta ? (
          <span
            className="mp-trend__delta ui-num"
            data-tone={delta.neutral ? 'neutral' : delta.positive ? 'positive' : 'negative'}
          >
            {delta.label}
          </span>
        ) : null}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={ariaLabel}
        className="mp-trend__svg"
      >
        <line
          x1={leftPad}
          x2={width - rightPad}
          y1={topY}
          y2={topY}
          stroke="var(--line)"
          strokeDasharray="2 3"
          strokeWidth="1"
        />
        <line
          x1={leftPad}
          x2={width - rightPad}
          y1={midY}
          y2={midY}
          stroke="var(--line)"
          strokeDasharray="2 3"
          strokeWidth="1"
        />
        <line
          x1={leftPad}
          x2={width - rightPad}
          y1={bottomY}
          y2={bottomY}
          stroke="var(--line-strong)"
          strokeWidth="1"
        />

        <text x={leftPad - 6} y={topY + 4} textAnchor="end" className="mp-trend__axis ui-num">
          {yLabel(bounds.max)}
        </text>
        <text x={leftPad - 6} y={midY + 4} textAnchor="end" className="mp-trend__axis ui-num">
          {yLabel(bounds.mid)}
        </text>
        <text x={leftPad - 6} y={bottomY + 4} textAnchor="end" className="mp-trend__axis ui-num">
          {yLabel(bounds.min)}
        </text>

        <polyline
          fill="none"
          points={polylinePoints}
          stroke="var(--accent)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {coords.map((c, idx) => {
          const isLast = idx === coords.length - 1;
          return (
            <g key={c.point.sessionId}>
              <circle
                cx={c.x}
                cy={c.y}
                r={isLast ? 4.5 : 3.5}
                fill="var(--accent)"
                stroke={isLast ? 'var(--surface)' : 'none'}
                strokeWidth={isLast ? 1.5 : 0}
              />
              {showXLabel(idx) ? (
                <text
                  x={c.x}
                  y={bottomY + 18}
                  textAnchor="middle"
                  className={isLast ? 'mp-trend__x mp-trend__x--last ui-num' : 'mp-trend__x ui-num'}
                >
                  {c.label}
                </text>
              ) : null}
              {variant === 'full' && hasPercentiles && showXLabel(idx) && c.point.percentile !== null ? (
                <text
                  x={c.x}
                  y={bottomY + 34}
                  textAnchor="middle"
                  className="mp-trend__sub ui-num"
                >
                  {formatOrdinalPercentile(c.point.percentile)}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>

      <p className="ui-small student-muted ui-num mp-trend__foot">
        Last {points.length} mocks
        {delta ? ` · ${delta.label}` : ''}
        {variant === 'full' && latest.percentile !== null
          ? ` · Latest ${formatOrdinalPercentile(latest.percentile)} percentile`
          : ''}
      </p>
    </div>
  );
}
