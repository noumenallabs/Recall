"use client";

import { memo, useState } from "react";
import { Chip } from "./Chip";
import { cx } from "./cx";
import { useAnnouncer } from "./LiveRegion";

export type PaletteItemState = "unanswered" | "answered" | "marked" | "current";

export type PaletteItem = {
  index: number;
  label?: string;
  answered: boolean;
  marked: boolean;
};

export type PaletteFilter = "all" | "marked" | "unanswered";

export type PaletteProps = {
  items: ReadonlyArray<PaletteItem>;
  currentIndex: number;
  onSelect: (index: number) => void;
  showFilters?: boolean;
  className?: string;
};

export const Palette = memo(function Palette({
  items,
  currentIndex,
  onSelect,
  showFilters = true,
  className,
}: PaletteProps) {
  const { announcePolite } = useAnnouncer();
  const [filter, setFilter] = useState<PaletteFilter>("all");

  const answeredCount = items.filter((item) => item.answered).length;
  const markedCount = items.filter((item) => item.marked).length;
  const unansweredCount = items.length - answeredCount;

  function selectFilter(next: PaletteFilter) {
    setFilter(next);
    const count =
      next === "all"
        ? items.length
        : next === "marked"
          ? markedCount
          : unansweredCount;
    if (count === 0) {
      announcePolite("No questions match this filter.");
    } else {
      const label =
        next === "all" ? "all" : next === "marked" ? "marked" : "not answered";
      announcePolite(
        `Showing ${count} ${count === 1 ? "question" : "questions"} (${label}).`,
      );
    }
  }

  const visible = items.filter((item) => {
    if (filter === "marked") return item.marked;
    if (filter === "unanswered") return !item.answered;
    return true;
  });

  return (
    <section
      aria-label="Question palette"
      className={cx("mp-palette", className)}
    >
      {showFilters ? (
        <div
          className="mp-palette__filters"
          role="group"
          aria-label="Filter questions"
        >
          <Chip
            selected={filter === "all"}
            showCheck={false}
            count={`(${items.length})`}
            onClick={() => selectFilter("all")}
          >
            All
          </Chip>
          <Chip
            selected={filter === "marked"}
            showCheck={false}
            count={`(${markedCount})`}
            onClick={() => selectFilter("marked")}
          >
            Marked
          </Chip>
          <Chip
            selected={filter === "unanswered"}
            showCheck={false}
            count={`(${unansweredCount})`}
            onClick={() => selectFilter("unanswered")}
          >
            Not answered
          </Chip>
        </div>
      ) : null}

      <div className="mp-palette__legend" aria-hidden="true">
        <span>
          <i className="mp-palette__dot" data-state="answered" /> Answered (
          {answeredCount})
        </span>
        <span>
          <i className="mp-palette__dot" data-state="marked" /> Marked (
          {markedCount})
        </span>
        <span>
          <i className="mp-palette__dot" data-state="unanswered" /> Not answered
          ({unansweredCount})
        </span>
      </div>

      {visible.length === 0 ? (
        <p className="ui-small student-muted">
          No questions match this filter.
        </p>
      ) : (
        <ol className="mp-palette__grid">
          {visible.map((item) => {
            const isCurrent = item.index === currentIndex;
            const state: PaletteItemState = isCurrent
              ? "current"
              : item.marked
                ? "marked"
                : item.answered
                  ? "answered"
                  : "unanswered";
            const num = item.label ?? String(item.index + 1);
            const stateWords = [
              isCurrent ? "current" : null,
              item.answered ? "answered" : "not answered",
              item.marked ? "marked for review" : null,
            ]
              .filter(Boolean)
              .join(", ");
            return (
              <li key={item.index}>
                <button
                  type="button"
                  className="mp-palette__cell ui-num"
                  data-state={state}
                  data-answered={item.answered ? "true" : "false"}
                  data-marked={item.marked ? "true" : "false"}
                  aria-current={isCurrent ? "true" : undefined}
                  aria-label={`Question ${num}, ${stateWords}`}
                  onClick={() => onSelect(item.index)}
                >
                  <span>{num}</span>
                  {item.marked ? (
                    <span className="mp-palette__flag" aria-hidden="true">
                      *
                    </span>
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
