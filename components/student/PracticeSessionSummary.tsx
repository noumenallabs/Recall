'use client';

import type {MouseEvent, ReactNode} from 'react';
import type {SessionMode} from '../svg/ExamPrimitives';
import {FocusHeader} from './FocusHeader';

/** Shared completion / checkpoint summary layout across all practice modes. */
export function PracticeSessionSummary({
  headerLabel,
  exitHref,
  onExitClick,
  exitNotice,
  mode,
  mark,
  eyebrow,
  heading,
  children,
  actions,
  afterActions,
}: {
  headerLabel: string;
  exitHref?: string;
  onExitClick?: (e: MouseEvent<HTMLAnchorElement>) => void;
  exitNotice?: string | null;
  mode: SessionMode;
  mark?: ReactNode;
  eyebrow?: ReactNode;
  heading: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  afterActions?: ReactNode;
}) {
  return (
    <div className="student-stack focus-session" data-practice-summary="">
      <FocusHeader label={headerLabel} exitHref={exitHref} onExitClick={onExitClick} mode={mode} />
      {exitNotice ? (
        <p className="ui-small student-muted" role="status" aria-live="polite">
          {exitNotice}
        </p>
      ) : null}
      {mark}
      {eyebrow}
      <h1 className="student-h1">{heading}</h1>
      {children}
      {actions ? <div className="student-cta-group">{actions}</div> : null}
      {afterActions}
    </div>
  );
}
