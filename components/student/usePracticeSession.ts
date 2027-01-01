'use client';

import {useCallback, useEffect, useMemo, useRef, useState, type RefObject} from 'react';
import {useAnnouncer} from '../ui/LiveRegion';
import type {Confidence, ConfidencePreview} from '../ui/ConfidenceStrip';
import type {Mode, QuestionHighlights} from '../../lib/traps';
import {appendNoteSnippet, MAX_QUESTION_NOTE_LENGTH} from '../../lib/question-tools';
import {useQuestionHighlights} from './useQuestionHighlights';
import {PRESET_BOOKMARK_TAGS, type BookmarkTag} from '../../lib/bookmark-tags';
import {
  clearGuestRenewalCookie,
  clearOfflineSyncReceipt,
  enqueueOfflineAction,
  flushOfflineQueueBatch,
  migrateOfflineQueue,
  readOfflineQueue,
  readOfflineSyncReceipt,
} from '../../lib/offline-queue';
import {OFFLINE_STATE_EVENT, notifyOfflineStateChange, pruneOfflineDailyPackItem} from '../../lib/offline-pack';
import {
  deferPracticeItem,
  formatReconnectSyncAnnouncement,
  resolvePracticeShortcut,
  shouldEnqueueAnswerFailure,
} from '../../lib/practice-session';
import {isReadingPopoverFocused} from '../../lib/reading-prefs';
import type {ActionFailure, StudentActions} from './actions';
import {replayQueuedAnswers} from './replay-answer';
import {
  hasOpenModal,
  isEditableTarget,
  isExamToolTarget,
  isHighlightModeActive,
  isQuestionNavigatorOpen,
} from './shortcut-guards';
import {
  SHORTCUTS_STORAGE_KEY,
  SHORTCUTS_CHANGE_EVENT,
  readShortcutsEnabled,
  writeShortcutsEnabled,
  useShortcutsEnabled,
} from './shortcuts-pref';

export {
  SHORTCUTS_STORAGE_KEY,
  SHORTCUTS_CHANGE_EVENT,
  readShortcutsEnabled,
  writeShortcutsEnabled,
  useShortcutsEnabled,
  deferPracticeItem,
};

export type DeferActionKind = 'bury' | 'suspend';

export type PracticeSessionShellBundle = {
  questionRoot: RefObject<HTMLDivElement | null>;
  saved: boolean;
  onToggleSave: () => void;
  saveBusy: boolean;
  saveError?: string | null;
  bookmarkTags?: readonly BookmarkTag[];
  assignedTags?: readonly string[];
  tagBusyByKey?: Readonly<Record<string, boolean>>;
  tagError?: string | null;
  onToggleTag?: (tagKey: string) => Promise<boolean>;
  onCreateTag?: (label: string) => Promise<{ok: true; tag: BookmarkTag} | {ok: false; message: string}>;
  queuedCount: number;
  queuedVersionChanged: number;
  sessionExpired: boolean;
  useGuestRenewal?: boolean;
  renewBusy?: boolean;
  renewError?: string | null;
  onRenewGuest?: () => void;
  deferredLocal?: boolean;
  syncState: 'saved' | 'local' | null;
  flushing: boolean;
  onFlushQueued: () => void;
  sourcesOpen: boolean;
  reportOpen: boolean;
  noteOpen?: boolean;
  historyOpen?: boolean;
  note?: string | null;
  noteBusy?: boolean;
  noteError?: string | null;
  onToggleSources: () => void;
  onToggleReport: () => void;
  onToggleNote?: () => void;
  onToggleHistory?: () => void;
  onSaveNote?: (text: string) => Promise<boolean> | boolean;
};

export type OfflineAnswerPayload = {
  itemId: string;
  versionId: string;
  title?: string;
  selectedIndices: number[];
  confidence: Confidence | null;
  mode: Mode;
  requestKey: string;
  elapsedMs?: number | null;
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
  versionId?: string | null;
  optionCount: number;
  askConfidence: boolean;
  selectedCount: number;
  revealed: boolean;
  locked: boolean;
  onSelectOption: (index: number) => void;
  onEliminateOption?: (index: number) => void;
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
  /** Item ids of answers saved on this device that the server has now graded. */
  onQueuedAnswersSettled?: (itemIds: string[]) => void;
  /** When true, immediately prunes the queued item from the cached IndexedDB daily pack. */
  pruneDailyPackOnQueue?: boolean;
  /** Optional callback invoked right before renewing a guest session from the offline banner. */
  onRenewGuestStart?: () => void;
};

export function usePracticeSession({
  act,
  preview = false,
  active,
  itemId,
  versionId = null,
  optionCount,
  askConfidence,
  selectedCount,
  revealed,
  locked,
  onSelectOption,
  onEliminateOption,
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
  onQueuedAnswersSettled,
  pruneDailyPackOnQueue = false,
  onRenewGuestStart,
}: UsePracticeSessionOptions) {
  const [intervalPreview, setIntervalPreview] = useState<ConfidencePreview | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(() => new Set());
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [bookmarkTags, setBookmarkTags] = useState<BookmarkTag[]>(() =>
    PRESET_BOOKMARK_TAGS.map((p) => ({key: p.key, label: p.label, isPreset: true, count: 0})),
  );
  const bookmarkTagsLoadedRef = useRef(false);
  const [itemTagsByItemId, setItemTagsByItemId] = useState<Record<string, string[]>>({});
  const [tagBusyByKey, setTagBusyByKey] = useState<Record<string, boolean>>({});
  const [tagError, setTagError] = useState<string | null>(null);
  const [notesByItemId, setNotesByItemId] = useState<Record<string, string | null>>({});
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteCaptureNotice, setNoteCaptureNotice] = useState<string | null>(null);
  const [noteAppendRequest, setNoteAppendRequest] = useState<{
    id: number;
    itemId: string;
    text: string;
    message?: string | null;
  } | null>(null);
  const noteAppendSeqRef = useRef(0);
  const questionHighlights = useQuestionHighlights({
    act,
    active,
    itemId,
    versionId,
    preview,
  });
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
  const [historyOpen, setHistoryOpen] = useState(false);
  const questionRoot = useRef<HTMLDivElement>(null);
  const [shortcutsEnabled] = useShortcutsEnabled();
  const {announceAssertive, announcePolite} = useAnnouncer();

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

  const onQueuedAnswersSettledRef = useRef(onQueuedAnswersSettled);
  onQueuedAnswersSettledRef.current = onQueuedAnswersSettled;
  const onRenewGuestStartRef = useRef(onRenewGuestStart);
  onRenewGuestStartRef.current = onRenewGuestStart;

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
    try {
      const result = await flushOfflineQueueBatch(replayQueuedAnswers, window.localStorage, scope);
      const liveRemaining = readOfflineQueue(window.localStorage, scope).length;
      setQueuedCount(liveRemaining);
      const receipt = readOfflineSyncReceipt(window.localStorage, scope);
      setSyncedResults(receipt.syncedResults);
      setSyncedVersionChanged(receipt.versionChanged);
      notifyOfflineStateChange();
      if (result.versionChanged.length > 0) {
        setQueuedVersionChanged((n) => n + result.versionChanged.length);
      }
      // Announce only what this flush settled, including when another flusher sent it.
      const pendingKeys = new Set(pending.map((entry) => entry.idempotencyKey));
      const newlyGraded = receipt.syncedResults.filter((r) => pendingKeys.has(r.idempotencyKey));
      if (newlyGraded.length > 0) onQueuedAnswersSettledRef.current?.(newlyGraded.map((r) => r.itemId));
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
    if (!preview && typeof window !== 'undefined') {
      clearOfflineSyncReceipt(window.localStorage, currentProfileScope());
      notifyOfflineStateChange();
    }
    setSyncedResults([]);
    setSyncedVersionChanged([]);
  }, [preview]);

  useEffect(() => {
    if (preview || typeof window === 'undefined') return;
    const syncOfflineState = () => {
      const scope = currentProfileScope();
      setQueuedCount(readOfflineQueue(window.localStorage, scope).length);
      const receipt = readOfflineSyncReceipt(window.localStorage, scope);
      setSyncedResults(receipt.syncedResults);
      setSyncedVersionChanged(receipt.versionChanged);
    };
    syncOfflineState();
    void flushQueued();
    const onOnline = () => {
      void flushQueued();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener(OFFLINE_STATE_EVENT, syncOfflineState);
    window.addEventListener('storage', syncOfflineState);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener(OFFLINE_STATE_EVENT, syncOfflineState);
      window.removeEventListener('storage', syncOfflineState);
    };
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

  // Keyboard shortcuts: 1-9 / A-H for options, Shift+1-9 / Shift+A-H to cross out, S/U/G for confidence, Enter for Check/Next.
  const callbacksRef = useRef({onSelectOption, onEliminateOption, onSelectConfidence, onCheck, onAdvance});
  callbacksRef.current = {onSelectOption, onEliminateOption, onSelectConfidence, onCheck, onAdvance};

  useEffect(() => {
    if (!active || disableShortcuts) return;
    function onKey(event: KeyboardEvent) {
      const target = event.target instanceof HTMLElement ? event.target : null;
      // The reading popover only blocks shortcuts while focus is inside it.
      if (hasOpenModal() || isReadingPopoverFocused(target) || isHighlightModeActive() || isQuestionNavigatorOpen()) return;
      const isTextField = isEditableTarget(target);
      const isToolFocused = isExamToolTarget(target);
      const isInteractive = Boolean(target?.closest('button,a,summary'));
      const isRadio = target?.getAttribute('role') === 'radio';

      const action = resolvePracticeShortcut({
        key: event.key,
        code: event.code,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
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
      } else if (action.type === 'eliminate_option') {
        callbacksRef.current.onEliminateOption?.(action.index);
      } else if (action.type === 'set_confidence') {
        callbacksRef.current.onSelectConfidence(action.confidence);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, askConfidence, disableShortcuts, locked, optionCount, revealed, selectedCount, shortcutsEnabled]);

  const ensureBookmarkTagsLoaded = useCallback(async () => {
    if (bookmarkTagsLoadedRef.current) return;
    bookmarkTagsLoadedRef.current = true;
    const r = await act.listBookmarkTagsAction(null, 'any');
    if (r.ok && r.data?.tags?.length) {
      setBookmarkTags(r.data.tags);
    } else {
      bookmarkTagsLoadedRef.current = false;
    }
  }, [act]);

  const toggleItemTag = useCallback(
    async (targetItemId: string, tagKey: string): Promise<boolean> => {
      if (tagBusyByKey[tagKey]) return false;
      setTagError(null);
      setTagBusyByKey((prev) => ({...prev, [tagKey]: true}));
      try {
        const r = await act.toggleSavedItemTagAction(targetItemId, tagKey);
        if (!r.ok) {
          setTagError(r.message);
          return false;
        }
        setItemTagsByItemId((prev) => ({...prev, [targetItemId]: r.data.tags}));
        return true;
      } finally {
        setTagBusyByKey((prev) => ({...prev, [tagKey]: false}));
      }
    },
    [act, tagBusyByKey],
  );

  const createAndAttachTag = useCallback(
    async (targetItemId: string, label: string): Promise<{ok: true; tag: BookmarkTag} | {ok: false; message: string}> => {
      setTagError(null);
      const created = await act.createBookmarkTagAction(label);
      if (!created.ok) return {ok: false, message: created.message};
      setBookmarkTags((prev) => (prev.some((t) => t.key === created.data.key) ? prev : [...prev, created.data]));
      const attached = await act.toggleSavedItemTagAction(targetItemId, created.data.key);
      if (attached.ok) {
        setItemTagsByItemId((prev) => ({...prev, [targetItemId]: attached.data.tags}));
      } else {
        setTagError(attached.message);
      }
      return {ok: true, tag: created.data};
    },
    [act],
  );

  const toggleSave = useCallback(
    async (targetItemId: string) => {
      if (saveBusy) return;
      setSaveError(null);
      if (preview) {
        setSavedIds((prev) => {
          const next = new Set(prev);
          const nextSaved = !next.has(targetItemId);
          if (nextSaved) {
            next.add(targetItemId);
            void ensureBookmarkTagsLoaded();
          } else {
            next.delete(targetItemId);
            setItemTagsByItemId((tags) => ({...tags, [targetItemId]: []}));
          }
          announcePolite(nextSaved ? 'Question saved.' : 'Removed from saved.');
          return next;
        });
        return;
      }
      setSaveBusy(true);
      try {
        const r = await act.toggleSavedItemAction(targetItemId);
        if (!r.ok) {
          setSaveError(r.message);
          announceAssertive(r.message);
          return;
        }
        setSavedIds((prev) => {
          const next = new Set(prev);
          if (r.data.saved) next.add(targetItemId);
          else next.delete(targetItemId);
          return next;
        });
        if (r.data.saved) {
          void ensureBookmarkTagsLoaded();
        } else {
          setItemTagsByItemId((prev) => ({...prev, [targetItemId]: []}));
          setTagError(null);
        }
        announcePolite(r.data.saved ? 'Question saved.' : 'Removed from saved.');
      } finally {
        setSaveBusy(false);
      }
    },
    [act, announceAssertive, announcePolite, ensureBookmarkTagsLoaded, preview, saveBusy],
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

  const saveNote = useCallback(
    async (targetItemId: string, text: string): Promise<boolean> => {
      if (noteBusy) return false;
      const trimmed = text.trim();
      setNoteError(null);
      if (preview) {
        setNotesByItemId((prev) => ({...prev, [targetItemId]: trimmed || null}));
        return true;
      }
      setNoteBusy(true);
      try {
        const r = await act.saveQuestionNoteAction(targetItemId, trimmed);
        if (!r.ok) {
          setNoteError(r.message);
          return false;
        }
        setNotesByItemId((prev) => ({...prev, [targetItemId]: r.data.note}));
        return true;
      } finally {
        setNoteBusy(false);
      }
    },
    [act, noteBusy, preview],
  );

  const appendToNote = useCallback(
    async (targetItemId: string, snippet: string, currentDraft?: string | null) => {
      const existing = currentDraft ?? notesByItemId[targetItemId] ?? '';
      const result = appendNoteSnippet(existing, snippet, MAX_QUESTION_NOTE_LENGTH);
      if (result.status === 'empty') return;

      if (result.status === 'full') {
        const msg = 'Note is at the 1,000-character limit. Edit or shorten it before adding more.';
        setNoteCaptureNotice(msg);
        setNoteOpen(true);
        setSourcesOpen(false);
        setReportOpen(false);
        announcePolite(msg);
        return;
      }

      const msg =
        result.status === 'truncated'
          ? 'Added to note (trimmed to 1,000 characters).'
          : 'Added to note.';

      if (noteOpen) {
        noteAppendSeqRef.current += 1;
        setNoteAppendRequest({
          id: noteAppendSeqRef.current,
          itemId: targetItemId,
          text: result.nextNote,
          message: msg,
        });
        setNoteCaptureNotice(msg);
        announcePolite(msg);
        return;
      }

      const ok = await saveNote(targetItemId, result.nextNote);
      if (ok) {
        setNoteCaptureNotice(msg);
        announcePolite(msg);
      } else {
        noteAppendSeqRef.current += 1;
        setNoteAppendRequest({
          id: noteAppendSeqRef.current,
          itemId: targetItemId,
          text: result.nextNote,
          message: 'Could not save automatically. Save your note below.',
        });
        setNoteOpen(true);
        setSourcesOpen(false);
        setReportOpen(false);
      }
    },
    [announcePolite, noteOpen, notesByItemId, saveNote],
  );

  const hydrateRevealMeta = useCallback(
    (
      targetItemId: string,
      meta: {
        versionId?: string;
        saved?: boolean;
        note?: string | null;
        tags?: string[];
        highlights?: QuestionHighlights | null;
      },
    ) => {
      if (typeof meta.saved === 'boolean') {
        setSavedIds((prev) => {
          const next = new Set(prev);
          if (meta.saved) next.add(targetItemId);
          else next.delete(targetItemId);
          return next;
        });
        if (meta.saved) {
          void ensureBookmarkTagsLoaded();
        }
      }
      if (meta.note !== undefined) {
        setNotesByItemId((prev) => ({...prev, [targetItemId]: meta.note ?? null}));
      }
      if (Array.isArray(meta.tags)) {
        setItemTagsByItemId((prev) => ({...prev, [targetItemId]: meta.tags!}));
      }
      if (meta.versionId && meta.highlights) {
        questionHighlights.hydrateHighlights(targetItemId, meta.versionId, meta.highlights);
      }
    },
    [ensureBookmarkTagsLoaded, questionHighlights],
  );

  const toggleSources = useCallback(() => {
    setSourcesOpen((v) => !v);
    setReportOpen(false);
    setNoteOpen(false);
    setHistoryOpen(false);
  }, []);

  const toggleReport = useCallback(() => {
    setReportOpen((v) => !v);
    setSourcesOpen(false);
    setNoteOpen(false);
    setHistoryOpen(false);
  }, []);

  const toggleNote = useCallback(() => {
    setNoteOpen((v) => !v);
    setSourcesOpen(false);
    setReportOpen(false);
    setHistoryOpen(false);
    setNoteError(null);
  }, []);

  const toggleHistory = useCallback(() => {
    setHistoryOpen((v) => !v);
    setSourcesOpen(false);
    setReportOpen(false);
    setNoteOpen(false);
  }, []);

  // Close the Scheduling & history sheet when switching cards or changing reveal state.
  useEffect(() => {
    setHistoryOpen(false);
  }, [itemId, revealed]);

  const resetForNextQuestion = useCallback(() => {
    questionHighlights.flushAllPending();
    setSourcesOpen(false);
    setReportOpen(false);
    setNoteOpen(false);
    setHistoryOpen(false);
    setNoteError(null);
    setNoteCaptureNotice(null);
    setNoteAppendRequest(null);
    setSaveError(null);
    setTagError(null);
    setSyncState(null);
    setDeferredLocal(false);
  }, [questionHighlights]);

  const applyAnswerResult = useCallback(
    <T extends {saved?: boolean; note?: string | null; tags?: string[]; highlights?: QuestionHighlights | null}>(
      payload: OfflineAnswerPayload,
      result: {ok: true; data: T} | (ActionFailure & {skippable?: boolean}),
      {
        setError,
        setSkippable,
      }: {
        setError: (error: string | null) => void;
        setSkippable: (skippable: boolean) => void;
      },
    ): boolean => {
      if (!result.ok) {
        const msg = handleAnswerFailure(payload, result);
        setError(msg || null);
        setSkippable('skippable' in result && Boolean(result.skippable));
        return false;
      }
      setSyncState('saved');
      hydrateRevealMeta(payload.itemId, {
        versionId: payload.versionId,
        saved: result.data.saved,
        note: result.data.note,
        tags: result.data.tags,
        highlights: result.data.highlights,
      });
      return true;
    },
    [handleAnswerFailure, hydrateRevealMeta],
  );

  const onToggleSave = useCallback(() => {
    if (itemId) void toggleSave(itemId);
  }, [itemId, toggleSave]);

  const onToggleTag = useCallback(
    (tagKey: string) => (itemId ? toggleItemTag(itemId, tagKey) : Promise.resolve(false)),
    [itemId, toggleItemTag],
  );

  const onCreateTag = useCallback(
    (label: string) =>
      itemId
        ? createAndAttachTag(itemId, label)
        : Promise.resolve({ok: false as const, message: 'No active question.'}),
    [createAndAttachTag, itemId],
  );

  const onRenewGuest = useCallback(() => {
    onRenewGuestStartRef.current?.();
    void renewGuestAndFlush();
  }, [renewGuestAndFlush]);

  const onFlushQueued = useCallback(() => {
    void flushQueued();
  }, [flushQueued]);

  const onSaveNote = useCallback(
    (text: string) => (itemId ? saveNote(itemId, text) : Promise.resolve(false)),
    [itemId, saveNote],
  );

  const saved = Boolean(itemId && savedIds.has(itemId));
  const assignedTags = itemId ? itemTagsByItemId[itemId] : undefined;
  const note = itemId ? notesByItemId[itemId] : undefined;
  const useGuestRenewal = canRenewGuest || !canEmailSignIn;

  const shellProps = useMemo<PracticeSessionShellBundle>(
    () => ({
      questionRoot,
      saved,
      onToggleSave,
      saveBusy,
      saveError,
      bookmarkTags,
      assignedTags,
      tagBusyByKey,
      tagError,
      onToggleTag,
      onCreateTag,
      queuedCount,
      queuedVersionChanged,
      sessionExpired,
      useGuestRenewal,
      renewBusy,
      renewError,
      onRenewGuest,
      deferredLocal,
      syncState,
      flushing,
      onFlushQueued,
      sourcesOpen,
      reportOpen,
      noteOpen,
      historyOpen,
      note,
      noteBusy,
      noteError,
      onToggleSources: toggleSources,
      onToggleReport: toggleReport,
      onToggleNote: toggleNote,
      onToggleHistory: toggleHistory,
      onSaveNote,
    }),
    [
      assignedTags,
      bookmarkTags,
      deferredLocal,
      flushing,
      historyOpen,
      note,
      noteBusy,
      noteError,
      noteOpen,
      onCreateTag,
      onFlushQueued,
      onRenewGuest,
      onSaveNote,
      onToggleSave,
      onToggleTag,
      queuedCount,
      queuedVersionChanged,
      renewBusy,
      renewError,
      reportOpen,
      saveBusy,
      saveError,
      saved,
      sessionExpired,
      sourcesOpen,
      syncState,
      tagBusyByKey,
      tagError,
      toggleHistory,
      toggleNote,
      toggleReport,
      toggleSources,
      useGuestRenewal,
    ],
  );

  return {
    questionRoot,
    shortcutsEnabled,
    intervalPreview,
    savedIds,
    saveBusy,
    saveError,
    toggleSave,
    bookmarkTags,
    itemTagsByItemId,
    tagBusyByKey,
    tagError,
    toggleItemTag,
    createAndAttachTag,
    notesByItemId,
    noteBusy,
    noteError,
    noteOpen,
    noteCaptureNotice,
    noteAppendRequest,
    toggleNote,
    saveNote,
    appendToNote,
    highlights: questionHighlights.highlights,
    highlightSyncStatus: questionHighlights.syncStatus,
    updateStemHighlights: questionHighlights.updateStemHighlights,
    updateRationaleHighlights: questionHighlights.updateRationaleHighlights,
    hydrateRevealMeta,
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
    applyAnswerResult,
    sourcesOpen,
    reportOpen,
    historyOpen,
    toggleSources,
    toggleReport,
    toggleHistory,
    resetForNextQuestion,
    shellProps,
  };
}
