import type {MouseEvent} from 'react';
import Link from 'next/link';
import {Timer, X} from 'lucide-react';
import {clampElapsedMs, formatQuestionDuration} from '../../lib/pacing';
import type {SessionMode} from '../svg/ExamPrimitives';
import {ExamTools} from './ExamTools';
import {ReadingControlsButton} from './ReadingControlsButton';

/**
 * Round 2 paper header (56px):
 * X close button (44px, "Leave paper", or "Leave baseline" on the baseline), segmented progress strip (4px tall, 3px gaps:
 * done --accent, current --ink, rest --line), "{n}/{total}" count, and compact Labs/Calc exam-tool toggles on the right.
 * For paged runs, displays the run status ("Question 34 · 1,218 left in Medicine") alongside the stretch bar.
 */
export function FocusHeader({
  label,
  done,
  current,
  total,
  exitHref = '/',
  onExitClick,
  mode,
  runStatus,
  showTools,
  elapsedMs,
  targetSeconds,
}: {
  label: string;
  done?: number;
  /** Zero-based index of the question on screen. Defaults to `done`; pass it when a revealed
   * answer already counts as done, so the number never runs ahead of the question shown. */
  current?: number;
  total?: number;
  exitHref?: string;
  onExitClick?: (e: MouseEvent<HTMLAnchorElement>) => void;
  mode?: SessionMode;
  /** Paged run status text, e.g. "Question 34 · 1,218 left in Medicine". */
  runStatus?: string;
  /** Show Labs and Calc exam-tool toggles. Defaults to true when progress is shown (active sessions). */
  showTools?: boolean;
  /** Live or frozen question elapsed time in milliseconds. Null/undefined hides the stopwatch pill. */
  elapsedMs?: number | null;
  /** Target pace per question in seconds (e.g. 63s for NEET-PG, 54s for INI-CET). */
  targetSeconds?: number;
}) {
  const segmented = done !== undefined && total !== undefined && total > 0;
  const toolsVisible = showTools ?? segmented;
  const currentNum = segmented ? Math.min((current ?? done) + 1, total) : 0;
  const useContinuousBar = segmented && total > 25;
  const ratio = segmented ? Math.min(1, Math.max(0, done / total)) : 0;
  const clampedElapsedMs = clampElapsedMs(elapsedMs);
  const timerLabel = clampedElapsedMs !== null ? formatQuestionDuration(clampedElapsedMs) : null;
  const isOvertime =
    clampedElapsedMs !== null &&
    typeof targetSeconds === 'number' &&
    targetSeconds > 0 &&
    clampedElapsedMs > targetSeconds * 1000;
  const timerPill = timerLabel ? (
    <span
      className="q2-header__timer ui-num"
      data-overtime={isOvertime ? 'true' : undefined}
      aria-label={`Question time ${timerLabel}${isOvertime ? ', over target pace' : ''}`}
    >
      <Timer size={13} strokeWidth={2} aria-hidden="true" focusable="false" />
      <span>{timerLabel}</span>
    </span>
  ) : null;

  return (
    <header className={`q2-header${runStatus ? ' q2-header--paged' : ''}`}>
      <Link
        href={exitHref}
        onClick={onExitClick}
        className="q2-header__close"
        aria-label={mode === 'diagnostic' ? 'Leave baseline' : 'Leave paper'}
      >
        <X size={22} strokeWidth={1.7} aria-hidden="true" focusable="false" />
      </Link>
      {runStatus ? (
        <div className="q2-header__run">
          <p className="q2-header__run-status ui-num">{runStatus}</p>
          {segmented ? (
            useContinuousBar ? (
              <div
                role="progressbar"
                aria-label={label}
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={done}
                aria-valuetext={`${done} of ${total} in this stretch`}
                className="q2-header__bar"
              >
                <span className="q2-header__bar-fill" style={{transform: `scaleX(${ratio})`}} />
              </div>
            ) : (
              <div
                role="progressbar"
                aria-label={label}
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={done}
                aria-valuetext={`${done} of ${total} in this stretch`}
                className="q2-header__segments"
                style={{gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))`}}
              >
                {Array.from({length: total}, (_, i) => {
                  const state = i < done ? 'done' : i === done ? 'current' : 'todo';
                  return <span key={i} className="q2-header__seg" data-state={state} />;
                })}
              </div>
            )
          ) : null}
        </div>
      ) : null}
      {runStatus && segmented ? (
        <>
          <span className="q2-header__count ui-num" aria-hidden="true">
            {currentNum}/{total}
          </span>
          {timerPill}
        </>
      ) : null}
      {!runStatus && segmented ? (
        <>
          <div
            role="progressbar"
            aria-label={label}
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
            aria-valuetext={`${done} of ${total} done`}
            className="q2-header__segments"
            style={{gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))`}}
          >
            {Array.from({length: total}, (_, i) => {
              const state = i < done ? 'done' : i === done ? 'current' : 'todo';
              return <span key={i} className="q2-header__seg" data-state={state} />;
            })}
          </div>
          <span className="q2-header__count ui-num" aria-hidden="true">
            {currentNum}/{total}
          </span>
          {timerPill}
        </>
      ) : null}
      {!segmented ? timerPill : null}
      <div className="q2-header__actions">
        <ReadingControlsButton />
        {toolsVisible ? <ExamTools /> : null}
      </div>
    </header>
  );
}
