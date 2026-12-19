'use client';

import {memo, useState} from 'react';
import {cx} from './cx';

export type PaletteItemState = 'unanswered' | 'answered' | 'marked' | 'current';

export type PaletteItem = {
  index: number;
  label?: string;
  answered: boolean;
  marked: boolean;
};

export type PaletteFilter = 'all' | 'marked' | 'unanswered';

export type PaletteProps = {
  items: ReadonlyArray<PaletteItem>;
  currentIndex: number;
  onSelect: (index: number) => void;
  showFilters?: boolean;
  className?: string;
};

export const Palette = memo(function Palette({items, currentIndex, onSelect, showFilters = true, className}: PaletteProps) {
  const [filter, setFilter] = useState<PaletteFilter>('all');

  const answeredCount = items.filter((item) => item.answered).length;
  const markedCount = items.filter((item) => item.marked).length;
  const unansweredCount = items.length - answeredCount;

  const visible = items.filter((item) => {
    if (filter === 'marked') return item.marked;
    if (filter === 'unanswered') return !item.answered;
    return true;
  });

  return (
    <section aria-label="Question palette" className={cx('mp-palette', className)}>
      {showFilters ? (
        <div className="mp-palette__filters" role="group" aria-label="Filter questions">
          <button
            type="button"
            className="ui-chip"
            aria-pressed={filter === 'all'}
            onClick={() => setFilter('all')}
          >
            All <span className="ui-num">({items.length})</span>
          </button>
          <button
            type="button"
            className="ui-chip"
            aria-pressed={filter === 'marked'}
            onClick={() => setFilter('marked')}
          >
            Marked <span className="ui-num">({markedCount})</span>
          </button>
          <button
            type="button"
            className="ui-chip"
            aria-pressed={filter === 'unanswered'}
            onClick={() => setFilter('unanswered')}
          >
            Not answered <span className="ui-num">({unansweredCount})</span>
          </button>
        </div>
      ) : null}

      <div className="mp-palette__legend" aria-hidden="true">
        <span><i className="mp-palette__dot" data-state="answered" /> Answered ({answeredCount})</span>
        <span><i className="mp-palette__dot" data-state="marked" /> Marked ({markedCount})</span>
        <span><i className="mp-palette__dot" data-state="unanswered" /> Not answered ({unansweredCount})</span>
      </div>

      {visible.length === 0 ? (
        <p className="ui-small student-muted">No questions match this filter.</p>
      ) : (
        <ol className="mp-palette__grid">
          {visible.map((item) => {
            const isCurrent = item.index === currentIndex;
            const state: PaletteItemState = isCurrent
              ? 'current'
              : item.marked
                ? 'marked'
                : item.answered
                  ? 'answered'
                  : 'unanswered';
            const num = item.label ?? String(item.index + 1);
            const stateWords = [
              isCurrent ? 'current' : null,
              item.answered ? 'answered' : 'not answered',
              item.marked ? 'marked for review' : null,
            ].filter(Boolean).join(', ');
            return (
              <li key={item.index}>
                <button
                  type="button"
                  className="mp-palette__cell ui-num"
                  data-state={state}
                  data-answered={item.answered ? 'true' : 'false'}
                  data-marked={item.marked ? 'true' : 'false'}
                  aria-current={isCurrent ? 'true' : undefined}
                  aria-label={`Question ${num}, ${stateWords}`}
                  onClick={() => onSelect(item.index)}
                >
                  <span>{num}</span>
                  {item.marked ? <span className="mp-palette__flag" aria-hidden="true">*</span> : null}
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
});
