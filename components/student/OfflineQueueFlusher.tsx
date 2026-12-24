'use client';

import {useEffect} from 'react';
import {flushOfflineQueueBatch, readOfflineQueue, type OfflineAction} from '../../lib/offline-queue';
import {notifyOfflineStateChange} from '../../lib/offline-pack';
import {replayAnswersBatchAction} from './actions';
import type {OfflineAnswerPayload} from './usePracticeSession';

function currentProfileScope(): string {
  if (typeof window === 'undefined') return 'default';
  try {
    return window.localStorage.getItem('recall.profile') || 'default';
  } catch {
    return 'default';
  }
}

/**
 * Mounts in StudentShell so queued offline answers flush automatically on mount and on
 * reconnect across every student route, including Home (`/`). Concurrent triggers with
 * `usePracticeSession` coalesce via `flushOfflineQueueBatch`'s per-scope single-flight lock.
 */
export function OfflineQueueFlusher() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const flush = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const scope = currentProfileScope();
      if (readOfflineQueue(window.localStorage, scope).length === 0) return;
      void flushOfflineQueueBatch(
        async (entries: OfflineAction[]) => {
          const answers = entries.map((entry) => {
            const p = (entry.payload ?? entry) as OfflineAnswerPayload;
            return {
              itemId: p.itemId,
              versionId: p.versionId,
              selectedIndices: p.selectedIndices,
              confidence: p.confidence,
              mode: p.mode,
              requestKey: p.requestKey,
            };
          });
          const r = await replayAnswersBatchAction({answers, compact: true});
          if (!r.ok) {
            return {
              ok: false,
              sessionExpired: Boolean('sessionExpired' in r && r.sessionExpired),
              transportError: Boolean('transportError' in r && r.transportError),
            };
          }
          return r.data;
        },
        window.localStorage,
        scope,
      ).finally(() => {
        notifyOfflineStateChange();
      });
    };
    flush();
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, []);

  return null;
}
