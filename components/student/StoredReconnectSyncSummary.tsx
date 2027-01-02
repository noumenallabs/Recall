'use client';

import {useCallback, useEffect, useState} from 'react';
import dynamic from 'next/dynamic';
import {clearOfflineSyncReceipt, readOfflineSyncReceipt} from '../../lib/offline-queue';
import {OFFLINE_STATE_EVENT, notifyOfflineStateChange} from '../../lib/offline-pack';
import {LazyPanelBoundary} from './LazyPanelBoundary';
import type {SyncedAnswerSummary, SyncedVersionNotice} from './usePracticeSession';

const loadReconnectSyncSummary = () =>
  import('./ReconnectSyncSummary').then((mod) => mod.ReconnectSyncSummary);

const LazyReconnectSyncSummary = dynamic(loadReconnectSyncSummary, {ssr: false});

function currentProfileScope(): string {
  if (typeof window === 'undefined') return 'default';
  try {
    return window.localStorage.getItem('recall.profile') || 'default';
  } catch {
    return 'default';
  }
}

/**
 * Lightweight storage-backed wrapper around `ReconnectSyncSummary` for static
 * practice routes (completed daily screen and empty-set screen) that do not
 * mount `QuizFlow`. Reads `localStorage` first and only loads the summary
 * chunk when a stored sync receipt is present.
 */
export function StoredReconnectSyncSummary() {
  const [syncedResults, setSyncedResults] = useState<SyncedAnswerSummary[]>([]);
  const [versionChanged, setVersionChanged] = useState<SyncedVersionNotice[]>([]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncReceipt = () => {
      const receipt = readOfflineSyncReceipt(window.localStorage, currentProfileScope());
      setSyncedResults(receipt.syncedResults);
      setVersionChanged(receipt.versionChanged);
    };
    syncReceipt();
    window.addEventListener(OFFLINE_STATE_EVENT, syncReceipt);
    window.addEventListener('storage', syncReceipt);
    return () => {
      window.removeEventListener(OFFLINE_STATE_EVENT, syncReceipt);
      window.removeEventListener('storage', syncReceipt);
    };
  }, []);

  const dismiss = useCallback(() => {
    if (typeof window !== 'undefined') {
      clearOfflineSyncReceipt(window.localStorage, currentProfileScope());
      notifyOfflineStateChange();
    }
    setSyncedResults([]);
    setVersionChanged([]);
  }, []);

  if (syncedResults.length === 0 && versionChanged.length === 0) return null;

  return (
    <LazyPanelBoundary label="Sync summary">
      <LazyReconnectSyncSummary
        syncedResults={syncedResults}
        versionChanged={versionChanged}
        onDismiss={dismiss}
      />
    </LazyPanelBoundary>
  );
}
