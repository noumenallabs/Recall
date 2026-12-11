import {forwardRef} from 'react';
import type {ButtonHTMLAttributes, ReactNode} from 'react';
import {Check, X} from 'lucide-react';
import {cx} from './cx';

export type OptionState = 'idle' | 'selected' | 'correct' | 'wrong' | 'dimmed';

export type OptionButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> & {
  letter: string;
  state?: OptionState;
  children: ReactNode;
};

const STATE_LABEL: Partial<Record<OptionState, string>> = {
  correct: 'Correct answer',
  wrong: 'Your answer, incorrect',
};

export const OptionButton = forwardRef<HTMLButtonElement, OptionButtonProps>(function OptionButton(
  {letter, state = 'idle', children, className, role, ...rest},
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
      className={cx('ui-option', className)}
      data-state={state}
      aria-pressed={pressed}
      {...rest}
    >
      <span className="ui-option__letter" aria-hidden="true">{letter}</span>
      <span className="ui-option__text">{children}</span>
      {state === 'correct' ? (
        <span className="ui-option__mark">
          <Check size={20} aria-hidden="true" focusable="false" />
          <span className="sr-only">{hidden}</span>
        </span>
      ) : null}
      {state === 'wrong' ? (
        <span className="ui-option__mark">
          <X size={20} aria-hidden="true" focusable="false" />
          <span className="sr-only">{hidden}</span>
        </span>
      ) : null}
    </button>
  );
});
