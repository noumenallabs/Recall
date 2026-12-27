"use client";

import { useId } from "react";
import { SET_SIZES, type SetSize } from "../../lib/paged-run";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { realActions } from "./actions";

/**
 * "10 · 20 · 50" checkpoint size selector. Saves to the student's server preferences
 * so the choice follows them across devices (never stored in browser storage).
 */
export function SetSizePicker({
  value,
  onChange,
  label = "Checkpoint every",
  preview = false,
}: {
  value: SetSize;
  onChange: (size: SetSize) => void;
  label?: string;
  preview?: boolean;
}) {
  const labelId = useId();

  function pick(next: SetSize) {
    if (next === value) return;
    onChange(next);
    if (!preview) void realActions.setSetSizeAction(next);
  }

  return (
    <div className="mp-size-picker">
      <span className="ui-caption student-muted" id={labelId}>
        {label}
      </span>
      <SegmentedTabs
        mode="radiogroup"
        size="compact"
        aria-labelledby={labelId}
        value={String(value)}
        onChange={(next) => pick(Number(next) as SetSize)}
        items={SET_SIZES.map((n) => ({
          id: String(n),
          label: <span className="ui-num">{n}</span>,
        }))}
      />
    </div>
  );
}
