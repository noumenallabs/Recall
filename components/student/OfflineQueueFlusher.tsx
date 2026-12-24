'use client';

import {useEffect} from 'react';
import {flushOfflineQueue, readOfflineQueue, type OfflineAction} from '../../lib/offline-queue';
import {notifyOfflineStateChange} from '../../lib/offline-pack';
import {replayAnswerAction} from './replay-answer';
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
 * `usePracticeSession` coalesce via `flushOfflineQueue`'s per-scope single-flight lock.
 */
export function OfflineQueueFlusher() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const flush = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const scope = currentProfileScope();
      if (readOfflineQueue(window.localStorage, scope).length === 0) return;
      void flushOfflineQueue(
        async (entry: OfflineAction) => {
          const p = (entry.payload ?? entry) as OfflineAnswerPayload;
          const r = await replayAnswerAction({
            itemId: p.itemId,
            versionId: p.versionId,
            selectedIndices: p.selectedIndices,
            confidence: p.confidence,
            mode: p.mode,
            requestKey: p.requestKey,
            elapsedMs: p.elapsedMs ?? null,
          });
          if (r.ok) {
            return {
              ok: true,
              summary: {
                itemId: p.itemId,
                title: p.title || 'Question',
                correct: r.data.correct,
                confidence: p.confidence,
                dueOn: r.data.dueOn,
              },
            };
          }
          return {
            ok: false,
            versionChanged: Boolean('versionChanged' in r && r.versionChanged),
            sessionExpired: Boolean('sessionExpired' in r && r.sessionExpired),
            transportError: Boolean('transportError' in r && r.transportError),
          };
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
