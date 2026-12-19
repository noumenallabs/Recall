'use client';

import {useEffect, useRef, useState} from 'react';
import {Button, Chip, EmptyState, LinkButton, SelectField} from '../ui';
import type {Confidence} from '../ui';
import type {Graded, HuntItem, Subject} from '../../lib/traps';
import {OFFLINE_SAVED_MESSAGE, shouldEnqueueAnswerFailure} from '../../lib/offline-answer-coordinator';
import {chooseOption, newRequestKey, previewActions, realActions} from './actions';
import {OfflineQueueBanner} from './OfflineQueueBanner';
import {useOfflineAnswerQueue} from './useOfflineAnswerQueue';
import {QuestionView} from './QuestionView';
import {FocusHeader} from './FocusHeader';
import {ReviewProvenance} from './ReviewProvenance';
import {MissPicker} from './QuizFlow';
import {todayLocal} from './format';
import {ExaminerScoreMark} from '../svg/Charts';
import {EmptyArtwork} from '../svg/EditorialArt';
import {HuntReticleMark, TrapTransitionGlyph} from '../svg/ExamPrimitives';

const ROUND_SIZE = 5;

type Phase = 'pick' | 'asking' | 'summary' | 'empty';
type Answer = {conceptId: string; title: string; correct: boolean; sure: boolean};

export function HuntFlow({
  subjects,
  defaultSubject,
  preview = false,
}: {
  subjects: readonly Subject[];
  defaultSubject: Subject;
  preview?: boolean;
}) {
  const act = preview ? previewActions : realActions;
  const [subject, setSubject] = useState<Subject>(defaultSubject);
  const [phase, setPhase] = useState<Phase>('pick');
  const [items, setItems] = useState<HuntItem[]>([]);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [reveal, setReveal] = useState<Graded | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [chosenToAdd, setChosenToAdd] = useState<string[]>([]);
  const [added, setAdded] = useState<number | null>(null);
  // Entries saved so far in this round, so a retry after a partial failure only sends the rest.
  const [savedSoFar, setSavedSoFar] = useState(0);
  const [busy, setBusy] = useState(false);
  // Set synchronously: two taps in one frame both see busy === false.
  const sending = useRef(false);
  // Request keys stay the same until the write succeeds, so a retry never saves twice.
  const answerKey = useRef<string | null>(null);
  const addKeys = useRef<{gt: string; entries: Record<string, string>} | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [skippable, setSkippable] = useState(false);
  const [syncState, setSyncState] = useState<'saved' | 'local' | null>(null);
  const offlineQueue = useOfflineAnswerQueue({preview});
  const stem = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (phase === 'asking') stem.current?.focus(); }, [index, phase]);

  useEffect(() => {
    if (phase !== 'asking') return;
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const tag = (event.target as HTMLElement | null)?.tagName ?? '';
      if (event.key === 'Enter') {
        // A confidence choice keeps focus after it is picked; Enter there checks the answer.
        const onConfidence = (event.target as HTMLElement | null)?.getAttribute('role') === 'radio';
        if (!onConfidence && ['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'A', 'SUMMARY'].includes(tag)) return;
        event.preventDefault();
        if (reveal) advance();
        else void check();
        return;
      }
      if (/^[1-9]$/.test(event.key) && !reveal && (event.target as Element | null)?.closest?.('.student-question')) {
        const i = Number(event.key) - 1;
        const item = items[index];
        if (item && i < item.options.length && !answerKey.current) setSelected((p) => chooseOption(p, i, item.selectionKind === 'multiple'));
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  async function start() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    const r = await act.huntAction(subject);
    sending.current = false;
    setBusy(false);
    if (!r.ok) {
      setError(r.message);
      return;
    }
    setAnswers([]);
    setChosenToAdd([]);
    setAdded(null);
    setSavedSoFar(0);
    addKeys.current = null;
    setIndex(0);
    resetQuestion();
    if (r.data.length === 0) {
      setItems([]);
      setPhase('empty');
      return;
    }
    setItems(r.data);
    setPhase('asking');
  }

  function resetQuestion() {
    answerKey.current = null;
    setSelected([]);
    setSkippable(false);
    setConfidence(null);
    setReveal(null);
    setSyncState(null);
  }

  async function check(overrideConfidence?: Confidence) {
    const item = items[index];
    const effectiveConfidence = overrideConfidence ?? confidence;
    if (!item || selected.length === 0 || effectiveConfidence === null || skippable || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    answerKey.current ??= newRequestKey();
    const payload = {
      itemId: item.itemId,
      versionId: item.versionId,
      selectedIndices: selected,
      confidence: effectiveConfidence,
      mode: 'hunt' as const,
      requestKey: answerKey.current,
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
    setReveal(r.data);
    setAnswers((list) => [
      ...list,
      {conceptId: item.conceptId, title: item.title, correct: r.data.correct, sure: effectiveConfidence === 'sure'},
    ]);
  }

  function advance() {
    setError(null);
    if (index + 1 < items.length) {
      setIndex(index + 1);
      resetQuestion();
    } else {
      setPhase('summary');
    }
  }

  async function addToTraps() {
    if (sending.current || chosenToAdd.length === 0) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    addKeys.current ??= {gt: newRequestKey(), entries: {}};
    const keys = addKeys.current;
    const gt = await act.logGtAction({
      requestKey: keys.gt,
      platform: 'Recall',
      name: `Subject practice: ${subject}`,
      takenOn: todayLocal(),
      nextOn: null,
      answered: null,
      flagged: null,
    });
    if (!gt.ok) {
      sending.current = false;
      setBusy(false);
      setError(gt.message);
      return;
    }
    let count = 0;
    const failed: string[] = [];
    let failure: string | null = null;
    for (const conceptId of chosenToAdd) {
      if (failure) { failed.push(conceptId); continue; }
      const r = await act.addEntryAction({
        gtId: gt.data,
        conceptId,
        notListedSubject: null,
        questionNo: null,
        keyDisputed: false,
        requestKey: (keys.entries[conceptId] ??= newRequestKey()),
      });
      if (!r.ok) {
        failure = r.message;
        failed.push(conceptId);
        continue;
      }
      count += 1;
    }
    sending.current = false;
    setBusy(false);
    const total = savedSoFar + count;
    if (failure) {
      // Say exactly what was saved; keep only the unsaved ones selected for a retry.
      setSavedSoFar(total);
      setChosenToAdd(failed);
      setError(`${total} saved · ${failed.length} not saved. ${failure}`);
      return;
    }
    setAdded(total);
  }

  // One chip per concept, even when two missed questions share it.
  const sureWrong = answers.filter((a, i) => !a.correct && a.sure && answers.findIndex((b) => !b.correct && b.sure && b.conceptId === a.conceptId) === i);
  const rightCount = answers.filter((a) => a.correct).length;

  if (phase === 'pick') {
    return (
      <div className="student-stack focus-session">
        <FocusHeader label="Subject practice" mode="hunt" />
        <OfflineQueueBanner
          queuedCount={offlineQueue.queuedCount}
          queuedVersionChanged={offlineQueue.queuedVersionChanged}
          sessionExpired={offlineQueue.sessionExpired}
          flushing={offlineQueue.flushing}
          onFlush={() => void offlineQueue.flush()}
        />
        <div style={{display: 'inline-flex', alignItems: 'center', gap: 10}}>
          <HuntReticleMark size={28} />
          <h1 className="student-h1" style={{margin: 0}}>Subject practice</h1>
        </div>
        <p className="student-muted">Five questions from one subject. You’ll say how sure you were on each.</p>
        <SelectField label="Subject" value={subject} onChange={(e) => setSubject(e.target.value as Subject)}>
          {subjects.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </SelectField>
        {error ? <p className="student-error" role="alert">{error}</p> : null}
        <div className="student-cta-group">
          <Button size="lg" className="student-cta" loading={busy} onClick={() => void start()}>
            Start {ROUND_SIZE} questions
          </Button>
        </div>
      </div>
    );
  }

  if (phase === 'empty') {
    return (
      <div className="student-stack focus-session">
        <FocusHeader label="Subject practice" mode="hunt" />
        <h1 className="student-h1">Subject practice</h1>
        <div style={{margin: '8px 0'}}><EmptyArtwork variant="cleared" /></div>
        <EmptyState
          title={`No questions to show in ${subject} right now.`}
          body="Subject practice shows reviewed questions you haven’t answered in the last 14 days. Try another subject; questions you missed also come back in today’s paper."
          action={<Button variant="secondary" onClick={() => setPhase('pick')}>Pick another subject</Button>}
        />
      </div>
    );
  }

  if (phase === 'summary') {
    return (
      <div className="student-stack focus-session">
        <FocusHeader label="Subject practice" mode="hunt" />
        {answers.length > 0 ? <ExaminerScoreMark score={rightCount} total={answers.length} /> : null}
        <h1 className="student-h1">{rightCount} of {answers.length} right.</h1>
        {sureWrong.length > 0 ? (
          <p>
            {sureWrong.length === 1 ? '1 sure-but-wrong:' : `${sureWrong.length} sure-but-wrong:`}{' '}
            {sureWrong.map((a) => a.title).join(', ')}.
          </p>
        ) : (
          <p className="student-muted">No sure-but-wrong answers this round.</p>
        )}

        {sureWrong.length > 0 && added === null ? (
          <section className="student-section" aria-labelledby="add-traps">
            <h2 id="add-traps" className="ui-heading">Add it to your traps?</h2>
            <div className="student-chips">
              {sureWrong.map((a) => (
                <Chip
                  key={a.conceptId}
                  selected={chosenToAdd.includes(a.conceptId)}
                  onClick={() =>
                    setChosenToAdd((list) =>
                      list.includes(a.conceptId) ? list.filter((id) => id !== a.conceptId) : [...list, a.conceptId],
                    )
                  }
                >
                  <span style={{display: 'inline-flex', alignItems: 'center', gap: 6}}>
                    <TrapTransitionGlyph size={20} />
                    <span>{a.title}</span>
                  </span>
                </Chip>
              ))}
            </div>
            {error ? <p className="student-error" role="alert">{error}</p> : null}
            <Button size="lg" className="student-cta" disabled={chosenToAdd.length === 0} loading={busy} onClick={() => void addToTraps()}>
              {savedSoFar > 0 ? `Retry ${chosenToAdd.length}` : 'Add to my traps'}
            </Button>
          </section>
        ) : null}

        {added !== null ? (
          <p role="status" className="student-muted">
            {added === 0 ? 'Nothing added.' : `Added ${added} ${added === 1 ? 'trap' : 'traps'} to your list.`}
          </p>
        ) : null}

        <div className="student-cta-group">
          <LinkButton href="/" size="lg" className="student-cta">Back to home</LinkButton>
          <Button variant="secondary" size="lg" className="student-cta" onClick={() => setPhase('pick')}>
            Practise again
          </Button>
        </div>
      </div>
    );
  }

  const item = items[index];
  if (!item) return null;

  return (
    <>
      <div className="student-stack focus-session">
        <FocusHeader label="Subject practice progress" done={index} total={items.length} mode="hunt" />
        <OfflineQueueBanner
          queuedCount={offlineQueue.queuedCount}
          queuedVersionChanged={offlineQueue.queuedVersionChanged}
          sessionExpired={offlineQueue.sessionExpired}
          flushing={offlineQueue.flushing}
          onFlush={() => void offlineQueue.flush()}
        />
        <h1 className="student-h1">Subject practice</h1>
        <div className="student-progress">
          <div className="student-card-tags">
            <p className="ui-caption student-muted">
              Question {index + 1} of {items.length} · {subject}
            </p>
            <ReviewProvenance basis={item.reviewBasis} />
          </div>
        </div>
        <QuestionView
          stem={item.stem}
          options={item.options}
          selected={selected}
          multiple={item.selectionKind === 'multiple'}
          stemRef={stem}
          stemLabel={'Question ' + (index + 1) + ' of ' + items.length}
          reviewBasis={item.reviewBasis}
          reviewedAt={item.reviewedAt}
          itemId={preview ? undefined : item.itemId}
          versionId={preview ? undefined : item.versionId}
          onSelect={(i) => {
            if (!reveal && !answerKey.current) setSelected((p) => chooseOption(p, i, item.selectionKind === 'multiple'));
          }}
          askConfidence
          confidence={confidence}
          onConfidence={(value) => {
            if (answerKey.current) return;
            setConfidence(value);
          }}
          syncState={syncState}
          reveal={reveal}
        />
        {reveal ? <p className="ui-small student-muted">This question is about {item.title}.</p> : null}
        {reveal && !reveal.correct ? <MissPicker key={item.itemId} itemId={item.itemId} act={act} confidence={confidence} /> : null}
      </div>
      <div className="student-sticky">
        {error ? <p className="student-error" role="alert">{error}</p> : null}
        {skippable && !reveal ? <Button variant="secondary" onClick={advance}>Skip this question</Button> : null}
        {reveal ? (
          <Button size="lg" className="student-cta" onClick={advance}>
            {index + 1 < items.length ? 'Next question' : 'See result'}
          </Button>
        ) : (
          <Button
            size="lg"
            className="student-cta"
            disabled={selected.length === 0 || confidence === null || skippable}
            loading={busy}
            onClick={() => void check()}
          >
            {selected.length === 0 ? 'Choose an answer' : confidence === null ? 'Select confidence' : 'Check answer'}
          </Button>
        )}
      </div>
    </>
  );
}
