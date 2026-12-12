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

type QuizMode = 'daily' | 'diagnostic' | 'recheck' | 'blind' | 'bank';
type Answer = {title: string; correct: boolean; sure: boolean};
/** All questions: what is left after this set, and where to go when it runs out. */
export type BankContext = {
  filter: 'unseen' | 'wrong' | 'all';
  /** Questions matching the filter before this set started (null: no end, as with Random). */
  left: number | null;
  /** The subject or concept the set came from, for "You have finished …". */
  scopeName: string;
  backHref: string;
  backLabel: string;
  nextConcept: {title: string; href: string} | null;
  againHref: string | null;
};

const EXTRA_LABEL = 'Extra practice';
const LABEL: Record<QuizMode, string> = {daily: 'Today’s paper', diagnostic: 'Baseline check', recheck: 'Day-30 recheck', blind: 'Blind spots', bank: 'All questions'};
// Blind-spot and all-questions answers count as ordinary practice.
const ANSWER_MODE = {daily: 'daily', diagnostic: 'diagnostic', recheck: 'recheck', blind: 'practice', bank: 'practice'} as const;

/**
 * One question at a time: answer, say how sure you were, check, read the rationale.
 * Used for the daily set, the baseline check and its day-30 recheck.
 * `answeredBefore` counts questions of this session already answered on an earlier visit.
 */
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
}: {
  mode: QuizMode;
  items: QuizItem[];
  answeredBefore?: number;
  preview?: boolean;
  /** Heading in place of the mode's own label (all questions: the subject or concept). */
  title?: string;
  /** All questions: where "Next 20 questions" and "Back" lead. */
  nextHref?: string;
  backHref?: string;
  bank?: BankContext;
  /** Daily mode only: an explicit extra set after today's paper is done. */
  extra?: boolean;
}) {
  const act = preview ? previewActions : realActions;
  // Answers revalidate the page, which re-renders it with fewer remaining questions:
  // keep the set this session started with.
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
  // One request key per question, reused if Check is sent again, so a resend is never a second answer.
  const requestKey = useRef<string | null>(null);
  // Set synchronously: two taps in one frame both see busy === false.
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

  // Only real diagnostic results may rely on the server's complete attempt, never this device's sitting.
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

  // After Check, bring the verdict into view above the sticky button, and move focus to it.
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
        // A confidence choice keeps focus after it is picked; Enter there checks the answer.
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
          <FocusHeader label={extra ? EXTRA_LABEL : LABEL[mode]} />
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
        <FocusHeader label={`${extra ? EXTRA_LABEL : LABEL[mode]} progress`} done={position} total={total} exitHref={bank?.backHref} />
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
          <button key={r.value} type="button" className="miss__chip" aria-pressed={picked === r.value} onClick={() => void pick(r.value)}>
            {r.label}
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
        <FocusHeader label={LABEL[mode]} />
        <h1 className="student-h1">Your check is still in progress</h1>
        <p>There are questions left in your saved set.</p>
        <a className={buttonClassName('primary', 'lg', 'student-cta')} href={mode === 'recheck' ? '/recheck' : '/diagnostic'}>Resume your check</a>
      </div>
    );
  }

  if (mode === 'daily' && answers.length === 0) {
    return (
      <div className="student-stack focus-session">
        <FocusHeader label={LABEL.daily} />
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

  return (
    <div className="student-stack focus-session">
      <FocusHeader label={LABEL[mode]} />
      {mode === 'diagnostic' ? (
        <>
          <h1 className="student-h1">Baseline done.</h1>
          <p>{diagnostic?.result ? diagnostic.result.correct : right} of {diagnostic?.result ? diagnostic.result.answered : answers.length} checked answers right.</p>
          <p className="student-muted">Your daily practice uses these answers. In 30 days, you can recheck the same question versions that are still available.</p>
          {diagnostic?.result && diagnostic.result.answered < diagnostic.result.total ? (
            <p className="student-muted">{diagnostic.result.total - diagnostic.result.answered} questions were not scored because their versions were no longer available.</p>
          ) : null}
        </>
      ) : mode === 'recheck' ? (
        <>
          <h1 className="student-h1">Recheck done.</h1>
          <p>{diagnostic?.result ? diagnostic.result.correct : right} of {diagnostic?.result ? diagnostic.result.answered : answers.length} checked answers right across all sittings.</p>
          <PairedRecall comparison={diagnostic?.comparison ?? null} />
        </>
      ) : (
        <>
          {mode === 'daily' && !extra ? <p className="ui-caption student-muted">Today’s paper is done.</p> : null}
          <h1 className="student-h1">{right} of {answers.length} right.</h1>
          <p className="student-muted">Missed questions come back tomorrow. Ones you knew come back later, further apart.</p>
        </>
      )}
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

/**
 * End of an all-questions set: the score, the answer strip, and a next step that always leads
 * somewhere. "Next N" only while questions remain; then the next unfinished concept, or a random
 * round of the same, and back to the subject.
 */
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
        // A full link, so the page fetches a fresh set.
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
        <FocusHeader label={LABEL.bank} exitHref={back} />
        <h1 className="student-h1">{filter === 'wrong' ? 'No mistakes to fix here.' : filter === 'unseen' ? `You have answered every question in ${scope}.` : 'No questions here.'}</h1>
        <p className="student-muted">{filter === 'all' ? 'Nothing matches this choice. Pick a different subject or concept.' : 'Pick what to do next.'}</p>
        {steps}
      </div>
    );
  }

  return (
    <div className="student-stack focus-session">
      <FocusHeader label={LABEL.bank} exitHref={back} />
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
