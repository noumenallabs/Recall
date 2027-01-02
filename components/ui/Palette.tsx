'use client';

import {memo, useState} from 'react';
import {Chip} from './Chip';
import {cx} from './cx';
import {useAnnouncer} from './LiveRegion';

export type PaletteItemState =
  | 'not-visited'
  | 'not-answered'
  | 'answered'
  | 'marked'
  | 'answered-marked';

export type PaletteItem = {
  index: number;
  label?: string;
  answered: boolean;
  marked: boolean;
  visited?: boolean;
  disabled?: boolean;
  /** Put aside by the learner (skipped today or paused), so it cannot be opened. */
  skipped?: boolean;
  hasDraft?: boolean;
};

export type PaletteFilter =
  | 'all'
  | 'not-visited'
  | 'not-answered'
  | 'marked'
  | 'answered-marked';

export type PaletteProps = {
  items: ReadonlyArray<PaletteItem>;
  currentIndex: number;
  onSelect: (index: number) => void;
  showFilters?: boolean;
  showMarked?: boolean;
  compact?: boolean;
  className?: string;
};

export function getPaletteItemState(item: PaletteItem, isCurrent = false): PaletteItemState {
  if (item.answered && item.marked) return 'answered-marked';
  if (item.answered) return 'answered';
  if (item.marked) return 'marked';
  if (item.visited === false && !isCurrent) return 'not-visited';
  return 'not-answered';
}

const FILTER_ANNOUNCEMENT_LABEL: Record<PaletteFilter, string> = {
  all: 'all',
  'not-visited': 'not visited',
  'not-answered': 'not answered',
  marked: 'marked',
  'answered-marked': 'answered and marked',
};

const STATE_ARIA_LABEL: Record<PaletteItemState, string> = {
  'not-visited': 'not visited',
  'not-answered': 'not answered',
  answered: 'answered',
  marked: 'marked for review',
  'answered-marked': 'answered and marked for review',
};

export const Palette = memo(function Palette({
  items,
  currentIndex,
  onSelect,
  showFilters = true,
  showMarked = true,
  compact = false,
  className,
}: PaletteProps) {
  const {announcePolite} = useAnnouncer();
  const [filter, setFilter] = useState<PaletteFilter>('all');

  const counts: Record<PaletteItemState, number> = {
    'not-visited': 0,
    'not-answered': 0,
    answered: 0,
    marked: 0,
    'answered-marked': 0,
  };
  const itemStates = items.map((item) => {
    const isCurrent = item.index === currentIndex;
    const state = getPaletteItemState(item, isCurrent);
    counts[state] += 1;
    return {item, isCurrent, state};
  });

  function selectFilter(next: PaletteFilter) {
    setFilter(next);
    const count = next === 'all' ? items.length : counts[next];
    if (count === 0) {
      announcePolite('No questions match this filter.');
    } else {
      const label = FILTER_ANNOUNCEMENT_LABEL[next];
      announcePolite(`Showing ${count} ${count === 1 ? 'question' : 'questions'} (${label}).`);
    }
  }

  const visible = filter === 'all' ? itemStates : itemStates.filter((entry) => entry.state === filter);

  return (
    <section aria-label="Question palette" className={cx('mp-palette', compact && 'mp-palette--compact', className)}>
      {showFilters ? (
        <div className="mp-palette__filters" role="group" aria-label="Filter questions">
          <Chip
            selected={filter === 'all'}
            showCheck={false}
            count={`(${items.length})`}
            onClick={() => selectFilter('all')}
          >
            All
          </Chip>
          <Chip
            selected={filter === 'not-visited'}
            showCheck={false}
            count={`(${counts['not-visited']})`}
            onClick={() => selectFilter('not-visited')}
          >
            Not visited
          </Chip>
          <Chip
            selected={filter === 'not-answered'}
            showCheck={false}
            count={`(${counts['not-answered']})`}
            onClick={() => selectFilter('not-answered')}
          >
            Not answered
          </Chip>
          {showMarked ? (
            <>
              <Chip
                selected={filter === 'marked'}
                showCheck={false}
                count={`(${counts.marked})`}
                onClick={() => selectFilter('marked')}
              >
                Marked
              </Chip>
              <Chip
                selected={filter === 'answered-marked'}
                showCheck={false}
                count={`(${counts['answered-marked']})`}
                onClick={() => selectFilter('answered-marked')}
              >
                Answered &amp; marked
              </Chip>
            </>
          ) : null}
        </div>
      ) : null}

      <div className="mp-palette__legend" aria-hidden="true">
        <span><i className="mp-palette__dot" data-state="not-visited" /> Not visited ({counts['not-visited']})</span>
        <span><i className="mp-palette__dot" data-state="not-answered" /> Not answered ({counts['not-answered']})</span>
        <span><i className="mp-palette__dot" data-state="answered" /> Answered ({counts.answered})</span>
        {items.some((item) => item.hasDraft && item.index !== currentIndex) ? (
          <span><i className="mp-palette__dot mp-palette__dot--draft" /> Unsaved draft</span>
        ) : null}
        {showMarked ? (
          <>
            <span>
              <i className="mp-palette__dot" data-state="marked">
                <span className="mp-palette__dot-flag">*</span>
              </i>
              Marked ({counts.marked})
            </span>
            <span className="mp-palette__legend-wide">
              <i className="mp-palette__dot" data-state="answered-marked">
                <span className="mp-palette__dot-saved">
                  *<i className="mp-palette__dot-saved-dot" />
                </span>
              </i>
              Answered &amp; marked ({counts['answered-marked']})
            </span>
          </>
        ) : null}
      </div>

      {visible.length === 0 ? (
        <p className="ui-small student-muted">No questions match this filter.</p>
      ) : (
        <ol className="mp-palette__grid">
          {visible.map(({item, isCurrent, state}) => {
            const num = item.label ?? String(item.index + 1);
            const stateWords = [
              isCurrent ? 'current' : null,
              item.skipped ? 'skipped' : STATE_ARIA_LABEL[state],
              item.hasDraft && !isCurrent ? 'unsaved draft' : null,
            ].filter(Boolean).join(', ');
            const showDraft = Boolean(item.hasDraft && !isCurrent);
            return (
              <li key={item.index}>
                <button
                  type="button"
                  className="mp-palette__cell ui-num"
                  data-state={state}
                  data-current={isCurrent ? 'true' : undefined}
                  data-answered={item.answered ? 'true' : 'false'}
                  data-marked={item.marked ? 'true' : 'false'}
                  data-draft={showDraft ? 'true' : undefined}
                  aria-current={isCurrent ? 'true' : undefined}
                  aria-label={`Question ${num}, ${stateWords}`}
                  disabled={Boolean(item.disabled)}
                  onClick={() => {
                    if (!item.disabled) onSelect(item.index);
                  }}
                >
                  <span>{num}</span>
                  {showDraft ? <span className="mp-palette__draft-dot" aria-hidden="true" /> : null}
                  {state === 'answered-marked' ? (
                    <span className="mp-palette__saved-flag" aria-hidden="true">
                      *<i className="mp-palette__saved-dot" />
                    </span>
                  ) : state === 'marked' ? (
                    <span className="mp-palette__flag" aria-hidden="true">*</span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
});
