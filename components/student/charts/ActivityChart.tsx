import type {ActivityDay} from '../../../lib/traps';

const n = (x: number) => x.toLocaleString('en-IN');
const dayName = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', {weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC'});
const dayNum = (iso: string) => String(Number(iso.slice(8, 10)));

/**
 * Last 14 days: single-SVG stacked ledger (right at base in --ink-blue, wrong above in crimson hatch).
 */
export function ActivityChart({days}: {days: ActivityDay[]}) {
  const week = days.slice(-7);
  const weekAnswered = week.reduce((s, d) => s + d.answered, 0);
  const weekRight = week.reduce((s, d) => s + d.correct, 0);
  const total = days.reduce((s, d) => s + d.answered, 0);
  const max = Math.max(1, ...days.map((d) => d.answered));
  const peak = days.reduce((best, d, i) => (d.answered > days[best].answered ? i : best), 0);
  const last = days.length - 1;

  const width = 280;
  const height = 96;
  const topPad = 8;
  const bottomPad = 14;
  const plotH = height - topPad - bottomPad;
  const slotW = width / Math.max(days.length, 1);
  const barW = Math.max(6, Math.min(16, slotW - 4));

  return (
    <section className="activity" aria-labelledby="activity-h">
      <div className="activity__head">
        <h2 id="activity-h" className="student-h2">Your last 14 days</h2>
      </div>
      <div className="activity__stats">
        <p className="stat">
          <span className="stat__label">Answered, last 7 days</span>
          <span className="stat__value">{n(weekAnswered)}</span>
        </p>
        <p className="stat">
          <span className="stat__label">Right, last 7 days</span>
          <span className="stat__value">{weekAnswered > 0 ? `${Math.round((weekRight / weekAnswered) * 100)}%` : '–'}</span>
        </p>
      </div>
      {total === 0 ? (
        <p className="student-muted">Answer a few questions and your days fill in here.</p>
      ) : (
        <>
          <div className="activity__plot">
            <svg
              width="100%"
              height={height}
              viewBox={`0 0 ${width} ${height}`}
              role="img"
              aria-label={`Questions answered per day, last 14 days. Most in a day: ${n(days[peak].answered)}.`}
              style={{display: 'block'}}
            >
              <line x1="0" y1={height - bottomPad} x2={width} y2={height - bottomPad} stroke="var(--line-strong)" strokeWidth="1" />
              {days.map((d, i) => {
                const wrong = Math.max(0, d.answered - d.correct);
                const x = i * slotW + (slotW - barW) / 2;
                const totalH = d.answered > 0 ? Math.max(3, (d.answered / max) * plotH) : 0;
                const rightH = d.answered > 0 ? (d.correct / d.answered) * totalH : 0;
                const wrongH = Math.max(0, totalH - rightH);
                const baseY = height - bottomPad;
                return (
                  <g key={d.day}>
                    {rightH > 0 ? (
                      <rect
                        x={x}
                        y={baseY - rightH}
                        width={barW}
                        height={rightH}
                        shapeRendering="crispEdges"
                        fill="var(--ink-blue)"
                      />
                    ) : null}
                    {wrongH > 0 ? (
                      <rect
                        x={x}
                        y={baseY - totalH}
                        width={barW}
                        height={wrongH}
                        shapeRendering="crispEdges"
                        fill="url(#recall-hatch-pen)"
                        stroke="var(--pen)"
                        strokeWidth="1"
                      />
                    ) : null}
                    {i === last ? (
                      <circle cx={x + barW / 2} cy={baseY + 7} r="2" fill="var(--ink)" />
                    ) : null}
                  </g>
                );
              })}
            </svg>
            <div className="activity__axis" aria-hidden="true">
              {days.map((d, i) => (
                <span key={d.day}>{i === last ? 'Today' : i % 7 === 0 ? dayNum(d.day) : ''}</span>
              ))}
            </div>
          </div>
          <p className="chart-legend">
            <span><i className="key" data-s="right" />Right</span>
            <span><i className="key" data-s="wrong" />Wrong</span>
          </p>
          <details className="chart-table">
            <summary>Show as table</summary>
            <table>
              <thead><tr><th scope="col">Day</th><th scope="col">Answered</th><th scope="col">Right</th></tr></thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.day}><th scope="row">{dayName(d.day)}</th><td>{n(d.answered)}</td><td>{n(d.correct)}</td></tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}
