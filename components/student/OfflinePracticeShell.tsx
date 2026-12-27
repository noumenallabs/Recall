"use client";

import { useEffect, useState } from "react";
import { QuizFlow } from "./QuizFlow";
import { FocusHeader } from "./FocusHeader";
import { PracticeSkeleton } from "./LoadingSkeletons";
import { Button, buttonClassName } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { PwaManager } from "../ui/PwaManager";
import {
  clearOfflineDailyPack,
  readOfflineDailyPack,
  type OfflineDailyPackRecord,
} from "../../lib/offline-pack";
import { readOfflineQueue } from "../../lib/offline-queue";
import { buildSupportHref } from "../../lib/support";

function readProfileScope(): string {
  try {
    return window.localStorage.getItem("recall.profile") || "default";
  } catch {
    return "default";
  }
}

function readAuthMode(): { guestMode: boolean; allowSignIn: boolean } {
  try {
    const raw = window.localStorage.getItem("recall.authMode");
    if (!raw) return { guestMode: true, allowSignIn: false };
    const parsed = JSON.parse(raw) as {
      guestMode?: boolean;
      allowSignIn?: boolean;
    };
    return {
      guestMode: Boolean(parsed.guestMode),
      allowSignIn: Boolean(parsed.allowSignIn),
    };
  } catch {
    return { guestMode: true, allowSignIn: false };
  }
}

/**
 * Client-only shell served by public/sw.js when navigating to /practice while offline.
 * Loads the profile-scoped cached daily pack (without answer keys) from IndexedDB.
 */
export function OfflinePracticeShell() {
  const [loading, setLoading] = useState(true);
  const [pack, setPack] = useState<OfflineDailyPackRecord | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [authMode, setAuthMode] = useState<{
    guestMode: boolean;
    allowSignIn: boolean;
  }>({
    guestMode: true,
    allowSignIn: false,
  });

  useEffect(() => {
    let alive = true;
    const scope = readProfileScope();
    setAuthMode(readAuthMode());
    const queued = readOfflineQueue(window.localStorage, scope);
    setPendingCount(queued.length);
    const queuedItemIds = new Set(
      queued
        .filter((entry) => entry.type === "answer")
        .map((entry) => {
          const itemId = entry.payload?.itemId;
          return typeof itemId === "string" ? itemId : null;
        })
        .filter((id): id is string => id !== null),
    );
    void readOfflineDailyPack({ scopeKey: scope }).then((loaded) => {
      if (!alive) return;
      if (!loaded) {
        setPack(null);
        setLoading(false);
        return;
      }
      const remainingItems = loaded.items.filter(
        (item) => !queuedItemIds.has(item.itemId),
      );
      const filteredOut = loaded.items.length - remainingItems.length;
      if (remainingItems.length === 0) {
        setPack(null);
        void clearOfflineDailyPack({ scopeKey: scope });
      } else {
        setPack({
          ...loaded,
          items: remainingItems,
          answeredBefore: loaded.answeredBefore + filteredOut,
        });
      }
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (loading) {
    return (
      <>
        <PwaManager />
        <main id="main-content" tabIndex={-1} className="student-main">
          <PracticeSkeleton label="Loading offline paper" />
        </main>
      </>
    );
  }

  if (!pack || pack.items.length === 0) {
    return (
      <>
        <PwaManager />
        <main id="main-content" tabIndex={-1} className="student-main">
          <div className="student-stack focus-session">
            <FocusHeader label="Today’s paper" />
            <h1 className="student-h1">You’re offline.</h1>
            <EmptyState
              title="No cached daily pack on this device."
              body={
                pendingCount > 0
                  ? `You have ${pendingCount} ${pendingCount === 1 ? "answer" : "answers"} saved locally and waiting to sync. Reconnect once to load Today’s paper and sync your answers.`
                  : "Save Today’s paper offline from Home, or open it once while online to cache the current set on this device."
              }
              action={
                <div className="error-view__actions">
                  <Button size="lg" onClick={() => window.location.reload()}>
                    Try again
                  </Button>
                  <a
                    href={buildSupportHref({
                      subject: "Recall offline sync issue",
                    })}
                    className={buttonClassName("secondary", "lg")}
                  >
                    Contact support
                  </a>
                </div>
              }
            />
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <PwaManager />
      <main id="main-content" tabIndex={-1} className="student-main">
        <QuizFlow
          mode="daily"
          items={pack.items}
          answeredBefore={pack.answeredBefore}
          guestMode={authMode.guestMode}
          allowSignIn={authMode.allowSignIn}
          fromOfflineCache
        />
      </main>
    </>
  );
}
