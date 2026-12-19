'use client';

import {useId, useRef, type KeyboardEvent} from 'react';
import {SET_SIZES, type SetSize} from '../../lib/paged-run';
import {realActions} from './actions';

/**
 * "10 · 20 · 50" checkpoint size selector. Saves to the student's server preferences
 * so the choice follows them across devices (never stored in browser storage).
 */
export function SetSizePicker({
  value,
  onChange,
  label = 'Checkpoint every',
  preview = false,
}: {
  value: SetSize;
  onChange: (size: SetSize) => void;
  label?: string;
  preview?: boolean;
}) {
  const labelId = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function pick(next: SetSize) {
    if (next === value) return;
    onChange(next);
    if (!preview) void realActions.setSetSizeAction(next);
  }

  // Radio group keyboard model: arrows move and select, one tab stop for the group.
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const at = SET_SIZES.indexOf(value);
    const nextIndex = (at + step + SET_SIZES.length) % SET_SIZES.length;
    pick(SET_SIZES[nextIndex]);
    buttons.current[nextIndex]?.focus();
  }

  return (
    <div className="mp-size-picker">
      <span className="ui-caption student-muted" id={labelId}>
        {label}
      </span>
      <div className="mp-size-picker__seg" role="radiogroup" aria-labelledby={labelId} onKeyDown={onKeyDown}>
        {SET_SIZES.map((n, i) => {
          const active = value === n;
          return (
            <button
              key={n}
              type="button"
              ref={(el) => { buttons.current[i] = el; }}
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              className="mp-size-picker__btn ui-num"
              data-active={active ? 'true' : 'false'}
              onClick={() => pick(n)}
            >
              {n}
            </button>
          );
        })}
      </div>
    </div>
  );
}
