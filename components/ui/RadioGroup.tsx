'use client';

import {useRef} from 'react';
import type {CSSProperties, KeyboardEvent, ReactNode} from 'react';

export type RovingRadioOptionProps = {
  ref: (node: HTMLButtonElement | null) => void;
  role: 'radio';
  'aria-checked': boolean;
  tabIndex: 0 | -1;
  onClick: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
};

export type UseRovingRadioGroupOptions<T> = {
  options: readonly T[];
  value: T | null | undefined;
  onChange: (value: T) => void;
  disabled?: boolean;
};

export function useRovingRadioGroup<T>({
  options,
  value,
  onChange,
  disabled = false,
}: UseRovingRadioGroupOptions<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  if (refs.current.length !== options.length) {
    refs.current.length = options.length;
  }

  const checkedIndex = options.findIndex((option) => option === value);
  const rovingIndex = checkedIndex >= 0 ? checkedIndex : 0;

  function selectIndex(index: number) {
    if (disabled || options.length === 0) return;
    const next = (index + options.length) % options.length;
    onChange(options[next]);
    refs.current[next]?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (disabled || options.length === 0) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      selectIndex(index + 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      selectIndex(index - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      selectIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      selectIndex(options.length - 1);
    }
  }

  function getOptionProps(index: number): RovingRadioOptionProps {
    const option = options[index];
    const checked = option === value;
    return {
      ref: (node: HTMLButtonElement | null) => {
        refs.current[index] = node;
      },
      role: 'radio',
      'aria-checked': checked,
      tabIndex: index === rovingIndex ? 0 : -1,
      onClick: () => {
        if (!disabled) onChange(option);
      },
      onKeyDown: (event) => onKeyDown(event, index),
    };
  }

  return {
    rovingIndex,
    checkedIndex,
    getOptionProps,
    onKeyDown,
    selectIndex,
    refs,
  };
}

export type RadioGroupRenderItemArgs<T> = {
  option: T;
  index: number;
  checked: boolean;
  optionProps: RovingRadioOptionProps;
};

export type RadioGroupProps<T> = {
  options: readonly T[];
  value: T | null | undefined;
  onChange: (value: T) => void;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  'aria-required'?: boolean | 'true' | 'false';
  'aria-invalid'?: boolean | 'true' | 'false';
  'aria-describedby'?: string;
  children: (args: RadioGroupRenderItemArgs<T>) => ReactNode;
};

export function RadioGroup<T>({
  options,
  value,
  onChange,
  disabled = false,
  className,
  style,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-required': ariaRequired,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
  children,
}: RadioGroupProps<T>) {
  const {getOptionProps} = useRovingRadioGroup({options, value, onChange, disabled});

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-required={ariaRequired}
      aria-invalid={ariaInvalid}
      aria-describedby={ariaDescribedBy}
      className={className}
      style={style}
    >
      {options.map((option, index) => {
        const optionProps = getOptionProps(index);
        return children({
          option,
          index,
          checked: optionProps['aria-checked'],
          optionProps,
        });
      })}
    </div>
  );
}
