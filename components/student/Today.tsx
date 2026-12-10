import Link from 'next/link';
import {LinkButton} from '../ui';
import type {Home, MissReason, Overview, Progress, RegisterRow} from '../../lib/traps';
import {formatDay, plural} from './format';

/**
 * Home, in the marked-script look: what is about to slip (the forecast and the concept
 * register), today's paper, and the examiner's notes. Baseline and recheck come first when due.
 */
export default function Today({overview, progress, home}: {overview: Overview; progress: Progress; home: Home}) {
  const size = progress.dailySize;
  const paperDone = home.paper.length;
  const week = home.forecast.reduce((n, f) => n + f.count, 0);
  const recheckOpen = progress.recheckOpensOn !== null && !progress.recheck?.finishedAt && progress.recheckOpensOn <= home.today;
  const baselineDone = Boolean(progress.baseline?.finishedAt);
  const latestGt = [...overview.gts].sort((a, b) => b.takenOn.localeCompare(a.takenOn))[0] ?? null;

  let headline: string;
  let lede: string;
  if (!baselineDone) {
    headline = progress.baseline ? 'Finish your baseline first.' : 'Start with a 20-question baseline.';
    lede = 'One question from each subject, so Recall knows where you stand. After that, every answer you give is marked, scheduled and tracked here.';
  } else if (home.dueNow > 0) {
    headline = `${plural(home.dueNow, 'question is', 'questions are')} due to slip today.`;
    lede = 'These are questions you have answered before and are about to forget. Revising them now keeps them; they come first in today’s paper.';
  } else if (week > 0) {
    headline = `In the next 7 days, ${plural(week, 'question', 'questions')} will start to slip.`;
    lede = 'Each one is due for revision on the day shown below. Keep up with today’s paper and they come back to you in time.';
  } else {
    headline = paperDone > 0 ? 'Nothing is slipping this week.' : 'Nothing is slipping yet.';
    lede = paperDone > 0
      ? 'Everything you have answered is holding. Keep going with new questions to cover more of the syllabus.'
      : 'Answer today’s paper and Recall starts tracking what you know and when you would forget it.';
  }

  const primary = !baselineDone
    ? {href: '/diagnostic', label: progress.baseline ? `Continue baseline (${progress.baseline.answered}/${progress.baseline.total})` : 'Take the baseline'}
    : home.dueNow > 0
      ? {href: '/practice', label: `Revise the ${home.dueNow} now`}
      : {href: '/practice', label: paperDone === 0 ? 'Start today’s paper' : paperDone < size ? 'Continue today’s paper' : 'Keep going'};
  const peak = Math.max(0, ...home.forecast.map((f) => f.count));
  const peakDay = home.forecast.find((f) => f.count === peak && peak > 0);

  return (
    <div className="home">
      <section className="home-top" aria-labelledby="home-h1">
        <div className="home-lead">
          <p className="home-date">
            {longDay(home.today)}
            {progress.streak > 0 ? `, ${plural(progress.streak, 'day', 'days')} in a row` : ''}
          </p>
          <h1 id="home-h1" className="home-h1">{headline}</h1>
          <p className="home-lede">{lede}</p>
          <div className="home-actions">
            <LinkButton href={primary.href} size="lg" className={home.dueNow > 0 && baselineDone ? 'home-btn-pen' : undefined}>
              {primary.label}
            </LinkButton>
            {baselineDone ? (
              <LinkButton href="/hunt" size="lg" variant="secondary">Practise a subject</LinkButton>
            ) : null}
          </div>
          {recheckOpen ? (
            <div className="home-callout">
              <h2 className="home-h3">Your day-30 recheck is open</h2>
              <p className="home-muted">Your baseline questions again, to see what stuck.</p>
              <LinkButton href="/recheck" variant="secondary">Take the recheck</LinkButton>
            </div>
          ) : null}
          <div className="home-paper home-ruled">
            <div className="home-row">
              <h2 className="home-h3">Due to slip, next 7 days</h2>
              <span className="home-muted">if you stop today</span>
            </div>
            <div className="forecast" role="img" aria-label={home.forecast.map((f) => `${weekday(f.day)} ${f.count}`).join(', ')}>
              {home.forecast.map((f) => (
                <div key={f.day} className="forecast__day" data-peak={peakDay?.day === f.day}>
                  <span className="forecast__n">{f.count}</span>
                  <i className="forecast__bar" style={{height: peak ? `${Math.round((f.count / peak) * 84)}px` : '2px'}} />
                  <span className="forecast__label">{weekday(f.day)}</span>
                </div>
              ))}
            </div>
            {peakDay && peak > 1 ? (
              <p className="home-hand" style={{fontSize: 21, marginTop: 8}}>
                {weekday(peakDay.day, true)} is the big one: {peak} at once.
              </p>
            ) : null}
          </div>
        </div>
        <Register rows={home.register} />
      </section>

      <section className="home-mid">
        <div className="home-lead">
          <div className="home-row">
            <h2 className="home-h2">Today’s paper</h2>
            <span className="home-muted">
              {paperDone} answered{paperDone >= size ? '; no limit, keep going' : ` of ${size}`}
            </span>
          </div>
          <Sheet paper={home.paper} size={size} />
          <div className="home-actions">
            <LinkButton href="/practice" variant="secondary">
              {paperDone === 0 ? 'Start today’s paper' : paperDone < size ? `Continue at question ${paperDone + 1}` : 'Next 20 questions'}
            </LinkButton>
          </div>
        </div>
        <Notes home={home} progress={progress} latestGt={latestGt} studyable={overview.concepts.filter((c) => c.clearedAt === null && c.studyable).length} />
      </section>
    </div>
  );
}

function Register({rows}: {rows: RegisterRow[]}) {
  const biggest = Math.max(1, ...rows.map((r) => r.total));
  const per = Math.max(1, Math.ceil(biggest / 40));
  const cells = (n: number) => (n === 0 ? 0 : Math.max(1, Math.round(n / per)));
  const total = rows.reduce((n, r) => n + r.total, 0);
  return (
    <section className="home-paper" aria-labelledby="register-h">
      <div className="home-row" style={{marginBottom: 10}}>
        <h2 id="register-h" className="home-h2">Your question register, {total.toLocaleString('en-IN')}</h2>
        <div className="legend" aria-hidden="true">
          <span><i className="register__cell" data-s="solid" />Solid</span>
          <span><i className="register__cell" data-s="holding" />Holding</span>
          <span><i className="register__cell" data-s="slipping" />Due to slip</span>
          <span><i className="register__cell" data-s="unseen" />Not seen</span>
        </div>
      </div>
      <div className="register">
        {rows.map((r) => (
          <div key={r.subject} className="register__row">
            <span className="register__name">{r.subject}</span>
            <span
              className="register__cells"
              role="img"
              aria-label={`${r.subject}: ${r.solid} solid, ${r.holding} holding, ${r.slipping} due to slip, ${r.unseen} not seen`}
            >
              {(['slipping', 'solid', 'holding', 'unseen'] as const).flatMap((s) =>
                Array.from({length: cells(r[s])}, (_, i) => <i key={`${s}${i}`} className="register__cell" data-s={s} />),
              )}
            </span>
            <span className="register__due">{r.slipping > 0 ? `${r.slipping} due` : ''}</span>
          </div>
        ))}
      </div>
      <p className="home-muted" style={{marginTop: 10}}>
        {per > 1 ? `One square is about ${per} questions. ` : ''}A square is circled a few days before you would start getting it wrong.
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
        const n = a ? Math.min(a.options, 5) : 4;
        return (
          <div key={i} className="sheet__q" role="listitem" aria-label={a ? `Question ${i + 1}: ${a.correct ? 'right' : a.sure ? 'wrong, and you were sure' : 'wrong'}` : `Question ${i + 1}: not answered`}>
            <span className="sheet__n">{i + 1}</span>
            {Array.from({length: 4}, (_, j) => (
              <i
                key={j}
                className="sheet__b"
                data-s={a && j === a.chosen ? 'done' : undefined}
                style={a && !a.correct && j === a.key ? {boxShadow: '0 0 0 2px var(--surface), 0 0 0 4px var(--pen)'} : j >= n ? {visibility: 'hidden'} : undefined}
                title={LETTERS[j]}
              />
            ))}
            <span className="sheet__mark" aria-hidden="true">{a ? (a.correct ? '✓' : a.sure ? <>✗<span className="sheet__sure">sure!</span></> : '✗') : ''}</span>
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
      text: `Your baseline was ${progress.baseline.correct} of ${progress.baseline.total}.`});
  } else if (kept !== null && progress.retention.answered >= 5) {
    notes.push({mark: `${kept}%`, tone: 'blue', hand: 'Kept after a week or more.', href: '/progress', action: 'Open your mark sheet',
      text: `${progress.retention.correct} of ${progress.retention.answered} questions answered again at least 7 days later were right.`});
  }
  return (
    <section className="home-lead" aria-labelledby="notes-h">
      <h2 id="notes-h" className="home-h2">Examiner’s notes</h2>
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
