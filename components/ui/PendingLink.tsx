"use client";

import Link, { useLinkStatus } from "next/link";
import { useEffect, useState, type ComponentProps } from "react";
import { cx } from "./cx";

function LinkPendingSpinner({
  compact,
  onPendingChange,
}: {
  compact?: boolean;
  onPendingChange: (pending: boolean) => void;
}) {
  const { pending } = useLinkStatus();
  useEffect(() => {
    onPendingChange(pending);
  }, [pending, onPendingChange]);
  if (!pending) return null;
  return (
    <span
      className={cx("ui-spinner", compact && "ui-spinner--sm")}
      aria-hidden="true"
    />
  );
}

export type PendingLinkProps = ComponentProps<typeof Link> & {
  /** Uses a smaller 12px inline spinner suited to compact text links. */
  compact?: boolean;
};

/**
 * Next.js Link wrapper that reads useLinkStatus() in a child boundary to render an immediate
 * inline spinner and set aria-busy while route navigation is pending.
 */
export function PendingLink({
  compact = false,
  children,
  "aria-busy": ariaBusy,
  ...rest
}: PendingLinkProps) {
  const [pending, setPending] = useState(false);
  return (
    <Link aria-busy={ariaBusy ?? (pending || undefined)} {...rest}>
      <LinkPendingSpinner compact={compact} onPendingChange={setPending} />
      {children}
    </Link>
  );
}
