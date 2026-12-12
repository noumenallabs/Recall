import Link from 'next/link';
import {ActiveNibCaret, ExitMarginArrow, ModeEmblem} from '../svg/ExamPrimitives';
import type {SessionMode} from '../svg/ExamPrimitives';

/**
 * The top row of a focus-mode session (study, trap-hunt). Exit returns to Today, or to `exitHref`.
 * The segmented bar is shown only when the session has a known length.
 */
export function FocusHeader({
  label,
  done,
  total,
  exitHref = '/',
  mode,
}: {
  label: string;
  done?: number;
  total?: number;
  exitHref?: string;
  mode?: SessionMode;
}) {
  const segmented = done !== undefined && total !== undefined && total > 0;
  return (
    <div className="focus-header">
      <Link href={exitHref} className="focus-exit" style={{display: 'inline-flex', alignItems: 'center', gap: 6}}>
        <ExitMarginArrow size={16} />
        <span>Exit</span>
      </Link>
      {mode ? <ModeEmblem mode={mode} size={18} /> : null}
      {segmented ? (
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          aria-valuetext={`${done} of ${total} done`}
          className="focus-segments"
        >
          {Array.from({length: total}, (_, i) => {
            const state = i < done ? 'done' : i === done ? 'current' : 'todo';
            return (
              <span key={i} data-state={state} style={{position: 'relative'}}>
                {state === 'current' ? (
                  <ActiveNibCaret
                    size={8}
                    className="focus-segments__nib"
                  />
                ) : null}
              </span>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
