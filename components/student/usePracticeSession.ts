'use client';

import {useCallback, useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {useAnnouncer, type Confidence, type ConfidencePreview} from '../ui';
import type {Mode} from '../../lib/traps';
import {
  clearGuestRenewalCookie,
  enqueueOfflineAction,
  flushOfflineQueue,
  migrateOfflineQueue,
  readOfflineQueue,
  type OfflineAction,
} from '../../lib/offline-queue';
import {notifyOfflineStateChange, pruneOfflineDailyPackItem} from '../../lib/offline-pack';
import {formatReconnectSyncAnnouncement, resolvePracticeShortcut, shouldEnqueueAnswerFailure} from '../../lib/practice-session';
import {replayAnswerAction, type ActionFailure, type StudentActions} from './actions';

export type OfflineAnswerPayload = {
  itemId: string;
  versionId: string;
  title?: string;
  selectedIndices: number[];
  confidence: Confidence | null;
  mode: Mode;
  requestKey: string;
};

export type SyncedAnswerSummary = {
  itemId: string;
  title: string;
  correct: boolean;
  confidence: Confidence | null;
  dueOn: string | null;
};

export type SyncedVersionNotice = {
  itemId: string;
  title: string;
  versionId: string;
};

export const SHORTCUTS_STORAGE_KEY = 'recall.shortcuts.v1';
export const SHORTCUTS_CHANGE_EVENT = 'recall:shortcuts-change';

// Fallback used only when localStorage throws (e.g. private browsing or restricted storage).
let shortcutsMemoryFallback: boolean | null = null;

/**
 * Reads the persisted keyboard shortcuts preference from localStorage.
 * Defaults to `true` when unset, invalid, on the server, or if storage is blocked.
 */
export function readShortcutsEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(SHORTCUTS_STORAGE_KEY);
    if (raw === null) return true;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'boolean') return parsed;
    return true;
  } catch {
    return shortcutsMemoryFallback ?? true;
  }
}

/**
 * Persists the keyboard shortcuts preference to localStorage and notifies
 * listeners in the current tab.
 */
export function writeShortcutsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(enabled));
    shortcutsMemoryFallback = null;
  } catch {
    shortcutsMemoryFallback = enabled;
  }
  window.dispatchEvent(new Event(SHORTCUTS_CHANGE_EVENT));
}

function subscribeShortcutsEnabled(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === SHORTCUTS_STORAGE_KEY) {
      listener();
    }
  };
  const onCustom = () => {
    listener();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(SHORTCUTS_CHANGE_EVENT, onCustom);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(SHORTCUTS_CHANGE_EVENT, onCustom);
  };
}

function getShortcutsServerSnapshot(): boolean {
  return true;
}

/**
 * React hook returning the synchronized keyboard shortcuts preference and a setter.
 */
export function useShortcutsEnabled(): readonly [boolean, (enabled: boolean) => void] {
  const enabled = useSyncExternalStore(
    subscribeShortcutsEnabled,
    readShortcutsEnabled,
    getShortcutsServerSnapshot,
  );
  const setEnabled = useCallback((next: boolean) => {
    writeShortcutsEnabled(next);
  }, []);
  return [enabled, setEnabled] as const;
}

function currentProfileScope(): string {
  if (typeof window === 'undefined') return 'default';
  try {
    return window.localStorage.getItem('recall.profile') || 'default';
  } catch {
    return 'default';
  }
}

function readStoredAuthMode(): {guestMode: boolean; allowSignIn: boolean; isAnonymous: boolean} {
  if (typeof window === 'undefined') return {guestMode: false, allowSignIn: true, isAnonymous: false};
  try {
    const raw = window.localStorage.getItem('recall.authMode');
    if (!raw) return {guestMode: false, allowSignIn: true, isAnonymous: false};
    const parsed = JSON.parse(raw) as {guestMode?: boolean; allowSignIn?: boolean; isAnonymous?: boolean};
    return {
      guestMode: Boolean(parsed.guestMode),
      allowSignIn: Boolean(parsed.allowSignIn),
      isAnonymous: parsed.isAnonymous === true,
    };
  } catch {
    return {guestMode: false, allowSignIn: true, isAnonymous: false};
  }
}

export type UsePracticeSessionOptions = {
  act: StudentActions;
  preview?: boolean;
  active: boolean;
  itemId: string | null;
  optionCount: number;
  askConfidence: boolean;
  selectedCount: number;
  revealed: boolean;
  locked: boolean;
  onSelectOption: (index: number) => void;
  onSelectConfidence: (confidence: Confidence) => void;
  onCheck: () => void;
  onAdvance: () => void;
  /** Skip fetching interval previews in this hook when the caller resolves embedded previews directly. */
  disableIntervalPreviewFetch?: boolean;
  /** Increment to force re-fetching interval previews (e.g. after undo). */
  intervalPreviewReload?: number;
  /** Disable built-in keydown listener when caller uses useReviewShortcuts. */
  disableShortcuts?: boolean;
  /** Optional callback invoked after reveal verdict paint (e.g. performance measurement). */
  onRevealPainted?: () => void;
  /** Whether guest mode is active on this deployment (enables one-tap session renewal). */
  guestMode?: boolean;
  /** Whether email invite sign-in (SMTP) is configured on this deployment. */
  allowSignIn?: boolean;
  /** Current item title attached to queued offline answers for the reconnect sync summary. */
  itemTitle?: string;
  /** When true, queueing a network failure marks the item deferred-local so the learner can advance offline. */
  deferOnNetworkError?: boolean;
  /** Invoked synchronously right after handleAnswerFailure enqueues an answer locally. */
  onAnswerQueued?: (info: {networkError: boolean; sessionExpired: boolean}) => void;
  /** When true, immediately prunes the queued item from the cached IndexedDB daily pack. */
  pruneDailyPackOnQueue?: boolean;
};

export function usePracticeSession({
  act,
  preview = false,
  active,
  itemId,
  optionCount,
  askConfidence,
  selectedCount,
  revealed,
  locked,
  onSelectOption,
  onSelectConfidence,
  onCheck,
  onAdvance,
  disableIntervalPreviewFetch = false,
  intervalPreviewReload = 0,
  disableShortcuts = false,
  onRevealPainted,
  guestMode,
  allowSignIn,
  itemTitle,
  deferOnNetworkError = false,
  onAnswerQueued,
  pruneDailyPackOnQueue = false,
}: UsePracticeSessionOptions) {
  const [intervalPreview, setIntervalPreview] = useState<ConfidencePreview | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(() => new Set());
  const [saveBusy, setSaveBusy] = useState(false);
  const [queuedCount, setQueuedCount] = useState(0);
  const [queuedVersionChanged, setQueuedVersionChanged] = useState(0);
  const [syncedResults, setSyncedResults] = useState<SyncedAnswerSummary[]>([]);
  const [syncedVersionChanged, setSyncedVersionChanged] = useState<SyncedVersionNotice[]>([]);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [syncState, setSyncState] = useState<'saved' | 'local' | null>(null);
  const [deferredLocal, setDeferredLocal] = useState(false);
  const [deferredCount, setDeferredCount] = useState(0);
  const [flushing, setFlushing] = useState(false);
  const flushingRef = useRef(false);
  const [renewBusy, setRenewBusy] = useState(false);
  const [renewError, setRenewError] = useState<string | null>(null);
  const [canRenewGuest, setCanRenewGuest] = useState<boolean>(() => Boolean(guestMode));
  const [canEmailSignIn, setCanEmailSignIn] = useState<boolean>(() => allowSignIn ?? true);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const questionRoot = useRef<HTMLDivElement>(null);
  const [shortcutsEnabled] = useShortcutsEnabled();
  const {announcePolite} = useAnnouncer();

  // Sync auth mode flags from localStorage when not explicitly provided via server props.
  useEffect(() => {
    if (guestMode !== undefined || allowSignIn !== undefined) {
      setCanRenewGuest(Boolean(guestMode));
      setCanEmailSignIn(Boolean(allowSignIn));
      return;
    }
    const stored = readStoredAuthMode();
    setCanRenewGuest(stored.guestMode);
    setCanEmailSignIn(stored.allowSignIn);
  }, [allowSignIn, guestMode]);

  // Fetch spaced-repetition interval preview whenever the active item changes.
  useEffect(() => {
    if (disableIntervalPreviewFetch || !active || !itemId || !askConfidence) {
      setIntervalPreview(null);
      return;
    }
    let alive = true;
    setIntervalPreview(null);
    void act.previewIntervalsAction(itemId).then((r) => {
      if (alive && r.ok && r.data) {
        setIntervalPreview({
          sure: r.data.sure,
          unsure: r.data.unsure,
          guess: r.data.guess,
          wrong: r.data.wrong,
          sameDay: r.data.sameDay,
        });
      }
    });
    return () => {
      alive = false;
    };
  }, [act, active, askConfidence, disableIntervalPreviewFetch, intervalPreviewReload, itemId]);

  // Flush any previously queued offline answers on mount and when reconnecting.
  const flushQueued = useCallback(async () => {
    if (preview || typeof window === 'undefined') return;
    const scope = currentProfileScope();
    const pending = readOfflineQueue(window.localStorage, scope);
    setQueuedCount(pending.length);
    if (pending.length === 0) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (flushingRef.current) return;
    flushingRef.current = true;
    setFlushing(true);
    const newlyGraded: SyncedAnswerSummary[] = [];
    try {
      const result = await flushOfflineQueue(
        async (entry: OfflineAction) => {
          const p = (entry.payload ?? entry) as OfflineAnswerPayload;
          const r = await replayAnswerAction({
            itemId: p.itemId,
            versionId: p.versionId,
            selectedIndices: p.selectedIndices,
            confidence: p.confidence,
            mode: p.mode,
            requestKey: p.requestKey,
          });
          if (r.ok) {
            newlyGraded.push({
              itemId: p.itemId,
              title: p.title || 'Question',
              correct: r.data.correct,
              confidence: p.confidence,
              dueOn: r.data.dueOn,
            });
            return {ok: true};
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
      );
      const liveRemaining = readOfflineQueue(window.localStorage, scope).length;
      setQueuedCount(liveRemaining);
      notifyOfflineStateChange();
      if (newlyGraded.length > 0) {
        setSyncedResults((prev) => [...prev, ...newlyGraded]);
      }
      if (result.versionChanged.length > 0) {
        setQueuedVersionChanged((n) => n + result.versionChanged.length);
        const notices = result.versionChanged.map((entry) => {
          const p = (entry.payload ?? entry) as {itemId?: string; title?: string; versionId?: string};
          return {
            itemId: typeof p.itemId === 'string' ? p.itemId : '',
            title: typeof p.title === 'string' && p.title ? p.title : 'Question',
            versionId: typeof p.versionId === 'string' ? p.versionId : '',
          };
        });
        setSyncedVersionChanged((prev) => [...prev, ...notices]);
      }
      if (newlyGraded.length > 0 || result.versionChanged.length > 0) {
        const rightCount = newlyGraded.filter((r) => r.correct).length;
        const wrongCount = newlyGraded.length - rightCount;
        const announcement = formatReconnectSyncAnnouncement({
          rightCount,
          wrongCount,
          versionChangedCount: result.versionChanged.length,
        });
        if (announcement) announcePolite(announcement);
      }
      if (result.sessionExpired) {
        setSessionExpired(true);
      } else if (liveRemaining === 0) {
        setSessionExpired(false);
      }
    } finally {
      flushingRef.current = false;
      setFlushing(false);
    }
  }, [announcePolite, preview]);

  const renewGuestAndFlush = useCallback(async () => {
    if (renewBusy) return;
    setRenewBusy(true);
    setRenewError(null);
    try {
      const res = await fetch('/start', {
        method: 'POST',
        headers: {Accept: 'application/json', 'X-Recall-Renew': '1'},
        credentials: 'same-origin',
      });
      if (!res.ok) {
        setRenewError('Could not renew your guest session. Try again.');
        return;
      }
      const data = (await res.json().catch(() => null)) as {ok?: boolean; role?: string; profileKey?: string} | null;
      if (!data?.ok) {
        setRenewError('Could not renew your guest session. Try again.');
        return;
      }
      if (typeof window !== 'undefined' && data.role === 'guest' && typeof data.profileKey === 'string' && data.profileKey.trim()) {
        const nextProfile = data.profileKey.trim();
        const prevProfile = currentProfileScope();
        if (prevProfile !== nextProfile) {
          if (readStoredAuthMode().isAnonymous) {
            migrateOfflineQueue(prevProfile, nextProfile, window.localStorage);
          }
          try {
            window.localStorage.setItem('recall.profile', nextProfile);
          } catch {
            // Storage can be blocked; flushQueued will still attempt with current scope.
          }
        }
        clearGuestRenewalCookie();
      }
      setSessionExpired(false);
      await flushQueued();
    } catch {
      setRenewError('Could not reach Recall to renew your guest session. Check your connection and try again.');
    } finally {
      setRenewBusy(false);
    }
  }, [flushQueued, renewBusy]);

  const dismissSyncSummary = useCallback(() => {
    setSyncedResults([]);
    setSyncedVersionChanged([]);
  }, []);

  useEffect(() => {
    if (preview || typeof window === 'undefined') return;
    void flushQueued();
    const onOnline = () => {
      void flushQueued();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [flushQueued, preview]);

  // Scroll & focus the verdict on reveal so keyboard and screen-reader users land on feedback.
  useEffect(() => {
    if (!revealed) return;
    const verdict = questionRoot.current?.querySelector<HTMLElement>('.student-reveal__verdict');
    if (!verdict) return;
    const sticky = document.querySelector('.student-sticky')?.getBoundingClientRect().top ?? window.innerHeight;
    if (verdict.getBoundingClientRect().bottom > sticky - 24) {
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      verdict.scrollIntoView({block: 'start', behavior: smooth ? 'smooth' : 'auto'});
    }
    verdict.focus({preventScroll: true});
    if (preview || !onRevealPainted) return;
    let painted = 0;
    const paint = requestAnimationFrame(() => {
      painted = requestAnimationFrame(() => {
        onRevealPainted();
      });
    });
    return () => {
      cancelAnimationFrame(paint);
      cancelAnimationFrame(painted);
    };
  }, [onRevealPainted, preview, revealed]);

  // Keyboard shortcuts: 1-9 / A-H for options, S/U/G for confidence, Enter for Check/Next.
  const callbacksRef = useRef({onSelectOption, onSelectConfidence, onCheck, onAdvance});
  callbacksRef.current = {onSelectOption, onSelectConfidence, onCheck, onAdvance};

  useEffect(() => {
    if (!active || disableShortcuts) return;
    function onKey(event: KeyboardEvent) {
      const target = event.target instanceof HTMLElement ? event.target : null;
      const isTextField = Boolean(target?.closest('input,select,textarea,[contenteditable=true]'));
      const isToolFocused = Boolean(target?.closest('[data-exam-tool="calculator"],[data-exam-tool="labs-search"]'));
      const isInteractive = Boolean(target?.closest('button,a,summary'));
      const isRadio = target?.getAttribute('role') === 'radio';

      const action = resolvePracticeShortcut({
        key: event.key,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        altKey: event.altKey,
        defaultPrevented: event.defaultPrevented,
        isTextField,
        isToolFocused,
        isInteractive,
        isRadio,
        revealed,
        locked,
        optionCount,
        askConfidence,
        selectedCount,
        shortcutsEnabled,
      });

      if (!action) return;
      event.preventDefault();
      if (action.type === 'advance') {
        callbacksRef.current.onAdvance();
      } else if (action.type === 'check') {
        callbacksRef.current.onCheck();
      } else if (action.type === 'select_option') {
        callbacksRef.current.onSelectOption(action.index);
      } else if (action.type === 'set_confidence') {
        callbacksRef.current.onSelectConfidence(action.confidence);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, askConfidence, disableShortcuts, locked, optionCount, revealed, selectedCount, shortcutsEnabled]);

  const toggleSave = useCallback(
    async (targetItemId: string) => {
      if (saveBusy) return;
      if (preview) {
        setSavedIds((prev) => {
          const next = new Set(prev);
          if (next.has(targetItemId)) next.delete(targetItemId);
          else next.add(targetItemId);
          return next;
        });
        return;
      }
      setSaveBusy(true);
      try {
        const r = await act.toggleSavedItemAction(targetItemId);
        if (r.ok) {
          setSavedIds((prev) => {
            const next = new Set(prev);
            if (r.data.saved) next.add(targetItemId);
            else next.delete(targetItemId);
            return next;
          });
        }
      } finally {
        setSaveBusy(false);
      }
    },
    [act, preview, saveBusy],
  );

  const enqueueOfflineAnswer = useCallback(
    (payload: OfflineAnswerPayload, options?: {sessionExpired?: boolean}): boolean => {
      if (preview || typeof window === 'undefined') return false;
      const scope = currentProfileScope();
      const list = enqueueOfflineAction(
        {idempotencyKey: payload.requestKey, type: 'answer', payload},
        window.localStorage,
        scope,
      );
      setQueuedCount(list.length);
      if (pruneDailyPackOnQueue) {
        void pruneOfflineDailyPackItem(payload.itemId, {answered: true, scopeKey: scope});
      }
      notifyOfflineStateChange();
      if (options?.sessionExpired) setSessionExpired(true);
      setSyncState('local');
      return true;
    },
    [preview, pruneDailyPackOnQueue],
  );

  const handleAnswerFailure = useCallback(
    (payload: OfflineAnswerPayload, result: ActionFailure): string => {
      const decision = shouldEnqueueAnswerFailure(result);
      if (decision.enqueue) {
        const queued = enqueueOfflineAnswer(
          {...payload, title: payload.title ?? itemTitle},
          {sessionExpired: decision.sessionExpired},
        );
        if (queued) {
          if (decision.networkError && deferOnNetworkError) {
            setDeferredLocal(true);
            setDeferredCount((n) => n + 1);
          }
          onAnswerQueued?.({
            networkError: decision.networkError,
            sessionExpired: decision.sessionExpired,
          });
          if (decision.networkError) {
            return deferOnNetworkError
              ? ''
              : 'Could not reach Recall. Kept on this phone for 7 days; it will save when you reconnect.';
          }
        }
      }
      return result.message;
    },
    [deferOnNetworkError, enqueueOfflineAnswer, itemTitle, onAnswerQueued],
  );

  const toggleSources = useCallback(() => {
    setSourcesOpen((v) => !v);
    setReportOpen(false);
  }, []);

  const toggleReport = useCallback(() => {
    setReportOpen((v) => !v);
    setSourcesOpen(false);
  }, []);

  const resetForNextQuestion = useCallback(() => {
    setSourcesOpen(false);
    setReportOpen(false);
    setSyncState(null);
    setDeferredLocal(false);
  }, []);

  return {
    questionRoot,
    shortcutsEnabled,
    intervalPreview,
    savedIds,
    saveBusy,
    toggleSave,
    queuedCount,
    queuedVersionChanged,
    syncedResults,
    syncedVersionChanged,
    dismissSyncSummary,
    sessionExpired,
    syncState,
    setSyncState,
    deferredLocal,
    deferredCount,
    flushing,
    flushQueued,
    renewBusy,
    renewError,
    canRenewGuest,
    canEmailSignIn,
    renewGuestAndFlush,
    enqueueOfflineAnswer,
    handleAnswerFailure,
    sourcesOpen,
    reportOpen,
    toggleSources,
    toggleReport,
    resetForNextQuestion,
  };
}
