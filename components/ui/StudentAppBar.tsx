"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HelpCircle, Settings } from "lucide-react";
import { AppBar } from "./AppBar";
import { TopNav, isActivePath, isFocusPath } from "./BottomNav";

/**
 * Student chrome bar:
 * - Hidden completely on focus paths (a paper hides the app).
 * - On mobile (<960px): Recall wordmark left + persistent utility icon buttons right
 *   (Guide when onboarding is enabled + Settings gear on every non-focus route).
 * - On desktop (>=960px): TopNav.
 */
export type StudentAppBarProps = {
  showGuide?: boolean;
  /** Overrides the active pathname for /preview/[screen] and /kit visual QA. */
  pathnameOverride?: string;
  /** Renders TopNav inline so /kit can demonstrate the bar on narrow viewports. */
  inline?: boolean;
};

export function StudentAppBar({
  showGuide = false,
  pathnameOverride,
  inline = false,
}: StudentAppBarProps) {
  const livePathname = usePathname() ?? "/";
  const pathname = pathnameOverride ?? livePathname;
  if (isFocusPath(pathname)) return null;

  const mobileActions = (
    <div className="ui-appbar__mobile-actions">
      {showGuide ? (
        <Link
          href="/guide"
          className="ui-appbar__mobile-icon"
          aria-label="How Recall works"
          aria-current={isActivePath(pathname, "/guide") ? "page" : undefined}
        >
          <HelpCircle size={20} aria-hidden="true" focusable="false" />
        </Link>
      ) : null}
      <Link
        href="/settings"
        className="ui-appbar__mobile-icon"
        aria-label="Settings"
        aria-current={isActivePath(pathname, "/settings") ? "page" : undefined}
      >
        <Settings size={20} aria-hidden="true" focusable="false" />
      </Link>
    </div>
  );

  // The skip link is the first child of the <header> banner landmark. axe only exempts a skip link
  // from "region" when it comes before every other page link in the DOM, and Next can keep a
  // hidden, cached copy of another page earlier in the DOM, so outside a landmark it can fail.
  return (
    <AppBar
      as="p"
      title="Recall"
      className="student-bar"
      lead={
        <a className="skip" href="#main-content">
          Skip to main content
        </a>
      }
      right={
        <>
          {mobileActions}
          <TopNav
            showGuide={showGuide}
            activePath={pathnameOverride}
            inline={inline}
          />
        </>
      }
    />
  );
}
