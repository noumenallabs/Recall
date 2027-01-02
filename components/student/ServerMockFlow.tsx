'use client';

import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useRouter} from 'next/navigation';
import {Check, CloudOff, Lock, Pause} from 'lucide-react';
import {Button, buttonClassName, LinkButton} from '../ui/Button';
import {ConfidenceStrip, type Confidence} from '../ui/ConfidenceStrip';
import {OptionButton} from '../ui/OptionButton';
import {Palette} from '../ui/Palette';
import {RadioGroup} from '../ui/RadioGroup';
import {useAnnouncer} from '../ui/LiveRegion';
import type {MockProfileId, RecentMockRow, ServerMockItem, ServerMockSection, ServerMockSession} from '../../lib/traps';
import {
  canProceedPastFlushFailure,
  clearMockDraftBackup,
  createMockAnswerFlusher,
  isMockDeadlineError,
  mergeMockDraftIntoItems,
  readMockDraftBackup,
  type MockAnswerFlusher,
  type MockSyncState,
} from '../../lib/mock-answer-flusher';
import {
  applyOptionElimination,
  applyOptionSelection,
  clearMockSessionAnnotations,
  flushMockSessionHighlights,
  readMockAnnotations,
  writeMockAnnotations,
  type MockItemAnnotations,
} from '../../lib/question-tools';
import {
  MAX_QUESTION_ELAPSED_MS,
  createActiveQuestionTimer,
  type ActiveQuestionTimer,
} from '../../lib/pacing';
import {trackAnswerSelection} from '../../lib/answer-changes';
import type {StudentActions} from './actions';
import {useStudentActions} from './actions-context';
import {formatDay} from './format';
import {ExamTools} from './ExamTools';
import {FocusHeader} from './FocusHeader';
import {HighlightableStem} from './HighlightableStem';
import {ReadingControlsButton} from './ReadingControlsButton';
import {useShortcutsEnabled} from './shortcuts-pref';
import {useReviewShortcuts} from './useReviewShortcuts';
import {MockScoreTrend} from './charts/MockScoreTrend';

const PROFILES: ReadonlyArray<{id: MockProfileId; title: string; meta: string}> = [
  {id: 'neet-pg', title: 'NEET-PG', meta: 'Up to 180 questions · 5 sections · +4 / −1 · break-even 20%'},
  {id: 'ini-cet', title: 'INI-CET', meta: 'Up to 200 questions · 4 sections · +1 / −⅓ · break-even 25%'},
];
const PROFILE_IDS: readonly MockProfileId[] = PROFILES.map((p) => p.id);

const letter = (i: number) => String.fromCharCode(65 + i);
const FIVE_MIN_MS = 5 * 60 * 1000;
const ONE_MIN_MS = 60 * 1000;
const INITIAL_SYNC_STATE: MockSyncState = {status: 'synced', pendingCount: 0, lastError: null, mockErrorCode: null};

const HIGHLIGHT_FLUSH_WAIT_MS = 3000;

/**
 * Copy highlights made in the paper to the learner's saved highlights in one batch RPC,
 * merging with any existing highlights on the server.
 * Waits a few seconds at most so a slow connection never holds back the score report,
 * and returns true only when nothing needed saving or the batch save returned ok: true.
 */
async function flushMockHighlights(act: StudentActions, session: ServerMockSession): Promise<boolean> {
  const {saved} = await flushMockSessionHighlights({
    storage: window.sessionStorage,
    sessionId: session.sessionId,
    items: session.items,
    saveBatch: (entries, options) => act.saveQuestionHighlightsBatchAction(entries, options),
    waitMs: HIGHLIGHT_FLUSH_WAIT_MS,
  });
  return saved;
}

function currentProfileScope(): string {
  if (typeof window === 'undefined') return 'default';
  try {
    return window.localStorage.getItem('recall.profile') || 'default';
  } catch {
    return 'default';
  }
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function fmtMarks(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function getActiveSection(s: ServerMockSession): ServerMockSection {
  if (s.sections.length > 0) {
    const idx = Math.max(0, Math.min(s.activeSectionIndex ?? 0, s.sections.length - 1));
    return s.sections[idx];
  }
  return {
    index: 0,
    label: 'Section 1',
    startIndex: 0,
    endIndex: s.items.length,
    deadlineAt: s.deadlineAt,
    locked: false,
  };
}

function computeSectionRemainingMs(s: ServerMockSession): number {
  if (s.pausedAt && typeof s.pausedRemainingMs === 'number' && Number.isFinite(s.pausedRemainingMs)) {
    return Math.max(0, s.pausedRemainingMs);
  }
  const sec = getActiveSection(s);
  const deadline = sec.deadlineAt ?? s.deadlineAt;
  if (!deadline) return 0;
  const delta = Date.parse(deadline) - Date.parse(s.serverNow);
  return Number.isFinite(delta) ? Math.max(0, delta) : 0;
}

function isUntimedSession(s: ServerMockSession | null, sec?: ServerMockSection | null): boolean {
  if (!s) return false;
  const activeSec = sec ?? getActiveSection(s);
  return !s.deadlineAt && !activeSec.deadlineAt;
}

function initialIndexForSession(s: ServerMockSession): number {
  const sec = getActiveSection(s);
  if (
    typeof s.lastVisitedIndex === 'number' &&
    s.lastVisitedIndex >= sec.startIndex &&
    s.lastVisitedIndex < sec.endIndex
  ) {
    return s.lastVisitedIndex;
  }
  return sec.startIndex;
}

export function MockCountdownTimer({
  deadlineEpoch,
  initialRemainingMs,
  onExpire,
}: {
  deadlineEpoch: number;
  initialRemainingMs: number;
  onExpire: () => void;
}) {
  const {announceAssertive, announcePolite} = useAnnouncer();
  const [remainingMs, setRemainingMs] = useState(() => Math.max(0, initialRemainingMs));
  const [lowTimeAnnounced, setLowTimeAnnounced] = useState(false);
  const onExpireRef = useRef(onExpire);
  const expiredRef = useRef(false);
  const prevRemainingMsRef = useRef<number>(Math.max(0, initialRemainingMs));
  const announcedMilestonesRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    expiredRef.current = false;
    announcedMilestonesRef.current.clear();
    const initialLeft = Math.max(0, deadlineEpoch - Date.now());
    prevRemainingMsRef.current = initialLeft;
    setLowTimeAnnounced(false);
    setRemainingMs(initialLeft);
    if (initialRemainingMs <= 0 || initialLeft === 0) {
      setRemainingMs(0);
      if (!expiredRef.current) {
        expiredRef.current = true;
        announceAssertive('Time expired. Submitting your mock exam.');
        onExpireRef.current();
      }
      return;
    }
    const id = window.setInterval(() => {
      const left = Math.max(0, deadlineEpoch - Date.now());
      setRemainingMs(left);
      if (left === 0) {
        window.clearInterval(id);
        if (!expiredRef.current) {
          expiredRef.current = true;
          announceAssertive('Time expired. Submitting your mock exam.');
          onExpireRef.current();
        }
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [deadlineEpoch, initialRemainingMs, announceAssertive]);

  useEffect(() => {
    const prev = prevRemainingMsRef.current;
    prevRemainingMsRef.current = remainingMs;
    if (
      prev > FIVE_MIN_MS &&
      remainingMs <= FIVE_MIN_MS &&
      remainingMs > 0 &&
      !announcedMilestonesRef.current.has(FIVE_MIN_MS)
    ) {
      announcedMilestonesRef.current.add(FIVE_MIN_MS);
      announcePolite('5 minutes remaining.');
    } else if (
      prev > ONE_MIN_MS &&
      remainingMs <= ONE_MIN_MS &&
      remainingMs > 0 &&
      !announcedMilestonesRef.current.has(ONE_MIN_MS)
    ) {
      announcedMilestonesRef.current.add(ONE_MIN_MS);
      announcePolite('1 minute remaining.');
    }
  }, [remainingMs, announcePolite]);

  const urgent = remainingMs < 5 * 60 * 1000;

  useEffect(() => {
    if (urgent && !lowTimeAnnounced) {
      setLowTimeAnnounced(true);
    }
  }, [urgent, lowTimeAnnounced]);

  return (
    <>
      <span
        className="mp-mock-timer ui-num"
        role="timer"
        aria-live="off"
        data-urgent={urgent ? 'true' : undefined}
      >
        <span className="sr-only">Time remaining: </span>
        {urgent ? (
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="mp-mock-timer__icon"
          >
            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
        ) : null}
        <span>{formatClock(remainingMs)}</span>
        {urgent ? <span className="mp-mock-timer__badge">Low time</span> : null}
      </span>
      <span className="sr-only" role="status">
        {lowTimeAnnounced ? 'Less than 5 minutes remaining.' : ''}
      </span>
    </>
  );
}

export function MockElapsedTimer({initialElapsedMs}: {initialElapsedMs: number}) {
  const [elapsedMs, setElapsedMs] = useState(() => Math.max(0, initialElapsedMs));

  useEffect(() => {
    setElapsedMs(Math.max(0, initialElapsedMs));
    let lastTick = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
        const delta = Math.max(0, now - lastTick);
        setElapsedMs((prev) => prev + delta);
      }
      lastTick = now;
    }, 1000);
    return () => window.clearInterval(id);
  }, [initialElapsedMs]);

  return (
    <span className="mp-mock-timer ui-num" role="timer" aria-live="off">
      <span className="sr-only">Time elapsed: </span>
      <span>{formatClock(elapsedMs)}</span>
    </span>
  );
}

export function ServerMockFlow({
  defaultProfile = 'neet-pg',
  initialSession = null,
  recent = [],
  preview = false,
}: {
  defaultProfile?: MockProfileId;
  initialSession?: ServerMockSession | null;
  recent?: ReadonlyArray<RecentMockRow>;
  preview?: boolean;
}) {
  const {actions: act} = useStudentActions();
  const router = useRouter();
  const {announceAssertive} = useAnnouncer();
  const [shortcutsEnabled] = useShortcutsEnabled();
  const [profile, setProfile] = useState<MockProfileId>(initialSession?.profileId ?? defaultProfile);
  const [session, setSession] = useState<ServerMockSession | null>(initialSession);
  const [items, setItems] = useState<ServerMockItem[]>(() => initialSession?.items ?? []);
  const [currentIndex, setCurrentIndex] = useState<number>(() => (initialSession ? initialIndexForSession(initialSession) : 0));
  const [timerConfig, setTimerConfig] = useState<{deadlineEpoch: number; initialRemainingMs: number}>(() => {
    if (!initialSession) return {deadlineEpoch: 0, initialRemainingMs: 0};
    const left = computeSectionRemainingMs(initialSession);
    return {deadlineEpoch: Date.now() + left, initialRemainingMs: left};
  });
  const [recentList, setRecentList] = useState<RecentMockRow[]>(() => [...recent]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeMockConflict, setActiveMockConflict] = useState(false);
  const [confirmDiscardConflict, setConfirmDiscardConflict] = useState(false);
  const [discardingConflict, setDiscardingConflict] = useState(false);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<MockSyncState>(INITIAL_SYNC_STATE);
  const [manualFlushing, setManualFlushing] = useState(false);
  const [confirmAdvance, setConfirmAdvance] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [confirmSuspend, setConfirmSuspend] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [annotations, setAnnotations] = useState<MockItemAnnotations>({eliminated: [], highlights: []});
  const itemsRef = useRef<ServerMockItem[]>(initialSession?.items ?? []);
  const lastNonEmptyRef = useRef<Map<number, number[]>>(
    new Map(
      (initialSession?.items ?? [])
        .map((it): [number, number[]] | null => {
          if (it.selectedIndices.length > 0) return [it.itemIndex, [...it.selectedIndices]];
          if (it.initialSelectedIndices && it.initialSelectedIndices.length > 0) {
            return [it.itemIndex, [...it.initialSelectedIndices]];
          }
          return null;
        })
        .filter((entry): entry is [number, number[]] => entry !== null),
    ),
  );
  const flusherRef = useRef<MockAnswerFlusher | null>(null);
  const transitionInFlightRef = useRef(false);
  const prevIndexRef = useRef<number | null>(initialSession ? initialIndexForSession(initialSession) : null);
  const questionTimerRef = useRef<ActiveQuestionTimer | null>(null);

  const getQuestionTimer = useCallback((): ActiveQuestionTimer => {
    if (!questionTimerRef.current) {
      questionTimerRef.current = createActiveQuestionTimer();
    }
    return questionTimerRef.current;
  }, []);

  const commitElapsedForIndex = useCallback(
    (idx: number | null, opts?: {keepRunning?: boolean; markDirty?: boolean}) => {
      const timer = getQuestionTimer();
      const delta = opts?.keepRunning ? timer.consume() : timer.pause();
      if (idx === null || delta <= 0) return null;
      const target = itemsRef.current[idx];
      if (!target) return null;
      const nextElapsedMs = Math.min(MAX_QUESTION_ELAPSED_MS, Math.max(0, (target.elapsedMs ?? 0) + delta));
      const nextItem: ServerMockItem = {...target, elapsedMs: nextElapsedMs, visited: true};
      itemsRef.current = itemsRef.current.map((it, i) => (i === idx ? nextItem : it));
      if (opts?.markDirty !== false) {
        flusherRef.current?.markDirty({
          itemIndex: nextItem.itemIndex,
          selectedIndices: nextItem.selectedIndices,
          ...(nextItem.initialSelectedIndices !== undefined
            ? {initialSelectedIndices: nextItem.initialSelectedIndices}
            : {}),
          ...(nextItem.changeCount !== undefined ? {changeCount: nextItem.changeCount} : {}),
          confidence: nextItem.confidence,
          marked: nextItem.marked,
          visited: true,
          elapsedMs: nextElapsedMs,
        });
      }
      return nextItem;
    },
    [getQuestionTimer],
  );

  const initFlusher = useCallback((sessionId: string) => {
    flusherRef.current?.dispose();
    setSyncState(INITIAL_SYNC_STATE);
    flusherRef.current = createMockAnswerFlusher({
      saveBatch: (answers) => act.saveMockAnswersAction({sessionId, answers}),
      storage: typeof window !== 'undefined' ? window.localStorage : null,
      sessionId,
      profileScope: currentProfileScope(),
      onStateChange: setSyncState,
      isDeadlineError: isMockDeadlineError,
    });
  }, [act]);

  const hydrateLocalBackup = useCallback((s: ServerMockSession) => {
    if (typeof window === 'undefined') return;
    const backup = readMockDraftBackup(window.localStorage, s.sessionId, currentProfileScope());
    if (backup.length === 0) return;
    const {items: merged, applied} = mergeMockDraftIntoItems(s.items, backup, getActiveSection(s));
    if (applied.length === 0) return;
    itemsRef.current = merged;
    setItems(merged);
    for (const entry of applied) {
      if (entry.selectedIndices.length > 0) {
        lastNonEmptyRef.current.set(entry.itemIndex, [...entry.selectedIndices]);
      } else if (entry.initialSelectedIndices && entry.initialSelectedIndices.length > 0) {
        lastNonEmptyRef.current.set(entry.itemIndex, [...entry.initialSelectedIndices]);
      }
      flusherRef.current?.markDirty(entry);
    }
    void flusherRef.current?.flushNow();
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && recent.length > 0) {
      const scope = currentProfileScope();
      for (const row of recent) {
        clearMockDraftBackup(window.localStorage, row.sessionId, scope);
      }
    }
  }, [recent]);

  useEffect(() => {
    if (initialSession && !flusherRef.current) {
      initFlusher(initialSession.sessionId);
      if (!initialSession.pausedAt) hydrateLocalBackup(initialSession);
    }
    if (initialSession && !initialSession.pausedAt) {
      getQuestionTimer().reset(typeof document === 'undefined' || document.visibilityState !== 'hidden');
    }
    return () => {
      questionTimerRef.current?.pause();
      flusherRef.current?.dispose();
      flusherRef.current = null;
    };
  }, [getQuestionTimer, hydrateLocalBackup, initFlusher, initialSession]);

  const applySession = useCallback((s: ServerMockSession) => {
    const left = computeSectionRemainingMs(s);
    const nextIdx = initialIndexForSession(s);
    initFlusher(s.sessionId);
    itemsRef.current = s.items;
    const nextLastNonEmpty = new Map<number, number[]>();
    for (const it of s.items) {
      if (it.selectedIndices.length > 0) {
        nextLastNonEmpty.set(it.itemIndex, [...it.selectedIndices]);
      } else if (it.initialSelectedIndices && it.initialSelectedIndices.length > 0) {
        nextLastNonEmpty.set(it.itemIndex, [...it.initialSelectedIndices]);
      }
    }
    lastNonEmptyRef.current = nextLastNonEmpty;
    prevIndexRef.current = nextIdx;
    if (s.pausedAt) {
      questionTimerRef.current?.pause();
    } else {
      getQuestionTimer().reset(typeof document === 'undefined' || document.visibilityState !== 'hidden');
    }
    setTimerConfig({deadlineEpoch: Date.now() + left, initialRemainingMs: left});
    setSession(s);
    setItems(s.items);
    setCurrentIndex(nextIdx);
    setConfirmAdvance(false);
    setConfirmSubmit(false);
    setConfirmSuspend(false);
    setConfirmDiscard(false);
    setActiveMockConflict(false);
    setConfirmDiscardConflict(false);
    // A paused paper takes no saves; its backup is applied when it resumes.
    if (!s.pausedAt) hydrateLocalBackup(s);
  }, [getQuestionTimer, hydrateLocalBackup, initFlusher]);

  async function start() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setActiveMockConflict(false);
    setConfirmDiscardConflict(false);
    const r = await act.startMockAction(profile);
    setBusy(false);
    if (!r.ok || !r.data) {
      const msg = r.ok ? 'Could not start mock.' : r.message;
      const isConflict = !r.ok && 'activeMockConflict' in r && Boolean(r.activeMockConflict);
      setError(msg);
      setActiveMockConflict(isConflict);
      announceAssertive(msg);
      return;
    }
    applySession(r.data);
  }

  const runTransition = useCallback(
    async <T,>(
      reason: 'manual' | 'timer',
      action: (activeSession: ServerMockSession) => Promise<T>,
      options?: {allowExpiredFlush?: boolean},
    ): Promise<{session: ServerMockSession; result: T} | null> => {
      if (!session || transitionInFlightRef.current) return null;
      const activeSession = session;
      transitionInFlightRef.current = true;
      setBusy(true);
      setError(null);
      try {
        commitElapsedForIndex(prevIndexRef.current, {keepRunning: false, markDirty: true});
        const flushed = await flusherRef.current?.drain();
        if (flushed && !flushed.ok) {
          const canProceed =
            Boolean(options?.allowExpiredFlush) &&
            (reason === 'timer' || reason === 'manual') &&
            canProceedPastFlushFailure(flushed);
          if (!canProceed) {
            getQuestionTimer().reset(typeof document === 'undefined' || document.visibilityState !== 'hidden');
            setError(flushed.message || 'Could not save your latest answers. Check your connection and try again.');
            return null;
          }
        }
        const result = await action(activeSession);
        return {session: activeSession, result};
      } finally {
        setBusy(false);
        transitionInFlightRef.current = false;
      }
    },
    [commitElapsedForIndex, getQuestionTimer, session],
  );

  const finishMock = useCallback(async (reason: 'manual' | 'timer' = 'manual') => {
    const transition = await runTransition(
      reason,
      (activeSession) => act.submitMockAction(activeSession.sessionId),
      {allowExpiredFlush: true},
    );
    if (!transition) return;
    const {session: activeSession, result: r} = transition;
    if (!r.ok || !r.data) {
      const msg = r.ok ? 'Could not submit mock.' : r.message;
      getQuestionTimer().reset(typeof document === 'undefined' || document.visibilityState !== 'hidden');
      setError(msg);
      announceAssertive(msg);
      return;
    }
    flusherRef.current?.clearBackup();
    flusherRef.current?.dispose();
    flusherRef.current = null;
    setSyncState(INITIAL_SYNC_STATE);
    if (typeof window !== 'undefined') {
      clearMockDraftBackup(window.localStorage, activeSession.sessionId, currentProfileScope());
      const highlightsSaved = await flushMockHighlights(act, activeSession);
      if (highlightsSaved) {
        clearMockSessionAnnotations(window.sessionStorage, activeSession.sessionId);
      }
    }
    setAnnotations({eliminated: [], highlights: []});
    const submitted = r.data;
    setRecentList((prev) => {
      const nextRow: RecentMockRow = {
        sessionId: submitted.sessionId,
        profileId: submitted.profileId,
        customBlock: submitted.customBlock ?? activeSession.customBlock ?? null,
        startedAt: activeSession.startedAt,
        submittedAt: submitted.submittedAt,
        score: submitted.score,
        maxScore: submitted.maxScore,
        correct: submitted.correct,
        wrong: submitted.wrong,
        skipped: submitted.skipped,
        totalItems: submitted.totalItems,
      };
      return [nextRow, ...prev.filter((row) => row.sessionId !== submitted.sessionId)];
    });
    setConfirmAdvance(false);
    setConfirmSubmit(false);
    setConfirmSuspend(false);
    setConfirmDiscard(false);
    // The paper is closed: stop the timer and hide the questions while the report loads.
    setSession(null);
    setSubmittedId(submitted.sessionId);
    router.push(`/mock/result/${submitted.sessionId}`);
  }, [act, announceAssertive, getQuestionTimer, router, runTransition]);

  const suspendMock = useCallback(async () => {
    const transition = await runTransition('manual', (activeSession) =>
      act.pauseMockAction(activeSession.sessionId),
    );
    if (!transition) return;
    const {result: r} = transition;
    if (!r.ok || !r.data) {
      const msg = r.ok ? 'Could not suspend session.' : r.message;
      getQuestionTimer().reset(typeof document === 'undefined' || document.visibilityState !== 'hidden');
      setError(msg);
      announceAssertive(msg);
      return;
    }
    applySession(r.data);
    announceAssertive(
      isUntimedSession(r.data)
        ? 'Session suspended. Your answers are saved.'
        : 'Session suspended. Your remaining time and answers are saved.',
    );
  }, [act, announceAssertive, applySession, getQuestionTimer, runTransition]);

  const resumeMock = useCallback(async () => {
    if (!session || busy) return;
    setBusy(true);
    setError(null);
    const r = await act.resumeMockAction(session.sessionId);
    setBusy(false);
    if (!r.ok || !r.data) {
      const msg = r.ok ? 'Could not resume session.' : r.message;
      setError(msg);
      announceAssertive(msg);
      return;
    }
    applySession(r.data);
    announceAssertive('Session resumed.');
  }, [act, announceAssertive, applySession, busy, session]);

  const discardMock = useCallback(async () => {
    if (!session || busy) return;
    const targetSession = session;
    setBusy(true);
    setError(null);
    questionTimerRef.current?.pause();
    const r = await act.discardMockAction(targetSession.sessionId);
    setBusy(false);
    if (!r.ok) {
      if (!targetSession.pausedAt) {
        getQuestionTimer().reset(typeof document === 'undefined' || document.visibilityState !== 'hidden');
      }
      setError(r.message);
      announceAssertive(r.message);
      return;
    }
    flusherRef.current?.clearBackup();
    flusherRef.current?.dispose();
    flusherRef.current = null;
    setSyncState(INITIAL_SYNC_STATE);
    if (typeof window !== 'undefined') {
      clearMockDraftBackup(window.localStorage, targetSession.sessionId, currentProfileScope());
      clearMockSessionAnnotations(window.sessionStorage, targetSession.sessionId);
    }
    setAnnotations({eliminated: [], highlights: []});
    setSession(null);
    setItems([]);
    itemsRef.current = [];
    setConfirmAdvance(false);
    setConfirmSubmit(false);
    setConfirmSuspend(false);
    setConfirmDiscard(false);
    announceAssertive('Session discarded.');
  }, [act, announceAssertive, busy, getQuestionTimer, session]);

  const advanceSection = useCallback(async (reason: 'manual' | 'timer' = 'manual') => {
    const transition = await runTransition(
      reason,
      (activeSession) => act.advanceMockSectionAction(activeSession.sessionId, activeSession.activeSectionIndex),
      {allowExpiredFlush: true},
    );
    if (!transition) return;
    const {result: r} = transition;
    if (!r.ok || !r.data) {
      getQuestionTimer().reset(typeof document === 'undefined' || document.visibilityState !== 'hidden');
      setError(r.ok ? 'Could not advance to the next section.' : r.message);
      return;
    }
    flusherRef.current?.clearBackup();
    applySession(r.data);
  }, [act, applySession, getQuestionTimer, runTransition]);

  const isPaused = Boolean(session?.pausedAt);
  const activeSection = useMemo(() => (session ? getActiveSection(session) : null), [session]);
  const isUntimed = isUntimedSession(session, activeSection);
  const activeItem = session ? (items[currentIndex] ?? null) : null;
  const initialSessionElapsedMs = useMemo(
    () => (session ? session.items.reduce((sum, it) => sum + Math.max(0, it.elapsedMs ?? 0), 0) : 0),
    [session],
  );

  useEffect(() => {
    if (!session || isPaused || !activeItem || typeof window === 'undefined') {
      setAnnotations({eliminated: [], highlights: []});
      return;
    }
    setAnnotations(
      readMockAnnotations(window.sessionStorage, session.sessionId, activeItem.itemId, activeItem.stem.length),
    );
  }, [session?.sessionId, isPaused, activeItem?.itemId, activeItem?.stem.length]);

  const handleTimerExpire = useCallback(() => {
    if (!session || session.pausedAt || isUntimedSession(session)) return;
    if (session.activeSectionIndex < session.sections.length - 1) {
      void advanceSection('timer');
    } else {
      void finishMock('timer');
    }
  }, [advanceSection, finishMock, session]);

  useEffect(() => {
    if (!session || isPaused || !activeSection) {
      prevIndexRef.current = null;
      questionTimerRef.current?.pause();
      return;
    }
    if (prevIndexRef.current !== null && prevIndexRef.current !== currentIndex) {
      commitElapsedForIndex(prevIndexRef.current, {keepRunning: false, markDirty: true});
      const target = itemsRef.current[currentIndex];
      if (target && !target.visited) {
        const visitedTarget = {...target, visited: true};
        const updated = itemsRef.current.map((it, idx) => (idx === currentIndex ? visitedTarget : it));
        itemsRef.current = updated;
        setItems(updated);
        flusherRef.current?.markDirty({
          itemIndex: visitedTarget.itemIndex,
          selectedIndices: visitedTarget.selectedIndices,
          ...(visitedTarget.initialSelectedIndices !== undefined
            ? {initialSelectedIndices: visitedTarget.initialSelectedIndices}
            : {}),
          ...(visitedTarget.changeCount !== undefined ? {changeCount: visitedTarget.changeCount} : {}),
          confidence: visitedTarget.confidence,
          marked: visitedTarget.marked,
          visited: true,
          ...(visitedTarget.elapsedMs != null ? {elapsedMs: visitedTarget.elapsedMs} : {}),
        });
      }
      void flusherRef.current?.flushNow();
      getQuestionTimer().reset(typeof document === 'undefined' || document.visibilityState !== 'hidden');
    } else {
      const opening = itemsRef.current[currentIndex];
      if (opening && !opening.visited) {
        const visitedOpening = {...opening, visited: true};
        const updated = itemsRef.current.map((it, idx) => (idx === currentIndex ? visitedOpening : it));
        itemsRef.current = updated;
        setItems(updated);
        flusherRef.current?.markDirty({
          itemIndex: visitedOpening.itemIndex,
          selectedIndices: visitedOpening.selectedIndices,
          confidence: visitedOpening.confidence,
          marked: visitedOpening.marked,
          visited: true,
          ...(visitedOpening.elapsedMs != null ? {elapsedMs: visitedOpening.elapsedMs} : {}),
        });
      }
      if (!getQuestionTimer().isRunning() && (typeof document === 'undefined' || document.visibilityState !== 'hidden')) {
        getQuestionTimer().start();
      }
    }
    prevIndexRef.current = currentIndex;
  }, [activeSection, commitElapsedForIndex, currentIndex, getQuestionTimer, isPaused, session]);

  useEffect(() => {
    if (!session || isPaused) return;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        commitElapsedForIndex(prevIndexRef.current, {keepRunning: false, markDirty: true});
        void flusherRef.current?.flushNow();
      } else {
        getQuestionTimer().start();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [commitElapsedForIndex, getQuestionTimer, isPaused, session]);

  useEffect(() => {
    if (!session || typeof window === 'undefined') return;
    const onOnline = () => {
      const status = flusherRef.current?.getState().status;
      if (status === 'terminal_error' || status === 'session_expired') return;
      if ((flusherRef.current?.dirtySize() ?? 0) > 0) {
        void flusherRef.current?.flushNow();
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (flusherRef.current?.getState().status === 'terminal_error') return;
      if ((flusherRef.current?.dirtySize() ?? 0) > 0) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [session]);

  const handleManualFlush = useCallback(async () => {
    if (manualFlushing || !flusherRef.current) return;
    setManualFlushing(true);
    try {
      await flusherRef.current.flushNow();
    } finally {
      setManualFlushing(false);
    }
  }, [manualFlushing]);

  const paletteItems = useMemo(() => {
    if (!activeSection) return [];
    return items
      .filter((it) => it.itemIndex >= activeSection.startIndex && it.itemIndex < activeSection.endIndex)
      .map((it) => ({
        index: it.itemIndex,
        label: String(it.itemIndex + 1),
        answered: it.selectedIndices.length > 0,
        marked: it.marked,
        visited: it.visited || it.itemIndex === currentIndex,
      }));
  }, [activeSection, currentIndex, items]);

  function goToQuestion(nextIdx: number) {
    if (!activeSection) return;
    const clamped = Math.max(activeSection.startIndex, Math.min(activeSection.endIndex - 1, nextIdx));
    if (clamped === currentIndex) return;
    setCurrentIndex(clamped);
  }

  function updateCurrent(patch: Partial<ServerMockItem>) {
    if (!activeItem) return;
    const delta = getQuestionTimer().consume();
    const current = itemsRef.current[currentIndex] ?? activeItem;
    const baseElapsed = current.elapsedMs ?? 0;
    const nextElapsedMs =
      delta > 0 || current.elapsedMs != null
        ? Math.min(MAX_QUESTION_ELAPSED_MS, Math.max(0, baseElapsed + delta))
        : undefined;
    let selectionFields: Partial<ServerMockItem> = {};
    // Each tick on a multiple-answer question is part of one answer, not a change of mind.
    if (patch.selectedIndices !== undefined && current.selectionKind === 'single') {
      const tracked = trackAnswerSelection(
        {
          selectedIndices: current.selectedIndices,
          initialSelectedIndices: current.initialSelectedIndices ?? null,
          lastNonEmptySelectedIndices: lastNonEmptyRef.current.get(current.itemIndex) ?? null,
          changeCount: current.changeCount ?? 0,
        },
        patch.selectedIndices,
      );
      if (tracked.lastNonEmptySelectedIndices !== null) {
        lastNonEmptyRef.current.set(current.itemIndex, tracked.lastNonEmptySelectedIndices);
      }
      selectionFields = {
        selectedIndices: tracked.selectedIndices,
        initialSelectedIndices: tracked.initialSelectedIndices,
        changeCount: tracked.changeCount,
      };
    }
    const next: ServerMockItem = {
      ...current,
      ...patch,
      ...selectionFields,
      visited: true,
      ...(nextElapsedMs !== undefined ? {elapsedMs: nextElapsedMs} : {}),
    };
    const updated = itemsRef.current.map((it, idx) => (idx === currentIndex ? next : it));
    itemsRef.current = updated;
    setItems(updated);
    flusherRef.current?.markDirty({
      itemIndex: next.itemIndex,
      selectedIndices: next.selectedIndices,
      ...(next.initialSelectedIndices !== undefined
        ? {initialSelectedIndices: next.initialSelectedIndices}
        : {}),
      ...(next.changeCount !== undefined ? {changeCount: next.changeCount} : {}),
      confidence: next.confidence,
      marked: next.marked,
      visited: true,
      ...(nextElapsedMs !== undefined ? {elapsedMs: nextElapsedMs} : {}),
    });
  }

  function updateAnnotations(next: MockItemAnnotations) {
    setAnnotations(next);
    if (session && activeItem && typeof window !== 'undefined') {
      writeMockAnnotations(window.sessionStorage, session.sessionId, activeItem.itemId, next);
    }
  }

  function handleSelectOption(idx: number, multiple: boolean) {
    if (!activeItem) return;
    const next = applyOptionSelection(activeItem.selectedIndices, annotations.eliminated, idx, multiple);
    updateCurrent({selectedIndices: next.selected});
    if (next.eliminated.length !== annotations.eliminated.length) {
      updateAnnotations({...annotations, eliminated: next.eliminated});
    }
  }

  function handleToggleEliminate(idx: number) {
    if (!activeItem) return;
    const next = applyOptionElimination(activeItem.selectedIndices, annotations.eliminated, idx);
    updateAnnotations({...annotations, eliminated: next.eliminated});
    if (next.selected.length !== activeItem.selectedIndices.length) {
      updateCurrent({selectedIndices: next.selected});
    }
  }

  useReviewShortcuts({
    enabled: Boolean(session && !isPaused && activeSection && activeItem) && !confirmAdvance && !confirmSubmit && !confirmSuspend && !confirmDiscard,
    phase: 'mock',
    optionCount: activeItem?.options.length ?? 0,
    hasSelection: (activeItem?.selectedIndices.length ?? 0) > 0,
    locked: busy,
    canAskConfidence: true,
    onSelectOption: (idx) => {
      if (!activeItem) return;
      handleSelectOption(idx, activeItem.selectionKind === 'multiple');
    },
    onEliminateOption: (idx) => {
      handleToggleEliminate(idx);
    },
    onSelectConfidence: (val) => {
      if (!activeItem || activeItem.selectedIndices.length === 0) return;
      updateCurrent({confidence: val});
    },
    onToggleMark: () => {
      if (!activeItem) return;
      updateCurrent({marked: !activeItem.marked});
    },
    onClear: () => {
      if (!activeItem) return;
      if (activeItem.selectedIndices.length === 0 && activeItem.confidence === null) return;
      updateCurrent({selectedIndices: [], confidence: null});
    },
    onPrev: () => {
      goToQuestion(currentIndex - 1);
    },
    onNext: () => {
      goToQuestion(currentIndex + 1);
    },
  });

  if (submittedId) {
    return (
      <section className="ui-card student-section" role="status">
        <p>Your mock is submitted. Opening your score report…</p>
        <LinkButton href={`/mock/result/${submittedId}`} variant="secondary">
          Open score report
        </LinkButton>
      </section>
    );
  }

  // Active exam screen (§7.1)
  if (session && !isPaused && activeSection && items[currentIndex]) {
    const item = items[currentIndex];
    const isCustomBlock = Boolean(session.customBlock);
    const sectionSize = activeSection.endIndex - activeSection.startIndex;
    const posInSection = currentIndex - activeSection.startIndex + 1;
    const hasNextSection = session.activeSectionIndex < session.sections.length - 1;
    const nextSection = hasNextSection ? session.sections[session.activeSectionIndex + 1] : null;
    const unansweredInSection = paletteItems.filter((p) => !p.answered).length;
    const notVisitedInSection = paletteItems.filter((p) => !p.answered && !p.marked && !p.visited).length;
    const answeredMarkedInSection = paletteItems.filter((p) => p.answered && p.marked).length;
    const sectionLockSummary = [
      unansweredInSection > 0 ? `${unansweredInSection} unanswered` : null,
      notVisitedInSection > 0 ? `${notVisitedInSection} not visited` : null,
      answeredMarkedInSection > 0 ? `${answeredMarkedInSection} answered & marked` : null,
    ].filter(Boolean).join(', ');
    const unansweredInPaper = items.filter((it) => it.selectedIndices.length === 0).length;
    const notVisitedInPaper = items.filter(
      (it) => !(it.visited || it.itemIndex === currentIndex) && it.selectedIndices.length === 0 && !it.marked,
    ).length;
    const answeredMarkedInPaper = items.filter(
      (it) => it.selectedIndices.length > 0 && it.marked,
    ).length;
    const unopenedSections = isCustomBlock ? 0 : Math.max(0, session.sections.length - 1 - session.activeSectionIndex);
    const submitWarning = [
      isCustomBlock ? 'Submit the block now? You can’t change answers after this.' : 'Submit the whole paper now? You can’t change answers after this.',
      unansweredInPaper > 0 ? `${unansweredInPaper} of ${items.length} questions ${unansweredInPaper === 1 ? 'is' : 'are'} unanswered.` : null,
      notVisitedInPaper > 0 ? `${notVisitedInPaper} not visited.` : null,
      answeredMarkedInPaper > 0 ? `${answeredMarkedInPaper} answered & marked.` : null,
      unopenedSections > 0 ? `${unopenedSections} ${unopenedSections === 1 ? 'section hasn’t' : 'sections haven’t'} been opened.` : null,
    ].filter(Boolean).join(' ');

    return (
      <div className="student-stack focus-session" data-mock-active="true">
        <header className="mp-mock-bar">
          <h1 className="ui-small ui-num mp-mock-bar__title">
            {isCustomBlock ? (
              <>
                <strong>{isUntimed ? 'Untimed exam block' : 'Custom block'}</strong> · Q {posInSection} of {sectionSize}
              </>
            ) : (
              <>
                <strong>{activeSection.label} of {session.sections.length}</strong> · Q {posInSection} of {sectionSize} (Paper Q{currentIndex + 1}/{items.length})
              </>
            )}
            {item.subject ? ` · ${item.subject}` : ''}
          </h1>
          <div className="et-mock-controls">
            <span
              className="mp-sync-pill ui-num"
              data-state={
                syncState.status === 'unsaved' || syncState.status === 'session_expired'
                  ? 'local'
                  : syncState.status === 'terminal_error'
                    ? 'locked'
                    : syncState.status === 'saving'
                      ? 'saving'
                      : 'saved'
              }
            >
              {syncState.status === 'unsaved' || syncState.status === 'session_expired' ? (
                <>
                  <CloudOff size={14} aria-hidden="true" focusable="false" />
                  <span>{syncState.pendingCount} unsaved</span>
                </>
              ) : syncState.status === 'terminal_error' ? (
                <>
                  <Lock size={14} aria-hidden="true" focusable="false" />
                  <span>
                    {syncState.mockErrorCode === 'section_deadline_passed' ||
                    syncState.mockErrorCode === 'section_locked'
                      ? 'Section closed'
                      : syncState.mockErrorCode === 'mock_paused'
                        ? 'Paused'
                        : 'Session closed'}
                  </span>
                </>
              ) : syncState.status === 'saving' ? (
                <span>Saving…</span>
              ) : (
                <>
                  <Check size={14} aria-hidden="true" focusable="false" />
                  <span>Saved</span>
                </>
              )}
            </span>
            {isUntimed ? (
              <MockElapsedTimer
                key={`${session.sessionId}-${activeSection.index}-elapsed`}
                initialElapsedMs={initialSessionElapsedMs}
              />
            ) : (
              <MockCountdownTimer
                key={`${session.sessionId}-${activeSection.index}`}
                deadlineEpoch={timerConfig.deadlineEpoch}
                initialRemainingMs={timerConfig.initialRemainingMs}
                onExpire={handleTimerExpire}
              />
            )}
            <Button
              variant="secondary"
              className="mp-suspend-btn"
              disabled={busy}
              onClick={() => {
                setConfirmSuspend((open) => !open);
                setConfirmAdvance(false);
                setConfirmSubmit(false);
                setConfirmDiscard(false);
              }}
            >
              <Pause size={16} aria-hidden="true" focusable="false" />
              <span>Suspend</span>
            </Button>
            <ReadingControlsButton />
            <ExamTools />
          </div>
        </header>

        {confirmSuspend ? (
          <div className="mp-confirm-box" role="alert">
            <p className="ui-small">
              {isUntimed
                ? 'Suspend this untimed exam block? Your answers will be saved so you can resume later.'
                : `Suspend this ${isCustomBlock ? 'custom block' : 'mock'}? Your answers and remaining section time will be saved so you can resume later.`}
            </p>
            <div className="student-actions-row">
              <Button loading={busy} onClick={() => void suspendMock()}>
                Yes, suspend
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => setConfirmSuspend(false)}>
                Keep working
              </Button>
            </div>
          </div>
        ) : null}

        {session.sections.length > 1 ? (
          <ol className="mp-section-strip" aria-label="Exam sections">
            {session.sections.map((sec) => {
              const isLocked = Boolean(sec.locked) || sec.index < session.activeSectionIndex;
              const isActive = sec.index === session.activeSectionIndex;
              const state = isLocked ? 'locked' : isActive ? 'active' : 'upcoming';
              return (
                <li
                  key={sec.index}
                  className="mp-section-pill ui-small ui-num"
                  data-state={state}
                  aria-current={isActive ? 'step' : undefined}
                >
                  {isLocked ? <Lock size={12} aria-hidden="true" focusable="false" /> : null}
                  <span>{sec.label}</span>
                  {isLocked ? <span className="sr-only"> (locked)</span> : null}
                </li>
              );
            })}
          </ol>
        ) : null}

        {(syncState.status === 'unsaved' || syncState.status === 'session_expired') && syncState.pendingCount > 0 ? (
          <div
            className="mp-offline-banner"
            role={syncState.status === 'session_expired' ? 'alert' : 'status'}
            aria-live={syncState.status === 'session_expired' ? 'assertive' : 'polite'}
          >
            <div className="mp-offline-banner__row">
              <p className="ui-small mp-offline-banner__copy">
                <CloudOff size={16} aria-hidden="true" focusable="false" className="mp-offline-banner__icon" />
                <span>
                  {syncState.status === 'session_expired'
                    ? `Your session ended. ${syncState.pendingCount} ${syncState.pendingCount === 1 ? 'answer is' : 'answers are'} backed up on this device—sign in to save ${syncState.pendingCount === 1 ? 'it' : 'them'}.`
                    : `${syncState.pendingCount} ${syncState.pendingCount === 1 ? 'answer is' : 'answers are'} backed up on this device. ${syncState.pendingCount === 1 ? 'It' : 'They'} will sync automatically when you reconnect.`}
                </span>
              </p>
              {syncState.status === 'session_expired' ? (
                <LinkButton href="/sign-in" variant="secondary" size="md">
                  Sign in and save {syncState.pendingCount} {syncState.pendingCount === 1 ? 'answer' : 'answers'}
                </LinkButton>
              ) : (
                <Button
                  variant="secondary"
                  size="md"
                  loading={manualFlushing}
                  onClick={() => void handleManualFlush()}
                >
                  Save {syncState.pendingCount} {syncState.pendingCount === 1 ? 'answer' : 'answers'} now
                </Button>
              )}
            </div>
          </div>
        ) : null}

        {!error && syncState.status === 'terminal_error' && syncState.lastError ? (
          <div className="mp-confirm-box" role="alert">
            <p className="ui-small">{syncState.lastError}</p>
            <div className="student-actions-row">
              {canProceedPastFlushFailure({
                ok: false,
                message: syncState.lastError,
                mockErrorCode: syncState.mockErrorCode ?? undefined,
              }) ? (
                hasNextSection && syncState.mockErrorCode !== 'mock_deadline_passed' ? (
                  <Button loading={busy} onClick={() => void advanceSection('manual')}>
                    Continue to {nextSection?.label ?? 'next section'}
                  </Button>
                ) : (
                  <Button loading={busy} onClick={() => void finishMock('manual')}>
                    Submit mock
                  </Button>
                )
              ) : (
                <Button
                  variant="secondary"
                  onClick={() => {
                    if (typeof window !== 'undefined') window.location.reload();
                  }}
                >
                  Refresh session
                </Button>
              )}
            </div>
          </div>
        ) : null}

        {error ? <p className="student-error" role="alert">{error}</p> : null}

        <div className="mp-mock-shell">
          <div className="mp-mock-shell__main">
            <HighlightableStem
              stem={item.stem}
              highlights={annotations.highlights}
              onChangeHighlights={(next) => updateAnnotations({...annotations, highlights: next})}
              headingClassName="q2-stem"
            />

            {item.selectionKind === 'multiple' ? (
              <div
                role="group"
                aria-label="Options"
                className="student-options"
              >
                {item.options.map((opt, idx) => {
                  const isSelected = item.selectedIndices.includes(idx);
                  const isEliminated = annotations.eliminated.includes(idx);
                  return (
                    <OptionButton
                      key={idx}
                      letter={letter(idx)}
                      state={isSelected ? 'selected' : isEliminated ? 'eliminated' : 'idle'}
                      role="checkbox"
                      aria-checked={isSelected}
                      aria-keyshortcuts={shortcutsEnabled ? letter(idx) : undefined}
                      onClick={() => handleSelectOption(idx, true)}
                      onToggleEliminate={() => handleToggleEliminate(idx)}
                    >
                      {opt}
                    </OptionButton>
                  );
                })}
              </div>
            ) : (
              <RadioGroup
                options={item.options.map((_, idx) => idx)}
                value={item.selectedIndices[0] ?? null}
                onChange={(idx) => handleSelectOption(idx, false)}
                aria-label="Options"
                className="student-options"
              >
                {({option: idx, checked, optionProps}) => {
                  const isEliminated = annotations.eliminated.includes(idx);
                  return (
                    <OptionButton
                      key={idx}
                      {...optionProps}
                      letter={letter(idx)}
                      state={checked ? 'selected' : isEliminated ? 'eliminated' : 'idle'}
                      aria-keyshortcuts={shortcutsEnabled ? letter(idx) : undefined}
                      onToggleEliminate={() => handleToggleEliminate(idx)}
                    >
                      {item.options[idx]}
                    </OptionButton>
                  );
                }}
              </RadioGroup>
            )}

            <div className="student-question__confidence">
              <p className="ui-small"><strong>How sure are you? (optional)</strong></p>
              <ConfidenceStrip
                label="How sure are you? (optional)"
                value={item.confidence}
                disabled={item.selectedIndices.length === 0}
                showShortcuts={shortcutsEnabled}
                onChange={(val: Confidence) => updateCurrent({confidence: val})}
              />
            </div>

            <div className="student-actions-row">
              <Button
                variant="secondary"
                aria-pressed={item.marked}
                aria-keyshortcuts={shortcutsEnabled ? 'm' : undefined}
                onClick={() => updateCurrent({marked: !item.marked})}
              >
                {item.marked ? 'Marked for review' : 'Mark for review'}
                {shortcutsEnabled ? <kbd className="mp-kbd" aria-hidden="true">M</kbd> : null}
              </Button>
              <Button
                variant="ghost"
                disabled={item.selectedIndices.length === 0 && item.confidence === null}
                aria-keyshortcuts={shortcutsEnabled ? 'x' : undefined}
                onClick={() => updateCurrent({selectedIndices: [], confidence: null})}
              >
                Clear
                {shortcutsEnabled ? <kbd className="mp-kbd" aria-hidden="true">X</kbd> : null}
              </Button>
              <Button
                variant="secondary"
                disabled={currentIndex <= activeSection.startIndex}
                aria-keyshortcuts={shortcutsEnabled ? 'p' : undefined}
                onClick={() => goToQuestion(currentIndex - 1)}
              >
                Previous
                {shortcutsEnabled ? <kbd className="mp-kbd" aria-hidden="true">P</kbd> : null}
              </Button>
              <Button
                variant="secondary"
                disabled={currentIndex >= activeSection.endIndex - 1}
                aria-keyshortcuts={shortcutsEnabled ? 'n Enter' : 'Enter'}
                onClick={() => goToQuestion(currentIndex + 1)}
              >
                Next
                {shortcutsEnabled ? <kbd className="mp-kbd" aria-hidden="true">N</kbd> : null}
              </Button>
            </div>
          </div>

          <aside className="ui-card student-section mp-mock-shell__rail" aria-label={`${activeSection.label} navigation`}>
            <p className="ui-small student-muted">
              {isCustomBlock ? (
                <>
                  <strong>Question palette</strong> · Server-graded on submit.
                </>
              ) : (
                <>
                  <strong>{activeSection.label} palette</strong> · Closed sections stay locked.
                </>
              )}
            </p>
            <Palette
              items={paletteItems}
              currentIndex={currentIndex}
              onSelect={setCurrentIndex}
            />
            <div className="mp-mock-rail__actions">
              {hasNextSection && nextSection ? (
                !confirmAdvance ? (
                  <Button
                    size="lg"
                    className="student-cta"
                    onClick={() => {
                      setConfirmAdvance(true);
                      setConfirmSubmit(false);
                      setConfirmSuspend(false);
                      setConfirmDiscard(false);
                    }}
                  >
                    Lock &amp; go to {nextSection.label}
                  </Button>
                ) : (
                  <div className="mp-confirm-box" role="alert">
                    <p className="ui-small">
                      Lock {activeSection.label} permanently? You won’t be able to return to its questions
                      {sectionLockSummary ? ` (${sectionLockSummary})` : ''}.
                    </p>
                    <div className="student-actions-row">
                      <Button size="lg" loading={busy} onClick={() => void advanceSection()}>
                        Yes, lock {activeSection.label}
                      </Button>
                      <Button variant="secondary" onClick={() => setConfirmAdvance(false)}>
                        Keep working
                      </Button>
                    </div>
                  </div>
                )
              ) : null}

              {!confirmSubmit ? (
                <Button
                  size={hasNextSection ? 'md' : 'lg'}
                  variant={hasNextSection ? 'secondary' : 'primary'}
                  className={hasNextSection ? undefined : 'student-cta'}
                  onClick={() => {
                    setConfirmSubmit(true);
                    setConfirmAdvance(false);
                    setConfirmSuspend(false);
                    setConfirmDiscard(false);
                  }}
                >
                  {isCustomBlock ? 'Submit block' : 'Submit mock'}
                </Button>
              ) : (
                <div className="mp-confirm-box" role="alert">
                  <p className="ui-small">{submitWarning}</p>
                  <div className="student-actions-row">
                    <Button size="lg" loading={busy} onClick={() => void finishMock('manual')}>
                      {isCustomBlock ? 'Yes, grade my block' : 'Yes, grade my paper'}
                    </Button>
                    <Button variant="secondary" onClick={() => setConfirmSubmit(false)}>
                      Keep working
                    </Button>
                  </div>
                </div>
              )}

              {!confirmDiscard ? (
                <Button
                  variant="danger-ghost"
                  className="mp-discard-btn"
                  disabled={busy}
                  onClick={() => {
                    setConfirmDiscard(true);
                    setConfirmAdvance(false);
                    setConfirmSubmit(false);
                    setConfirmSuspend(false);
                  }}
                >
                  {isCustomBlock ? 'Discard block' : 'Discard mock'}
                </Button>
              ) : (
                <div className="mp-confirm-box" role="alert">
                  <p className="ui-small">
                    Discard this {isCustomBlock ? 'custom block' : 'mock'}? Your progress will be cleared and won’t appear in Recent mocks or score trends.
                  </p>
                  <div className="student-actions-row">
                    <Button variant="danger-ghost" loading={busy} onClick={() => void discardMock()}>
                      Yes, discard session
                    </Button>
                    <Button variant="secondary" disabled={busy} onClick={() => setConfirmDiscard(false)}>
                      Keep working
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    );
  }

  // Pre-start & paused session screen
  const pausedRemainingMs = session && isPaused ? computeSectionRemainingMs(session) : 0;
  const pausedElapsedMs = session && isPaused ? items.reduce((sum, it) => sum + Math.max(0, it.elapsedMs ?? 0), 0) : 0;
  const pausedAnswered = session && isPaused ? items.filter((it) => it.selectedIndices.length > 0).length : 0;
  const pausedIsCustom = Boolean(session?.customBlock);
  const pausedIsUntimed = Boolean(session && isPaused && isUntimedSession(session, activeSection));
  const pausedSectionSize = activeSection ? activeSection.endIndex - activeSection.startIndex : items.length;
  const pausedPosInSection = activeSection ? Math.max(1, currentIndex - activeSection.startIndex + 1) : 1;

  return (
    <div className="student-stack focus-session">
      <FocusHeader label={pausedIsUntimed ? 'Untimed exam' : 'Timed mock'} exitHref="/traps" />
      <header className="student-section">
        <h1 className="student-h1">{session && isPaused ? 'Session paused' : 'Timed mock'}</h1>
        <p className="ui-small student-muted">
          {session && isPaused
            ? pausedIsUntimed
              ? 'Your saved answers are intact. Resume when you are ready, or discard this session to start a new one.'
              : 'Your timer is frozen on the server and your saved answers are intact. Resume when you are ready, or discard this session to start a new one.'
            : 'Graded on the server after you submit. Section timers lock permanently when time runs out, and answer keys never reach the browser while you take the paper.'}
        </p>
      </header>

      {error ? (
        activeMockConflict ? (
          <div className="rd-builder-conflict" role="alert">
            <p className="ui-small student-error">{error}</p>
            {!confirmDiscardConflict ? (
              <div className="rd-builder-conflict__actions">
                <a href="/mock" className={buttonClassName('secondary')}>
                  Resume active mock
                </a>
                <Button
                  variant="danger-ghost"
                  disabled={discardingConflict}
                  onClick={() => setConfirmDiscardConflict(true)}
                >
                  Discard session
                </Button>
              </div>
            ) : (
              <div className="mp-confirm-box">
                <p className="ui-small">
                  Discard your active or paused mock session? It won’t appear in Recent mocks or score trends.
                </p>
                <div className="student-actions-row">
                  <Button
                    variant="danger-ghost"
                    loading={discardingConflict}
                    onClick={async () => {
                      setDiscardingConflict(true);
                      const res = await act.discardMockAction(null);
                      setDiscardingConflict(false);
                      if (!res.ok) {
                        setError(res.message);
                        setConfirmDiscardConflict(false);
                        announceAssertive(res.message);
                        return;
                      }
                      setError(null);
                      setActiveMockConflict(false);
                      setConfirmDiscardConflict(false);
                      announceAssertive('Session discarded.');
                    }}
                  >
                    Yes, discard session
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={discardingConflict}
                    onClick={() => setConfirmDiscardConflict(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <p className="student-error" role="alert">{error}</p>
        )
      ) : null}

      {session && isPaused && activeSection ? (
        <section className="ui-card student-section mp-paused-card" aria-label="Paused session">
          <div className="mp-paused-card__head">
            <p className="ui-small student-muted">
              {pausedIsCustom ? 'Custom block · ' : ''}
              {session.profileId === 'ini-cet' ? 'INI-CET' : 'NEET-PG'}
              {pausedIsCustom && session.customBlock?.subjectSummary
                ? ` · ${session.customBlock.subjectSummary}`
                : !pausedIsCustom
                  ? ` · ${activeSection.label} of ${session.sections.length}`
                  : ''}
            </p>
            <h2 className="ui-heading">
              {pausedIsCustom ? 'Suspended custom block' : `Suspended ${session.profileId === 'ini-cet' ? 'INI-CET' : 'NEET-PG'} mock`}
            </h2>
          </div>

          <dl className="mp-paused-card__stats ui-num">
            <div className="mp-paused-card__stat">
              <dt className="ui-small student-muted">{pausedIsUntimed ? 'Time elapsed' : 'Time remaining'}</dt>
              <dd className="mp-paused-card__value">{formatClock(pausedIsUntimed ? pausedElapsedMs : pausedRemainingMs)}</dd>
            </div>
            <div className="mp-paused-card__stat">
              <dt className="ui-small student-muted">Answered</dt>
              <dd className="mp-paused-card__value">
                {pausedAnswered} / {items.length}
              </dd>
            </div>
            <div className="mp-paused-card__stat">
              <dt className="ui-small student-muted">Current question</dt>
              <dd className="mp-paused-card__value">
                Q {pausedPosInSection} of {pausedSectionSize}
              </dd>
            </div>
          </dl>

          <div className="mp-paused-card__actions">
            <Button size="lg" className="student-cta" loading={busy} onClick={() => void resumeMock()}>
              Resume session
            </Button>
            {!confirmDiscard ? (
              <Button
                variant="danger-ghost"
                disabled={busy}
                onClick={() => setConfirmDiscard(true)}
              >
                Discard session
              </Button>
            ) : (
              <div className="mp-confirm-box" role="alert">
                <p className="ui-small">
                  Discard this suspended {pausedIsCustom ? 'custom block' : 'mock'}? It will be cleared permanently and won’t appear in Recent mocks or score trends.
                </p>
                <div className="student-actions-row">
                  <Button variant="danger-ghost" loading={busy} onClick={() => void discardMock()}>
                    Yes, discard session
                  </Button>
                  <Button variant="secondary" disabled={busy} onClick={() => setConfirmDiscard(false)}>
                    Keep paused
                  </Button>
                </div>
              </div>
            )}
          </div>
        </section>
      ) : (
        <section className="ui-card student-section" aria-label="Choose mock exam">
          <h2 className="ui-heading">Exam format</h2>
          <RadioGroup
            options={PROFILE_IDS}
            value={profile}
            onChange={setProfile}
            className="onboard__choices"
            aria-label="Exam profile"
          >
            {({index, checked, optionProps}) => {
              const p = PROFILES[index];
              return (
                <button
                  key={p.id}
                  type="button"
                  {...optionProps}
                  className="onboard-card"
                  data-selected={checked ? 'true' : undefined}
                >
                  <span className="onboard-card__title">{p.title}</span>
                  <span className="onboard-card__meta">{p.meta}</span>
                </button>
              );
            }}
          </RadioGroup>
          <Button size="lg" className="student-cta" loading={busy} onClick={() => void start()}>
            Start timed mock
          </Button>
        </section>
      )}

      {recentList.length >= 2 ? (
        <MockScoreTrend mocks={recentList} showEmptyState={false} className="ui-card" />
      ) : null}

      {recentList.length > 0 ? (
        <section className="student-section" aria-label="Recent mocks">
          <h2 className="ui-heading">Recent mocks</h2>
          <ul className="student-list">
            {recentList.map((m) => (
              <li key={m.sessionId} className="student-row">
                <div className="student-row__main">
                  <span className="student-row__title">
                    {m.customBlock ? 'Custom block · ' : ''}
                    {m.profileId === 'ini-cet' ? 'INI-CET' : 'NEET-PG'} · {formatDay(m.submittedAt.slice(0, 10))}
                  </span>
                  <span className="ui-small student-muted ui-num">
                    {m.customBlock?.subjectSummary ? `${m.customBlock.subjectSummary} · ${m.totalItems} Q · ` : ''}
                    {m.correct} right, {m.wrong} wrong, {m.skipped} skipped
                  </span>
                </div>
                <span className="ui-num">
                  <strong>{fmtMarks(m.score)}</strong> / {fmtMarks(m.maxScore)}
                </span>
                <div className="mp-recent-actions">
                  <LinkButton href={`/mock/result/${m.sessionId}`} variant="secondary">
                    Score report
                  </LinkButton>
                  <LinkButton href={`/mock/review/${m.sessionId}`} variant="ghost">
                    Review
                  </LinkButton>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
