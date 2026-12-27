import type { ReactNode } from "react";
import { cx } from "./cx";

export type EmptyStateProps = {
  title: ReactNode;
  body?: ReactNode;
  action?: ReactNode;
  className?: string;
  /** Use 1 when this is the only heading on the page. */
  headingLevel?: 1 | 2;
};

export function EmptyState({
  title,
  body,
  action,
  className,
  headingLevel = 2,
}: EmptyStateProps) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <section className={cx("ui-empty", className)}>
      <Heading className="ui-empty__title">{title}</Heading>
      {body ? <p className="ui-empty__body">{body}</p> : null}
      {action ? <div className="ui-empty__action">{action}</div> : null}
    </section>
  );
}
