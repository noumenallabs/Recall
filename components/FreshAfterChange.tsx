'use client';

import {useEffect, useRef, useSyncExternalStore, useTransition} from 'react';
import {usePathname, useRouter} from 'next/navigation';
import {isFocusPath} from './ui/BottomNav';
import {bumpRefreshEpoch, hasDataChanged, subscribeFreshness, takeDataChanged} from '../lib/data-freshness';

/**
 * Routes where an immediate router.refresh() after a write is counterproductive:
 * - focus paths (question sessions): would redraw mid-question
 * - /log: multi-step GT entry form that renders no server counts; refreshing on every
 *   logged trap causes redundant RSC fetches and a brief Next.js metadata <title> gap
 * - /receipt/*: freshly rendered per-GT receipt (never preloaded by tab warmup)
 */
function shouldDeferRefresh(pathname: string): boolean {
  return (
    isFocusPath(pathname) ||
    pathname === '/log' ||
    pathname.startsWith('/log/') ||
    pathname === '/receipt' ||
    pathname.startsWith('/receipt/')
  );
}

/**
 * Refreshes the current page after the student changed data, so a preloaded page never keeps
 * showing counts from before the change (lib/data-freshness explains why the server cannot do it).
 * On an ordinary page it refreshes at once. In a session (paper, baseline, hunt...) or during GT
 * logging it waits, so the active screen never redraws mid-flow, and refreshes the first
 * ordinary page afterward instead.
 */
export function FreshAfterChange() {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const changed = useSyncExternalStore(subscribeFreshness, hasDataChanged, () => false);
  const started = useRef(false);

  useEffect(() => {
    if (!changed || shouldDeferRefresh(pathname)) return;
    takeDataChanged();
    started.current = true;
    startRefresh(() => router.refresh());
  }, [changed, pathname, router]);

  useEffect(() => {
    if (refreshing || !started.current) return;
    started.current = false;
    bumpRefreshEpoch();
  }, [refreshing]);

  return null;
}
