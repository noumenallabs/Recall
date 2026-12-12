'use client';

import {useEffect, useState} from 'react';
import {getOfflineQueueCount} from '../../lib/offline-queue.mjs';
import {BrandMark} from '../svg/BrandMark';
import {OfflineSyncGlyph} from '../svg/ExamPrimitives';

const SESSION_COUNT_KEY = 'recall.pwa.sessions';
const INSTALL_DISMISSED_KEY = 'recall.pwa.installDismissed';
const SESSION_MARK_KEY = 'recall.pwa.counted';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
};

/**
 * Registers the Recall service worker, shows a calm offline banner when disconnected,
 * and offers an install prompt after the learner's 3rd session (A16).
 */
export function PwaManager() {
  const [offline, setOffline] = useState(false);
  const [queued, setQueued] = useState(0);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstall, setShowInstall] = useState(false);

  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      void navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    const syncOnline = () => {
      setOffline(!navigator.onLine);
      setQueued(getOfflineQueueCount());
    };
    syncOnline();
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);

    let sessions = Number(window.localStorage.getItem(SESSION_COUNT_KEY) ?? '0');
    if (!Number.isFinite(sessions) || sessions < 0) sessions = 0;
    if (!window.sessionStorage.getItem(SESSION_MARK_KEY)) {
      sessions += 1;
      window.localStorage.setItem(SESSION_COUNT_KEY, String(sessions));
      window.sessionStorage.setItem(SESSION_MARK_KEY, '1');
    }

    const dismissed = window.localStorage.getItem(INSTALL_DISMISSED_KEY) === '1';
    const onInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
      if (sessions >= 3 && !dismissed) setShowInstall(true);
    };
    window.addEventListener('beforeinstallprompt', onInstallPrompt);

    return () => {
      window.removeEventListener('online', syncOnline);
      window.removeEventListener('offline', syncOnline);
      window.removeEventListener('beforeinstallprompt', onInstallPrompt);
    };
  }, []);

  async function triggerInstall() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setShowInstall(false);
    setInstallPrompt(null);
  }

  function dismissInstall() {
    window.localStorage.setItem(INSTALL_DISMISSED_KEY, '1');
    setShowInstall(false);
  }

  if (!offline && !showInstall) return null;

  return (
    <div className="pwa-banner" role="status" aria-live="polite">
      {offline ? (
        <p className="pwa-banner__text" style={{display: 'inline-flex', alignItems: 'center', gap: 8}}>
          <OfflineSyncGlyph mode={queued > 0 ? 'syncing' : 'offline'} size={16} />
          <span>
            You’re offline.{queued > 0 ? ` ${queued} queued ${queued === 1 ? 'answer' : 'answers'} will sync when you reconnect.` : ' Reconnect to sync new answers.'}
          </span>
        </p>
      ) : (
        <div className="pwa-banner__row">
          <div style={{display: 'inline-flex', alignItems: 'center', gap: 10}}>
            <BrandMark size={24} />
            <p className="pwa-banner__text">Install Recall on your home screen for faster daily sessions.</p>
          </div>
          <div className="pwa-banner__actions">
            <button type="button" className="pwa-banner__btn" onClick={() => void triggerInstall()}>
              Install
            </button>
            <button type="button" className="pwa-banner__dismiss" onClick={dismissInstall}>
              Not now
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
