import Link from 'next/link';
import {LinkButton} from '../ui';
import type {Home, MissReason, Overview, Progress, RegisterRow} from '../../lib/traps';
import {formatDay, plural} from './format';
import {CountdownPlanner} from './CountdownPlanner';
import {MemoryMap} from './MemoryMap';
import {ActivityBars, ProgressRing, StreakDots} from '../svg/Charts';
import {BlueprintEmptyPreview} from '../svg/EditorialArt';
import {TrapUnderline, VerdictCheck, VerdictCross} from '../svg/ExamPrimitives';

/** Review schedule, today’s paper and the examiner’s notes. An unfinished baseline comes first. */
export default function Today({overview, progress, home}: {overview: Overview; progress: Progress; home: Home}) {
  const size = progress.dailySize;
  const paperDone = home.paper.length;
  const week = home.forecast.reduce((n, f) => n + f.count, 0);
  const recheckOpen = progress.recheckOpensOn !== null && !progress.recheck?.finishedAt && progress.recheckOpensOn <= home.today;
  const baselineDone = Boolean(progress.baseline?.finishedAt);
  const questionCount = home.register.reduce((n, row) => n + row.total, 0);
  const subjectCount = home.register.filter((row) => row.total > 0).length;
  const latestGt = [...overview.gts].sort((a, b) => b.takenOn.localeCompare(a.takenOn))[0] ?? null;

  let headline: string;
  let lede: string;
  if (!baselineDone) {
    headline = progress.baseline ? 'Pick up your baseline.' : 'Start with a short baseline.';
    lede = questionCount > 0
      ? `There ${questionCount === 1 ? 'is one released question' : `are ${questionCount.toLocaleString('en-IN')} released questions`} across ${plural(subjectCount, 'subject', 'subjects')}. Your baseline uses up to ${Math.min(questionCount, 20)}. Pause after any checked answer.`
      : 'There are no released questions yet. They’ll appear here after editorial review and release.';
  } else if (home.dueNow > 0) {
    headline = `${plural(home.dueNow, 'question is', 'questions are')} due for review.`;
    lede = 'These are questions you’ve answered before. They come first in today’s paper.';
  } else if (week > 0) {
    headline = `${plural(week, 'question is', 'questions are')} scheduled this week.`;
    lede = 'The schedule shows when to review each question next. You can keep practising today.';
  } else {
    headline = 'No reviews scheduled for the next 7 days.';
    lede = paperDone > 0
      ? 'You can keep going with new questions to cover more subjects.'
      : 'Answer today’s paper to start building your review schedule.';
  }

  const primary = !baselineDone
    ? questionCount > 0
      ? {href: '/diagnostic', label: progress.baseline
          ? `Resume baseline at question ${Math.min(progress.baseline.answered + 1, progress.baseline.total)}`
          : 'Start my baseline'}
      : {href: '/progress', label: 'See my mark sheet'}
    : home.dueNow > 0
      ? {href: '/practice', label: `Revise the ${home.dueNow} now`}
      : {href: '/practice', label: paperDone === 0 ? 'Start today’s paper' : paperDone < size ? 'Continue today’s paper' : 'Keep going'};
  const peak = Math.max(0, ...home.forecast.map((f) => f.count));
  const peakDay = home.forecast.find((f) => f.count === peak && peak > 0);

  const dailyGoalPct = Math.min(100, Math.round((paperDone / Math.max(1, size)) * 100));

  return (
    <div className="home">
      <section className="home-top" aria-labelledby="home-h1">
        <div className="home-lead">
          <div className="home-row">
            <p className="home-date">{longDay(home.today)}</p>
            <Link href="/settings" className="ui-small home-muted">Settings</Link>
          </div>
          <h1 id="home-h1" className="home-h1">{headline}</h1>
          <p className="home-lede">{lede}</p>
          {progress.answered > 0 ? (
            <div className="goal-ring-row" aria-label={`Daily target: ${paperDone} of ${size} questions answered today`}>
              <div className="goal-ring-cluster">
                <ProgressRing
                  value={paperDone}
                  max={Math.max(1, size)}
                  size={44}
                  tone={paperDone >= size ? 'ok' : 'blue'}
                  label={`Daily goal ${dailyGoalPct}% complete`}
                />
                <span className="goal-ring-row__pill">
                  Today: <strong>{paperDone}/{size}</strong> ({dailyGoalPct}%)
                </span>
              </div>
              {progress.streak > 0 ? (
                <div className="goal-ring-cluster">
                  <StreakDots
                    days={Array.from({length: 7}, (_, idx) => {
                      const fromEnd = 6 - idx;
                      return {
                        label: `Day ${idx + 1}`,
                        met: fromEnd < Math.min(7, progress.streak),
                        today: idx === 6,
                      };
                    })}
                  />
                  <span className="goal-ring-row__meta">{plural(progress.streak, 'active day', 'active days')}</span>
                </div>
              ) : null}
            </div>
          ) : null}
          <div className="home-actions">
            <LinkButton href={primary.href} prefetch={primary.href === '/diagnostic' ? false : undefined} size="lg" className={home.dueNow > 0 && baselineDone ? 'home-btn-pen' : undefined}>
              {primary.label}
            </LinkButton>
            {baselineDone ? (
              <>
                <LinkButton href="/hunt" size="lg" variant="secondary">Practise a subject</LinkButton>
                <LinkButton href="/mock" size="lg" variant="secondary">Timed mock</LinkButton>
              </>
            ) : null}
          </div>
          {recheckOpen ? (
            <div className="home-callout">
              <h2 className="home-h3">Your day-30 recheck is open</h2>
              <p className="home-muted">Compare how you answered the same eligible baseline questions, 30 days later.</p>
              <LinkButton href="/recheck" prefetch={false} variant="secondary">Take the recheck</LinkButton>
            </div>
          ) : null}
          {week > 0 ? (
            <div className="home-paper">
              <div className="home-row">
                <h2 className="home-h3">Scheduled for the next 7 days</h2>
              </div>
              <ActivityBars
                days={home.forecast.map((f) => ({label: weekday(f.day), count: f.count, overflow: peakDay?.day === f.day && peak > size}))}
                goal={size}
                width={320}
                height={104}
                label={home.forecast.map((f) => `${weekday(f.day)}: ${f.count} scheduled`).join(', ')}
              />
              <div style={{display: 'grid', gridTemplateColumns: `repeat(${home.forecast.length}, 1fr)`, textAlign: 'center', marginTop: 4}} aria-hidden="true">
                {home.forecast.map((f) => (
                  <span key={f.day} className="forecast__label">{weekday(f.day)} · {f.count}</span>
                ))}
              </div>
              {peakDay && peak > 1 ? (
                <p className="home-hand" style={{fontSize: 21, marginTop: 8}}>
                  {peak} scheduled for {weekday(peakDay.day, true)}.
                </p>
              ) : null}
            </div>
          ) : progress.answered === 0 && questionCount > 0 ? (
            <div className="home-paper">
              <h2 className="home-h3">Your 7-day forecast &amp; question map</h2>
              <div style={{margin: '10px 0'}}>
                <BlueprintEmptyPreview />
              </div>
              <p className="home-muted">
                Once you check your first few answers, Recall maps all {plural(subjectCount, 'subject', 'subjects')} and predicts which concepts are due to slip in the next 7 days.
              </p>
            </div>
          ) : null}
        </div>
        {progress.answered > 0 && questionCount > 0 ? <Register rows={home.register} /> : null}
      </section>

      <section className="home-mid">
        <div className="home-lead">
          <div className="home-row">
            <h2 className="home-h2">Today’s paper</h2>
            <span className="home-muted">
              {paperDone} answered{paperDone >= size ? '; no limit, keep going' : ` of ${size}`}
            </span>
          </div>
          {paperDone > 0 ? <Sheet paper={home.paper} size={size} /> : null}
          {questionCount === 0 ? <p className="home-muted">No questions have been released.</p> :
            <div className="home-actions">
              <LinkButton href="/practice" variant="secondary">
                {paperDone === 0 ? 'Start today’s paper' : paperDone < size ? `Continue at question ${paperDone + 1}` : 'Next questions'}
              </LinkButton>
            </div>}
        </div>
        <Notes home={home} progress={progress} latestGt={latestGt} studyable={overview.concepts.filter((c) => c.clearedAt === null && c.studyable).length} />
      </section>

      {questionCount > 0 ? (
        <section className="student-stack" aria-label="Countdown planner and memory map">
          <CountdownPlanner today={home.today} register={home.register} />
          {progress.answered > 0 ? <MemoryMap rows={home.register} /> : null}
        </section>
      ) : null}
    </div>
  );
}

const SHORT_SUBJECT: Record<string, string> = {
  'Community Medicine': 'Community Med',
  'Obstetrics & Gynaecology': 'OBG',
  'Obstetrics and Gynaecology': 'OBG',
  'Otorhinolaryngology': 'ENT',
  'Forensic Medicine': 'Forensic Med',
  'General Medicine': 'Medicine',
  'General Surgery': 'Surgery',
};

function Register({rows}: {rows: RegisterRow[]}) {
  const biggest = Math.max(1, ...rows.map((r) => r.total));
  const per = Math.max(1, Math.ceil(biggest / 40));
  const cells = (n: number) => (n === 0 ? 0 : Math.max(1, Math.round(n / per)));
  const total = rows.reduce((n, r) => n + r.total, 0);
  return (
    <section className="home-paper" aria-labelledby="register-h">
      <div className="home-row" style={{marginBottom: 10}}>
        <h2 id="register-h" className="home-h2">Your question map, {total.toLocaleString('en-IN')}</h2>
        <div className="legend" aria-hidden="true">
          <span><i className="register__cell" data-s="solid" />Solid (remembered well)</span>
          <span><i className="register__cell" data-s="holding" />Holding</span>
          <span><i className="register__cell" data-s="slipping" />Due within 7 days</span>
          <span><i className="register__cell" data-s="unseen" />Not seen</span>
        </div>
      </div>
      <div className="register">
        {rows.map((r) => {
          const counts = {slipping: cells(r.slipping), solid: cells(r.solid), holding: cells(r.holding), unseen: cells(r.unseen)};
          const totalCells = counts.slipping + counts.solid + counts.holding + counts.unseen;
          const pitch = 9;
          const cellSize = 6;
          const svgW = Math.max(totalCells * pitch, pitch);
          let cursor = 0;
          const buildPath = (n: number) => {
            let d = '';
            for (let i = 0; i < n; i++) {
              const x = cursor * pitch;
              d += `M${x} 3h${cellSize}v${cellSize}h-${cellSize}Z`;
              cursor += 1;
            }
            return d;
          };
          const dSlipping = buildPath(counts.slipping);
          const dSolid = buildPath(counts.solid);
          const dHolding = buildPath(counts.holding);
          const dUnseen = buildPath(counts.unseen);
          return (
            <div key={r.subject} className="register__row">
              <span className="register__name" title={r.subject}>{SHORT_SUBJECT[r.subject] ?? r.subject}</span>
              <svg
                width={svgW}
                height={12}
                viewBox={`0 0 ${svgW} 12`}
                role="img"
                aria-label={`${r.subject}: ${r.solid} solid, ${r.holding} holding, ${r.slipping} due within 7 days, ${r.unseen} not seen`}
                style={{maxWidth: '100%', height: 12, display: 'block'}}
              >
                {dSlipping ? <path d={dSlipping} fill="var(--pen)" /> : null}
                {dSolid ? <path d={dSolid} fill="var(--ok)" /> : null}
                {dHolding ? <path d={dHolding} fill="var(--ink-blue)" /> : null}
                {dUnseen ? <path d={dUnseen} fill="var(--line-strong)" /> : null}
              </svg>
              <span className="register__due">{r.slipping > 0 ? `${r.slipping} due` : ''}</span>
            </div>
          );
        })}
      </div>
      <p className="home-muted" style={{marginTop: 10}}>
        {per > 1 ? `One square is about ${per} questions. ` : ''}A circled square represents questions due for review within 7 days.
      </p>
    </section>
  );
}

const LETTERS = ['A', 'B', 'C', 'D', 'E'];

function Sheet({paper, size}: {paper: Home['paper']; size: number}) {
  const rows = Math.max(size, Math.min(paper.length + (paper.length % 2), 40));
  return (
    <div className="home-paper sheet" role="list" aria-label="Today’s answer sheet">
      {Array.from({length: rows}, (_, i) => {
        const a = paper[i];
        const n = a ? Math.min(a.options, LETTERS.length) : 4;
        // Both v1 answer sheets and exact-version multi-select receipts remain readable.
        const chosen = a && 'selectedIndices' in a && Array.isArray(a.selectedIndices) ? a.selectedIndices : a ? [a.chosen] : [];
        const keys = a && 'answerIndices' in a && Array.isArray(a.answerIndices) ? a.answerIndices : a && a.key !== null ? [a.key] : [];
        return (
          <div key={i} className="sheet__q" role="listitem" aria-label={a ? `Question ${i + 1}: ${a.correct ? 'right' : a.sure ? 'wrong, and you were sure' : 'wrong'}` : `Question ${i + 1}: not answered`}>
            <span className="sheet__n">{i + 1}</span>
            {Array.from({length: Math.max(4, n)}, (_, j) => (
              <i
                key={j}
                className="sheet__b"
                data-s={a && chosen.includes(j) ? 'done' : undefined}
                style={a && !a.correct && j < n && keys.includes(j) ? {boxShadow: '0 0 0 2px var(--surface), 0 0 0 4px var(--pen)'} : j >= n ? {visibility: 'hidden'} : undefined}
                title={LETTERS[j]}
              />
            ))}
            <span className="sheet__mark" aria-hidden="true" style={{display: 'inline-flex', alignItems: 'center', gap: 3}}>{a ? (a.correct ? <VerdictCheck size={14} /> : a.sure ? <><VerdictCross size={14} ringed /><span className="sheet__sure">sure!</span></> : <VerdictCross size={14} />) : ''}</span>
          </div>
        );
      })}
    </div>
  );
}

const REASON: Record<MissReason, string> = {didnt_know: 'didn’t know', mixed_up: 'mixed it up', misread: 'misread', trap: 'fell for a trap'};

function Notes({home, progress, latestGt, studyable}: {home: Home; progress: Progress; latestGt: Overview['gts'][number] | null; studyable: number}) {
  const reasons = Object.entries(home.missReasons) as [MissReason, number][];
  const top = reasons.sort((a, b) => b[1] - a[1])[0];
  const kept = progress.retention.answered > 0 ? Math.round((progress.retention.correct / progress.retention.answered) * 100) : null;
  const notes: {mark: string; tone?: 'blue'; hand: string; text: string; href: string; action: string}[] = [];
  if (home.blindSpots.count > 0) {
    const where = home.blindSpots.subjects.slice(0, 2).map((s) => s.subject).join(' and ');
    notes.push({mark: String(home.blindSpots.count), hand: 'You were sure, and wrong.', href: '/blind', action: `Redo the ${home.blindSpots.count}`,
      text: `${plural(home.blindSpots.count, 'answer', 'answers')} you were sure of${where ? `, mostly ${where}` : ''}. On exam day these cost negative marks.`});
  }
  if (top) {
    notes.push({mark: String(top[1]), hand: `Most misses: ${REASON[top[0]]}.`, href: '/progress', action: 'Open your mark sheet',
      text: 'From the reasons you gave after wrong answers in the last 30 days.'});
  }
  if (studyable > 0) {
    notes.push({mark: String(studyable), hand: studyable === 1 ? 'Trap card to read.' : 'Trap cards to read.', href: '/study', action: `Review your trap cards (${studyable})`,
      text: 'Short cards on concepts from your logged mistakes. Read one, then answer a question on it.'});
  }
  if (latestGt) {
    notes.push({mark: 'GT', hand: `${latestGt.name}: ${plural(latestGt.traps, 'mistake', 'mistakes')} logged.`, href: `/receipt/${latestGt.gtId}`, action: 'See what to fix',
      text: `Logged ${formatDay(latestGt.takenOn)}. Those concepts move to the front of your practice.`});
  }
  if (progress.recheck?.finishedAt && progress.baseline) {
    notes.push({mark: `${progress.recheck.correct}/${progress.recheck.total}`, tone: 'blue', hand: 'Day-30 recheck done.', href: '/progress', action: 'Compare with your baseline',
      text: 'Open your mark sheet for the comparison and any excluded questions.'});
  } else if (kept !== null && progress.retention.answered >= 5) {
    notes.push({mark: `${kept}%`, tone: 'blue', hand: 'Answered again after at least a week.', href: '/progress', action: 'Open your mark sheet',
      text: `${progress.retention.correct} of ${progress.retention.answered} questions answered again at least 7 days later were right.`});
  }
  return (
    <section className="home-lead" aria-labelledby="notes-h">
      <div>
        <h2 id="notes-h" className="home-h2" style={{marginBottom: 2}}>Examiner’s notes</h2>
        <TrapUnderline width={56} />
      </div>
      {notes.length === 0 ? (
        <p className="home-lede">Notes appear here as you answer: blind spots, the mistakes you repeat, and how much you keep.</p>
      ) : (
        <div className="notes">
          {notes.map((n) => (
            <div key={n.hand} className="note">
              <span className="note__mark" data-tone={n.tone}>{n.mark}</span>
              <div className="note__body">
                <span className="note__hand">{n.hand}</span>
                <span className="note__text">{n.text}</span>
                <Link href={n.href}>{n.action}</Link>
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="home-muted">
        Took a grand test? <Link href="/log">Log the questions you got wrong</Link> and Recall moves them to the front.
      </p>
    </section>
  );
}

function longDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC'});
}

function weekday(day: string, long = false): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', {weekday: long ? 'long' : 'short', timeZone: 'UTC'});
}
