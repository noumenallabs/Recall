import {ChevronRight, Download} from 'lucide-react';
import {LinkButton} from '../ui/Button';
import {CountdownLinkMeta, CountdownPlanner} from './CountdownPlanner';
import {ProgressTabs} from './ProgressTabs';
import type {ActivityDay, ConceptRow, DiagnosticComparison, DiagnosticResult, Home, MissReason, Progress, ProgressPacing, RecentMockRow, SubjectPacingRow, SubjectReadinessRow, SubjectScore} from '../../lib/traps';
import {
  buildMockTrendPoints,
  computeStandingDelta,
  displayPercentile,
  formatOrdinalPercentile,
  formatScoreShort,
  hasLiveCohort,
  mockProfileLabel,
} from '../../lib/mock-standing';
import {getTargetSeconds} from '../../lib/pacing';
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
        : <p className="ms2-meta">After 30 days, retake the matching active baseline questions.</p>}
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
        return (
          <li key={s.subject} className="ms2-subj-row">
            <span className="ms2-subj-row__name">{s.subject}</span>
            <span className="ms2-subj-row__frac ms2-meta ui-num">{s.correct}/{s.answered}</span>
            <span className="ms2-subj-row__pct ui-num" data-low={isLow ? 'true' : 'false'}>
              {p}%
            </span>
            <span className="ms2-subj-row__bar" role="img" aria-label={`${s.subject} ${p}% right`}>
              <span className="ms2-subj-row__fill" data-low={isLow ? 'true' : 'false'} style={{width: `${p}%`}} />
            </span>
            <span className="ms2-subj-row__due ui-num" data-empty={d === 0 ? 'true' : undefined}>
              {d > 0 ? `${d} due` : '–'}
            </span>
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
        return (
          <li key={r.key} className="ms2-reason-row" data-muted={muted ? 'true' : undefined}>
            <span className="ms2-reason-row__icon" aria-hidden="true">
              <MissReasonGlyph reason={r.key} size={16} />
            </span>
            <span className="ms2-reason-row__label">{r.label}</span>
            <span className="ms2-reason-row__track" aria-hidden="true">
              <span className="ms2-reason-row__fill" style={{width: `${pctW.toFixed(1)}%`}} />
            </span>
            <span className="ms2-reason-row__count ui-num">{n}</span>
          </li>
        );
      })}
    </ul>
  );
}

function PaceBySubject({rows, targetSec}: {rows: SubjectPacingRow[]; targetSec: number}) {
  const sorted = [...rows].sort((a, b) => b.avgSec - a.avgSec || a.subject.localeCompare(b.subject));
  const maxScale = Math.max(100, Math.ceil(Math.max(targetSec, ...sorted.map((r) => r.avgSec)) / 10) * 10);
  const targetX = Math.max(4, Math.min(96, (targetSec / maxScale) * 100));

  return (
    <ul className="ms2-pace-list" aria-label="Pace by subject, slowest first">
      {sorted.map((row) => {
        const rounded = Math.round(row.avgSec);
        const isOver = row.avgSec > targetSec;
        const fillW = Math.max(2, Math.min(100, (row.avgSec / maxScale) * 100));
        const statusParts: string[] = [];
        if (row.overtimeCount > 0) statusParts.push(`${row.overtimeCount} overtime`);
        if (row.rushedWrongCount > 0) statusParts.push(`${row.rushedWrongCount} rushed wrong`);
        const statusText = statusParts.length > 0 ? statusParts.join(' · ') : isOver ? 'Over target' : 'On pace';
        return (
          <li key={row.subject} className="ms2-pace-row">
            <span className="ms2-pace-row__name">{row.subject}</span>
            <span className="ms2-pace-row__avg ui-num">{rounded}s avg</span>
            <span className="ms2-pace-row__bar">
              <svg
                width="100%"
                height="14"
                viewBox="0 0 100 14"
                preserveAspectRatio="none"
                role="img"
                aria-label={`${row.subject}: ${rounded} seconds average against ${targetSec} second target, ${isOver ? 'over target' : 'on pace'}`}
                className="ms2-pace-row__svg"
              >
                <rect x="0" y="4" width="100" height="6" rx="3" className="ms2-pace-track" />
                <rect
                  x="0"
                  y="4"
                  width={fillW}
                  height="6"
                  rx="3"
                  className={isOver ? 'ms2-pace-fill ms2-pace-fill--over' : 'ms2-pace-fill'}
                />
                <line x1={targetX} y1="0" x2={targetX} y2="14" className="ms2-pace-tick" />
              </svg>
            </span>
            <span className="ms2-pace-row__meta ui-num" data-over={isOver ? 'true' : 'false'}>
              {statusText}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function WhereTimeGoes({pacing, targetSec}: {pacing: ProgressPacing | null | undefined; targetSec: number}) {
  if (!pacing || pacing.measuredCount === 0) {
    return (
      <section className="ms2-card ms2-time-card" aria-labelledby="where-time-h">
        <div className="ms2-time-card__head">
          <h2 id="where-time-h" className="ms2-h2">Where time goes</h2>
        </div>
        <p className="ms2-meta ms2-time-card__empty">
          No timed answers yet. Timing starts automatically on your next practice set or timed mock.
        </p>
      </section>
    );
  }

  const rows = [
    {
      key: 'rushed',
      title: 'Rushed (<20s)',
      count: pacing.buckets.rushed.count,
      wrong: pacing.buckets.rushed.wrong,
      acc: pctN(pacing.buckets.rushed.correct, pacing.buckets.rushed.count),
      tone: 'trap' as const,
      sub:
        pacing.buckets.rushed.wrong > 0
          ? `${pacing.buckets.rushed.count} questions · ${pacing.buckets.rushed.wrong} wrong`
          : `${pacing.buckets.rushed.count} ${pacing.buckets.rushed.count === 1 ? 'question' : 'questions'}`,
    },
    {
      key: 'onPace',
      title: `On pace (20–${targetSec}s)`,
      count: pacing.buckets.onPace.count,
      wrong: pacing.buckets.onPace.wrong,
      acc: pctN(pacing.buckets.onPace.correct, pacing.buckets.onPace.count),
      tone: 'ok' as const,
      sub: `${pacing.buckets.onPace.count} ${pacing.buckets.onPace.count === 1 ? 'question' : 'questions'}`,
    },
    {
      key: 'overtime',
      title: `Overtime (>${targetSec}s)`,
      count: pacing.buckets.overtime.count,
      wrong: pacing.buckets.overtime.wrong,
      acc: pctN(pacing.buckets.overtime.correct, pacing.buckets.overtime.count),
      tone: 'trap' as const,
      sub: `${pacing.buckets.overtime.count} ${pacing.buckets.overtime.count === 1 ? 'question' : 'questions'}`,
    },
  ];

  return (
    <section className="ms2-card ms2-time-card" aria-labelledby="where-time-h">
      <div className="ms2-time-card__head">
        <h2 id="where-time-h" className="ms2-h2">Where time goes</h2>
      </div>
      <ul className="ms2-time-rows">
        {rows.map((r) => (
          <li key={r.key} className="ms2-time-row">
            <div className="ms2-time-row__main">
              <span className="ms2-time-row__title">{r.title}</span>
              <span className="ms2-meta ui-num">{r.sub}</span>
            </div>
            <span
              className="ms2-time-row__acc ui-num"
              data-tone={r.acc === null ? 'muted' : r.tone}
            >
              {r.acc === null ? '–' : `${r.acc}% accuracy`}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function marksText(n: number): string {
  const shown = Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  return `${shown} ${n === 1 ? 'mark' : 'marks'}`;
}

function MockStandingCard({recentMocks}: {recentMocks: ReadonlyArray<RecentMockRow>}) {
  if (recentMocks.length === 0) return null;
  const points = buildMockTrendPoints(recentMocks, 6);
  const latestPoint = points[points.length - 1];
  const prevPoint = points.length >= 2 ? points[points.length - 2] : null;
  const latest = recentMocks.find((m) => m.sessionId === latestPoint.sessionId) ?? recentMocks[0];
  const standing = latest.standing ?? null;
  const liveCohort = hasLiveCohort(standing);
  const pctile = displayPercentile(standing);
  const delta = computeStandingDelta(latestPoint, prevPoint);

  return (
    <section className="ms2-card ms2-mock-standing" aria-labelledby="mock-standing-ms-h">
      <div className="ms2-section__head">
        <h2 id="mock-standing-ms-h" className="ms2-h2">Mock standing</h2>
        <span className="ms2-meta ui-num">
          {mockProfileLabel(latest.profileId)} · {formatDay(latest.submittedAt.slice(0, 10))}
        </span>
      </div>

      <div className="ms2-mock-standing__row">
        <div className="ms2-mock-standing__primary">
          <span className="ms2-mock-standing__pct ui-num">
            {pctile !== null ? formatOrdinalPercentile(pctile) : `${formatScoreShort(latestPoint.normalizedPct)}%`}
          </span>
          <span className="ms2-meta">
            {liveCohort
              ? `Live cohort (N = ${standing.cohortSize.toLocaleString('en-US')})`
              : 'Normalized score'}
          </span>
        </div>

        <div className="ms2-mock-standing__detail">
          <p className="ms2-mock-standing__rank ui-num">
            {formatScoreShort(latest.score)} / {formatScoreShort(latest.maxScore)}
            {delta ? (
              <>
                {' · '}
                <span
                  className="mp-trend__delta"
                  data-tone={delta.neutral ? 'neutral' : delta.positive ? 'positive' : 'negative'}
                >
                  {delta.label}
                </span>
              </>
            ) : null}
          </p>
          {liveCohort ? (
            <p className="ms2-meta ui-num">
              Cohort median {formatScoreShort(standing.cohortMedianScore)} · Top 10% {formatScoreShort(standing.cohortTop10Score)}
            </p>
          ) : (
            <p className="ms2-meta">
              {standing?.isFullLength
                ? 'Live Recall cohort percentile unlocks at 50 submissions.'
                : 'Full-length mocks unlock live cohort percentile.'}
            </p>
          )}
        </div>
      </div>

      <LinkButton href="/mock" variant="secondary" className="ms2-cta">
        View mock trend
      </LinkButton>
    </section>
  );
}

export function ProgressView({
  progress,
  home,
  exam = 'neetpg',
  showMarks = true,
  examDate = null,
  dailyMinutes = 60,
  missedDays = 0,
  dailyNewCap = null,
  dailyReviewCap = null,
  activityDays = null,
  readiness = null,
  preview = false,
  concepts = [],
  recentMocks = [],
}: {
  progress: Progress;
  home: Home;
  exam?: 'neetpg' | 'inicet';
  showMarks?: boolean;
  examDate?: string | null;
  dailyMinutes?: number;
  missedDays?: number;
  dailyNewCap?: number | null;
  dailyReviewCap?: number | null;
  activityDays?: ActivityDay[] | null;
  readiness?: SubjectReadinessRow[] | null;
  preview?: boolean;
  concepts?: ConceptRow[];
  recentMocks?: ReadonlyArray<RecentMockRow>;
}) {
  const correct = progress.subjects.reduce((n, s) => n + s.correct, 0);
  const total = pctN(correct, progress.answered);
  const blindCount = home.blindSpots.count;
  // Same negative-marking rules CalibrationCoach uses: NEET PG -1, INI-CET -1/3 per wrong answer.
  const marksLost = simulateNegativeMarking(blindCount, exam === 'inicet' ? 'ini-cet' : 'neet-pg').marksLostVsSkip;
  const pacing = progress.pacing ?? null;
  const targetSec = pacing?.targetSec ?? getTargetSeconds(exam);
  const examLabel = exam === 'inicet' ? 'INI-CET' : 'NEET-PG';
  const avgSec = pacing && pacing.measuredCount > 0 && pacing.avgSecPerQuestion !== null
    ? Math.round(pacing.avgSecPerQuestion)
    : null;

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

  const pacingBlock = (
    <section className="ms2-section" aria-labelledby="pace-h">
      <div className="ms2-section__head">
        <h2 id="pace-h" className="ms2-h2">Pace by subject</h2>
        <span className="ms2-meta">slowest first · mocks and practice</span>
      </div>
      {pacing && pacing.bySubject.length > 0 ? (
        <PaceBySubject rows={pacing.bySubject} targetSec={targetSec} />
      ) : (
        <p className="ms2-meta">Finish a practice set or timed mock to see your pace by subject.</p>
      )}
    </section>
  );

  return (
    <div className="ms2">
      <div className="ms2-grid">
        <div className="ms2-col ms2-col--primary">
          <header className="ms2-header">
            <div className="ms2-header__main">
              <h1 className="ms2-h1">Mark sheet</h1>
              <p className="ms2-meta ui-num">
                {progress.answered > 0
                  ? `${progress.answered.toLocaleString('en-IN')} answered · ${targetSec}s ${examLabel} target`
                  : 'Answer some questions and your marks show up here.'}
              </p>
            </div>
            <a
              href="/settings/export"
              download
              className="ms2-export"
              aria-label="Export my study history"
            >
              <Download size={16} aria-hidden="true" focusable="false" />
              <span>Export</span>
            </a>
          </header>

          <div className="ms2-tiles">
            <div className="ms2-tile">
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
                <span className="ms2-tile__hand ui-num">
                  {total === null ? (
                    <>
                      <span aria-hidden="true">–</span>
                      <span className="sr-only">No total yet</span>
                    </>
                  ) : (
                    `${total}%`
                  )}
                </span>
              </div>
              <p className="ms2-tile__label">right overall</p>
            </div>

            <div className="ms2-tile">
              <p className="ms2-tile__num ms2-tile__num--trap ui-num">{blindCount}</p>
              <p className="ms2-tile__label">sure, and wrong</p>
            </div>

            <div className="ms2-tile">
              <p className="ms2-tile__num ui-num">
                {avgSec === null ? (
                  <>
                    <span aria-hidden="true">–</span>
                    <span className="sr-only">No timing data yet</span>
                  </>
                ) : (
                  `${avgSec}s`
                )}
              </p>
              <p className="ms2-tile__label">avg per question</p>
            </div>
          </div>

          {showMarks && marksLost > 0 ? (
            <p className="ms2-meta ms2-cost">
              Sure-and-wrong answers cost you <strong className="ms2-cost__num">{marksText(marksLost)}</strong> against skipping them.
            </p>
          ) : null}

          <ProgressTabs
            subjectsSlot={subjectsBlock}
            pacingSlot={pacingBlock}
            readiness={readiness}
            activityDays={activityDays}
            today={home.today}
          />
        </div>

        <div className="ms2-col ms2-col--secondary">
          <WhereTimeGoes pacing={pacing} targetSec={targetSec} />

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
                <CountdownLinkMeta today={home.today} examDate={examDate} />
                <ChevronRight size={18} className="ms2-chev" aria-hidden="true" />
              </a>
            ) : null}
          </div>
        </div>
      </div>

      <div className="ms2-details">
        <MockStandingCard recentMocks={recentMocks} />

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
              <strong className="ms2-retention__title">7-day recall.</strong>{' '}
              {progress.retention.answered > 0
                ? `${progress.retention.correct} of ${progress.retention.answered} questions answered again 7 or more days later were right.`
                : 'Answer a question again after 7 days to see how well it stuck.'}
            </p>
          </div>
        </section>

        <section id="coach" className="ms2-section" aria-labelledby="calibration-h">
          <h2 id="calibration-h" className="ms2-h2">Sure-but-wrong coach</h2>
          <CalibrationCoach
            subjects={progress.subjects}
            blindSpots={home.blindSpots}
            totalAnswered={progress.answered}
            exam={exam}
            showMarks={showMarks}
            concepts={concepts}
          />
        </section>

        {home.register.some((r) => r.total > 0) ? (
          <div id="planner" className="ms2-section">
            <CountdownPlanner
              today={home.today}
              register={home.register}
              dueNow={home.dueNow}
              initialExam={exam}
              initialExamDate={examDate}
              initialDailyMinutes={dailyMinutes}
              missedDays={missedDays}
              dailyNewCap={dailyNewCap}
              dailyReviewCap={dailyReviewCap}
              preview={preview}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
