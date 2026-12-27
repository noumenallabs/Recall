import type { ReactNode } from "react";
import { EmptyState } from "../ui/EmptyState";
import { LinkButton } from "../ui/Button";
import type { SessionMode } from "../svg/ExamPrimitives";
import { FocusHeader } from "./FocusHeader";

export type EmptyFocusScreenProps = {
  label: string;
  heading?: string;
  mode?: SessionMode;
  title: string;
  body: string;
  actionHref: string;
  actionLabel: string;
  /** Optional notice (such as a reconnect sync summary) rendered above the empty state. */
  children?: ReactNode;
  /** Omit the outer <main> wrapper when already rendered inside a <main> landmark. */
  bare?: boolean;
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
  children,
  bare = false,
}: EmptyFocusScreenProps) {
  const inner = (
    <div className="student-stack focus-session">
      <FocusHeader label={label} mode={mode} />
      <h1 className="student-h1">{heading}</h1>
      {children}
      <EmptyState
        title={title}
        body={body}
        action={
          <LinkButton href={actionHref} variant="secondary">
            {actionLabel}
          </LinkButton>
        }
      />
    </div>
  );
  if (bare) return inner;
  return (
    <main id="main-content" tabIndex={-1} className="student-main">
      {inner}
    </main>
  );
}
