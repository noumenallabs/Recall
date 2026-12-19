import {EmptyState, LinkButton} from '../ui';
import type {SessionMode} from '../svg/ExamPrimitives';
import {FocusHeader} from './FocusHeader';

export type EmptyFocusScreenProps = {
  label: string;
  heading?: string;
  mode?: SessionMode;
  title: string;
  body: string;
  actionHref: string;
  actionLabel: string;
};

/** Shared empty-state scaffold for focus-session student routes. */
export function EmptyFocusScreen({
  label,
  heading = label,
  mode,
  title,
  body,
  actionHref,
  actionLabel,
}: EmptyFocusScreenProps) {
  return (
    <main className="student-main">
      <div className="student-stack focus-session">
        <FocusHeader label={label} mode={mode} />
        <h1 className="student-h1">{heading}</h1>
        <EmptyState
          title={title}
          body={body}
          action={<LinkButton href={actionHref} variant="secondary">{actionLabel}</LinkButton>}
        />
      </div>
    </main>
  );
}
