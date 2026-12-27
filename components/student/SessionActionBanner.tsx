"use client";

import Link from "next/link";
import { EyeOff, PauseCircle, RotateCcw, X } from "lucide-react";

export type SessionActionBannerData = {
  kind: "skipped" | "paused" | "notice";
  message: string;
  canUndo?: boolean;
  showPausedLink?: boolean;
};

export function SessionActionBanner({
  banner,
  busy = false,
  onUndo,
  onDismiss,
}: {
  banner: SessionActionBannerData;
  busy?: boolean;
  onUndo?: () => void;
  onDismiss?: () => void;
}) {
  return (
    // Callers announce the message through the shared live region, so this is not a second one.
    <div className="q2-action-banner">
      <div className="q2-action-banner__message">
        {banner.kind === "paused" ? (
          <PauseCircle
            size={16}
            strokeWidth={1.75}
            className="q2-action-banner__icon"
            aria-hidden="true"
          />
        ) : banner.kind === "skipped" ? (
          <EyeOff
            size={16}
            strokeWidth={1.75}
            className="q2-action-banner__icon"
            aria-hidden="true"
          />
        ) : null}
        <span>{banner.message}</span>
      </div>
      <div className="q2-action-banner__controls">
        {banner.canUndo && onUndo ? (
          <button
            type="button"
            className="q2-action-banner__undo"
            disabled={busy}
            onClick={onUndo}
          >
            <RotateCcw size={14} strokeWidth={1.9} aria-hidden="true" />
            <span>{busy ? "Undoing…" : "Undo"}</span>
          </button>
        ) : null}
        {banner.showPausedLink ? (
          <Link href="/settings/paused" className="q2-action-banner__link">
            Paused cards
          </Link>
        ) : null}
        {onDismiss ? (
          <button
            type="button"
            className="q2-action-banner__dismiss"
            aria-label="Dismiss notification"
            onClick={onDismiss}
          >
            <X size={14} strokeWidth={2} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
