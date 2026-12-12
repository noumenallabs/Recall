'use client';

import {useRef} from 'react';
import type {KeyboardEvent} from 'react';
import {ConfidenceStroke} from '../svg/ExamPrimitives';
import {cx} from './cx';

export type Confidence = 'sure' | 'unsure' | 'guess';

const OPTIONS: ReadonlyArray<{value: Confidence; label: string}> = [
  {value: 'sure', label: 'Sure'},
  {value: 'unsure', label: 'Unsure'},
  {value: 'guess', label: 'Guess'},
];

export type ConfidenceStripProps = {
  label: string;
  labelId?: string;
  value: Confidence | null;
  onChange: (value: Confidence) => void;
  disabled?: boolean;
  className?: string;
};

export function ConfidenceStrip({label, labelId, value, onChange, disabled = false, className}: ConfidenceStripProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const checkedIndex = OPTIONS.findIndex((option) => option.value === value);
  const rovingIndex = checkedIndex >= 0 ? checkedIndex : 0;

  function select(index: number) {
    const next = (index + OPTIONS.length) % OPTIONS.length;
    onChange(OPTIONS[next].value);
    refs.current[next]?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      select(index + 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      select(index - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      select(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      select(OPTIONS.length - 1);
    }
  }

  return (
    <div role="radiogroup" aria-label={labelId ? undefined : label} aria-labelledby={labelId} className={cx('ui-confidence', className)}>
      {OPTIONS.map((option, index) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="radio"
            className="ui-confidence__option"
            aria-checked={checked}
            tabIndex={index === rovingIndex ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
            style={{display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 4}}
          >
            <span>{option.label}</span>
            <ConfidenceStroke level={option.value} />
          </button>
        );
      })}
    </div>
  );
}
