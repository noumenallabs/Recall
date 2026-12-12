import {forwardRef} from 'react';
import type {ButtonHTMLAttributes, ReactNode} from 'react';
import {OmrOptionRing, VerdictCheck, VerdictCross} from '../svg/ExamPrimitives';
import {cx} from './cx';

export type OptionState = 'idle' | 'selected' | 'correct' | 'wrong' | 'dimmed';

export type OptionButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> & {
  letter: string;
  state?: OptionState;
  ringedWrong?: boolean;
  children: ReactNode;
};

const STATE_LABEL: Partial<Record<OptionState, string>> = {
  correct: 'Correct answer',
  wrong: 'Your answer, incorrect',
};

export const OptionButton = forwardRef<HTMLButtonElement, OptionButtonProps>(function OptionButton(
  {letter, state = 'idle', ringedWrong = false, children, className, role, ...rest},
  ref,
) {
  const isCheckableRole = role === 'radio' || role === 'checkbox';
  const pressed = isCheckableRole ? undefined : state === 'idle' ? false : state === 'selected' ? true : undefined;
  const hidden = STATE_LABEL[state];
  const ringState = state === 'dimmed' ? 'idle' : state;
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
      <span className="ui-option__letter omr-ring-wrap" aria-hidden="true">
        <OmrOptionRing
          size={28}
          state={ringState}
          animate={state === 'selected'}
          className="omr-ring-wrap__svg"
        />
        <span className="omr-ring-wrap__letter" style={{position: 'absolute'}}>{letter}</span>
      </span>
      <span className="ui-option__text">{children}</span>
      {state === 'correct' ? (
        <span className="ui-option__mark">
          <VerdictCheck size={20} animate />
          <span className="sr-only">{hidden}</span>
        </span>
      ) : null}
      {state === 'wrong' ? (
        <span className="ui-option__mark">
          <VerdictCross size={20} ringed={ringedWrong} animate />
          <span className="sr-only">{hidden}</span>
        </span>
      ) : null}
    </button>
  );
});
