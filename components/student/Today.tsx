import Link from 'next/link';
import {Card, LinkButton, Progress as Bar, Stat} from '../ui';
import type {Overview, Progress} from '../../lib/traps';
import {formatDay, plural} from './format';

/**
 * Today: the daily practice set first, then the baseline or recheck when one is due,
 * then mock-test traps as a side feature that feeds the same queue.
 */
export default function Today({overview, progress}: {overview: Overview; progress: Progress}) {
  const done = Math.min(progress.dailyDoneToday, progress.dailySize);
  const finished = done >= progress.dailySize;
  const today = new Date().toISOString().slice(0, 10);
  const recheckOpen = progress.recheckOpensOn !== null && !progress.recheck?.finishedAt && progress.recheckOpensOn <= today;
  const open = overview.concepts.filter((c) => c.clearedAt === null);
  const studyable = open.filter((c) => c.studyable).length;
  const latestGt = [...overview.gts].sort((a, b) => b.takenOn.localeCompare(a.takenOn))[0] ?? null;

  return (
    <div className="student-stack">
      <h1 className="student-h1">Today</h1>

      {!progress.baseline?.finishedAt ? (
        <Card as="section" aria-labelledby="baseline" className="student-hero">
          <h2 id="baseline" className="ui-heading">
            {progress.baseline ? 'Finish your baseline check' : 'Start with a 20-question baseline'}
          </h2>
          <p className="ui-small student-muted">
            One question from each subject first, so Recall knows where to start. About 15 minutes.
          </p>
          <LinkButton href="/diagnostic" size="lg" className="student-cta">
            {progress.baseline ? `Continue (${progress.baseline.answered}/${progress.baseline.total})` : 'Take the baseline'}
          </LinkButton>
        </Card>
      ) : null}

      {recheckOpen ? (
        <Card as="section" aria-labelledby="recheck" className="student-hero">
          <h2 id="recheck" className="ui-heading">Your day-30 recheck is open</h2>
          <p className="ui-small student-muted">Your baseline questions again, to see what stuck.</p>
          <LinkButton href="/recheck" size="lg" className="student-cta">Take the recheck</LinkButton>
        </Card>
      ) : null}

      <Card as="section" aria-labelledby="daily" className="student-hero">
        <h2 id="daily" className="ui-heading">{finished ? 'Today’s practice is done' : 'Today’s practice'}</h2>
        <Bar label="Today’s questions done" value={done} max={progress.dailySize} />
        <p className="ui-small student-muted">
          {finished
            ? 'Missed questions come back tomorrow; the ones you knew come back later.'
            : done > 0
              ? `${done} of ${progress.dailySize} done.`
              : progress.dueToday > 0
                ? `${plural(progress.dueToday, 'review', 'reviews')} due, then new questions. About 10 minutes.`
                : `${progress.dailySize} questions, weakest subjects first. About 10 minutes.`}
        </p>
        {finished ? (
          <LinkButton href="/hunt" size="lg" variant="secondary" className="student-cta">Practise a subject</LinkButton>
        ) : (
          <LinkButton href="/practice" size="lg" variant={progress.baseline?.finishedAt ? 'primary' : 'secondary'} className="student-cta">
            {done > 0 ? 'Continue practice' : 'Start practice'}
          </LinkButton>
        )}
      </Card>

      {progress.answered > 0 ? (
        <>
          <div className="student-stats">
            <Stat label="Streak" value={plural(progress.streak, 'day', 'days')} />
            <Stat label="Answered today" value={progress.answeredToday} />
          </div>
          <p className="ui-small"><Link href="/progress">See your progress by subject</Link></p>
        </>
      ) : null}

      <section className="student-section" aria-labelledby="mock-tests">
        <h2 id="mock-tests" className="ui-heading">Mock tests</h2>
        <p className="ui-small student-muted">
          After a Grand Test, log the questions you got wrong without flagging them. Those concepts move to the front of
          your practice.
        </p>
        {studyable > 0 ? (
          <LinkButton href="/study" size="lg" variant="secondary" className="student-cta">
            Review your trap cards ({studyable})
          </LinkButton>
        ) : null}
        <div className="student-actions-row">
          <LinkButton href="/log" variant="secondary" size="lg" className="student-cta">Log a mock test</LinkButton>
          {latestGt ? (
            <Link href={`/receipt/${latestGt.gtId}`} className="ui-small">
              Last: {latestGt.name}, {formatDay(latestGt.takenOn)} ({plural(latestGt.traps, 'trap', 'traps')})
            </Link>
          ) : null}
        </div>
      </section>
    </div>
  );
}
