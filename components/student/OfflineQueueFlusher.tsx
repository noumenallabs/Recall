'use client';

import {useEffect} from 'react';
import {offlineAnswerCoordinator} from '../../lib/offline-answer-coordinator';
import {realActions} from './actions';

/**
 * Flushes profile-scoped queued answers on mount (when online) and whenever
 * connectivity returns, so students landing on Home (`/`) or any student route
 * automatically replay saved offline answers.
 */
export function OfflineQueueFlusher() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const flushPending = () => {
      if (navigator.onLine === false) return;
      if (offlineAnswerCoordinator.readCount(window.localStorage) === 0) return;
      void offlineAnswerCoordinator.flush((payload) => realActions.answerAction(payload), {
        storage: window.localStorage,
      });
    };

    flushPending();
    window.addEventListener('online', flushPending);
    return () => window.removeEventListener('online', flushPending);
  }, []);

  return null;
}
