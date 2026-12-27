import type { ReactNode } from "react";
import { cx } from "./cx";

export type StatProps = {
  label: ReactNode;
  value: ReactNode;
  /** A secondary line, such as "was 19%". */
  delta?: ReactNode;
  tone?: "default" | "trap";
  className?: string;
};

export function Stat({
  label,
  value,
  delta,
  tone = "default",
  className,
}: StatProps) {
  return (
    <div className={cx("ui-stat", className)}>
      <p className="ui-stat__label">{label}</p>
      <p
        className={cx(
          "ui-stat__value",
          tone === "trap" && "ui-stat__value--trap",
        )}
      >
        {value}
      </p>
      {delta ? <p className="ui-stat__delta">{delta}</p> : null}
    </div>
  );
}
