'use client';

import {Check} from 'lucide-react';
import type {FocusSegmentState} from './FocusHeader';

export type PracticeNavigatorProps = {
  total: number;
  done: number;
  activeIndex: number;
  getSegmentState: (index: number) => FocusSegmentState;
  isNavigable: (index: number) => boolean;
  onSelect: (index: number) => void;
  variant: 'popover' | 'sheet';
};

function PracticeNavigatorLegend({inline}: {inline?: boolean}) {
  return (
    <div
      className={inline ? 'q2-nav__legend q2-nav__legend--inline' : 'q2-nav__legend'}
      aria-hidden="true"
    >
      <span className="q2-nav__legend-item">
        <i className="q2-nav__dot" data-state="done" />
        Answered
      </span>
      <span className="q2-nav__legend-sep">·</span>
      <span className="q2-nav__legend-item">
        <i className="q2-nav__dot" data-state="current" />
        Current
      </span>
      <span className="q2-nav__legend-sep">·</span>
      <span className="q2-nav__legend-item">
        <i className="q2-nav__dot" data-state="todo" />
        Upcoming
      </span>
    </div>
  );
}

/**
 * Unified 3-state practice question navigator shared between the compact desktop
 * popover (<= 25 questions) and the modal sheet (mobile viewports or > 25 questions).
 */
export function PracticeNavigator({
  total,
  done,
  activeIndex,
  getSegmentState,
  isNavigable,
  onSelect,
  variant,
}: PracticeNavigatorProps) {
  let hasLockedUpcoming = false;
  for (let i = 0; i < total; i += 1) {
    if (!isNavigable(i)) {
      hasLockedUpcoming = true;
      break;
    }
  }

  const grid = (
    <div className={variant === 'sheet' ? 'q2-nav__grid q2-nav__grid--sheet' : 'q2-nav__grid'}>
      {Array.from({length: total}, (_, i) => {
        const state = getSegmentState(i);
        const isCurrent = i === activeIndex;
        const isAnswered = state === 'done';
        const canJump = isNavigable(i);
        const cellState = isCurrent ? 'current' : isAnswered ? 'done' : 'todo';
        const labelState = isCurrent
          ? 'current'
          : isAnswered
            ? 'answered'
            : canJump
              ? 'upcoming'
              : 'locked upcoming';
        return (
          <button
            key={i}
            type="button"
            className="q2-nav__cell ui-num"
            data-state={cellState}
            aria-current={isCurrent ? 'step' : undefined}
            aria-label={`Question ${i + 1}, ${labelState}`}
            disabled={!canJump}
            onClick={() => onSelect(i)}
          >
            <span>{i + 1}</span>
            {isAnswered && !isCurrent ? (
              <Check size={13} strokeWidth={2.2} aria-hidden="true" focusable="false" />
            ) : null}
          </button>
        );
      })}
    </div>
  );

  if (variant === 'sheet') {
    return (
      <div className="q2-nav-sheet__body" data-question-navigator="true">
        <div className="q2-nav-sheet__bar">
          <p className="q2-nav-sheet__meta ui-num">
            {done} of {total} done
          </p>
          <PracticeNavigatorLegend inline />
        </div>
        <div className="q2-nav-sheet__scroll">{grid}</div>
        {hasLockedUpcoming ? (
          <p className="q2-nav__hint">Questions unlock in order as you answer.</p>
        ) : null}
      </div>
    );
  }

  return (
    <>
      <div className="q2-nav__head">
        <span className="q2-nav__title">Question navigator</span>
        <span className="q2-nav__meta ui-num">
          {done} of {total} done
        </span>
      </div>
      {grid}
      <PracticeNavigatorLegend />
      {hasLockedUpcoming ? (
        <p className="q2-nav__hint q2-nav__hint--compact">
          Questions unlock in order as you answer.
        </p>
      ) : null}
    </>
  );
}
