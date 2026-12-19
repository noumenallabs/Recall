'use client';

import Link, {useLinkStatus} from 'next/link';
import {usePathname, useRouter} from 'next/navigation';
import {ClipboardList, FileCheck2, HelpCircle, Home, Library, Plus, Settings, Timer, type LucideIcon} from 'lucide-react';
import {cx} from './cx';
import {useTabWarmup} from './useTabWarmup';

export const NAV_ITEMS: ReadonlyArray<{href: string; label: string; icon: LucideIcon; capture?: boolean}> = [
  {href: '/', label: 'Home', icon: Home},
  {href: '/bank', label: 'Questions', icon: Library},
  {href: '/log', label: 'Log a miss', icon: Plus, capture: true},
  {href: '/mock', label: 'Mock', icon: Timer},
  {href: '/progress', label: 'Mark sheet', icon: FileCheck2},
  {href: '/traps', label: 'My tests', icon: ClipboardList},
];

const NAV_HREFS = NAV_ITEMS.map((item) => item.href);

const TOP_NAV_ITEMS: ReadonlyArray<{href: string; label: string; icon: LucideIcon; capture?: boolean}> = [
  ...NAV_ITEMS,
  {href: '/settings', label: 'Settings', icon: Settings},
];

/** Question sessions and setup are focus mode: the navigation hides so the session has one job. */
const FOCUS_PATHS = ['/study', '/hunt', '/practice', '/diagnostic', '/recheck', '/blind', '/bank/practice', '/onboarding', '/mock/review'];

/**
 * Lives inside each nav Link: marks the tapped tab as loading the moment it is pressed, so a slow
 * server render never looks like an ignored tap. Styled through :has() on the link.
 */
function PendingMark() {
  const {pending} = useLinkStatus();
  return <span className="ui-nav__pending" data-pending={pending ? 'true' : undefined} aria-hidden="true" />;
}

export function isFocusPath(pathname: string): boolean {
  return FOCUS_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export function isActivePath(current: string, href: string): boolean {
  if (href === '/') return current === '/';
  return current === href || current.startsWith(`${href}/`);
}

export type BottomNavProps = {
  /** Overrides the pathname, used by the kit to show each active state. */
  activePath?: string;
  /** Lays the bar out in the normal flow instead of fixed to the viewport. */
  inline?: boolean;
  /** Accessible name of the navigation landmark. */
  label?: string;
  className?: string;
};

export function BottomNav({activePath, inline = false, label = 'Primary', className}: BottomNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const current = activePath ?? pathname ?? '/';
  const live = activePath === undefined && !isFocusPath(current);
  // The kit renders this bar several times with activePath; only the real bar warms tabs.
  useTabWarmup(NAV_HREFS, current, live);
  if (!live && activePath === undefined) return null;
  return (
    <nav aria-label={label} className={cx('ui-nav', inline && 'ui-nav--inline', className)}>
      <ul className="ui-nav__list">
        {NAV_ITEMS.map(({href, label, icon: Icon, capture}) => (
          <li key={href}>
            <Link
              href={href}
              className={cx('ui-nav__link', capture && 'nav-capture-btn')}
              // Start the request when the finger lands, not when it lifts.
              onPointerDown={() => router.prefetch(href, {kind: 'full'})}
              aria-current={isActivePath(current, href) ? 'page' : undefined}
            >
              <span className="ui-nav__icon" aria-hidden="true">
                <Icon size={24} aria-hidden="true" focusable="false" />
              </span>
              <span>{label}</span>
              <PendingMark />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function TopNav({
  activePath,
  inline = false,
  label = 'Primary',
  showGuide = false,
  className,
}: {
  activePath?: string;
  inline?: boolean;
  label?: string;
  showGuide?: boolean;
  className?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const current = activePath ?? pathname ?? '/';
  if (activePath === undefined && isFocusPath(current)) return null;
  return (
    <nav aria-label={label} className={cx('ui-topnav', inline && 'ui-topnav--inline', className)}>
      {TOP_NAV_ITEMS.map(({href, label, icon: Icon, capture}) => (
        <Link
          key={href}
          href={href}
          className={cx('ui-topnav__link', capture && 'nav-capture-btn')}
          onPointerDown={() => router.prefetch(href, {kind: 'full'})}
          aria-current={isActivePath(current, href) ? 'page' : undefined}
        >
          <Icon size={18} aria-hidden="true" focusable="false" />
          <span>{label}</span>
          <PendingMark />
        </Link>
      ))}
      {showGuide ? (
        <Link
          href="/guide"
          className="ui-topnav__link"
          aria-label="How Recall works"
          aria-current={isActivePath(current, '/guide') ? 'page' : undefined}
        >
          <HelpCircle size={18} aria-hidden="true" focusable="false" />
          <PendingMark />
        </Link>
      ) : null}
    </nav>
  );
}
