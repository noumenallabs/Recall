'use client';

import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import type {StemFinding} from '../../lib/traps';
import {
  addHighlightRange,
  buildWordSelectionRange,
  normalizeHighlightRanges,
  removeHighlightRange,
  segmentStemText,
  tokenizeStemWords,
  type StemWordToken,
  type TextRange,
} from '../../lib/question-tools';
import {useAnnouncer} from '../ui/LiveRegion';
import {isReadingPopoverFocused} from '../../lib/reading-prefs';
import {useShortcutsEnabled} from './shortcuts-pref';

export type HighlightableStemProps = {
  stem: string;
  highlights?: readonly TextRange[];
  onChangeHighlights?: (next: TextRange[]) => void;
  findings?: readonly StemFinding[] | null;
  interactive?: boolean;
  headingClassName?: string;
  headingRef?: Ref<HTMLHeadingElement>;
  headingTabIndex?: number;
  stemLabel?: string;
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('input,select,textarea,[contenteditable=true],[contenteditable=""]'));
}

function isModalOrToolTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest('[data-exam-tool="calculator"],[data-exam-tool="labs"],[data-reading-popover="true"],[role="dialog"]'),
  );
}

function findHighlightIndexForSpan(
  highlights: readonly TextRange[],
  start: number,
  end: number,
): number | null {
  for (let i = 0; i < highlights.length; i += 1) {
    if (highlights[i].start < end && highlights[i].end > start) {
      return i;
    }
  }
  return null;
}

function isSpanFullyHighlighted(
  highlights: readonly TextRange[],
  start: number,
  end: number,
): boolean {
  for (let i = 0; i < highlights.length; i += 1) {
    if (highlights[i].start <= start && highlights[i].end >= end) {
      return true;
    }
  }
  return false;
}

function getSelectionOffsets(container: HTMLElement): TextRange | null {
  if (typeof window === 'undefined') return null;
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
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

  return {start: trimmedStart, end: trimmedEnd};
}

function findAdjacentLineTokenIndex(
  tokenEls: readonly (HTMLSpanElement | null)[],
  currentIndex: number,
  direction: -1 | 1,
): number {
  const currentEl = tokenEls[currentIndex];
  if (!currentEl) return currentIndex;
  const currentRect = currentEl.getBoundingClientRect();
  if (currentRect.width === 0 && currentRect.height === 0) return currentIndex;

  const currentCenterX = currentRect.left + currentRect.width / 2;
  const currentCenterY = currentRect.top + currentRect.height / 2;
  const lineThreshold = Math.min(Math.max(4, currentRect.height * 0.4), 12);

  let targetLineY: number | null = null;
  let bestIndex = currentIndex;
  let bestDx = Number.POSITIVE_INFINITY;

  for (
    let i = currentIndex + direction;
    i >= 0 && i < tokenEls.length;
    i += direction
  ) {
    const el = tokenEls[i];
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;

    const centerY = rect.top + rect.height / 2;
    if (direction === 1) {
      if (centerY <= currentCenterY + lineThreshold) continue;
      if (targetLineY === null) {
        targetLineY = centerY;
      } else if (centerY > targetLineY + lineThreshold) {
        break;
      }
    } else {
      if (centerY >= currentCenterY - lineThreshold) continue;
      if (targetLineY === null) {
        targetLineY = centerY;
      } else if (centerY < targetLineY - lineThreshold) {
        break;
      }
    }

    const dx = Math.abs(rect.left + rect.width / 2 - currentCenterX);
    if (dx < bestDx) {
      bestDx = dx;
      bestIndex = i;
    }
  }

  return bestIndex;
}

type PendingFocusTarget =
  | {type: 'mark'; index: number}
  | {type: 'toggle'}
  | {type: 'token'; index: number}
  | null;

/**
 * Renders clinical vignette text with drag-to-highlight support (mouse and touch)
 * plus a keyboard- and single-pointer-accessible inline highlight mode (Shift+H).
 * Clicking, tapping, or activating an active highlight removes it. After grading,
 * composes cleanly with server-supplied key findings underlines.
 */
export function HighlightableStem({
  stem,
  highlights = [],
  onChangeHighlights,
  findings = null,
  interactive = Boolean(onChangeHighlights),
  headingClassName,
  headingRef,
  headingTabIndex,
  stemLabel,
}: HighlightableStemProps) {
  const {announcePolite} = useAnnouncer();
  const [shortcutsEnabled] = useShortcutsEnabled();
  const instructionsId = useId();
  const textRef = useRef<HTMLSpanElement>(null);
  const toggleBtnRef = useRef<HTMLButtonElement>(null);
  const tokenRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const pendingFocusRef = useRef<PendingFocusTarget>(null);

  const canEdit = Boolean(interactive && onChangeHighlights);
  const [highlightMode, setHighlightMode] = useState(false);
  const [activeTokenIndex, setActiveTokenIndex] = useState(0);
  const [pendingAnchorIndex, setPendingAnchorIndex] = useState<number | null>(null);

  const normalizedHighlights = useMemo(
    () => normalizeHighlightRanges(highlights, stem.length),
    [highlights, stem.length],
  );

  const tokens = useMemo<StemWordToken[]>(
    () => (highlightMode && canEdit ? tokenizeStemWords(stem) : []),
    [highlightMode, canEdit, stem],
  );

  // Reset highlight mode whenever the stem changes or editing is disabled (e.g. reveal).
  useEffect(() => {
    setHighlightMode(false);
    setPendingAnchorIndex(null);
    setActiveTokenIndex(0);
  }, [stem, canEdit]);

  // Apply deterministic focus restoration after DOM updates.
  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    pendingFocusRef.current = null;

    if (pending.type === 'toggle') {
      toggleBtnRef.current?.focus();
      return;
    }
    if (pending.type === 'token') {
      tokenRefs.current[pending.index]?.focus();
      return;
    }
    const container = textRef.current;
    if (container) {
      const nextMark = container.querySelector<HTMLElement>(
        `mark[data-highlight-index="${pending.index}"]`,
      );
      if (nextMark) {
        nextMark.focus();
        return;
      }
    }
    toggleBtnRef.current?.focus();
  }, [normalizedHighlights, highlightMode, tokens.length]);

  const enterHighlightMode = useCallback(() => {
    if (!canEdit) return;
    setActiveTokenIndex(0);
    setPendingAnchorIndex(null);
    pendingFocusRef.current = {type: 'token', index: 0};
    setHighlightMode(true);
    announcePolite('Highlight mode on. Select a start word and an end word.');
  }, [announcePolite, canEdit]);

  const exitHighlightMode = useCallback(
    (restoreToggleFocus: boolean) => {
      setPendingAnchorIndex(null);
      if (restoreToggleFocus) {
        pendingFocusRef.current = {type: 'toggle'};
      }
      setHighlightMode(false);
      announcePolite('Highlight mode off.');
    },
    [announcePolite],
  );

  const toggleHighlightMode = useCallback(
    (restoreToggleFocus = false) => {
      if (!canEdit) return;
      if (highlightMode) {
        exitHighlightMode(restoreToggleFocus);
      } else {
        enterHighlightMode();
      }
    },
    [canEdit, enterHighlightMode, exitHighlightMode, highlightMode],
  );

  useEffect(() => {
    if (!canEdit) return;

    function onWindowKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isReadingPopoverFocused(event.target)) return;
      if (isEditableTarget(event.target) || isModalOrToolTarget(event.target)) return;
      const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (isEditableTarget(activeEl) || isModalOrToolTarget(activeEl)) return;

      if (shortcutsEnabled && event.shiftKey && event.key.toLowerCase() === 'h') {
        event.preventDefault();
        event.stopPropagation();
        toggleHighlightMode(true);
        return;
      }

      if (event.key === 'Escape' && highlightMode) {
        event.preventDefault();
        event.stopPropagation();
        if (pendingAnchorIndex !== null) {
          setPendingAnchorIndex(null);
          announcePolite('Highlight start canceled.');
        } else {
          exitHighlightMode(true);
        }
      }
    }

    window.addEventListener('keydown', onWindowKeyDown);
    return () => window.removeEventListener('keydown', onWindowKeyDown);
  }, [announcePolite, canEdit, exitHighlightMode, highlightMode, pendingAnchorIndex, shortcutsEnabled, toggleHighlightMode]);

  const commitSelection = useCallback(() => {
    if (!canEdit || highlightMode || !onChangeHighlights || !textRef.current) return;
    const offsets = getSelectionOffsets(textRef.current);
    if (!offsets) return;
    const next = addHighlightRange(normalizedHighlights, offsets, stem.length);
    onChangeHighlights(next);
    window.getSelection()?.removeAllRanges();
    announcePolite(`Highlighted "${stem.slice(offsets.start, offsets.end)}".`);
  }, [announcePolite, canEdit, highlightMode, normalizedHighlights, onChangeHighlights, stem]);

  const handleRemoveHighlight = useCallback(
    (highlightIndex: number, restoreFocusForKeyboard = false) => {
      if (!canEdit || !onChangeHighlights) return;
      const selection = typeof window !== 'undefined' ? window.getSelection() : null;
      if (!highlightMode && !restoreFocusForKeyboard && selection && !selection.isCollapsed) return;

      const targetRange = normalizedHighlights[highlightIndex];
      const removedText = targetRange ? stem.slice(targetRange.start, targetRange.end) : '';
      const next = removeHighlightRange(normalizedHighlights, highlightIndex);

      if (restoreFocusForKeyboard) {
        if (next.length === 0) {
          pendingFocusRef.current = {type: 'toggle'};
        } else {
          pendingFocusRef.current = {
            type: 'mark',
            index: Math.min(highlightIndex, next.length - 1),
          };
        }
      }

      onChangeHighlights(next);
      announcePolite(
        removedText ? `Removed highlight "${removedText}".` : 'Removed highlight.',
      );
    },
    [announcePolite, canEdit, highlightMode, normalizedHighlights, onChangeHighlights, stem],
  );

  const handleClearHighlights = useCallback(() => {
    if (!canEdit || !onChangeHighlights || normalizedHighlights.length === 0) return;
    pendingFocusRef.current = {type: 'toggle'};
    setPendingAnchorIndex(null);
    onChangeHighlights([]);
    announcePolite('Cleared all highlights.');
  }, [announcePolite, canEdit, normalizedHighlights.length, onChangeHighlights]);

  const handleMarkKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>, highlightIndex: number) => {
      if (!canEdit) return;
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'Backspace' || event.key === 'Delete') {
        event.preventDefault();
        event.stopPropagation();
        handleRemoveHighlight(highlightIndex, true);
      }
    },
    [canEdit, handleRemoveHighlight],
  );

  const moveFocusToToken = useCallback(
    (nextIndex: number) => {
      if (tokens.length === 0) return;
      const clamped = Math.max(0, Math.min(tokens.length - 1, nextIndex));
      setActiveTokenIndex(clamped);
      tokenRefs.current[clamped]?.focus();
    },
    [tokens.length],
  );

  const activateToken = useCallback(
    (tokenIndex: number) => {
      if (!canEdit || !onChangeHighlights) return;
      const token = tokens[tokenIndex];
      if (!token) return;
      setActiveTokenIndex(tokenIndex);

      if (pendingAnchorIndex === null) {
        const hIdx = findHighlightIndexForSpan(normalizedHighlights, token.start, token.end);
        if (hIdx !== null) {
          pendingFocusRef.current = {type: 'token', index: tokenIndex};
          handleRemoveHighlight(hIdx, false);
          return;
        }
        setPendingAnchorIndex(tokenIndex);
        announcePolite(`Start word "${token.text}" selected. Choose an end word.`);
        return;
      }

      const range = buildWordSelectionRange(tokens, pendingAnchorIndex, tokenIndex);
      setPendingAnchorIndex(null);
      if (!range) return;

      const next = addHighlightRange(normalizedHighlights, range, stem.length);
      onChangeHighlights(next);
      announcePolite(`Highlighted "${stem.slice(range.start, range.end)}".`);
    },
    [
      announcePolite,
      canEdit,
      handleRemoveHighlight,
      normalizedHighlights,
      onChangeHighlights,
      pendingAnchorIndex,
      stem,
      tokens,
    ],
  );

  const handleTokenKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLSpanElement>, tokenIndex: number) => {
      if (!canEdit) return;
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        event.stopPropagation();
        moveFocusToToken(tokenIndex + 1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        event.stopPropagation();
        moveFocusToToken(tokenIndex - 1);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        event.stopPropagation();
        moveFocusToToken(findAdjacentLineTokenIndex(tokenRefs.current, tokenIndex, 1));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        event.stopPropagation();
        moveFocusToToken(findAdjacentLineTokenIndex(tokenRefs.current, tokenIndex, -1));
      } else if (event.key === 'Home') {
        event.preventDefault();
        event.stopPropagation();
        moveFocusToToken(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        event.stopPropagation();
        moveFocusToToken(tokens.length - 1);
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();
        activateToken(tokenIndex);
      } else if (event.key === 'Backspace' || event.key === 'Delete') {
        const token = tokens[tokenIndex];
        if (!token) return;
        const hIdx = findHighlightIndexForSpan(normalizedHighlights, token.start, token.end);
        if (hIdx !== null) {
          event.preventDefault();
          event.stopPropagation();
          pendingFocusRef.current = {type: 'token', index: tokenIndex};
          handleRemoveHighlight(hIdx, false);
        }
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (pendingAnchorIndex !== null) {
          setPendingAnchorIndex(null);
          announcePolite('Highlight start canceled.');
        } else {
          exitHighlightMode(true);
        }
      }
    },
    [
      activateToken,
      announcePolite,
      canEdit,
      exitHighlightMode,
      handleRemoveHighlight,
      moveFocusToToken,
      normalizedHighlights,
      pendingAnchorIndex,
      tokens,
    ],
  );

  const segments = useMemo(
    () => (highlightMode && canEdit ? [] : segmentStemText(stem, normalizedHighlights, findings)),
    [canEdit, findings, highlightMode, normalizedHighlights, stem],
  );

  if (!canEdit) {
    return (
      <h2 className={headingClassName} tabIndex={headingTabIndex} ref={headingRef}>
        {stemLabel ? <span className="sr-only">{stemLabel}{'. '}</span> : null}
        <span ref={textRef} className="mp-stem-text">
          {segments.map((seg, i) => {
            const hasUser = seg.userHighlightIndex !== null;
            if (seg.isFinding && hasUser) {
              return (
                <mark key={`fh-${i}`} className="mp-finding mp-stem-highlight--revealed">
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
              return (
                <mark key={`hr-${i}`} className="mp-stem-highlight mp-stem-highlight--revealed">
                  {seg.text}
                </mark>
              );
            }
            return <Fragment key={`t-${i}`}>{seg.text}</Fragment>;
          })}
        </span>
      </h2>
    );
  }

  let wordNodes: ReactNode[] | null = null;
  if (highlightMode) {
    tokenRefs.current.length = tokens.length;
    const nodes: ReactNode[] = [];
    let cursor = 0;
    const previewMin = pendingAnchorIndex !== null ? Math.min(pendingAnchorIndex, activeTokenIndex) : -1;
    const previewMax = pendingAnchorIndex !== null ? Math.max(pendingAnchorIndex, activeTokenIndex) : -1;

    for (const token of tokens) {
      if (token.start > cursor) {
        const gapText = stem.slice(cursor, token.start);
        const gapHighlighted = isSpanFullyHighlighted(normalizedHighlights, cursor, token.start);
        nodes.push(
          gapHighlighted ? (
            <span key={`g-${cursor}`} className="mp-stem-word-gap mp-stem-word--highlighted">
              {gapText}
            </span>
          ) : (
            <Fragment key={`g-${cursor}`}>{gapText}</Fragment>
          ),
        );
      }

      const hIdx = findHighlightIndexForSpan(normalizedHighlights, token.start, token.end);
      const isHighlighted = hIdx !== null;
      const isRemovable = isHighlighted && pendingAnchorIndex === null;
      const isAnchor = pendingAnchorIndex === token.index;
      const isInRange = pendingAnchorIndex !== null && token.index >= previewMin && token.index <= previewMax;
      const classes = [
        'mp-stem-word',
        isHighlighted ? 'mp-stem-word--highlighted' : '',
        isRemovable ? 'mp-stem-word--removable' : '',
        isInRange ? 'mp-stem-word--in-range' : '',
        isAnchor ? 'mp-stem-word--anchor' : '',
      ]
        .filter(Boolean)
        .join(' ');

      nodes.push(
        <span
          key={`w-${token.index}`}
          ref={(node) => {
            tokenRefs.current[token.index] = node;
          }}
          role="button"
          tabIndex={token.index === activeTokenIndex ? 0 : -1}
          aria-pressed={isAnchor}
          data-word-index={token.index}
          data-anchor={isAnchor ? 'true' : undefined}
          data-highlighted={isHighlighted ? 'true' : undefined}
          title={isRemovable ? 'Tap or press Enter to remove' : undefined}
          className={classes}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            activateToken(token.index);
          }}
          onFocus={() => setActiveTokenIndex(token.index)}
          onKeyDown={(event) => handleTokenKeyDown(event, token.index)}
        >
          {token.text}
        </span>,
      );

      cursor = token.end;
    }

    if (cursor < stem.length) {
      const tailText = stem.slice(cursor);
      const tailHighlighted = isSpanFullyHighlighted(normalizedHighlights, cursor, stem.length);
      nodes.push(
        tailHighlighted ? (
          <span key={`g-${cursor}`} className="mp-stem-word-gap mp-stem-word--highlighted">
            {tailText}
          </span>
        ) : (
          <Fragment key={`g-${cursor}`}>{tailText}</Fragment>
        ),
      );
    }

    wordNodes = nodes;
  }

  return (
    <div className="mp-stem-wrap">
      <div className="mp-stem-toolbar" role="toolbar" aria-label="Stem highlight tools">
        <button
          ref={toggleBtnRef}
          type="button"
          className="mp-stem-tool-btn"
          aria-pressed={highlightMode}
          aria-keyshortcuts={shortcutsEnabled ? 'Shift+H' : undefined}
          onClick={() => toggleHighlightMode(false)}
        >
          <svg
            width={14}
            height={14}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.85}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L7.5 20.5H3v-4.5L16.732 3.732z" />
          </svg>
          <span>Highlight text</span>
          {shortcutsEnabled ? (
            <kbd className="mp-stem-tool-kbd" aria-hidden="true">
              Shift+H
            </kbd>
          ) : null}
        </button>
        {normalizedHighlights.length > 0 ? (
          <button
            type="button"
            className="mp-stem-clear-btn"
            onClick={handleClearHighlights}
          >
            Clear highlights
          </button>
        ) : null}
      </div>

      {highlightMode ? (
        <p id={instructionsId} className="mp-stem-hint">
          {pendingAnchorIndex === null
            ? 'Select a start word and an end word to highlight, tap a highlighted word to remove it, or press Esc to exit.'
            : `Start word "${tokens[pendingAnchorIndex]?.text ?? ''}" selected. Choose an end word, or press Esc to cancel.`}
        </p>
      ) : null}

      <h2
        className={headingClassName}
        tabIndex={headingTabIndex}
        ref={headingRef}
        aria-label={highlightMode ? (stemLabel ? `${stemLabel}. ${stem}` : stem) : undefined}
      >
        {stemLabel ? <span className="sr-only">{stemLabel}{'. '}</span> : null}
        {highlightMode ? (
          <span
            ref={textRef}
            className="mp-stem-text mp-stem-text--mode"
            role="group"
            aria-label="Stem text highlight mode"
            aria-describedby={instructionsId}
            data-highlight-mode="true"
          >
            {wordNodes}
          </span>
        ) : (
          <span
            ref={textRef}
            className="mp-stem-text mp-stem-text--highlightable"
            onMouseUp={commitSelection}
            onTouchEnd={commitSelection}
          >
            {segments.map((seg, i) => {
              const hasUser = seg.userHighlightIndex !== null;
              if (seg.isFinding && hasUser) {
                return (
                  <mark key={`fh-${i}`} className="mp-finding mp-stem-highlight--revealed">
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
                return (
                  <mark
                    key={`h-${i}`}
                    className="mp-stem-highlight"
                    data-highlight-index={hIdx}
                    role="button"
                    tabIndex={0}
                    aria-label={`Remove highlight: ${seg.text}`}
                    title="Click or tap to remove highlight"
                    onClick={() => handleRemoveHighlight(hIdx, false)}
                    onKeyDown={(event) => handleMarkKeyDown(event, hIdx)}
                  >
                    {seg.text}
                  </mark>
                );
              }
              return <Fragment key={`t-${i}`}>{seg.text}</Fragment>;
            })}
          </span>
        )}
      </h2>
    </div>
  );
}
