import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {daily, dailyExtra, home, queueSet, requireStudent, type QueueName} from '../../../lib/traps';
import {QuizFlow} from '../../../components/student/QuizFlow';
import {FocusHeader} from '../../../components/student/FocusHeader';
import {EmptyState, LinkButton} from '../../../components/ui';
import {formatDay, plural} from '../../../components/student/format';

export const metadata: Metadata = {title: 'Today’s paper'};

export const dynamic = 'force-dynamic';

const QUEUE_TITLES: Record<QueueName, string> = {
  slipping: 'Slipping',
  recent_mistakes: 'Recent mistakes',
  confident_misses: 'Confident misses',
};

function parseQueue(raw?: string): QueueName | null {
  if (raw === 'slipping' || raw === 'recent_mistakes' || raw === 'confident_misses') return raw;
  return null;
}

/** Today's paper: the rest of today's set, a named queue, or explicit extra practice. */
export default async function PracticePage({searchParams}: {searchParams: Promise<{extra?: string; queue?: string}>}) {
  await requireStudent();
  const params = await searchParams;
  const queue = parseQueue(params.queue);

  if (queue) {
    const items = (await queueSet(queue, 10)) ?? [];
    if (items.length === 0) {
      return (
        <main className="student-main">
          <div className="student-stack focus-session">
            <FocusHeader label={QUEUE_TITLES[queue]} />
            <h1 className="student-h1">{QUEUE_TITLES[queue]}</h1>
            <EmptyState
              title="Nothing in this queue right now."
              body="Questions enter this queue as you answer them and come due for review."
              action={<LinkButton href="/" variant="secondary">Back to home</LinkButton>}
            />
          </div>
        </main>
      );
    }
    return (
      <main className="student-main">
        <QuizFlow
          mode={queue === 'confident_misses' ? 'blind' : 'daily'}
          title={QUEUE_TITLES[queue]}
          items={items}
          answeredBefore={0}
        />
      </main>
    );
  }

  const extra = params.extra === '1';
  const set = extra ? await dailyExtra() : await daily();
  if (!set) redirect('/');
  if (set.items.length === 0 && !extra && set.doneToday >= set.size) {
    const h = await home();
    const nextDays = (h?.forecast ?? []).filter((f) => f.day > (h?.today ?? '')).slice(0, 3);
    const next = nextDays.find((f) => f.count > 0) ?? null;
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
          {nextDays.length > 0 ? (
            <ul className="student-list">
              {nextDays.map((f) => (
                <li key={f.day} className="student-row">
                  <span className="student-row__title">{formatDay(f.day)}</span>
                  <span className="ui-small ui-num">{plural(f.count, 'review', 'reviews')}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="ui-small student-muted">Extra questions never move tomorrow’s reviews earlier.</p>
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
