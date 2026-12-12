import {LinkButton} from '../ui';
import {CountdownPlanner} from './CountdownPlanner';
import type {DiagnosticComparison, DiagnosticResult, Home, MissReason, Progress, SubjectScore} from '../../lib/traps';
import {formatDay, formatOpensAt, plural} from './format';
import {PairedRecall} from './PairedRecall';
import {CalibrationCoach} from './CalibrationCoach';
import {EditorialArrow, HeroScoreRing, SubjectBulletBar} from '../svg/Charts';
import {MissReasonGlyph} from '../svg/ExamPrimitives';

/**
 * The mark sheet: an examiner's summary of everything answered so far.
 * Total in red pen, baseline against the day-30 recheck, a per-subject table
 * (with what is due to slip and what you were sure of and got wrong), and
 * the reasons you gave for wrong answers.
 */

const pctN = (correct: number, answered: number) => (answered > 0 ? Math.round((correct * 100) / answered) : null);
const pct = (correct: number, answered: number) => {
  const n = pctN(correct, answered);
  return n === null ? '–' : `${n}%`;
};

const REASONS: {key: MissReason; label: string}[] = [
  {key: 'didnt_know', label: 'Didn’t know'},
  {key: 'mixed_up', label: 'Mixed it up'},
  {key: 'misread', label: 'Misread'},
  {key: 'trap', label: 'Fell for a trap'},
];

function Scores({baseline, recheck, comparison, opensAt, open}: {
  baseline: DiagnosticResult | null; recheck: DiagnosticResult | null; comparison: DiagnosticComparison | null;
  opensAt: string | null; open: boolean;
}) {
  if (!baseline || !baseline.finishedAt) {
    return (
      <section className="home-paper home-ruled msheet-scores" aria-labelledby="baseline-h">
        <h2 id="baseline-h" className="home-h3">Baseline check</h2>
        <p className="home-muted">
          {baseline
            ? `${baseline.answered} of ${baseline.total} answered.`
            : 'Up to 20 questions across available subjects to start your practice plan.'}
        </p>
        <LinkButton href="/diagnostic" size="lg" className="msheet-cta">
          {baseline ? 'Finish the baseline check' : 'Take the baseline check'}
        </LinkButton>
      </section>
    );
  }
  const done = recheck?.finishedAt ? recheck : null;
  return (
    <section className="home-paper home-ruled msheet-scores" aria-labelledby="baseline-h">
      <h2 id="baseline-h" className="home-h3">Baseline and day-30 recheck</h2>
      <div className="msheet-pair">
        <div className="msheet-score">
          <span className="msheet-score__label">Baseline</span>
          <span className="msheet-score__value">{baseline.correct}<small>/{baseline.answered}</small></span>
          <span className="home-muted">{formatDay(baseline.finishedAt.slice(0, 10))}</span>
        </div>
        <span className="msheet-arrow" aria-hidden="true"><EditorialArrow width={22} height={12} /></span>
        <div className="msheet-score">
          <span className="msheet-score__label">Recheck</span>
          {done ? (
            <>
              <span className="msheet-score__value">{done.answered > 0 ? <>{done.correct}<small>/{done.answered}</small></> : '–'}</span>
              <span className="home-muted">{formatDay(done.finishedAt!.slice(0, 10))}</span>
            </>
          ) : (
            <>
              <span className="msheet-score__value msheet-score__value--blank">–</span>
              <span className="home-muted">{opensAt ? (open ? 'open now' : `opens at ${formatOpensAt(opensAt)}`) : ''}</span>
            </>
          )}
        </div>
      </div>
      {done
        ? <PairedRecall comparison={comparison} />
        : <p className="home-muted">After 30 days, recheck the exact baseline versions that are still available.</p>}
      {open ? <LinkButton href="/recheck" size="lg" className="msheet-cta">Take the recheck</LinkButton> : null}
    </section>
  );
}

function SubjectTable({rows, home}: {rows: SubjectScore[]; home: Home}) {
  const due = new Map(home.register.map((r) => [r.subject, r.slipping]));
  const sure = new Map(home.blindSpots.subjects.map((s) => [s.subject, s.count]));
  const sorted = [...rows].sort((a, b) => a.correct / a.answered - b.correct / b.answered || a.subject.localeCompare(b.subject));
  const totalCorrect = rows.reduce((n, r) => n + r.correct, 0);
  const totalAnswered = rows.reduce((n, r) => n + r.answered, 0);
  const avgPct = totalAnswered > 0 ? Math.round((totalCorrect * 100) / totalAnswered) : undefined;
  return (
    <div className="msheet-table-wrap" role="region" aria-label="Subjects table" tabIndex={0}>
      <table className="msheet-table">
        <caption className="home-muted">By subject, weakest first</caption>
        <thead>
          <tr>
            <th scope="col">Subject</th>
            <th scope="col" className="msheet-num">Right</th>
            <th scope="col">Accuracy</th>
            <th scope="col" className="msheet-num">Due for review</th>
            <th scope="col" className="msheet-num">Sure but wrong</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((s) => {
            const p = pctN(s.correct, s.answered) ?? 0;
            const d = due.get(s.subject) ?? 0;
            const w = sure.get(s.subject) ?? 0;
            return (
              <tr key={s.subject}>
                <th scope="row">{s.subject}</th>
                <td className="msheet-num ui-num">{s.correct}/{s.answered}</td>
                <td>
                  <span className="msheet-acc">
                    <span className="msheet-acc__n ui-num" data-low={p < 50 ? 'true' : undefined}>{p}%</span>
                    <SubjectBulletBar
                      value={p}
                      max={100}
                      marker={avgPct}
                      tone={avgPct !== undefined && p < avgPct ? 'pen' : 'blue'}
                      width={110}
                      height={14}
                      label={`${s.subject} accuracy ${p}%${avgPct !== undefined ? `, personal average ${avgPct}%` : ''}`}
                    />
                  </span>
                </td>
                <td className="msheet-num"><span className="msheet-pen">{d > 0 ? d : ''}</span></td>
                <td className="msheet-num"><span className="msheet-pen">{w > 0 ? w : ''}</span></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Reasons({home}: {home: Home}) {
  const total = REASONS.reduce((n, r) => n + (home.missReasons[r.key] ?? 0), 0);
  if (total === 0) {
    return (
      <div className="home-paper">
        <p className="home-muted">
          After a wrong answer, tap why you missed it. Your top mistake patterns add up here.
        </p>
        <div className="home-actions" style={{marginTop: 12}}>
          <LinkButton href="/practice" variant="secondary">Start today’s paper</LinkButton>
          <LinkButton href="/log" variant="ghost">Log a test miss</LinkButton>
        </div>
      </div>
    );
  }
  const max = Math.max(1, ...REASONS.map((r) => home.missReasons[r.key] ?? 0));
  return (
    <ul className="msheet-reasons">
      {REASONS.map((r) => {
        const n = home.missReasons[r.key] ?? 0;
        const pctW = (n * 100) / max;
        const isTrap = r.key === 'trap';
        return (
          <li key={r.key}>
            <span className="msheet-reasons__label" style={{display: 'inline-flex', alignItems: 'center', gap: 6}}>
              <MissReasonGlyph reason={r.key} size={16} />
              <span>{r.label}</span>
            </span>
            <svg width="100%" height={12} aria-hidden="true" focusable="false" style={{display: 'block'}}>
              <rect x="0%" y="2" width="100%" height="8" rx="2" fill="var(--surface-2)" />
              {n > 0 ? (
                <rect
                  x="0%"
                  y="2"
                  width={`${pctW.toFixed(1)}%`}
                  height="8"
                  rx="2"
                  fill={isTrap ? 'url(#recall-hatch-pen)' : 'var(--ink-blue)'}
                  stroke={isTrap ? 'var(--pen)' : 'none'}
                  strokeWidth={isTrap ? 1 : 0}
                />
              ) : null}
            </svg>
            <span className="msheet-pen">{n}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function ProgressView({progress, home}: {progress: Progress; home: Home}) {
  const correct = progress.subjects.reduce((n, s) => n + s.correct, 0);
  const total = pctN(correct, progress.answered);
  return (
    <div className="msheet">
      <header className="msheet-head">
        <div className="home-lead">
          <h1 className="home-h1">Mark sheet</h1>
          <p className="home-lede">
            {progress.answered > 0
              ? `${plural(progress.answered, 'question', 'questions')} answered · ${plural(progress.streak, 'active day', 'active days')} in a row.`
              : 'Answer some questions and your marks show up here.'}
          </p>
          <p className="ui-small home-muted"><a href="/settings">Preferences &amp; export</a></p>
        </div>
        <div className="msheet-total msheet-total--svg" aria-label={total === null ? 'No total yet' : `${total}% right overall`}>
          <HeroScoreRing size={160} />
          <span className="msheet-total__n" style={{position: 'relative'}}>{total === null ? '–' : `${total}%`}</span>
          <span className="msheet-total__label" style={{position: 'relative'}}>right overall</span>
        </div>
      </header>

      <div className="msheet-grid">
        <Scores baseline={progress.baseline} recheck={progress.recheck} comparison={progress.comparison} opensAt={progress.recheckOpensAt} open={progress.recheckOpen} />
        <section className="home-paper msheet-facts" aria-label="Memory">
          <div className="msheet-fact">
            <span className="msheet-fact__n" data-tone="blue">{pct(progress.retention.correct, progress.retention.answered)}</span>
            <span className="msheet-fact__text">
              <strong>Same-version answers after a week.</strong>{' '}
              {progress.retention.answered > 0
                ? `${progress.retention.correct} of ${progress.retention.answered} questions answered again 7 or more days later were right.`
                : 'Answer the same question version again after a week to see how you did.'}
            </span>
          </div>
          <div className="msheet-fact">
            <span className="msheet-fact__n">{home.dueNow}</span>
            <span className="msheet-fact__text">
              <strong>Due for review today.</strong> Scheduled by your previous answers.{' '}
              {home.dueNow > 0 ? <a href="/practice">Revise them</a> : null}
            </span>
          </div>
          <div className="msheet-fact">
            <span className="msheet-fact__n">{home.blindSpots.count}</span>
            <span className="msheet-fact__text">
              <strong>Sure, and wrong.</strong> These cost negative marks on exam day.{' '}
              {home.blindSpots.count > 0 ? <a href="/blind">Redo them</a> : null}
            </span>
          </div>
        </section>
      </div>

      <section className="msheet-section" aria-labelledby="subjects-h">
        <h2 id="subjects-h" className="home-h2">Subjects</h2>
        {progress.subjects.length > 0 ? (
          <SubjectTable rows={progress.subjects} home={home} />
        ) : (
          <p className="home-muted">Answer some questions and your subjects show up here, weakest first.</p>
        )}
      </section>

      <section className="msheet-section" aria-labelledby="calibration-h">
        <h2 id="calibration-h" className="home-h2">Confidence &amp; negative marking</h2>
        <CalibrationCoach
          subjects={progress.subjects}
          blindSpots={home.blindSpots}
          totalAnswered={progress.answered}
        />
      </section>

      {home.register.some((r) => r.total > 0) ? (
        <div id="planner" className="msheet-section">
          <CountdownPlanner today={home.today} register={home.register} dueNow={home.dueNow} />
        </div>
      ) : null}

      <section className="msheet-section" aria-labelledby="reasons-h">
        <div className="home-row">
          <h2 id="reasons-h" className="home-h2">Why you missed, last 30 days</h2>
        </div>
        <Reasons home={home} />
      </section>
    </div>
  );
}
