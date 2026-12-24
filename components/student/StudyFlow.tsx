'use client';

import {useEffect, useRef, useState} from 'react';
import {EyeOff, PauseCircle} from 'lucide-react';
import {Button, LinkButton, Tag} from '../ui';
import type {Confidence} from '../ui';
import type {Graded, StudyCard} from '../../lib/traps';
import {applyOptionElimination, applyOptionSelection, type TextRange} from '../../lib/question-tools';
import {newRequestKey, previewActions, realActions} from './actions';
import {useReviewShortcuts} from './useReviewShortcuts';
import {FocusHeader} from './FocusHeader';
import {ReviewProvenance} from './ReviewProvenance';
import {PracticeSessionShell, PracticeSessionSummary} from './PracticeSessionShell';
import {usePracticeSession} from './usePracticeSession';
import {ClearedStamp} from '../svg/BrandMark';
import {ClearedMark, TrapMarginHook} from '../svg/ExamPrimitives';

type Phase = 'read' | 'test' | 'done';

export function StudyFlow({initial, preview = false}: {initial: StudyCard | null; preview?: boolean}) {
  const act = preview ? previewActions : realActions;
  const [card, setCard] = useState<StudyCard | null>(initial);
  const [position, setPosition] = useState(1);
  const [phase, setPhase] = useState<Phase>(initial ? 'read' : 'done');
  const [selected, setSelected] = useState<number[]>([]);
  const [eliminated, setEliminated] = useState<number[]>([]);
  const [highlights, setHighlights] = useState<TextRange[]>([]);
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [graded, setGraded] = useState<Graded | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skippable, setSkippable] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [actionBusy, setActionBusy] = useState<'undo' | 'bury' | 'suspend' | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [previewReload, setPreviewReload] = useState(0);
  const stem = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (phase === 'test') stem.current?.focus();
  }, [phase, position]);
  // Set synchronously: two taps in one frame both see busy === false.
  const sending = useRef(false);
  // One request key per card answer, reused if Check is sent again.
  const answerKey = useRef<string | null>(null);
  async function check(overrideConfidence?: Confidence) {
    const effectiveConfidence = overrideConfidence ?? confidence;
    const canSubmit = !skippable && selected.length > 0 && (!card?.askConfidence || effectiveConfidence !== null);
    if (!card || !canSubmit || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    setActionNotice(null);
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
      setSkippable('skippable' in r && Boolean(r.skippable));
      return;
    }
    session.setSyncState('saved');
    setGraded(r.data);
    setCanUndo(true);
  }

  async function next() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    setActionNotice(null);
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
    if (!r.data.card) {
      setCard(null);
      setPhase('done');
      return;
    }
    setCard(r.data.card);
    setPosition((p) => p + 1);
    setPhase('read');
  }

  async function undo() {
    if (!card || !graded || !canUndo || sending.current || actionBusy) return;
    sending.current = true;
    setActionBusy('undo');
    setError(null);
    setActionNotice(null);
    try {
      const r = await act.undoLastAttemptAction({itemId: card.itemId, mode: card.mode});
      if (!r.ok) {
        setError(r.message);
        return;
      }
      answerKey.current = null;
      session.resetForNextQuestion();
      setGraded(null);
      setCanUndo(false);
      setPreviewReload((n) => n + 1);
      setActionNotice('Last answer undone. Choose again.');
    } finally {
      sending.current = false;
      setActionBusy(null);
    }
  }

  async function bury() {
    if (!card || sending.current || actionBusy) return;
    sending.current = true;
    setActionBusy('bury');
    setError(null);
    setActionNotice(null);
    try {
      const r = await act.buryItemAction(card.itemId, card.mode);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      sending.current = false;
      setActionBusy(null);
      await next();
      return;
    } finally {
      sending.current = false;
      setActionBusy(null);
    }
  }

  async function suspend() {
    if (!card || sending.current || actionBusy) return;
    sending.current = true;
    setActionBusy('suspend');
    setError(null);
    setActionNotice(null);
    try {
      const r = await act.suspendItemAction(card.itemId, card.mode);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      sending.current = false;
      setActionBusy(null);
      await next();
      return;
    } finally {
      sending.current = false;
      setActionBusy(null);
    }
  }

  function selectOption(index: number) {
    if (!card || graded || answerKey.current) return;
    const next = applyOptionSelection(selected, eliminated, index, card.selectionKind === 'multiple');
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
    active: phase === 'test' && Boolean(card),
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
    enabled: phase !== 'done' && Boolean(card),
    phase: phase === 'read' ? 'read' : graded ? 'reveal' : 'test',
    optionCount: card?.options.length ?? 0,
    hasSelection: selected.length > 0,
    locked: Boolean(answerKey.current),
    canAskConfidence: Boolean(card?.askConfidence),
    canUndo: Boolean(graded) && canUndo && !actionBusy,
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
    onNext: () => { void next(); },
    onUndo: () => { void undo(); },
    onBury: () => { void bury(); },
    onSuspend: () => { void suspend(); },
  });

  if (phase === 'done' || !card) {
    return (
      <PracticeSessionSummary
        headerLabel="Study session"
        mode="study"
        mark={
          <div style={{margin: '8px 0'}}>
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
      />
    );
  }

  // The badge belongs to what is on screen: the note while reading, the question when testing.
  const provenance = <ReviewProvenance basis={phase === 'read' ? (card.card.reviewBasis ?? null) : card.reviewBasis} />;

  if (phase === 'read') {
    return (
      <>
        <div className="student-stack focus-session">
          <FocusHeader label="Study progress" done={position - 1} total={position - 1 + card.queueRemaining} mode="study" />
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
            <section className="student-trap" aria-labelledby={`trap-${card.itemId}`}>
              <p
                id={`trap-${card.itemId}`}
                className="ui-caption student-trap__label"
                style={{display: 'inline-flex', alignItems: 'center', gap: 6}}
              >
                <TrapMarginHook size={15} />
                <span>The trap</span>
              </p>
              <p>{card.card.trap}</p>
            </section>
          </div>
        </div>
        <div className="student-sticky q2-sticky">
          {error ? (
            <p className="student-error" role="alert">
              {error}
            </p>
          ) : null}
          {actionNotice ? (
            <p className="student-notice" role="status">
              {actionNotice}
            </p>
          ) : null}
          <div className="q2-sticky__meta">
            <span className="q2-sticky__due" />
            <span className="q2-sticky__actions">
              <button
                type="button"
                className="q2-sticky__link"
                disabled={Boolean(actionBusy)}
                aria-keyshortcuts="b"
                onClick={() => void bury()}
              >
                <EyeOff size={14} strokeWidth={1.7} aria-hidden="true" />
                <span>{actionBusy === 'bury' ? 'Burying…' : 'Bury'}</span>
                <kbd className="mp-kbd" aria-hidden="true">B</kbd>
              </button>
              <button
                type="button"
                className="q2-sticky__link"
                disabled={Boolean(actionBusy)}
                aria-keyshortcuts="Shift+S"
                onClick={() => void suspend()}
              >
                <PauseCircle size={14} strokeWidth={1.7} aria-hidden="true" />
                <span>{actionBusy === 'suspend' ? 'Suspending…' : 'Suspend'}</span>
              </button>
            </span>
          </div>
          <Button size="lg" className="student-cta q2-sticky__btn" onClick={() => setPhase('test')} aria-keyshortcuts="Space Enter">
            I’ve read it. Test me
            <kbd className="mp-kbd mp-kbd--btn" aria-hidden="true">Space</kbd>
          </Button>
        </div>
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
      multiple={card.selectionKind === 'multiple'}
      stemRef={stem}
      stemLabel={'Card ' + position}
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
      queuedCount={session.queuedCount}
      queuedVersionChanged={session.queuedVersionChanged}
      sessionExpired={session.sessionExpired}
      syncState={session.syncState}
      flushing={session.flushing}
      onFlushQueued={() => void session.flushQueued()}
      sourcesOpen={session.sourcesOpen}
      reportOpen={session.reportOpen}
      onToggleSources={session.toggleSources}
      onToggleReport={session.toggleReport}
      afterQuestion={
        graded?.cleared ? (
          <p className="student-cleared" style={{display: 'inline-flex', alignItems: 'center', gap: 8}}>
            <ClearedMark size={22} />
            <span>Cleared. Off your list.</span>
          </p>
        ) : null
      }
      error={error}
      actionNotice={actionNotice}
      canUndo={Boolean(graded) && canUndo}
      canBury
      canSuspend
      actionBusy={actionBusy}
      onUndo={() => void undo()}
      onBury={() => void bury()}
      onSuspend={() => void suspend()}
      skippable={skippable}
      skippableActions={
        <Button size="lg" variant="secondary" className="student-cta" loading={busy} onClick={() => void next()}>
          Refresh card
        </Button>
      }
      busy={busy}
      onCheck={() => void check()}
      onNext={() => void next()}
      nextLabel={skippable ? 'Refresh card' : 'Next card'}
      checkLabel="Check answer"
    />
  );
}
