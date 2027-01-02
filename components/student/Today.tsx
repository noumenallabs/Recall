import Link from 'next/link';
import {LinkButton} from '../ui/Button';
import {PendingLink} from '../ui/PendingLink';
import type {ActiveMockState, ActivityDay, Home, HomeProgress, QueueCounts, TodayTrapSummary} from '../../lib/traps';
import {formatDay, plural} from './format';
import {BlueprintEmptyPreview} from '../svg/EditorialArt';
import {BaselineRing} from './charts/BaselineRing';
import {TwoWeeks} from './charts/TwoWeeks';
import {SubjectTreemap} from './charts/SubjectTreemap';
import {FirstWeekList} from './FirstWeekList';
import {GuestSaveBanner} from './GuestSavePrompt';
import {HomeExamSetup} from './HomeExamSetup';
import {HomeTour, type TourStep} from './HomeTour';
import {OfflinePackControl} from './OfflinePackControl';
import type {ExamKey, FirstWeekProgress} from '../../lib/onboarding';
import {formatFocusSummary} from '../../lib/focus-subjects';
import {findNextStudyDay} from '../../lib/countdown-planner.mjs';

/** Round 2 Home: same Recall, less reading. One screen above the nav on mobile. */
export default function Today({
  trapSummary = null,
  progress,
  home,
  activityDays = null,
  firstWeek = null,
  queues = null,
  resolvedIssues = 0,
  exam = 'neetpg',
  targetSitting = null,
  dailyMinutes = 60,
  weeklySchedule = null,
  focusSubjects = null,
  setupDismissed = true,
  mockActive = false,
  mockState = null,
  isAnonymous = false,
  canUpgradeEmail = false,
  preview = false,
}: {
  trapSummary?: TodayTrapSummary | null;
  progress: HomeProgress;
  home: Home;
  activityDays?: ActivityDay[] | null;
  firstWeek?: {items: FirstWeekProgress; dismissed: boolean} | null;
  queues?: QueueCounts | null;
  resolvedIssues?: number;
  exam?: ExamKey;
  targetSitting?: string | null;
  dailyMinutes?: number;
  weeklySchedule?: number[] | null;
  focusSubjects?: readonly string[] | null;
  setupDismissed?: boolean;
  /** True while a timed mock or timed block is open. */
  mockActive?: boolean;
  /** Whether an open timed mock or timed block is running or paused. */
  mockState?: ActiveMockState;
  isAnonymous?: boolean;
  canUpgradeEmail?: boolean;
  preview?: boolean;
}) {
  const activeMockState: ActiveMockState = mockState ?? (mockActive ? 'running' : null);
  const isRestDay = Boolean(progress.isRestDay);
  const size = progress.dailySize;
  const answeredToday = home.paper.length;
  const hasAnswered = progress.answered > 0 || answeredToday > 0;
  const paperDone = Math.min(answeredToday, size);
  const paperLeft = size - paperDone;
  const dueInPaper = Math.min(home.dueNow, paperLeft);
  const week = home.forecast.reduce((n, f) => n + f.count, 0);
  const recheckOpen = progress.recheckOpen;
  const baselineDone = Boolean(progress.baseline?.finishedAt);
  const questionCount = home.register.reduce((n, row) => n + row.total, 0);
  const seenCount = home.register.reduce((n, row) => n + Math.max(0, row.total - row.unseen), 0);
  const subjectCount = home.register.filter((row) => row.total > 0).length;
  const latestGt = trapSummary?.latestGt ?? null;
  const studyableTraps = trapSummary?.studyableTraps ?? 0;
  const caughtUp = !isRestDay && paperLeft === 0 && home.dueNow === 0;
  const focusSummary = formatFocusSummary(focusSubjects);
  const nextThreeDays = home.forecast.filter((f) => f.day > home.today).slice(0, 3);
  const nextStudy = isRestDay ? findNextStudyDay(home.today, home.forecast, weeklySchedule) : null;
  const weakestSubjectRow = home.register
    .filter((r) => r.total > 0)
    .slice()
    .sort((a, b) => b.slipping - a.slipping || a.solid - b.solid)[0] ?? null;

  let headline: string;
  if (isRestDay) {
    headline = 'Scheduled rest day.';
  } else if (progress.answered === 0 && paperLeft > 0 && questionCount > 0) {
    headline = 'Your first paper is ready.';
  } else if (caughtUp) {
    headline = 'Nothing due today.';
  } else if (paperLeft === 0) {
    headline = 'Today’s paper is done.';
  } else if (home.dueNow > 0) {
    headline = `${plural(home.dueNow, 'question is', 'questions are')} due for review.`;
  } else if (week > 0) {
    headline = `${plural(week, 'question is', 'questions are')} scheduled this week.`;
  } else {
    headline = 'No reviews scheduled for the next 7 days.';
  }

  // The baseline is optional: Home always leads with Today’s paper, and offers the baseline below it.
  const primary = paperLeft === 0
      ? {href: '/practice?extra=1', label: 'Extra practice'}
      : home.dueNow > 0
        ? {
            href: '/practice',
            label:
              home.dueNow > paperLeft
                ? `Review ${dueInPaper} of ${home.dueNow} due`
                : `Revise the ${home.dueNow} now`,
          }
        : {
            href: '/practice',
            label:
              paperDone === 0
                ? 'Start today’s paper'
                : `Continue today’s paper (${paperLeft} left)`,
          };

  const ringDone = paperDone;
  const ringTotal = size;

  const hasPastActivity = (activityDays ?? []).some((d) => d.answered > 0);
  const showTwoWeeks = hasPastActivity || week > 0;

  const examinerLine: {
    mark: string;
    hand: string;
    href: string;
    action: string;
    tone: 'pen' | 'blue';
  } | null =
    home.blindSpots.count > 0
      ? {
          mark: String(home.blindSpots.count),
          hand: home.blindSpots.count === 1 ? 'Trap to redo: sure, and wrong.' : 'Traps to redo: sure, and wrong.',
          href: '/practice?queue=confident_misses',
          action: 'Redo',
          tone: 'pen',
        }
      : studyableTraps > 0
        ? {
            mark: String(studyableTraps),
            hand: studyableTraps === 1 ? 'Trap card to read.' : 'Trap cards to read.',
            href: '/study',
            action: 'Read',
            tone: 'pen',
          }
        : latestGt
          ? {
              mark: String(latestGt.traps),
              hand: `${latestGt.name}: ${latestGt.traps === 1 ? 'mistake' : 'mistakes'} logged.`,
              href: `/receipt/${latestGt.gtId}`,
              action: 'See',
              tone: 'pen',
            }
          : null;

  const tourSteps: TourStep[] = [
    {target: 'primary', title: 'Today’s paper', body: 'Start here each day. Questions you miss come back tomorrow; ones you knew come back later, further apart.'},
    {target: 'first-week', title: 'Your first week', body: 'Three things worth doing this week, in any order. Each one ticks itself off.'},
    {target: 'examiner', title: 'Traps', body: 'A question you were sure of and got wrong is a trap. Redo it; it clears after two sure, right answers a week apart.'},
    {target: 'bank', title: 'The bank, by subject', body: 'Weakest subjects show first. Tap a subject to practise it on its own.'},
  ];

  const queueCards = queues ? [
    {
      key: 'slipping',
      title: 'Slipping',
      count: queues.slipping,
      rule: 'Due today or overdue.',
      href: '/practice?queue=slipping',
    },
    {
      key: 'recent_mistakes',
      title: 'Recent mistakes',
      count: queues.recentMistakes,
      rule: 'Missed on your latest try, in the last 3 days.',
      href: '/practice?queue=recent_mistakes',
    },
  ] : [];
  // Start the largest queue, 10 at a time (what /practice?queue= serves).
  const largestQueue = queueCards.reduce<(typeof queueCards)[number] | null>(
    (best, q) => (q.count > 0 && (!best || q.count > best.count) ? q : best),
    null,
  );

  return (
    <div className="h2-home">
      <div className="h2-home__col">
        <header className="h2-home__header">
          <p className="h2-meta">{longDay(home.today)}</p>
          <h1 id="home-h1" className="h2-h1">{headline}</h1>
        </header>

        {activeMockState === 'paused' ? (
          <div className="h2-recheck" role="status">
            <span className="h2-recheck__text">You have a paused timed test. Your timer is frozen.</span>
            <Link href="/mock" prefetch={false} className="h2-link">Resume or discard</Link>
          </div>
        ) : activeMockState === 'running' ? (
          <div className="h2-recheck" role="status">
            <span className="h2-recheck__text">You have a timed test in progress. Its clock is still running.</span>
            <Link href="/mock" prefetch={false} className="h2-link">Resume test</Link>
          </div>
        ) : null}

        {isRestDay ? (
          <section className="h2-card h2-rest-card" aria-label="Scheduled rest day" data-tour="primary">
            <p className="h2-rest-card__lead">
              {answeredToday > 0
                ? `No paper scheduled today — ${plural(answeredToday, 'extra question', 'extra questions')} checked today. Reminders pause on rest days.`
                : 'No paper scheduled today. Reminders pause on rest days.'}
            </p>
            <hr className="h2-rest-card__rule" />
            {nextStudy ? (
              <div className="h2-rest-card__next">
                <span className="h2-rest-card__next-label">
                  Next study day: <strong className="h2-rest-card__day">{longDay(nextStudy.day)}</strong>
                </span>
                <span className="h2-rest-card__reviews ui-num">
                  {plural(nextStudy.reviews, 'review', 'reviews')}
                </span>
              </div>
            ) : null}
            <p className="h2-rest-card__note">
              Extra questions never move tomorrow’s reviews earlier.
            </p>
            <div className="h2-rest-card__actions ui-print-hide">
              <LinkButton href="/practice?extra=1" variant="secondary">Extra practice</LinkButton>
              <Link href="/progress#planner" className="h2-link">Manage schedule</Link>
            </div>
          </section>
        ) : caughtUp ? (
          <section className="h2-card student-section" aria-label="All caught up" data-tour="primary">
            <div className="h2-primary__ring">
              <BaselineRing
                done={ringDone}
                total={Math.max(1, ringTotal)}
                label={`Today’s paper: ${ringDone} of ${Math.max(1, ringTotal)} answered`}
              />
              <span className="h2-ring__caption" aria-hidden="true">Done</span>
            </div>
            {nextThreeDays.length > 0 ? (
              <ul className="student-list">
                {nextThreeDays.map((d) => (
                  <li key={d.day} className="student-row">
                    <span className="student-row__title">{formatDay(d.day)}</span>
                    <span className="ui-small ui-num">{plural(d.count, 'review', 'reviews')}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="ui-small student-muted">Extra questions never move tomorrow’s reviews earlier.</p>
            {focusSummary ? (
              <p className="h2-primary__focus h2-meta">
                <span>Focus: {focusSummary}</span>
                <span aria-hidden="true"> · </span>
                <Link href="/settings#focus-subjects" className="h2-link ui-link-inline">
                  Edit
                </Link>
              </p>
            ) : null}
            <div className="student-actions-row student-actions-row--stack">
              <LinkButton href="/practice?extra=1" variant="secondary">Extra practice</LinkButton>
              {weakestSubjectRow ? (
                <LinkButton href={`/bank/${encodeURIComponent(weakestSubjectRow.subject)}`} variant="ghost" flush>
                  Practise {weakestSubjectRow.subject}
                </LinkButton>
              ) : null}
            </div>
          </section>
        ) : (
          <section className="h2-card h2-primary-card" aria-label="Today’s primary action" data-tour="primary">
            <div className="h2-primary">
              <div className="h2-primary__ring">
                <BaselineRing
                  done={ringDone}
                  total={Math.max(1, ringTotal)}
                  label={`Today’s paper: ${ringDone} of ${Math.max(1, ringTotal)} answered`}
                />
                <span className="h2-ring__caption" aria-hidden="true">Today’s paper</span>
              </div>
              <div className="h2-primary__body">
                <LinkButton href={primary.href} className="h2-primary__btn">
                  {primary.label}
                </LinkButton>
                {focusSummary ? (
                  <p className="h2-primary__focus h2-meta" data-testid="home-focus-summary">
                    <span>Focus: {focusSummary}</span>
                    <span aria-hidden="true"> · </span>
                    <Link href="/settings#focus-subjects" className="h2-link ui-link-inline">
                      Edit
                    </Link>
                  </p>
                ) : null}
                <p className="h2-primary__sub h2-meta">
                  <PendingLink href="/bank" className="h2-link ui-link-inline" compact>Browse Question Bank</PendingLink>
                </p>
              </div>
            </div>
            {!preview && paperLeft > 0 ? <OfflinePackControl /> : null}
          </section>
        )}

        {isAnonymous && canUpgradeEmail && hasAnswered ? (
          <GuestSaveBanner preview={preview} />
        ) : null}

        {firstWeek ? <HomeTour steps={tourSteps} offer={!firstWeek.dismissed} /> : null}

        {!targetSitting && !setupDismissed ? (
          <HomeExamSetup
            today={home.today}
            initialExam={exam}
            initialTargetSitting={targetSitting}
            initialDailyMinutes={dailyMinutes}
            initialFocusSubjects={focusSubjects}
            preview={preview}
          />
        ) : null}

        {resolvedIssues > 0 ? (
          <div className="student-notice" role="status">
            {plural(resolvedIssues, 'question report has', 'question reports have')} an update.{' '}
            <Link href="/settings/reports">See your reports</Link>
          </div>
        ) : null}

        {recheckOpen ? (
          <div className="h2-recheck">
            <span className="h2-recheck__text">Your day-30 recheck is open.</span>
            <Link href="/recheck" prefetch={false} className="h2-link">
              Take the recheck
            </Link>
          </div>
        ) : null}

        {!baselineDone && questionCount > 0 ? (
          <div className="h2-recheck">
            <span className="h2-recheck__text">
              {progress.baseline
                ? `Baseline: ${progress.baseline.answered} of ${progress.baseline.total} answered.`
                : 'Optional: a 20-question baseline, one per subject. It comes back on day 30 to show what stuck.'}
            </span>
            <Link href="/diagnostic" prefetch={false} className="h2-link">
              {progress.baseline ? 'Resume baseline' : 'Take the baseline'}
            </Link>
          </div>
        ) : null}

        {queueCards.some((q) => q.count > 0) ? (
          <section className="student-section" aria-label="Focused review sets">
            <h2 className="h2-section-title">Focused review sets</h2>
            <div className="mp-queue-grid">
              {queueCards.map((q) => (
                <Link key={q.key} href={q.href} className="mp-queue-card">
                  <div className="mp-queue-card__head">
                    <span className="student-row__title">{q.title}</span>
                    <span className="mp-queue-card__count ui-num" data-zero={q.count === 0 ? 'true' : 'false'}>
                      {q.count}
                    </span>
                  </div>
                  <p className="ui-small student-muted">{q.rule}</p>
                </Link>
              ))}
            </div>
            {largestQueue ? (
              <LinkButton href={largestQueue.href} variant="secondary" className="student-cta ui-num">
                Start {largestQueue.title.toLowerCase()} ({Math.min(10, largestQueue.count)})
              </LinkButton>
            ) : null}
            {queueCards.some((q) => q.count > 10) ? (
              <p className="ui-small student-muted">Each set runs 10 questions at a time.</p>
            ) : null}
          </section>
        ) : null}

        {showTwoWeeks ? (
          <TwoWeeks activity={activityDays} forecast={home.forecast} today={home.today} />
        ) : progress.answered === 0 && questionCount > 0 ? (
          <section className="h2-card h2-empty-sched">
            <h2 className="h2-section-title">Your review schedule</h2>
            <div className="h2-empty-sched__art">
              <BlueprintEmptyPreview />
            </div>
            <p className="h2-meta">
              Once you check your first few answers, this shows how many questions are due each day this week, and which of the {plural(subjectCount, 'subject', 'subjects')} you’ve covered.
            </p>
          </section>
        ) : null}

        {firstWeek ? (
          <FirstWeekList
            items={firstWeek.items}
            dismissed={firstWeek.dismissed}
            isAnonymous={isAnonymous}
            canUpgradeEmail={canUpgradeEmail}
            preview={preview}
          />
        ) : null}
      </div>

      <div className="h2-home__col">
        {questionCount > 0 ? (
          <section className="h2-bank" aria-labelledby="h2-bank-heading" data-tour="bank">
            <div className="h2-bank__head">
              <h2 id="h2-bank-heading" className="h2-section-title">The bank, by subject</h2>
              <span className="h2-meta ui-num">
                <strong className="h2-bank__seen">{seenCount.toLocaleString('en-IN')}</strong> of{' '}
                {questionCount.toLocaleString('en-IN')} seen
              </span>
            </div>
            <SubjectTreemap rows={home.register} />
          </section>
        ) : null}

        {examinerLine ? (
          <Link href={examinerLine.href} className="h2-examiner" data-tour="examiner">
            <span className="h2-examiner__count" data-tone={examinerLine.tone}>
              {examinerLine.mark}
            </span>
            <span className="h2-examiner__hand" data-tone={examinerLine.tone}>
              {examinerLine.hand}
            </span>
            <span className="h2-link">{examinerLine.action}</span>
          </Link>
        ) : null}
      </div>
    </div>
  );
}

function longDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}
