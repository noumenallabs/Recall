"use client";

import { useEffect, useRef, useSyncExternalStore, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { isFocusPath } from "./ui/BottomNav";
import {
  bumpRefreshEpoch,
  hasDataChanged,
  subscribeFreshness,
  takeDataChanged,
} from "../lib/data-freshness";

/**
 * Refreshes the current page after the student changed data, so a preloaded page never keeps
 * showing counts from before the change (lib/data-freshness explains why the server cannot do it).
 * On an ordinary page it refreshes at once. In a session (paper, baseline, hunt...) it waits, so the
 * session screen never redraws mid-question, and refreshes the first page after the session instead.
 */
export function FreshAfterChange() {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const changed = useSyncExternalStore(
    subscribeFreshness,
    hasDataChanged,
    () => false,
  );
  const started = useRef(false);

  useEffect(() => {
    if (!changed || isFocusPath(pathname)) return;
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
