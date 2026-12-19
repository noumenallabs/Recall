import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {daily, dailyExtra, home, mockMissesSet, practiceItem, queueSet, recheckDroppedSet, requireStudent, type QueueName} from '../../../lib/traps';
import {authConfig} from '../../../lib/session';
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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Today's paper: the rest of today's set, a targeted item, a named queue, a mock's confident misses, or explicit extra practice. */
export default async function PracticePage({searchParams}: {searchParams: Promise<{extra?: string; queue?: string; mock?: string; recheck?: string; item?: string}>}) {
  await requireStudent();
  const cfg = authConfig();
  const guestMode = Boolean(cfg?.guest);
  const allowSignIn = Boolean(cfg?.smtp);
  const params = await searchParams;
  const queue = parseQueue(params.queue);

  const singleItemId = params.item && UUID.test(params.item) ? params.item : null;
  if (singleItemId) {
    const item = await practiceItem(singleItemId).catch(() => null);
    if (!item) {
      return (
        <main className="student-main">
          <div className="student-stack focus-session">
            <FocusHeader label="Updated question" exitHref="/settings/reports" />
            <h1 className="student-h1">Updated question</h1>
            <EmptyState
              title="This question is no longer available."
              body="It may have been withdrawn or replaced. You can return to your reports or continue with Today’s paper."
              action={<LinkButton href="/settings/reports" variant="secondary">Back to your reports</LinkButton>}
            />
          </div>
        </main>
      );
    }
    return (
      <main className="student-main">
        <QuizFlow
          mode="blind"
          title="Updated question"
          items={[item]}
          answeredBefore={0}
          backHref="/settings/reports"
          guestMode={guestMode}
          allowSignIn={allowSignIn}
        />
      </main>
    );
  }

  const fromMock = params.mock && UUID.test(params.mock) ? params.mock : null;
  if (fromMock || params.recheck === 'dropped') {
    // A mock set is refused while the mock is unsubmitted or not this student's: treat it as empty.
    const items = fromMock
      ? ((await mockMissesSet(fromMock, 20).catch(() => null)) ?? [])
      : ((await recheckDroppedSet(20)) ?? []);
    const title = fromMock ? 'Confident misses from your mock' : 'Sure at baseline, missed on day 30';
    const back = fromMock ? {href: '/mock', label: 'Back to Timed mock'} : {href: '/progress', label: 'Back to Mark sheet'};
    if (items.length === 0) {
      return (
        <main className="student-main">
          <div className="student-stack focus-session">
            <FocusHeader label={title} />
            <h1 className="student-h1">{title}</h1>
            <EmptyState
              title="Nothing to practise here."
              body="Either nothing matched, or those questions have since been revised or withdrawn."
              action={<LinkButton href={back.href} variant="secondary">{back.label}</LinkButton>}
            />
          </div>
        </main>
      );
    }
    return (
      <main className="student-main">
        <QuizFlow mode="blind" title={title} items={items} answeredBefore={0} guestMode={guestMode} allowSignIn={allowSignIn} />
      </main>
    );
  }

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
          guestMode={guestMode}
          allowSignIn={allowSignIn}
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
      <QuizFlow
        mode="daily"
        extra={extra}
        items={set.items}
        answeredBefore={extra ? 0 : set.doneToday}
        guestMode={guestMode}
        allowSignIn={allowSignIn}
      />
    </main>
  );
}
