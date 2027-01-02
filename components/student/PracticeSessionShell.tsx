'use client';

import {useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode, type Ref} from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {Button, LinkButton} from '../ui/Button';
import {useAnnouncer} from '../ui/LiveRegion';
import type {Confidence, ConfidencePreview} from '../ui/ConfidenceStrip';
import type {ContrastCard, Graded} from '../../lib/traps';
import type {TextRange} from '../../lib/question-tools';
import type {SessionMode} from '../svg/ExamPrimitives';
import {MissReasonGlyph} from '../svg/ExamPrimitives';
import {formatReviewDue, getSubmitButtonLabel} from '../../lib/practice-session';
import {shouldFetchContrastAfterMisses} from '../../lib/custom-runs';
import {todayLocal} from './format';
import {FocusHeader, type FocusHeaderLiveTimer, type FocusSegmentState} from './FocusHeader';
import {LazyPanelBoundary, preloadWhenOnline} from './LazyPanelBoundary';
import {PracticeStickyFooter, type PracticeFooterDraftGuard} from './PracticeStickyFooter';
import {QuestionView, SourcesList, reviewSources} from './QuestionView';
import type {HighlightSyncStatus} from './useQuestionHighlights';
import {useShortcutsEnabled} from './shortcuts-pref';
import {SessionActionBanner, type SessionActionBannerData} from './SessionActionBanner';
import type {
  PendingPracticeDraftAction,
  PracticeDraftGuardOptions,
  PracticeSessionShellBundle,
} from './usePracticeSession';
import type {StudentActions} from './actions';

const loadQuestionIssueForm = () =>
  import('./QuestionIssueForm').then((mod) => mod.QuestionIssueForm);

const loadQuestionNoteEditor = () =>
  import('./QuestionNoteEditor').then((mod) => mod.QuestionNoteEditor);

const loadCardHistoryPanel = () =>
  import('./CardHistoryPanel').then((mod) => mod.CardHistoryPanel);

const PanelLoading = () => (
  <p className="ui-small student-muted">
    Loading…
  </p>
);

const LazyQuestionIssueForm = dynamic(loadQuestionIssueForm, {
  ssr: false,
  loading: PanelLoading,
});

const LazyQuestionNoteEditor = dynamic(loadQuestionNoteEditor, {
  ssr: false,
  loading: PanelLoading,
});

const LazyCardHistoryPanel = dynamic(loadCardHistoryPanel, {
  ssr: false,
  loading: PanelLoading,
});

const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const localDate = (date?: string | null) =>
  date && /^\d{4}-\d{2}-\d{2}(?:$|T)/.test(date) ? date.slice(0, 10) : null;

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
  initialContrastCard,
}: {
  itemId: string;
  conceptId?: string;
  act: StudentActions;
  confidence?: Confidence | null;
  initialContrastCard?: ContrastCard | null;
}) {
  const {announceAssertive, announcePolite} = useAnnouncer();
  const [picked, setPicked] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [contrast, setContrast] = useState<ContrastCard | null>(() => initialContrastCard ?? null);

  // Rolling-deploy fallback: only fetch when the reveal payload omitted contrastCard.
  useEffect(() => {
    if (!shouldFetchContrastAfterMisses(initialContrastCard, conceptId) || !conceptId) return;
    let alive = true;
    void act.contrastCardAfterMissesAction(conceptId).then((c) => {
      if (alive && c.ok && c.data) setContrast((prev) => prev ?? c.data);
    });
    return () => {
      alive = false;
    };
  }, [act, conceptId, initialContrastCard]);

  async function pick(reason: (typeof REASONS)[number]['value']) {
    if (picked === reason) return;
    const before = picked;
    setPicked(reason);
    setNote(null);
    const r = await act.tagMissAction(itemId, reason);
    if (!r.ok) {
      const msg = `Not saved. ${r.message}`;
      setPicked(before);
      setNote(msg);
      announceAssertive(msg);
      return;
    }
    setNote('Noted.');
    announcePolite('Noted.');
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
      {note ? (
        <p className="q2-miss__note">
          {note}
        </p>
      ) : null}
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

export type PracticeSessionShellProps = {
  headerLabel: string;
  done: number;
  current?: number;
  total: number;
  navigableStart?: number;
  navigableCount?: number;
  disabledIndices?: ReadonlyArray<number>;
  segmentStates?: ReadonlyArray<FocusSegmentState>;
  draftSegments?: ReadonlyArray<boolean>;
  onSelectQuestion?: (index: number) => void;
  onJumpToItem?: (itemId: string) => void;
  exitHref?: string;
  onExitClick?: (e: MouseEvent<HTMLAnchorElement>) => void;
  exitNotice?: string | null;
  mode: SessionMode;
  runStatus?: string;
  elapsedMs?: number | null;
  liveTimer?: FocusHeaderLiveTimer;
  countdownMs?: number | null;
  targetSeconds?: number;
  revealedElapsedMs?: number | null;
  srHeading: string;

  /** Compact single-line context bar: subject, optional concept title, and provenance badge. */
  subject?: string | null;
  contextTitle?: string | null;
  provenance?: ReactNode;

  /** Question props */
  itemId: string;
  versionId: string;
  conceptId?: string;
  stem: string;
  options: string[];
  selected: number[];
  eliminated?: readonly number[];
  highlights?: readonly TextRange[];
  rationaleHighlights?: Readonly<Record<string, readonly TextRange[]>>;
  highlightSyncStatus?: HighlightSyncStatus;
  multiple: boolean;
  stemRef?: Ref<HTMLHeadingElement>;
  stemLabel: string;
  reviewBasis: 'ai' | 'clinician' | null;
  reviewedAt: string | null;
  askConfidence: boolean;
  confidence: Confidence | null;
  onSelect: (index: number) => void;
  onToggleEliminate?: (index: number) => void;
  onChangeHighlights?: (next: TextRange[]) => void;
  onChangeRationaleHighlights?: (optionIndex: number, next: TextRange[]) => void;
  onAddToNote?: (selectedText: string, currentDraft?: string | null) => void;
  noteCaptureNotice?: string | null;
  noteAppendRequest?: {id: number; itemId: string; text: string; message?: string | null} | null;
  onConfidence: (value: Confidence) => void;
  reveal: Graded | null;
  exam?: 'neetpg' | 'inicet';
  preview?: boolean;
  showShortcuts?: boolean;

  /** Shared hook state */
  act: StudentActions;
  intervalPreview: ConfidencePreview | null;
  session: PracticeSessionShellBundle;
  syncSummary?: ReactNode;

  /** Mode-specific content rendered below QuestionView and above MissPicker. */
  afterQuestion?: ReactNode;

  /** Sticky footer controls */
  error: string | null;
  actionNotice?: string | null;
  actionBanner?: SessionActionBannerData | null;
  onUndoBanner?: () => void;
  onDismissBanner?: () => void;
  canUndo?: boolean;
  canBury?: boolean;
  canSuspend?: boolean;
  actionBusy?: 'undo' | 'bury' | 'suspend' | null;
  onUndo?: () => void;
  onBury?: () => void;
  onSuspend?: () => void;
  skippable: boolean;
  skippableActions?: ReactNode;
  busy: boolean;
  canPrev?: boolean;
  onPrev?: () => void;
  onCheck: () => void;
  onNext: () => void;
  nextExitsSession?: boolean;
  nextLabel: string;
  checkLabel?: string;
};

export function PracticeSessionShell({
  headerLabel,
  done,
  current,
  total,
  navigableStart,
  navigableCount,
  disabledIndices,
  segmentStates,
  draftSegments,
  onSelectQuestion,
  onJumpToItem,
  exitHref,
  onExitClick,
  exitNotice,
  mode,
  runStatus,
  elapsedMs,
  liveTimer,
  countdownMs,
  targetSeconds,
  revealedElapsedMs,
  srHeading,
  subject,
  contextTitle,
  provenance,
  itemId,
  versionId,
  conceptId,
  stem,
  options,
  selected,
  eliminated,
  highlights,
  rationaleHighlights,
  highlightSyncStatus = 'idle',
  multiple,
  stemRef,
  stemLabel,
  reviewBasis,
  reviewedAt,
  askConfidence,
  confidence,
  onSelect,
  onToggleEliminate,
  onChangeHighlights,
  onChangeRationaleHighlights,
  onAddToNote,
  noteCaptureNotice = null,
  noteAppendRequest = null,
  onConfidence,
  reveal,
  exam = 'neetpg',
  preview = false,
  showShortcuts,
  act,
  intervalPreview,
  session,
  syncSummary,
  afterQuestion,
  error,
  actionNotice,
  actionBanner,
  onUndoBanner,
  onDismissBanner,
  canUndo = false,
  canBury = false,
  canSuspend = false,
  actionBusy = null,
  onUndo,
  onBury,
  onSuspend,
  skippable,
  skippableActions,
  busy,
  canPrev,
  onPrev,
  onCheck,
  onNext,
  nextExitsSession = false,
  nextLabel,
  checkLabel = 'Check answer',
}: PracticeSessionShellProps) {
  const router = useRouter();
  const {
    questionRoot,
    saved,
    onToggleSave,
    saveBusy,
    saveError = null,
    bookmarkTags,
    assignedTags,
    tagBusyByKey,
    tagError,
    onToggleTag,
    onCreateTag,
    queuedCount,
    queuedVersionChanged,
    sessionExpired,
    useGuestRenewal = false,
    renewBusy = false,
    renewError = null,
    onRenewGuest,
    deferredLocal = false,
    syncState,
    flushing,
    onFlushQueued,
    sourcesOpen,
    reportOpen,
    noteOpen = false,
    historyOpen = false,
    note = null,
    noteBusy = false,
    noteError = null,
    onToggleSources,
    onToggleReport,
    onToggleNote,
    onToggleHistory,
    onSaveNote,
    activeNoteDraft = null,
    activeReportDraft = null,
    hasUnsavedNote = false,
    hasUnsavedReport = false,
    unsavedDraftItemIds = [],
    onChangeNoteDraft,
    onChangeReportDraft,
    onDiscardNoteDraft,
    onDiscardReportDraft,
    onDiscardCardDrafts,
    onDiscardAllDrafts,
    guardAction,
    registerDraftGuard,
  } = session;
  const resolvedAssignedTags = assignedTags ?? reveal?.tags ?? [];
  const resolvedNote = note ?? reveal?.note ?? null;
  const [shortcutsEnabled] = useShortcutsEnabled();
  const effectiveShowShortcuts = showShortcuts ?? shortcutsEnabled;
  const dueText = formatReviewDue(reveal?.dueOn, typeof window !== 'undefined' ? todayLocal() : null);
  const canSubmit = !skippable && selected.length > 0 && (!askConfidence || confidence !== null);
  const submitLabel = getSubmitButtonLabel({
    selectedCount: selected.length,
    askConfidence,
    confidence,
    checkLabel,
  });
  const [pendingAction, setPendingAction] = useState<PendingPracticeDraftAction | null>(null);
  const [openMenuRequest, setOpenMenuRequest] = useState(0);
  const autoOpenDraftItemIdRef = useRef<string | null>(null);
  const appliedAppendIdRef = useRef(0);
  const [NoteEditor, setNoteEditor] = useState(() => LazyQuestionNoteEditor);
  const [IssueForm, setIssueForm] = useState(() => LazyQuestionIssueForm);
  const [HistoryPanel, setHistoryPanel] = useState(() => LazyCardHistoryPanel);
  const retryNoteEditor = useCallback(() => {
    setNoteEditor(() => dynamic(loadQuestionNoteEditor, {ssr: false, loading: PanelLoading}));
  }, []);
  const retryIssueForm = useCallback(() => {
    setIssueForm(() => dynamic(loadQuestionIssueForm, {ssr: false, loading: PanelLoading}));
  }, []);
  const retryHistoryPanel = useCallback(() => {
    setHistoryPanel(() => dynamic(loadCardHistoryPanel, {ssr: false, loading: PanelLoading}));
  }, []);

  useEffect(() => {
    if (!registerDraftGuard) return;
    registerDraftGuard((pending) => {
      setPendingAction(pending);
    });
    return () => registerDraftGuard(null);
  }, [registerDraftGuard]);

  useEffect(() => {
    setPendingAction(null);
  }, [itemId]);

  useEffect(() => {
    if (!pendingAction) return;
    const stillDirty =
      pendingAction.scope === 'session'
        ? unsavedDraftItemIds.length > 0
        : hasUnsavedNote || hasUnsavedReport;
    if (!stillDirty) setPendingAction(null);
  }, [hasUnsavedNote, hasUnsavedReport, pendingAction, unsavedDraftItemIds.length]);

  const openActiveDraftPanel = useCallback(() => {
    if (hasUnsavedNote && !hasUnsavedReport) {
      if (!noteOpen) onToggleNote?.();
    } else if (hasUnsavedReport && !hasUnsavedNote) {
      if (!reportOpen) onToggleReport();
    } else {
      setOpenMenuRequest((n) => n + 1);
    }
  }, [hasUnsavedNote, hasUnsavedReport, noteOpen, onToggleNote, onToggleReport, reportOpen]);

  useEffect(() => {
    if (autoOpenDraftItemIdRef.current !== itemId) return;
    if (!hasUnsavedNote && !hasUnsavedReport) return;
    autoOpenDraftItemIdRef.current = null;
    openActiveDraftPanel();
  }, [hasUnsavedNote, hasUnsavedReport, itemId, openActiveDraftPanel]);

  const runGuardedAction = useCallback(
    (options: PracticeDraftGuardOptions, proceed: () => void) => {
      if (guardAction) {
        guardAction(options, proceed);
        return;
      }
      proceed();
    },
    [guardAction],
  );

  const canKeepDraftOnMove = Boolean(onPrev || onSelectQuestion);
  const guardedOnNext = useCallback(() => {
    runGuardedAction(
      {
        intent: nextExitsSession ? 'finish' : 'next',
        scope: nextExitsSession ? 'session' : 'card',
        allowKeepDraft: !nextExitsSession && canKeepDraftOnMove,
      },
      onNext,
    );
  }, [canKeepDraftOnMove, nextExitsSession, onNext, runGuardedAction]);

  const guardedOnPrev = onPrev
    ? () => {
        runGuardedAction({intent: 'prev', scope: 'card', allowKeepDraft: true}, onPrev);
      }
    : undefined;

  const guardedOnUndo = onUndo
    ? () => {
        runGuardedAction({intent: 'undo', scope: 'card', allowKeepDraft: false}, onUndo);
      }
    : undefined;

  const guardedOnBury = onBury
    ? () => {
        runGuardedAction(
          {intent: 'bury', scope: nextExitsSession ? 'session' : 'card', allowKeepDraft: false},
          onBury,
        );
      }
    : undefined;

  const guardedOnSuspend = onSuspend
    ? () => {
        runGuardedAction(
          {intent: 'suspend', scope: nextExitsSession ? 'session' : 'card', allowKeepDraft: false},
          onSuspend,
        );
      }
    : undefined;

  const guardedOnSelectQuestion = onSelectQuestion
    ? (targetIndex: number) => {
        if (targetIndex === current) return;
        runGuardedAction({intent: 'navigate', scope: 'card', allowKeepDraft: true}, () => {
          onSelectQuestion(targetIndex);
        });
      }
    : undefined;

  const resolvedExitHref = exitHref ?? '/';
  const guardedOnExitClick = useCallback(
    (e: MouseEvent<HTMLAnchorElement>) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      if (unsavedDraftItemIds.length === 0) {
        onExitClick?.(e);
        return;
      }
      e.preventDefault();
      const proceedExit = () => {
        if (onExitClick) {
          let handled = false;
          onExitClick({
            preventDefault() {
              handled = true;
            },
          } as MouseEvent<HTMLAnchorElement>);
          if (handled) return;
        }
        router.push(resolvedExitHref);
      };
      runGuardedAction({intent: 'exit', scope: 'session', allowKeepDraft: false}, proceedExit);
    },
    [onExitClick, resolvedExitHref, router, runGuardedAction, unsavedDraftItemIds.length],
  );

  const activeDraftMessage =
    hasUnsavedNote && hasUnsavedReport
      ? 'Unsaved note and report drafts for this card'
      : hasUnsavedNote
        ? 'Unsaved note draft for this card'
        : 'Unsaved issue report for this card';

  const draftGuard: PracticeFooterDraftGuard | null = pendingAction
    ? {
        message:
          pendingAction.scope === 'session'
            ? unsavedDraftItemIds.length > 1
              ? `Unsaved drafts on ${unsavedDraftItemIds.length} cards in this session`
              : !(hasUnsavedNote || hasUnsavedReport)
                ? 'Unsaved draft on 1 earlier card in this session'
                : activeDraftMessage
            : activeDraftMessage,
        allowKeepDraft: pendingAction.allowKeepDraft,
        onReview: () => {
          setPendingAction(null);
          if (hasUnsavedNote || hasUnsavedReport) {
            openActiveDraftPanel();
            return;
          }
          const firstDirtyItemId = unsavedDraftItemIds[0];
          if (firstDirtyItemId && onJumpToItem) {
            autoOpenDraftItemIdRef.current = firstDirtyItemId;
            onJumpToItem(firstDirtyItemId);
          }
        },
        onKeepAndContinue: pendingAction.allowKeepDraft
          ? () => {
              const action = pendingAction;
              setPendingAction(null);
              action.proceed();
            }
          : undefined,
        onDiscardAndContinue: () => {
          const action = pendingAction;
          setPendingAction(null);
          if (action.scope === 'session') {
            onDiscardAllDrafts?.();
          } else {
            onDiscardCardDrafts?.();
          }
          action.proceed();
        },
        onCancel: () => {
          setPendingAction(null);
        },
      }
    : null;

  const revealSources = reviewSources(reveal?.sources);
  const reviewed = localDate(reviewedAt);
  const shownVersion = reveal?.versionId ?? (preview ? undefined : versionId);
  const canReport = Boolean(
    reveal && !preview && itemId && versionId && UUID_RE.test(itemId) && UUID_RE.test(versionId) && reveal.versionId === versionId,
  );

  useEffect(() => {
    if (!reveal) return;
    if (onSaveNote) preloadWhenOnline(loadQuestionNoteEditor);
    if (canReport) preloadWhenOnline(loadQuestionIssueForm);
  }, [reveal, onSaveNote, canReport]);

  const notePanel =
    reveal && onSaveNote ? (
      <LazyPanelBoundary label="Personal note" onRetry={retryNoteEditor}>
        <NoteEditor
          key={itemId}
          note={resolvedNote}
          busy={noteBusy}
          error={noteError}
          externalStatus={noteCaptureNotice}
          appendRequest={noteAppendRequest && noteAppendRequest.itemId === itemId ? noteAppendRequest : null}
          appliedAppendIdRef={appliedAppendIdRef}
          onSave={onSaveNote}
          onClose={onToggleNote}
          autoFocus
          label="Personal note"
          initialDraft={activeNoteDraft}
          onDraftChange={(text) => {
            onChangeNoteDraft?.(text);
          }}
        />
      </LazyPanelBoundary>
    ) : null;
  const historyPanel =
    itemId && onToggleHistory ? (
      <LazyPanelBoundary label="Scheduling and history" onRetry={retryHistoryPanel}>
        <HistoryPanel key={itemId} itemId={itemId} act={act} />
      </LazyPanelBoundary>
    ) : null;
  const sourcesPanel = reveal ? (
    <section className="q2-more-sheet__panel" aria-label="Review and sources">
      <SourcesList
        reviewBasis={reviewBasis}
        reviewed={reviewed}
        shownVersion={shownVersion}
        sources={revealSources}
      />
    </section>
  ) : null;
  const reportPanel =
    reveal && !preview ? (
      <section className="q2-more-sheet__panel" aria-label="Report question issue">
        {canReport ? (
          <LazyPanelBoundary label="Issue report form" onRetry={retryIssueForm}>
            <IssueForm
              key={versionId}
              itemId={itemId}
              versionId={versionId}
              inline
              initialDraft={activeReportDraft}
              onDraftChange={(draft) => {
                onChangeReportDraft?.(draft);
              }}
            />
          </LazyPanelBoundary>
        ) : (
          <p className="ui-small student-muted">Question issue reporting is available in live sessions.</p>
        )}
      </section>
    ) : null;

  return (
    <>
      <div className="student-stack focus-session q2-session" ref={questionRoot}>
        <FocusHeader
          label={headerLabel}
          done={done}
          current={current}
          total={total}
          navigableStart={navigableStart}
          navigableCount={navigableCount}
          disabledIndices={disabledIndices}
          segmentStates={segmentStates}
          draftSegments={draftSegments}
          onSelectQuestion={guardedOnSelectQuestion}
          exitHref={exitHref}
          onExitClick={guardedOnExitClick}
          mode={mode}
          runStatus={runStatus}
          elapsedMs={elapsedMs}
          liveTimer={liveTimer}
          countdownMs={countdownMs}
          targetSeconds={targetSeconds}
        />
        {exitNotice ? (
          <p className="ui-small student-muted" role="status" aria-live="polite">
            {exitNotice}
          </p>
        ) : null}
        <h1 className="sr-only">{srHeading}</h1>

        {queuedCount > 0 ? (
          <div className="mp-offline-banner" role="status" aria-live="polite">
            <div className="mp-offline-banner__row">
              <p className="ui-small">
                <strong>
                  {queuedCount} {queuedCount === 1 ? 'answer is' : 'answers are'} queued locally.
                </strong>{' '}
                Kept on this device for 7 days until synced.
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
              ) : (
                <Button variant="secondary" size="md" loading={flushing} onClick={onFlushQueued}>
                  Save {queuedCount} {queuedCount === 1 ? 'answer' : 'answers'} now
                </Button>
              )}
            </div>
            {renewError ? (
              <p className="student-error" role="alert">
                {renewError}
              </p>
            ) : null}
          </div>
        ) : null}

        {syncSummary ? (
          syncSummary
        ) : queuedVersionChanged > 0 ? (
          <p className="student-notice" role="status">
            {queuedVersionChanged}{' '}
            {queuedVersionChanged === 1 ? 'question changed; answer it again.' : 'questions changed; answer them again.'}
          </p>
        ) : null}

        {subject || contextTitle || provenance ? (
          <div className="q2-meta-row">
            {subject || contextTitle ? (
              <span className="q2-meta-row__subject">
                {subject}
                {subject && contextTitle ? <span className="q2-meta-row__sep" aria-hidden="true"> · </span> : null}
                {contextTitle}
              </span>
            ) : null}
            {provenance}
          </div>
        ) : null}

        <QuestionView
          stem={stem}
          options={options}
          selected={selected}
          eliminated={eliminated}
          highlights={highlights}
          rationaleHighlights={rationaleHighlights}
          highlightSyncStatus={highlightSyncStatus}
          multiple={multiple}
          stemRef={stemRef}
          stemLabel={stemLabel}
          reviewBasis={reviewBasis}
          reviewedAt={reviewedAt}
          itemId={preview ? undefined : itemId}
          versionId={preview ? undefined : versionId}
          subject={subject}
          contextTitle={contextTitle}
          onSelect={onSelect}
          onToggleEliminate={onToggleEliminate}
          onChangeHighlights={onChangeHighlights}
          onChangeRationaleHighlights={onChangeRationaleHighlights}
          onAddToNote={
            onAddToNote
              ? (selectedText) =>
                  onAddToNote(
                    selectedText,
                    activeNoteDraft,
                  )
              : undefined
          }
          noteCaptureNotice={noteCaptureNotice}
          askConfidence={askConfidence}
          confidence={confidence}
          onConfidence={onConfidence}
          intervalPreview={intervalPreview}
          showShortcuts={effectiveShowShortcuts}
          exam={exam}
          saved={saved}
          onToggleSave={onToggleSave}
          saveBusy={saveBusy}
          saveError={saveError}
          bookmarkTags={bookmarkTags}
          assignedTags={resolvedAssignedTags}
          tagBusyByKey={tagBusyByKey}
          tagError={tagError}
          onToggleTag={onToggleTag}
          onCreateTag={onCreateTag}
          syncState={syncState}
          elapsedMs={revealedElapsedMs}
          reveal={reveal}
          preview={preview}
          externalMetaControls
          sourcesOpen={sourcesOpen}
          reportOpen={reportOpen}
          noteOpen={noteOpen}
          note={resolvedNote}
          noteBusy={noteBusy}
          noteError={noteError}
          onToggleNote={onToggleNote}
          onSaveNote={onSaveNote}
        />

        {reveal?.leech ? (
          <div className="q2-leech-notice" role="status">
            {reveal.leech.status === 'suspended' ? (
              <>
                <strong>Leech paused</strong> after {reveal.leech.lapses} review lapses — hidden from future sets.{' '}
                <Link href="/settings/paused">Manage in Paused cards</Link>.
              </>
            ) : (
              <>
                <strong>Leech warning:</strong> {reveal.leech.lapses} review lapses on this question. Consider revisiting the core concept before the next review.
              </>
            )}
          </div>
        ) : null}

        {afterQuestion}

        {reveal && !reveal.correct ? (
          <MissPicker
            key={itemId}
            itemId={itemId}
            conceptId={reveal.conceptId ?? conceptId}
            act={act}
            confidence={confidence}
            initialContrastCard={reveal.contrastCard}
          />
        ) : null}
      </div>

      <PracticeStickyFooter
        phase={deferredLocal && !reveal ? 'deferred' : reveal ? 'reveal' : 'test'}
        showShortcuts={effectiveShowShortcuts}
        dueText={reveal ? dueText : null}
        statusNote={deferredLocal && !reveal ? 'Saved on this device · Grading pending until you reconnect.' : null}
        error={error}
        actionNotice={actionBanner ? null : actionNotice}
        actionBanner={
          actionBanner ? (
            <SessionActionBanner
              banner={actionBanner}
              busy={actionBusy === 'undo'}
              onUndo={onUndoBanner}
              onDismiss={onDismissBanner}
            />
          ) : null
        }
        beforePrimary={skippable && !reveal ? skippableActions : null}
        canUndo={canUndo}
        canBury={canBury}
        canSuspend={canSuspend}
        actionBusy={actionBusy}
        onUndo={guardedOnUndo}
        onBury={guardedOnBury}
        onSuspend={guardedOnSuspend}
        sourcesOpen={sourcesOpen}
        reportOpen={reportOpen}
        noteOpen={noteOpen}
        historyOpen={historyOpen}
        hasNote={Boolean(resolvedNote)}
        hasUnsavedNote={hasUnsavedNote}
        hasUnsavedReport={hasUnsavedReport}
        onDiscardNoteDraft={onDiscardNoteDraft}
        onDiscardReportDraft={onDiscardReportDraft}
        draftGuard={draftGuard}
        openMenuRequest={openMenuRequest}
        onToggleSources={onToggleSources}
        onToggleReport={onToggleReport}
        onToggleNote={onToggleNote}
        onToggleHistory={onToggleHistory}
        notePanel={notePanel}
        sourcesPanel={sourcesPanel}
        reportPanel={reportPanel}
        historyPanel={historyPanel}
        sheetResetKey={itemId}
        preview={preview}
        canPrev={canPrev}
        onPrev={guardedOnPrev}
        primaryLabel={deferredLocal && !reveal ? nextLabel : reveal ? nextLabel : submitLabel}
        primaryDisabled={!deferredLocal && !reveal && !canSubmit}
        primaryLoading={deferredLocal && !reveal ? false : busy}
        onPrimary={deferredLocal && !reveal ? guardedOnNext : reveal ? guardedOnNext : onCheck}
      />
    </>
  );
}

/** Shared completion / checkpoint summary layout across all practice modes. */
export function PracticeSessionSummary({
  headerLabel,
  exitHref,
  onExitClick,
  exitNotice,
  mode,
  mark,
  eyebrow,
  heading,
  children,
  actions,
  afterActions,
}: {
  headerLabel: string;
  exitHref?: string;
  onExitClick?: (e: MouseEvent<HTMLAnchorElement>) => void;
  exitNotice?: string | null;
  mode: SessionMode;
  mark?: ReactNode;
  eyebrow?: ReactNode;
  heading: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  afterActions?: ReactNode;
}) {
  return (
    <div className="student-stack focus-session">
      <FocusHeader label={headerLabel} exitHref={exitHref} onExitClick={onExitClick} mode={mode} />
      {exitNotice ? (
        <p className="ui-small student-muted" role="status" aria-live="polite">
          {exitNotice}
        </p>
      ) : null}
      {mark}
      {eyebrow}
      <h1 className="student-h1">{heading}</h1>
      {children}
      {actions ? <div className="student-cta-group">{actions}</div> : null}
      {afterActions}
    </div>
  );
}
