import Link from 'next/link';

/**
 * The top row of a focus-mode session (study, trap-hunt). Exit returns to Today, or to `exitHref`.
 * The segmented bar is shown only when the session has a known length.
 */
export function FocusHeader({label, done, total, exitHref = '/'}: {label: string; done?: number; total?: number; exitHref?: string}) {
  const segmented = done !== undefined && total !== undefined && total > 0;
  return (
    <div className="focus-header">
      <Link href={exitHref} className="focus-exit">Exit</Link>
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
          {Array.from({length: total}, (_, i) => (
            <span key={i} data-state={i < done ? 'done' : i === done ? 'current' : 'todo'} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
