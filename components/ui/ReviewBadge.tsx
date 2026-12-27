import { ShieldCheck } from "lucide-react";
import { cx } from "./cx";

/** Shown only on published content. It names the role of the reviewer, never a person. */
export function ReviewBadge({ className }: { className?: string }) {
  return (
    <span className={cx("ui-review-badge", className)}>
      <ShieldCheck size={14} aria-hidden="true" focusable="false" />
      <span>Clinician-reviewed</span>
    </span>
  );
}
