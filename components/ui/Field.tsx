'use client';

import {useId} from 'react';
import type {ComponentPropsWithRef, ReactNode} from 'react';
import {cx} from './cx';

type SharedFieldProps = {
  label: ReactNode;
  hideLabel?: boolean;
  id?: string;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  className?: string;
};

export type FieldIds = {
  id: string;
  describedBy?: string;
  invalid: boolean;
  hintId: string;
  errorId: string;
};

export function useFieldIds(
  id: string | undefined,
  hint: ReactNode,
  error: ReactNode,
  extraDescribedBy?: string,
): FieldIds {
  const generated = useId();
  const base = id ?? `ui-field-${generated}`;
  const hintId = `${base}-hint`;
  const errorId = `${base}-error`;
  const tokens = [
    ...(extraDescribedBy ? extraDescribedBy.trim().split(/\s+/).filter(Boolean) : []),
    hint && !error ? hintId : null,
    error ? errorId : null,
  ].filter((token): token is string => Boolean(token));
  const describedBy = Array.from(new Set(tokens)).join(' ') || undefined;
  return {id: base, describedBy, invalid: Boolean(error), hintId, errorId};
}

function FieldLabel({
  htmlFor,
  label,
  required,
  hidden,
}: {
  htmlFor: string;
  label: ReactNode;
  required?: boolean;
  hidden?: boolean;
}) {
  return (
    <label className={cx('ui-field__label', hidden && 'sr-only')} htmlFor={htmlFor}>
      {label}
      {required ? <span className="ui-field__req" aria-hidden="true"> *</span> : null}
    </label>
  );
}

function FieldMessages({ids, hint, error}: {ids: FieldIds; hint: ReactNode; error: ReactNode}) {
  return (
    <>
      {hint && !error ? <p id={ids.hintId} className="ui-field__hint">{hint}</p> : null}
      {error ? <p id={ids.errorId} className="ui-field__error" role="alert">{error}</p> : null}
    </>
  );
}

export type TextFieldProps = SharedFieldProps & Omit<ComponentPropsWithRef<'input'>, 'id' | 'className' | 'required'>;

export function TextField({
  label,
  hideLabel = false,
  id,
  hint,
  error,
  required,
  className,
  type = 'text',
  'aria-describedby': ariaDescribedBy,
  ref,
  ...rest
}: TextFieldProps) {
  const ids = useFieldIds(id, hint, error, ariaDescribedBy);
  return (
    <div className={cx('ui-field', className)}>
      <FieldLabel htmlFor={ids.id} label={label} required={required} hidden={hideLabel} />
      <input
        ref={ref}
        id={ids.id}
        type={type}
        className="ui-input"
        aria-required={required || undefined}
        aria-invalid={ids.invalid || undefined}
        aria-describedby={ids.describedBy}
        {...rest}
      />
      <FieldMessages ids={ids} hint={hint} error={error} />
    </div>
  );
}

export type NumberFieldProps = Omit<TextFieldProps, 'type'>;

export function NumberField(props: NumberFieldProps) {
  return <TextField inputMode="numeric" {...props} type="number" />;
}

export type DateFieldProps = Omit<TextFieldProps, 'type'>;

export function DateField(props: DateFieldProps) {
  return <TextField {...props} type="date" />;
}

export type SelectFieldProps = SharedFieldProps & Omit<ComponentPropsWithRef<'select'>, 'id' | 'className' | 'required'>;

export function SelectField({
  label,
  hideLabel = false,
  id,
  hint,
  error,
  required,
  className,
  children,
  'aria-describedby': ariaDescribedBy,
  ref,
  ...rest
}: SelectFieldProps) {
  const ids = useFieldIds(id, hint, error, ariaDescribedBy);
  return (
    <div className={cx('ui-field', className)}>
      <FieldLabel htmlFor={ids.id} label={label} required={required} hidden={hideLabel} />
      <select
        ref={ref}
        id={ids.id}
        className="ui-input"
        aria-required={required || undefined}
        aria-invalid={ids.invalid || undefined}
        aria-describedby={ids.describedBy}
        {...rest}
      >
        {children}
      </select>
      <FieldMessages ids={ids} hint={hint} error={error} />
    </div>
  );
}

export type TextareaFieldProps = SharedFieldProps & Omit<ComponentPropsWithRef<'textarea'>, 'id' | 'className' | 'required'>;

export function TextareaField({
  label,
  hideLabel = false,
  id,
  hint,
  error,
  required,
  className,
  'aria-describedby': ariaDescribedBy,
  ref,
  ...rest
}: TextareaFieldProps) {
  const ids = useFieldIds(id, hint, error, ariaDescribedBy);
  return (
    <div className={cx('ui-field', className)}>
      <FieldLabel htmlFor={ids.id} label={label} required={required} hidden={hideLabel} />
      <textarea
        ref={ref}
        id={ids.id}
        className="ui-input ui-textarea"
        aria-required={required || undefined}
        aria-invalid={ids.invalid || undefined}
        aria-describedby={ids.describedBy}
        {...rest}
      />
      <FieldMessages ids={ids} hint={hint} error={error} />
    </div>
  );
}
