'use client';

import {useState, useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {Button, LinkButton} from '../ui/Button';
import type {BookmarkTag} from '../../lib/bookmark-tags';
import {
  customRunAccuracyPct,
  customRunHref,
  formatCountdownClock,
  formatCustomRunTitle,
  formatRelativeTime,
  isTimedTutorRun,
  type CustomRun,
} from '../../lib/custom-runs';
import type {StudentActions} from './actions';
import {useStudentActions} from './actions-context';

const n = (x: number) => x.toLocaleString('en-IN');

export type RecentCustomSetsActions = Pick<StudentActions, 'createCustomRunAction' | 'dismissCustomRunAction'>;

export function RecentCustomSets({
  initialRuns,
  tags,
  nowMs,
  preview = false,
  actions,
}: {
  initialRuns: ReadonlyArray<CustomRun>;
  tags?: ReadonlyArray<Pick<BookmarkTag, 'key' | 'label'>>;
  nowMs?: number;
  preview?: boolean;
  actions?: RecentCustomSetsActions;
}) {
  const router = useRouter();
  const {actions: ctxActions} = useStudentActions();
  const act: RecentCustomSetsActions = actions ?? ctxActions;
  const [runs, setRuns] = useState<CustomRun[]>(() => [...initialRuns]);
  const [dismissingIds, setDismissingIds] = useState<Record<string, boolean>>({});
  const [restartingId, setRestartingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (runs.length === 0) return null;

  async function handleDismiss(runId: string) {
    if (dismissingIds[runId]) return;
    setDismissingIds((prev) => ({...prev, [runId]: true}));
    setError(null);
    try {
      const res = await act.dismissCustomRunAction(runId);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setRuns((prev) => prev.filter((r) => r.runId !== runId));
    } catch {
      setError('Could not dismiss this custom set. Check your connection and try again.');
    } finally {
      setDismissingIds((prev) => {
        const next = {...prev};
        delete next[runId];
        return next;
      });
    }
  }

  async function handleStartAgain(run: CustomRun) {
    if (restartingId || isPending) return;
    setRestartingId(run.runId);
    setError(null);
    let navigated = false;
    try {
      const res = await act.createCustomRunAction({
        subjects: run.subjects,
        concepts: run.concepts ?? null,
        sources: run.sources,
        difficulty: run.difficulty,
        savedTags: run.savedTags ?? null,
        checkpointSize: run.checkpointSize,
        cram: run.cram,
        dueDays: run.dueDays,
        ...(isTimedTutorRun(run)
          ? {blockSize: run.blockSize, durationMinutes: run.durationMinutes}
          : {}),
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      if (preview) {
        return;
      }
      navigated = true;
      startTransition(() => {
        router.push(customRunHref(res.data.runId));
      });
    } catch {
      setError('Could not start this custom set again. Check your connection and try again.');
    } finally {
      if (!navigated) {
        setRestartingId(null);
      }
    }
  }

  return (
    <section className="rd-recent-runs" aria-labelledby="recent-custom-sets-heading">
      <div className="rd-recent-runs__head">
        <h2 id="recent-custom-sets-heading" className="rd-recent-runs__heading">
          Recent custom sets
        </h2>
      </div>

      {error ? (
        <p className="ui-small rd-recent-runs__error" role="alert">
          {error}
        </p>
      ) : null}

      <ul className="rd-recent-runs__list">
        {runs.map((run) => {
          const title = formatCustomRunTitle(run, tags);
          const rel = formatRelativeTime(run.completedAt ?? run.updatedAt, nowMs);
          const dismissing = Boolean(dismissingIds[run.runId]);
          const restarting = restartingId === run.runId;
          const pct = customRunAccuracyPct(run.answeredCount, run.correctCount);
          const timedBlockSize = isTimedTutorRun(run) ? run.blockSize : null;
          const timedDurationMin = isTimedTutorRun(run) ? run.durationMinutes : null;

          return (
            <li key={run.runId} className="rd-recent-runs__row">
              <div className="rd-recent-runs__info">
                <p className="rd-recent-runs__title">{title}</p>
                {run.status === 'active' ? (
                  <p className="rd-recent-runs__meta rd-num">
                    {timedBlockSize !== null ? (
                      <>
                        Paused · Timed tutor · {n(run.answeredCount)}/{n(timedBlockSize)} answered
                        {run.remainingMs != null ? ` · ${formatCountdownClock(run.remainingMs)} left` : ''}
                      </>
                    ) : (
                      <>
                        Paused · {n(run.answeredCount)} answered · Checkpoint {run.checkpointSize}
                      </>
                    )}
                    {rel ? ` · Updated ${rel}` : ''}
                  </p>
                ) : (
                  <p className="rd-recent-runs__meta rd-num">
                    Completed{timedBlockSize !== null && timedDurationMin !== null ? ` · Timed tutor (${n(timedBlockSize)} Q, ${timedDurationMin} min)` : ''} ·{' '}
                    {pct !== null ? (
                      <>
                        {n(run.correctCount)}/{n(run.answeredCount)} right (
                        <span className="rd-recent-runs__pct">{pct}%</span>)
                      </>
                    ) : (
                      '0 answered'
                    )}
                    {rel ? ` · ${rel}` : ''}
                  </p>
                )}
              </div>

              <div className="rd-recent-runs__actions">
                {run.status === 'active' ? (
                  <>
                    <LinkButton
                      href={preview ? '#' : customRunHref(run.runId)}
                      variant="primary"
                      size="md"
                    >
                      Resume
                    </LinkButton>
                    <Button
                      variant="ghost"
                      size="md"
                      disabled={dismissing}
                      aria-label={dismissing ? undefined : `Dismiss ${title}`}
                      onClick={() => void handleDismiss(run.runId)}
                    >
                      {dismissing ? 'Dismissing…' : 'Dismiss'}
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="secondary"
                    size="md"
                    loading={restarting}
                    disabled={Boolean(restartingId) || isPending}
                    onClick={() => void handleStartAgain(run)}
                  >
                    Start again
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
