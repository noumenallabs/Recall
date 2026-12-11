const n = (x: number) => x.toLocaleString('en-IN');

/**
 * One stacked bar: right (solid blue), wrong (red, hatched so it never relies on colour alone),
 * then not yet answered (the track). Segments are separated by a 2px gap.
 * The numbers are always in the row's own text too; the segments carry hover tooltips.
 */
export function CoverageBar({right, wrong, total, label}: {right: number; wrong: number; total: number; label: string}) {
  const pct = (x: number) => (total > 0 ? (x / total) * 100 : 0);
  const unseen = Math.max(0, total - right - wrong);
  return (
    <div
      className="cov"
      role="img"
      aria-label={`${label}: ${n(right)} right, ${n(wrong)} wrong, ${n(unseen)} not answered, of ${n(total)}`}
    >
      {right > 0 ? <span className="cov__seg" data-s="right" style={{flexBasis: `${pct(right)}%`}} data-tip={n(right)} data-tip-label="right" /> : null}
      {wrong > 0 ? <span className="cov__seg" data-s="wrong" style={{flexBasis: `${pct(wrong)}%`}} data-tip={n(wrong)} data-tip-label="wrong last time" /> : null}
      {unseen > 0 ? <span className="cov__seg" data-s="unseen" style={{flexBasis: `${pct(unseen)}%`}} data-tip={n(unseen)} data-tip-label="not answered yet" /> : null}
    </div>
  );
}

/** The key for coverage bars and concept squares. Each swatch mirrors the mark it names. */
export function CoverageLegend() {
  return (
    <p className="chart-legend">
      <span><i className="key" data-s="right" />Right</span>
      <span><i className="key" data-s="wrong" />Wrong last time</span>
      <span><i className="key" data-s="unseen" />Not answered</span>
    </p>
  );
}
