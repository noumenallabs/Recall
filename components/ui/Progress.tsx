import { cx } from "./cx";

export type ProgressProps = {
  /** Accessible name, for example "Today's questions done". */
  label: string;
  value: number;
  max?: number;
  className?: string;
};

export function Progress({
  label,
  value,
  max = 100,
  className,
}: ProgressProps) {
  const clamped = Math.min(max, Math.max(0, value));
  const ratio = max > 0 ? clamped / max : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={clamped}
      className={cx("ui-progress", className)}
    >
      <div
        className="ui-progress__bar"
        style={{ transform: `scaleX(${ratio})` }}
      />
    </div>
  );
}
