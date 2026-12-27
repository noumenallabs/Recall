/**
 * 76x76 segmented progress ring for Home's primary card.
 * Draws up to 40 separate arc segments with small gaps (7px stroke);
 * falls back to a continuous arc when total > 40.
 */
export function BaselineRing({
  done,
  total,
  completeLabel = "Done",
  label,
}: {
  done: number;
  total: number;
  completeLabel?: string;
  label?: string;
}) {
  const safeTotal = Math.max(1, total);
  const clampedDone = Math.max(0, Math.min(done, safeTotal));
  const isComplete = done >= safeTotal && total > 0;
  const strokeColor = isComplete ? "var(--ok)" : "var(--accent)";

  const size = 76;
  const cx = 38;
  const cy = 38;
  const r = 31;
  const strokeWidth = 7;

  const ariaLabel =
    label ??
    (isComplete
      ? `${done} of ${safeTotal} completed, ${completeLabel}`
      : `${done} of ${safeTotal} answered`);

  if (safeTotal > 40) {
    const circumference = 2 * Math.PI * r;
    const progress = clampedDone / safeTotal;
    const dashOffset = circumference * (1 - progress);
    return (
      <div className="h2-ring" role="img" aria-label={ariaLabel}>
        <svg width={size} height={size} viewBox="0 0 76 76" aria-hidden="true">
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="var(--line)"
            strokeWidth={strokeWidth}
          />
          {clampedDone > 0 ? (
            <circle
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={strokeColor}
              strokeWidth={strokeWidth}
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 38 38)"
            />
          ) : null}
        </svg>
        <div className="h2-ring__center">
          <span className="h2-ring__value ui-num">{done}</span>
          <span className="h2-ring__sub ui-num">
            {isComplete ? completeLabel : `of ${safeTotal}`}
          </span>
        </div>
      </div>
    );
  }

  const gapDeg = safeTotal <= 12 ? 5 : safeTotal <= 24 ? 4 : 2.5;
  const stepDeg = 360 / safeTotal;
  const sweepDeg = Math.max(2, stepDeg - gapDeg);

  const polar = (deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad),
    };
  };

  const segments = Array.from({ length: safeTotal }, (_, idx) => {
    const startDeg = idx * stepDeg + gapDeg / 2;
    const endDeg = startDeg + sweepDeg;
    const start = polar(startDeg);
    const end = polar(endDeg);
    const largeArc = sweepDeg > 180 ? 1 : 0;
    const d = `M${start.x.toFixed(2)} ${start.y.toFixed(2)}A${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
    return { idx, d, filled: idx < clampedDone };
  });

  return (
    <div className="h2-ring" role="img" aria-label={ariaLabel}>
      <svg width={size} height={size} viewBox="0 0 76 76" aria-hidden="true">
        {segments.map((seg) => (
          <path
            key={seg.idx}
            d={seg.d}
            fill="none"
            stroke={seg.filled ? strokeColor : "var(--line)"}
            strokeWidth={strokeWidth}
          />
        ))}
      </svg>
      <div className="h2-ring__center">
        <span className="h2-ring__value ui-num">{done}</span>
        <span className="h2-ring__sub ui-num">
          {isComplete ? completeLabel : `of ${safeTotal}`}
        </span>
      </div>
    </div>
  );
}
