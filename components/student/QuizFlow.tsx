'use client';

import {useEffect, useRef, useState} from 'react';
import {Button, LinkButton, buttonClassName} from '../ui';
import type {Confidence} from '../ui';
import type {DiagnosticSummary, Graded, QuizItem} from '../../lib/traps';
import {chooseOption, newRequestKey, previewActions, realActions} from './actions';
import {QuestionView} from './QuestionView';
import {FocusHeader} from './FocusHeader';
import {ReviewProvenance} from './ReviewProvenance';
import {AnswerStrip} from './charts/AnswerStrip';
import {PairedRecall} from './PairedRecall';
import {ExaminerScoreMark} from '../svg/Charts';
import {MissReasonGlyph} from '../svg/ExamPrimitives';
import {FirstQuestionNote} from './FirstQuestionNote';

type QuizMode = 'daily' | 'diagnostic' | 'recheck' | 'blind' | 'bank';
type Answer = {title: string; correct: boolean; sure: boolean};

export type BankContext = {
  filter: 'unseen' | 'wrong' | 'all';
  left: number | null;
  scopeName: string;
  backHref: string;
  backLabel: string;
  nextConcept: {title: string; href: string} | null;
  againHref: string | null;
};

const EXTRA_LABEL = 'Extra practice';
const LABEL: Record<QuizMode, string> = {daily: 'Today’s paper', diagnostic: 'Baseline check', recheck: 'Day-30 recheck', blind: 'Blind spots', bank: 'All questions'};
const ANSWER_MODE = {daily: 'daily', diagnostic: 'diagnostic', recheck: 'recheck', blind: 'practice', bank: 'practice'} as const;

export function QuizFlow({
  mode,
  items: initialItems,
  answeredBefore: initialAnsweredBefore = 0,
  preview = false,
  title,
  nextHref,
  backHref,
  bank,
  extra = false,
  showFirstNote = false,
}: {
  mode: QuizMode;
  items: QuizItem[];
  answeredBefore?: number;
  preview?: boolean;
  title?: string;
  nextHref?: string;
  backHref?: string;
  bank?: BankContext;
  /** Daily mode only: an explicit extra set after today's paper is done. */
  extra?: boolean;
  /** Baseline check only: shows a one-time margin note on the first question when onboarding is enabled. */
  showFirstNote?: boolean;
}) {
  const act = preview ? previewActions : realActions;
  const [{items, answeredBefore}] = useState({items: initialItems, answeredBefore: initialAnsweredBefore});
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [reveal, setReveal] = useState<Graded | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [finished, setFinished] = useState(initialItems.length === 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skippable, setSkippable] = useState(false);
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

  useEffect(() => {
    if (!focusNewQuestion.current) return;
    focusNewQuestion.current = false;
    stem.current?.focus();
  }, [index]);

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

  useEffect(() => {
    if (finished) return;
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const interactive = target?.closest('button,input,select,textarea,a,summary,[contenteditable=true]');
      if (event.key === 'Enter') {
        const onConfidence = target?.getAttribute('role') === 'radio';
        if (!onConfidence && interactive) return;
        event.preventDefault();
        if (reveal) advance();
        else void check();
        return;
      }
      if (/^[1-9]$/.test(event.key) && !reveal && target?.closest('.focus-session') && !target.closest('input,select,textarea,[contenteditable=true]')) {
        const i = Number(event.key) - 1;
        const item = items[index];
        if (item && i < item.options.length && !requestKey.current) setSelected((p) => chooseOption(p, i, item.selectionKind === 'multiple'));
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  async function check(overrideConfidence?: Confidence) {
    const item = items[index];
    const effectiveConfidence = overrideConfidence ?? confidence;
    if (!item || selected.length === 0 || effectiveConfidence === null || skippable || sending.current) return;
    sending.current = true;
    checkStartedAt.current = performance.now();
    setBusy(true);
    setError(null);
    requestKey.current ??= newRequestKey();
    const r = await act.answerAction({itemId: item.itemId, versionId: item.versionId, selectedIndices: selected, confidence: effectiveConfidence, mode: ANSWER_MODE[mode], requestKey: requestKey.current});
    sending.current = false;
    setBusy(false);
    if (!r.ok) {
      setError(r.message);
      setSkippable('skippable' in r && Boolean(r.skippable));
      return;
    }
    setReveal(r.data);
    setAnswers((list) => [...list, {title: item.title, correct: r.data.correct, sure: effectiveConfidence === 'sure'}]);
  }

  function advance() {
    requestKey.current = null;
    setError(null);
    setSkippable(false);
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
    return <Summary mode={mode} extra={extra} answers={answers} diagnostic={diagnostic} preview={preview} nextHref={nextHref} backHref={backHref} bank={bank} />;
  }

  const item = items[index];
  if (!item) return null;
  const position = answeredBefore + index;

  return (
    <>
      <div className="student-stack focus-session" ref={questionRoot}>
        <FocusHeader label={`${extra ? EXTRA_LABEL : LABEL[mode]} progress`} done={position} total={total} exitHref={bank?.backHref} mode={mode} />
        <h1 className={mode === 'bank' ? 'focus-title' : 'student-h1'}>{title ?? (extra ? EXTRA_LABEL : LABEL[mode])}</h1>
        <div className="student-progress">
          <div className="student-card-tags">
            <p className="ui-caption student-muted">
              Question {position + 1} of {total}
              {item.subject ? ` · ${item.subject}` : ''}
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
          stemLabel={'Question ' + (position + 1) + ' of ' + total}
          reviewBasis={item.reviewBasis}
          reviewedAt={item.reviewedAt}
          itemId={preview ? undefined : item.itemId}
          versionId={preview ? undefined : item.versionId}
          onSelect={(i) => {
            if (!reveal && !requestKey.current) setSelected((p) => chooseOption(p, i, item.selectionKind === 'multiple'));
          }}
          askConfidence
          confidence={confidence}
          onConfidence={(value) => {
            if (requestKey.current) return;
            setConfidence(value);
          }}
          reveal={reveal}
        />
        {showFirstNote && mode === 'diagnostic' && position === 0 ? (
          <FirstQuestionNote
            revealed={Boolean(reveal)}
            correct={Boolean(reveal?.correct)}
            confidence={confidence}
          />
        ) : null}
        {reveal ? <p className="ui-small student-muted">This question is about {item.title}.</p> : null}
        {reveal && mode === 'diagnostic' && !preview && position === 2 && total > 3 ? (
          <div className="student-section">
            <p className="ui-small">First three checked. You can pause here and finish the same baseline later.</p>
            <LinkButton href="/" variant="secondary">Pause for now</LinkButton>
          </div>
        ) : null}
        {reveal && !reveal.correct ? <MissPicker key={item.itemId} itemId={item.itemId} act={act} confidence={confidence} /> : null}
      </div>
      <div className="student-sticky">
        {error ? <p className="student-error" role="alert">{error}</p> : null}
        {error && skippable && !reveal ? (
          <div className="student-cta-group">
            <Button variant="secondary" size="lg" className="student-cta" onClick={advance}>Skip this question</Button>
            <Button variant="ghost" onClick={() => window.location.reload()}>Refresh this set</Button>
          </div>
        ) : null}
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

const REASONS = [
  {value: 'didnt_know', label: 'Guessed / didn’t know'},
  {value: 'mixed_up', label: 'Mixed it up'},
  {value: 'misread', label: 'Misread'},
  {value: 'trap', label: 'Fell for a trap'},
] as const;

/** After a wrong answer: one optional tap saying why. Nothing is saved until the learner taps a reason. */
export function MissPicker({itemId, act, confidence}: {itemId: string; act: typeof realActions; confidence?: Confidence | null}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(confidence === 'guess' ? 'You guessed. Tap “Guessed / didn’t know” to note it, or pick another reason.' : null);

  async function pick(reason: (typeof REASONS)[number]['value']) {
    if (picked === reason) return;
    const before = picked;
    setPicked(reason);
    setNote(null);
    const r = await act.tagMissAction(itemId, reason);
    if (!r.ok) setPicked(before);
    setNote(r.ok ? 'Noted. It counts towards your examiner’s notes.' : `Not saved. ${r.message}`);
  }
  return (
    <div className="miss" role="group" aria-labelledby={`miss-${itemId}`}>
      <p id={`miss-${itemId}`} className="miss__title">Why did you miss it?</p>
      <div className="miss__chips">
        {REASONS.map((r) => (
          <button
            key={r.value}
            type="button"
            className="miss__chip"
            aria-pressed={picked === r.value}
            onClick={() => void pick(r.value)}
            style={{display: 'inline-flex', alignItems: 'center', gap: 6}}
          >
            <MissReasonGlyph reason={r.value} size={18} />
            <span>{r.label}</span>
          </button>
        ))}
      </div>
      <p className="miss__note" aria-live="polite">{note ?? 'Optional. One tap helps Recall spot the mistakes you repeat.'}</p>
    </div>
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
}: {
  mode: QuizMode;
  extra?: boolean;
  answers: Answer[];
  diagnostic: DiagnosticSummary | null;
  preview: boolean;
  nextHref?: string;
  backHref?: string;
  bank?: BankContext;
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
          <LinkButton href="/hunt" variant="secondary" size="lg" className="student-cta">Practise a subject</LinkButton>
        </div>
      </div>
    );
  }

  const shownRight = diagnostic?.result ? diagnostic.result.correct : right;
  const shownTotal = diagnostic?.result ? diagnostic.result.answered : answers.length;

  return (
    <div className="student-stack focus-session">
      <FocusHeader label={LABEL[mode]} mode={mode} />
      {shownTotal > 0 ? <ExaminerScoreMark score={shownRight} total={shownTotal} /> : null}
      {mode === 'diagnostic' ? (
        <>
          <h1 className="student-h1">Baseline done.</h1>
          <p>{shownRight} of {shownTotal} checked answers right.</p>
          <p className="student-muted">Your daily practice uses these answers. In 30 days, you can recheck the same question versions that are still available.</p>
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
          You were sure but wrong on {sureWrong.join(', ')}. Those are traps worth knowing about; they come back tomorrow.
        </p>
      ) : null}
      <div className="student-cta-group">
        {mode === 'daily' ? (
          <LinkButton href="/" size="lg" className="student-cta">Done for today</LinkButton>
        ) : mode === 'blind' ? (
          <LinkButton href="/" size="lg" className="student-cta">Back to home</LinkButton>
        ) : (
          <LinkButton href="/progress" size="lg" className="student-cta">See your progress</LinkButton>
        )}
        {mode === 'daily' ? (
          <LinkButton href="/practice?extra=1" variant="secondary" size="lg" className="student-cta">{extra ? 'Another extra set' : 'Extra practice'}</LinkButton>
        ) : mode === 'diagnostic' ? (
          <LinkButton href="/practice" variant="secondary" size="lg" className="student-cta">Start today’s paper</LinkButton>
        ) : (
          <LinkButton href="/hunt" variant="secondary" size="lg" className="student-cta">Practise a subject</LinkButton>
        )}
      </div>
    </div>
  );
}

const fmt = (x: number) => x.toLocaleString('en-IN');

function BankSummary({answers, nextHref = '/bank', backHref = '/bank', bank}: {answers: Answer[]; nextHref?: string; backHref?: string; bank?: BankContext}) {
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
        <p className="student-muted">{filter === 'all' ? 'Nothing matches this choice. Pick a different subject or concept.' : 'Pick what to do next.'}</p>
        {steps}
      </div>
    );
  }

  return (
    <div className="student-stack focus-session">
      <FocusHeader label={LABEL.bank} exitHref={back} mode="bank" />
      <ExaminerScoreMark score={right} total={answers.length} />
      <h1 className="student-h1">{right} of {answers.length} right.</h1>
      <AnswerStrip answers={answers} />
      <p className="student-muted">
        {left === 0
          ? filter === 'wrong'
            ? `That clears the mistakes in ${scope}.`
            : `You have answered every question in ${scope}.`
          : left === Infinity
            ? 'Missed questions also come back in your daily paper.'
            : `${fmt(left)} ${filter === 'wrong' ? 'to fix' : 'new'} left in ${scope}. Missed questions also come back in your daily paper.`}
      </p>
      {steps}
    </div>
  );
}
