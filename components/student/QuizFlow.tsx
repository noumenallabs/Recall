'use client';

import {useCallback, useEffect, useRef, useState} from 'react';
import Link from 'next/link';
import {Clock, Flag} from 'lucide-react';
import {Button, LinkButton, buttonClassName} from '../ui';
import type {Confidence} from '../ui';
import type {
  BankDifficulty,
  BankSource,
  ContrastCard,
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
import {enqueueOfflineAction, flushOfflineQueue, readOfflineQueue, type OfflineAction} from '../../lib/offline-queue';
import {notifyOfflineStateChange, saveOfflineDailyPack} from '../../lib/offline-pack';
import {
  resolveIntervalPreview,
  shouldFetchIntervalPreview,
  type FetchedIntervalPreview,
} from '../../lib/interval-preview';
import {chooseOption, newRequestKey, previewActions, realActions} from './actions';
import {QuestionView} from './QuestionView';
import {report as reportPerf} from '../../lib/perf-client';
import {FocusHeader} from './FocusHeader';
import {ReviewProvenance} from './ReviewProvenance';
import {AnswerStrip} from './charts/AnswerStrip';
import {PairedRecall} from './PairedRecall';
import {ExaminerScoreMark} from '../svg/Charts';
import {MissReasonGlyph} from '../svg/ExamPrimitives';
import {FirstQuestionNote} from './FirstQuestionNote';

type QuizMode = 'daily' | 'diagnostic' | 'recheck' | 'blind' | 'bank';
type Answer = {title: string; correct: boolean; sure: boolean};
type SyncedAnswerSummary = {
  itemId: string;
  title: string;
  correct: boolean;
  confidence: Confidence | null;
  dueOn: string | null;
};
type SyncedVersionNotice = {
  itemId: string;
  title: string;
  versionId: string;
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
  seed: string;
  initialResumeCursor: string | null;
  /** Questions this run had already moved past when the page loaded (from the URL); display only. */
  initialPassed?: number;
  initialItems: PagedQuizItem[];
  initialRemainingFromPosition: number;
  initialNextCursor: string | null;
  initialHasMore: boolean;
  /** Questions in scope held back by an unfinished baseline or recheck (only reported when the run is empty). */
  heldInScope?: number;
  checkpointSize: SetSize;
  scope: {
    subjects: string[] | null;
    concept: string | null;
    sources: BankSource[];
    difficulty: BankDifficulty;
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

function shortDate(iso?: string | null): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return d.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', timeZone: 'UTC'});
}

function currentProfileScope(): string {
  if (typeof window === 'undefined') return 'default';
  try {
    return window.localStorage.getItem('recall.profile') || 'default';
  } catch {
    return 'default';
  }
}

function readStoredAuthMode(): {guestMode: boolean; allowSignIn: boolean} {
  if (typeof window === 'undefined') return {guestMode: false, allowSignIn: true};
  try {
    const raw = window.localStorage.getItem('recall.authMode');
    if (!raw) return {guestMode: false, allowSignIn: true};
    const parsed = JSON.parse(raw) as {guestMode?: boolean; allowSignIn?: boolean};
    return {
      guestMode: Boolean(parsed.guestMode),
      allowSignIn: Boolean(parsed.allowSignIn),
    };
  } catch {
    return {guestMode: false, allowSignIn: true};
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
  bank,
  pagedRun,
  extra = false,
  showFirstNote = false,
  exam = 'neetpg',
  guestMode,
  allowSignIn,
  fromOfflineCache = false,
}: {
  mode: QuizMode;
  items: QuizItem[];
  answeredBefore?: number;
  preview?: boolean;
  title?: string;
  nextHref?: string;
  backHref?: string;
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
  /** True when mounted from the cached offline daily pack shell. */
  fromOfflineCache?: boolean;
}) {
  const act = preview ? previewActions : realActions;
  const [items, setItems] = useState<QuizItem[]>(() => (pagedRun ? pagedRun.initialItems : initialItems));
  const [answeredBefore] = useState(initialAnsweredBefore);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [reveal, setReveal] = useState<Graded | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [stretchAnswers, setStretchAnswers] = useState<Answer[]>([]);
  const [runAnswered, setRunAnswered] = useState(() => pagedRun?.initialPassed ?? 0);
  const runOffset = pagedRun?.initialPassed ?? 0;
  const [checkpointOpen, setCheckpointOpen] = useState(false);
  const [finished, setFinished] = useState(() => (pagedRun ? pagedRun.initialItems.length === 0 : initialItems.length === 0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skippable, setSkippable] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [fetchedIntervalPreview, setFetchedIntervalPreview] = useState<FetchedIntervalPreview | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(() => new Set());
  const [saveBusy, setSaveBusy] = useState(false);
  const [queuedCount, setQueuedCount] = useState(0);
  const [deferredLocal, setDeferredLocal] = useState(false);
  const [deferredCount, setDeferredCount] = useState(0);
  const [syncedResults, setSyncedResults] = useState<SyncedAnswerSummary[]>([]);
  const [syncedVersionChanged, setSyncedVersionChanged] = useState<SyncedVersionNotice[]>([]);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [syncState, setSyncState] = useState<'saved' | 'local' | null>(null);
  const [flushing, setFlushing] = useState(false);
  const [renewBusy, setRenewBusy] = useState(false);
  const [renewError, setRenewError] = useState<string | null>(null);
  const [canRenewGuest, setCanRenewGuest] = useState<boolean>(() => Boolean(guestMode));
  const [canEmailSignIn, setCanEmailSignIn] = useState<boolean>(() => allowSignIn ?? true);

  // Paged run state: fetch cursor stays in memory only; resume cursor goes in the URL.
  const [hasMore, setHasMore] = useState<boolean>(() => Boolean(pagedRun?.initialHasMore));
  const [remainingAfterLoaded, setRemainingAfterLoaded] = useState<number>(() =>
    pagedRun ? Math.max(0, pagedRun.initialRemainingFromPosition - pagedRun.initialItems.length) : 0,
  );
  const [fetchingMore, setFetchingMore] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const fetchCursorRef = useRef<string | null>(pagedRun?.initialNextCursor ?? null);
  const resumeCursorRef = useRef<string | null>(pagedRun?.initialResumeCursor ?? null);
  const fetchingRef = useRef(false);

  const requestKey = useRef<string | null>(null);
  const sending = useRef(false);
  const questionRoot = useRef<HTMLDivElement>(null);
  const stem = useRef<HTMLHeadingElement>(null);
  const focusNewQuestion = useRef(false);
  const checkStartedAt = useRef<number | null>(null);
  const [diagnostic, setDiagnostic] = useState<DiagnosticSummary | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [summaryRetry, setSummaryRetry] = useState(0);
  const diagnosticMode = mode === 'diagnostic' || mode === 'recheck';
  const total = answeredBefore + items.length;
  const currentItem = items[index];
  const intervalPreview = resolveIntervalPreview(
    currentItem,
    {preview, finished, checkpointOpen},
    fetchedIntervalPreview,
  );

  // Put the run seed into the URL on mount (preserving any existing `at` resume position).
  useEffect(() => {
    if (!pagedRun || typeof window === 'undefined') return;
    const nextUrl = buildRunUrl(window.location.href, pagedRun.seed, resumeCursorRef.current, pagedRun.initialPassed ?? 0);
    if (nextUrl !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [pagedRun]);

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

  // If the student was waiting for a page and the pool turned out to be empty, close the run cleanly.
  useEffect(() => {
    if (pagedRun && !finished && !checkpointOpen && !hasMore && !fetchingMore && index >= items.length) {
      setFinished(true);
    }
  }, [checkpointOpen, fetchingMore, finished, hasMore, index, items.length, pagedRun]);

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
  }, [act, checkpointOpen, currentItem, finished, preview]);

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

  // Cache Today's paper (stems, options, itemIds, versionIds — never keys/rationales) in IndexedDB when loaded online.
  useEffect(() => {
    if (preview || fromOfflineCache || mode !== 'daily' || extra || initialItems.length === 0) return;
    if (typeof window === 'undefined') return;
    const scope = currentProfileScope();
    void saveOfflineDailyPack(
      {items: initialItems, answeredBefore: initialAnsweredBefore},
      {scopeKey: scope},
    );
  }, [extra, fromOfflineCache, initialAnsweredBefore, initialItems, mode, preview]);

  // Flush any previously queued offline answers on mount and when back online
  async function flushQueued() {
    if (preview || typeof window === 'undefined') return;
    const scope = currentProfileScope();
    const pending = readOfflineQueue(window.localStorage, scope);
    setQueuedCount(pending.length);
    if (pending.length === 0) return;
    setFlushing(true);
    const newlyGraded: SyncedAnswerSummary[] = [];
    let sawExpired = false;
    try {
      const result = await flushOfflineQueue(
        async (entry: OfflineAction) => {
          const p = (entry.payload ?? entry) as {
            itemId: string;
            versionId: string;
            title?: string;
            selectedIndices: number[];
            confidence: Confidence | null;
            mode: string;
            requestKey: string;
          };
          const r = await realActions.answerAction({
            itemId: p.itemId,
            versionId: p.versionId,
            selectedIndices: p.selectedIndices,
            confidence: p.confidence,
            mode: p.mode as 'daily' | 'diagnostic' | 'recheck' | 'practice',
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
          if ('sessionExpired' in r && r.sessionExpired) {
            sawExpired = true;
          }
          return {
            ok: false,
            versionChanged: Boolean('versionChanged' in r && r.versionChanged),
          };
        },
        window.localStorage,
        scope,
      );
      setQueuedCount(result.remaining);
      notifyOfflineStateChange();
      if (newlyGraded.length > 0) {
        setSyncedResults((prev) => [...prev, ...newlyGraded]);
      }
      if (result.versionChanged.length > 0) {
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
      if (sawExpired) setSessionExpired(true);
      else if (result.remaining === 0) setSessionExpired(false);
    } finally {
      setFlushing(false);
    }
  }

  async function renewGuestAndFlush() {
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
      const data = (await res.json().catch(() => null)) as {ok?: boolean} | null;
      if (!data?.ok) {
        setRenewError('Could not renew your guest session. Try again.');
        return;
      }
      setSessionExpired(false);
      setError(null);
      await flushQueued();
    } catch {
      setRenewError('Could not reach Recall to renew your guest session. Check your connection and try again.');
    } finally {
      setRenewBusy(false);
    }
  }

  useEffect(() => {
    if (preview || typeof window === 'undefined') return;
    void flushQueued();
    const onOnline = () => { void flushQueued(); };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [preview]);

  useEffect(() => {
    if (!focusNewQuestion.current || checkpointOpen) return;
    focusNewQuestion.current = false;
    stem.current?.focus();
  }, [checkpointOpen, index]);

  useEffect(() => {
    if (!finished || !diagnosticMode || preview) return;
    let current = true;
    void realActions.diagnosticSummaryAction(mode === 'recheck' ? 'recheck' : 'baseline').then((r) => {
      if (!current) return;
      if (r.ok) setDiagnostic(r.data);
      else setSummaryError(r.message);
    });
    return () => { current = false; };
  }, [diagnosticMode, finished, mode, preview, summaryRetry]);

  useEffect(() => {
    if (!reveal) return;
    const verdict = questionRoot.current?.querySelector<HTMLElement>('.student-reveal__verdict');
    if (!verdict) return;
    const sticky = document.querySelector('.student-sticky')?.getBoundingClientRect().top ?? window.innerHeight;
    if (verdict.getBoundingClientRect().bottom > sticky - 24) {
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      verdict.scrollIntoView({block: 'start', behavior: smooth ? 'smooth' : 'auto'});
    }
    verdict.focus({preventScroll: true});
    const start = checkStartedAt.current;
    if (preview || start === null) return;
    let painted = 0;
    const paint = requestAnimationFrame(() => {
      painted = requestAnimationFrame(() => {
        performance.measure('recall:check-to-verdict', {start, end: performance.now()});
      });
    });
    return () => {cancelAnimationFrame(paint); cancelAnimationFrame(painted);};
  }, [preview, reveal]);

  // Keyboard shortcuts: A-D / 1-9 for options, S/U/G for confidence, Enter for Check/Next
  useEffect(() => {
    if (finished || checkpointOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const textField = target?.closest('input,select,textarea,[contenteditable=true]');
      if (textField) return;
      const interactive = target?.closest('button,a,summary');

      if (event.key === 'Enter') {
        const onConfidence = target?.getAttribute('role') === 'radio';
        if (!onConfidence && interactive) return;
        event.preventDefault();
        if (reveal || deferredLocal) advance();
        else void check();
        return;
      }

      if (reveal || deferredLocal || sending.current) return;
      const item = items[index];
      if (!item) return;

      const lower = event.key.toLowerCase();
      if (/^[1-9]$/.test(event.key)) {
        const i = Number(event.key) - 1;
        if (i < item.options.length) {
          event.preventDefault();
          setSelected((p) => chooseOption(p, i, item.selectionKind === 'multiple'));
        }
        return;
      }
      if (lower >= 'a' && lower <= 'h') {
        const i = lower.charCodeAt(0) - 97;
        if (i < item.options.length) {
          event.preventDefault();
          setSelected((p) => chooseOption(p, i, item.selectionKind === 'multiple'));
        }
        return;
      }
      if (selected.length > 0 && (lower === 's' || lower === 'u' || lower === 'g')) {
        event.preventDefault();
        setConfidence(lower === 's' ? 'sure' : lower === 'u' ? 'unsure' : 'guess');
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  async function toggleSave(itemId: string) {
    if (preview || saveBusy) return;
    setSaveBusy(true);
    try {
      const r = await act.toggleSavedItemAction(itemId);
      if (r.ok) {
        setSavedIds((prev) => {
          const next = new Set(prev);
          if (r.data.saved) next.add(itemId);
          else next.delete(itemId);
          return next;
        });
      }
    } finally {
      setSaveBusy(false);
    }
  }

  async function check(overrideConfidence?: Confidence) {
    const item = items[index];
    const effectiveConfidence = overrideConfidence ?? confidence;
    if (!item || selected.length === 0 || effectiveConfidence === null || skippable || deferredLocal || sending.current) return;
    sending.current = true;
    const checkStart = performance.now();
    checkStartedAt.current = checkStart;
    setBusy(true);
    setError(null);
    requestKey.current ??= newRequestKey();
    const payload = {
      itemId: item.itemId,
      versionId: item.versionId,
      selectedIndices: selected,
      confidence: effectiveConfidence,
      mode: ANSWER_MODE[mode],
      requestKey: requestKey.current,
    };

    const queueDeferredLocally = () => {
      if (preview || typeof window === 'undefined') {
        setError('Could not reach Recall. Try again.');
        return;
      }
      const scope = currentProfileScope();
      const list = enqueueOfflineAction(
        {
          idempotencyKey: payload.requestKey,
          type: 'answer',
          payload: {...payload, title: item.title},
        },
        window.localStorage,
        scope,
      );
      // Clear requestKey only after the answer is safely queued so duplicate submissions stay idempotent.
      requestKey.current = null;
      setQueuedCount(list.length);
      notifyOfflineStateChange();
      setSyncState('local');
      setDeferredLocal(true);
      setDeferredCount((n) => n + 1);
      setError(null);
    };

    try {
      const r = await act.answerAction(payload);
      sending.current = false;
      setBusy(false);
      reportPerf('answer', location.pathname, performance.now() - checkStart);
      if (!r.ok) {
        const isNetworkError = Boolean('networkError' in r && r.networkError);
        if (isNetworkError) {
          queueDeferredLocally();
          return;
        }
        const expired = Boolean('sessionExpired' in r && r.sessionExpired);
        if (expired && !preview && typeof window !== 'undefined') {
          const scope = currentProfileScope();
          const list = enqueueOfflineAction(
            {
              idempotencyKey: payload.requestKey,
              type: 'answer',
              payload: {...payload, title: item.title},
            },
            window.localStorage,
            scope,
          );
          requestKey.current = null;
          setQueuedCount(list.length);
          notifyOfflineStateChange();
          setSessionExpired(true);
          setSyncState('local');
        }
        setError(r.message);
        setSkippable('skippable' in r && Boolean(r.skippable));
        return;
      }
      requestKey.current = null;
      setSyncState('saved');
      setReveal(r.data);
      const ans: Answer = {title: item.title, correct: r.data.correct, sure: effectiveConfidence === 'sure'};
      setAnswers((list) => [...list, ans]);
      if (pagedRun) {
        setStretchAnswers((list) => [...list, ans]);
        setRunAnswered((n) => n + 1);
      }
    } catch {
      sending.current = false;
      setBusy(false);
      queueDeferredLocally();
    }
  }

  function advance() {
    requestKey.current = null;
    setError(null);
    setSkippable(false);
    setDeferredLocal(false);
    setSourcesOpen(false);
    setReportOpen(false);
    setSyncState(null);

    if (pagedRun) {
      const currentPaged = items[index] as PagedQuizItem | undefined;
      if (currentPaged?.posHash && typeof window !== 'undefined') {
        const cursor = formatCursor(currentPaged.posHash, currentPaged.itemId);
        resumeCursorRef.current = cursor;
        window.history.replaceState(null, '', buildRunUrl(window.location.href, pagedRun.seed, cursor, runOffset + index + 1));
      }
      const moreAhead = index + 1 < items.length || hasMore;
      setSelected([]);
      setConfidence(null);
      setReveal(null);

      if (!moreAhead) {
        setFinished(true);
        return;
      }

      const nextIndex = index + 1;
      setIndex(nextIndex);

      if (stretchAnswers.length >= pagedRun.checkpointSize) {
        setCheckpointOpen(true);
        return;
      }

      focusNewQuestion.current = true;
      return;
    }

    if (index + 1 < items.length) {
      focusNewQuestion.current = true;
      setIndex(index + 1);
      setSelected([]);
      setConfidence(null);
      setReveal(null);
    } else {
      setFinished(true);
    }
  }

  function keepGoing() {
    setStretchAnswers([]);
    setCheckpointOpen(false);
    focusNewQuestion.current = true;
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
          {summaryError ? <Button onClick={() => {setSummaryError(null); setSummaryRetry((n) => n + 1);}}>Try again</Button> : null}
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
        />
      );
    }
    return (
      <Summary
        mode={mode}
        extra={extra}
        answers={answers}
        diagnostic={diagnostic}
        preview={preview}
        nextHref={nextHref}
        backHref={backHref}
        bank={bank}
        deferredCount={deferredCount}
        queuedCount={queuedCount}
        sessionExpired={sessionExpired}
        useGuestRenewal={canRenewGuest || !canEmailSignIn}
        flushing={flushing}
        renewBusy={renewBusy}
        renewError={renewError}
        onFlush={() => void flushQueued()}
        onRenewGuest={() => void renewGuestAndFlush()}
        syncedResults={syncedResults}
        syncedVersionChanged={syncedVersionChanged}
        onDismissSyncSummary={() => {
          setSyncedResults([]);
          setSyncedVersionChanged([]);
        }}
      />
    );
  }

  const item = items[index];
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
  const progressDone = reveal || deferredLocal ? position + 1 : position;
  const dueText = shortDate(reveal?.dueOn);

  const pagedLeft = pagedRun ? remainingAfterCurrent(items.length, index, remainingAfterLoaded) : null;
  const pagedStatus = pagedRun && pagedLeft !== null
    ? `Question ${fmt(runOffset + index + 1)} · ${fmt(pagedLeft)} left in ${pagedRun.scopeName}`
    : undefined;
  // A stretch ends at the checkpoint or when the run runs out, whichever comes first.
  const stretchBefore = pagedRun ? Math.max(0, stretchAnswers.length - (reveal ? 1 : 0)) : 0;
  const pagedStretchDone = pagedRun ? stretchAnswers.length : progressDone;
  const pagedStretchTotal = pagedRun
    ? Math.max(1, Math.min(pagedRun.checkpointSize, stretchBefore + 1 + (pagedLeft ?? 0)))
    : total;
  const pagedStretchCurrent = pagedRun ? Math.min(stretchBefore, pagedStretchTotal - 1) : position;

  const hasMoreAfterCurrent = pagedRun ? (index + 1 < items.length || hasMore) : index + 1 < items.length;
  const hittingCheckpoint = Boolean(pagedRun && stretchAnswers.length >= pagedRun.checkpointSize && hasMoreAfterCurrent);
  const nextLabel = hittingCheckpoint
    ? 'See checkpoint'
    : hasMoreAfterCurrent
      ? 'Next question'
      : 'See result';

  return (
    <>
      <div className="student-stack focus-session q2-session" ref={questionRoot}>
        <FocusHeader
          label={`${pagedRun ? pagedRun.scopeName : (extra ? EXTRA_LABEL : LABEL[mode])} progress`}
          done={pagedStretchDone}
          current={Math.max(0, pagedStretchCurrent)}
          total={pagedStretchTotal}
          exitHref={pagedRun?.backHref ?? bank?.backHref}
          mode={mode}
          runStatus={pagedStatus}
        />
        <h1 className="sr-only">{title ?? (extra ? EXTRA_LABEL : LABEL[mode])}</h1>

        {queuedCount > 0 ? (
          <div className="mp-offline-banner" role="status" aria-live="polite">
            <div className="mp-offline-banner__row">
              <p className="ui-small">
                <strong>{queuedCount} {queuedCount === 1 ? 'answer is' : 'answers are'} queued locally.</strong>{' '}
                Kept on this device for 7 days until synced.
              </p>
              {sessionExpired ? (
                canRenewGuest || !canEmailSignIn ? (
                  <Button variant="primary" size="md" loading={renewBusy} onClick={() => void renewGuestAndFlush()}>
                    Renew guest session &amp; save {queuedCount} {queuedCount === 1 ? 'answer' : 'answers'}
                  </Button>
                ) : (
                  <LinkButton href="/sign-in" variant="secondary" size="md">
                    Sign in and save {queuedCount} {queuedCount === 1 ? 'answer' : 'answers'}
                  </LinkButton>
                )
              ) : (
                <Button variant="secondary" size="md" loading={flushing} onClick={() => void flushQueued()}>
                  Save {queuedCount} {queuedCount === 1 ? 'answer' : 'answers'} now
                </Button>
              )}
            </div>
            {renewError ? <p className="student-error" role="alert">{renewError}</p> : null}
          </div>
        ) : null}

        {syncedResults.length > 0 || syncedVersionChanged.length > 0 ? (
          <ReconnectSyncSummary
            syncedResults={syncedResults}
            versionChanged={syncedVersionChanged}
            onDismiss={() => {
              setSyncedResults([]);
              setSyncedVersionChanged([]);
            }}
          />
        ) : null}

        {!reveal ? (
          <div className="q2-meta-row">
            {item.subject ? <span className="q2-meta-row__subject">{item.subject}</span> : null}
            <ReviewProvenance basis={item.reviewBasis} />
          </div>
        ) : null}

        <QuestionView
          stem={item.stem}
          options={item.options}
          selected={selected}
          multiple={item.selectionKind === 'multiple'}
          stemRef={stem}
          stemLabel={pagedRun ? `Question ${runOffset + index + 1}` : `Question ${position + 1} of ${total}`}
          reviewBasis={item.reviewBasis}
          reviewedAt={item.reviewedAt}
          itemId={preview ? undefined : item.itemId}
          versionId={preview ? undefined : item.versionId}
          onSelect={(i) => {
            if (!reveal && !deferredLocal && !sending.current) setSelected((p) => chooseOption(p, i, item.selectionKind === 'multiple'));
          }}
          askConfidence
          confidence={confidence}
          onConfidence={(value) => {
            if (reveal || deferredLocal || sending.current) return;
            setConfidence(value);
          }}
          intervalPreview={intervalPreview}
          showShortcuts
          exam={exam}
          saved={savedIds.has(item.itemId)}
          onToggleSave={preview ? undefined : () => void toggleSave(item.itemId)}
          saveBusy={saveBusy}
          syncState={syncState}
          reveal={reveal}
          externalMetaControls
          sourcesOpen={sourcesOpen}
          reportOpen={reportOpen}
        />

        {showFirstNote && mode === 'diagnostic' && position === 0 ? (
          <FirstQuestionNote
            picked={selected.length > 0}
            revealed={Boolean(reveal)}
            correct={Boolean(reveal?.correct)}
            confidence={confidence}
          />
        ) : null}

        {reveal && mode === 'diagnostic' && !preview && position === 2 && total > 3 ? (
          <div className="q2-pause-row">
            <span className="ui-small student-muted">Three done. Stop after any answer; it’s kept.</span>
            <LinkButton href="/" variant="secondary">Stop for now</LinkButton>
          </div>
        ) : null}

        {reveal && !reveal.correct ? (
          <MissPicker
            key={item.itemId}
            itemId={item.itemId}
            conceptId={reveal.conceptId ?? item.conceptId}
            act={act}
            confidence={confidence}
          />
        ) : null}
      </div>

      <div className="student-sticky q2-sticky">
        {error ? <p className="student-error" role="alert">{error}</p> : null}
        {error && skippable && !reveal ? (
          <div className="student-cta-group">
            <Button variant="secondary" size="lg" className="student-cta" onClick={advance}>Skip this question</Button>
            <Button variant="ghost" onClick={() => window.location.reload()}>Refresh this set</Button>
          </div>
        ) : null}

        {deferredLocal && !reveal ? (
          <>
            <p className="ui-small student-muted" role="status" aria-live="polite">
              Saved on this device · Grading pending until you reconnect.
            </p>
            <Button size="lg" className="student-cta q2-sticky__btn" onClick={advance} aria-keyshortcuts="Enter">
              {nextLabel}
              <kbd className="mp-kbd mp-kbd--btn" aria-hidden="true">Enter</kbd>
            </Button>
          </>
        ) : reveal ? (
          <>
            <div className="q2-sticky__meta">
              <span className="q2-sticky__due">
                {dueText ? (
                  <>
                    <Clock size={15} strokeWidth={1.7} aria-hidden="true" />
                    <span>Review again {dueText}</span>
                  </>
                ) : null}
              </span>
              <span className="q2-sticky__actions">
                <button
                  type="button"
                  className="q2-sticky__link"
                  aria-expanded={sourcesOpen}
                  onClick={() => {
                    setSourcesOpen((v) => !v);
                    setReportOpen(false);
                  }}
                >
                  Sources
                </button>
                {!preview ? (
                  <button
                    type="button"
                    className="q2-sticky__link"
                    aria-expanded={reportOpen}
                    onClick={() => {
                      setReportOpen((v) => !v);
                      setSourcesOpen(false);
                    }}
                  >
                    <Flag size={14} strokeWidth={1.7} aria-hidden="true" />
                    <span>Report</span>
                  </button>
                ) : null}
              </span>
            </div>
            <Button size="lg" className="student-cta q2-sticky__btn" onClick={advance} aria-keyshortcuts="Enter">
              {nextLabel}
              <kbd className="mp-kbd mp-kbd--btn" aria-hidden="true">Enter</kbd>
            </Button>
          </>
        ) : (
          <Button
            size="lg"
            className="student-cta q2-sticky__btn"
            disabled={selected.length === 0 || confidence === null || skippable}
            loading={busy}
            onClick={() => void check()}
            aria-keyshortcuts="Enter"
          >
            Check answer
            <kbd className="mp-kbd mp-kbd--btn" aria-hidden="true">Enter</kbd>
          </Button>
        )}
      </div>
    </>
  );
}

const REASONS = [
  {value: 'didnt_know', label: 'Didn’t know'},
  {value: 'mixed_up', label: 'Mixed it up'},
  {value: 'misread', label: 'Misread'},
  {value: 'trap', label: 'Fell for a trap'},
] as const;

/** After a wrong answer: 2x2 grid of one-tap reason chips. */
export function MissPicker({
  itemId,
  conceptId,
  act,
}: {
  itemId: string;
  conceptId?: string;
  act: typeof realActions;
  confidence?: Confidence | null;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [contrast, setContrast] = useState<ContrastCard | null>(null);

  // A second miss on either look-alike concept within 30 days offers the card without a tag.
  useEffect(() => {
    if (!conceptId) return;
    let alive = true;
    void act.contrastCardAfterMissesAction(conceptId).then((c) => {
      if (alive && c.ok && c.data) setContrast((prev) => prev ?? c.data);
    });
    return () => { alive = false; };
  }, [act, conceptId]);

  async function pick(reason: (typeof REASONS)[number]['value']) {
    if (picked === reason) return;
    const before = picked;
    setPicked(reason);
    setNote(null);
    const r = await act.tagMissAction(itemId, reason);
    if (!r.ok) {
      setPicked(before);
      setNote(`Not saved. ${r.message}`);
      return;
    }
    setNote('Noted.');
    if (reason === 'mixed_up' && conceptId) {
      const c = await act.contrastCardForConceptAction(conceptId);
      if (c.ok && c.data) setContrast(c.data);
    }
  }
  return (
    <div className="q2-miss" role="group" aria-labelledby={`miss-${itemId}`}>
      <p id={`miss-${itemId}`} className="q2-miss__title">
        Why did you miss it? <span className="q2-miss__hint">One tap</span>
      </p>
      <div className="q2-miss__grid">
        {REASONS.map((r) => (
          <button
            key={r.value}
            type="button"
            className="q2-miss__chip"
            aria-pressed={picked === r.value}
            onClick={() => void pick(r.value)}
          >
            <MissReasonGlyph reason={r.value} size={16} />
            <span>{r.label}</span>
          </button>
        ))}
      </div>
      {note ? <p className="q2-miss__note" aria-live="polite">{note}</p> : null}
      {contrast ? (
        <p className="ui-small">
          Compare look-alikes:{' '}
          <Link href={`/contrast/${contrast.cardId}`}>
            {contrast.titleA} vs {contrast.titleB}
          </Link>
        </p>
      ) : null}
    </div>
  );
}

function PagedCheckpointSummary({
  answers,
  runAnswered,
  leftInScope,
  scopeName,
  backHref,
  onKeepGoing,
}: {
  answers: Answer[];
  runAnswered: number;
  leftInScope: number;
  scopeName: string;
  backHref: string;
  onKeepGoing: () => void;
}) {
  const right = answers.filter((a) => a.correct).length;
  const sureWrong = [...new Set(answers.filter((a) => !a.correct && a.sure).map((a) => a.title))];

  return (
    <div className="student-stack focus-session">
      <FocusHeader label={`${scopeName} checkpoint`} exitHref={backHref} mode="bank" />
      <ExaminerScoreMark score={right} total={answers.length} />
      <h1 className="student-h1">{right} of {answers.length} right.</h1>
      <p className="student-muted ui-num">
        {fmt(runAnswered)} answered in this run · {fmt(leftInScope)} left in {scopeName}.
      </p>
      <AnswerStrip answers={answers} />
      {sureWrong.length > 0 ? (
        <p>
          {sureWrong.length === 1 ? '1 trap' : `${sureWrong.length} traps`}: you were sure but wrong on {sureWrong.join(', ')}. {sureWrong.length === 1 ? 'It comes' : 'They come'} back tomorrow.
        </p>
      ) : null}
      <div className="student-cta-group">
        <Button size="lg" className="student-cta" onClick={onKeepGoing}>
          Keep going
        </Button>
        <LinkButton href={backHref} variant="secondary" size="lg" className="student-cta">
          Stop here
        </LinkButton>
      </div>
    </div>
  );
}

function ReconnectSyncSummary({
  syncedResults,
  versionChanged,
  onDismiss,
}: {
  syncedResults: SyncedAnswerSummary[];
  versionChanged: SyncedVersionNotice[];
  onDismiss: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const rightCount = syncedResults.filter((r) => r.correct).length;
  const wrongCount = syncedResults.length - rightCount;

  return (
    <section className="mp-sync-summary" role="status" aria-live="polite" aria-label="Reconnect sync summary">
      <div className="mp-offline-banner__row">
        <div>
          {syncedResults.length > 0 ? (
            <p className="ui-small">
              <strong>
                Synced {syncedResults.length} queued {syncedResults.length === 1 ? 'answer' : 'answers'}:
              </strong>{' '}
              {rightCount} right, {wrongCount} wrong.
            </p>
          ) : null}
          {versionChanged.length > 0 ? (
            <p className="ui-small">
              <strong>
                {versionChanged.length} {versionChanged.length === 1 ? 'question was updated' : 'questions were updated'} while you were offline.
              </strong>{' '}
              Answer {versionChanged.length === 1 ? 'the new version' : 'the new versions'} again.
            </p>
          ) : null}
        </div>
        <div className="student-actions-row">
          {syncedResults.length > 0 || versionChanged.length > 0 ? (
            <Button
              variant="secondary"
              size="md"
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? 'Hide details' : 'Review synced items'}
            </Button>
          ) : null}
          <Button variant="ghost" size="md" onClick={onDismiss}>
            Dismiss
          </Button>
        </div>
      </div>

      {expanded ? (
        <ul className="mp-sync-summary__list">
          {syncedResults.map((res, idx) => (
            <li key={`${res.itemId}-${idx}`} className="mp-sync-summary__item">
              <div>
                <p className="ui-small">
                  <strong>{res.correct ? 'Right' : 'Wrong'}</strong> · {res.title}
                </p>
                {res.dueOn ? (
                  <p className="ui-small student-muted">Review again {shortDate(res.dueOn)}</p>
                ) : null}
              </div>
              <Link href={`/practice?item=${res.itemId}`} className="ui-small">
                Practise again
              </Link>
            </li>
          ))}
          {versionChanged.map((vc, idx) => (
            <li key={`vc-${vc.itemId}-${idx}`} className="mp-sync-summary__item">
              <div>
                <p className="ui-small">
                  <strong>Version changed</strong> · {vc.title}
                </p>
                <p className="ui-small student-muted">Previous version was not graded.</p>
              </div>
              {vc.itemId ? (
                <Link href={`/practice?item=${vc.itemId}`} className="ui-small">
                  Answer updated question
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function Summary({
  mode,
  answers,
  diagnostic,
  preview,
  nextHref = '/bank',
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
}) {
  const right = answers.filter((a) => a.correct).length;
  const sureWrong = [...new Set(answers.filter((a) => !a.correct && a.sure).map((a) => a.title))];

  if (mode === 'bank') return <BankSummary answers={answers} nextHref={nextHref} backHref={backHref} bank={bank} />;

  if ((mode === 'diagnostic' || mode === 'recheck') && !preview && !diagnostic?.result?.finishedAt) {
    return (
      <div className="student-stack focus-session">
        <FocusHeader label={LABEL[mode]} mode={mode} />
        <h1 className="student-h1">Your check is still in progress</h1>
        <p>There are questions left in your saved set.</p>
        <a className={buttonClassName('primary', 'lg', 'student-cta')} href={mode === 'recheck' ? '/recheck' : '/diagnostic'}>Resume your check</a>
      </div>
    );
  }

  if (mode === 'daily' && answers.length === 0 && (deferredCount > 0 || queuedCount > 0 || syncedResults.length > 0 || syncedVersionChanged.length > 0)) {
    return (
      <div className="student-stack focus-session">
        <FocusHeader label={LABEL.daily} mode="daily" />
        <h1 className="student-h1">
          {queuedCount > 0
            ? `Saved ${queuedCount} ${queuedCount === 1 ? 'answer' : 'answers'} offline.`
            : 'Offline answers synced.'}
        </h1>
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
          <ReconnectSyncSummary
            syncedResults={syncedResults}
            versionChanged={syncedVersionChanged}
            onDismiss={onDismissSyncSummary}
          />
        ) : null}
        <div className="student-cta-group">
          <LinkButton href="/" size="lg" className="student-cta">Back to home</LinkButton>
          <LinkButton href="/practice" variant="secondary" size="lg" className="student-cta">Open Today’s paper</LinkButton>
        </div>
      </div>
    );
  }

  if (mode === 'daily' && answers.length === 0) {
    return (
      <div className="student-stack focus-session">
        <FocusHeader label={LABEL.daily} mode="daily" />
        <h1 className="student-h1">You have answered everything available.</h1>
        <p className="student-muted">
          New questions appear as they pass review. Questions you missed come back tomorrow; ones you knew come back later.
        </p>
        <div className="student-cta-group">
          <LinkButton href="/" size="lg" className="student-cta">Back to home</LinkButton>
          <LinkButton href="/bank" variant="secondary" size="lg" className="student-cta">Practise a subject</LinkButton>
        </div>
      </div>
    );
  }

  const shownRight = diagnostic?.result ? diagnostic.result.correct : right;
  const shownTotal = diagnostic?.result ? diagnostic.result.answered : answers.length;
  const byConf = diagnostic?.result?.byConfidence;
  const weakestSubjects = (diagnostic?.result?.bySubject ?? [])
    .slice()
    .sort((a, b) => (a.answered ? a.correct / a.answered : 1) - (b.answered ? b.correct / b.answered : 1))
    .slice(0, 3);

  return (
    <div className="student-stack focus-session">
      <FocusHeader label={LABEL[mode]} mode={mode} />
      {shownTotal > 0 ? <ExaminerScoreMark score={shownRight} total={shownTotal} /> : null}
      {mode === 'diagnostic' ? (
        <>
          <h1 className="student-h1">Your starting line: {shownRight} of {shownTotal} right.</h1>
          <p className="student-muted">Today’s paper is built from these answers. Recheck opens 30 days from today so you can see what stuck on the same questions.</p>
          {byConf ? (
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
          <p className="student-muted">Your exam sets the marking. <Link href="/settings" className="student-link">Pick NEET-PG or INI-CET in Settings</Link>.</p>
          {diagnostic?.result && diagnostic.result.answered < diagnostic.result.total ? (
            <p className="student-muted">{diagnostic.result.total - diagnostic.result.answered} questions were not scored because their versions were no longer available.</p>
          ) : null}
        </>
      ) : mode === 'recheck' ? (
        <>
          <h1 className="student-h1">Recheck done.</h1>
          <p>{shownRight} of {shownTotal} checked answers right across all sittings.</p>
          <PairedRecall comparison={diagnostic?.comparison ?? null} />
        </>
      ) : (
        <>
          {mode === 'daily' && !extra ? <p className="ui-caption student-muted">Today’s paper is done.</p> : null}
          <h1 className="student-h1">{right} of {answers.length} right.</h1>
          <p className="student-muted">Missed questions come back tomorrow. Ones you knew come back later, further apart.</p>
        </>
      )}
      {answers.length > 0 ? <AnswerStrip answers={answers} /> : null}
      {sureWrong.length > 0 ? (
        <p>
          {sureWrong.length === 1 ? '1 trap' : `${sureWrong.length} traps`}: you were sure but wrong on {sureWrong.join(', ')}. {sureWrong.length === 1 ? 'It comes' : 'They come'} back tomorrow.
        </p>
      ) : null}
      <div className="student-cta-group">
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
          <LinkButton href="/practice?extra=1" variant="secondary" size="lg" className="student-cta">{extra ? 'Another extra set' : 'Extra practice'}</LinkButton>
        ) : mode === 'diagnostic' ? (
          <LinkButton href="/progress" variant="secondary" size="lg" className="student-cta">See my mark sheet</LinkButton>
        ) : (
          <LinkButton href="/bank" variant="secondary" size="lg" className="student-cta">Practise a subject</LinkButton>
        )}
      </div>
    </div>
  );
}

const fmt = (x: number) => x.toLocaleString('en-IN');

function BankSummary({
  answers,
  runAnswered,
  runWrong,
  heldInScope = 0,
  nextHref = '/bank',
  backHref = '/bank',
  bank,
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
}) {
  const right = answers.filter((a) => a.correct).length;
  const filter = bank?.filter ?? 'all';
  const startLeft = bank?.left ?? null;
  const left = startLeft === null ? Infinity : Math.max(0, startLeft - (filter === 'wrong' ? right : answers.length));
  const back = bank?.backHref ?? backHref;
  const backLabel = bank?.backLabel ?? 'Back';
  const scope = bank?.scopeName ?? 'this set';
  const nextConcept = bank?.nextConcept ?? null;
  const again = bank?.againHref ?? null;

  const steps = (
    <div className="student-cta-group">
      {left > 0 ? (
        <a href={nextHref} className={buttonClassName('primary', 'lg', 'student-cta')}>
          {left === Infinity ? 'Next 20 questions' : `Next ${fmt(Math.min(20, left))} ${Math.min(20, left) === 1 ? 'question' : 'questions'}`}
        </a>
      ) : null}
      {left === 0 && nextConcept ? (
        <a href={nextConcept.href} className={buttonClassName('primary', 'lg', 'student-cta')}>Next concept: {nextConcept.title}</a>
      ) : null}
      {left === 0 && again ? (
        <a href={again} className={buttonClassName(nextConcept ? 'secondary' : 'primary', 'lg', 'student-cta')}>Practise {scope} again</a>
      ) : null}
      <LinkButton href={back} variant="secondary" size="lg" className="student-cta">{backLabel}</LinkButton>
    </div>
  );

  if (answers.length === 0) {
    return (
      <div className="student-stack focus-session">
        <FocusHeader label={LABEL.bank} exitHref={back} mode="bank" />
        <h1 className="student-h1">{filter === 'wrong' ? 'No mistakes to fix here.' : filter === 'unseen' ? `You have answered every question in ${scope}.` : 'No questions here.'}</h1>
        {heldInScope > 0 ? (
          <p className="student-muted">
            {heldInScope === 1 ? '1 question here is' : `${fmt(heldInScope)} questions here are`} in your unfinished baseline or recheck, so {heldInScope === 1 ? 'it is' : 'they are'} held back until you finish it.{' '}
            <Link href="/" className="student-link">Back to Home</Link>
          </p>
        ) : (
          <p className="student-muted">{filter === 'all' ? 'Nothing matches this choice. Pick a different subject or concept.' : 'Pick what to do next.'}</p>
        )}
        {steps}
      </div>
    );
  }

  return (
    <div className="student-stack focus-session">
      <FocusHeader label={LABEL.bank} exitHref={back} mode="bank" />
      <ExaminerScoreMark score={right} total={answers.length} />
      <h1 className="student-h1">{right} of {answers.length} right.</h1>
      {runAnswered && runAnswered > answers.length ? (
        <p className="student-muted ui-num">{fmt(runAnswered)} answered in this run.</p>
      ) : null}
      <AnswerStrip answers={answers} />
      <p className="student-muted">
        {left === 0
          ? filter === 'wrong'
            ? runWrong && runWrong > 0
              ? `You have been through every mistake in ${scope}. ${fmt(runWrong)} ${runWrong === 1 ? 'is' : 'are'} still wrong and ${runWrong === 1 ? 'comes' : 'come'} back in today’s paper.`
              : `That clears the mistakes in ${scope}.`
            : `You have answered every question in ${scope}.`
          : left === Infinity
            ? 'Missed questions also come back in today’s paper.'
            : `${fmt(left)} ${filter === 'wrong' ? 'to fix' : 'new'} left in ${scope}. Missed questions also come back in today’s paper.`}
      </p>
      {steps}
    </div>
  );
}
