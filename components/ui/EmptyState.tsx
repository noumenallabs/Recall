import type {ReactNode} from 'react';
import {cx} from './cx';

export type EmptyStateProps = {
  title: ReactNode;
  body?: ReactNode;
  action?: ReactNode;
  className?: string;
};

export function EmptyState({title, body, action, className}: EmptyStateProps) {
  return (
    <section className={cx('ui-empty', className)}>
      <h2 className="ui-empty__title">{title}</h2>
      {body ? <p className="ui-empty__body">{body}</p> : null}
      {action ? <div className="ui-empty__action">{action}</div> : null}
    </section>
  );
}
