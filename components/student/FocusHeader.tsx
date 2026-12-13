import Link from 'next/link';
import {X} from 'lucide-react';
import type {SessionMode} from '../svg/ExamPrimitives';

/**
 * Round 2 paper header (56px):
 * X close button (44px, "Leave paper", or "Leave baseline" on the baseline), segmented progress strip (4px tall, 3px gaps:
 * done --accent, current --ink, rest --line), and "{n}/{total}" on the right.
 */
export function FocusHeader({
  label,
  done,
  current,
  total,
  exitHref = '/',
  mode,
}: {
  label: string;
  done?: number;
  /** Zero-based index of the question on screen. Defaults to `done`; pass it when a revealed
   * answer already counts as done, so the number never runs ahead of the question shown. */
  current?: number;
  total?: number;
  exitHref?: string;
  mode?: SessionMode;
}) {
  const segmented = done !== undefined && total !== undefined && total > 0;
  const currentNum = segmented ? Math.min((current ?? done) + 1, total) : 0;

  return (
    <header className="q2-header">
      <Link href={exitHref} className="q2-header__close" aria-label={mode === 'diagnostic' ? 'Leave baseline' : 'Leave paper'}>
        <X size={22} strokeWidth={1.7} aria-hidden="true" focusable="false" />
      </Link>
      {segmented ? (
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
        </>
      ) : null}
    </header>
  );
}
