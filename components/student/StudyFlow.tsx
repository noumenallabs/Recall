'use client';

import {useEffect, useRef, useState} from 'react';
import {EyeOff, PauseCircle, RotateCcw} from 'lucide-react';
import {Button, LinkButton, Tag} from '../ui';
import type {Confidence, ConfidencePreview} from '../ui';
import type {Graded, StudyCard} from '../../lib/traps';
import {chooseOption, newRequestKey, previewActions, realActions} from './actions';
import {useReviewShortcuts} from './useReviewShortcuts';
import {QuestionView} from './QuestionView';
import {FocusHeader} from './FocusHeader';
import {ReviewProvenance} from './ReviewProvenance';
import {MissPicker} from './QuizFlow';
import {ClearedStamp} from '../svg/BrandMark';
import {ClearedMark, TrapMarginHook} from '../svg/ExamPrimitives';

type Phase = 'read' | 'test' | 'done';

export function StudyFlow({initial, preview = false}: {initial: StudyCard | null; preview?: boolean}) {
  const act = preview ? previewActions : realActions;
  const [card, setCard] = useState<StudyCard | null>(initial);
  const [position, setPosition] = useState(1);
  const [phase, setPhase] = useState<Phase>(initial ? 'read' : 'done');
  const [selected, setSelected] = useState<number[]>([]);
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [graded, setGraded] = useState<Graded | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skippable, setSkippable] = useState(false);
  const [intervalPreview, setIntervalPreview] = useState<ConfidencePreview | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [actionBusy, setActionBusy] = useState<'undo' | 'bury' | 'suspend' | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [previewReload, setPreviewReload] = useState(0);
  const stem = useRef<HTMLHeadingElement>(null);
  useEffect(() => {if (phase === 'test') stem.current?.focus();}, [phase, position]);
  // Set synchronously: two taps in one frame both see busy === false.
  const sending = useRef(false);
  // One request key per card answer, reused if Check is sent again.
  const answerKey = useRef<string | null>(null);

  const ready = !skippable && selected.length > 0 && (!card?.askConfidence || confidence !== null);

  useEffect(() => {
    if (!card || phase !== 'test') {
      setIntervalPreview(null);
      return;
    }
    let alive = true;
    setIntervalPreview(null);
    void act.previewIntervalsAction(card.itemId).then((r) => {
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
    return () => { alive = false; };
  }, [act, card, phase, previewReload]);

  async function check(overrideConfidence?: Confidence) {
    const effectiveConfidence = overrideConfidence ?? confidence;
    const canSubmit = !skippable && selected.length > 0 && (!card?.askConfidence || effectiveConfidence !== null);
    if (!card || !canSubmit || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    setActionNotice(null);
    answerKey.current ??= newRequestKey();
    const r = await act.answerAction({
      requestKey: answerKey.current,
      itemId: card.itemId,
      versionId: card.versionId,
      selectedIndices: selected,
      confidence: card.askConfidence ? effectiveConfidence : null,
      mode: card.mode,
    });
    sending.current = false;
    setBusy(false);
    if (!r.ok) {
      setError(r.message);
      setSkippable('skippable' in r && Boolean(r.skippable));
      return;
    }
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
    setSelected([]);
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
    onSelectOption: (index) => {
      if (!card || graded || answerKey.current) return;
      setSelected((p) => chooseOption(p, index, card.selectionKind === 'multiple'));
    },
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
      <div className="student-stack focus-session">
        <FocusHeader label="Study session" mode="study" />
        <div style={{margin: '8px 0'}}>
          <ClearedStamp size={96} label="All study cards cleared for today" />
        </div>
        <h1 className="student-h1">Clear. Nothing left for today.</h1>
        <div className="student-cta-group">
          <LinkButton href="/hunt" size="lg" variant="secondary" className="student-cta">
            Keep going: practise a subject
          </LinkButton>
          <LinkButton href="/" size="lg" variant="ghost" className="student-cta">
            Back to home
          </LinkButton>
        </div>
      </div>
    );
  }

  const bar = (
    <div className="student-sticky q2-sticky">
      {error ? <p className="student-error" role="alert">{error}</p> : null}
      {actionNotice ? <p className="student-notice" role="status">{actionNotice}</p> : null}
      <div className="q2-sticky__meta">
        <span className="q2-sticky__due" />
        <span className="q2-sticky__actions">
          {graded && canUndo ? (
            <button
              type="button"
              className="q2-sticky__link"
              disabled={Boolean(actionBusy)}
              aria-keyshortcuts="z"
              onClick={() => void undo()}
            >
              <RotateCcw size={14} strokeWidth={1.7} aria-hidden="true" />
              <span>{actionBusy === 'undo' ? 'Undoing…' : 'Undo'}</span>
              <kbd className="mp-kbd" aria-hidden="true">Z</kbd>
            </button>
          ) : null}
          <button
            type="button"
            className="q2-sticky__link"
            disabled={Boolean(actionBusy)}
            aria-keyshortcuts={phase === 'test' && !graded ? 'Shift+B' : 'b'}
            onClick={() => void bury()}
          >
            <EyeOff size={14} strokeWidth={1.7} aria-hidden="true" />
            <span>{actionBusy === 'bury' ? 'Burying…' : 'Bury'}</span>
            {phase !== 'test' || graded ? <kbd className="mp-kbd" aria-hidden="true">B</kbd> : null}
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
      {phase === 'read' ? (
        <Button size="lg" className="student-cta q2-sticky__btn" onClick={() => setPhase('test')} aria-keyshortcuts="Space Enter">
          I’ve read it. Test me
          <kbd className="mp-kbd mp-kbd--btn" aria-hidden="true">Space</kbd>
        </Button>
      ) : graded || skippable ? (
        <Button size="lg" className="student-cta q2-sticky__btn" loading={busy} onClick={() => void next()} aria-keyshortcuts="Enter">
          {skippable ? 'Refresh card' : 'Next card'}
          <kbd className="mp-kbd mp-kbd--btn" aria-hidden="true">Enter</kbd>
        </Button>
      ) : (
        <Button size="lg" className="student-cta q2-sticky__btn" disabled={!ready} loading={busy} onClick={() => void check()} aria-keyshortcuts="Enter">
          {selected.length === 0 ? 'Choose an answer' : card?.askConfidence && confidence === null ? 'Select confidence' : 'Check answer'}
          <kbd className="mp-kbd mp-kbd--btn" aria-hidden="true">Enter</kbd>
        </Button>
      )}
    </div>
  );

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
            {/* The badge belongs to what is on screen: the note while reading, the question when testing. */}
            <ReviewProvenance basis={phase === 'read' ? (card.card.reviewBasis ?? null) : card.reviewBasis} />
          </div>
        </div>
        <h1 className="student-h1">{card.title}</h1>

        {phase === 'read' ? (
          <div className="student-stack">
            <p className="student-core">{card.card.core}</p>
            <section className="student-trap" aria-labelledby={`trap-${card.itemId}`}>
              <p id={`trap-${card.itemId}`} className="ui-caption student-trap__label" style={{display: 'inline-flex', alignItems: 'center', gap: 6}}>
                <TrapMarginHook size={15} />
                <span>The trap</span>
              </p>
              <p>{card.card.trap}</p>
            </section>
          </div>
        ) : (
          <QuestionView
            stem={card.stem}
            options={card.options}
            selected={selected}
            multiple={card.selectionKind === 'multiple'}
            stemRef={stem}
            stemLabel={'Card ' + position}
            reviewBasis={card.reviewBasis}
            reviewedAt={card.reviewedAt}
            itemId={preview ? undefined : card.itemId}
            versionId={preview ? undefined : card.versionId}
            onSelect={(index) => {
              if (!graded && !answerKey.current) setSelected((p) => chooseOption(p, index, card.selectionKind === 'multiple'));
            }}
            askConfidence={card.askConfidence}
            confidence={confidence}
            onConfidence={(value) => {
              if (answerKey.current) return;
              setConfidence(value);
            }}
            intervalPreview={intervalPreview}
            showShortcuts
            reveal={graded}
          />
        )}

        {graded && !graded.correct ? <MissPicker key={card.itemId} itemId={card.itemId} act={act} confidence={confidence} /> : null}
        {graded?.cleared ? (
          <p className="student-cleared" style={{display: 'inline-flex', alignItems: 'center', gap: 8}}>
            <ClearedMark size={22} />
            <span>Cleared. Off your list.</span>
          </p>
        ) : null}
      </div>
      {bar}
    </>
  );
}
