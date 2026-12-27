"use client";

import { Fragment, useCallback, useRef, type KeyboardEvent } from "react";
import type { StemFinding } from "../../lib/traps";
import {
  addHighlightRange,
  removeHighlightRange,
  segmentStemText,
  type TextRange,
} from "../../lib/question-tools";

export type HighlightableStemProps = {
  stem: string;
  highlights?: readonly TextRange[];
  onChangeHighlights?: (next: TextRange[]) => void;
  findings?: readonly StemFinding[] | null;
  interactive?: boolean;
};

function getSelectionOffsets(container: HTMLElement): TextRange | null {
  if (typeof window === "undefined") return null;
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed)
    return null;
  const rawRange = selection.getRangeAt(0);
  if (!rawRange.intersectsNode(container)) return null;

  const fullRange = document.createRange();
  fullRange.selectNodeContents(container);
  const clamped = rawRange.cloneRange();
  if (clamped.compareBoundaryPoints(Range.START_TO_START, fullRange) < 0) {
    clamped.setStart(fullRange.startContainer, fullRange.startOffset);
  }
  if (clamped.compareBoundaryPoints(Range.END_TO_END, fullRange) > 0) {
    clamped.setEnd(fullRange.endContainer, fullRange.endOffset);
  }

  const preRange = document.createRange();
  preRange.selectNodeContents(container);
  preRange.setEnd(clamped.startContainer, clamped.startOffset);
  const start = preRange.toString().length;

  const selectedText = clamped.toString();
  const end = start + selectedText.length;
  if (end <= start) return null;

  const leadingSpaces = selectedText.length - selectedText.trimStart().length;
  const trailingSpaces = selectedText.length - selectedText.trimEnd().length;
  const trimmedStart = start + leadingSpaces;
  const trimmedEnd = end - trailingSpaces;
  if (trimmedEnd <= trimmedStart) return null;

  return { start: trimmedStart, end: trimmedEnd };
}

/**
 * Renders clinical vignette text with drag-to-highlight support (mouse and touch).
 * Clicking or tapping an active highlight removes it. After grading, composes cleanly
 * with server-supplied key findings underlines.
 */
export function HighlightableStem({
  stem,
  highlights = [],
  onChangeHighlights,
  findings = null,
  interactive = Boolean(onChangeHighlights),
}: HighlightableStemProps) {
  const textRef = useRef<HTMLSpanElement>(null);
  const canEdit = Boolean(interactive && onChangeHighlights);

  const commitSelection = useCallback(() => {
    if (!canEdit || !onChangeHighlights || !textRef.current) return;
    const offsets = getSelectionOffsets(textRef.current);
    if (!offsets) return;
    const next = addHighlightRange(highlights, offsets, stem.length);
    onChangeHighlights(next);
    window.getSelection()?.removeAllRanges();
  }, [canEdit, highlights, onChangeHighlights, stem.length]);

  const handleRemoveHighlight = useCallback(
    (highlightIndex: number) => {
      if (!canEdit || !onChangeHighlights) return;
      const selection =
        typeof window !== "undefined" ? window.getSelection() : null;
      if (selection && !selection.isCollapsed) return;
      onChangeHighlights(removeHighlightRange(highlights, highlightIndex));
    },
    [canEdit, highlights, onChangeHighlights],
  );

  const handleMarkKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>, highlightIndex: number) => {
      if (!canEdit) return;
      if (
        event.key === "Enter" ||
        event.key === " " ||
        event.key === "Backspace" ||
        event.key === "Delete"
      ) {
        event.preventDefault();
        event.stopPropagation();
        handleRemoveHighlight(highlightIndex);
      }
    },
    [canEdit, handleRemoveHighlight],
  );

  const segments = segmentStemText(stem, highlights, findings);

  return (
    <span
      ref={textRef}
      className={
        canEdit ? "mp-stem-text mp-stem-text--highlightable" : "mp-stem-text"
      }
      onMouseUp={canEdit ? commitSelection : undefined}
      onTouchEnd={canEdit ? commitSelection : undefined}
    >
      {segments.map((seg, i) => {
        const hasUser = seg.userHighlightIndex !== null;
        if (seg.isFinding && hasUser) {
          return (
            <mark
              key={`fh-${i}`}
              className="mp-finding mp-stem-highlight--revealed"
            >
              {seg.text}
            </mark>
          );
        }
        if (seg.isFinding) {
          return (
            <mark key={`f-${i}`} className="mp-finding">
              {seg.text}
            </mark>
          );
        }
        if (hasUser) {
          const hIdx = seg.userHighlightIndex as number;
          if (canEdit) {
            return (
              <mark
                key={`h-${i}`}
                className="mp-stem-highlight"
                data-highlight-index={hIdx}
                role="button"
                tabIndex={0}
                aria-label={`Remove highlight: ${seg.text}`}
                title="Click or tap to remove highlight"
                onClick={() => handleRemoveHighlight(hIdx)}
                onKeyDown={(event) => handleMarkKeyDown(event, hIdx)}
              >
                {seg.text}
              </mark>
            );
          }
          return (
            <mark
              key={`hr-${i}`}
              className="mp-stem-highlight mp-stem-highlight--revealed"
            >
              {seg.text}
            </mark>
          );
        }
        return <Fragment key={`t-${i}`}>{seg.text}</Fragment>;
      })}
    </span>
  );
}
