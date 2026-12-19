'use client';

import {useCallback, useEffect, useRef, useState} from 'react';
import type {Confidence, ConfidencePreview} from '../ui';
import type {Mode} from '../../lib/traps';
import {enqueueOfflineAction, flushOfflineQueue, readOfflineQueue, type OfflineAction} from '../../lib/offline-queue';
import {resolvePracticeShortcut, shouldEnqueueAnswerFailure} from '../../lib/practice-session';
import {replayAnswerAction, type ActionFailure, type StudentActions} from './actions';

export type OfflineAnswerPayload = {
  itemId: string;
  versionId: string;
  selectedIndices: number[];
  confidence: Confidence | null;
  mode: Mode;
  requestKey: string;
};

function currentProfileScope(): string {
  if (typeof window === 'undefined') return 'default';
  try {
    return window.localStorage.getItem('recall.profile') || 'default';
  } catch {
    return 'default';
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
  /** Optional callback invoked after reveal verdict paint (e.g. performance measurement). */
  onRevealPainted?: () => void;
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
  onRevealPainted,
}: UsePracticeSessionOptions) {
  const [intervalPreview, setIntervalPreview] = useState<ConfidencePreview | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(() => new Set());
  const [saveBusy, setSaveBusy] = useState(false);
  const [queuedCount, setQueuedCount] = useState(0);
  const [queuedVersionChanged, setQueuedVersionChanged] = useState(0);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [syncState, setSyncState] = useState<'saved' | 'local' | null>(null);
  const [flushing, setFlushing] = useState(false);
  const flushingRef = useRef(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const questionRoot = useRef<HTMLDivElement>(null);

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
  }, [act, active, askConfidence, disableIntervalPreviewFetch, itemId]);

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
          if (r.ok) return {ok: true};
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
      if (result.versionChanged.length > 0) setQueuedVersionChanged((n) => n + result.versionChanged.length);
      if (result.sessionExpired) {
        setSessionExpired(true);
      } else if (liveRemaining === 0) {
        setSessionExpired(false);
      }
    } finally {
      flushingRef.current = false;
      setFlushing(false);
    }
  }, [preview]);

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
    if (!active) return;
    function onKey(event: KeyboardEvent) {
      const target = event.target instanceof HTMLElement ? event.target : null;
      const isTextField = Boolean(target?.closest('input,select,textarea,[contenteditable=true]'));
      const isInteractive = Boolean(target?.closest('button,a,summary'));
      const isRadio = target?.getAttribute('role') === 'radio';

      const action = resolvePracticeShortcut({
        key: event.key,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        altKey: event.altKey,
        defaultPrevented: event.defaultPrevented,
        isTextField,
        isInteractive,
        isRadio,
        revealed,
        locked,
        optionCount,
        askConfidence,
        selectedCount,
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
  }, [active, askConfidence, locked, optionCount, revealed, selectedCount]);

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
      if (options?.sessionExpired) setSessionExpired(true);
      setSyncState('local');
      return true;
    },
    [preview],
  );

  const handleAnswerFailure = useCallback(
    (payload: OfflineAnswerPayload, result: ActionFailure): string => {
      const decision = shouldEnqueueAnswerFailure(result);
      if (decision.enqueue) {
        const queued = enqueueOfflineAnswer(payload, {sessionExpired: decision.sessionExpired});
        if (decision.networkError && queued) {
          return 'Could not reach Recall. Kept on this phone for 7 days; it will save when you reconnect.';
        }
      }
      return result.message;
    },
    [enqueueOfflineAnswer],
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
  }, []);

  return {
    questionRoot,
    intervalPreview,
    savedIds,
    saveBusy,
    toggleSave,
    queuedCount,
    queuedVersionChanged,
    sessionExpired,
    syncState,
    setSyncState,
    flushing,
    flushQueued,
    enqueueOfflineAnswer,
    handleAnswerFailure,
    sourcesOpen,
    reportOpen,
    toggleSources,
    toggleReport,
    resetForNextQuestion,
  };
}
