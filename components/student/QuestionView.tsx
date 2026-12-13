import {useEffect, useId, useRef, useState, type KeyboardEvent, type Ref} from 'react';
import {ChevronRight} from 'lucide-react';
import {ConfidenceStrip, OptionButton} from '../ui';
import type {Confidence, OptionState} from '../ui';
import type {Graded} from '../../lib/traps';
import {formatDay} from './format';
import {QuestionIssueForm} from './QuestionIssueForm';

type GradeFeedback = Graded & {
  versionId?: string;
  dueOn?: string | null;
  answerIndices?: readonly number[];
  sources?: ReadonlyArray<{label: string; url: string}>;
};

type QuestionViewProps = {
  stem: string;
  options: string[];
  /** Number/null remains supported for legacy single-answer callers. */
  selected: number | readonly number[] | null;
  onSelect: (index: number) => void;
  multiple?: boolean;
  stemRef?: Ref<HTMLHeadingElement>;
  stemLabel?: string;
  itemId?: string;
  versionId?: string;
  reviewBasis?: 'ai' | 'clinician' | null;
  reviewedAt?: string | null;
  askConfidence: boolean;
  confidence: Confidence | null;
  onConfidence: (value: Confidence) => void;
  /** Set after the answer is checked. Shows the verdict and the rationales. */
  reveal: GradeFeedback | null;
  /** When true, QuizFlow renders the sticky-bar Sources / Report controls and toggles open panels via props. */
  externalMetaControls?: boolean;
  sourcesOpen?: boolean;
  reportOpen?: boolean;
};

const CONFIDENCE_WORD: Record<Confidence, string> = {sure: 'sure', unsure: 'unsure', guess: 'guessing'};

function verdictParts(correct: boolean, askConfidence: boolean, confidence: Confidence | null): {
  heading: string;
  meta: string | null;
  tone: 'blue' | 'pen';
} {
  if (correct) {
    return {
      heading: 'Right.',
      meta: askConfidence && confidence && confidence !== 'sure' ? `You were ${CONFIDENCE_WORD[confidence]}.` : null,
      tone: 'blue',
    };
  }
  if (askConfidence && confidence === 'sure') {
    return {
      heading: 'Sure, and wrong.',
      meta: 'That makes it a trap. On exam day it costs a mark.',
      tone: 'pen',
    };
  }
  return {
    heading: 'Wrong.',
    meta: askConfidence && confidence ? `You were ${CONFIDENCE_WORD[confidence]}.` : null,
    tone: 'pen',
  };
}

const letter = (index: number) => String.fromCharCode(65 + index);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const localDate = (date?: string | null) =>
  date && /^\d{4}-\d{2}-\d{2}(?:$|T)/.test(date) ? date.slice(0, 10) : null;

/** Strip repetitive lead-ins like "Correct." or "B is correct." from rationales. */
function cleanRationale(text: string): string {
  return text.replace(/^(?:(?:Option\s+)?[A-H]\s+is\s+correct\.?\s*|Correct\.?\s*)/i, '').trim() || text;
}

function joinLetters(indices: number[]): string {
  const letters = indices.map(letter);
  if (letters.length <= 1) return letters.join('');
  if (letters.length === 2) return `${letters[0]} and ${letters[1]}`;
  return `${letters.slice(0, -1).join(', ')} and ${letters[letters.length - 1]}`;
}

function optionState(index: number, selected: readonly number[], answer: readonly number[], revealed: boolean): OptionState {
  if (revealed) {
    if (answer.includes(index)) return 'correct';
    if (selected.includes(index)) return 'wrong';
    return 'dimmed';
  }
  return selected.includes(index) ? 'selected' : 'idle';
}

export function reviewSources(raw?: GradeFeedback['sources']) {
  return (raw ?? []).filter((source) => {
    try {
      const url = new URL(source.url);
      return Boolean(source.label.trim()) && url.protocol === 'https:' && !url.username && !url.password;
    } catch {
      return false;
    }
  });
}

/** The same presentation for baseline, daily practice and trap study. No key is shown until graded. */
export function QuestionView({
  stem,
  options,
  selected,
  onSelect,
  multiple = false,
  stemRef,
  stemLabel,
  itemId,
  versionId,
  reviewBasis,
  reviewedAt,
  askConfidence,
  confidence,
  onConfidence,
  reveal,
  externalMetaControls = false,
  sourcesOpen = false,
  reportOpen = false,
}: QuestionViewProps) {
  const promptId = useId();
  const [othersOpen, setOthersOpen] = useState(false);

  // Reset disclosure when question changes
  useEffect(() => {
    setOthersOpen(false);
  }, [stem, reveal === null]);

  const chosen = typeof selected === 'number' ? [selected] : selected ?? [];
  const answer = reveal
    ? (reveal.answerIndices ?? (typeof reveal.answerIndex === 'number' ? [reveal.answerIndex] : []))
        .filter((index) => reveal.options[index] != null)
    : [];
  const chosenWrong = reveal
    ? chosen.filter((index) => !answer.includes(index) && reveal.options[index] != null)
    : [];
  const otherDistractors = reveal
    ? reveal.options
        .map((_, index) => index)
        .filter((index) => !answer.includes(index) && !chosenWrong.includes(index))
    : [];

  // The certainty row is always in view before the reveal, so the student sees the second step is coming;
  // it switches on once an answer is picked.
  const showConfidence = askConfidence && reveal === null;
  const confidenceReady = showConfidence && chosen.length > 0;
  const sources = reviewSources(reveal?.sources);
  const due = localDate(reveal?.dueOn);
  const reviewed = localDate(reviewedAt);
  const shownVersion = reveal?.versionId ?? versionId;
  const confidenceRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const chosenKey = chosen.join(',');
  const activeRadioIndex = !multiple && chosen.length > 0 ? chosen[0] : 0;

  function onOptionKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (multiple || reveal !== null || options.length === 0) return;
    let next: number | null = null;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1) % options.length;
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (index - 1 + options.length) % options.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = options.length - 1;
    if (next === null) return;
    event.preventDefault();
    onSelect(next);
    optionRefs.current[next]?.focus();
  }

  useEffect(() => {
    if (!confidenceReady) return;
    const row = confidenceRef.current;
    if (!row) return;
    const barTop = document.querySelector('.student-sticky')?.getBoundingClientRect().top ?? window.innerHeight;
    if (row.getBoundingClientRect().bottom > barTop - 8) {
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      row.scrollIntoView({block: 'end', behavior: smooth ? 'smooth' : 'auto'});
    }
  }, [confidenceReady, chosenKey]);

  const verdict = reveal ? verdictParts(reveal.correct, askConfidence, confidence) : null;
  const canReport = Boolean(
    reveal && itemId && versionId && uuid.test(itemId) && uuid.test(versionId) && reveal.versionId === versionId,
  );

  return (
    <div className={`q2-question${reveal ? ' q2-question--revealed' : ''}`}>
      {reveal && verdict ? (
        <div className="q2-verdict-wrap">
          <p
            className="student-reveal__verdict q2-verdict"
            data-correct={reveal.correct}
            data-tone={verdict.tone}
            role="status"
            aria-live="polite"
            tabIndex={-1}
          >
            {verdict.heading}
            <span className="sr-only">
              {verdict.meta ? ` ${verdict.meta}` : ''}
              {reveal.correct
                ? ` Correct ${answer.length > 1 ? 'answers' : 'answer'}: ${answer.map(letter).join(', ')}.`
                : ` ${multiple ? 'Your choices' : 'Your answer'}: ${chosen.length > 0 ? chosen.map(letter).join(', ') : 'none'}. Correct ${answer.length > 1 ? 'answers' : 'answer'}: ${answer.map(letter).join(', ')}.`}
            </span>
          </p>
          {verdict.meta ? <p className="q2-verdict__meta">{verdict.meta}</p> : null}
        </div>
      ) : (
        <h2 className="student-stem q2-stem" tabIndex={-1} ref={stemRef}>
          {stemLabel ? <span className="sr-only">{stemLabel}{'. '}</span> : null}
          {stem}
        </h2>
      )}

      {multiple && !reveal ? <p className="ui-small student-question__prompt">Select all that apply.</p> : null}

      <div
        role={multiple ? 'group' : 'radiogroup'}
        aria-label={multiple ? 'Options, select all that apply' : 'Options'}
        className={`student-options q2-options${reveal ? ' q2-options--compact' : ''}`}
      >
        {options.map((option, index) => (
          <OptionButton
            key={index}
            ref={(node) => { optionRefs.current[index] = node; }}
            letter={letter(index)}
            state={optionState(index, chosen, answer, reveal !== null)}
            ringedWrong={reveal !== null && !reveal.correct && confidence === 'sure'}
            compact={reveal !== null}
            disabled={reveal !== null}
            onClick={() => onSelect(index)}
            onKeyDown={(event) => onOptionKeyDown(event, index)}
            role={multiple ? 'checkbox' : 'radio'}
            aria-checked={chosen.includes(index)}
            tabIndex={multiple || reveal !== null ? 0 : index === activeRadioIndex ? 0 : -1}
          >
            {option}
          </OptionButton>
        ))}
      </div>

      {showConfidence ? (
        <div ref={confidenceRef} className="q2-confidence-wrap student-question__confidence">
          <p className="q2-confidence__label" id={promptId}>
            How sure are you?
            {confidenceReady ? null : <span className="q2-confidence__wait"> Pick an answer first.</span>}
          </p>
          <ConfidenceStrip
            label="How sure are you?"
            labelId={promptId}
            value={confidence}
            onChange={onConfidence}
            disabled={!confidenceReady}
          />
        </div>
      ) : null}

      {reveal ? (
        <div className="q2-reveal">
          <div className="q2-why-list" aria-label="Explanation">
            {answer.map((index) => (
              <section key={`ok-${index}`} className="q2-why q2-why--ok">
                <p>
                  <strong>Why {letter(index)}.</strong>{' '}
                  {cleanRationale(reveal.options[index].rationale)}
                </p>
              </section>
            ))}

            {chosenWrong.map((index) => (
              <section key={`wrong-${index}`} className="q2-why q2-why--wrong">
                <p>
                  <strong>Why not {letter(index)}.</strong>{' '}
                  {reveal.options[index].rationale}
                </p>
              </section>
            ))}

            {otherDistractors.length > 0 ? (
              <div className="q2-others">
                <button
                  type="button"
                  className="q2-others__toggle"
                  aria-expanded={othersOpen}
                  onClick={() => setOthersOpen((v) => !v)}
                >
                  <ChevronRight
                    size={15}
                    className={`q2-others__chev${othersOpen ? ' q2-others__chev--open' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Why not {joinLetters(otherDistractors)}</span>
                </button>
                {othersOpen ? (
                  <div className="q2-others__list">
                    {otherDistractors.map((index) => (
                      <section key={`other-${index}`} className="q2-why q2-why--other">
                        <p>
                          <strong>Why not {letter(index)}.</strong>{' '}
                          {reveal.options[index].rationale}
                        </p>
                      </section>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          {!externalMetaControls ? (
            <>
              {due ? (
                <p className="student-question__due">
                  Review again <time dateTime={due}>{formatDay(due)}</time>.
                </p>
              ) : null}
              <details className="student-review-details">
                <summary>Sources</summary>
                <SourcesList
                  reviewBasis={reviewBasis}
                  reviewed={reviewed}
                  shownVersion={shownVersion}
                  sources={sources}
                />
              </details>
              {canReport && itemId && versionId ? (
                <QuestionIssueForm key={versionId} itemId={itemId} versionId={versionId} />
              ) : null}
            </>
          ) : (
            <>
              {sourcesOpen ? (
                <section className="q2-meta-panel" aria-label="Review and sources">
                  <SourcesList
                    reviewBasis={reviewBasis}
                    reviewed={reviewed}
                    shownVersion={shownVersion}
                    sources={sources}
                  />
                </section>
              ) : null}
              {reportOpen && canReport && itemId && versionId ? (
                <section className="q2-meta-panel" aria-label="Report question issue">
                  <QuestionIssueForm key={versionId} itemId={itemId} versionId={versionId} inline />
                </section>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

function SourcesList({
  reviewBasis,
  reviewed,
  shownVersion,
  sources,
}: {
  reviewBasis?: 'ai' | 'clinician' | null;
  reviewed: string | null;
  shownVersion?: string;
  sources: ReadonlyArray<{label: string; url: string}>;
}) {
  return (
    <dl className="q2-sources-dl">
      <div>
        <dt>Review</dt>
        <dd>
          {reviewBasis === 'ai'
            ? 'An AI review checked the key and explanations. Clinicians did not sign off.'
            : reviewBasis === 'clinician'
              ? 'Checked and signed off by clinicians.'
              : 'Review details are not shown for this item.'}
        </dd>
      </div>
      {reviewed ? (
        <div>
          <dt>Reviewed</dt>
          <dd><time dateTime={reviewed}>{formatDay(reviewed)}</time></dd>
        </div>
      ) : null}
      {shownVersion ? (
        <div>
          <dt>Question version</dt>
          <dd>{shownVersion}</dd>
        </div>
      ) : null}
      <div>
        <dt>Public source links</dt>
        <dd>
          {sources.length > 0 ? (
            <ul>
              {sources.map(({label, url}, index) => (
                <li key={index}>
                  <a href={url} target="_blank" rel="noopener noreferrer">{label}</a>
                </li>
              ))}
            </ul>
          ) : (
            'No public source links are available for this version.'
          )}
        </dd>
      </div>
    </dl>
  );
}
