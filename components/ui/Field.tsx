"use client";

import { useId } from "react";
import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { cx } from "./cx";

type SharedFieldProps = {
  label: ReactNode;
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
    ...(extraDescribedBy
      ? extraDescribedBy.trim().split(/\s+/).filter(Boolean)
      : []),
    hint && !error ? hintId : null,
    error ? errorId : null,
  ].filter((token): token is string => Boolean(token));
  const describedBy = Array.from(new Set(tokens)).join(" ") || undefined;
  return { id: base, describedBy, invalid: Boolean(error), hintId, errorId };
}

function FieldLabel({
  htmlFor,
  label,
  required,
}: {
  htmlFor: string;
  label: ReactNode;
  required?: boolean;
}) {
  return (
    <label className="ui-field__label" htmlFor={htmlFor}>
      {label}
      {required ? (
        <span className="ui-field__req" aria-hidden="true">
          {" "}
          *
        </span>
      ) : null}
    </label>
  );
}

function FieldMessages({
  ids,
  hint,
  error,
}: {
  ids: FieldIds;
  hint: ReactNode;
  error: ReactNode;
}) {
  return (
    <>
      {hint && !error ? (
        <p id={ids.hintId} className="ui-field__hint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={ids.errorId} className="ui-field__error" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}

export type TextFieldProps = SharedFieldProps &
  Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "className" | "required">;

export function TextField({
  label,
  id,
  hint,
  error,
  required,
  className,
  type = "text",
  "aria-describedby": ariaDescribedBy,
  ...rest
}: TextFieldProps) {
  const ids = useFieldIds(id, hint, error, ariaDescribedBy);
  return (
    <div className={cx("ui-field", className)}>
      <FieldLabel htmlFor={ids.id} label={label} required={required} />
      <input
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

export type NumberFieldProps = Omit<TextFieldProps, "type">;

export function NumberField(props: NumberFieldProps) {
  return <TextField inputMode="numeric" {...props} type="number" />;
}

export type DateFieldProps = Omit<TextFieldProps, "type">;

export function DateField(props: DateFieldProps) {
  return <TextField {...props} type="date" />;
}

export type SelectFieldProps = SharedFieldProps &
  Omit<
    SelectHTMLAttributes<HTMLSelectElement>,
    "id" | "className" | "required"
  >;

export function SelectField({
  label,
  id,
  hint,
  error,
  required,
  className,
  children,
  "aria-describedby": ariaDescribedBy,
  ...rest
}: SelectFieldProps) {
  const ids = useFieldIds(id, hint, error, ariaDescribedBy);
  return (
    <div className={cx("ui-field", className)}>
      <FieldLabel htmlFor={ids.id} label={label} required={required} />
      <select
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

export type TextareaFieldProps = SharedFieldProps &
  Omit<
    TextareaHTMLAttributes<HTMLTextAreaElement>,
    "id" | "className" | "required"
  >;

export function TextareaField({
  label,
  id,
  hint,
  error,
  required,
  className,
  "aria-describedby": ariaDescribedBy,
  ...rest
}: TextareaFieldProps) {
  const ids = useFieldIds(id, hint, error, ariaDescribedBy);
  return (
    <div className={cx("ui-field", className)}>
      <FieldLabel htmlFor={ids.id} label={label} required={required} />
      <textarea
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
