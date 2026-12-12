import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {daily, dailyExtra, home, requireStudent} from '../../../lib/traps';
import {QuizFlow} from '../../../components/student/QuizFlow';
import {FocusHeader} from '../../../components/student/FocusHeader';
import {EmptyState, LinkButton} from '../../../components/ui';
import {formatDay, plural} from '../../../components/student/format';

export const metadata: Metadata = {title: 'Today’s paper'};

export const dynamic = 'force-dynamic';

/** Today's paper: the rest of today's set. Once it is done, more is offered only as extra practice. */
export default async function PracticePage({searchParams}: {searchParams: Promise<{extra?: string}>}) {
  await requireStudent();
  const extra = (await searchParams).extra === '1';
  const set = extra ? await dailyExtra() : await daily();
  if (!set) redirect('/');
  if (set.items.length === 0 && !extra && set.doneToday >= set.size) {
    const h = await home();
    const next = h?.forecast.find((f) => f.count > 0 && f.day > h.today) ?? null;
    return (
      <main className="student-main">
        <div className="student-stack focus-session">
          <FocusHeader label="Today’s paper" />
          <h1 className="student-h1">Today’s paper is done.</h1>
          <p>{plural(set.doneToday, 'question', 'questions')} checked today.</p>
          <p className="student-muted">
            {h && h.dueNow > 0 ? `${plural(h.dueNow, 'review is', 'reviews are')} still due; extra practice serves them first.` :
              next ? `Nothing is due now. Next review: ${plural(next.count, 'question', 'questions')} on ${formatDay(next.day)}.` :
              'Nothing is due now.'}
          </p>
          <div className="student-cta-group">
            <LinkButton href="/" size="lg" className="student-cta">Done for today</LinkButton>
            <LinkButton href="/practice?extra=1" variant="secondary" size="lg" className="student-cta">Extra practice</LinkButton>
          </div>
        </div>
      </main>
    );
  }
  if (set.items.length === 0 && (extra || set.doneToday === 0)) {
    return (
      <main className="student-main">
        <div className="student-stack focus-session">
          <FocusHeader label={extra ? 'Extra practice' : 'Today’s paper'} />
          <h1 className="student-h1">{extra ? 'Extra practice' : 'Today’s paper'}</h1>
          <EmptyState
            title="Nothing to practise right now."
            body="New questions appear once they pass review, and questions you’ve answered come back when they’re due."
            action={<LinkButton href="/" variant="secondary">Back to home</LinkButton>}
          />
        </div>
      </main>
    );
  }
  return (
    <main className="student-main">
      <QuizFlow mode="daily" extra={extra} items={set.items} answeredBefore={extra ? 0 : set.doneToday} />
    </main>
  );
}
