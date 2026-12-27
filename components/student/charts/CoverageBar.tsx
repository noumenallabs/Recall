const n = (x: number) => x.toLocaleString("en-IN");

/**
 * One stacked percentage-width SVG bar (no viewBox so #recall-hatch-pen never stretches):
 * right (solid green), wrong (crimson diagonal hatch), then unseen (surface track).
 */
export function CoverageBar({
  right,
  wrong,
  total,
  label,
}: {
  right: number;
  wrong: number;
  total: number;
  label: string;
}) {
  const pct = (x: number) => (total > 0 ? (x / total) * 100 : 0);
  const unseen = Math.max(0, total - right - wrong);
  const rightW = pct(right);
  const wrongW = pct(wrong);
  return (
    <svg
      className="cov"
      width="100%"
      height={8}
      role="img"
      aria-label={`${label}: ${n(right)} right, ${n(wrong)} wrong, ${n(unseen)} not answered, of ${n(total)}`}
      style={{ display: "block", borderRadius: 4, overflow: "hidden" }}
    >
      <rect x="0%" y="0" width="100%" height="8" fill="var(--surface-2)" />
      {right > 0 ? (
        <rect
          x="0%"
          y="0"
          width={`${rightW.toFixed(2)}%`}
          height="8"
          fill="var(--chart-right)"
        />
      ) : null}
      {wrong > 0 ? (
        <rect
          x={`${rightW.toFixed(2)}%`}
          y="0"
          width={`${wrongW.toFixed(2)}%`}
          height="8"
          fill="url(#recall-hatch-pen)"
          stroke="var(--pen)"
          strokeWidth="1"
        />
      ) : null}
    </svg>
  );
}

/** The key for coverage bars and concept squares. Each swatch mirrors the mark it names. */
export function CoverageLegend() {
  return (
    <p className="chart-legend">
      <span>
        <i className="key" data-s="right" />
        Right
      </span>
      <span>
        <i className="key" data-s="wrong" />
        Wrong last time
      </span>
      <span>
        <i className="key" data-s="unseen" />
        Not answered
      </span>
    </p>
  );
}
