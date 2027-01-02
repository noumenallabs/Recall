import {Suspense} from 'react';
import Link from 'next/link';
import type {Metadata} from 'next';
import {daily, dailyExtra, errorCode, home, mockMissesSet, practiceItem, queueSet, recheckDroppedSet, runAsStudent, studyProfile, SUBJECTS, type QueueName} from '../../../lib/traps';
import {findNextStudyDay} from '../../../lib/countdown-planner.mjs';
import {
  buildMockReviewQuery,
  formatMockPracticeTitle,
  MOCK_REVIEW_FILTERS,
  parseMockPracticeScope,
  parseMockSectionParam,
  type MockReviewFilter,
} from '../../../lib/mock-practice-scope';
import {authConfig, verifiedUser} from '../../../lib/session';
import {QuizFlow} from '../../../components/student/QuizFlow';
import {ClearOfflineDailyPack} from '../../../components/student/ClearOfflineDailyPack';
import {FocusHeader} from '../../../components/student/FocusHeader';
import {EmptyFocusScreen} from '../../../components/student/EmptyFocusScreen';
import {StoredReconnectSyncSummary} from '../../../components/student/StoredReconnectSyncSummary';
import {PracticeSkeleton} from '../../../components/student/LoadingSkeletons';
import {LinkButton} from '../../../components/ui/Button';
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

type PracticeParams = {
  extra?: string;
  queue?: string;
  subject?: string;
  section?: string;
  filter?: string;
  q?: string;
  mock?: string;
  scope?: string;
  from?: string;
  recheck?: string;
  item?: string;
};

const VALID_REVIEW_FILTERS: ReadonlySet<MockReviewFilter> = new Set(MOCK_REVIEW_FILTERS);

async function PracticeContent({params}: {params: PracticeParams}) {
  const cfg = authConfig();
  const user = await verifiedUser();
  const guestMode = Boolean(cfg?.guest);
  const allowSignIn = Boolean(cfg?.smtp);
  const isAnonymous = Boolean(cfg?.guest && (user as {isAnonymous?: boolean} | null)?.isAnonymous === true);
  const canUpgradeEmail = isAnonymous && Boolean(cfg?.smtp);
  const queue = parseQueue(params.queue);

  const singleItemId = params.item && UUID.test(params.item) ? params.item : null;
  if (singleItemId) {
    const item = await runAsStudent(() =>
      practiceItem(singleItemId).catch((e) => {
        if (errorCode(e) === '42501') throw e;
        return null;
      }),
    );
    if (!item) {
      return (
        <EmptyFocusScreen
          bare
          label="Updated question"
          title="This question is no longer available."
          body="It may have been withdrawn or replaced. You can return to your reports or continue with Today’s paper."
          actionHref="/settings/reports"
          actionLabel="Back to your reports"
        />
      );
    }
    return (
      <QuizFlow
        mode="blind"
        title="Updated question"
        items={[item]}
        answeredBefore={0}
        origin={{href: '/settings/reports', label: 'Back to your reports'}}
        guestMode={guestMode}
        allowSignIn={allowSignIn}
        isAnonymous={isAnonymous}
        canUpgradeEmail={canUpgradeEmail}
      />
    );
  }

  const fromMock = params.mock && UUID.test(params.mock) ? params.mock : null;
  if (fromMock || params.recheck === 'dropped') {
    const mockScope = fromMock ? parseMockPracticeScope(params.scope) : null;
    const mockSubject = fromMock && params.subject?.trim() ? params.subject.trim() : null;
    const mockSectionIndex = fromMock ? parseMockSectionParam(params.section) : null;
    const reviewFilter =
      params.filter && VALID_REVIEW_FILTERS.has(params.filter as MockReviewFilter)
        ? (params.filter as MockReviewFilter)
        : null;
    const reviewQ =
      params.q && /^\d+$/.test(params.q.trim()) && Number(params.q.trim()) >= 1
        ? Number(params.q.trim())
        : null;
    const reviewReturnQuery = fromMock && params.from === 'review'
      ? buildMockReviewQuery({
          filter: reviewFilter,
          sectionIndex: mockSectionIndex,
          subject: mockSubject,
          q: reviewQ,
        })
      : '';
    // A mock set is refused while the mock is unsubmitted or not this student's: treat it as empty.
    const items = fromMock && mockScope
      ? ((await runAsStudent(() =>
          mockMissesSet(fromMock, 200, mockScope, mockSubject, mockSectionIndex).catch((e) => {
            if (errorCode(e) === '42501') throw e;
            return null;
          }),
        )) ?? [])
      : ((await runAsStudent(() => recheckDroppedSet(20))) ?? []);
    const title = mockScope
      ? formatMockPracticeTitle(mockScope, {subject: mockSubject, sectionIndex: mockSectionIndex})
      : 'Sure at baseline, missed on day 30';
    const back = fromMock
      ? params.from === 'review'
        ? reviewReturnQuery
          ? {href: `/mock/review/${fromMock}?${reviewReturnQuery}`, label: 'Back to Mock review'}
          : {href: `/mock/review/${fromMock}`, label: 'Back to Mock review'}
        : {href: '/mock', label: 'Back to Timed mock'}
      : {href: '/progress', label: 'Back to Mark sheet'};
    if (items.length === 0) {
      return (
        <EmptyFocusScreen
          bare
          label={title}
          title="Nothing to practise here."
          body="Either nothing matched, or those questions have since been revised or withdrawn."
          actionHref={back.href}
          actionLabel={back.label}
        />
      );
    }
    return (
      <QuizFlow
        mode="blind"
        title={title}
        items={items}
        answeredBefore={0}
        origin={back}
        guestMode={guestMode}
        allowSignIn={allowSignIn}
        isAnonymous={isAnonymous}
        canUpgradeEmail={canUpgradeEmail}
      />
    );
  }

  if (queue) {
    const subject = params.subject && (SUBJECTS as readonly string[]).includes(params.subject) ? params.subject : null;
    const queueTitle = subject ? `${subject} · ${QUEUE_TITLES[queue]}` : QUEUE_TITLES[queue];
    const items = (await runAsStudent(() => queueSet(queue, 10, subject))) ?? [];
    if (items.length === 0) {
      return (
        <EmptyFocusScreen
          bare
          label={queueTitle}
          title={subject ? `Nothing in ${subject} right now.` : 'Nothing in this queue right now.'}
          body="Questions enter this queue as you answer them and come due for review."
          actionHref={subject ? '/progress' : '/'}
          actionLabel={subject ? 'Back to Mark sheet' : 'Back to home'}
        />
      );
    }
    return (
      <QuizFlow
        mode={queue === 'confident_misses' ? 'blind' : 'daily'}
        title={queueTitle}
        items={items}
        answeredBefore={0}
        origin={subject ? {href: '/progress', label: 'Back to Mark sheet'} : undefined}
        guestMode={guestMode}
        allowSignIn={allowSignIn}
        isAnonymous={isAnonymous}
        canUpgradeEmail={canUpgradeEmail}
      />
    );
  }

  const extra = params.extra === '1';
  const set = await runAsStudent(() => (extra ? dailyExtra() : daily()));
  if (!set) throw new Error('Failed to load practice set.');
  if (set.items.length === 0 && !extra && set.emptyReason === 'cap_reached') {
    const h = await home();
    const nextDays = (h?.forecast ?? []).filter((f) => f.day > (h?.today ?? '')).slice(0, 3);
    const next = nextDays.find((f) => f.count > 0) ?? null;
    return (
      <div className="student-stack focus-session">
        <ClearOfflineDailyPack />
        <FocusHeader label="Today’s paper" />
        <StoredReconnectSyncSummary />
        <h1 className="student-h1">Daily cap reached.</h1>
        <p>
          {set.doneToday > 0
            ? `${plural(set.doneToday, 'question', 'questions')} checked today — you’ve reached your daily limit for today’s paper.`
            : 'Your daily cap leaves no more questions in today’s paper.'}
        </p>
        <p className="student-muted">
          {h && h.dueNow > 0
            ? `${plural(h.dueNow, 'review is', 'reviews are')} still due; adjust your daily caps in Settings or use extra practice.`
            : next
              ? `Nothing is due now. Next review: ${plural(next.count, 'question', 'questions')} on ${formatDay(next.day)}.`
              : 'You can raise your daily caps in Settings or keep going with extra practice.'}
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
        <p className="ui-small student-muted">Extra questions bypass today’s caps and never move tomorrow’s reviews earlier.</p>
        <div className="student-cta-group">
          <LinkButton href="/settings" size="lg" className="student-cta">Adjust daily caps</LinkButton>
          <LinkButton href="/practice?extra=1" variant="secondary" size="lg" className="student-cta">Extra practice</LinkButton>
          <LinkButton href="/bank?preset=cram" variant="ghost" size="lg" className="student-cta">Cram upcoming reviews</LinkButton>
        </div>
      </div>
    );
  }
  if (set.items.length === 0 && !extra && set.emptyReason === 'rest_day') {
    const [h, prof] = await Promise.all([home(), studyProfile()]);
    const nextDays = (h?.forecast ?? []).filter((f) => f.day > (h?.today ?? '')).slice(0, 3);
    const nextStudy = h ? findNextStudyDay(h.today, h.forecast, prof?.weeklySchedule ?? null) : null;
    return (
      <div className="student-stack focus-session">
        <ClearOfflineDailyPack />
        <FocusHeader label="Today’s paper" />
        <StoredReconnectSyncSummary />
        <h1 className="student-h1">Scheduled rest day.</h1>
        <p>
          {set.doneToday > 0
            ? `No paper scheduled today — ${plural(set.doneToday, 'extra question', 'extra questions')} checked today. Reminders pause on rest days.`
            : 'No paper scheduled today. Reminders pause on rest days.'}
        </p>
        <p className="student-muted">
          {nextStudy
            ? `Next study day: ${formatDay(nextStudy.day)} (${plural(nextStudy.reviews, 'review', 'reviews')}).`
            : h && h.dueNow > 0
              ? `${plural(h.dueNow, 'review is', 'reviews are')} due when you’re ready for extra practice.`
              : 'No reviews scheduled for the next few days.'}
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
          <LinkButton href="/" size="lg" className="student-cta">Back to home</LinkButton>
          <LinkButton href="/practice?extra=1" variant="secondary" size="lg" className="student-cta">Extra practice</LinkButton>
          <LinkButton href="/bank?preset=cram" variant="ghost" size="lg" className="student-cta">Cram upcoming reviews</LinkButton>
          <LinkButton href="/progress#planner" variant="ghost" size="lg" className="student-cta">Manage schedule</LinkButton>
        </div>
      </div>
    );
  }
  if (
    set.items.length === 0 &&
    !extra &&
    (set.emptyReason === 'daily_target_done' || (!set.emptyReason && set.doneToday >= set.size))
  ) {
    const h = await home();
    const nextDays = (h?.forecast ?? []).filter((f) => f.day > (h?.today ?? '')).slice(0, 3);
    const next = nextDays.find((f) => f.count > 0) ?? null;
    return (
      <div className="student-stack focus-session">
        <ClearOfflineDailyPack />
        <FocusHeader label="Today’s paper" />
        <StoredReconnectSyncSummary />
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
          <LinkButton href="/bank?preset=cram" variant="ghost" size="lg" className="student-cta">Cram upcoming reviews</LinkButton>
        </div>
      </div>
    );
  }
  if (set.items.length === 0) {
    const prof = await studyProfile().catch(() => null);
    const hasFocus = Boolean(prof?.focusSubjects && prof.focusSubjects.length > 0);
    return (
      <>
        {!extra ? <ClearOfflineDailyPack /> : null}
        <EmptyFocusScreen
          bare
          label={extra ? 'Extra practice' : 'Today’s paper'}
          title={hasFocus ? 'No more unseen questions in your focus subjects.' : 'Nothing to practise right now.'}
          body={
            hasFocus
              ? 'You’ve worked through the available questions in your selected focus subjects. Remaining subjects can be enabled in Settings.'
              : 'New questions appear once they pass review, and questions you’ve answered come back when they’re due.'
          }
          actionHref={hasFocus ? '/settings#focus-subjects' : '/'}
          actionLabel={hasFocus ? 'Edit focus subjects' : 'Back to home'}
        >
          <StoredReconnectSyncSummary />
        </EmptyFocusScreen>
      </>
    );
  }
  return (
    <>
      {set.focusShortfall ? (
        <div className="student-notice" role="status">
          Serving all available questions from your focus subjects first.{' '}
          <Link href="/settings#focus-subjects">Enable remaining subjects in Settings</Link>
        </div>
      ) : null}
      <QuizFlow
        mode="daily"
        extra={extra}
        items={set.items}
        answeredBefore={extra ? 0 : set.doneToday}
        guestMode={guestMode}
        allowSignIn={allowSignIn}
        isAnonymous={isAnonymous}
        canUpgradeEmail={canUpgradeEmail}
      />
    </>
  );
}

/** Today's paper: the rest of today's set, a targeted item, a named queue, a mock's confident misses, or explicit extra practice. */
export default async function PracticePage({searchParams}: {searchParams: Promise<PracticeParams>}) {
  const params = await searchParams;
  return (
    <main id="main-content" tabIndex={-1} className="student-main">
      <Suspense fallback={<PracticeSkeleton />}>
        <PracticeContent params={params} />
      </Suspense>
    </main>
  );
}
