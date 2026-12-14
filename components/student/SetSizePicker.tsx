'use client';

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
}: {
  value: SetSize;
  onChange: (size: SetSize) => void;
  label?: string;
}) {
  function pick(next: SetSize) {
    if (next === value) return;
    onChange(next);
    void realActions.setSetSizeAction(next);
  }

  return (
    <div className="mp-size-picker">
      <span className="ui-caption student-muted" id="set-size-label">
        {label}
      </span>
      <div className="mp-size-picker__seg" role="radiogroup" aria-labelledby="set-size-label">
        {SET_SIZES.map((n) => {
          const active = value === n;
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={active}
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
