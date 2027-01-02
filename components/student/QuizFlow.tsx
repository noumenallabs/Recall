'use client';

import {useCallback, useEffect, useRef, useState, useTransition, type MouseEvent} from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {Button, LinkButton, buttonClassName} from '../ui/Button';
import type {Confidence} from '../ui/ConfidenceStrip';
import {useAnnouncer} from '../ui/LiveRegion';
import type {
  BankDifficulty,
  BankSource,
  DiagnosticSummary,
  Graded,
  PagedQuizItem,
  QuizItem,
} from '../../lib/traps';
import {
  PAGE_FETCH_SIZE,
  buildRunUrl,
  formatCursor,
  parseCursor,
  remainingAfterCurrent,
  shouldLoadAhead,
  type SetSize,
} from '../../lib/paged-run';
import {
  resolveIntervalPreview,
  shouldFetchIntervalPreview,
  type FetchedIntervalPreview,
} from '../../lib/interval-preview';
import {formatCountdownClock, shouldPersistCustomRunAfterAnswer} from '../../lib/custom-runs';
import {readOfflineSyncReceipt} from '../../lib/offline-queue';
import {clearOfflineDailyPack, pruneOfflineDailyPackItem, saveOfflineDailyPack} from '../../lib/offline-pack';
import {
  resolveBankSummaryNextBatch,
  resolveSessionExitHref,
  type SessionOrigin,
  type SessionSecondaryAction,
} from '../../lib/practice-session';
import {applyOptionElimination, applyOptionSelection} from '../../lib/question-tools';
import {clampElapsedMs, createActiveQuestionTimer, getTargetSeconds, type ActiveQuestionTimer} from '../../lib/pacing';
import {newRequestKey, type StudentActions} from './actions';
import {useStudentActions} from './actions-context';
import {customRunHref} from '../../lib/custom-runs';
import {useReviewShortcuts} from './useReviewShortcuts';
import {report as reportPerf} from '../../lib/perf-client';
import {FocusHeader, type FocusSegmentState} from './FocusHeader';
import {
  computeSegmentStates,
  countDoneItems,
  getDisabledSegmentIndices,
  getFirstUnansweredIndex,
  getItemNavState,
  getNextNavigableIndex,
  getPrevNavigableIndex,
  isItemNavigable,
  markAnswered,
  markDeferred,
  markQueuedOffline,
  pruneSettledNavState,
  undoAnswered,
  undoDeferred as undoDeferredNavState,
  type QuizNavMap,
} from '../../lib/quiz-navigation';
import {LazyPanelBoundary, preloadWhenOnline} from './LazyPanelBoundary';
import {ReviewProvenance} from './ReviewProvenance';
import {GuestSaveSummaryStrip} from './GuestSavePrompt';
import {MissPicker, PracticeSessionShell, PracticeSessionSummary} from './PracticeSessionShell';
import {SessionActionBanner, type SessionActionBannerData} from './SessionActionBanner';
import {
  deferPracticeItem,
  usePracticeSession,
  type DeferActionKind,
  type SyncedAnswerSummary,
  type SyncedVersionNotice,
} from './usePracticeSession';

const loadReconnectSyncSummary = () =>
  import('./ReconnectSyncSummary').then((mod) => mod.ReconnectSyncSummary);

const loadAnswerStrip = () =>
  import('./charts/AnswerStrip').then((mod) => mod.AnswerStrip);

const loadPairedRecall = () =>
  import('./PairedRecall').then((mod) => mod.PairedRecall);

const loadExaminerScoreMark = () =>
  import('../svg/ExaminerScoreMark').then((mod) => mod.ExaminerScoreMark);

const loadFirstQuestionNote = () =>
  import('./FirstQuestionNote').then((mod) => mod.FirstQuestionNote);

const ReconnectSyncSummary = dynamic(loadReconnectSyncSummary, {ssr: false});
const AnswerStrip = dynamic(loadAnswerStrip, {ssr: false});
const PairedRecall = dynamic(loadPairedRecall, {ssr: false});
const ExaminerScoreMark = dynamic(loadExaminerScoreMark, {ssr: false});
const FirstQuestionNote = dynamic(loadFirstQuestionNote, {ssr: false});

export {MissPicker};
export type {SessionOrigin, SessionSecondaryAction};

type QuizMode = 'daily' | 'diagnostic' | 'recheck' | 'blind' | 'bank';
type Answer = {title: string; correct: boolean; sure: boolean};
type DraftSnapshot = {
  selected: number[];
  eliminated: number[];
  confidence: Confidence | null;
};

export type BankContext = {
  filter: 'unseen' | 'wrong' | 'all';
  left: number | null;
  scopeName: string;
  backHref: string;
  backLabel: string;
  nextConcept: {title: string; href: string} | null;
  againHref: string | null;
};

export type PagedRunConfig = {
  /** Server-backed custom run ID when launched from SetBuilder or Recent custom sets. */
  runId?: string;
  /** True when the run originated from a custom set (?custom=1) rather than a subject or concept link. */
  isCustom?: boolean;
  seed: string;
  initialResumeCursor: string | null;
  /** Questions this run had already moved past when the page loaded (from server run or URL). */
  initialPassed?: number;
  /** Correct answers already recorded in this server-backed custom run. */
  initialCorrect?: number;
  initialItems: PagedQuizItem[];
  initialRemainingFromPosition: number;
  initialNextCursor: string | null;
  initialHasMore: boolean;
  /** Questions in scope held back by an unfinished baseline or recheck (only reported when the run is empty). */
  heldInScope?: number;
  checkpointSize: SetSize;
  /** Optional fixed block size for Timed Tutor runs (10..200). */
  blockSize?: number | null;
  /** Optional time budget in minutes for Timed Tutor runs (5..240). */
  durationMinutes?: number | null;
  /** Remaining block countdown in milliseconds when loading/resuming a Timed Tutor run. */
  initialRemainingMs?: number | null;
  scope: {
    subjects: string[] | null;
    concept: string | null;
    sources: BankSource[];
    difficulty: BankDifficulty;
    savedTags?: string[] | null;
  };
  scopeName: string;
  filter: 'unseen' | 'wrong' | 'all';
  backHref: string;
  backLabel: string;
  nextConcept: {title: string; href: string} | null;
  againHref: string | null;
};

const EXTRA_LABEL = 'Extra practice';
const LABEL: Record<QuizMode, string> = {
  daily: 'Today’s paper',
  diagnostic: 'Baseline check',
  recheck: 'Day-30 recheck',
  blind: 'Sure but wrong',
  bank: 'All questions',
};
const ANSWER_MODE = {
  daily: 'daily',
  diagnostic: 'diagnostic',
  recheck: 'recheck',
  blind: 'practice',
  bank: 'practice',
} as const;

function currentProfileScope(): string {
  if (typeof window === 'undefined') return 'default';
  try {
    return window.localStorage.getItem('recall.profile') || 'default';
  } catch {
    return 'default';
  }
}

const DRAFT_STORAGE_KEY = 'recall.answerDraft';
type AnswerDraft = {key: string; selected: number[]; eliminated: number[]; confidence: Confidence | null};

function readAnswerDraft(key: string, optionCount: number): AnswerDraft | null {
  try {
    const draft = JSON.parse(window.sessionStorage.getItem(DRAFT_STORAGE_KEY) ?? 'null') as AnswerDraft | null;
    if (!draft || draft.key !== key) return null;
    const valid = (list: unknown): list is number[] =>
      Array.isArray(list) && list.every((i) => Number.isInteger(i) && i >= 0 && i < optionCount);
    if (!valid(draft.selected) || !valid(draft.eliminated)) return null;
    const confidence = draft.confidence === 'sure' || draft.confidence === 'unsure' || draft.confidence === 'guess' ? draft.confidence : null;
    return {key, selected: draft.selected, eliminated: draft.eliminated, confidence};
  } catch {
    return null;
  }
}

function writeAnswerDraft(draft: AnswerDraft | null): void {
  try {
    if (draft) window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    else window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Storage can be blocked; the choice then lasts only as long as the page.
  }
}

export function QuizFlow({
  mode,
  items: initialItems,
  answeredBefore: initialAnsweredBefore = 0,
  preview = false,
  title,
  nextHref,
  backHref,
  origin,
  secondaryAction,
  bank,
  pagedRun,
  extra = false,
  showFirstNote = false,
  exam = 'neetpg',
  guestMode,
  allowSignIn,
  isAnonymous = false,
  canUpgradeEmail = false,
  fromOfflineCache = false,
}: {
  mode: QuizMode;
  items: QuizItem[];
  answeredBefore?: number;
  preview?: boolean;
  title?: string;
  nextHref?: string;
  backHref?: string;
  /** Explicit origin destination for targeted study sessions (close button + summary primary return). */
  origin?: SessionOrigin;
  /** Optional secondary completion action for targeted sessions (e.g. repeating a contrast pair test). */
  secondaryAction?: SessionSecondaryAction;
  bank?: BankContext;
  /** Paged bank run configuration (docs/QUESTION-SETS-PAGING.md). */
  pagedRun?: PagedRunConfig;
  /** Daily mode only: an explicit extra set after today's paper is done. */
  extra?: boolean;
  /** Baseline check only: shows a one-time margin note on the first question when onboarding is enabled. */
  showFirstNote?: boolean;
  exam?: 'neetpg' | 'inicet';
  /** Whether guest mode is active on this deployment (enables one-tap session renewal). */
  guestMode?: boolean;
  /** Whether email invite sign-in (SMTP) is configured on this deployment. */
  allowSignIn?: boolean;
  /** Whether the current student is an anonymous guest. */
  isAnonymous?: boolean;
  /** Whether this guest can link an email address via SMTP verification code. */
  canUpgradeEmail?: boolean;
  /** True when mounted from the cached offline daily pack shell. */
  fromOfflineCache?: boolean;
}) {
  const {announcePolite} = useAnnouncer();
  const router = useRouter();
  const {actions: act} = useStudentActions();
  const [items, setItems] = useState<QuizItem[]>(() => (pagedRun ? pagedRun.initialItems : initialItems));
  const [answeredBefore, setAnsweredBefore] = useState(initialAnsweredBefore);
  const [index, setIndex] = useState(0);
  const [furthestIndex, setFurthestIndex] = useState(0);
  const [stretchStartIndex, setStretchStartIndex] = useState(0);
  const [navMap, setNavMap] = useState<QuizNavMap<Graded>>({});
  const [latestAnsweredItemId, setLatestAnsweredItemId] = useState<string | null>(null);
  const draftsRef = useRef<Record<string, DraftSnapshot>>({});
  // Think-time already spent per question, so going back resumes the clock instead of restarting it.
  const elapsedByItemRef = useRef<Record<string, number | null>>({});
  const [selected, setSelected] = useState<number[]>([]);
  const [eliminated, setEliminated] = useState<number[]>([]);
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [reveal, setReveal] = useState<Graded | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [stretchAnswers, setStretchAnswers] = useState<Answer[]>([]);
  const timedTutorBlockSize =
    pagedRun && typeof pagedRun.blockSize === 'number' && pagedRun.blockSize > 0
      ? pagedRun.blockSize
      : null;
  const timedTutorDurationMin =
    pagedRun && typeof pagedRun.durationMinutes === 'number' && pagedRun.durationMinutes > 0
      ? pagedRun.durationMinutes
      : null;
  const isTimedTutor = timedTutorBlockSize !== null && timedTutorDurationMin !== null;
  const initialBlockMs = isTimedTutor
    ? Math.max(0, pagedRun?.initialRemainingMs ?? timedTutorDurationMin * 60_000)
    : null;
  const [blockRemainingMs, setBlockRemainingMs] = useState<number | null>(initialBlockMs);
  const blockRemainingMsRef = useRef<number | null>(initialBlockMs);
  const [timedOut, setTimedOut] = useState<boolean>(() => isTimedTutor && (initialBlockMs ?? 0) <= 0);
  const [runAnswered, setRunAnswered] = useState(() => pagedRun?.initialPassed ?? 0);
  const [runOffset] = useState(() => pagedRun?.initialPassed ?? 0);
  const [checkpointOpen, setCheckpointOpen] = useState(false);
  const [finished, setFinished] = useState(() => {
    if (pagedRun) {
      if (pagedRun.initialItems.length === 0) return true;
      if (isTimedTutor && ((initialBlockMs ?? 0) <= 0 || (pagedRun.initialPassed ?? 0) >= timedTutorBlockSize)) {
        return true;
      }
      return false;
    }
    return initialItems.length === 0;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skippable, setSkippable] = useState(false);
  const [fetchedIntervalPreview, setFetchedIntervalPreview] = useState<FetchedIntervalPreview | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [actionBusy, setActionBusy] = useState<'undo' | 'bury' | 'suspend' | null>(null);
  const [actionBanner, setActionBanner] = useState<SessionActionBannerData | null>(null);
  const [deferredCard, setDeferredCard] = useState<{
    kind: 'skipped' | 'paused';
    item: QuizItem;
    index: number;
    selected: number[];
    eliminated: number[];
    confidence: Confidence | null;
    reveal: Graded | null;
    prevResumeCursor: string | null;
  } | null>(null);
  const [previewReload, setPreviewReload] = useState(0);
  const [exitNotice, setExitNotice] = useState<string | null>(null);
  const [finishingSet, setFinishingSet] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const warm = () => {
      preloadWhenOnline(loadExaminerScoreMark);
      preloadWhenOnline(loadAnswerStrip);
      if (mode === 'recheck') preloadWhenOnline(loadPairedRecall);
    };

    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warm, {timeout: 3000});
      return () => window.cancelIdleCallback?.(id);
    }

    const timer = window.setTimeout(warm, 1500);
    return () => window.clearTimeout(timer);
  }, [mode]);

  // Paged run state: fetch cursor stays in memory only; resume cursor goes in the URL and server run.
  const [hasMore, setHasMore] = useState<boolean>(() => Boolean(pagedRun?.initialHasMore));
  const [remainingAfterLoaded, setRemainingAfterLoaded] = useState<number>(() =>
    pagedRun ? Math.max(0, pagedRun.initialRemainingFromPosition - pagedRun.initialItems.length) : 0,
  );
  const [fetchingMore, setFetchingMore] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const fetchCursorRef = useRef<string | null>(pagedRun?.initialNextCursor ?? null);
  const resumeCursorRef = useRef<string | null>(pagedRun?.initialResumeCursor ?? null);
  const fetchingRef = useRef(false);
  const runAnsweredRef = useRef<number>(pagedRun?.initialPassed ?? 0);
  const runCorrectRef = useRef<number>(pagedRun?.initialCorrect ?? 0);
  const lastAnswerCorrectRef = useRef<boolean>(false);
  const pendingRunUpdateRef = useRef<Promise<unknown> | null>(null);
  const runCompletedRef = useRef<boolean>(false);

  const persistCustomRun = useCallback(
    (opts: {
      cursor: string | null;
      answered: number;
      correct: number;
      status?: 'active' | 'completed';
      remainingMs?: number | null;
    }) => {
      if (!pagedRun?.runId || preview) return Promise.resolve();
      const parsed = parseCursor(opts.cursor);
      if (opts.status === 'completed') runCompletedRef.current = true;
      const nextRemainingMs =
        opts.remainingMs !== undefined
          ? opts.remainingMs
          : isTimedTutor
            ? Math.max(0, blockRemainingMsRef.current ?? 0)
            : null;
      const promise = act
        .updateCustomRunAction({
          runId: pagedRun.runId,
          resumeHash: parsed?.hash ?? null,
          resumeItemId: parsed?.id ?? null,
          answeredCount: opts.answered,
          correctCount: opts.correct,
          status: opts.status ?? null,
          remainingMs: nextRemainingMs,
        })
        .catch(() => undefined);
      pendingRunUpdateRef.current = promise;
      return promise;
    },
    [act, isTimedTutor, pagedRun?.runId, preview],
  );

  const handleCustomExit = useCallback(
    (e: MouseEvent<HTMLAnchorElement>) => {
      if (!pagedRun?.runId || finished || preview) return;
      e.preventDefault();
      setExitNotice('Progress saved — resume anytime from Questions.');
      const pending = isTimedTutor
        ? persistCustomRun({
            cursor: resumeCursorRef.current,
            answered: runAnsweredRef.current,
            correct: runCorrectRef.current,
            remainingMs: Math.max(0, blockRemainingMsRef.current ?? 0),
          })
        : pendingRunUpdateRef.current;
      void Promise.all([
        pending ? Promise.race([pending, new Promise((resolve) => setTimeout(resolve, 400))]) : Promise.resolve(),
        new Promise((resolve) => setTimeout(resolve, 250)),
      ]).then(() => {
        router.push(pagedRun.backHref);
      });
    },
    [finished, isTimedTutor, pagedRun?.backHref, pagedRun?.runId, persistCustomRun, preview, router],
  );

  const requestKey = useRef<string | null>(null);
  const queuedForCheckRef = useRef(false);
  const sending = useRef(false);
  const stem = useRef<HTMLHeadingElement>(null);
  const focusNewQuestion = useRef(false);
  const checkStartedAt = useRef<number | null>(null);
  const questionTimerRef = useRef<ActiveQuestionTimer | null>(null);
  const questionElapsedMsRef = useRef(0);
  const [revealedElapsedMs, setRevealedElapsedMs] = useState<number | null>(null);
  const [timerResetCount, setTimerResetCount] = useState(0);
  const currentNavStatus = getItemNavState(navMap, items[index]?.itemId).status;
  const questionActive = !finished && !checkpointOpen && !reveal && currentNavStatus !== 'queued_offline' && Boolean(items[index]);

  const getQuestionTimer = useCallback((): ActiveQuestionTimer => {
    if (!questionTimerRef.current) {
      questionTimerRef.current = createActiveQuestionTimer();
    }
    return questionTimerRef.current;
  }, []);

  const readElapsedMs = useCallback(
    () => clampElapsedMs(questionElapsedMsRef.current + getQuestionTimer().peek()) ?? 0,
    [getQuestionTimer],
  );
  const [diagnostic, setDiagnostic] = useState<DiagnosticSummary | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [summaryRetry, setSummaryRetry] = useState(0);
  const diagnosticMode = mode === 'diagnostic' || mode === 'recheck';
  const isDailyPackSession = !preview && mode === 'daily' && !extra && !title && !pagedRun;
  const total = answeredBefore + items.length;
  const currentItem = items[index];
  const intervalPreview = resolveIntervalPreview(
    currentItem,
    {preview, finished, checkpointOpen},
    fetchedIntervalPreview,
  );

  // Put the run seed into the URL on mount (preserving any existing `at` resume position).
  const pagedSeed = pagedRun?.seed ?? null;
  useEffect(() => {
    if (!pagedSeed || typeof window === 'undefined') return;
    const nextUrl = buildRunUrl(window.location.href, pagedSeed, resumeCursorRef.current, runOffset);
    if (nextUrl !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [pagedSeed, runOffset]);

  // Background load-ahead for paged runs (pages of 10, fetched in memory without touching URL `at`).
  const loadNextPage = useCallback(async () => {
    if (!pagedRun || fetchingRef.current || !hasMore) return;
    const parsed = parseCursor(fetchCursorRef.current);
    if (!parsed) {
      setHasMore(false);
      setRemainingAfterLoaded(0);
      return;
    }
    fetchingRef.current = true;
    setFetchingMore(true);
    setFetchError(null);
    try {
      const r = await act.bankPageAction({
        subjects: pagedRun.scope.subjects,
        concept: pagedRun.scope.concept,
        sources: pagedRun.scope.sources,
        difficulty: pagedRun.scope.difficulty,
        savedTags: pagedRun.scope.savedTags ?? null,
        seed: pagedRun.seed,
        afterHash: parsed.hash,
        afterId: parsed.id,
        limit: PAGE_FETCH_SIZE,
      });
      if (!r.ok) {
        setFetchError(r.message);
        return;
      }
      const page = r.data;
      if (page.items.length > 0) {
        setItems((prev) => {
          const seen = new Set(prev.map((q) => q.itemId));
          const fresh = page.items.filter((q) => !seen.has(q.itemId));
          return fresh.length > 0 ? [...prev, ...fresh] : prev;
        });
        fetchCursorRef.current = page.nextCursor;
        setHasMore(page.hasMore);
        setRemainingAfterLoaded(Math.max(0, page.remainingFromPosition - page.items.length));
      } else {
        setHasMore(false);
        setRemainingAfterLoaded(0);
      }
    } catch {
      setFetchError('Could not load the next questions. Check your connection and try again.');
    } finally {
      fetchingRef.current = false;
      setFetchingMore(false);
    }
  }, [act, hasMore, pagedRun]);

  useEffect(() => {
    if (!pagedRun || finished) return;
    if (shouldLoadAhead(items.length, index, hasMore, fetchingMore)) {
      void loadNextPage();
    }
  }, [fetchingMore, finished, hasMore, index, items.length, loadNextPage, pagedRun]);

  // If the student was waiting for a page and the pool turned out to be empty,
  // or if an active custom run mounted with an already-empty pool, close the run cleanly.
  useEffect(() => {
    if (pagedRun && !checkpointOpen && !hasMore && !fetchingMore && index >= items.length) {
      if (pagedRun.runId && !runCompletedRef.current) {
        void persistCustomRun({
          cursor: resumeCursorRef.current,
          answered: runAnsweredRef.current,
          correct: runCorrectRef.current,
          status: 'completed',
        });
      }
      if (!finished) {
        setFinished(true);
      }
    }
  }, [checkpointOpen, fetchingMore, finished, hasMore, index, items.length, pagedRun, persistCustomRun]);

  // Timed Tutor block countdown: ticks down 1s at a time while mounted and opens time-up summary at 0.
  useEffect(() => {
    if (!isTimedTutor || finished || timedOut) return;
    let lastTick = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      const delta = Math.max(0, now - lastTick);
      lastTick = now;
      const current = blockRemainingMsRef.current ?? 0;
      const next = Math.max(0, current - delta);
      blockRemainingMsRef.current = next;
      setBlockRemainingMs(next);
      if (next <= 0) {
        window.clearInterval(id);
        setTimedOut(true);
        if (pagedRun?.runId && !runCompletedRef.current) {
          void persistCustomRun({
            cursor: resumeCursorRef.current,
            answered: runAnsweredRef.current,
            correct: runCorrectRef.current,
            status: 'completed',
            remainingMs: 0,
          });
        }
        setFinished(true);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [finished, isTimedTutor, pagedRun?.runId, persistCustomRun, timedOut]);

  // Cache Today's paper (stems, options, itemIds, versionIds — never keys/rationales) in IndexedDB when loaded online.
  useEffect(() => {
    if (!isDailyPackSession || fromOfflineCache || initialItems.length === 0) return;
    if (typeof window === 'undefined') return;
    const scope = currentProfileScope();
    void saveOfflineDailyPack(
      {items: initialItems, answeredBefore: initialAnsweredBefore},
      {scopeKey: scope},
    );
  }, [fromOfflineCache, initialAnsweredBefore, initialItems, isDailyPackSession]);

  // Fetch interval preview only as a rolling-deploy fallback when the RPC omitted intervalPreview
  useEffect(() => {
    if (!shouldFetchIntervalPreview(currentItem, {preview, finished, checkpointOpen}) || !currentItem) {
      return;
    }
    let alive = true;
    const itemId = currentItem.itemId;
    void act.previewIntervalsAction(itemId).then((r) => {
      if (alive && r.ok && r.data) {
        setFetchedIntervalPreview({
          itemId,
          preview: {
            sure: r.data.sure,
            unsure: r.data.unsure,
            guess: r.data.guess,
            wrong: r.data.wrong,
            sameDay: r.data.sameDay,
          },
        });
      }
    });
    return () => { alive = false; };
  }, [act, checkpointOpen, currentItem, finished, preview, previewReload]);

  // Restore a question's think-time (zero when it is new) whenever a different one is displayed.
  useEffect(() => {
    const spentMs = currentItem ? (elapsedByItemRef.current[currentItem.itemId] ?? null) : null;
    const lockedQueued = currentItem ? getItemNavState(navMap, currentItem.itemId).status === 'queued_offline' : false;
    questionElapsedMsRef.current = spentMs ?? 0;
    setRevealedElapsedMs(reveal || lockedQueued ? spentMs : null);
    const activeNow = !finished && !checkpointOpen && !reveal && !lockedQueued && Boolean(currentItem);
    const visible = typeof document === 'undefined' || document.visibilityState !== 'hidden';
    getQuestionTimer().reset(activeNow && visible);
    return () => {
      questionTimerRef.current?.pause();
    };
  }, [checkpointOpen, currentItem?.itemId, finished, getQuestionTimer, index]);

  // Pause question think-time when the tab is hidden or once the answer is revealed.
  useEffect(() => {
    if (!questionActive) {
      questionElapsedMsRef.current += getQuestionTimer().pause();
      return;
    }
    if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
      getQuestionTimer().start();
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        questionElapsedMsRef.current += getQuestionTimer().pause();
      } else {
        getQuestionTimer().start();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [getQuestionTimer, questionActive]);

  useEffect(() => {
    if (!focusNewQuestion.current || checkpointOpen) return;
    focusNewQuestion.current = false;
    stem.current?.focus();
  }, [checkpointOpen, index]);

  useEffect(() => {
    if (!finished || !diagnosticMode || preview) return;
    let current = true;
    void act.diagnosticSummaryAction(mode === 'recheck' ? 'recheck' : 'baseline').then((r) => {
      if (!current) return;
      if (r.ok) setDiagnostic(r.data);
      else setSummaryError(r.message);
    });
    return () => {
      current = false;
    };
  }, [act, diagnosticMode, finished, mode, preview, summaryRetry]);

  const onRevealPainted = useCallback(() => {
    const start = checkStartedAt.current;
    if (start !== null) {
      performance.measure('recall:check-to-verdict', {start, end: performance.now()});
    }
  }, []);

  const allowDeferAndUndo = !diagnosticMode;
  const itemIds = items.map((q) => q.itemId);
  const minNavigableIndex = pagedRun ? stretchStartIndex : 0;
  const prevTargetIndex = getPrevNavigableIndex(itemIds, navMap, index, minNavigableIndex);
  const canPrev = prevTargetIndex !== null && !busy && !actionBusy;
  const canUndoCurrent = allowDeferAndUndo && Boolean(reveal) && canUndo && currentItem?.itemId === latestAnsweredItemId;

  function saveCurrentDraft() {
    if (currentItem && !reveal && !session.deferredLocal) {
      draftsRef.current[currentItem.itemId] = {
        selected: [...selected],
        eliminated: [...eliminated],
        confidence,
      };
      elapsedByItemRef.current[currentItem.itemId] = clampElapsedMs(
        questionElapsedMsRef.current + getQuestionTimer().peek(),
      );
    }
  }

  function restoreItemState(targetItem: QuizItem | undefined, effectiveNavMap: Readonly<QuizNavMap<Graded>>) {
    const entry = getItemNavState(effectiveNavMap, targetItem?.itemId);
    const locked = entry.status === 'answered' || entry.status === 'queued_offline';
    const targetSpentMs = targetItem ? (elapsedByItemRef.current[targetItem.itemId] ?? null) : null;
    questionElapsedMsRef.current = targetSpentMs ?? 0;
    setRevealedElapsedMs(locked ? targetSpentMs : null);
    getQuestionTimer().reset(!locked && (typeof document === 'undefined' || document.visibilityState !== 'hidden'));
    if (entry.status === 'answered') {
      setSelected([...entry.selected]);
      setEliminated([...entry.eliminated]);
      setConfidence(entry.confidence);
      setReveal(entry.reveal);
      session.setSyncState('saved');
    } else if (entry.status === 'queued_offline') {
      setSelected([...entry.selected]);
      setEliminated([...entry.eliminated]);
      setConfidence(entry.confidence);
      setReveal(null);
      session.restoreQueuedLocal();
    } else {
      const draft = targetItem ? draftsRef.current[targetItem.itemId] : undefined;
      setSelected(draft ? [...draft.selected] : []);
      setEliminated(draft ? [...draft.eliminated] : []);
      setConfidence(draft ? draft.confidence : null);
      setReveal(null);
    }
  }

  function goToIndex(targetIndex: number) {
    if (
      targetIndex === index ||
      sending.current ||
      actionBusy ||
      !isItemNavigable(itemIds, navMap, targetIndex, minNavigableIndex, furthestIndex)
    ) {
      return;
    }
    const targetItem = items[targetIndex];
    if (!targetItem) return;

    saveCurrentDraft();

    requestKey.current = null;
    setError(null);
    setSkippable(false);
    if (!deferredCard) {
      setActionBanner(null);
    }
    session.resetForNextQuestion();

    restoreItemState(targetItem, navMap);

    focusNewQuestion.current = true;
    setIndex(targetIndex);
  }

  async function undo() {
    if (!canUndoCurrent || !currentItem || sending.current || actionBusy) return;
    sending.current = true;
    setActionBusy('undo');
    setError(null);
    setActionBanner(null);
    setDeferredCard(null);
    try {
      const r = await act.undoLastAttemptAction({itemId: currentItem.itemId, mode: ANSWER_MODE[mode]});
      if (!r.ok) {
        setError(r.message);
        return;
      }
      requestKey.current = null;
      delete elapsedByItemRef.current[currentItem.itemId];
      questionElapsedMsRef.current = 0;
      setRevealedElapsedMs(null);
      getQuestionTimer().reset(typeof document === 'undefined' || document.visibilityState !== 'hidden');
      setTimerResetCount((n) => n + 1);
      setReveal(null);
      setCanUndo(false);
      setLatestAnsweredItemId(null);
      setNavMap((prev) => undoAnswered(prev, currentItem.itemId));
      session.clearCardDrafts(currentItem.itemId);
      session.resetForNextQuestion();
      setAnswers((list) => list.slice(0, -1));
      if (pagedRun) {
        setStretchAnswers((list) => list.slice(0, -1));
        runAnsweredRef.current = Math.max(0, runAnsweredRef.current - 1);
        if (lastAnswerCorrectRef.current) {
          runCorrectRef.current = Math.max(0, runCorrectRef.current - 1);
        }
        lastAnswerCorrectRef.current = false;
        setRunAnswered(runAnsweredRef.current);
        if (pagedRun.runId) {
          void persistCustomRun({
            cursor: resumeCursorRef.current,
            answered: runAnsweredRef.current,
            correct: runCorrectRef.current,
          });
        }
      }
      setPreviewReload((n) => n + 1);
      const msg = 'Last answer undone. Choose again.';
      setActionBanner({kind: 'notice', message: msg});
      announcePolite(msg);
    } finally {
      sending.current = false;
      setActionBusy(null);
    }
  }

  async function undoDeferred() {
    if (!allowDeferAndUndo || !deferredCard || sending.current || actionBusy) return;
    sending.current = true;
    setActionBusy('undo');
    setError(null);
    try {
      const r = deferredCard.kind === 'paused'
        ? await act.unsuspendItemAction(deferredCard.item.itemId)
        : await act.unburyItemAction(deferredCard.item.itemId);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      if (!finished) {
        saveCurrentDraft();
      }
      const nextNavMap = undoDeferredNavState(navMap, deferredCard.item.itemId);
      const restoredEntry = getItemNavState(nextNavMap, deferredCard.item.itemId);
      setNavMap(nextNavMap);
      requestKey.current = null;
      setFinished(false);
      setCheckpointOpen(false);
      setSkippable(false);
      session.resetForNextQuestion();
      const restoredSpentMs = elapsedByItemRef.current[deferredCard.item.itemId] ?? null;
      questionElapsedMsRef.current = restoredSpentMs ?? 0;
      setRevealedElapsedMs(deferredCard.reveal ? restoredSpentMs : null);
      getQuestionTimer().reset(!deferredCard.reveal && (typeof document === 'undefined' || document.visibilityState !== 'hidden'));
      setIndex(deferredCard.index);
      setSelected([...deferredCard.selected]);
      setEliminated([...deferredCard.eliminated]);
      setConfidence(deferredCard.confidence);
      setReveal(deferredCard.reveal);
      if (deferredCard.reveal) {
        session.setSyncState('saved');
      } else if (restoredEntry.status === 'queued_offline') {
        session.restoreQueuedLocal();
      }
      setCanUndo(Boolean(deferredCard.reveal));
      setLatestAnsweredItemId(deferredCard.reveal ? deferredCard.item.itemId : null);
      if (pagedRun && typeof window !== 'undefined') {
        resumeCursorRef.current = deferredCard.prevResumeCursor;
        window.history.replaceState(
          null,
          '',
          buildRunUrl(window.location.href, pagedRun.seed, deferredCard.prevResumeCursor, runOffset + deferredCard.index),
        );
      }
      focusNewQuestion.current = true;
      if (pagedRun?.runId) {
        void persistCustomRun({
          cursor: deferredCard.prevResumeCursor,
          answered: runAnsweredRef.current,
          correct: runCorrectRef.current,
        });
      }
      setDeferredCard(null);
      const msg = 'Card restored.';
      setActionBanner({kind: 'notice', message: msg});
      announcePolite(msg);
    } finally {
      sending.current = false;
      setActionBusy(null);
    }
  }

  async function defer(kind: DeferActionKind) {
    if (!allowDeferAndUndo || !currentItem) return;
    await deferPracticeItem({
      kind,
      itemId: currentItem.itemId,
      mode: ANSWER_MODE[mode],
      act,
      sending,
      actionBusy,
      setActionBusy,
      setError,
      announcePolite,
      onSuccess: ({action, bannerKind, banner}) => {
        const nextNavMap = markDeferred(navMap, currentItem.itemId, kind);
        setNavMap(nextNavMap);
        setDeferredCard({
          kind: bannerKind,
          item: currentItem,
          index,
          selected: [...selected],
          eliminated: [...eliminated],
          confidence,
          reveal,
          prevResumeCursor: resumeCursorRef.current,
        });
        advanceStep(action, banner, nextNavMap);
      },
    });
  }

  async function check(overrideConfidence?: Confidence) {
    const item = items[index];
    const effectiveConfidence = overrideConfidence ?? confidence;
    if (!item || selected.length === 0 || effectiveConfidence === null || skippable || session.deferredLocal || sending.current) return;
    sending.current = true;
    questionElapsedMsRef.current += getQuestionTimer().pause();
    const elapsedMs = clampElapsedMs(questionElapsedMsRef.current);
    const checkStart = performance.now();
    checkStartedAt.current = checkStart;
    setBusy(true);
    setError(null);
    requestKey.current ??= newRequestKey();
    const currentPaged = pagedRun?.runId ? (item as PagedQuizItem) : null;
    const nextCursor = currentPaged
      ? currentPaged.posHash
        ? formatCursor(currentPaged.posHash, currentPaged.itemId)
        : resumeCursorRef.current
      : null;
    const parsedCursor = nextCursor ? parseCursor(nextCursor) : null;
    const payload = {
      itemId: item.itemId,
      versionId: item.versionId,
      selectedIndices: selected,
      confidence: effectiveConfidence,
      mode: ANSWER_MODE[mode],
      requestKey: requestKey.current,
      elapsedMs,
      ...(pagedRun?.runId && !preview
        ? {
            customRun: {
              runId: pagedRun.runId,
              resumeHash: parsedCursor?.hash ?? null,
              resumeItemId: parsedCursor?.id ?? null,
            },
          }
        : {}),
    };

    const r = await act.answerAction(payload);
    sending.current = false;
    setBusy(false);
    reportPerf('answer', location.pathname, performance.now() - checkStart);
    queuedForCheckRef.current = false;
    if (!session.applyAnswerResult(payload, r, {setError, setSkippable}) || !r.ok) {
      if (queuedForCheckRef.current) {
        queuedForCheckRef.current = false;
        setNavMap((prev) =>
          markQueuedOffline(prev, item.itemId, {
            selected,
            eliminated,
            confidence: effectiveConfidence,
          }),
        );
        delete draftsRef.current[item.itemId];
        elapsedByItemRef.current[item.itemId] = elapsedMs;
      }
      return;
    }
    requestKey.current = null;
    setRevealedElapsedMs(elapsedMs);
    setNavMap((prev) =>
      markAnswered(prev, item.itemId, {
        selected,
        eliminated,
        confidence: effectiveConfidence,
        reveal: r.data,
      }),
    );
    delete draftsRef.current[item.itemId];
    elapsedByItemRef.current[item.itemId] = elapsedMs;
    setLatestAnsweredItemId(item.itemId);
    setReveal(r.data);
    setCanUndo(allowDeferAndUndo);
    if (!deferredCard) {
      setActionBanner(null);
    }
    const ans: Answer = {title: item.title, correct: r.data.correct, sure: effectiveConfidence === 'sure'};
    setAnswers((list) => [...list, ans]);
    if (pagedRun) {
      setStretchAnswers((list) => [...list, ans]);
      runAnsweredRef.current += 1;
      if (r.data.correct) runCorrectRef.current += 1;
      lastAnswerCorrectRef.current = r.data.correct;
      setRunAnswered(runAnsweredRef.current);
      if (shouldPersistCustomRunAfterAnswer(pagedRun.runId, r.data.customRunUpdated) || (isTimedTutor && pagedRun.runId)) {
        void persistCustomRun({
          cursor: nextCursor,
          answered: runAnsweredRef.current,
          correct: runCorrectRef.current,
          ...(isTimedTutor ? {remainingMs: Math.max(0, blockRemainingMsRef.current ?? 0)} : {}),
        });
      }
    }
  }

  function advanceStep(
    reason?: 'bury' | 'suspend',
    preservedBanner?: SessionActionBannerData,
    navMapOverride?: Readonly<QuizNavMap<Graded>>,
  ) {
    const effectiveNavMap = navMapOverride ?? navMap;
    const nextVisitedIndex =
      index < furthestIndex ? getNextNavigableIndex(itemIds, effectiveNavMap, index, furthestIndex) : null;

    if (!reason && nextVisitedIndex !== null) {
      goToIndex(nextVisitedIndex);
      return;
    }

    const leavingItem = items[index];
    const wasAnsweredOnline = Boolean(reveal);
    const frontierNextIndex = Math.max(index, furthestIndex) + 1;
    const firstUnansweredIndex = !pagedRun
      ? getFirstUnansweredIndex(itemIds, effectiveNavMap, minNavigableIndex, index)
      : null;
    const willFinish =
      !pagedRun &&
      nextVisitedIndex === null &&
      frontierNextIndex >= items.length &&
      firstUnansweredIndex === null;
    if (isDailyPackSession && typeof window !== 'undefined') {
      const scope = currentProfileScope();
      if (willFinish) {
        void clearOfflineDailyPack({scopeKey: scope});
      } else if (leavingItem) {
        if (reason === 'bury' || reason === 'suspend') {
          void pruneOfflineDailyPackItem(leavingItem.itemId, {answered: false, scopeKey: scope});
        } else if (wasAnsweredOnline) {
          void pruneOfflineDailyPackItem(leavingItem.itemId, {answered: true, scopeKey: scope});
        }
      }
    }

    requestKey.current = null;
    setError(null);
    if (preservedBanner) {
      setActionBanner(preservedBanner);
    } else if (!deferredCard) {
      setActionBanner(null);
    }
    if (reason === 'bury' || reason === 'suspend') {
      setCanUndo(false);
      setLatestAnsweredItemId(null);
    }
    setSkippable(false);
    session.resetForNextQuestion();

    if (nextVisitedIndex !== null) {
      restoreItemState(items[nextVisitedIndex], effectiveNavMap);
      focusNewQuestion.current = true;
      setIndex(nextVisitedIndex);
      return;
    }

    if (pagedRun) {
      const wasRevealed = Boolean(reveal);
      const currentPaged = items[index] as PagedQuizItem | undefined;
      if (currentPaged?.posHash && typeof window !== 'undefined') {
        const cursor = formatCursor(currentPaged.posHash, currentPaged.itemId);
        resumeCursorRef.current = cursor;
        window.history.replaceState(
          null,
          '',
          buildRunUrl(window.location.href, pagedRun.seed, cursor, runOffset + frontierNextIndex),
        );
      }
      const moreAhead = frontierNextIndex < items.length || hasMore;
      setSelected([]);
      setEliminated([]);
      setConfidence(null);
      questionElapsedMsRef.current = 0;
      getQuestionTimer().reset(moreAhead && (typeof document === 'undefined' || document.visibilityState !== 'hidden'));
      setRevealedElapsedMs(null);
      setReveal(null);

      const reachedTimedTutorCap = isTimedTutor && runAnsweredRef.current >= timedTutorBlockSize;
      if (!moreAhead || reachedTimedTutorCap) {
        if (pagedRun.runId && !runCompletedRef.current) {
          void persistCustomRun({
            cursor: resumeCursorRef.current,
            answered: runAnsweredRef.current,
            correct: runCorrectRef.current,
            status: 'completed',
            ...(isTimedTutor ? {remainingMs: Math.max(0, blockRemainingMsRef.current ?? 0)} : {}),
          });
        }
        setFinished(true);
        return;
      }

      if (pagedRun.runId && !wasRevealed) {
        void persistCustomRun({
          cursor: resumeCursorRef.current,
          answered: runAnsweredRef.current,
          correct: runCorrectRef.current,
        });
      }

      setIndex(frontierNextIndex);
      setFurthestIndex((prev) => Math.max(prev, frontierNextIndex));

      if (!isTimedTutor && stretchAnswers.length >= pagedRun.checkpointSize) {
        setCheckpointOpen(true);
        return;
      }

      focusNewQuestion.current = true;
      return;
    }

    if (frontierNextIndex < items.length) {
      const nextItem = items[frontierNextIndex];
      const nextSpentMs = nextItem ? (elapsedByItemRef.current[nextItem.itemId] ?? null) : null;
      questionElapsedMsRef.current = nextSpentMs ?? 0;
      getQuestionTimer().reset(typeof document === 'undefined' || document.visibilityState !== 'hidden');
      focusNewQuestion.current = true;
      setIndex(frontierNextIndex);
      setFurthestIndex((prev) => Math.max(prev, frontierNextIndex));
      setSelected([]);
      setEliminated([]);
      setConfidence(null);
      setRevealedElapsedMs(null);
      setReveal(null);
    } else if (firstUnansweredIndex !== null) {
      restoreItemState(items[firstUnansweredIndex], effectiveNavMap);
      focusNewQuestion.current = true;
      setIndex(firstUnansweredIndex);
    } else {
      setFinished(true);
    }
  }

  function advance() {
    advanceStep();
  }

  const clearRequestKeyOnQueued = useCallback(() => {
    // Clear requestKey only after the answer is safely queued so duplicate submissions stay idempotent.
    requestKey.current = null;
    queuedForCheckRef.current = true;
  }, []);

  /**
   * The page can load before answers saved offline reach the server, so the set may still hold
   * questions those answers settled. Take out the ones not reached yet; never ask them twice.
   * A set the student opened on purpose (a report, mock misses, a review queue) keeps its questions.
   */
  function dropSettledItems(itemIds: string[]) {
    if (pagedRun || finished || (mode !== 'diagnostic' && mode !== 'recheck' && (mode !== 'daily' || title))) return;
    const settled = new Set(itemIds);
    const currentHandled = Boolean(reveal) || session.deferredLocal || Boolean(sending.current);
    const keep = (item: QuizItem, i: number) => i < index || (i === index && currentHandled) || !settled.has(item.itemId);
    const next = items.filter(keep);
    const removed = items.length - next.length;
    if (removed === 0) return;
    if (isDailyPackSession) {
      const scope = currentProfileScope();
      for (const item of items) {
        if (settled.has(item.itemId)) void pruneOfflineDailyPackItem(item.itemId, {answered: true, scopeKey: scope});
      }
    }
    const currentRemoved = next[index]?.itemId !== items[index]?.itemId;
    const keptIds = new Set(next.map((item) => item.itemId));
    setNavMap((prev) => pruneSettledNavState(prev, keptIds));
    if (deferredCard) {
      const nextDeferredIndex = next.findIndex((entry) => entry.itemId === deferredCard.item.itemId);
      if (nextDeferredIndex === -1) {
        setDeferredCard(null);
        setActionBanner(null);
      } else if (nextDeferredIndex !== deferredCard.index) {
        setDeferredCard((prev) => (prev ? {...prev, index: nextDeferredIndex} : null));
      }
    }
    for (const id of Object.keys(draftsRef.current)) {
      if (!keptIds.has(id)) delete draftsRef.current[id];
    }
    setItems(next);
    setFurthestIndex((prev) => Math.min(prev, Math.max(0, next.length - 1)));
    setAnsweredBefore((n) => n + removed);
    if (!currentRemoved) return;
    requestKey.current = null;
    setSelected([]);
    setEliminated([]);
    setConfidence(null);
    setError(null);
    setSkippable(false);
    if (index >= next.length) setFinished(true);
  }

  // The app-wide sync can finish before this screen starts on a slow connection. The receipt then
  // holds what it settled since this page was requested. An open app can span days, and yesterday's
  // question may be due again, so only today's study day (India time) counts.
  const receiptChecked = useRef(false);
  useEffect(() => {
    if (receiptChecked.current || !isDailyPackSession || fromOfflineCache) return;
    receiptChecked.current = true;
    const studyDay = (at: number) => new Date(at).toLocaleDateString('en-CA', {timeZone: 'Asia/Kolkata'});
    const today = studyDay(Date.now());
    const settled = readOfflineSyncReceipt(window.localStorage, currentProfileScope())
      .syncedResults.filter((entry) => entry.syncedAt >= performance.timeOrigin && studyDay(entry.syncedAt) === today);
    if (settled.length > 0) dropSettledItems(settled.map((entry) => entry.itemId));
  });

  function selectOption(i: number) {
    if (!currentItem || reveal || sending.current) return;
    const next = applyOptionSelection(selected, eliminated, i, currentItem.selectionKind === 'multiple');
    setSelected(next.selected);
    setEliminated(next.eliminated);
  }

  function toggleEliminate(i: number) {
    if (!currentItem || reveal || sending.current) return;
    const next = applyOptionElimination(selected, eliminated, i);
    setSelected(next.selected);
    setEliminated(next.eliminated);
  }

  const session = usePracticeSession({
    act,
    preview,
    active: !finished && !checkpointOpen && Boolean(currentItem),
    itemId: currentItem?.itemId ?? null,
    versionId: currentItem?.versionId ?? null,
    initialHighlights: currentItem?.highlights,
    itemTitle: currentItem?.title,
    optionCount: currentItem?.options.length ?? 0,
    askConfidence: true,
    selectedCount: selected.length,
    revealed: Boolean(reveal),
    locked: Boolean(sending.current),
    onSelectOption: selectOption,
    onEliminateOption: toggleEliminate,
    onSelectConfidence: (value) => {
      if (!reveal && !sending.current) setConfidence(value);
    },
    onCheck: () => {
      void check();
    },
    onAdvance: () => advance(),
    disableIntervalPreviewFetch: true,
    disableShortcuts: true,
    onRevealPainted,
    guestMode,
    allowSignIn,
    deferOnNetworkError: true,
    onAnswerQueued: clearRequestKeyOnQueued,
    onQueuedAnswersSettled: dropSettledItems,
    pruneDailyPackOnQueue: isDailyPackSession,
    onRenewGuestStart: () => setError(null),
  });

  // Keep an unchecked choice through a reload (this tab only), while the question is unchanged.
  const draftKey = currentItem ? `${currentProfileScope()}:${ANSWER_MODE[mode]}:${currentItem.itemId}:${currentItem.versionId}` : null;
  const draftRestored = useRef(false);
  useEffect(() => {
    if (preview || !draftKey) return;
    if (!draftRestored.current) {
      draftRestored.current = true;
      const draft = readAnswerDraft(draftKey, currentItem?.options.length ?? 0);
      if (draft) {
        setSelected(draft.selected);
        setEliminated(draft.eliminated);
        setConfidence(draft.confidence);
        return;
      }
    }
    const empty = selected.length === 0 && eliminated.length === 0;
    writeAnswerDraft(reveal || session.deferredLocal || empty ? null : {key: draftKey, selected, eliminated, confidence});
  }, [confidence, currentItem?.options.length, draftKey, eliminated, preview, reveal, selected, session.deferredLocal]);

  const nextVisitedTarget = index < furthestIndex ? getNextNavigableIndex(itemIds, navMap, index, furthestIndex) : null;
  const remainingUnansweredIndex = !pagedRun ? getFirstUnansweredIndex(itemIds, navMap, minNavigableIndex, index) : null;
  const frontierHasMore = Math.max(index, furthestIndex) + 1 < items.length;
  const hasMoreAfterCurrent = pagedRun ? (frontierHasMore || hasMore) : (frontierHasMore || remainingUnansweredIndex !== null);
  const hittingTimedTutorEnd = Boolean(isTimedTutor && index >= furthestIndex && runAnswered >= timedTutorBlockSize);
  const hittingCheckpoint = Boolean(pagedRun && !isTimedTutor && index >= furthestIndex && stretchAnswers.length >= pagedRun.checkpointSize && hasMoreAfterCurrent);
  const nextExitsSession = nextVisitedTarget === null && (hittingTimedTutorEnd || hittingCheckpoint || !hasMoreAfterCurrent);

  useReviewShortcuts({
    enabled: !finished && !checkpointOpen && Boolean(currentItem),
    phase: reveal || session.deferredLocal ? 'reveal' : 'test',
    optionCount: currentItem?.options.length ?? 0,
    hasSelection: selected.length > 0,
    locked: Boolean(requestKey.current) || session.deferredLocal,
    canAskConfidence: true,
    canUndo: canUndoCurrent && !actionBusy,
    canBury: allowDeferAndUndo && !session.deferredLocal && !actionBusy,
    canSuspend: allowDeferAndUndo && !session.deferredLocal && !actionBusy,
    onSelectOption: (i) => {
      if (session.deferredLocal || requestKey.current) return;
      selectOption(i);
    },
    onEliminateOption: (i) => {
      if (session.deferredLocal || requestKey.current) return;
      toggleEliminate(i);
    },
    onSelectConfidence: (value) => {
      if (reveal || session.deferredLocal || requestKey.current) return;
      setConfidence(value);
    },
    onSubmit: () => { void check(); },
    onNext: () => {
      session.guardAction(
        {
          intent: nextExitsSession ? 'finish' : 'next',
          scope: nextExitsSession ? 'session' : 'card',
          allowKeepDraft: !nextExitsSession,
        },
        () => advance(),
      );
    },
    onPrev: () => {
      if (canPrev && prevTargetIndex !== null) {
        session.guardAction({intent: 'prev', scope: 'card', allowKeepDraft: true}, () => goToIndex(prevTargetIndex));
      }
    },
    onUndo: () => {
      session.guardAction({intent: 'undo', scope: 'card', allowKeepDraft: false}, () => { void undo(); });
    },
    onBury: () => {
      session.guardAction(
        {intent: 'bury', scope: nextExitsSession ? 'session' : 'card', allowKeepDraft: false},
        () => { void defer('bury'); },
      );
    },
    onSuspend: () => {
      session.guardAction(
        {intent: 'suspend', scope: nextExitsSession ? 'session' : 'card', allowKeepDraft: false},
        () => { void defer('suspend'); },
      );
    },
  });

  function keepGoing() {
    setStretchAnswers([]);
    setStretchStartIndex(index);
    setCheckpointOpen(false);
    focusNewQuestion.current = true;
  }

  async function finishCustomSet() {
    if (!pagedRun?.runId || finishingSet) return;
    setFinishingSet(true);
    await persistCustomRun({
      cursor: resumeCursorRef.current,
      answered: runAnsweredRef.current,
      correct: runCorrectRef.current,
      status: 'completed',
    });
    router.push(pagedRun.backHref);
  }

  // Paged run checkpoint summary (every N questions, while more remain)
  if (pagedRun && checkpointOpen) {
    const leftAtCheckpoint = Math.max(0, items.length - index) + Math.max(0, remainingAfterLoaded);
    return (
      <PagedCheckpointSummary
        answers={stretchAnswers}
        runAnswered={runAnswered}
        leftInScope={leftAtCheckpoint}
        scopeName={pagedRun.scopeName}
        backHref={pagedRun.backHref}
        onKeepGoing={keepGoing}
        onFinishSet={pagedRun.runId ? () => void finishCustomSet() : undefined}
        finishingSet={finishingSet}
        onExitClick={pagedRun.runId ? handleCustomExit : undefined}
        exitNotice={exitNotice}
      />
    );
  }

  if (finished) {
    if (diagnosticMode && !preview && !diagnostic) {
      return (
        <div className="student-stack focus-session">
          <FocusHeader label={extra ? EXTRA_LABEL : LABEL[mode]} mode={mode} />
          <h1 className="student-h1">Your check result</h1>
          <p role={summaryError ? 'alert' : 'status'}>{summaryError ?? 'Loading all saved answers…'}</p>
          {summaryError ? (
            <Button
              onClick={() => {
                setSummaryError(null);
                setSummaryRetry((n) => n + 1);
              }}
            >
              Try again
            </Button>
          ) : null}
        </div>
      );
    }
    if (pagedRun) {
      return (
        <BankSummary
          answers={stretchAnswers.length > 0 ? stretchAnswers : answers}
          runAnswered={runAnswered}
          runWrong={answers.filter((a) => !a.correct).length}
          heldInScope={answers.length === 0 ? (pagedRun.heldInScope ?? 0) : 0}
          nextHref={nextHref}
          backHref={pagedRun.backHref}
          bank={{
            filter: pagedRun.filter,
            left: 0,
            scopeName: pagedRun.scopeName,
            backHref: pagedRun.backHref,
            backLabel: pagedRun.backLabel,
            nextConcept: pagedRun.nextConcept,
            againHref: pagedRun.againHref,
          }}
          customReplay={
            pagedRun.isCustom && !preview
              ? {
                  subjects: pagedRun.scope.subjects,
                  sources: pagedRun.scope.sources,
                  difficulty: pagedRun.scope.difficulty,
                  savedTags: pagedRun.scope.savedTags ?? null,
                  checkpointSize: pagedRun.checkpointSize,
                  blockSize: timedTutorBlockSize,
                  durationMinutes: timedTutorDurationMin,
                }
              : undefined
          }
          timedOut={timedOut}
          timedTutor={
            isTimedTutor
              ? {
                  blockSize: timedTutorBlockSize,
                  durationMinutes: timedTutorDurationMin,
                  remainingMs: Math.max(0, blockRemainingMs ?? 0),
                }
              : null
          }
          onCreateCustomRun={act.createCustomRunAction}
          isAnonymous={isAnonymous}
          canUpgradeEmail={canUpgradeEmail}
          preview={preview}
        />
      );
    }
    if (origin && !diagnosticMode) {
      return (
        <TargetedSummary
          mode={mode}
          title={title}
          answers={answers}
          origin={origin}
          secondaryAction={secondaryAction}
          isAnonymous={isAnonymous}
          canUpgradeEmail={canUpgradeEmail}
          preview={preview}
        />
      );
    }
    return (
      <>
        {actionBanner && deferredCard ? (
          <div className="student-stack focus-session">
            <SessionActionBanner
              banner={actionBanner}
              busy={actionBusy === 'undo'}
              onUndo={() => void undoDeferred()}
              onDismiss={() => {
                setActionBanner(null);
                setDeferredCard(null);
              }}
            />
          </div>
        ) : null}
        <Summary
          mode={mode}
          extra={extra}
          answers={answers}
          diagnostic={diagnostic}
          preview={preview}
          nextHref={nextHref}
          backHref={backHref}
          bank={bank}
          deferredCount={session.deferredCount}
          queuedCount={session.queuedCount}
          sessionExpired={session.sessionExpired}
          useGuestRenewal={session.canRenewGuest || !session.canEmailSignIn}
          flushing={session.flushing}
          renewBusy={session.renewBusy}
          renewError={session.renewError}
          onFlush={() => void session.flushQueued()}
          onRenewGuest={() => {
            setError(null);
            void session.renewGuestAndFlush();
          }}
          syncedResults={session.syncedResults}
          syncedVersionChanged={session.syncedVersionChanged}
          onDismissSyncSummary={session.dismissSyncSummary}
          isAnonymous={isAnonymous}
          canUpgradeEmail={canUpgradeEmail}
        />
      </>
    );
  }

  const item = currentItem;
  if (!item) {
    if (pagedRun) {
      return (
        <div className="student-stack focus-session">
          <FocusHeader label={`${pagedRun.scopeName} progress`} exitHref={pagedRun.backHref} mode="bank" />
          <h1 className="student-h1">Loading next questions…</h1>
          {fetchError ? (
            <>
              <p className="student-error" role="alert">{fetchError}</p>
              <div className="student-cta-group">
                <Button size="lg" className="student-cta" onClick={() => void loadNextPage()}>Try again</Button>
                <LinkButton href={pagedRun.backHref} variant="secondary" size="lg" className="student-cta">
                  {pagedRun.backLabel}
                </LinkButton>
              </div>
            </>
          ) : (
            <p className="student-muted" role="status">Fetching the next page of questions.</p>
          )}
        </div>
      );
    }
    return null;
  }

  const position = answeredBefore + index;
  const progressDone = answeredBefore + countDoneItems(itemIds, navMap);

  const pagedLeft = pagedRun ? remainingAfterCurrent(items.length, index, remainingAfterLoaded) : null;
  const pagedStatus = pagedRun
    ? isTimedTutor
      ? `Question ${fmt(Math.min(timedTutorBlockSize, runOffset + index + 1))} of ${fmt(timedTutorBlockSize)} · Timed tutor`
      : pagedLeft !== null
        ? `Question ${fmt(runOffset + index + 1)} · ${fmt(pagedLeft)} left in ${pagedRun.scopeName}`
        : undefined
    : undefined;
  // A stretch ends at the checkpoint (or blockSize for Timed Tutor) or when the run runs out, whichever comes first.
  const stretchOffset = pagedRun ? Math.max(0, index - stretchStartIndex) : 0;
  const furthestInStretch = pagedRun ? Math.max(0, furthestIndex - stretchStartIndex) : 0;
  const pagedLeftFromFurthest = pagedRun ? remainingAfterCurrent(items.length, furthestIndex, remainingAfterLoaded) : 0;
  const pagedStretchDone = pagedRun
    ? isTimedTutor
      ? Math.min(timedTutorBlockSize, runAnswered)
      : countDoneItems(itemIds, navMap, stretchStartIndex)
    : progressDone;
  const pagedStretchTotal = pagedRun
    ? isTimedTutor
      ? Math.max(1, Math.min(timedTutorBlockSize, runOffset + furthestIndex + 1 + pagedLeftFromFurthest))
      : Math.max(1, Math.min(pagedRun.checkpointSize, furthestInStretch + 1 + pagedLeftFromFurthest))
    : total;
  const pagedStretchCurrent = pagedRun
    ? Math.min(isTimedTutor ? runOffset + index : stretchOffset, pagedStretchTotal - 1)
    : position;

  const navigableStart = pagedRun ? (isTimedTutor ? runOffset : 0) : answeredBefore;
  const navigableCount = pagedRun
    ? Math.min(pagedStretchTotal, furthestInStretch + 1)
    : Math.min(items.length, furthestIndex + 1);
  const segmentStates: FocusSegmentState[] = pagedRun
    ? computeSegmentStates({
        itemIds,
        map: navMap,
        total: pagedStretchTotal,
        currentSegmentIndex: pagedStretchCurrent,
        startIndex: isTimedTutor ? 0 : stretchStartIndex,
        segmentOffset: isTimedTutor ? runOffset : 0,
      })
    : computeSegmentStates({
        itemIds,
        map: navMap,
        total,
        currentSegmentIndex: position,
        segmentOffset: answeredBefore,
      });
  const disabledIndices = pagedRun
    ? getDisabledSegmentIndices(itemIds, navMap, {
        total: pagedStretchTotal,
        startIndex: isTimedTutor ? 0 : stretchStartIndex,
        segmentOffset: isTimedTutor ? runOffset : 0,
      })
    : getDisabledSegmentIndices(itemIds, navMap, {
        total,
        segmentOffset: answeredBefore,
      });
  const unsavedDraftSet = new Set(session.unsavedDraftItemIds);
  const draftSegments: boolean[] = pagedRun
    ? Array.from({length: pagedStretchTotal}, (_, i) => {
        const segItem = items[isTimedTutor ? i - runOffset : stretchStartIndex + i];
        return Boolean(segItem && unsavedDraftSet.has(segItem.itemId));
      })
    : Array.from({length: total}, (_, i) => {
        const rel = i - answeredBefore;
        const segItem = rel >= 0 ? items[rel] : undefined;
        return Boolean(segItem && unsavedDraftSet.has(segItem.itemId));
      });
  const handleSelectQuestion = (segmentIndex: number) => {
    const target = pagedRun
      ? isTimedTutor
        ? segmentIndex - runOffset
        : stretchStartIndex + segmentIndex
      : segmentIndex - answeredBefore;
    goToIndex(target);
  };
  const handleJumpToItem = (targetItemId: string) => {
    const targetIndex = items.findIndex((it) => it.itemId === targetItemId);
    if (targetIndex >= 0 && targetIndex <= furthestIndex) {
      goToIndex(targetIndex);
    }
  };

  const nextLabel = nextVisitedTarget !== null
    ? 'Next question'
    : hittingTimedTutorEnd
      ? 'See result'
      : hittingCheckpoint
        ? 'See checkpoint'
        : hasMoreAfterCurrent
          ? 'Next question'
          : 'See result';

  const exitHref = resolveSessionExitHref({
    originHref: origin?.href,
    pagedBackHref: pagedRun?.backHref,
    bankBackHref: bank?.backHref,
    backHref,
  });

  return (
    <PracticeSessionShell
      headerLabel={`${pagedRun ? pagedRun.scopeName : (origin && title ? title : (extra ? EXTRA_LABEL : LABEL[mode]))} progress`}
      done={pagedStretchDone}
      current={Math.max(0, pagedStretchCurrent)}
      total={pagedStretchTotal}
      navigableStart={navigableStart}
      navigableCount={navigableCount}
      disabledIndices={disabledIndices}
      segmentStates={segmentStates}
      draftSegments={draftSegments}
      onSelectQuestion={handleSelectQuestion}
      onJumpToItem={handleJumpToItem}
      exitHref={exitHref}
      onExitClick={pagedRun?.runId ? handleCustomExit : undefined}
      exitNotice={exitNotice}
      mode={mode}
      runStatus={pagedStatus}
      liveTimer={{
        readElapsedMs,
        running: questionActive,
        frozenElapsedMs: reveal ? revealedElapsedMs : null,
        resetKey: `${item.itemId}:${index}:${timerResetCount}`,
      }}
      countdownMs={isTimedTutor ? blockRemainingMs : null}
      targetSeconds={getTargetSeconds(exam)}
      revealedElapsedMs={revealedElapsedMs}
      srHeading={title ?? (extra ? EXTRA_LABEL : LABEL[mode])}
      subject={item.subject}
      provenance={<ReviewProvenance basis={item.reviewBasis} />}
      itemId={item.itemId}
      versionId={item.versionId}
      conceptId={item.conceptId}
      stem={item.stem}
      options={item.options}
      selected={selected}
      eliminated={eliminated}
      highlights={session.highlights.stem}
      rationaleHighlights={session.highlights.rationales}
      highlightSyncStatus={session.highlightSyncStatus}
      multiple={item.selectionKind === 'multiple'}
      stemRef={stem}
      stemLabel={pagedRun ? `Question ${runOffset + index + 1}` : `Question ${position + 1} of ${total}`}
      reviewBasis={item.reviewBasis}
      reviewedAt={item.reviewedAt}
      askConfidence
      confidence={confidence}
      onSelect={(i) => {
        if (!session.deferredLocal) selectOption(i);
      }}
      onToggleEliminate={(i) => {
        if (!session.deferredLocal && !requestKey.current) toggleEliminate(i);
      }}
      onChangeHighlights={(next) => {
        if (!session.deferredLocal) session.updateStemHighlights(item.itemId, item.versionId, next);
      }}
      onChangeRationaleHighlights={(optionIndex, next) => {
        if (!session.deferredLocal) session.updateRationaleHighlights(item.itemId, item.versionId, optionIndex, next);
      }}
      onAddToNote={(snippet, currentDraft) => {
        void session.appendToNote(item.itemId, snippet, currentDraft);
      }}
      noteCaptureNotice={session.noteCaptureNotice}
      noteAppendRequest={session.noteAppendRequest}
      onConfidence={(value) => {
        if (reveal || session.deferredLocal || sending.current) return;
        setConfidence(value);
      }}
      reveal={reveal}
      exam={exam}
      preview={preview}
      act={act}
      intervalPreview={intervalPreview}
      session={session.shellProps}
      syncSummary={
        session.syncedResults.length > 0 || session.syncedVersionChanged.length > 0 ? (
          <LazyPanelBoundary label="Sync summary">
            <ReconnectSyncSummary
              syncedResults={session.syncedResults}
              versionChanged={session.syncedVersionChanged}
              onDismiss={session.dismissSyncSummary}
            />
          </LazyPanelBoundary>
        ) : undefined
      }
      afterQuestion={
        <>
          {showFirstNote && mode === 'diagnostic' && position === 0 ? (
            <LazyPanelBoundary silent>
              <FirstQuestionNote
                picked={selected.length > 0}
                revealed={Boolean(reveal)}
                correct={Boolean(reveal?.correct)}
                confidence={confidence}
              />
            </LazyPanelBoundary>
          ) : null}

          {reveal && mode === 'diagnostic' && !preview && position === 2 && total > 3 ? (
            <div className="q2-pause-row">
              <span className="ui-small student-muted">Three done. Stop after any answer; it’s kept.</span>
              <LinkButton href="/" variant="secondary">Stop for now</LinkButton>
            </div>
          ) : null}
        </>
      }
      error={error}
      actionBanner={actionBanner}
      onUndoBanner={deferredCard ? () => void undoDeferred() : undefined}
      onDismissBanner={() => {
        setActionBanner(null);
        setDeferredCard(null);
      }}
      canUndo={canUndoCurrent}
      canBury={allowDeferAndUndo}
      canSuspend={allowDeferAndUndo}
      actionBusy={actionBusy}
      onUndo={() => void undo()}
      onBury={() => void defer('bury')}
      onSuspend={() => void defer('suspend')}
      skippable={Boolean(error && skippable)}
      skippableActions={
        <div className="student-cta-group">
          <Button variant="secondary" size="lg" className="student-cta" onClick={() => advance()}>
            Skip this question
          </Button>
          <Button variant="ghost" onClick={() => window.location.reload()}>
            Refresh this set
          </Button>
        </div>
      }
      busy={busy}
      canPrev={canPrev}
      onPrev={() => {
        if (prevTargetIndex !== null) goToIndex(prevTargetIndex);
      }}
      onCheck={() => void check()}
      onNext={advance}
      nextExitsSession={nextExitsSession}
      nextLabel={nextLabel}
      checkLabel="Check answer"
    />
  );
}

function PagedCheckpointSummary({
  answers,
  runAnswered,
  leftInScope,
  scopeName,
  backHref,
  onKeepGoing,
  onFinishSet,
  finishingSet = false,
  onExitClick,
  exitNotice,
}: {
  answers: Answer[];
  runAnswered: number;
  leftInScope: number;
  scopeName: string;
  backHref: string;
  onKeepGoing: () => void;
  onFinishSet?: () => void;
  finishingSet?: boolean;
  onExitClick?: (e: MouseEvent<HTMLAnchorElement>) => void;
  exitNotice?: string | null;
}) {
  const right = answers.filter((a) => a.correct).length;
  const sureWrong = [...new Set(answers.filter((a) => !a.correct && a.sure).map((a) => a.title))];

  return (
    <PracticeSessionSummary
      headerLabel={`${scopeName} checkpoint`}
      exitHref={backHref}
      onExitClick={onExitClick}
      exitNotice={exitNotice}
      mode="bank"
      mark={
        <LazyPanelBoundary silent>
          <ExaminerScoreMark score={right} total={answers.length} />
        </LazyPanelBoundary>
      }
      heading={
        <>
          {right} of {answers.length} right.
        </>
      }
      actions={
        <>
          <Button size="lg" className="student-cta" onClick={onKeepGoing}>
            Keep going
          </Button>
          {onFinishSet ? (
            <Button
              variant="secondary"
              size="lg"
              className="student-cta"
              loading={finishingSet}
              onClick={onFinishSet}
            >
              Finish set
            </Button>
          ) : (
            <LinkButton href={backHref} variant="secondary" size="lg" className="student-cta">
              Stop here
            </LinkButton>
          )}
        </>
      }
    >
      <p className="student-muted ui-num">
        {fmt(runAnswered)} answered in this run · {fmt(leftInScope)} left in {scopeName}.
      </p>
      <LazyPanelBoundary silent>
        <AnswerStrip answers={answers} />
      </LazyPanelBoundary>
      {sureWrong.length > 0 ? (
        <p>
          {sureWrong.length === 1 ? '1 trap' : `${sureWrong.length} traps`}: you were sure but wrong on {sureWrong.join(', ')}.{' '}
          {sureWrong.length === 1 ? 'It comes' : 'They come'} back tomorrow.
        </p>
      ) : null}
    </PracticeSessionSummary>
  );
}

function Summary({
  mode,
  answers,
  diagnostic,
  preview,
  nextHref,
  backHref = '/bank',
  bank,
  extra = false,
  deferredCount = 0,
  queuedCount = 0,
  sessionExpired = false,
  useGuestRenewal = false,
  flushing = false,
  renewBusy = false,
  renewError = null,
  onFlush,
  onRenewGuest,
  syncedResults = [],
  syncedVersionChanged = [],
  onDismissSyncSummary,
  isAnonymous = false,
  canUpgradeEmail = false,
}: {
  mode: QuizMode;
  extra?: boolean;
  answers: Answer[];
  diagnostic: DiagnosticSummary | null;
  preview: boolean;
  nextHref?: string;
  backHref?: string;
  bank?: BankContext;
  deferredCount?: number;
  queuedCount?: number;
  sessionExpired?: boolean;
  useGuestRenewal?: boolean;
  flushing?: boolean;
  renewBusy?: boolean;
  renewError?: string | null;
  onFlush?: () => void;
  onRenewGuest?: () => void;
  syncedResults?: SyncedAnswerSummary[];
  syncedVersionChanged?: SyncedVersionNotice[];
  onDismissSyncSummary?: () => void;
  isAnonymous?: boolean;
  canUpgradeEmail?: boolean;
}) {
  const right = answers.filter((a) => a.correct).length;
  const sureWrong = [...new Set(answers.filter((a) => !a.correct && a.sure).map((a) => a.title))];

  if (mode === 'bank') {
    return (
      <BankSummary
        answers={answers}
        nextHref={nextHref}
        backHref={backHref}
        bank={bank}
        isAnonymous={isAnonymous}
        canUpgradeEmail={canUpgradeEmail}
        preview={preview}
      />
    );
  }

  if ((mode === 'diagnostic' || mode === 'recheck') && !preview && !diagnostic?.result?.finishedAt) {
    return (
      <PracticeSessionSummary
        headerLabel={LABEL[mode]}
        mode={mode}
        heading="Your check is still in progress"
        actions={
          <a className={buttonClassName('primary', 'lg', 'student-cta')} href={mode === 'recheck' ? '/recheck' : '/diagnostic'}>
            Resume your check
          </a>
        }
      >
        <p>There are questions left in your saved set.</p>
      </PracticeSessionSummary>
    );
  }

  if (mode === 'daily' && answers.length === 0 && (deferredCount > 0 || queuedCount > 0 || syncedResults.length > 0 || syncedVersionChanged.length > 0)) {
    return (
      <PracticeSessionSummary
        headerLabel={LABEL.daily}
        mode="daily"
        heading={
          queuedCount > 0
            ? `Saved ${queuedCount} ${queuedCount === 1 ? 'answer' : 'answers'} offline.`
            : 'Offline answers synced.'
        }
        actions={
          <>
            <LinkButton href="/" size="lg" className="student-cta">Back to home</LinkButton>
            <LinkButton href="/practice" variant="secondary" size="lg" className="student-cta">Open Today’s paper</LinkButton>
          </>
        }
      >
        <p className="student-muted">
          {queuedCount > 0
            ? 'Your answers are queued on this device for 7 days and will be graded as soon as you reconnect.'
            : 'Your queued answers were graded on reconnect.'}
        </p>
        {queuedCount > 0 ? (
          <div className="mp-offline-banner" role="status" aria-live="polite">
            <div className="mp-offline-banner__row">
              <p className="ui-small">
                <strong>{queuedCount} {queuedCount === 1 ? 'answer is' : 'answers are'} pending sync.</strong>
              </p>
              {sessionExpired ? (
                useGuestRenewal && onRenewGuest ? (
                  <Button variant="primary" size="md" loading={renewBusy} onClick={onRenewGuest}>
                    Renew guest session &amp; save {queuedCount} {queuedCount === 1 ? 'answer' : 'answers'}
                  </Button>
                ) : (
                  <LinkButton href="/sign-in" variant="secondary" size="md">
                    Sign in and save {queuedCount} {queuedCount === 1 ? 'answer' : 'answers'}
                  </LinkButton>
                )
              ) : onFlush ? (
                <Button variant="secondary" size="md" loading={flushing} onClick={onFlush}>
                  Sync {queuedCount} {queuedCount === 1 ? 'answer' : 'answers'} now
                </Button>
              ) : null}
            </div>
            {renewError ? <p className="student-error" role="alert">{renewError}</p> : null}
          </div>
        ) : null}
        {(syncedResults.length > 0 || syncedVersionChanged.length > 0) && onDismissSyncSummary ? (
          <LazyPanelBoundary label="Sync summary">
            <ReconnectSyncSummary
              syncedResults={syncedResults}
              versionChanged={syncedVersionChanged}
              onDismiss={onDismissSyncSummary}
            />
          </LazyPanelBoundary>
        ) : null}
      </PracticeSessionSummary>
    );
  }

  if (mode === 'daily' && answers.length === 0) {
    return (
      <PracticeSessionSummary
        headerLabel={LABEL.daily}
        mode="daily"
        heading="You have answered everything available."
        actions={
          <>
            <LinkButton href="/" size="lg" className="student-cta">Back to home</LinkButton>
            <LinkButton href="/bank" variant="secondary" size="lg" className="student-cta">Practise a subject</LinkButton>
          </>
        }
      >
        <p className="student-muted">
          New questions appear as they pass review. Questions you missed come back tomorrow; ones you knew come back later.
        </p>
      </PracticeSessionSummary>
    );
  }

  const shownRight = diagnostic?.result ? diagnostic.result.correct : right;
  const shownTotal = diagnostic?.result ? diagnostic.result.answered : answers.length;
  const byConf = diagnostic?.result?.byConfidence;
  const weakestSubjects = (diagnostic?.result?.bySubject ?? [])
    .slice()
    .sort((a, b) => (a.answered ? a.correct / a.answered : 1) - (b.answered ? b.correct / b.answered : 1))
    .slice(0, 3);

  const heading =
    mode === 'diagnostic' ? (
      <>Your starting line: {shownRight} of {shownTotal} right.</>
    ) : mode === 'recheck' ? (
      'Recheck done.'
    ) : (
      <>{right} of {answers.length} right.</>
    );

  return (
    <PracticeSessionSummary
      headerLabel={LABEL[mode]}
      mode={mode}
      mark={
        shownTotal > 0 ? (
          <LazyPanelBoundary silent>
            <ExaminerScoreMark score={shownRight} total={shownTotal} />
          </LazyPanelBoundary>
        ) : null
      }
      eyebrow={mode === 'daily' && !extra ? <p className="ui-caption student-muted">Today’s paper is done.</p> : null}
      heading={heading}
      actions={
        <>
          {mode === 'daily' ? (
            <LinkButton href="/" size="lg" className="student-cta">Done for today</LinkButton>
          ) : mode === 'blind' ? (
            <LinkButton href="/" size="lg" className="student-cta">Back to home</LinkButton>
          ) : mode === 'diagnostic' ? (
            <LinkButton href="/practice" size="lg" className="student-cta">Start today’s paper</LinkButton>
          ) : (
            <LinkButton href="/progress" size="lg" className="student-cta">See your progress</LinkButton>
          )}
          {mode === 'daily' ? (
            <LinkButton href="/practice?extra=1" variant="secondary" size="lg" className="student-cta">
              {extra ? 'Another extra set' : 'Extra practice'}
            </LinkButton>
          ) : mode === 'diagnostic' ? (
            <LinkButton href="/progress" variant="secondary" size="lg" className="student-cta">See my mark sheet</LinkButton>
          ) : (
            <LinkButton href="/bank" variant="secondary" size="lg" className="student-cta">Practise a subject</LinkButton>
          )}
        </>
      }
      afterActions={
        isAnonymous && canUpgradeEmail && !preview ? (
          <GuestSaveSummaryStrip />
        ) : null
      }
    >
      {mode === 'diagnostic' ? (
        <>
          <p className="student-muted">
            Today’s paper is built from these answers. Recheck opens 30 days from today so you can see what stuck on the same questions.
          </p>
          {byConf ? (
            <div
              className="msheet-table-wrap"
              role="group"
              tabIndex={0}
              aria-label="Answers by how sure you were, scrollable table"
            >
              <table className="student-table">
                <caption className="ui-small student-muted">Answers by how sure you were</caption>
                <thead>
                  <tr>
                    <th scope="col">Confidence</th>
                    <th scope="col">Right</th>
                    <th scope="col">Wrong</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Sure</th>
                    <td className="ui-num">{byConf.sure.right}</td>
                    <td className={`ui-num${byConf.sure.wrong > 0 ? ' msheet-pen' : ''}`}>{byConf.sure.wrong}</td>
                  </tr>
                  <tr>
                    <th scope="row">Unsure</th>
                    <td className="ui-num">{byConf.unsure.right}</td>
                    <td className="ui-num">{byConf.unsure.wrong}</td>
                  </tr>
                  <tr>
                    <th scope="row">Guess</th>
                    <td className="ui-num">{byConf.guess.right}</td>
                    <td className="ui-num">{byConf.guess.wrong}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : null}
          {weakestSubjects.length > 0 ? (
            <div className="student-section">
              <h2 className="ui-heading">Subjects to watch</h2>
              <ul className="student-list">
                {weakestSubjects.map((s) => (
                  <li key={s.subject} className="student-row">
                    <span className="student-row__title">{s.subject}</span>
                    <span className="ui-small ui-num">{s.correct} / {s.answered}</span>
                  </li>
                ))}
              </ul>
              <p className="ui-small student-muted">1 question a subject is a hint, not a verdict.</p>
            </div>
          ) : null}
          <p className="student-muted">
            Your exam sets the marking. <Link href="/settings" className="student-link">Pick NEET-PG or INI-CET in Settings</Link>.
          </p>
          {diagnostic?.result && diagnostic.result.answered < diagnostic.result.total ? (
            <p className="student-muted">{diagnostic.result.total - diagnostic.result.answered} questions were not scored because they have since been retired.</p>
          ) : null}
        </>
      ) : mode === 'recheck' ? (
        <>
          <p>{shownRight} of {shownTotal} checked answers right across all sittings.</p>
          <LazyPanelBoundary label="Recheck comparison">
            <PairedRecall comparison={diagnostic?.comparison ?? null} />
          </LazyPanelBoundary>
        </>
      ) : (
        <p className="student-muted">Missed questions come back tomorrow. Ones you knew come back later, further apart.</p>
      )}
      {answers.length > 0 ? (
        <LazyPanelBoundary silent>
          <AnswerStrip answers={answers} />
        </LazyPanelBoundary>
      ) : null}
      {sureWrong.length > 0 ? (
        <p>
          {sureWrong.length === 1 ? '1 trap' : `${sureWrong.length} traps`}: you were sure but wrong on {sureWrong.join(', ')}.{' '}
          {sureWrong.length === 1 ? 'It comes' : 'They come'} back tomorrow.
        </p>
      ) : null}
    </PracticeSessionSummary>
  );
}

function TargetedSummary({
  mode,
  title,
  answers,
  origin,
  secondaryAction,
  isAnonymous = false,
  canUpgradeEmail = false,
  preview = false,
}: {
  mode: QuizMode;
  title?: string;
  answers: Answer[];
  origin: SessionOrigin;
  secondaryAction?: SessionSecondaryAction;
  isAnonymous?: boolean;
  canUpgradeEmail?: boolean;
  preview?: boolean;
}) {
  const right = answers.filter((a) => a.correct).length;
  const sureWrong = [...new Set(answers.filter((a) => !a.correct && a.sure).map((a) => a.title))];
  const sessionTitle = title ?? LABEL[mode];

  return (
    <PracticeSessionSummary
      headerLabel={sessionTitle}
      exitHref={origin.href}
      mode={mode}
      mark={
        answers.length > 0 ? (
          <LazyPanelBoundary silent>
            <ExaminerScoreMark score={right} total={answers.length} />
          </LazyPanelBoundary>
        ) : null
      }
      eyebrow={title ? <p className="ui-caption student-muted">{title}</p> : null}
      heading={
        answers.length > 0 ? (
          <>
            {right} of {answers.length} right.
          </>
        ) : (
          'Session finished.'
        )
      }
      actions={
        <>
          <LinkButton href={origin.href} size="lg" className="student-cta">
            {origin.label}
          </LinkButton>
          {secondaryAction ? (
            secondaryAction.reload ? (
              <a href={secondaryAction.href} className={buttonClassName('secondary', 'lg', 'student-cta')}>
                {secondaryAction.label}
              </a>
            ) : (
              <LinkButton href={secondaryAction.href} variant="secondary" size="lg" className="student-cta">
                {secondaryAction.label}
              </LinkButton>
            )
          ) : null}
        </>
      }
      afterActions={
        answers.length > 0 && isAnonymous && canUpgradeEmail && !preview ? (
          <GuestSaveSummaryStrip />
        ) : null
      }
    >
      {answers.length > 0 ? (
        <>
          <p className="student-muted">Missed questions come back tomorrow. Ones you knew come back later, further apart.</p>
          <LazyPanelBoundary silent>
            <AnswerStrip answers={answers} />
          </LazyPanelBoundary>
          {sureWrong.length > 0 ? (
            <p>
              {sureWrong.length === 1 ? '1 trap' : `${sureWrong.length} traps`}: you were sure but wrong on {sureWrong.join(', ')}.{' '}
              {sureWrong.length === 1 ? 'It comes' : 'They come'} back tomorrow.
            </p>
          ) : null}
        </>
      ) : null}
    </PracticeSessionSummary>
  );
}

const fmt = (x: number) => x.toLocaleString('en-IN');

type CustomReplayConfig = {
  subjects: string[] | null;
  sources: BankSource[];
  difficulty: BankDifficulty;
  savedTags: string[] | null;
  checkpointSize: SetSize;
  blockSize?: number | null;
  durationMinutes?: number | null;
};

function BankSummary({
  answers,
  runAnswered,
  runWrong,
  heldInScope = 0,
  nextHref,
  backHref = '/bank',
  bank,
  customReplay,
  timedOut = false,
  timedTutor = null,
  onCreateCustomRun,
  isAnonymous = false,
  canUpgradeEmail = false,
  preview = false,
}: {
  answers: Answer[];
  runAnswered?: number;
  /** Paged runs: answers in the whole run that were wrong (they stay wrong after the run ends). */
  runWrong?: number;
  /** Paged runs: questions in scope held back by an unfinished baseline or recheck. */
  heldInScope?: number;
  nextHref?: string;
  backHref?: string;
  bank?: BankContext;
  /** Custom-set replay scope when creating a new tracked server run instead of following a stateless link. */
  customReplay?: CustomReplayConfig;
  timedOut?: boolean;
  timedTutor?: {blockSize: number; durationMinutes: number; remainingMs: number} | null;
  onCreateCustomRun?: StudentActions['createCustomRunAction'];
  isAnonymous?: boolean;
  canUpgradeEmail?: boolean;
  preview?: boolean;
}) {
  const router = useRouter();
  const [replaying, setReplaying] = useState(false);
  const [replayError, setReplayError] = useState<string | null>(null);
  const [isReplayPending, startReplayTransition] = useTransition();
  const replayingRef = useRef(false);

  const right = answers.filter((a) => a.correct).length;
  const filter = bank?.filter ?? 'all';
  const {left, showNextBatch, nextCount} = resolveBankSummaryNextBatch({
    nextHref,
    startLeft: bank?.left ?? null,
    answeredCount: answers.length,
    rightCount: right,
    filter,
  });
  const back = bank?.backHref ?? backHref;
  const backLabel = bank?.backLabel ?? 'Back';
  const scope = bank?.scopeName ?? 'this set';
  const nextConcept = bank?.nextConcept ?? null;
  const again = bank?.againHref ?? null;
  const replayBusy = replaying || isReplayPending;
  const canReplay = Boolean(customReplay || again);
  const hasPrimaryAction = showNextBatch || (left === 0 && Boolean(nextConcept || canReplay));

  async function handleCustomReplay() {
    if (!customReplay || !onCreateCustomRun || replayingRef.current || replaying || isReplayPending) return;
    replayingRef.current = true;
    setReplaying(true);
    setReplayError(null);
    try {
      const res = await onCreateCustomRun({
        subjects: customReplay.subjects,
        sources: customReplay.sources,
        difficulty: customReplay.difficulty,
        savedTags: customReplay.savedTags,
        checkpointSize: customReplay.checkpointSize,
        ...(customReplay.blockSize != null && customReplay.durationMinutes != null
          ? {blockSize: customReplay.blockSize, durationMinutes: customReplay.durationMinutes}
          : {}),
      });
      if (!res.ok || !res.data?.runId) {
        replayingRef.current = false;
        setReplaying(false);
        setReplayError(res.ok ? 'Could not start this custom set again. Try again.' : res.message);
        return;
      }
      startReplayTransition(() => {
        router.push(customRunHref(res.data.runId));
      });
    } catch {
      replayingRef.current = false;
      setReplaying(false);
      setReplayError('Could not start this custom set again. Try again.');
    }
  }

  const actions = (
    <>
      {showNextBatch && nextHref ? (
        <a href={nextHref} className={buttonClassName('primary', 'lg', 'student-cta')}>
          {`Next ${fmt(nextCount)} ${nextCount === 1 ? 'question' : 'questions'}`}
        </a>
      ) : null}
      {left === 0 && nextConcept ? (
        <a href={nextConcept.href} className={buttonClassName('primary', 'lg', 'student-cta')}>
          Next concept: {nextConcept.title}
        </a>
      ) : null}
      {left === 0 && customReplay ? (
        <Button
          variant={nextConcept ? 'secondary' : 'primary'}
          size="lg"
          className="student-cta"
          loading={replayBusy}
          disabled={replayBusy}
          onClick={() => void handleCustomReplay()}
        >
          Practise {scope} again
        </Button>
      ) : left === 0 && again ? (
        <a href={again} className={buttonClassName(nextConcept ? 'secondary' : 'primary', 'lg', 'student-cta')}>
          Practise {scope} again
        </a>
      ) : null}
      <LinkButton href={back} variant={hasPrimaryAction ? 'secondary' : 'primary'} size="lg" className="student-cta">
        {backLabel}
      </LinkButton>
    </>
  );

  if (answers.length === 0) {
    return (
      <PracticeSessionSummary
        headerLabel={timedTutor ? 'Timed tutor' : LABEL.bank}
        exitHref={back}
        mode="bank"
        eyebrow={timedOut && timedTutor ? <p className="ui-caption student-muted">Time’s up · {timedTutor.durationMinutes} min timed tutor</p> : null}
        heading={
          timedOut
            ? 'Time’s up.'
            : filter === 'wrong'
              ? 'No mistakes to fix here.'
              : filter === 'unseen'
                ? `You have answered every question in ${scope}.`
                : 'No questions here.'
        }
        actions={actions}
      >
        {timedOut && timedTutor ? (
          <p className="student-muted">
            Your {timedTutor.durationMinutes}-minute timed tutor block ended before any questions were checked.
          </p>
        ) : heldInScope > 0 ? (
          <p className="student-muted">
            {heldInScope === 1 ? '1 question here is' : `${fmt(heldInScope)} questions here are`} in your unfinished baseline or recheck, so{' '}
            {heldInScope === 1 ? 'it is' : 'they are'} held back until you finish it.{' '}
            <Link href="/" className="student-link">Back to Home</Link>
          </p>
        ) : (
          <p className="student-muted">
            {filter === 'all' ? 'No question on this has been released yet. Pick a different subject or concept.' : 'Pick what to do next.'}
          </p>
        )}
        {replayError ? (
          <p className="student-error" role="alert">
            {replayError}
          </p>
        ) : null}
      </PracticeSessionSummary>
    );
  }

  return (
    <PracticeSessionSummary
      headerLabel={timedTutor ? 'Timed tutor' : LABEL.bank}
      exitHref={back}
      mode="bank"
      mark={
        <LazyPanelBoundary silent>
          <ExaminerScoreMark score={right} total={answers.length} />
        </LazyPanelBoundary>
      }
      eyebrow={
        timedTutor ? (
          <p className="ui-caption student-muted ui-num">
            {timedOut
              ? `Time’s up · ${timedTutor.durationMinutes} min timed tutor`
              : `Timed tutor complete · ${formatCountdownClock(timedTutor.remainingMs)} left`}
          </p>
        ) : null
      }
      heading={
        <>
          {right} of {answers.length} right.
        </>
      }
      actions={actions}
      afterActions={
        isAnonymous && canUpgradeEmail && !preview ? (
          <GuestSaveSummaryStrip />
        ) : null
      }
    >
      {runAnswered && runAnswered > answers.length ? (
        <p className="student-muted ui-num">{fmt(runAnswered)} answered in this run.</p>
      ) : null}
      <LazyPanelBoundary silent>
        <AnswerStrip answers={answers} />
      </LazyPanelBoundary>
      <p className="student-muted">
        {timedTutor
          ? timedOut
            ? `Your ${timedTutor.durationMinutes}-minute timed tutor block ended. Missed questions also come back in today’s paper.`
            : `You completed this ${fmt(timedTutor.blockSize)}-question timed tutor block. Missed questions also come back in today’s paper.`
          : left === 0
            ? filter === 'wrong'
              ? runWrong && runWrong > 0
                ? `You have been through every mistake in ${scope}. ${fmt(runWrong)} ${runWrong === 1 ? 'is' : 'are'} still wrong and ${runWrong === 1 ? 'comes' : 'come'} back in today’s paper.`
                : `That clears the mistakes in ${scope}.`
              : `You have answered every question in ${scope}.`
            : left === null
              ? 'Missed questions also come back in today’s paper.'
              : `${fmt(left)} ${filter === 'wrong' ? 'to fix' : 'new'} left in ${scope}. Missed questions also come back in today’s paper.`}
      </p>
      {replayError ? (
        <p className="student-error" role="alert">
          {replayError}
        </p>
      ) : null}
    </PracticeSessionSummary>
  );
}
