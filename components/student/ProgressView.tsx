import Link from 'next/link';
import {ChevronRight} from 'lucide-react';
import {LinkButton} from '../ui';
import {CountdownLinkMeta, CountdownPlanner} from './CountdownPlanner';
import {ProgressTabs} from './ProgressTabs';
import type {ActivityDay, ConceptRow, DiagnosticComparison, DiagnosticResult, Home, MissReason, Progress, SubjectReadinessRow, SubjectScore} from '../../lib/traps';
import {missReasonHref, subjectPracticeHref} from '../../lib/bank-links';
import {formatDay, formatOpensAt} from './format';
import {PairedRecall} from './PairedRecall';
import {CalibrationCoach} from './CalibrationCoach';
import {EditorialArrow} from '../svg/Charts';
import {simulateNegativeMarking} from '../../lib/calibration';
import {MissReasonGlyph} from '../svg/ExamPrimitives';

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
  baseline: DiagnosticResult | null;
  recheck: DiagnosticResult | null;
  comparison: DiagnosticComparison | null;
  opensAt: string | null;
  open: boolean;
}) {
  if (!baseline || !baseline.finishedAt) {
    return (
      <section className="ms2-card ms2-scores" aria-labelledby="baseline-h">
        <h2 id="baseline-h" className="ms2-h2">Baseline check</h2>
        <p className="ms2-meta">
          {baseline
            ? `${baseline.answered} of ${baseline.total} answered.`
            : 'Up to 20 questions across available subjects to start your practice plan.'}
        </p>
        <LinkButton href="/diagnostic" size="lg" className="ms2-cta">
          {baseline ? 'Finish the baseline check' : 'Take the baseline check'}
        </LinkButton>
      </section>
    );
  }
  const done = recheck?.finishedAt ? recheck : null;
  return (
    <section className="ms2-card ms2-scores" aria-labelledby="baseline-h">
      <h2 id="baseline-h" className="ms2-h2">Baseline and day-30 recheck</h2>
      <div className="msheet-pair">
        <div className="msheet-score">
          <span className="msheet-score__label">Baseline</span>
          <span className="msheet-score__value">{baseline.correct}<small>/{baseline.answered}</small></span>
          <span className="ms2-meta">{formatDay(baseline.finishedAt.slice(0, 10))}</span>
        </div>
        <span className="msheet-arrow" aria-hidden="true"><EditorialArrow width={22} height={12} /></span>
        <div className="msheet-score">
          <span className="msheet-score__label">Recheck</span>
          {done ? (
            <>
              <span className="msheet-score__value">{done.answered > 0 ? <>{done.correct}<small>/{done.answered}</small></> : '–'}</span>
              <span className="ms2-meta">{formatDay(done.finishedAt!.slice(0, 10))}</span>
            </>
          ) : (
            <>
              <span className="msheet-score__value msheet-score__value--blank">–</span>
              <span className="ms2-meta">{opensAt ? (open ? 'open now' : `opens at ${formatOpensAt(opensAt)}`) : ''}</span>
            </>
          )}
        </div>
      </div>
      {done
        ? <PairedRecall comparison={comparison} />
        : <p className="ms2-meta">After 30 days, recheck the exact baseline versions that are still available.</p>}
      {open ? <LinkButton href="/recheck" size="lg" className="ms2-cta">Take the recheck</LinkButton> : null}
    </section>
  );
}

function SubjectRows({rows, home}: {rows: SubjectScore[]; home: Home}) {
  const due = new Map(home.register.map((r) => [r.subject, r.slipping]));
  const sorted = [...rows].sort((a, b) => a.correct / a.answered - b.correct / b.answered || a.subject.localeCompare(b.subject));
  return (
    <ul className="ms2-subjects" aria-label="By subject, weakest first">
      {sorted.map((s) => {
        const p = pctN(s.correct, s.answered) ?? 0;
        const d = due.get(s.subject) ?? 0;
        const isLow = p < 50;
        const href = subjectPracticeHref(s.subject, {hasWrong: s.correct < s.answered, hasDue: d > 0});
        return (
          <li key={s.subject} className="ms2-subj-row">
            <Link
              href={href}
              className="ms2-subj-row__link"
            >
              <span className="ms2-subj-row__name">{s.subject}</span>
              <span className="ms2-subj-row__frac ms2-meta ui-num">{s.correct}/{s.answered}</span>
              <span className="ms2-subj-row__pct ui-num" data-low={isLow ? 'true' : 'false'}>
                {p}%
              </span>
              <span className="ms2-subj-row__bar" aria-hidden="true">
                <span className="ms2-subj-row__fill" style={{width: `${p}%`}} />
              </span>
              <span className="ms2-subj-row__cta" aria-hidden="true">Practise</span>
              <span className="ms2-subj-row__due ui-num" data-empty={d === 0 ? 'true' : undefined}>
                {d > 0 ? `${d} due` : '–'}
              </span>
              <ChevronRight size={16} className="ms2-chev" aria-hidden="true" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Reasons({home}: {home: Home}) {
  const max = Math.max(1, ...REASONS.map((r) => home.missReasons[r.key] ?? 0));
  return (
    <ul className="ms2-reasons" aria-label="Why you missed">
      {REASONS.map((r) => {
        const n = home.missReasons[r.key] ?? 0;
        const pctW = (n * 100) / max;
        const muted = n === 0;
        const isMixedUp = r.key === 'mixed_up';
        const content = (
          <>
            <span className="ms2-reason-row__icon" aria-hidden="true">
              <MissReasonGlyph reason={r.key} size={16} />
            </span>
            <span className="ms2-reason-row__text">
              <span className="ms2-reason-row__label">{r.label}</span>
              {!muted && isMixedUp ? (
                <span className="ms2-reason-row__sub">Browse look-alikes</span>
              ) : null}
            </span>
            <span className="ms2-reason-row__track" aria-hidden="true">
              <span className="ms2-reason-row__fill" style={{width: `${pctW.toFixed(1)}%`}} />
            </span>
            <span className="ms2-reason-row__count ui-num">{n}</span>
            {!muted ? (
              <ChevronRight size={16} className="ms2-chev" aria-hidden="true" />
            ) : (
              <span className="ms2-chev-spacer" aria-hidden="true" />
            )}
          </>
        );
        return (
          <li key={r.key} className="ms2-reason-row" data-muted={muted ? 'true' : undefined}>
            {muted ? (
              <div className="ms2-reason-row__inner">{content}</div>
            ) : (
              <Link
                href={missReasonHref(r.key)}
                className="ms2-reason-row__link"
              >
                {content}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function marksText(n: number): string {
  const shown = Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  return `${shown} ${n === 1 ? 'mark' : 'marks'}`;
}

export function ProgressView({
  progress,
  home,
  exam = 'neetpg',
  activityDays = null,
  readiness = null,
  contrastCount = 0,
  concepts = [],
}: {
  progress: Progress;
  home: Home;
  exam?: 'neetpg' | 'inicet';
  activityDays?: ActivityDay[] | null;
  readiness?: SubjectReadinessRow[] | null;
  contrastCount?: number;
  concepts?: ConceptRow[];
}) {
  const correct = progress.subjects.reduce((n, s) => n + s.correct, 0);
  const total = pctN(correct, progress.answered);
  const blindCount = home.blindSpots.count;
  // Same negative-marking rules CalibrationCoach uses: NEET PG -1, INI-CET -1/3 per wrong answer.
  const marksLost = simulateNegativeMarking(blindCount, exam === 'inicet' ? 'ini-cet' : 'neet-pg').marksLostVsSkip;

  const subjectsBlock = (
    <section className="ms2-section" aria-labelledby="subjects-h">
      <div className="ms2-section__head">
        <h2 id="subjects-h" className="ms2-h2">By subject</h2>
        <span className="ms2-meta">weakest first</span>
      </div>
      {progress.subjects.length > 0 ? (
        <SubjectRows rows={progress.subjects} home={home} />
      ) : (
        <p className="ms2-meta">Answer some questions and your subjects show up here, weakest first.</p>
      )}
    </section>
  );

  return (
    <div className="ms2">
      <div className="ms2-grid">
        <div className="ms2-col ms2-col--primary">
          <header className="ms2-header">
            <h1 className="ms2-h1">Mark sheet</h1>
            <p className="ms2-meta">
              {progress.answered > 0
                ? `${progress.answered.toLocaleString('en-IN')} answered`
                : 'Answer some questions and your marks show up here.'}
            </p>
          </header>

          <div className="ms2-tiles">
            <div className="ms2-tile" aria-label={total === null ? 'No total yet' : `${total}% right overall`}>
              <div className="ms2-tile__oval">
                <svg width="64" height="38" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true" className="ms2-tile__svg">
                  <path
                    d="M62 6C38 2 8 10 5 30c-3 19 26 27 52 25 26-2 40-12 38-27C93 14 74 6 50 7"
                    fill="none"
                    stroke="var(--ink-blue)"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                <span className="ms2-tile__hand ui-num">{total === null ? '–' : `${total}%`}</span>
              </div>
              <p className="ms2-tile__label">right overall</p>
            </div>

            {blindCount > 0 ? (
              <Link
                href="/blind"
                className="ms2-tile ms2-tile--interactive"
              >
                <ChevronRight size={15} className="ms2-tile__chev" aria-hidden="true" />
                <p className="ms2-tile__num ms2-tile__num--trap ui-num">{blindCount}</p>
                <p className="ms2-tile__label">sure, and wrong</p>
                <span className="ms2-tile__action">Redo misses</span>
              </Link>
            ) : (
              <div className="ms2-tile">
                <p className="ms2-tile__num ms2-tile__num--trap ui-num">{blindCount}</p>
                <p className="ms2-tile__label">sure, and wrong</p>
              </div>
            )}

            {progress.dueToday > 0 ? (
              <Link
                href="/practice"
                className="ms2-tile ms2-tile--interactive"
              >
                <ChevronRight size={15} className="ms2-tile__chev" aria-hidden="true" />
                <p className="ms2-tile__num ui-num">{progress.dueToday}</p>
                <p className="ms2-tile__label">due today</p>
                <span className="ms2-tile__action">Start due set</span>
              </Link>
            ) : (
              <div className="ms2-tile">
                <p className="ms2-tile__num ui-num">{progress.dueToday}</p>
                <p className="ms2-tile__label">due today</p>
              </div>
            )}
          </div>

          {marksLost > 0 ? (
            <p className="ms2-meta ms2-cost">
              Sure-and-wrong answers cost you <strong className="ms2-cost__num">{marksText(marksLost)}</strong> against skipping them.
            </p>
          ) : null}

          <ProgressTabs
            subjectsSlot={subjectsBlock}
            readiness={readiness}
            activityDays={activityDays}
            today={home.today}
          />
        </div>

        <div className="ms2-col ms2-col--secondary">
          <section className="ms2-section" aria-labelledby="reasons-h">
            <h2 id="reasons-h" className="ms2-h2">Why you missed</h2>
            <Reasons home={home} />
          </section>

          <div className="ms2-links">
            <a href="#coach" className="ms2-link-row">
              <span className="ms2-link-row__title">Sure-but-wrong coach</span>
              <span className="ms2-meta">{blindCount} open</span>
              <ChevronRight size={18} className="ms2-chev" aria-hidden="true" />
            </a>
            {home.register.some((r) => r.total > 0) ? (
              <a href="#planner" className="ms2-link-row">
                <span className="ms2-link-row__title">Exam countdown</span>
                <CountdownLinkMeta today={home.today} />
                <ChevronRight size={18} className="ms2-chev" aria-hidden="true" />
              </a>
            ) : null}
            <Link href="/contrast" className="ms2-link-row">
              <span className="ms2-link-row__title">Look-alike comparisons</span>
              <span className="ms2-meta">
                {contrastCount > 0 ? `${contrastCount} ${contrastCount === 1 ? 'pair' : 'pairs'}` : 'Browse'}
              </span>
              <ChevronRight size={18} className="ms2-chev" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>

      <div className="ms2-details">
        <Scores
          baseline={progress.baseline}
          recheck={progress.recheck}
          comparison={progress.comparison}
          opensAt={progress.recheckOpensAt}
          open={progress.recheckOpen}
        />

        <section className="ms2-card ms2-retention" aria-label="Retention">
          <div className="ms2-retention__row">
            <span className="ms2-retention__pct ui-num">
              {pct(progress.retention.correct, progress.retention.answered)}
            </span>
            <p className="ms2-meta">
              <strong className="ms2-retention__title">Same-version answers after a week.</strong>{' '}
              {progress.retention.answered > 0
                ? `${progress.retention.correct} of ${progress.retention.answered} questions answered again 7 or more days later were right.`
                : 'Answer the same question version again after a week to see how you did.'}
            </p>
          </div>
        </section>

        <section id="coach" className="ms2-section" aria-labelledby="calibration-h">
          <h2 id="calibration-h" className="ms2-h2">Sure-but-wrong coach</h2>
          <CalibrationCoach
            subjects={progress.subjects}
            blindSpots={home.blindSpots}
            totalAnswered={progress.answered}
            concepts={concepts}
          />
        </section>

        {home.register.some((r) => r.total > 0) ? (
          <div id="planner" className="ms2-section">
            <CountdownPlanner today={home.today} register={home.register} dueNow={home.dueNow} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
