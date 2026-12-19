'use client';

import {useEffect, useSyncExternalStore} from 'react';
import {useRouter} from 'next/navigation';
import {refreshEpoch, subscribeFreshness} from '../../lib/data-freshness';
import {startTabWarmup} from '../../lib/tab-warmup';

/** Whether the connection can spare background requests (Chromium reports this; others assume yes). */
function canWarm(): boolean {
  const connection = (navigator as Navigator & {connection?: {saveData?: boolean; effectiveType?: string}}).connection;
  if (connection?.saveData) return false;
  return !/2g$/.test(connection?.effectiveType ?? '');
}

/**
 * Loads the other tabs in the background once the current page is idle and visible, so a tab tap
 * shows a page the phone already has instead of waiting a round trip to the server.
 *
 * router.prefetch(href, {kind: 'full'}) is a full prefetch: the page and its data, kept for 5 minutes (staleTimes.static).
 * A tab that is still fresh is skipped by the router, so calling this on every navigation only
 * fetches tabs that expired or were cleared by a server action's revalidatePath (an answer, a
 * logged miss), which is when they should be fetched again. Warmup pauses while the document is
 * hidden, debounces post-mutation refreshes (`epoch > 0`), and fires at most one staggered tab
 * prefetch at a time so background prefetches never compete with interactive requests.
 */
export function useTabWarmup(hrefs: readonly string[], current: string, enabled: boolean) {
  const router = useRouter();
  // A refresh after the student changed data clears preloaded tabs; load them again after a quiet cooldown.
  const epoch = useSyncExternalStore(subscribeFreshness, refreshEpoch, () => 0);
  useEffect(() => {
    if (!enabled || !canWarm()) return;
    const targets = hrefs.filter((href) => href !== current);
    return startTabWarmup({
      targets,
      epoch,
      prefetch: (href) => router.prefetch(href, {kind: 'full'}),
      doc: document,
      scheduler: {
        setTimeout: (fn, ms) => window.setTimeout(fn, ms),
        clearTimeout: (id) => window.clearTimeout(id as number),
        requestIdleCallback: window.requestIdleCallback
          ? (cb, opts) => window.requestIdleCallback(cb, opts)
          : undefined,
        cancelIdleCallback: window.cancelIdleCallback
          ? (id) => window.cancelIdleCallback(id)
          : undefined,
      },
    });
  }, [hrefs, current, enabled, router, epoch]);
}
