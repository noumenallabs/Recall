"use client";

import { useId, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { DateField, type DateFieldProps } from "../ui/Field";
import { cx } from "../ui/cx";
import { sittingDateBounds } from "../../lib/onboarding";

export type ExamDateFieldProps = Omit<
  DateFieldProps,
  "label" | "value" | "onChange" | "min" | "max"
> & {
  label?: ReactNode;
  value: string;
  onChange: (nextValue: string) => void;
  /** Optional YYYY-MM-DD anchor date for deterministic SSR/client min/max bounds. */
  today?: string;
  min?: string;
  max?: string;
  /** Optional inline Clear button shown when a date value is present. */
  showClear?: boolean;
  onClear?: () => void;
  clearLabel?: string;
};

/**
 * Shared exact YYYY-MM-DD exam date picker built on top of `DateField`.
 * Enforces the shared sitting date min/max window across Home, Onboarding,
 * Mark sheet, and Settings while preserving accessible label/hint/error wiring.
 */
export function ExamDateField({
  id,
  label = "Exam date",
  value,
  onChange,
  today,
  min,
  max,
  showClear = false,
  onClear,
  clearLabel = "Clear",
  disabled,
  className,
  ...rest
}: ExamDateFieldProps) {
  const generatedId = useId();
  const fieldId = id ?? `exam-date-${generatedId}`;
  const containerRef = useRef<HTMLDivElement | null>(null);

  const bounds = useMemo(() => sittingDateBounds(today), [today]);
  const resolvedMin = min ?? bounds.min;
  const resolvedMax = max ?? bounds.max;
  const canClear = showClear && value !== "";

  function handleClear() {
    if (onClear) {
      onClear();
    } else {
      onChange("");
    }
    const input =
      containerRef.current?.querySelector<HTMLInputElement>(
        'input[type="date"]',
      );
    input?.focus();
  }

  return (
    <div
      ref={containerRef}
      className={cx(
        "exam-date-field",
        canClear && "exam-date-field--clearable",
        className,
      )}
    >
      <DateField
        id={fieldId}
        label={label}
        value={value}
        min={resolvedMin}
        max={resolvedMax}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        {...rest}
      />
      {canClear ? (
        <button
          type="button"
          className="exam-date-field__clear"
          onClick={handleClear}
          disabled={disabled}
        >
          {clearLabel}
        </button>
      ) : null}
    </div>
  );
}
