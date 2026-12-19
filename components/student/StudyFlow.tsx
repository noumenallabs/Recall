'use client';

import {useEffect, useRef, useState} from 'react';
import {Button, LinkButton, Tag} from '../ui';
import type {Confidence} from '../ui';
import type {Graded, StudyCard} from '../../lib/traps';
import {OFFLINE_SAVED_MESSAGE, shouldEnqueueAnswerFailure} from '../../lib/offline-answer-coordinator';
import {chooseOption, newRequestKey, previewActions, realActions} from './actions';
import {OfflineQueueBanner} from './OfflineQueueBanner';
import {useOfflineAnswerQueue} from './useOfflineAnswerQueue';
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
  const [syncState, setSyncState] = useState<'saved' | 'local' | null>(null);
  const offlineQueue = useOfflineAnswerQueue({preview});
  const stem = useRef<HTMLHeadingElement>(null);
  useEffect(() => {if (phase === 'test') stem.current?.focus();}, [phase, position]);
  // Set synchronously: two taps in one frame both see busy === false.
  const sending = useRef(false);
  // One request key per card answer, reused if Check is sent again.
  const answerKey = useRef<string | null>(null);

  const ready = !skippable && selected.length > 0 && (!card?.askConfidence || confidence !== null);

  async function check(overrideConfidence?: Confidence) {
    const effectiveConfidence = overrideConfidence ?? confidence;
    const canSubmit = !skippable && selected.length > 0 && (!card?.askConfidence || effectiveConfidence !== null);
    if (!card || !canSubmit || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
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
      const queueDecision = shouldEnqueueAnswerFailure(r);
      if (queueDecision.enqueue && !preview) {
        offlineQueue.enqueue(payload, {sessionExpired: queueDecision.sessionExpired});
        setSyncState('local');
        setError(queueDecision.networkError ? OFFLINE_SAVED_MESSAGE : r.message);
      } else {
        setError(r.message);
      }
      setSkippable('skippable' in r && Boolean(r.skippable));
      return;
    }
    setSyncState('saved');
    setGraded(r.data);
  }

  async function next() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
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
    setSyncState(null);
    if (!r.data.card) {
      setCard(null);
      setPhase('done');
      return;
    }
    setCard(r.data.card);
    setPosition((p) => p + 1);
    setPhase('read');
  }

  // Keys: 1 to 4 choose an option, Enter moves on. Native buttons keep their own Enter behaviour.
  useEffect(() => {
    if (phase !== 'test' || !card) return;
    const optionCount = card.options.length;
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName ?? '';
      if (event.key === 'Enter') {
        // A confidence choice keeps focus after it is picked; Enter there checks the answer.
        const onConfidence = (event.target as HTMLElement | null)?.getAttribute('role') === 'radio';
        if (!onConfidence && ['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'A', 'SUMMARY'].includes(tag)) return;
        event.preventDefault();
        if (graded) void next();
        else void check();
        return;
      }
      if (/^[1-9]$/.test(event.key) && !graded && target?.closest('.student-question')) {
        const index = Number(event.key) - 1;
        if (index < optionCount && !answerKey.current) setSelected((p) => chooseOption(p, index, card?.selectionKind === 'multiple'));
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (phase === 'done' || !card) {
    return (
      <div className="student-stack focus-session">
        <FocusHeader label="Study session" mode="study" />
        <OfflineQueueBanner
          queuedCount={offlineQueue.queuedCount}
          queuedVersionChanged={offlineQueue.queuedVersionChanged}
          sessionExpired={offlineQueue.sessionExpired}
          flushing={offlineQueue.flushing}
          onFlush={() => void offlineQueue.flush()}
        />
        <div style={{margin: '8px 0'}}>
          <ClearedStamp size={96} label="All study cards cleared for today" />
        </div>
        <h1 className="student-h1">Clear. Nothing left for today.</h1>
        <div className="student-cta-group">
          <LinkButton href="/bank" size="lg" variant="secondary" className="student-cta">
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
    <div className="student-sticky">
      {error ? <p className="student-error" role="alert">{error}</p> : null}
      {phase === 'read' ? (
        <Button size="lg" className="student-cta" onClick={() => setPhase('test')}>
          I’ve read it. Test me
        </Button>
      ) : graded || skippable ? (
        <Button size="lg" className="student-cta" loading={busy} onClick={() => void next()}>
          {skippable ? 'Refresh card' : 'Next card'}
        </Button>
      ) : (
        <Button size="lg" className="student-cta" disabled={!ready} loading={busy} onClick={() => void check()}>
          {selected.length === 0 ? 'Choose an answer' : card?.askConfidence && confidence === null ? 'Select confidence' : 'Check answer'}
        </Button>
      )}
    </div>
  );

  return (
    <>
      <div className="student-stack focus-session">
        <FocusHeader label="Study progress" done={position - 1} total={position - 1 + card.queueRemaining} mode="study" />
        <OfflineQueueBanner
          queuedCount={offlineQueue.queuedCount}
          queuedVersionChanged={offlineQueue.queuedVersionChanged}
          sessionExpired={offlineQueue.sessionExpired}
          flushing={offlineQueue.flushing}
          onFlush={() => void offlineQueue.flush()}
        />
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
            syncState={syncState}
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
