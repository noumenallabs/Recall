import type {ActivityDay} from '../../../lib/traps';
import {ChartTip} from './ChartTip';

const n = (x: number) => x.toLocaleString('en-IN');
const dayName = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', {weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC'});
const dayNum = (iso: string) => String(Number(iso.slice(8, 10)));

/**
 * Last 14 days: one column per day, right answers at the base and wrong ones stacked above.
 * Two figures lead (answered this week and the share right); the table under "Show as table"
 * carries every value.
 */
export function ActivityChart({days}: {days: ActivityDay[]}) {
  const week = days.slice(-7);
  const weekAnswered = week.reduce((s, d) => s + d.answered, 0);
  const weekRight = week.reduce((s, d) => s + d.correct, 0);
  const total = days.reduce((s, d) => s + d.answered, 0);
  const max = Math.max(1, ...days.map((d) => d.answered));
  const peak = days.reduce((best, d, i) => (d.answered > days[best].answered ? i : best), 0);
  const last = days.length - 1;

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
          <ChartTip className="activity__plot">
            <div className="activity__cols" role="img" aria-label={`Questions answered per day, last 14 days. Most in a day: ${n(days[peak].answered)}.`}>
              {days.map((d, i) => {
                const wrong = d.answered - d.correct;
                return (
                  <div
                    key={d.day}
                    className="activity__col"
                    data-today={i === last || undefined}
                    data-tip={d.answered > 0 ? `${n(d.answered)} answered · ${n(d.correct)} right` : 'None'}
                    data-tip-label={i === last ? `Today, ${dayName(d.day)}` : dayName(d.day)}
                  >
                    <div className="activity__stack" style={{height: `${(d.answered / max) * 100}%`}}>
                      {(i === peak || i === last) && d.answered > 0 ? <span className="activity__n">{n(d.answered)}</span> : null}
                      {wrong > 0 ? <span className="activity__seg" data-s="wrong" style={{flexGrow: wrong}} /> : null}
                      {d.correct > 0 ? <span className="activity__seg" data-s="right" style={{flexGrow: d.correct}} /> : null}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="activity__axis" aria-hidden="true">
              {days.map((d, i) => (
                <span key={d.day}>{i === last ? 'Today' : i % 7 === 0 ? dayNum(d.day) : ''}</span>
              ))}
            </div>
          </ChartTip>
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
