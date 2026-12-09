'use client';

import type {ButtonHTMLAttributes, ReactNode} from 'react';
import {Check} from 'lucide-react';
import {cx} from './cx';

export type ChipProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> & {
  /** Whether the chip is on. Rendered as aria-pressed, with a check icon as the non-colour cue. */
  selected: boolean;
  children: ReactNode;
};

export function Chip({selected, children, className, ...rest}: ChipProps) {
  return (
    <button type="button" className={cx('ui-chip', className)} aria-pressed={selected} {...rest}>
      {selected ? <Check size={16} aria-hidden="true" focusable="false" /> : null}
      <span>{children}</span>
    </button>
  );
}

export function Tag({children, className}: {children: ReactNode; className?: string}) {
  return <span className={cx('ui-tag', className)}>{children}</span>;
}
