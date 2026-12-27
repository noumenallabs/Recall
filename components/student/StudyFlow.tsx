"use client";

import { useEffect, useRef, useState } from "react";
import { Button, LinkButton } from "../ui/Button";
import { Tag } from "../ui/Chip";
import type { Confidence } from "../ui/ConfidenceStrip";
import { useAnnouncer } from "../ui/LiveRegion";
import type { Graded, StudyCard } from "../../lib/traps";
import {
  applyOptionElimination,
  applyOptionSelection,
  type TextRange,
} from "../../lib/question-tools";
import { newRequestKey } from "./actions";
import { useStudentActions } from "./actions-context";
import { useReviewShortcuts } from "./useReviewShortcuts";
import { FocusHeader } from "./FocusHeader";
import { ReviewProvenance } from "./ReviewProvenance";
import {
  PracticeSessionShell,
  PracticeSessionSummary,
} from "./PracticeSessionShell";
import { PracticeStickyFooter } from "./PracticeStickyFooter";
import {
  SessionActionBanner,
  type SessionActionBannerData,
} from "./SessionActionBanner";
import { usePracticeSession, useShortcutsEnabled } from "./usePracticeSession";
import { ClearedStamp } from "../svg/BrandMark";
import { ClearedMark, TrapMarginHook } from "../svg/ExamPrimitives";

type Phase = "read" | "test" | "done";

export function StudyFlow({
  initial,
  preview = false,
}: {
  initial: StudyCard | null;
  preview?: boolean;
}) {
  const { announcePolite } = useAnnouncer();
  const { actions: act } = useStudentActions();
  const [shortcutsEnabled] = useShortcutsEnabled();
  const [card, setCard] = useState<StudyCard | null>(initial);
  const [position, setPosition] = useState(1);
  const [phase, setPhase] = useState<Phase>(initial ? "read" : "done");
  const [selected, setSelected] = useState<number[]>([]);
  const [eliminated, setEliminated] = useState<number[]>([]);
  const [highlights, setHighlights] = useState<TextRange[]>([]);
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [graded, setGraded] = useState<Graded | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skippable, setSkippable] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [actionBusy, setActionBusy] = useState<
    "undo" | "bury" | "suspend" | null
  >(null);
  const [actionBanner, setActionBanner] =
    useState<SessionActionBannerData | null>(null);
  const [deferredCard, setDeferredCard] = useState<{
    kind: "skipped" | "paused";
    card: StudyCard;
    position: number;
    phase: "read" | "test";
  } | null>(null);
  const [previewReload, setPreviewReload] = useState(0);
  const stem = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (phase === "test") stem.current?.focus();
  }, [phase, position]);
  // Set synchronously: two taps in one frame both see busy === false.
  const sending = useRef(false);
  // One request key per card answer, reused if Check is sent again.
  const answerKey = useRef<string | null>(null);
  async function check(overrideConfidence?: Confidence) {
    const effectiveConfidence = overrideConfidence ?? confidence;
    const canSubmit =
      !skippable &&
      selected.length > 0 &&
      (!card?.askConfidence || effectiveConfidence !== null);
    if (!card || !canSubmit || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    setActionBanner(null);
    setDeferredCard(null);
    answerKey.current ??= newRequestKey();
    const payload = {
      requestKey: answerKey.current,
      itemId: card.itemId,
      versionId: card.versionId,
      selectedIndices: selected,
      confidence: card.askConfidence ? effectiveConfidence : null,
      mode: card.mode,
    };
    const r = await act.answerAction(payload);
    sending.current = false;
    setBusy(false);
    if (!r.ok) {
      setError(session.handleAnswerFailure(payload, r));
      setSkippable("skippable" in r && Boolean(r.skippable));
      return;
    }
    session.setSyncState("saved");
    session.hydrateRevealMeta(card.itemId, {
      saved: r.data.saved,
      note: r.data.note,
      tags: r.data.tags,
    });
    setGraded(r.data);
    setCanUndo(true);
  }

  async function next(preservedBanner?: SessionActionBannerData) {
    if (sending.current) return;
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
    setHighlights([]);
    setSkippable(false);
    setConfidence(null);
    setGraded(null);
    setCanUndo(false);
    if (preservedBanner) {
      setActionBanner(preservedBanner);
    }
    if (!r.data.card) {
      setCard(null);
      setPhase("done");
      return;
    }
    setCard(r.data.card);
    setPosition((p) => p + 1);
    setPhase("read");
  }

  async function undo() {
    if (!card || !graded || !canUndo || sending.current || actionBusy) return;
    sending.current = true;
    setActionBusy("undo");
    setError(null);
    setActionBanner(null);
    setDeferredCard(null);
    try {
      const r = await act.undoLastAttemptAction({
        itemId: card.itemId,
        mode: card.mode,
      });
      if (!r.ok) {
        setError(r.message);
        return;
      }
      answerKey.current = null;
      session.resetForNextQuestion();
      setGraded(null);
      setCanUndo(false);
      setPreviewReload((n) => n + 1);
      const msg = "Last answer undone. Choose again.";
      setActionBanner({ kind: "notice", message: msg });
      announcePolite(msg);
    } finally {
      sending.current = false;
      setActionBusy(null);
    }
  }

  async function undoDeferred() {
    if (!deferredCard || sending.current || actionBusy) return;
    sending.current = true;
    setActionBusy("undo");
    setError(null);
    try {
      const r =
        deferredCard.kind === "paused"
          ? await act.unsuspendItemAction(deferredCard.card.itemId)
          : await act.unburyItemAction(deferredCard.card.itemId);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      answerKey.current = null;
      session.resetForNextQuestion();
      setCard(deferredCard.card);
      setPosition(deferredCard.position);
      setPhase(deferredCard.phase);
      setSelected([]);
      setConfidence(null);
      setGraded(null);
      setCanUndo(false);
      setSkippable(false);
      setDeferredCard(null);
      const msg = "Card restored.";
      setActionBanner({ kind: "notice", message: msg });
      announcePolite(msg);
    } finally {
      sending.current = false;
      setActionBusy(null);
    }
  }

  async function bury() {
    if (!card || sending.current || actionBusy) return;
    sending.current = true;
    setActionBusy("bury");
    setError(null);
    try {
      const r = await act.buryItemAction(card.itemId, card.mode);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      const msg = "Skipped until tomorrow.";
      const nextBanner: SessionActionBannerData = {
        kind: "skipped",
        message: msg,
        canUndo: true,
      };
      setDeferredCard({
        kind: "skipped",
        card,
        position,
        phase: phase === "test" ? "test" : "read",
      });
      setActionBanner(nextBanner);
      announcePolite(msg);
      sending.current = false;
      setActionBusy(null);
      await next(nextBanner);
      return;
    } finally {
      sending.current = false;
      setActionBusy(null);
    }
  }

  async function suspend() {
    if (!card || sending.current || actionBusy) return;
    sending.current = true;
    setActionBusy("suspend");
    setError(null);
    try {
      const r = await act.suspendItemAction(card.itemId, card.mode);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      const msg =
        "Card paused. It will stay out of practice until you resume it.";
      const nextBanner: SessionActionBannerData = {
        kind: "paused",
        message: msg,
        canUndo: true,
        showPausedLink: true,
      };
      setDeferredCard({
        kind: "paused",
        card,
        position,
        phase: phase === "test" ? "test" : "read",
      });
      setActionBanner(nextBanner);
      announcePolite(msg);
      sending.current = false;
      setActionBusy(null);
      await next(nextBanner);
      return;
    } finally {
      sending.current = false;
      setActionBusy(null);
    }
  }

  function selectOption(index: number) {
    if (!card || graded || answerKey.current) return;
    const next = applyOptionSelection(
      selected,
      eliminated,
      index,
      card.selectionKind === "multiple",
    );
    setSelected(next.selected);
    setEliminated(next.eliminated);
  }

  function toggleEliminate(index: number) {
    if (!card || graded || answerKey.current) return;
    const next = applyOptionElimination(selected, eliminated, index);
    setSelected(next.selected);
    setEliminated(next.eliminated);
  }

  const session = usePracticeSession({
    act,
    preview,
    active: phase === "test" && Boolean(card),
    itemId: card?.itemId ?? null,
    optionCount: card?.options.length ?? 0,
    askConfidence: Boolean(card?.askConfidence),
    selectedCount: selected.length,
    revealed: Boolean(graded),
    locked: Boolean(answerKey.current),
    onSelectOption: selectOption,
    onEliminateOption: toggleEliminate,
    onSelectConfidence: (value) => {
      if (!answerKey.current) setConfidence(value);
    },
    onCheck: () => {
      void check();
    },
    onAdvance: () => {
      void next();
    },
    intervalPreviewReload: previewReload,
    disableShortcuts: true,
  });

  useReviewShortcuts({
    enabled: phase !== "done" && Boolean(card),
    phase: phase === "read" ? "read" : graded ? "reveal" : "test",
    optionCount: card?.options.length ?? 0,
    hasSelection: selected.length > 0,
    locked: Boolean(answerKey.current),
    canAskConfidence: Boolean(card?.askConfidence),
    canUndo: Boolean(graded) && canUndo && !actionBusy,
    canBury: !actionBusy,
    canSuspend: !actionBusy,
    onStartTest: () => setPhase("test"),
    onSelectOption: selectOption,
    onEliminateOption: toggleEliminate,
    onSelectConfidence: (value) => {
      if (graded || answerKey.current) return;
      setConfidence(value);
    },
    onSubmit: () => {
      void check();
    },
    onNext: () => {
      void next();
    },
    onUndo: () => {
      void undo();
    },
    onBury: () => {
      void bury();
    },
    onSuspend: () => {
      void suspend();
    },
  });

  if (phase === "done" || !card) {
    return (
      <PracticeSessionSummary
        headerLabel="Study session"
        mode="study"
        mark={
          <div style={{ margin: "8px 0" }}>
            <ClearedStamp size={96} label="All study cards cleared for today" />
          </div>
        }
        heading="Clear. Nothing left for today."
        actions={
          <>
            <LinkButton
              href="/bank"
              size="lg"
              variant="secondary"
              className="student-cta"
            >
              Keep going: practise a subject
            </LinkButton>
            <LinkButton
              href="/"
              size="lg"
              variant="ghost"
              className="student-cta"
            >
              Back to home
            </LinkButton>
          </>
        }
      >
        {actionBanner ? (
          <SessionActionBanner
            banner={actionBanner}
            busy={actionBusy === "undo"}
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
  const provenance = (
    <ReviewProvenance
      basis={
        phase === "read" ? (card.card.reviewBasis ?? null) : card.reviewBasis
      }
    />
  );

  if (phase === "read") {
    return (
      <>
        <div className="student-stack focus-session">
          <FocusHeader
            label="Study progress"
            done={position - 1}
            total={position - 1 + card.queueRemaining}
            mode="study"
          />
          <div className="student-card-head">
            <p className="ui-caption student-muted">
              Card {position} of {position - 1 + card.queueRemaining}
            </p>
            <div className="student-card-tags">
              <Tag>{card.subject}</Tag>
              {provenance}
            </div>
          </div>
          <h1 className="student-h1">{card.title}</h1>
          <div className="student-stack">
            <p className="student-core">{card.card.core}</p>
            <section
              className="student-trap"
              aria-labelledby={`trap-${card.itemId}`}
            >
              <p
                id={`trap-${card.itemId}`}
                className="ui-caption student-trap__label"
                style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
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
                busy={actionBusy === "undo"}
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
          onBury={() => void bury()}
          onSuspend={() => void suspend()}
          primaryLabel="I’ve read it. Test me"
          onPrimary={() => setPhase("test")}
        />
      </>
    );
  }

  return (
    <PracticeSessionShell
      questionRoot={session.questionRoot}
      headerLabel="Study progress"
      done={graded ? position : position - 1}
      current={position - 1}
      total={position - 1 + card.queueRemaining}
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
      highlights={highlights}
      multiple={card.selectionKind === "multiple"}
      stemRef={stem}
      stemLabel={"Card " + position}
      reviewBasis={card.reviewBasis}
      reviewedAt={card.reviewedAt}
      askConfidence={card.askConfidence}
      confidence={confidence}
      onSelect={selectOption}
      onToggleEliminate={toggleEliminate}
      onChangeHighlights={(next) => {
        if (!graded) setHighlights(next);
      }}
      onConfidence={(value) => {
        if (answerKey.current) return;
        setConfidence(value);
      }}
      reveal={graded}
      preview={preview}
      act={act}
      intervalPreview={session.intervalPreview}
      saved={session.savedIds.has(card.itemId)}
      onToggleSave={() => void session.toggleSave(card.itemId)}
      saveBusy={session.saveBusy}
      saveError={session.saveError}
      bookmarkTags={session.bookmarkTags}
      assignedTags={session.itemTagsByItemId[card.itemId] ?? graded?.tags ?? []}
      tagBusyByKey={session.tagBusyByKey}
      tagError={session.tagError}
      onToggleTag={(tagKey) => session.toggleItemTag(card.itemId, tagKey)}
      onCreateTag={(label) => session.createAndAttachTag(card.itemId, label)}
      queuedCount={session.queuedCount}
      queuedVersionChanged={session.queuedVersionChanged}
      sessionExpired={session.sessionExpired}
      useGuestRenewal={session.canRenewGuest || !session.canEmailSignIn}
      renewBusy={session.renewBusy}
      renewError={session.renewError}
      onRenewGuest={() => {
        setError(null);
        void session.renewGuestAndFlush();
      }}
      syncState={session.syncState}
      flushing={session.flushing}
      onFlushQueued={() => void session.flushQueued()}
      sourcesOpen={session.sourcesOpen}
      reportOpen={session.reportOpen}
      noteOpen={session.noteOpen}
      note={session.notesByItemId[card.itemId] ?? graded?.note ?? null}
      noteBusy={session.noteBusy}
      noteError={session.noteError}
      onToggleSources={session.toggleSources}
      onToggleReport={session.toggleReport}
      onToggleNote={session.toggleNote}
      onSaveNote={(text) => session.saveNote(card.itemId, text)}
      afterQuestion={
        graded?.cleared ? (
          <p
            className="student-cleared"
            style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
          >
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
      canUndo={Boolean(graded) && canUndo}
      canBury
      canSuspend
      actionBusy={actionBusy}
      onUndo={() => void undo()}
      onBury={() => void bury()}
      onSuspend={() => void suspend()}
      skippable={skippable}
      skippableActions={
        <Button
          size="lg"
          variant="secondary"
          className="student-cta"
          loading={busy}
          onClick={() => void next()}
        >
          Refresh card
        </Button>
      }
      busy={busy}
      onCheck={() => void check()}
      onNext={() => void next()}
      nextLabel={skippable ? "Refresh card" : "Next card"}
      checkLabel="Check answer"
    />
  );
}
