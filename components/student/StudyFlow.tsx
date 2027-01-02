'use client';

import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import dynamic from 'next/dynamic';
import {Button, LinkButton} from '../ui/Button';
import {Tag} from '../ui/Chip';
import type {Confidence} from '../ui/ConfidenceStrip';
import {useAnnouncer} from '../ui/LiveRegion';
import type {Graded, StudyCard} from '../../lib/traps';
import {applyOptionElimination, applyOptionSelection} from '../../lib/question-tools';
import {newRequestKey} from './actions';
import {useStudentActions} from './actions-context';
import {useReviewShortcuts} from './useReviewShortcuts';
import {FocusHeader, type FocusSegmentState} from './FocusHeader';
import {LazyPanelBoundary} from './LazyPanelBoundary';
import {ReviewProvenance} from './ReviewProvenance';
import {PracticeSessionShell} from './PracticeSessionShell';
import {PracticeSessionSummary} from './PracticeSessionSummary';
import {PracticeStickyFooter} from './PracticeStickyFooter';
import {SessionActionBanner, type SessionActionBannerData} from './SessionActionBanner';
import {
  deferPracticeItem,
  usePracticeSession,
  useShortcutsEnabled,
  type DeferActionKind,
} from './usePracticeSession';
import {ClearedStamp} from '../svg/BrandMark';
import {ClearedMark, TrapMarginHook} from '../svg/ExamPrimitives';

type Phase = 'read' | 'test' | 'done';

type StudySessionEntry = {
  slotId: number;
  card: StudyCard;
};

type AnsweredSnapshot = {
  selected: number[];
  eliminated: number[];
  confidence: Confidence | null;
  reveal: Graded;
};

type DraftSnapshot = {
  selected: number[];
  eliminated: number[];
  confidence: Confidence | null;
  phase: 'read' | 'test';
};

const loadCardHistoryPanel = () =>
  import('./CardHistoryPanel').then((mod) => mod.CardHistoryPanel);

const PanelLoading = () => (
  <p className="ui-small student-muted">
    Loading…
  </p>
);

const LazyCardHistoryPanel = dynamic(loadCardHistoryPanel, {
  ssr: false,
  loading: PanelLoading,
});

export function StudyFlow({initial, preview = false}: {initial: StudyCard | null; preview?: boolean}) {
  const {announcePolite} = useAnnouncer();
  const {actions: act} = useStudentActions();
  const [shortcutsEnabled] = useShortcutsEnabled();
  const nextSlotIdRef = useRef(initial ? 2 : 1);
  const [entries, setEntries] = useState<StudySessionEntry[]>(() =>
    initial ? [{slotId: 1, card: initial}] : [],
  );
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>(initial ? 'read' : 'done');
  const [selected, setSelected] = useState<number[]>([]);
  const [eliminated, setEliminated] = useState<number[]>([]);
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [graded, setGraded] = useState<Graded | null>(null);
  const [snapshots, setSnapshots] = useState<Record<number, AnsweredSnapshot>>({});
  const draftsRef = useRef<Record<number, DraftSnapshot>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skippable, setSkippable] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [latestAnsweredSlotId, setLatestAnsweredSlotId] = useState<number | null>(null);
  const [actionBusy, setActionBusy] = useState<'undo' | 'bury' | 'suspend' | null>(null);
  const [actionBanner, setActionBanner] = useState<SessionActionBannerData | null>(null);
  const [deferredCard, setDeferredCard] = useState<{
    kind: 'skipped' | 'paused';
    entry: StudySessionEntry;
    index: number;
    phase: 'read' | 'test';
  } | null>(null);
  const [previewReload, setPreviewReload] = useState(0);
  const [HistoryPanel, setHistoryPanel] = useState(() => LazyCardHistoryPanel);
  const retryHistoryPanel = useCallback(() => {
    setHistoryPanel(() => dynamic(loadCardHistoryPanel, {ssr: false, loading: PanelLoading}));
  }, []);

  const currentEntry = entries[index] ?? null;
  const card = currentEntry?.card ?? null;
  const position = index + 1;
  const furthestIndex = Math.max(0, entries.length - 1);
  const furthestEntry = entries[furthestIndex] ?? null;
  const total = entries.length > 0 ? entries.length - 1 + (furthestEntry?.card.queueRemaining ?? 0) : 0;
  const answeredCount = useMemo(
    () => entries.reduce((count, entry) => count + (snapshots[entry.slotId] ? 1 : 0), 0),
    [entries, snapshots],
  );
  const segmentStates = useMemo<FocusSegmentState[]>(
    () =>
      Array.from({length: total}, (_, i) => {
        if (i === index) return 'current';
        const entry = entries[i];
        if (entry && snapshots[entry.slotId]) return 'done';
        return 'todo';
      }),
    [entries, index, snapshots, total],
  );
  const canPrev = index > 0 && !busy && !actionBusy;
  const canUndoCurrent = Boolean(graded) && canUndo && currentEntry?.slotId === latestAnsweredSlotId;

  const stem = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (phase === 'test') stem.current?.focus();
  }, [phase, position]);

  // Set synchronously: two taps in one frame both see busy === false.
  const sending = useRef(false);
  // One request key per card answer, reused if Check is sent again.
  const answerKey = useRef<string | null>(null);

  function goToIndex(targetIndex: number) {
    if (targetIndex < 0 || targetIndex >= entries.length || targetIndex === index || sending.current || actionBusy) {
      return;
    }
    const targetEntry = entries[targetIndex];
    if (!targetEntry) return;

    if (currentEntry && !graded) {
      draftsRef.current[currentEntry.slotId] = {
        selected: [...selected],
        eliminated: [...eliminated],
        confidence,
        phase: phase === 'read' ? 'read' : 'test',
      };
    }

    answerKey.current = null;
    setError(null);
    setSkippable(false);
    setActionBanner(null);
    setDeferredCard(null);
    session.resetForNextQuestion();

    const cached = snapshots[targetEntry.slotId];
    if (cached) {
      setSelected([...cached.selected]);
      setEliminated([...cached.eliminated]);
      setConfidence(cached.confidence);
      setGraded(cached.reveal);
      session.setSyncState('saved');
      setPhase('test');
    } else {
      const draft = draftsRef.current[targetEntry.slotId];
      setSelected(draft ? [...draft.selected] : []);
      setEliminated(draft ? [...draft.eliminated] : []);
      setConfidence(draft ? draft.confidence : null);
      setGraded(null);
      setPhase(draft ? draft.phase : 'read');
    }
    setIndex(targetIndex);
  }

  async function check(overrideConfidence?: Confidence) {
    const effectiveConfidence = overrideConfidence ?? confidence;
    const canSubmit = !skippable && selected.length > 0 && (!card?.askConfidence || effectiveConfidence !== null);
    if (!card || !currentEntry || !canSubmit || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    setActionBanner(null);
    setDeferredCard(null);
    answerKey.current ??= newRequestKey();
    const resolvedConfidence = card.askConfidence ? effectiveConfidence : null;
    const payload = {
      requestKey: answerKey.current,
      itemId: card.itemId,
      versionId: card.versionId,
      selectedIndices: selected,
      confidence: resolvedConfidence,
      mode: card.mode,
    };
    const r = await act.answerAction(payload);
    sending.current = false;
    setBusy(false);
    if (!session.applyAnswerResult(payload, r, {setError, setSkippable}) || !r.ok) return;
    delete draftsRef.current[currentEntry.slotId];
    setSnapshots((prev) => ({
      ...prev,
      [currentEntry.slotId]: {
        selected: [...selected],
        eliminated: [...eliminated],
        confidence: resolvedConfidence,
        reveal: r.data,
      },
    }));
    setGraded(r.data);
    setCanUndo(true);
    setLatestAnsweredSlotId(currentEntry.slotId);
  }

  async function next(preservedBanner?: SessionActionBannerData) {
    if (sending.current) return;
    if (!preservedBanner && index < entries.length - 1) {
      goToIndex(index + 1);
      return;
    }
    sending.current = true;
    setBusy(true);
    setError(null);
    if (!preservedBanner) {
      setActionBanner(null);
      setDeferredCard(null);
    }
    const r = await act.nextCardAction();
    sending.current = false;
    setBusy(false);
    if (!r.ok) {
      setError(r.message);
      return;
    }
    answerKey.current = null;
    session.resetForNextQuestion();
    setSelected([]);
    setEliminated([]);
    setSkippable(false);
    setConfidence(null);
    setGraded(null);
    if (preservedBanner) {
      setActionBanner(preservedBanner);
    }
    if (!r.data.card) {
      setPhase('done');
      return;
    }
    const nextSlotId = nextSlotIdRef.current++;
    const nextEntry: StudySessionEntry = {slotId: nextSlotId, card: r.data.card};
    const replacingUnansweredDeferred = Boolean(preservedBanner && currentEntry && !snapshots[currentEntry.slotId]);
    if (replacingUnansweredDeferred) {
      delete draftsRef.current[currentEntry!.slotId];
      setEntries((prev) => prev.map((entry, i) => (i === index ? nextEntry : entry)));
    } else {
      const nextIndex = entries.length;
      setEntries((prev) => [...prev, nextEntry]);
      setIndex(nextIndex);
    }
    setPhase('read');
  }

  async function undo() {
    if (!card || !currentEntry || !graded || !canUndoCurrent || sending.current || actionBusy) return;
    sending.current = true;
    setActionBusy('undo');
    setError(null);
    setActionBanner(null);
    setDeferredCard(null);
    try {
      const r = await act.undoLastAttemptAction({itemId: card.itemId, mode: card.mode});
      if (!r.ok) {
        setError(r.message);
        return;
      }
      answerKey.current = null;
      session.clearCardDrafts(card.itemId);
      session.resetForNextQuestion();
      setGraded(null);
      setCanUndo(false);
      setLatestAnsweredSlotId(null);
      setSnapshots((prev) => {
        const updated = {...prev};
        delete updated[currentEntry.slotId];
        return updated;
      });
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
    if (!deferredCard || sending.current || actionBusy) return;
    sending.current = true;
    setActionBusy('undo');
    setError(null);
    try {
      const r = deferredCard.kind === 'paused'
        ? await act.unsuspendItemAction(deferredCard.entry.card.itemId)
        : await act.unburyItemAction(deferredCard.entry.card.itemId);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      answerKey.current = null;
      session.resetForNextQuestion();
      setEntries((prev) => {
        if (deferredCard.index < prev.length) {
          return prev.map((entry, i) => (i === deferredCard.index ? deferredCard.entry : entry));
        }
        return [...prev, deferredCard.entry];
      });
      setIndex(deferredCard.index);
      const cached = snapshots[deferredCard.entry.slotId];
      if (cached) {
        setSelected([...cached.selected]);
        setEliminated([...cached.eliminated]);
        setConfidence(cached.confidence);
        setGraded(cached.reveal);
        setPhase('test');
      } else {
        setSelected([]);
        setEliminated([]);
        setConfidence(null);
        setGraded(null);
        setPhase(deferredCard.phase);
      }
      setSkippable(false);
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
    if (!card || !currentEntry) return;
    await deferPracticeItem({
      kind,
      itemId: card.itemId,
      mode: card.mode,
      act,
      sending,
      actionBusy,
      setActionBusy,
      setError,
      announcePolite,
      onSuccess: async ({bannerKind, banner}) => {
        setDeferredCard({
          kind: bannerKind,
          entry: currentEntry,
          index,
          phase: phase === 'test' ? 'test' : 'read',
        });
        setActionBanner(banner);
        await next(banner);
      },
    });
  }

  function selectOption(indexToToggle: number) {
    if (!card || graded || answerKey.current) return;
    const nextState = applyOptionSelection(selected, eliminated, indexToToggle, card.selectionKind === 'multiple');
    setSelected(nextState.selected);
    setEliminated(nextState.eliminated);
  }

  function toggleEliminate(indexToToggle: number) {
    if (!card || graded || answerKey.current) return;
    const nextState = applyOptionElimination(selected, eliminated, indexToToggle);
    setSelected(nextState.selected);
    setEliminated(nextState.eliminated);
  }

  const session = usePracticeSession({
    act,
    preview,
    active: phase === 'test' && Boolean(card),
    itemId: card?.itemId ?? null,
    versionId: card?.versionId ?? null,
    initialHighlights: card?.highlights,
    optionCount: card?.options.length ?? 0,
    askConfidence: Boolean(card?.askConfidence),
    selectedCount: selected.length,
    revealed: Boolean(graded),
    locked: Boolean(answerKey.current),
    onSelectOption: selectOption,
    onEliminateOption: toggleEliminate,
    onSelectConfidence: (value) => {
      if (!graded && !answerKey.current) setConfidence(value);
    },
    onCheck: () => {
      void check();
    },
    onAdvance: () => {
      void next();
    },
    intervalPreviewReload: previewReload,
    disableShortcuts: true,
    onRenewGuestStart: () => setError(null),
  });

  const unsavedDraftSet = new Set(session.unsavedDraftItemIds);
  const draftSegments = Array.from({length: total}, (_, i) => Boolean(entries[i] && unsavedDraftSet.has(entries[i].card.itemId)));
  const nextExitsSession = Boolean(card && index >= entries.length - 1 && card.queueRemaining <= 1);

  useReviewShortcuts({
    enabled: phase !== 'done' && Boolean(card),
    phase: phase === 'read' ? 'read' : graded ? 'reveal' : 'test',
    optionCount: card?.options.length ?? 0,
    hasSelection: selected.length > 0,
    locked: Boolean(answerKey.current),
    canAskConfidence: Boolean(card?.askConfidence),
    canUndo: canUndoCurrent && !actionBusy,
    canBury: !actionBusy,
    canSuspend: !actionBusy,
    onStartTest: () => setPhase('test'),
    onSelectOption: selectOption,
    onEliminateOption: toggleEliminate,
    onSelectConfidence: (value) => {
      if (graded || answerKey.current) return;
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
        () => { void next(); },
      );
    },
    onPrev: () => {
      if (canPrev) session.guardAction({intent: 'prev', scope: 'card', allowKeepDraft: true}, () => goToIndex(index - 1));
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

  if (phase === 'done' || !card) {
    return (
      <PracticeSessionSummary
        headerLabel="Study session"
        mode="study"
        mark={
          <div className="student-art-slot">
            <ClearedStamp size={96} label="All study cards cleared for today" />
          </div>
        }
        heading="Clear. Nothing left for today."
        actions={
          <>
            <LinkButton href="/bank" size="lg" variant="secondary" className="student-cta">
              Keep going: practise a subject
            </LinkButton>
            <LinkButton href="/" size="lg" variant="ghost" className="student-cta">
              Back to home
            </LinkButton>
          </>
        }
      >
        {actionBanner ? (
          <SessionActionBanner
            banner={actionBanner}
            busy={actionBusy === 'undo'}
            onUndo={deferredCard ? () => void undoDeferred() : undefined}
            onDismiss={() => {
              setActionBanner(null);
              setDeferredCard(null);
            }}
          />
        ) : null}
      </PracticeSessionSummary>
    );
  }

  // The badge belongs to what is on screen: the note while reading, the question when testing.
  const provenance = <ReviewProvenance basis={phase === 'read' ? (card.card.reviewBasis ?? null) : card.reviewBasis} />;

  if (phase === 'read') {
    const readHistoryPanel = (
      <LazyPanelBoundary label="Scheduling and history" onRetry={retryHistoryPanel}>
        <HistoryPanel key={card.itemId} itemId={card.itemId} act={act} />
      </LazyPanelBoundary>
    );
    return (
      <>
        <div className="student-stack focus-session">
          <FocusHeader
            label="Study progress"
            done={answeredCount}
            current={index}
            total={total}
            navigableStart={0}
            navigableCount={entries.length}
            segmentStates={segmentStates}
            onSelectQuestion={goToIndex}
            mode="study"
          />
          <div className="student-card-head">
            <p className="ui-caption student-muted">
              Card {position} of {total}
            </p>
            <div className="student-card-tags">
              <Tag>{card.subject}</Tag>
              {provenance}
            </div>
          </div>
          <h1 className="student-h1">{card.title}</h1>
          <div className="student-stack">
            <p className="student-core">{card.card.core}</p>
            <section className="student-trap" aria-labelledby={`trap-${card.itemId}`}>
              <p
                id={`trap-${card.itemId}`}
                className="ui-caption student-trap__label"
              >
                <TrapMarginHook size={15} />
                <span>The trap</span>
              </p>
              <p>{card.card.trap}</p>
            </section>
          </div>
        </div>
        <PracticeStickyFooter
          phase="read"
          showShortcuts={shortcutsEnabled}
          error={error}
          actionBanner={
            actionBanner ? (
              <SessionActionBanner
                banner={actionBanner}
                busy={actionBusy === 'undo'}
                onUndo={deferredCard ? () => void undoDeferred() : undefined}
                onDismiss={() => {
                  setActionBanner(null);
                  setDeferredCard(null);
                }}
              />
            ) : null
          }
          canBury
          canSuspend
          actionBusy={actionBusy}
          onBury={() => void defer('bury')}
          onSuspend={() => void defer('suspend')}
          historyOpen={session.historyOpen}
          onToggleHistory={session.toggleHistory}
          historyPanel={readHistoryPanel}
          sheetResetKey={card.itemId}
          preview={preview}
          canPrev={canPrev}
          onPrev={() => goToIndex(index - 1)}
          primaryLabel="I’ve read it. Test me"
          onPrimary={() => {
            if (session.historyOpen) session.toggleHistory();
            setPhase('test');
          }}
        />
      </>
    );
  }

  return (
    <PracticeSessionShell
      headerLabel="Study progress"
      done={answeredCount}
      current={index}
      total={total}
      navigableStart={0}
      navigableCount={entries.length}
      segmentStates={segmentStates}
      draftSegments={draftSegments}
      onSelectQuestion={goToIndex}
      onJumpToItem={(targetItemId) => {
        const target = entries.findIndex((entry) => entry.card.itemId === targetItemId);
        if (target >= 0) goToIndex(target);
      }}
      mode="study"
      srHeading={card.title}
      subject={card.subject}
      contextTitle={card.title}
      provenance={provenance}
      itemId={card.itemId}
      versionId={card.versionId}
      conceptId={card.conceptId}
      stem={card.stem}
      options={card.options}
      selected={selected}
      eliminated={eliminated}
      highlights={session.highlights.stem}
      rationaleHighlights={session.highlights.rationales}
      highlightSyncStatus={session.highlightSyncStatus}
      multiple={card.selectionKind === 'multiple'}
      stemRef={stem}
      stemLabel={'Card ' + position}
      reviewBasis={card.reviewBasis}
      reviewedAt={card.reviewedAt}
      askConfidence={card.askConfidence}
      confidence={confidence}
      onSelect={selectOption}
      onToggleEliminate={toggleEliminate}
      onChangeHighlights={(nextHighlights) => {
        session.updateStemHighlights(card.itemId, card.versionId, nextHighlights);
      }}
      onChangeRationaleHighlights={(optionIndex, nextHighlights) => {
        session.updateRationaleHighlights(card.itemId, card.versionId, optionIndex, nextHighlights);
      }}
      onAddToNote={(snippet, currentDraft) => {
        void session.appendToNote(card.itemId, snippet, currentDraft);
      }}
      noteCaptureNotice={session.noteCaptureNotice}
      noteAppendRequest={session.noteAppendRequest}
      onConfidence={(value) => {
        if (graded || answerKey.current) return;
        setConfidence(value);
      }}
      reveal={graded}
      preview={preview}
      act={act}
      intervalPreview={session.intervalPreview}
      session={session.shellProps}
      afterQuestion={
        graded?.cleared ? (
          <p className="student-cleared">
            <ClearedMark size={22} />
            <span>Cleared. Off your list.</span>
          </p>
        ) : null
      }
      error={error}
      actionBanner={actionBanner}
      onUndoBanner={deferredCard ? () => void undoDeferred() : undefined}
      onDismissBanner={() => {
        setActionBanner(null);
        setDeferredCard(null);
      }}
      canUndo={canUndoCurrent}
      canBury
      canSuspend
      actionBusy={actionBusy}
      onUndo={() => void undo()}
      onBury={() => void defer('bury')}
      onSuspend={() => void defer('suspend')}
      skippable={skippable}
      skippableActions={
        <Button size="lg" variant="secondary" className="student-cta" loading={busy} onClick={() => void next()}>
          Refresh card
        </Button>
      }
      busy={busy}
      canPrev={canPrev}
      onPrev={() => goToIndex(index - 1)}
      onCheck={() => void check()}
      onNext={() => void next()}
      nextExitsSession={nextExitsSession}
      nextLabel={skippable ? 'Refresh card' : 'Next card'}
      checkLabel="Check answer"
    />
  );
}
