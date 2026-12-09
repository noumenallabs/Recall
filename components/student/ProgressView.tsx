import {Card, LinkButton, Progress as Bar, Stat} from '../ui';
import type {DiagnosticResult, Progress, SubjectScore} from '../../lib/traps';
import {formatDay, plural} from './format';

const pct = (correct: number, answered: number) => (answered > 0 ? `${Math.round((correct * 100) / answered)}%` : '–');

function SubjectRows({rows, caption}: {rows: SubjectScore[]; caption: string}) {
  const sorted = [...rows].sort((a, b) => a.correct / a.answered - b.correct / b.answered || a.subject.localeCompare(b.subject));
  return (
    <table className="student-table">
      <caption className="ui-caption student-muted">{caption}</caption>
      <thead>
        <tr><th scope="col">Subject</th><th scope="col">Right</th><th scope="col">Accuracy</th></tr>
      </thead>
      <tbody>
        {sorted.map((s) => (
          <tr key={s.subject}>
            <th scope="row">{s.subject}</th>
            <td className="ui-num">{s.correct}/{s.answered}</td>
            <td>
              <span className="student-table__pct ui-num">{pct(s.correct, s.answered)}</span>
              <Bar label={`${s.subject} accuracy`} value={s.correct} max={s.answered} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Baseline({baseline, recheck, opensOn}: {baseline: DiagnosticResult | null; recheck: DiagnosticResult | null; opensOn: string | null}) {
  if (!baseline) {
    return (
      <Card as="section" aria-labelledby="baseline-h" className="student-hero">
        <h2 id="baseline-h" className="ui-heading">Baseline check</h2>
        <p className="ui-small student-muted">20 questions across the subjects. It shows where you stand and seeds your daily practice.</p>
        <LinkButton href="/diagnostic" size="lg" className="student-cta">Take the baseline check</LinkButton>
      </Card>
    );
  }
  if (!baseline.finishedAt) {
    return (
      <Card as="section" aria-labelledby="baseline-h" className="student-hero">
        <h2 id="baseline-h" className="ui-heading">Baseline check</h2>
        <p className="ui-small student-muted">{baseline.answered} of {baseline.total} answered.</p>
        <LinkButton href="/diagnostic" size="lg" className="student-cta">Finish the baseline check</LinkButton>
      </Card>
    );
  }
  const open = opensOn !== null && !recheck?.finishedAt && opensOn <= new Date().toISOString().slice(0, 10);
  return (
    <Card as="section" aria-labelledby="baseline-h" className="student-hero">
      <h2 id="baseline-h" className="ui-heading">Baseline and day-30 recheck</h2>
      <div className="student-stats">
        <Stat label="Baseline" value={`${baseline.correct}/${baseline.total}`} delta={formatDay(baseline.finishedAt.slice(0, 10))} />
        {recheck?.finishedAt ? (
          <Stat label="Recheck" value={`${recheck.correct}/${recheck.total}`} delta={formatDay(recheck.finishedAt.slice(0, 10))} />
        ) : (
          <Stat label="Recheck" value="–" delta={opensOn ? `opens ${formatDay(opensOn)}` : undefined} />
        )}
      </div>
      <p className="ui-small student-muted">
        The recheck asks your baseline questions again 30 days later, so it measures what you kept, not what you just saw.
      </p>
      {open ? <LinkButton href="/recheck" size="lg" className="student-cta">Take the recheck</LinkButton> : null}
    </Card>
  );
}

export function ProgressView({progress}: {progress: Progress}) {
  const correct = progress.subjects.reduce((n, s) => n + s.correct, 0);
  return (
    <div className="student-stack">
      <h1 className="student-h1">Progress</h1>
      <div className="student-stats">
        <Stat label="Streak" value={plural(progress.streak, 'day', 'days')} />
        <Stat label="Answered" value={progress.answered} delta={`${pct(correct, progress.answered)} right`} />
        <Stat
          label="Kept after a week"
          value={pct(progress.retention.correct, progress.retention.answered)}
          delta={progress.retention.answered > 0 ? `of ${progress.retention.answered} repeat answers` : 'needs a week of practice'}
        />
      </div>
      <Baseline baseline={progress.baseline} recheck={progress.recheck} opensOn={progress.recheckOpensOn} />
      {progress.subjects.length > 0 ? (
        <section className="student-section" aria-label="By subject">
          <SubjectRows rows={progress.subjects} caption="By subject, weakest first" />
        </section>
      ) : (
        <p className="student-muted">Answer some questions and your subjects show up here, weakest first.</p>
      )}
    </div>
  );
}
