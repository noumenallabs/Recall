"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { refreshEpoch, subscribeFreshness } from "../../lib/data-freshness";

/** Whether the connection can spare background requests (Chromium reports this; others assume yes). */
function canWarm(): boolean {
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  if (connection?.saveData) return false;
  return !/2g$/.test(connection?.effectiveType ?? "");
}

/**
 * Loads the other tabs in the background once the current page is idle, so a tab tap shows a page
 * the phone already has instead of waiting a round trip to the server.
 *
 * router.prefetch(href, {kind: 'full'}) is a full prefetch: the page and its data, kept for 5 minutes (staleTimes.static).
 * A tab that is still fresh is skipped by the router, so calling this on every navigation only
 * fetches tabs that expired or were cleared by a server action's revalidatePath (an answer, a
 * logged miss), which is when they should be fetched again. Tabs load one after another, not all at
 * once, so they never compete with the page the student is looking at.
 */
export function useTabWarmup(
  hrefs: readonly string[],
  current: string,
  enabled: boolean,
) {
  const router = useRouter();
  // A refresh after the student changed data clears preloaded tabs; load them again once it is done.
  const epoch = useSyncExternalStore(subscribeFreshness, refreshEpoch, () => 0);
  useEffect(() => {
    if (!enabled || !canWarm()) return;
    const targets = hrefs.filter((href) => href !== current);
    const timers: number[] = [];
    const start = () =>
      targets.forEach((href, i) =>
        timers.push(
          window.setTimeout(
            () => router.prefetch(href, { kind: "full" }),
            i * 250,
          ),
        ),
      );
    const idle = window.requestIdleCallback
      ? window.requestIdleCallback(start, { timeout: 2000 })
      : window.setTimeout(start, 1200);
    return () => {
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [hrefs, current, enabled, router, epoch]);
}
