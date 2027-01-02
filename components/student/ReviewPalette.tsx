'use client';

import {memo, useState, type KeyboardEvent, type RefObject} from 'react';
import type {MockReviewItem, MockReviewOutcome} from '../../lib/traps';
import {Button} from '../ui/Button';
import {NumberField} from '../ui/Field';
import {cx} from '../ui/cx';

const OUTCOME_ARIA: Record<MockReviewOutcome, string> = {
  wrong: 'wrong',
  skipped: 'skipped',
  correct: 'correct',
};

export type ReviewPaletteProps = {
  items: ReadonlyArray<MockReviewItem>;
  matchingItemIndices: ReadonlySet<number>;
  activeItemIndex: number | null;
  maxQuestionNumber: number;
  onJump: (itemIndex: number) => void;
  jumpInputRef?: RefObject<HTMLInputElement | null>;
  showHeading?: boolean;
  className?: string;
};

export const ReviewPalette = memo(function ReviewPalette({
  items,
  matchingItemIndices,
  activeItemIndex,
  maxQuestionNumber,
  onJump,
  jumpInputRef,
  showHeading = true,
  className,
}: ReviewPaletteProps) {
  const [jumpText, setJumpText] = useState('');
  const [jumpError, setJumpError] = useState<string | null>(null);

  const matchingCount = matchingItemIndices.size;

  function submitJump() {
    const trimmed = jumpText.trim();
    if (!trimmed) {
      setJumpError(`Enter a question number from 1 to ${maxQuestionNumber}.`);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > maxQuestionNumber) {
      setJumpError(`Enter a number between 1 and ${maxQuestionNumber}.`);
      return;
    }
    setJumpError(null);
    setJumpText('');
    onJump(parsed - 1);
  }

  function handleJumpKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      submitJump();
    }
  }

  return (
    <section aria-label="Question palette" className={cx('mp-review-palette', className)}>
      {showHeading ? (
        <div className="mp-review-palette__head">
          <h2 className="mp-review-palette__title ui-num">
            Question palette · {matchingCount} matching
          </h2>
        </div>
      ) : null}

      <div className="mp-review-palette__jump" role="search" aria-label="Jump to question number">
        <NumberField
          ref={jumpInputRef}
          label="Jump to question number"
          hideLabel
          min={1}
          max={maxQuestionNumber}
          value={jumpText}
          onChange={(e) => {
            setJumpText(e.target.value);
            if (jumpError) setJumpError(null);
          }}
          onKeyDown={handleJumpKeyDown}
          placeholder="Jump to Q#"
          aria-invalid={jumpError ? true : undefined}
          className="ui-num"
        />
        <Button
          variant="secondary"
          onClick={submitJump}
        >
          Go
        </Button>
      </div>
      {jumpError ? (
        <p className="mp-review-palette__error ui-small" role="alert">
          {jumpError}
        </p>
      ) : null}

      <div className="mp-review-palette__legend" aria-hidden="true">
        <span><i className="mp-review-palette__dot" data-outcome="wrong" /> Wrong</span>
        <span><i className="mp-review-palette__dot" data-outcome="skipped" /> Skipped</span>
        <span><i className="mp-review-palette__dot" data-outcome="correct" /> Correct</span>
        <span>
          <i className="mp-review-palette__dot" data-outcome="marked">
            <span className="mp-review-palette__dot-flag">*</span>
          </i>
          Marked
        </span>
      </div>

      {items.length === 0 ? (
        <p className="ui-small student-muted">No questions in this section.</p>
      ) : (
        <ol className="mp-review-palette__grid">
          {items.map((item) => {
            const qNum = item.itemIndex + 1;
            const isMatch = matchingItemIndices.has(item.itemIndex);
            const isCurrent = item.itemIndex === activeItemIndex;
            const ariaParts = [
              `Question ${qNum}`,
              OUTCOME_ARIA[item.outcome],
              item.marked ? 'marked' : null,
              isCurrent ? 'current' : null,
              !isMatch ? 'outside current filter' : null,
            ].filter(Boolean);
            return (
              <li key={item.itemIndex}>
                <button
                  type="button"
                  className="mp-review-palette__tile ui-tactile ui-num"
                  data-outcome={item.outcome}
                  data-match={isMatch ? 'true' : 'false'}
                  data-current={isCurrent ? 'true' : undefined}
                  data-marked={item.marked ? 'true' : undefined}
                  aria-current={isCurrent ? 'true' : undefined}
                  aria-label={ariaParts.join(', ')}
                  onClick={() => onJump(item.itemIndex)}
                >
                  <span>{qNum}</span>
                  {item.marked ? <span className="mp-review-palette__flag" aria-hidden="true">*</span> : null}
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
});
