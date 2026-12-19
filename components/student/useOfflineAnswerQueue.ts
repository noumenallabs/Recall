'use client';

import {useCallback, useEffect, useState} from 'react';
import {
  currentProfileScope,
  offlineAnswerCoordinator,
  type OfflineAnswerPayload,
} from '../../lib/offline-answer-coordinator';
import {realActions} from './actions';

export type OfflineAnswerQueueState = {
  queuedCount: number;
  queuedVersionChanged: number;
  sessionExpired: boolean;
  flushing: boolean;
  enqueue: (payload: OfflineAnswerPayload, options?: {sessionExpired?: boolean}) => void;
  flush: () => Promise<void>;
};

export function useOfflineAnswerQueue({preview = false}: {preview?: boolean} = {}): OfflineAnswerQueueState {
  const [queuedCount, setQueuedCount] = useState(0);
  const [queuedVersionChanged, setQueuedVersionChanged] = useState(0);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [flushing, setFlushing] = useState(false);

  const flush = useCallback(async () => {
    if (preview || typeof window === 'undefined') return;
    const scope = currentProfileScope();
    const pendingCount = offlineAnswerCoordinator.readCount(window.localStorage, scope);
    setQueuedCount(pendingCount);
    if (pendingCount === 0) return;

    setFlushing(true);
    try {
      await offlineAnswerCoordinator.flush((payload) => realActions.answerAction(payload), {
        storage: window.localStorage,
        scope,
      });
    } finally {
      setFlushing(false);
    }
  }, [preview]);

  const enqueue = useCallback(
    (payload: OfflineAnswerPayload, options?: {sessionExpired?: boolean}) => {
      if (preview || typeof window === 'undefined') return;
      offlineAnswerCoordinator.enqueue(payload, {
        storage: window.localStorage,
        sessionExpired: options?.sessionExpired,
      });
    },
    [preview],
  );

  useEffect(() => {
    if (preview || typeof window === 'undefined') return;

    const unsubscribe = offlineAnswerCoordinator.subscribe((snapshot) => {
      if (snapshot.scope !== currentProfileScope()) return;
      setQueuedCount(snapshot.count);
      if (snapshot.versionChangedDelta > 0) {
        setQueuedVersionChanged((n) => n + snapshot.versionChangedDelta);
      }
      if (snapshot.sessionExpired !== undefined) {
        setSessionExpired(snapshot.sessionExpired);
      }
    });

    const initialCount = offlineAnswerCoordinator.readCount(window.localStorage);
    setQueuedCount(initialCount);
    if (initialCount > 0 && navigator.onLine !== false) {
      void flush();
    }

    const onOnline = () => {
      void flush();
    };
    window.addEventListener('online', onOnline);
    return () => {
      unsubscribe();
      window.removeEventListener('online', onOnline);
    };
  }, [flush, preview]);

  return {
    queuedCount,
    queuedVersionChanged,
    sessionExpired,
    flushing,
    enqueue,
    flush,
  };
}
