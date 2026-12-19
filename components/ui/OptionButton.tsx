import {forwardRef} from 'react';
import type {ButtonHTMLAttributes, ReactNode} from 'react';
import {Check, X} from 'lucide-react';
import {cx} from './cx';

export type OptionState = 'idle' | 'selected' | 'correct' | 'wrong' | 'dimmed';

export type OptionButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> & {
  letter: string;
  state?: OptionState;
  ringedWrong?: boolean;
  compact?: boolean;
  children: ReactNode;
};

const STATE_LABEL: Partial<Record<OptionState, string>> = {
  correct: 'Correct answer',
  wrong: 'Your answer, incorrect',
};

export const OptionButton = forwardRef<HTMLButtonElement, OptionButtonProps>(function OptionButton(
  {letter, state = 'idle', ringedWrong = false, compact = false, children, className, role, ...rest},
  ref,
) {
  const isCheckableRole = role === 'radio' || role === 'checkbox';
  const pressed = isCheckableRole ? undefined : state === 'idle' ? false : state === 'selected' ? true : undefined;
  const hidden = STATE_LABEL[state];
  return (
    <button
      ref={ref}
      type="button"
      role={role}
      className={cx('ui-option q2-option', compact && 'q2-option--compact', className)}
      data-state={state}
      data-ringed-wrong={ringedWrong && state === 'wrong' ? 'true' : undefined}
      aria-pressed={pressed}
      {...rest}
    >
      <span className="ui-option__letter q2-option__letter" aria-hidden="true">
        {letter}
      </span>
      <span className="ui-option__text q2-option__text">{children}</span>
      {state === 'correct' ? (
        <span className="ui-option__mark">
          <Check size={18} strokeWidth={2.2} aria-hidden="true" />
          <span className="sr-only">{hidden}</span>
        </span>
      ) : null}
      {state === 'wrong' ? (
        <span className="ui-option__mark">
          <X size={16} strokeWidth={2.2} aria-hidden="true" />
          <span className="sr-only">{hidden}</span>
        </span>
      ) : null}
    </button>
  );
});
