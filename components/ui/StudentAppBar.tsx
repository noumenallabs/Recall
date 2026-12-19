'use client';

import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {Download, Settings} from 'lucide-react';
import {AppBar} from './AppBar';
import {TopNav, isFocusPath} from './BottomNav';

/**
 * Student chrome bar:
 * - Hidden completely on focus paths (a paper hides the app).
 * - On mobile (<960px): Recall wordmark left + at most one 44px icon button right
 *   (Settings gear on Home `/`, export download on Mark sheet `/progress`, none elsewhere).
 * - On desktop (>=960px): TopNav.
 */
export function StudentAppBar({showGuide = false}: {showGuide?: boolean}) {
  const pathname = usePathname() ?? '/';
  if (isFocusPath(pathname)) return null;

  const mobileAction =
    pathname === '/' ? (
      <Link
        href="/settings"
        className="ui-appbar__mobile-icon"
        aria-label="Settings"
      >
        <Settings size={20} aria-hidden="true" focusable="false" />
      </Link>
    ) : pathname === '/progress' ? (
      <a
        href="/settings/export"
        download
        className="ui-appbar__mobile-icon"
        aria-label="Download my study history"
      >
        <Download size={20} aria-hidden="true" focusable="false" />
      </a>
    ) : null;

  return (
    <>
      <a className="skip" href="#main-content">
        Skip to main content
      </a>
      <AppBar
        as="p"
        title="Recall"
        className="student-bar"
        right={
          <>
            {mobileAction}
            <TopNav showGuide={showGuide} />
          </>
        }
      />
    </>
  );
}
