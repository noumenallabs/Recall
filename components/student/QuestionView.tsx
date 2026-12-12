import {useEffect, useId, useRef, type KeyboardEvent, type Ref} from 'react';
import {ConfidenceStrip, OptionButton} from '../ui';
import type {Confidence, OptionState} from '../ui';
import type {Graded} from '../../lib/traps';
import {formatDay} from './format';
import {QuestionIssueForm} from './QuestionIssueForm';
import {MarginCaret, VerdictCheck, VerdictCross} from '../svg/ExamPrimitives';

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

/** Strip repetitive lead-ins like "Correct." or "B is correct." from rationales (A7). */
function cleanRationale(text: string): string {
  return text.replace(/^(?:(?:Option\s+)?[A-H]\s+is\s+correct\.?\s*|Correct\.?\s*)/i, '').trim() || text;
}

function optionState(index: number, selected: readonly number[], answer: readonly number[], revealed: boolean): OptionState {
  if (revealed) {
    if (answer.includes(index)) return 'correct';
    if (selected.includes(index)) return 'wrong';
    return 'dimmed';
  }
  return selected.includes(index) ? 'selected' : 'idle';
}

function reviewSources(raw?: GradeFeedback['sources']) {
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
  const distractors = reveal
    ? reveal.options.map((_, index) => index).filter((index) => !answer.includes(index))
    : [];
  const showConfidence = askConfidence && chosen.length > 0 && reveal === null;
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
      <div
        role={multiple ? 'group' : 'radiogroup'}
        aria-label={multiple ? 'Options, select all that apply' : 'Options'}
        className="student-options"
      >
        {options.map((option, index) => (
          <OptionButton
            key={index}
            ref={(node) => { optionRefs.current[index] = node; }}
            letter={letter(index)}
            state={optionState(index, chosen, answer, reveal !== null)}
            ringedWrong={reveal !== null && !reveal.correct && confidence === 'sure'}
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
        <div ref={confidenceRef} className="student-question__confidence">
          <p className="student-question__prompt" id={promptId}>
            {multiple ? 'How sure are you?' : 'How sure are you? Tap to check.'}
          </p>
          <ConfidenceStrip label="How sure are you?" labelId={promptId} value={confidence} onChange={onConfidence} />
        </div>
      ) : null}

      {reveal ? (
        <div className="student-reveal">
          <p
            className="student-reveal__verdict"
            data-correct={reveal.correct}
            role="status"
            aria-live="polite"
            tabIndex={-1}
          >
            <span aria-hidden="true" style={{display: 'inline-flex', verticalAlign: 'middle', marginRight: 6}}>
              {reveal.correct ? <VerdictCheck size={18} animate /> : <VerdictCross size={18} ringed={confidence === 'sure'} animate />}
            </span>
            {reveal.correct ? 'Right.' : 'Not this one.'}
            {verdictNote(reveal.correct, askConfidence, confidence)}
            <span className="sr-only">
              {reveal.correct
                ? ` Correct ${answer.length > 1 ? 'answers' : 'answer'}: ${answer.map(letter).join(', ')}.`
                : ` ${multiple ? 'Your choices' : 'Your answer'}: ${chosen.length > 0 ? chosen.map(letter).join(', ') : 'none'}. Correct ${answer.length > 1 ? 'answers' : 'answer'}: ${answer.map(letter).join(', ')}.`}
            </span>
          </p>
          <section className="student-rationale" aria-label="Explanation">
            {answer.map((index) => (
              <p key={index}>
                <strong>Why {letter(index)} is right:</strong>{' '}
                {cleanRationale(reveal.options[index].rationale)}
              </p>
            ))}
            {distractors.length > 0 ? (
              <details className="why-not-details" open={!reveal.correct}>
                <summary style={{display: 'inline-flex', alignItems: 'center', gap: 6}}>
                  <MarginCaret size={14} />
                  <span>Why not {distractors.map(letter).join(', ')}?</span>
                </summary>
                <div className="why-not-details__list">
                  {distractors.map((index) => {
                    const wasPicked = chosen.includes(index);
                    return (
                      <p key={index} className={wasPicked ? 'why-not-details__picked' : undefined}>
                        <strong>
                          {letter(index)}
                          {wasPicked ? ' (your pick)' : ''}:
                        </strong>{' '}
                        {reveal.options[index].rationale}
                      </p>
                    );
                  })}
                </div>
              </details>
            ) : null}
          </section>
          {due ? <p className="student-question__due">Next review: <time dateTime={due}>{formatDay(due)}</time>.</p> : null}
          <details className="student-review-details">
            <summary style={{display: 'inline-flex', alignItems: 'center', gap: 6}}>
              <MarginCaret size={14} />
              <span>Review &amp; sources</span>
            </summary>
            <dl>
              <div>
                <dt>Review</dt>
                <dd>{reviewBasis === 'ai' ? 'An AI review checked the key and explanations. Clinicians did not sign off.' :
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
