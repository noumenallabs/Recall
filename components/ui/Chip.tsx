"use client";

import type { ComponentPropsWithRef, ReactNode } from "react";
import { Check } from "lucide-react";
import { cx } from "./cx";

export type ChipSize = "default" | "compact";

export type ChipProps = Omit<ComponentPropsWithRef<"button">, "type"> & {
  /** Whether the chip is on. Rendered as aria-pressed unless role="radio" or aria-checked is supplied. */
  selected: boolean;
  /** Touch height variant: 'default' (44px) for primary form chips, 'compact' (36px) for dense filter rows. */
  size?: ChipSize;
  /** Show a leading check icon when selected. Defaults to true. */
  showCheck?: boolean;
  /** Optional numeric count rendered in tabular numerals. */
  count?: ReactNode;
  children: ReactNode;
};

export function Chip({
  selected,
  size = "default",
  showCheck = true,
  count,
  children,
  className,
  role,
  "aria-checked": ariaChecked,
  ...rest
}: ChipProps) {
  const isRadio = role === "radio" || ariaChecked !== undefined;
  return (
    <button
      type="button"
      role={role}
      aria-checked={ariaChecked}
      aria-pressed={isRadio ? undefined : selected}
      className={cx(
        "ui-chip",
        size === "compact" && "ui-chip--compact",
        className,
      )}
      {...rest}
    >
      {showCheck && selected ? (
        <Check size={16} aria-hidden="true" focusable="false" />
      ) : null}
      <span>{children}</span>
      {count !== undefined ? (
        <span className="ui-chip__count ui-num">{count}</span>
      ) : null}
    </button>
  );
}

export function Tag({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <span className={cx("ui-tag", className)}>{children}</span>;
}
