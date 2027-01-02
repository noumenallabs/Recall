'use client';

import {useRef, useState, useTransition, type MouseEvent} from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {Button, LinkButton, buttonClassName} from '../ui/Button';
import type {DueDaysWindow} from '../../lib/paged-run';
import type {BankDifficulty, BankSource, DiagnosticSummary} from '../../lib/traps';
import type {SetSize} from '../../lib/paged-run';
import {
  resolveBankSummaryNextBatch,
  type SessionOrigin,
  type SessionSecondaryAction,
} from '../../lib/practice-session';
import {customRunHref, formatCountdownClock} from '../../lib/custom-runs';
import type {StudentActions} from './actions';
import {LazyPanelBoundary} from './LazyPanelBoundary';
import {GuestSaveSummaryStrip} from './GuestSavePrompt';
import {PracticeSessionSummary} from './PracticeSessionSummary';
import type {SyncedAnswerSummary, SyncedVersionNotice} from './usePracticeSession';
import type {BankContext, QuizAnswer, QuizMode} from './QuizFlow';

const loadReconnectSyncSummary = () =>
  import('./ReconnectSyncSummary').then((mod) => mod.ReconnectSyncSummary);

const loadAnswerStrip = () =>
  import('./charts/AnswerStrip').then((mod) => mod.AnswerStrip);

const loadPairedRecall = () =>
  import('./PairedRecall').then((mod) => mod.PairedRecall);

const loadExaminerScoreMark = () =>
  import('../svg/ExaminerScoreMark').then((mod) => mod.ExaminerScoreMark);

const ReconnectSyncSummary = dynamic(loadReconnectSyncSummary, {ssr: false});
const AnswerStrip = dynamic(loadAnswerStrip, {ssr: false});
const PairedRecall = dynamic(loadPairedRecall, {ssr: false});
const ExaminerScoreMark = dynamic(loadExaminerScoreMark, {ssr: false});

const LABEL: Record<QuizMode, string> = {
  daily: 'Today’s paper',
  diagnostic: 'Baseline check',
  recheck: 'Day-30 recheck',
  blind: 'Sure but wrong',
  bank: 'All questions',
};

const fmt = (x: number) => x.toLocaleString('en-IN');

export function PagedCheckpointSummary({
  answers,
  runAnswered,
  leftInScope,
  scopeName,
  backHref,
  onKeepGoing,
  onFinishSet,
  finishingSet = false,
  onExitClick,
  exitNotice,
}: {
  answers: QuizAnswer[];
  runAnswered: number;
  leftInScope: number;
  scopeName: string;
  backHref: string;
  onKeepGoing: () => void;
  onFinishSet?: () => void;
  finishingSet?: boolean;
  onExitClick?: (e: MouseEvent<HTMLAnchorElement>) => void;
  exitNotice?: string | null;
}) {
  const right = answers.filter((a) => a.correct).length;
  const sureWrong = [...new Set(answers.filter((a) => !a.correct && a.sure).map((a) => a.title))];

  return (
    <PracticeSessionSummary
      headerLabel={`${scopeName} checkpoint`}
      exitHref={backHref}
      onExitClick={onExitClick}
      exitNotice={exitNotice}
      mode="bank"
      mark={
        <LazyPanelBoundary silent>
          <ExaminerScoreMark score={right} total={answers.length} />
        </LazyPanelBoundary>
      }
      heading={
        <>
          {right} of {answers.length} right.
        </>
      }
      actions={
        <>
          <Button size="lg" className="student-cta" onClick={onKeepGoing}>
            Keep going
          </Button>
          {onFinishSet ? (
            <Button
              variant="secondary"
              size="lg"
              className="student-cta"
              loading={finishingSet}
              onClick={onFinishSet}
            >
              Finish set
            </Button>
          ) : (
            <LinkButton href={backHref} variant="secondary" size="lg" className="student-cta">
              Stop here
            </LinkButton>
          )}
        </>
      }
    >
      <p className="student-muted ui-num">
        {fmt(runAnswered)} answered in this run · {fmt(leftInScope)} left in {scopeName}.
      </p>
      <LazyPanelBoundary silent>
        <AnswerStrip answers={answers} />
      </LazyPanelBoundary>
      {sureWrong.length > 0 ? (
        <p>
          {sureWrong.length === 1 ? '1 trap' : `${sureWrong.length} traps`}: you were sure but wrong on {sureWrong.join(', ')}.{' '}
          {sureWrong.length === 1 ? 'It comes' : 'They come'} back tomorrow.
        </p>
      ) : null}
    </PracticeSessionSummary>
  );
}

export function Summary({
  mode,
  answers,
  diagnostic,
  preview,
  nextHref,
  backHref = '/bank',
  bank,
  extra = false,
  deferredCount = 0,
  queuedCount = 0,
  sessionExpired = false,
  useGuestRenewal = false,
  flushing = false,
  renewBusy = false,
  renewError = null,
  onFlush,
  onRenewGuest,
  syncedResults = [],
  syncedVersionChanged = [],
  onDismissSyncSummary,
  isAnonymous = false,
  canUpgradeEmail = false,
}: {
  mode: QuizMode;
  extra?: boolean;
  answers: QuizAnswer[];
  diagnostic: DiagnosticSummary | null;
  preview: boolean;
  nextHref?: string;
  backHref?: string;
  bank?: BankContext;
  deferredCount?: number;
  queuedCount?: number;
  sessionExpired?: boolean;
  useGuestRenewal?: boolean;
  flushing?: boolean;
  renewBusy?: boolean;
  renewError?: string | null;
  onFlush?: () => void;
  onRenewGuest?: () => void;
  syncedResults?: SyncedAnswerSummary[];
  syncedVersionChanged?: SyncedVersionNotice[];
  onDismissSyncSummary?: () => void;
  isAnonymous?: boolean;
  canUpgradeEmail?: boolean;
}) {
  const right = answers.filter((a) => a.correct).length;
  const sureWrong = [...new Set(answers.filter((a) => !a.correct && a.sure).map((a) => a.title))];

  if (mode === 'bank') {
    return (
      <BankSummary
        answers={answers}
        nextHref={nextHref}
        backHref={backHref}
        bank={bank}
        isAnonymous={isAnonymous}
        canUpgradeEmail={canUpgradeEmail}
        preview={preview}
      />
    );
  }

  if ((mode === 'diagnostic' || mode === 'recheck') && !preview && !diagnostic?.result?.finishedAt) {
    return (
      <PracticeSessionSummary
        headerLabel={LABEL[mode]}
        mode={mode}
        heading="Your check is still in progress"
        actions={
          <a className={buttonClassName('primary', 'lg', 'student-cta')} href={mode === 'recheck' ? '/recheck' : '/diagnostic'}>
            Resume your check
          </a>
        }
      >
        <p>There are questions left in your saved set.</p>
      </PracticeSessionSummary>
    );
  }

  if (mode === 'daily' && answers.length === 0 && (deferredCount > 0 || queuedCount > 0 || syncedResults.length > 0 || syncedVersionChanged.length > 0)) {
    return (
      <PracticeSessionSummary
        headerLabel={LABEL.daily}
        mode="daily"
        heading={
          queuedCount > 0
            ? `Saved ${queuedCount} ${queuedCount === 1 ? 'answer' : 'answers'} offline.`
            : 'Offline answers synced.'
        }
        actions={
          <>
            <LinkButton href="/" size="lg" className="student-cta">Back to home</LinkButton>
            <LinkButton href="/practice" variant="secondary" size="lg" className="student-cta">Open Today’s paper</LinkButton>
          </>
        }
      >
        <p className="student-muted">
          {queuedCount > 0
            ? 'Your answers are queued on this device for 7 days and will be graded as soon as you reconnect.'
            : 'Your queued answers were graded on reconnect.'}
        </p>
        {queuedCount > 0 ? (
          <div className="mp-offline-banner" role="status" aria-live="polite">
            <div className="mp-offline-banner__row">
              <p className="ui-small">
                <strong>{queuedCount} {queuedCount === 1 ? 'answer is' : 'answers are'} pending sync.</strong>
              </p>
              {sessionExpired ? (
                useGuestRenewal && onRenewGuest ? (
                  <Button variant="primary" size="md" loading={renewBusy} onClick={onRenewGuest}>
                    Renew guest session &amp; save {queuedCount} {queuedCount === 1 ? 'answer' : 'answers'}
                  </Button>
                ) : (
                  <LinkButton href="/sign-in" variant="secondary" size="md">
                    Sign in and save {queuedCount} {queuedCount === 1 ? 'answer' : 'answers'}
                  </LinkButton>
                )
              ) : onFlush ? (
                <Button variant="secondary" size="md" loading={flushing} onClick={onFlush}>
                  Sync {queuedCount} {queuedCount === 1 ? 'answer' : 'answers'} now
                </Button>
              ) : null}
            </div>
            {renewError ? <p className="student-error" role="alert">{renewError}</p> : null}
          </div>
        ) : null}
        {(syncedResults.length > 0 || syncedVersionChanged.length > 0) && onDismissSyncSummary ? (
          <LazyPanelBoundary label="Sync summary">
            <ReconnectSyncSummary
              syncedResults={syncedResults}
              versionChanged={syncedVersionChanged}
              onDismiss={onDismissSyncSummary}
            />
          </LazyPanelBoundary>
        ) : null}
      </PracticeSessionSummary>
    );
  }

  if (mode === 'daily' && answers.length === 0) {
    return (
      <PracticeSessionSummary
        headerLabel={LABEL.daily}
        mode="daily"
        heading="You have answered everything available."
        actions={
          <>
            <LinkButton href="/" size="lg" className="student-cta">Back to home</LinkButton>
            <LinkButton href="/bank" variant="secondary" size="lg" className="student-cta">Practise a subject</LinkButton>
          </>
        }
      >
        <p className="student-muted">
          New questions appear as they pass review. Questions you missed come back tomorrow; ones you knew come back later.
        </p>
      </PracticeSessionSummary>
    );
  }

  const shownRight = diagnostic?.result ? diagnostic.result.correct : right;
  const shownTotal = diagnostic?.result ? diagnostic.result.answered : answers.length;
  const byConf = diagnostic?.result?.byConfidence;
  const weakestSubjects = (diagnostic?.result?.bySubject ?? [])
    .slice()
    .sort((a, b) => (a.answered ? a.correct / a.answered : 1) - (b.answered ? b.correct / b.answered : 1))
    .slice(0, 3);

  const heading =
    mode === 'diagnostic' ? (
      <>Your starting line: {shownRight} of {shownTotal} right.</>
    ) : mode === 'recheck' ? (
      'Recheck done.'
    ) : (
      <>{right} of {answers.length} right.</>
    );

  return (
    <PracticeSessionSummary
      headerLabel={LABEL[mode]}
      mode={mode}
      mark={
        shownTotal > 0 ? (
          <LazyPanelBoundary silent>
            <ExaminerScoreMark score={shownRight} total={shownTotal} />
          </LazyPanelBoundary>
        ) : null
      }
      eyebrow={mode === 'daily' && !extra ? <p className="ui-caption student-muted">Today’s paper is done.</p> : null}
      heading={heading}
      actions={
        <>
          {mode === 'daily' ? (
            <LinkButton href="/" size="lg" className="student-cta">Done for today</LinkButton>
          ) : mode === 'blind' ? (
            <LinkButton href="/" size="lg" className="student-cta">Back to home</LinkButton>
          ) : mode === 'diagnostic' ? (
            <LinkButton href="/practice" size="lg" className="student-cta">Start today’s paper</LinkButton>
          ) : (
            <LinkButton href="/progress" size="lg" className="student-cta">See your progress</LinkButton>
          )}
          {mode === 'daily' ? (
            <LinkButton href="/practice?extra=1" variant="secondary" size="lg" className="student-cta">
              {extra ? 'Another extra set' : 'Extra practice'}
            </LinkButton>
          ) : mode === 'diagnostic' ? (
            <LinkButton href="/progress" variant="secondary" size="lg" className="student-cta">See my mark sheet</LinkButton>
          ) : (
            <LinkButton href="/bank" variant="secondary" size="lg" className="student-cta">Practise a subject</LinkButton>
          )}
        </>
      }
      afterActions={
        isAnonymous && canUpgradeEmail && !preview ? (
          <GuestSaveSummaryStrip />
        ) : null
      }
    >
      {mode === 'diagnostic' ? (
        <>
          <p className="student-muted">
            Today’s paper is built from these answers. Recheck opens 30 days from today so you can see what stuck on the same questions.
          </p>
          {byConf ? (
            <div
              className="msheet-table-wrap"
              role="group"
              tabIndex={0}
              aria-label="Answers by how sure you were, scrollable table"
            >
              <table className="student-table">
                <caption className="ui-small student-muted">Answers by how sure you were</caption>
                <thead>
                  <tr>
                    <th scope="col">Confidence</th>
                    <th scope="col">Right</th>
                    <th scope="col">Wrong</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Sure</th>
                    <td className="ui-num">{byConf.sure.right}</td>
                    <td className={`ui-num${byConf.sure.wrong > 0 ? ' msheet-pen' : ''}`}>{byConf.sure.wrong}</td>
                  </tr>
                  <tr>
                    <th scope="row">Unsure</th>
                    <td className="ui-num">{byConf.unsure.right}</td>
                    <td className="ui-num">{byConf.unsure.wrong}</td>
                  </tr>
                  <tr>
                    <th scope="row">Guess</th>
                    <td className="ui-num">{byConf.guess.right}</td>
                    <td className="ui-num">{byConf.guess.wrong}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : null}
          {weakestSubjects.length > 0 ? (
            <div className="student-section">
              <h2 className="ui-heading">Subjects to watch</h2>
              <ul className="student-list">
                {weakestSubjects.map((s) => (
                  <li key={s.subject} className="student-row">
                    <span className="student-row__title">{s.subject}</span>
                    <span className="ui-small ui-num">{s.correct} / {s.answered}</span>
                  </li>
                ))}
              </ul>
              <p className="ui-small student-muted">1 question a subject is a hint, not a verdict.</p>
            </div>
          ) : null}
          <p className="student-muted">
            Your exam sets the marking. <Link href="/settings" className="student-link">Pick NEET-PG or INI-CET in Settings</Link>.
          </p>
          {diagnostic?.result && diagnostic.result.answered < diagnostic.result.total ? (
            <p className="student-muted">{diagnostic.result.total - diagnostic.result.answered} questions were not scored because they have since been retired.</p>
          ) : null}
        </>
      ) : mode === 'recheck' ? (
        <>
          <p>{shownRight} of {shownTotal} checked answers right across all sittings.</p>
          <LazyPanelBoundary label="Recheck comparison">
            <PairedRecall comparison={diagnostic?.comparison ?? null} />
          </LazyPanelBoundary>
        </>
      ) : (
        <p className="student-muted">Missed questions come back tomorrow. Ones you knew come back later, further apart.</p>
      )}
      {answers.length > 0 ? (
        <LazyPanelBoundary silent>
          <AnswerStrip answers={answers} />
        </LazyPanelBoundary>
      ) : null}
      {sureWrong.length > 0 ? (
        <p>
          {sureWrong.length === 1 ? '1 trap' : `${sureWrong.length} traps`}: you were sure but wrong on {sureWrong.join(', ')}.{' '}
          {sureWrong.length === 1 ? 'It comes' : 'They come'} back tomorrow.
        </p>
      ) : null}
    </PracticeSessionSummary>
  );
}

export function TargetedSummary({
  mode,
  title,
  answers,
  origin,
  secondaryAction,
  isAnonymous = false,
  canUpgradeEmail = false,
  preview = false,
}: {
  mode: QuizMode;
  title?: string;
  answers: QuizAnswer[];
  origin: SessionOrigin;
  secondaryAction?: SessionSecondaryAction;
  isAnonymous?: boolean;
  canUpgradeEmail?: boolean;
  preview?: boolean;
}) {
  const right = answers.filter((a) => a.correct).length;
  const sureWrong = [...new Set(answers.filter((a) => !a.correct && a.sure).map((a) => a.title))];
  const sessionTitle = title ?? LABEL[mode];

  return (
    <PracticeSessionSummary
      headerLabel={sessionTitle}
      exitHref={origin.href}
      mode={mode}
      mark={
        answers.length > 0 ? (
          <LazyPanelBoundary silent>
            <ExaminerScoreMark score={right} total={answers.length} />
          </LazyPanelBoundary>
        ) : null
      }
      eyebrow={title ? <p className="ui-caption student-muted">{title}</p> : null}
      heading={
        answers.length > 0 ? (
          <>
            {right} of {answers.length} right.
          </>
        ) : (
          'Session finished.'
        )
      }
      actions={
        <>
          <LinkButton href={origin.href} size="lg" className="student-cta">
            {origin.label}
          </LinkButton>
          {secondaryAction ? (
            secondaryAction.reload ? (
              <a href={secondaryAction.href} className={buttonClassName('secondary', 'lg', 'student-cta')}>
                {secondaryAction.label}
              </a>
            ) : (
              <LinkButton href={secondaryAction.href} variant="secondary" size="lg" className="student-cta">
                {secondaryAction.label}
              </LinkButton>
            )
          ) : null}
        </>
      }
      afterActions={
        answers.length > 0 && isAnonymous && canUpgradeEmail && !preview ? (
          <GuestSaveSummaryStrip />
        ) : null
      }
    >
      {answers.length > 0 ? (
        <>
          <p className="student-muted">Missed questions come back tomorrow. Ones you knew come back later, further apart.</p>
          <LazyPanelBoundary silent>
            <AnswerStrip answers={answers} />
          </LazyPanelBoundary>
          {sureWrong.length > 0 ? (
            <p>
              {sureWrong.length === 1 ? '1 trap' : `${sureWrong.length} traps`}: you were sure but wrong on {sureWrong.join(', ')}.{' '}
              {sureWrong.length === 1 ? 'It comes' : 'They come'} back tomorrow.
            </p>
          ) : null}
        </>
      ) : null}
    </PracticeSessionSummary>
  );
}

type CustomReplayConfig = {
  subjects: string[] | null;
  concepts?: string[] | null;
  sources: BankSource[];
  difficulty: BankDifficulty;
  savedTags: string[] | null;
  checkpointSize: SetSize;
  blockSize?: number | null;
  durationMinutes?: number | null;
};

export function BankSummary({
  answers,
  runAnswered,
  runWrong,
  heldInScope = 0,
  nextHref,
  backHref = '/bank',
  bank,
  customReplay,
  customReplayCram = false,
  customReplayDueDays,
  timedOut = false,
  timedTutor = null,
  onCreateCustomRun,
  isAnonymous = false,
  canUpgradeEmail = false,
  preview = false,
}: {
  answers: QuizAnswer[];
  runAnswered?: number;
  /** Paged runs: answers in the whole run that were wrong (they stay wrong after the run ends). */
  runWrong?: number;
  /** Paged runs: questions in scope held back by an unfinished baseline or recheck. */
  heldInScope?: number;
  nextHref?: string;
  backHref?: string;
  bank?: BankContext;
  /** Custom-set replay scope when creating a new tracked server run instead of following a stateless link. */
  customReplay?: CustomReplayConfig;
  customReplayCram?: boolean;
  customReplayDueDays?: DueDaysWindow;
  timedOut?: boolean;
  timedTutor?: {blockSize: number; durationMinutes: number; remainingMs: number} | null;
  onCreateCustomRun?: StudentActions['createCustomRunAction'];
  isAnonymous?: boolean;
  canUpgradeEmail?: boolean;
  preview?: boolean;
}) {
  const router = useRouter();
  const [replaying, setReplaying] = useState(false);
  const [replayError, setReplayError] = useState<string | null>(null);
  const [isReplayPending, startReplayTransition] = useTransition();
  const replayingRef = useRef(false);

  const right = answers.filter((a) => a.correct).length;
  const filter = bank?.filter ?? 'all';
  const {left, showNextBatch, nextCount} = resolveBankSummaryNextBatch({
    nextHref,
    startLeft: bank?.left ?? null,
    answeredCount: answers.length,
    rightCount: right,
    filter,
  });
  const back = bank?.backHref ?? backHref;
  const backLabel = bank?.backLabel ?? 'Back';
  const scope = bank?.scopeName ?? 'this set';
  const nextConcept = bank?.nextConcept ?? null;
  const again = bank?.againHref ?? null;
  const replayBusy = replaying || isReplayPending;
  const canReplay = Boolean(customReplay || again);
  const hasPrimaryAction = showNextBatch || (left === 0 && Boolean(nextConcept || canReplay));

  async function handleCustomReplay() {
    if (!customReplay || !onCreateCustomRun || replayingRef.current || replaying || isReplayPending) return;
    replayingRef.current = true;
    setReplaying(true);
    setReplayError(null);
    try {
      const res = await onCreateCustomRun({
        subjects: customReplay.subjects,
        concepts: customReplay.concepts,
        sources: customReplay.sources,
        difficulty: customReplay.difficulty,
        savedTags: customReplay.savedTags,
        checkpointSize: customReplay.checkpointSize,
        ...(customReplayCram ? {cram: true} : {}),
        ...(customReplayDueDays ? {dueDays: customReplayDueDays} : {}),
        ...(customReplay.blockSize != null && customReplay.durationMinutes != null
          ? {blockSize: customReplay.blockSize, durationMinutes: customReplay.durationMinutes}
          : {}),
      });
      if (!res.ok || !res.data?.runId) {
        replayingRef.current = false;
        setReplaying(false);
        setReplayError(res.ok ? 'Could not start this custom set again. Try again.' : res.message);
        return;
      }
      startReplayTransition(() => {
        router.push(customRunHref(res.data.runId));
      });
    } catch {
      replayingRef.current = false;
      setReplaying(false);
      setReplayError('Could not start this custom set again. Try again.');
    }
  }

  const actions = (
    <>
      {showNextBatch && nextHref ? (
        <a href={nextHref} className={buttonClassName('primary', 'lg', 'student-cta')}>
          {`Next ${fmt(nextCount)} ${nextCount === 1 ? 'question' : 'questions'}`}
        </a>
      ) : null}
      {left === 0 && nextConcept ? (
        <a href={nextConcept.href} className={buttonClassName('primary', 'lg', 'student-cta')}>
          Next concept: {nextConcept.title}
        </a>
      ) : null}
      {left === 0 && customReplay ? (
        <Button
          variant={nextConcept ? 'secondary' : 'primary'}
          size="lg"
          className="student-cta"
          loading={replayBusy}
          disabled={replayBusy}
          onClick={() => void handleCustomReplay()}
        >
          Practise {scope} again
        </Button>
      ) : left === 0 && again ? (
        <a href={again} className={buttonClassName(nextConcept ? 'secondary' : 'primary', 'lg', 'student-cta')}>
          Practise {scope} again
        </a>
      ) : null}
      <LinkButton href={back} variant={hasPrimaryAction ? 'secondary' : 'primary'} size="lg" className="student-cta">
        {backLabel}
      </LinkButton>
    </>
  );

  if (answers.length === 0) {
    return (
      <PracticeSessionSummary
        headerLabel={timedTutor ? 'Timed tutor' : LABEL.bank}
        exitHref={back}
        mode="bank"
        eyebrow={timedOut && timedTutor ? <p className="ui-caption student-muted">Time’s up · {timedTutor.durationMinutes} min timed tutor</p> : null}
        heading={
          timedOut
            ? 'Time’s up.'
            : filter === 'wrong'
              ? 'No mistakes to fix here.'
              : filter === 'unseen'
                ? `You have answered every question in ${scope}.`
                : 'No questions here.'
        }
        actions={actions}
      >
        {timedOut && timedTutor ? (
          <p className="student-muted">
            Your {timedTutor.durationMinutes}-minute timed tutor block ended before any questions were checked.
          </p>
        ) : heldInScope > 0 ? (
          <p className="student-muted">
            {heldInScope === 1 ? '1 question here is' : `${fmt(heldInScope)} questions here are`} in your unfinished baseline or recheck, so{' '}
            {heldInScope === 1 ? 'it is' : 'they are'} held back until you finish it.{' '}
            <Link href="/" className="student-link">Back to Home</Link>
          </p>
        ) : (
          <p className="student-muted">
            {filter === 'all' ? 'No question on this has been released yet. Pick a different subject or concept.' : 'Pick what to do next.'}
          </p>
        )}
        {replayError ? (
          <p className="student-error" role="alert">
            {replayError}
          </p>
        ) : null}
      </PracticeSessionSummary>
    );
  }

  return (
    <PracticeSessionSummary
      headerLabel={timedTutor ? 'Timed tutor' : LABEL.bank}
      exitHref={back}
      mode="bank"
      mark={
        <LazyPanelBoundary silent>
          <ExaminerScoreMark score={right} total={answers.length} />
        </LazyPanelBoundary>
      }
      eyebrow={
        timedTutor ? (
          <p className="ui-caption student-muted ui-num">
            {timedOut
              ? `Time’s up · ${timedTutor.durationMinutes} min timed tutor`
              : `Timed tutor complete · ${formatCountdownClock(timedTutor.remainingMs)} left`}
          </p>
        ) : null
      }
      heading={
        <>
          {right} of {answers.length} right.
        </>
      }
      actions={actions}
      afterActions={
        isAnonymous && canUpgradeEmail && !preview ? (
          <GuestSaveSummaryStrip />
        ) : null
      }
    >
      {runAnswered && runAnswered > answers.length ? (
        <p className="student-muted ui-num">{fmt(runAnswered)} answered in this run.</p>
      ) : null}
      <LazyPanelBoundary silent>
        <AnswerStrip answers={answers} />
      </LazyPanelBoundary>
      <p className="student-muted">
        {timedTutor
          ? timedOut
            ? `Your ${timedTutor.durationMinutes}-minute timed tutor block ended. Missed questions also come back in today’s paper.`
            : `You completed this ${fmt(timedTutor.blockSize)}-question timed tutor block. Missed questions also come back in today’s paper.`
          : left === 0
            ? filter === 'wrong'
              ? runWrong && runWrong > 0
                ? `You have been through every mistake in ${scope}. ${fmt(runWrong)} ${runWrong === 1 ? 'is' : 'are'} still wrong and ${runWrong === 1 ? 'comes' : 'come'} back in today’s paper.`
                : `That clears the mistakes in ${scope}.`
              : `You have answered every question in ${scope}.`
            : left === null
              ? 'Missed questions also come back in today’s paper.'
              : `${fmt(left)} ${filter === 'wrong' ? 'to fix' : 'new'} left in ${scope}. Missed questions also come back in today’s paper.`}
      </p>
      {replayError ? (
        <p className="student-error" role="alert">
          {replayError}
        </p>
      ) : null}
    </PracticeSessionSummary>
  );
}
