'use client';

import {useEffect, useRef, useState} from 'react';
import Link from 'next/link';
import {Clock, Flag} from 'lucide-react';
import {Button, LinkButton, buttonClassName} from '../ui';
import type {Confidence, ConfidencePreview} from '../ui';
import type {ContrastCard, DiagnosticSummary, Graded, QuizItem} from '../../lib/traps';
import {enqueueOfflineAction, flushOfflineQueue, readOfflineQueue, type OfflineAction} from '../../lib/offline-queue';
import {chooseOption, newRequestKey, previewActions, realActions} from './actions';
import {QuestionView} from './QuestionView';
import {report as reportPerf} from '../../lib/perf-client';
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
const LABEL: Record<QuizMode, string> = {daily: 'Today’s paper', diagnostic: 'Baseline check', recheck: 'Day-30 recheck', blind: 'Sure but wrong', bank: 'All questions'};
const ANSWER_MODE = {daily: 'daily', diagnostic: 'diagnostic', recheck: 'recheck', blind: 'practice', bank: 'practice'} as const;

function shortDate(iso?: string | null): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return d.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', timeZone: 'UTC'});
}

function currentProfileScope(): string {
  if (typeof window === 'undefined') return 'default';
  try {
    return window.localStorage.getItem('recall.profile') || 'default';
  } catch {
    return 'default';
  }
}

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
  exam = 'neetpg',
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
  exam?: 'neetpg' | 'inicet';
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
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [intervalPreview, setIntervalPreview] = useState<ConfidencePreview | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(() => new Set());
  const [saveBusy, setSaveBusy] = useState(false);
  const [queuedCount, setQueuedCount] = useState(0);
  const [queuedVersionChanged, setQueuedVersionChanged] = useState(0);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [syncState, setSyncState] = useState<'saved' | 'local' | null>(null);
  const [flushing, setFlushing] = useState(false);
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
  const currentItem = items[index];


  // Fetch interval preview whenever the current item changes
  useEffect(() => {
    if (preview || !currentItem || finished) {
      setIntervalPreview(null);
      return;
    }
    let alive = true;
    setIntervalPreview(null);
    void act.previewIntervalsAction(currentItem.itemId).then((r) => {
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
  }, [act, currentItem, finished, preview]);

  // Flush any previously queued offline answers on mount and when back online
  async function flushQueued() {
    if (preview || typeof window === 'undefined') return;
    const scope = currentProfileScope();
    const pending = readOfflineQueue(window.localStorage, scope);
    setQueuedCount(pending.length);
    if (pending.length === 0) return;
    setFlushing(true);
    try {
      const result = await flushOfflineQueue(
        async (entry: OfflineAction) => {
          const p = (entry.payload ?? entry) as {
            itemId: string;
            versionId: string;
            selectedIndices: number[];
            confidence: Confidence | null;
            mode: string;
            requestKey: string;
          };
          const r = await realActions.answerAction({
            itemId: p.itemId,
            versionId: p.versionId,
            selectedIndices: p.selectedIndices,
            confidence: p.confidence,
            mode: p.mode as 'daily' | 'diagnostic' | 'recheck' | 'practice',
            requestKey: p.requestKey,
          });
          if (r.ok) return {ok: true};
          return {
            ok: false,
            versionChanged: Boolean('versionChanged' in r && r.versionChanged),
          };
        },
        window.localStorage,
        scope,
      );
      setQueuedCount(result.remaining);
      if (result.versionChanged.length > 0) setQueuedVersionChanged((n) => n + result.versionChanged.length);
      if (result.remaining === 0) setSessionExpired(false);
    } finally {
      setFlushing(false);
    }
  }

  useEffect(() => {
    if (preview || typeof window === 'undefined') return;
    void flushQueued();
    const onOnline = () => { void flushQueued(); };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [preview]);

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

  // Keyboard shortcuts: A-D / 1-9 for options, S/U/G for confidence, Enter for Check/Next
  useEffect(() => {
    if (finished) return;
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const textField = target?.closest('input,select,textarea,[contenteditable=true]');
      if (textField) return;
      const interactive = target?.closest('button,a,summary');

      if (event.key === 'Enter') {
        const onConfidence = target?.getAttribute('role') === 'radio';
        if (!onConfidence && interactive) return;
        event.preventDefault();
        if (reveal) advance();
        else void check();
        return;
      }

      if (reveal || requestKey.current) return;
      const item = items[index];
      if (!item) return;

      const lower = event.key.toLowerCase();
      if (/^[1-9]$/.test(event.key)) {
        const i = Number(event.key) - 1;
        if (i < item.options.length) {
          event.preventDefault();
          setSelected((p) => chooseOption(p, i, item.selectionKind === 'multiple'));
        }
        return;
      }
      if (lower >= 'a' && lower <= 'h') {
        const i = lower.charCodeAt(0) - 97;
        if (i < item.options.length) {
          event.preventDefault();
          setSelected((p) => chooseOption(p, i, item.selectionKind === 'multiple'));
        }
        return;
      }
      if (selected.length > 0 && (lower === 's' || lower === 'u' || lower === 'g')) {
        event.preventDefault();
        setConfidence(lower === 's' ? 'sure' : lower === 'u' ? 'unsure' : 'guess');
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  async function toggleSave(itemId: string) {
    if (preview || saveBusy) return;
    setSaveBusy(true);
    try {
      const r = await act.toggleSavedItemAction(itemId);
      if (r.ok) {
        setSavedIds((prev) => {
          const next = new Set(prev);
          if (r.data.saved) next.add(itemId);
          else next.delete(itemId);
          return next;
        });
      }
    } finally {
      setSaveBusy(false);
    }
  }

  async function check(overrideConfidence?: Confidence) {
    const item = items[index];
    const effectiveConfidence = overrideConfidence ?? confidence;
    if (!item || selected.length === 0 || effectiveConfidence === null || skippable || sending.current) return;
    sending.current = true;
    const checkStart = performance.now();
    checkStartedAt.current = checkStart;
    setBusy(true);
    setError(null);
    requestKey.current ??= newRequestKey();
    const payload = {
      itemId: item.itemId,
      versionId: item.versionId,
      selectedIndices: selected,
      confidence: effectiveConfidence,
      mode: ANSWER_MODE[mode],
      requestKey: requestKey.current,
    };

    try {
      const r = await act.answerAction(payload);
      sending.current = false;
      setBusy(false);
      reportPerf('answer', location.pathname, performance.now() - checkStart);
      if (!r.ok) {
        const expired = Boolean('sessionExpired' in r && r.sessionExpired);
        if (expired && !preview && typeof window !== 'undefined') {
          const scope = currentProfileScope();
          const list = enqueueOfflineAction({idempotencyKey: payload.requestKey, type: 'answer', payload}, window.localStorage, scope);
          setQueuedCount(list.length);
          setSessionExpired(true);
          setSyncState('local');
        }
        setError(r.message);
        setSkippable('skippable' in r && Boolean(r.skippable));
        return;
      }
      setSyncState('saved');
      setReveal(r.data);
      setAnswers((list) => [...list, {title: item.title, correct: r.data.correct, sure: effectiveConfidence === 'sure'}]);
    } catch {
      sending.current = false;
      setBusy(false);
      if (!preview && typeof window !== 'undefined') {
        const scope = currentProfileScope();
        const list = enqueueOfflineAction({idempotencyKey: payload.requestKey, type: 'answer', payload}, window.localStorage, scope);
        setQueuedCount(list.length);
        setSyncState('local');
        setError('Could not reach Recall. Kept on this phone for 7 days; it will save when you reconnect.');
      } else {
        setError('Could not reach Recall. Try again.');
      }
    }
  }

  function advance() {
    requestKey.current = null;
    setError(null);
    setSkippable(false);
    setSourcesOpen(false);
    setReportOpen(false);
    setSyncState(null);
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
  const progressDone = reveal ? position + 1 : position;
  const dueText = shortDate(reveal?.dueOn);

  return (
    <>
      <div className="student-stack focus-session q2-session" ref={questionRoot}>
        <FocusHeader
          label={`${extra ? EXTRA_LABEL : LABEL[mode]} progress`}
          done={progressDone}
          current={position}
          total={total}
          exitHref={bank?.backHref}
          mode={mode}
        />
        <h1 className="sr-only">{title ?? (extra ? EXTRA_LABEL : LABEL[mode])}</h1>

        {queuedCount > 0 ? (
          <div className="mp-offline-banner" role="status" aria-live="polite">
            <div className="mp-offline-banner__row">
              <p className="ui-small">
                <strong>{queuedCount} {queuedCount === 1 ? 'answer is' : 'answers are'} not saved yet.</strong>{' '}
                Kept on this phone for 7 days.
              </p>
              {sessionExpired ? (
                <LinkButton href="/sign-in" variant="secondary" size="md">
                  Sign in and save {queuedCount} {queuedCount === 1 ? 'answer' : 'answers'}
                </LinkButton>
              ) : (
                <Button variant="secondary" size="md" loading={flushing} onClick={() => void flushQueued()}>
                  Save {queuedCount} {queuedCount === 1 ? 'answer' : 'answers'} now
                </Button>
              )}
            </div>
          </div>
        ) : null}

        {queuedVersionChanged > 0 ? (
          <p className="student-notice" role="status">
            {queuedVersionChanged} {queuedVersionChanged === 1 ? 'question changed; answer it again.' : 'questions changed; answer them again.'}
          </p>
        ) : null}

        {!reveal ? (
          <div className="q2-meta-row">
            {item.subject ? <span className="q2-meta-row__subject">{item.subject}</span> : null}
            <ReviewProvenance basis={item.reviewBasis} />
          </div>
        ) : null}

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
          intervalPreview={intervalPreview}
          showShortcuts
          exam={exam}
          saved={savedIds.has(item.itemId)}
          onToggleSave={preview ? undefined : () => void toggleSave(item.itemId)}
          saveBusy={saveBusy}
          syncState={syncState}
          reveal={reveal}
          externalMetaControls
          sourcesOpen={sourcesOpen}
          reportOpen={reportOpen}
        />

        {showFirstNote && mode === 'diagnostic' && position === 0 ? (
          <FirstQuestionNote
            picked={selected.length > 0}
            revealed={Boolean(reveal)}
            correct={Boolean(reveal?.correct)}
            confidence={confidence}
          />
        ) : null}

        {reveal && mode === 'diagnostic' && !preview && position === 2 && total > 3 ? (
          <div className="q2-pause-row">
            <span className="ui-small student-muted">Three done. Stop after any answer; it’s kept.</span>
            <LinkButton href="/" variant="secondary">Stop for now</LinkButton>
          </div>
        ) : null}

        {reveal && !reveal.correct ? (
          <MissPicker
            key={item.itemId}
            itemId={item.itemId}
            conceptId={reveal.conceptId ?? item.conceptId}
            act={act}
            confidence={confidence}
          />
        ) : null}
      </div>

      <div className="student-sticky q2-sticky">
        {error ? <p className="student-error" role="alert">{error}</p> : null}
        {error && skippable && !reveal ? (
          <div className="student-cta-group">
            <Button variant="secondary" size="lg" className="student-cta" onClick={advance}>Skip this question</Button>
            <Button variant="ghost" onClick={() => window.location.reload()}>Refresh this set</Button>
          </div>
        ) : null}

        {reveal ? (
          <>
            <div className="q2-sticky__meta">
              <span className="q2-sticky__due">
                {dueText ? (
                  <>
                    <Clock size={15} strokeWidth={1.7} aria-hidden="true" />
                    <span>Review again {dueText}</span>
                  </>
                ) : null}
              </span>
              <span className="q2-sticky__actions">
                <button
                  type="button"
                  className="q2-sticky__link"
                  aria-expanded={sourcesOpen}
                  onClick={() => {
                    setSourcesOpen((v) => !v);
                    setReportOpen(false);
                  }}
                >
                  Sources
                </button>
                {!preview ? (
                  <button
                    type="button"
                    className="q2-sticky__link"
                    aria-expanded={reportOpen}
                    onClick={() => {
                      setReportOpen((v) => !v);
                      setSourcesOpen(false);
                    }}
                  >
                    <Flag size={14} strokeWidth={1.7} aria-hidden="true" />
                    <span>Report</span>
                  </button>
                ) : null}
              </span>
            </div>
            <Button size="lg" className="student-cta q2-sticky__btn" onClick={advance} aria-keyshortcuts="Enter">
              {index + 1 < items.length ? 'Next question' : 'See result'}
              <kbd className="mp-kbd mp-kbd--btn" aria-hidden="true">Enter</kbd>
            </Button>
          </>
        ) : (
          <Button
            size="lg"
            className="student-cta q2-sticky__btn"
            disabled={selected.length === 0 || confidence === null || skippable}
            loading={busy}
            onClick={() => void check()}
            aria-keyshortcuts="Enter"
          >
            Check answer
            <kbd className="mp-kbd mp-kbd--btn" aria-hidden="true">Enter</kbd>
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

/** After a wrong answer: 2x2 grid of one-tap reason chips. */
export function MissPicker({
  itemId,
  conceptId,
  act,
}: {
  itemId: string;
  conceptId?: string;
  act: typeof realActions;
  confidence?: Confidence | null;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [contrast, setContrast] = useState<ContrastCard | null>(null);

  // A second miss on either look-alike concept within 30 days offers the card without a tag.
  useEffect(() => {
    if (!conceptId) return;
    let alive = true;
    void act.contrastCardAfterMissesAction(conceptId).then((c) => {
      if (alive && c.ok && c.data) setContrast((prev) => prev ?? c.data);
    });
    return () => { alive = false; };
  }, [act, conceptId]);

  async function pick(reason: (typeof REASONS)[number]['value']) {
    if (picked === reason) return;
    const before = picked;
    setPicked(reason);
    setNote(null);
    const r = await act.tagMissAction(itemId, reason);
    if (!r.ok) {
      setPicked(before);
      setNote(`Not saved. ${r.message}`);
      return;
    }
    setNote('Noted.');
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
      {note ? <p className="q2-miss__note" aria-live="polite">{note}</p> : null}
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
  const byConf = diagnostic?.result?.byConfidence;
  const weakestSubjects = (diagnostic?.result?.bySubject ?? [])
    .slice()
    .sort((a, b) => (a.answered ? a.correct / a.answered : 1) - (b.answered ? b.correct / b.answered : 1))
    .slice(0, 3);

  return (
    <div className="student-stack focus-session">
      <FocusHeader label={LABEL[mode]} mode={mode} />
      {shownTotal > 0 ? <ExaminerScoreMark score={shownRight} total={shownTotal} /> : null}
      {mode === 'diagnostic' ? (
        <>
          <h1 className="student-h1">Your starting line: {shownRight} of {shownTotal} right.</h1>
          <p className="student-muted">Today’s paper is built from these answers. Recheck opens 30 days from today so you can see what stuck on the same questions.</p>
          {byConf ? (
            <table className="student-table">
              <caption className="ui-small student-muted">Answers by how sure you were</caption>
              <thead>
                <tr>
                  <th scope="col">Confidence</th>
                  <th scope="col">Right</th>
                  <th scope="col">Wrong</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Sure</th>
                  <td className="ui-num">{byConf.sure.right}</td>
                  <td className={`ui-num${byConf.sure.wrong > 0 ? ' msheet-pen' : ''}`}>{byConf.sure.wrong}</td>
                </tr>
                <tr>
                  <th scope="row">Unsure</th>
                  <td className="ui-num">{byConf.unsure.right}</td>
                  <td className="ui-num">{byConf.unsure.wrong}</td>
                </tr>
                <tr>
                  <th scope="row">Guess</th>
                  <td className="ui-num">{byConf.guess.right}</td>
                  <td className="ui-num">{byConf.guess.wrong}</td>
                </tr>
              </tbody>
            </table>
          ) : null}
          {weakestSubjects.length > 0 ? (
            <div className="student-section">
              <h2 className="ui-heading">Subjects to watch</h2>
              <ul className="student-list">
                {weakestSubjects.map((s) => (
                  <li key={s.subject} className="student-row">
                    <span className="student-row__title">{s.subject}</span>
                    <span className="ui-small ui-num">{s.correct} / {s.answered}</span>
                  </li>
                ))}
              </ul>
              <p className="ui-small student-muted">1 question a subject is a hint, not a verdict.</p>
            </div>
          ) : null}
          <p className="student-muted">Your exam sets the marking. <Link href="/settings" className="student-link">Pick NEET-PG or INI-CET in Settings</Link>.</p>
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
          {sureWrong.length === 1 ? '1 trap' : `${sureWrong.length} traps`}: you were sure but wrong on {sureWrong.join(', ')}. {sureWrong.length === 1 ? 'It comes' : 'They come'} back tomorrow.
        </p>
      ) : null}
      <div className="student-cta-group">
        {mode === 'daily' ? (
          <LinkButton href="/" size="lg" className="student-cta">Done for today</LinkButton>
        ) : mode === 'blind' ? (
          <LinkButton href="/" size="lg" className="student-cta">Back to home</LinkButton>
        ) : mode === 'diagnostic' ? (
          <LinkButton href="/practice" size="lg" className="student-cta">Start today’s paper</LinkButton>
        ) : (
          <LinkButton href="/progress" size="lg" className="student-cta">See your progress</LinkButton>
        )}
        {mode === 'daily' ? (
          <LinkButton href="/practice?extra=1" variant="secondary" size="lg" className="student-cta">{extra ? 'Another extra set' : 'Extra practice'}</LinkButton>
        ) : mode === 'diagnostic' ? (
          <LinkButton href="/progress" variant="secondary" size="lg" className="student-cta">See my mark sheet</LinkButton>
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
            ? 'Missed questions also come back in today’s paper.'
            : `${fmt(left)} ${filter === 'wrong' ? 'to fix' : 'new'} left in ${scope}. Missed questions also come back in today’s paper.`}
      </p>
      {steps}
    </div>
  );
}
