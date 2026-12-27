"use client";

import { useId, useRef } from "react";
import type { KeyboardEvent } from "react";
import { ConfidenceStroke } from "../svg/ExamPrimitives";
import { cx } from "./cx";

export type Confidence = "sure" | "unsure" | "guess";

export type ConfidencePreview = {
  sure: number;
  unsure: number;
  guess: number;
  wrong?: number;
  /** True when this question was already answered today: a Sure or Unsure right answer now leaves its date as it is. */
  sameDay?: boolean;
};

const OPTIONS: ReadonlyArray<{
  value: Confidence;
  label: string;
  shortcut: string;
}> = [
  { value: "sure", label: "Sure", shortcut: "S" },
  { value: "unsure", label: "Unsure", shortcut: "U" },
  { value: "guess", label: "Guess", shortcut: "G" },
];

export function formatIntervalDays(
  days: number | null | undefined,
): string | null {
  if (days == null || !Number.isFinite(days)) return null;
  if (days <= 0) return "Date stays same";
  if (days === 1) return "Back tomorrow";
  return `Back in ${days} days`;
}

export type ConfidenceStripProps = {
  label: string;
  labelId?: string;
  value: Confidence | null;
  onChange: (value: Confidence) => void;
  disabled?: boolean;
  preview?: ConfidencePreview | null;
  showShortcuts?: boolean;
  className?: string;
};

export function ConfidenceStrip({
  label,
  labelId,
  value,
  onChange,
  disabled = false,
  preview = null,
  showShortcuts = false,
  className,
}: ConfidenceStripProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const idBase = useId();
  const checkedIndex = OPTIONS.findIndex((option) => option.value === value);
  const rovingIndex = checkedIndex >= 0 ? checkedIndex : 0;

  function select(index: number) {
    const next = (index + OPTIONS.length) % OPTIONS.length;
    onChange(OPTIONS[next].value);
    refs.current[next]?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      select(index + 1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      select(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      select(0);
    } else if (event.key === "End") {
      event.preventDefault();
      select(OPTIONS.length - 1);
    }
  }

  return (
    <div className={cx("mp-confidence-wrap", className)}>
      <div
        role="radiogroup"
        aria-label={labelId ? undefined : label}
        aria-labelledby={labelId}
        className="ui-confidence q2-confidence"
      >
        {OPTIONS.map((option, index) => {
          const checked = option.value === value;
          // A right Sure or Unsure answer on a question already answered today leaves its date alone.
          const previewText = !preview
            ? null
            : preview.sameDay && option.value !== "guess"
              ? "Date stays the same"
              : formatIntervalDays(preview[option.value]);
          const previewId = previewText
            ? `${idBase}-${option.value}`
            : undefined;
          return (
            <button
              key={option.value}
              ref={(node) => {
                refs.current[index] = node;
              }}
              type="button"
              role="radio"
              className="ui-confidence__option q2-confidence__option"
              aria-checked={checked}
              aria-label={option.label}
              aria-describedby={previewId}
              aria-keyshortcuts={showShortcuts ? option.shortcut : undefined}
              tabIndex={index === rovingIndex ? 0 : -1}
              disabled={disabled}
              onClick={() => onChange(option.value)}
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              <span className="mp-confidence__main">
                <span>{option.label}</span>
                {showShortcuts ? (
                  <kbd className="mp-kbd" aria-hidden="true">
                    {option.shortcut}
                  </kbd>
                ) : null}
                <ConfidenceStroke level={option.value} />
              </span>
              {previewText ? (
                <span id={previewId} className="mp-confidence__preview ui-num">
                  {previewText}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {preview ? (
        <p className="mp-confidence__rule ui-small student-muted">
          {preview.sameDay
            ? "You already answered this today, so a right answer now won’t move its date. If wrong: back tomorrow."
            : "If wrong: back tomorrow, whatever you chose."}
        </p>
      ) : null}
    </div>
  );
}
