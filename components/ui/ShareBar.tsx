import { cx } from "./cx";

export type ShareBarProps = {
  percent: number;
  label?: string;
  isCorrect?: boolean;
  isPicked?: boolean;
  className?: string;
};

export function ShareBar({
  percent,
  label,
  isCorrect = false,
  isPicked = false,
  className,
}: ShareBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const tone = isCorrect ? "correct" : isPicked ? "picked" : "neutral";
  return (
    <div
      className={cx("mp-sharebar", className)}
      data-tone={tone}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
      aria-label={label ?? `${clamped}% picked this option`}
    >
      <div className="mp-sharebar__track" aria-hidden="true">
        <span className="mp-sharebar__fill" style={{ width: `${clamped}%` }} />
      </div>
      <span className="mp-sharebar__pct ui-num" aria-hidden="true">
        {clamped}%
      </span>
    </div>
  );
}
