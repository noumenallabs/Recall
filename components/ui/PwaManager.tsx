'use client';

import {useEffect, useRef, useState} from 'react';
import {BrandMark} from '../svg/BrandMark';
import {OfflineSyncGlyph} from '../svg/ExamPrimitives';
import {useAnnouncer} from './LiveRegion';

const SESSION_COUNT_KEY = 'recall.pwa.sessions';
const INSTALL_DISMISSED_KEY = 'recall.pwa.installDismissed';
const SESSION_MARK_KEY = 'recall.pwa.counted';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
};

export type PwaManagerProps = {
  /** Renders a deterministic banner state inline for /kit visual QA without side effects. */
  previewState?: 'offline' | 'install';
};

/**
 * Registers the Recall service worker, shows a calm offline banner when disconnected,
 * and offers an install prompt after the learner's 3rd session (A16).
 */
export function PwaManager({previewState}: PwaManagerProps = {}) {
  const [offline, setOffline] = useState(previewState === 'offline');
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstall, setShowInstall] = useState(previewState === 'install');
  const {announceAssertive, announcePolite} = useAnnouncer();
  const prevOfflineRef = useRef(false);
  const prevShowInstallRef = useRef(false);

  useEffect(() => {
    if (previewState) return;
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      void navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    const syncOnline = () => {
      setOffline(!navigator.onLine);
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
    window.localStorage.setItem(INSTALL_DISMISSED_KEY, '1');
    setShowInstall(false);
  }

  useEffect(() => {
    if (previewState) return;
    const wasOffline = prevOfflineRef.current;
    prevOfflineRef.current = offline;
    if (offline && !wasOffline) {
      announceAssertive('You’re offline. Answers you’ve already checked are saved. Reconnect to check new ones.');
    } else if (!offline && wasOffline) {
      announcePolite('You’re back online.');
    }
  }, [previewState, offline, announceAssertive, announcePolite]);

  useEffect(() => {
    if (previewState) return;
    const wasShown = prevShowInstallRef.current;
    prevShowInstallRef.current = showInstall;
    if (showInstall && !wasShown && !offline) {
      announcePolite('Install Recall on your home screen for faster daily sessions.');
    }
  }, [previewState, showInstall, offline, announcePolite]);

  const isOffline = previewState ? previewState === 'offline' : offline;
  const isInstall = previewState ? previewState === 'install' : showInstall;
  if (!isOffline && !isInstall) return null;

  return (
    <div className={previewState ? 'pwa-banner pwa-banner--inline' : 'pwa-banner'}>
      {isOffline ? (
        <p className="pwa-banner__text" style={{display: 'inline-flex', alignItems: 'center', gap: 8}}>
          <OfflineSyncGlyph mode="offline" size={16} />
          <span>You’re offline. Answers you’ve already checked are saved. Reconnect to check new ones.</span>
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
