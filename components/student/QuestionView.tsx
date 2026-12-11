'use client';

import {useEffect, useRef} from 'react';
import {ConfidenceStrip, OptionButton} from '../ui';
import type {Confidence, OptionState} from '../ui';
import type {Graded} from '../../lib/traps';

type QuestionViewProps = {
  stem: string;
  options: string[];
  selected: number | null;
  onSelect: (index: number) => void;
  askConfidence: boolean;
  confidence: Confidence | null;
  onConfidence: (value: Confidence) => void;
  /** Set after the answer is checked. Shows the verdict and the rationales. */
  reveal: Graded | null;
};

const CONFIDENCE_WORD: Record<Confidence, string> = {sure: 'sure', unsure: 'unsure', guess: 'guessing'};

function verdictNote(correct: boolean, askConfidence: boolean, confidence: Confidence | null): string | null {
  if (!askConfidence || confidence === null) return null;
  if (!correct && confidence === 'sure') return ' You were sure, so this is a trap.';
  return ` You were ${CONFIDENCE_WORD[confidence]}.`;
}

const letter = (index: number) => String.fromCharCode(65 + index);

function optionState(index: number, selected: number | null, reveal: Graded | null): OptionState {
  if (reveal) {
    if (index === reveal.answerIndex) return 'correct';
    if (index === selected) return 'wrong';
    return 'dimmed';
  }
  return index === selected ? 'selected' : 'idle';
}

/** Shared multiple-choice UI for study and trap-hunt. The server never sends the answer before a check. */
export function QuestionView({
  stem,
  options,
  selected,
  onSelect,
  askConfidence,
  confidence,
  onConfidence,
  reveal,
}: QuestionViewProps) {
  const showConfidence = askConfidence && selected !== null && reveal === null;
  const confidenceRef = useRef<HTMLDivElement>(null);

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
  }, [showConfidence, selected]);

  return (
    <div className="student-question">
      <p className="student-stem">{stem}</p>

      <div role="group" aria-label="Options" className="student-options">
        {options.map((text, index) => (
          <OptionButton
            key={index}
            letter={letter(index)}
            state={optionState(index, selected, reveal)}
            disabled={reveal !== null}
            onClick={() => onSelect(index)}
          >
            {text}
          </OptionButton>
        ))}
      </div>

      {showConfidence ? (
        <div ref={confidenceRef} className="student-confidence">
          <ConfidenceStrip label="How sure were you?" value={confidence} onChange={onConfidence} />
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
                ? ` Correct answer: ${letter(reveal.answerIndex)}.`
                : ` Your answer: ${selected !== null ? letter(selected) : 'none'}. Correct answer: ${letter(reveal.answerIndex)}.`}
            </span>
          </p>
          <section className="student-rationale" aria-label="Rationale">
            <p>
              <strong>{letter(reveal.answerIndex)} is correct.</strong>{' '}
              {reveal.options[reveal.answerIndex].rationale}
            </p>
            {!reveal.correct && selected !== null ? (
              <p>
                <strong>{letter(selected)} was your answer.</strong> {reveal.options[selected].rationale}
              </p>
            ) : null}
          </section>
        </div>
      ) : null}
    </div>
  );
}
