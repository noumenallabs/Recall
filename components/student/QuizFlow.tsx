'use client';

import {useEffect, useRef, useState} from 'react';
import {Button, LinkButton, buttonClassName} from '../ui';
import type {Confidence} from '../ui';
import type {Graded, QuizItem} from '../../lib/traps';
import {newRequestKey, previewActions, realActions} from './actions';
import {QuestionView} from './QuestionView';
import {FocusHeader} from './FocusHeader';
import {ReviewProvenance} from './ReviewProvenance';
import {AnswerStrip} from './charts/AnswerStrip';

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
  baselineCorrect = null,
  preview = false,
  title,
  nextHref,
  backHref,
  bank,
}: {
  mode: QuizMode;
  items: QuizItem[];
  answeredBefore?: number;
  baselineCorrect?: number | null;
  preview?: boolean;
  /** Heading in place of the mode's own label (all questions: the subject or concept). */
  title?: string;
  /** All questions: where "Next 20 questions" and "Back" lead. */
  nextHref?: string;
  backHref?: string;
  bank?: BankContext;
}) {
  const act = preview ? previewActions : realActions;
  // Answers revalidate the page, which re-renders it with fewer remaining questions:
  // keep the set this session started with.
  const [{items, answeredBefore}] = useState({items: initialItems, answeredBefore: initialAnsweredBefore});
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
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
  const total = answeredBefore + items.length;

  // After Check, bring the verdict into view above the sticky button, and move focus to it.
  useEffect(() => {
    if (!reveal) return;
    const verdict = document.querySelector<HTMLElement>('.student-reveal__verdict');
    if (!verdict) return;
    const sticky = document.querySelector('.student-sticky')?.getBoundingClientRect().top ?? window.innerHeight;
    if (verdict.getBoundingClientRect().bottom > sticky - 24) {
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      verdict.scrollIntoView({block: 'start', behavior: smooth ? 'smooth' : 'auto'});
    }
    verdict.focus({preventScroll: true});
  }, [reveal]);

  useEffect(() => {
    if (finished) return;
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const tag = (event.target as HTMLElement | null)?.tagName ?? '';
      if (event.key === 'Enter') {
        // A confidence choice keeps focus after it is picked; Enter there checks the answer.
        const onConfidence = (event.target as HTMLElement | null)?.getAttribute('role') === 'radio';
        if (!onConfidence && ['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'A'].includes(tag)) return;
        event.preventDefault();
        if (reveal) advance();
        else void check();
        return;
      }
      if (/^[1-4]$/.test(event.key) && !reveal && !['INPUT', 'SELECT', 'TEXTAREA'].includes(tag)) {
        const i = Number(event.key) - 1;
        const item = items[index];
        if (item && i < item.options.length) setSelected(i);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  async function check() {
    const item = items[index];
    if (!item || selected === null || confidence === null || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    requestKey.current ??= newRequestKey();
    const r = await act.answerAction({itemId: item.itemId, chosen: selected, confidence, mode: ANSWER_MODE[mode], requestKey: requestKey.current});
    sending.current = false;
    setBusy(false);
    if (!r.ok) {
      setError(r.message);
      setSkippable('skippable' in r && Boolean(r.skippable));
      return;
    }
    setReveal(r.data);
    setAnswers((list) => [...list, {title: item.title, correct: r.data.correct, sure: confidence === 'sure'}]);
  }

  function advance() {
    requestKey.current = null;
    setError(null);
    setSkippable(false);
    if (index + 1 < items.length) {
      setIndex(index + 1);
      setSelected(null);
      setConfidence(null);
      setReveal(null);
    } else {
      setFinished(true);
    }
  }

  if (finished) {
    return <Summary mode={mode} answers={answers} baselineCorrect={baselineCorrect} total={total} nextHref={nextHref} backHref={backHref} bank={bank} />;
  }

  const item = items[index];
  if (!item) return null;
  const position = answeredBefore + index;

  return (
    <>
      <div className="student-stack focus-session">
        <FocusHeader label={`${LABEL[mode]} progress`} done={position} total={total} exitHref={bank?.backHref} />
        <h1 className={mode === 'bank' ? 'focus-title' : 'student-h1'}>{title ?? LABEL[mode]}</h1>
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
          onSelect={(i) => {
            if (!reveal) setSelected(i);
          }}
          askConfidence
          confidence={confidence}
          onConfidence={setConfidence}
          reveal={reveal}
        />
        {reveal ? <p className="ui-small student-muted">This question is about {item.title}.</p> : null}
        {reveal && !reveal.correct ? <MissPicker key={item.itemId} itemId={item.itemId} act={act} /> : null}
      </div>
      <div className="student-sticky">
        {error ? <p className="student-error" role="alert">{error}</p> : null}
        {error && skippable && !reveal ? (
          <Button variant="secondary" size="lg" className="student-cta" onClick={advance}>
            Skip this question
          </Button>
        ) : null}
        {reveal ? (
          <Button size="lg" className="student-cta" onClick={advance}>
            {index + 1 < items.length ? 'Next question' : 'See result'}
          </Button>
        ) : (
          <Button
            size="lg"
            className="student-cta"
            disabled={selected === null || confidence === null}
            loading={busy}
            onClick={() => void check()}
          >
            Check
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

/** After a wrong answer: one optional tap saying why. Saved on that answer and summed on Home. */
function MissPicker({itemId, act}: {itemId: string; act: typeof realActions}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  async function pick(reason: (typeof REASONS)[number]['value']) {
    if (picked === reason) return;
    setPicked(reason);
    setNote(null);
    const r = await act.tagMissAction(itemId, reason);
    setNote(r.ok ? 'Noted. It counts towards your examiner’s notes.' : r.message);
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
  baselineCorrect,
  total,
  nextHref = '/bank',
  backHref = '/bank',
  bank,
}: {
  mode: QuizMode;
  answers: Answer[];
  baselineCorrect: number | null;
  total: number;
  nextHref?: string;
  backHref?: string;
  bank?: BankContext;
}) {
  const right = answers.filter((a) => a.correct).length;
  const sureWrong = [...new Set(answers.filter((a) => !a.correct && a.sure).map((a) => a.title))];

  if (mode === 'bank') return <BankSummary answers={answers} nextHref={nextHref} backHref={backHref} bank={bank} />;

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
          <p>
            {answers.length === total ? `${right} of ${total} right.` : `${right} of ${answers.length} right this sitting.`}{' '}
            Your daily practice now starts from these answers.
          </p>
          <p className="student-muted">The same questions come back as a recheck in 30 days, to show what stuck.</p>
        </>
      ) : mode === 'recheck' ? (
        <>
          <h1 className="student-h1">Recheck done.</h1>
          <p>
            {right} of {answers.length} right
            {baselineCorrect !== null ? `, against ${baselineCorrect} on your baseline.` : '.'}
          </p>
        </>
      ) : (
        <>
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
          <LinkButton href="/practice" size="lg" className="student-cta">Next 20 questions</LinkButton>
        ) : mode === 'blind' ? (
          <LinkButton href="/" size="lg" className="student-cta">Back to home</LinkButton>
        ) : (
          <LinkButton href="/progress" size="lg" className="student-cta">See your progress</LinkButton>
        )}
        {mode === 'daily' ? (
          <LinkButton href="/" variant="secondary" size="lg" className="student-cta">Back to home</LinkButton>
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
