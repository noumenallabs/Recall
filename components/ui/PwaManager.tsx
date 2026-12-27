"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "../svg/BrandMark";
import { OfflineSyncGlyph } from "../svg/ExamPrimitives";
import {
  getOfflineQueueCount,
  getOfflineSyncReceiptCount,
} from "../../lib/offline-queue";
import {
  OFFLINE_STATE_EVENT,
  readOfflinePackMeta,
} from "../../lib/offline-pack";
import { useAnnouncer } from "./LiveRegion";

const SESSION_COUNT_KEY = "recall.pwa.sessions";
const INSTALL_DISMISSED_KEY = "recall.pwa.installDismissed";
const SESSION_MARK_KEY = "recall.pwa.counted";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function currentProfileScope(): string {
  try {
    return window.localStorage.getItem("recall.profile") || "default";
  } catch {
    return "default";
  }
}

export type PwaManagerProps = {
  /** Renders a deterministic banner state inline for /kit visual QA without side effects. */
  previewState?: "offline" | "pending" | "install";
};

/**
 * Registers the Recall service worker, shows offline pack availability and pending sync counts
 * when disconnected, and offers an install prompt after the learner's 3rd session (A16).
 */
export function PwaManager({ previewState }: PwaManagerProps = {}) {
  const pathname = usePathname();
  const onPracticeRoute =
    pathname === "/practice" || pathname === "/offline-practice";
  const [offline, setOffline] = useState(previewState === "offline");
  const [cachedPackCount, setCachedPackCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncedCount, setSyncedCount] = useState(0);
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showInstall, setShowInstall] = useState(previewState === "install");
  const { announceAssertive, announcePolite } = useAnnouncer();
  const prevOfflineRef = useRef(false);
  const prevShowInstallRef = useRef(false);

  useEffect(() => {
    if (previewState) return;
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    const syncOfflineState = () => {
      setOffline(!navigator.onLine);
      const scope = currentProfileScope();
      const meta = readOfflinePackMeta(window.localStorage, scope);
      setCachedPackCount(meta?.count ?? 0);
      setPendingCount(getOfflineQueueCount(window.localStorage, scope));
      setSyncedCount(getOfflineSyncReceiptCount(window.localStorage, scope));
    };
    syncOfflineState();
    window.addEventListener("online", syncOfflineState);
    window.addEventListener("offline", syncOfflineState);
    window.addEventListener("storage", syncOfflineState);
    window.addEventListener(OFFLINE_STATE_EVENT, syncOfflineState);

    let sessions = Number(
      window.localStorage.getItem(SESSION_COUNT_KEY) ?? "0",
    );
    if (!Number.isFinite(sessions) || sessions < 0) sessions = 0;
    if (!window.sessionStorage.getItem(SESSION_MARK_KEY)) {
      sessions += 1;
      window.localStorage.setItem(SESSION_COUNT_KEY, String(sessions));
      window.sessionStorage.setItem(SESSION_MARK_KEY, "1");
    }

    const dismissed =
      window.localStorage.getItem(INSTALL_DISMISSED_KEY) === "1";
    const onInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
      if (sessions >= 3 && !dismissed) setShowInstall(true);
    };
    window.addEventListener("beforeinstallprompt", onInstallPrompt);

    return () => {
      window.removeEventListener("online", syncOfflineState);
      window.removeEventListener("offline", syncOfflineState);
      window.removeEventListener("storage", syncOfflineState);
      window.removeEventListener(OFFLINE_STATE_EVENT, syncOfflineState);
      window.removeEventListener("beforeinstallprompt", onInstallPrompt);
    };
  }, [previewState]);

  async function triggerInstall() {
    if (previewState) return;
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setShowInstall(false);
    setInstallPrompt(null);
  }

  function dismissInstall() {
    if (previewState) return;
    window.localStorage.setItem(INSTALL_DISMISSED_KEY, "1");
    setShowInstall(false);
  }

  useEffect(() => {
    if (previewState) return;
    const wasOffline = prevOfflineRef.current;
    prevOfflineRef.current = offline;
    if (offline && !wasOffline) {
      announceAssertive(
        cachedPackCount > 0
          ? `Offline pack ready with ${cachedPackCount} ${cachedPackCount === 1 ? "question" : "questions"}. Keep practising; answers queue locally.`
          : "You’re offline. No daily pack cached on this device yet.",
      );
    } else if (!offline && wasOffline) {
      announcePolite("You’re back online.");
    }
  }, [
    previewState,
    offline,
    cachedPackCount,
    announceAssertive,
    announcePolite,
  ]);

  useEffect(() => {
    if (previewState) return;
    const wasShown = prevShowInstallRef.current;
    prevShowInstallRef.current = showInstall;
    if (showInstall && !wasShown && !offline) {
      announcePolite(
        "Install Recall on your home screen for faster daily sessions.",
      );
    }
  }, [previewState, showInstall, offline, announcePolite]);

  const isOffline = previewState ? previewState === "offline" : offline;
  const isInstall = previewState ? previewState === "install" : showInstall;
  const effectiveCachedPackCount =
    previewState === "offline" ? 5 : cachedPackCount;
  const effectivePendingCount = previewState
    ? previewState === "pending"
      ? 2
      : 0
    : pendingCount;
  const effectiveSyncedCount = previewState ? 0 : syncedCount;
  const showSyncedBanner =
    !isOffline &&
    effectivePendingCount === 0 &&
    effectiveSyncedCount > 0 &&
    !onPracticeRoute;
  if (
    !isOffline &&
    effectivePendingCount === 0 &&
    !showSyncedBanner &&
    !isInstall
  )
    return null;

  const pendingLabel =
    effectivePendingCount > 0
      ? `${effectivePendingCount} ${effectivePendingCount === 1 ? "answer" : "answers"} pending sync`
      : null;

  return (
    <div
      role="region"
      aria-label={
        isOffline || effectivePendingCount > 0 || showSyncedBanner
          ? "Offline and sync status"
          : "Install Recall"
      }
      className={previewState ? "pwa-banner pwa-banner--inline" : "pwa-banner"}
    >
      {isOffline ? (
        <div className="pwa-banner__row">
          <p className="pwa-banner__text pwa-banner__text--icon">
            <OfflineSyncGlyph mode="offline" size={16} />
            <span>
              {effectiveCachedPackCount > 0 ? (
                <>
                  <strong>Offline pack ready</strong> (
                  {effectiveCachedPackCount}{" "}
                  {effectiveCachedPackCount === 1 ? "question" : "questions"})
                  {pendingLabel
                    ? ` · ${pendingLabel}`
                    : " · Keep practising; answers queue locally."}
                </>
              ) : (
                <>
                  <strong>You’re offline.</strong> No daily pack cached on this
                  device yet
                  {pendingLabel ? ` · ${pendingLabel}` : "."}
                </>
              )}
            </span>
          </p>
          {effectiveCachedPackCount > 0 && !onPracticeRoute ? (
            <Link href="/practice" className="pwa-banner__btn">
              Open Today’s paper
            </Link>
          ) : null}
        </div>
      ) : effectivePendingCount > 0 ? (
        <div className="pwa-banner__row">
          <p className="pwa-banner__text pwa-banner__text--icon">
            <OfflineSyncGlyph mode="syncing" size={16} />
            <span>
              <strong>{pendingLabel}.</strong> Open Today’s paper to review
              synced results.
            </span>
          </p>
          {!onPracticeRoute ? (
            <Link href="/practice" className="pwa-banner__btn">
              Open Today’s paper
            </Link>
          ) : null}
        </div>
      ) : showSyncedBanner ? (
        <div className="pwa-banner__row">
          <p className="pwa-banner__text pwa-banner__text--icon">
            <OfflineSyncGlyph mode="syncing" size={16} />
            <span>
              <strong>
                Synced {effectiveSyncedCount} offline{" "}
                {effectiveSyncedCount === 1 ? "answer" : "answers"}.
              </strong>{" "}
              Open Today’s paper to review results.
            </span>
          </p>
          <Link href="/practice" className="pwa-banner__btn">
            Open Today’s paper
          </Link>
        </div>
      ) : (
        <div className="pwa-banner__row">
          <div className="pwa-banner__text--icon">
            <BrandMark size={24} />
            <p className="pwa-banner__text">
              Install Recall on your home screen for faster daily sessions.
            </p>
          </div>
          <div className="pwa-banner__actions">
            <button
              type="button"
              className="pwa-banner__btn"
              onClick={() => void triggerInstall()}
            >
              Install
            </button>
            <button
              type="button"
              className="pwa-banner__dismiss"
              onClick={dismissInstall}
            >
              Not now
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
