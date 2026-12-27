import type { ButtonHTMLAttributes, Ref } from "react";
import { Bookmark } from "lucide-react";
import { cx } from "./cx";

export type BookmarkButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type" | "children"
> & {
  ref?: Ref<HTMLButtonElement>;
  saved: boolean;
  busy?: boolean;
  itemLabel?: string;
};

export function BookmarkButton({
  ref,
  saved,
  busy = false,
  itemLabel,
  className,
  disabled,
  "aria-label": ariaLabel,
  ...rest
}: BookmarkButtonProps) {
  const contextLabel = itemLabel?.trim() || undefined;
  return (
    <button
      ref={ref}
      type="button"
      className={cx("mp-save-btn", className)}
      aria-pressed={saved}
      aria-label={
        ariaLabel ?? (contextLabel ? `Save ${contextLabel}` : undefined)
      }
      disabled={busy || disabled}
      {...rest}
    >
      <Bookmark
        size={16}
        strokeWidth={1.8}
        fill={saved ? "currentColor" : "none"}
        aria-hidden="true"
      />
      <span>Save</span>
    </button>
  );
}
