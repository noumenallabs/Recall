import {useEffect, useId, useRef, type Ref} from 'react';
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
};

const CONFIDENCE_WORD: Record<Confidence, string> = {sure: 'sure', unsure: 'unsure', guess: 'guessing'};

function verdictNote(correct: boolean, askConfidence: boolean, confidence: Confidence | null): string | null {
  if (!askConfidence || confidence === null) return null;
  if (!correct && confidence === 'sure') return ' You were sure, so this is a trap.';
  return ` You were ${CONFIDENCE_WORD[confidence]}.`;
}

const letter = (index: number) => String.fromCharCode(65 + index);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const localDate = (date?: string | null) => date && /^\d{4}-\d{2}-\d{2}(?:$|T)/.test(date) ? date.slice(0, 10) : null;

function optionState(index: number, selected: readonly number[], answer: readonly number[], revealed: boolean): OptionState {
  if (revealed) {
    if (answer.includes(index)) return 'correct';
    if (selected.includes(index)) return 'wrong';
    return 'dimmed';
  }
  return selected.includes(index) ? 'selected' : 'idle';
}

function reviewSources(raw?: GradeFeedback['sources']) {
  // Grading supplies only learner-visible anchors. Check the protocol again at the rendering boundary.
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
}: QuestionViewProps) {
  const promptId = useId();
  const chosen = typeof selected === 'number' ? [selected] : selected ?? [];
  const answer = reveal
    ? (reveal.answerIndices ?? (typeof reveal.answerIndex === 'number' ? [reveal.answerIndex] : []))
        .filter((index) => reveal.options[index] != null)
    : [];
  const wrong = reveal && !reveal.correct
    ? chosen.filter((index) => !answer.includes(index) && reveal.options[index] != null)
    : [];
  const showConfidence = askConfidence && chosen.length > 0 && reveal === null;
  const sources = reviewSources(reveal?.sources);
  const due = localDate(reveal?.dueOn);
  const reviewed = localDate(reviewedAt);
  const shownVersion = reveal?.versionId ?? versionId;
  const confidenceRef = useRef<HTMLDivElement>(null);
  const chosenKey = chosen.join(',');

  // Picking an option reveals the confidence row under the options. On a phone it can land under
  // the sticky Check bar, which then looks dead. Bring the row into view above the bar.
  useEffect(() => {
    if (!showConfidence) return;
    const row = confidenceRef.current;
    if (!row) return;
    const barTop = document.querySelector('.student-sticky')?.getBoundingClientRect().top ?? window.innerHeight;
    if (row.getBoundingClientRect().bottom > barTop - 8) {
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      row.scrollIntoView({block: 'end', behavior: smooth ? 'smooth' : 'auto'});
    }
  }, [showConfidence, chosenKey]);

  return (
    <div className="student-question">
      <h2 className="student-stem" tabIndex={-1} ref={stemRef}>
        {stemLabel ? <span className="sr-only">{stemLabel}{'. '}</span> : null}{stem}
      </h2>

      {multiple ? <p className="ui-small student-question__prompt">Select all that apply.</p> : null}
      <div role="group" aria-label={multiple ? 'Options, select all that apply' : 'Options'} className="student-options">
        {options.map((option, index) => (
          <OptionButton
            key={index}
            letter={letter(index)}
            state={optionState(index, chosen, answer, reveal !== null)}
            disabled={reveal !== null}
            onClick={() => onSelect(index)}
            {...(multiple ? {role: 'checkbox', 'aria-checked': chosen.includes(index), 'aria-pressed': undefined} : {})}
          >
            {option}
          </OptionButton>
        ))}
      </div>

      {showConfidence ? (
        <div ref={confidenceRef} className="student-question__confidence">
          <p className="student-question__prompt" id={promptId}>How sure are you?</p>
          <ConfidenceStrip label="How sure are you?" labelId={promptId} value={confidence} onChange={onConfidence} />
        </div>
      ) : null}

      {reveal ? (
        <div className="student-reveal">
          <p className="student-reveal__verdict" data-correct={reveal.correct} tabIndex={-1}>
            <span aria-hidden="true">{reveal.correct ? '✓ ' : '✗ '}</span>
            {reveal.correct ? 'Right.' : 'Not this one.'}
            {verdictNote(reveal.correct, askConfidence, confidence)}
            <span className="sr-only">
              {reveal.correct
                ? ` Correct ${answer.length > 1 ? 'answers' : 'answer'}: ${answer.map(letter).join(', ')}.`
                : ` ${multiple ? 'Your choices' : 'Your answer'}: ${chosen.length > 0 ? chosen.map(letter).join(', ') : 'none'}. Correct ${answer.length > 1 ? 'answers' : 'answer'}: ${answer.map(letter).join(', ')}.`}
            </span>
          </p>
          <section className="student-rationale" aria-label="Rationale">
            {answer.map((index) => (
              <p key={index}>
                <strong>{letter(index)} is correct.</strong>{' '}
                {reveal.options[index].rationale}
              </p>
            ))}
            {wrong.map((index) => (
              <p key={index}>
                <strong>{letter(index)} was {multiple ? 'one of your choices' : 'your answer'}.</strong>{' '}
                {reveal.options[index].rationale}
              </p>
            ))}
          </section>
          {due ? <p className="student-question__due">Next review: <time dateTime={due}>{formatDay(due)}</time>.</p> : null}
          <details className="student-review-details">
            <summary>Review &amp; sources</summary>
            <dl>
              <div>
                <dt>Review</dt>
                <dd>{reviewBasis === 'ai' ? 'Independent AI reviews agreed with the key. Clinicians did not sign off.' :
                  reviewBasis === 'clinician' ? 'Checked and signed off by clinicians.' :
                  'Review details are not shown for this item.'}</dd>
              </div>
              {reviewed ? <div><dt>Reviewed</dt><dd><time dateTime={reviewed}>{formatDay(reviewed)}</time></dd></div> : null}
              {shownVersion ? <div><dt>Question version</dt><dd>{shownVersion}</dd></div> : null}
              <div>
                <dt>Public source links</dt>
                <dd>{sources.length > 0 ?
                  <ul>{sources.map(({label, url}, index) => <li key={index}><a href={url} target="_blank" rel="noopener noreferrer">{label}</a></li>)}</ul> :
                  'No public source links are available for this version.'}</dd>
              </div>
            </dl>
          </details>
          {itemId && versionId && uuid.test(itemId) && uuid.test(versionId) && reveal.versionId === versionId ? (
            <QuestionIssueForm key={versionId} itemId={itemId} versionId={versionId} />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
