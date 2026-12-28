'use client';

import {useCallback, useEffect, useState} from 'react';
import {Download} from 'lucide-react';
import {
  OFFLINE_STATE_EVENT,
  clearOfflineDailyPack,
  readOfflinePackMeta,
  saveOfflineDailyPack,
  type OfflineDailyPackMeta,
} from '../../lib/offline-pack';
import type {DailyEmptyReason} from '../../lib/traps';
import {useAnnouncer} from '../ui/LiveRegion';
import {realActions} from './actions';
import {plural} from './format';

function emptyPackNotice(emptyReason: DailyEmptyReason | null | undefined, doneToday: number, size: number): string {
  if (emptyReason === 'cap_reached') {
    return 'Daily cap reached for today’s paper. Offline copy cleared.';
  }
  if (emptyReason === 'no_items_available') {
    return 'No questions are available in today’s paper right now. Offline copy cleared.';
  }
  if (emptyReason === 'daily_target_done' || (!emptyReason && size > 0 && doneToday >= size)) {
    return 'Today’s paper is already done. Offline copy cleared.';
  }
  return 'No questions are available in today’s paper right now. Offline copy cleared.';
}

function readProfileScope(): string {
  try {
    return window.localStorage.getItem('recall.profile') || 'default';
  } catch {
    return 'default';
  }
}

function CloudDoneIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h2-offline-bar__icon"
    >
      <path d="M17.5 19H7a5 5 0 0 1-.5-9.97A7 7 0 0 1 19.86 11a4 4 0 0 1-2.36 8Z" />
      <path d="m9.5 13.5 1.8 1.8 3.7-3.8" />
    </svg>
  );
}

/**
 * Proactive offline download and online readiness status for Today’s paper on Home.
 * Reads profile-scoped metadata from localStorage and writes pre-answer items to IndexedDB.
 */
export function OfflinePackControl() {
  const [mounted, setMounted] = useState(false);
  const [online, setOnline] = useState(true);
  const [meta, setMeta] = useState<OfflineDailyPackMeta | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const {announcePolite, announceAssertive} = useAnnouncer();

  const syncState = useCallback(() => {
    setOnline(typeof navigator === 'undefined' ? true : navigator.onLine);
    const scope = readProfileScope();
    setMeta(readOfflinePackMeta(window.localStorage, scope));
    setMounted(true);
  }, []);

  useEffect(() => {
    syncState();
    window.addEventListener(OFFLINE_STATE_EVENT, syncState);
    window.addEventListener('storage', syncState);
    window.addEventListener('online', syncState);
    window.addEventListener('offline', syncState);
    return () => {
      window.removeEventListener(OFFLINE_STATE_EVENT, syncState);
      window.removeEventListener('storage', syncState);
      window.removeEventListener('online', syncState);
      window.removeEventListener('offline', syncState);
    };
  }, [syncState]);

  async function handleSaveOffline() {
    if (busy || !online) return;
    setBusy(true);
    setError(null);
    setNotice(null);

    const scope = readProfileScope();
    try {
      const res = await realActions.prefetchDailyPackAction();
      if (!res.ok || !res.data) {
        const message = (!res.ok && res.message) || 'Could not save Today’s paper offline. Try again.';
        setError(message);
        announceAssertive(message);
        return;
      }

      const items = res.data.items ?? [];
      if (items.length === 0) {
        await clearOfflineDailyPack({scopeKey: scope});
        setMeta(null);
        const message = emptyPackNotice(res.data.emptyReason, res.data.doneToday, res.data.size);
        setNotice(message);
        announcePolite(message);
        return;
      }

      const saved = await saveOfflineDailyPack(
        {items, answeredBefore: res.data.doneToday},
        {scopeKey: scope},
      );
      if (!saved) {
        setMeta(null);
        const message =
          'Offline storage isn’t available on this device. Check browser storage settings or leave private browsing, then try again.';
        setError(message);
        announceAssertive(message);
        return;
      }

      // Warm the offline practice shell so public/sw.js caches it for offline /practice navigations.
      if (typeof fetch === 'function') {
        await fetch('/offline-practice', {cache: 'no-cache', credentials: 'same-origin'}).catch(() => {});
      }

      setMeta({
        count: saved.items.length,
        cachedAt: saved.cachedAt,
        answeredBefore: saved.answeredBefore,
      });
      announcePolite(`Saved offline: ${plural(saved.items.length, 'question', 'questions')}.`);
    } catch {
      const message = 'Could not save Today’s paper offline on this device. Try again.';
      setError(message);
      announceAssertive(message);
    } finally {
      setBusy(false);
    }
  }

  if (!mounted) return null;

  const hasSavedPack = Boolean(meta && meta.count > 0);
  if (!hasSavedPack && !online && !error && !notice) return null;

  return (
    <div className="h2-offline-bar" data-offline-status={hasSavedPack ? 'saved' : 'unsaved'}>
      <div className="h2-offline-bar__row">
        {hasSavedPack && meta ? (
          <>
            <span className="h2-offline-bar__status h2-offline-bar__status--ready">
              <CloudDoneIcon />
              <span className="h2-offline-bar__label ui-num">
                Saved offline · {plural(meta.count, 'question', 'questions')}
              </span>
            </span>
            {online ? (
              <button
                type="button"
                className="h2-offline-bar__btn h2-offline-bar__btn--refresh"
                onClick={() => void handleSaveOffline()}
                disabled={busy}
                aria-busy={busy || undefined}
              >
                {busy ? 'Refreshing…' : 'Refresh'}
              </button>
            ) : null}
          </>
        ) : online ? (
          <button
            type="button"
            className="h2-offline-bar__btn h2-offline-bar__btn--save"
            onClick={() => void handleSaveOffline()}
            disabled={busy}
            aria-busy={busy || undefined}
          >
            <Download size={16} aria-hidden="true" className="h2-offline-bar__icon" />
            <span>{busy ? 'Saving offline…' : 'Save offline'}</span>
          </button>
        ) : null}
      </div>

      {error ? (
        <p className="h2-offline-bar__msg h2-offline-bar__msg--error" role="alert">
          {error}
        </p>
      ) : notice ? (
        <p className="h2-offline-bar__msg" role="status">
          {notice}
        </p>
      ) : null}
    </div>
  );
}
