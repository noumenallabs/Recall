/**
 * Pure keyboard-shortcut resolver shared by QuizFlow, StudyFlow, and ServerMockFlow.
 *
 * Phases:
 * - 'read': Space or Enter moves from concept note to test; B buries; Shift+S suspends.
 * - 'test': A-H (without Shift) and 1-9 pick options; Shift+A-H and Shift+1-9 toggle option elimination
 *           (Shift+B buries when canBury is true; Shift+S suspends when canSuspend is true);
 *           S/U/G (without Shift) pick confidence; P moves to previous; Enter checks the answer.
 * - 'reveal': Enter advances; P moves to previous; Z undoes the last attempt; B buries; Shift+S suspends.
 * - 'mock': A-H (without Shift) and 1-9 pick options; Shift+A-H and Shift+1-9 toggle option elimination;
 *           S/U/G (without Shift) pick confidence; M toggles mark for review; X clears; P moves to previous;
 *           N or Enter moves to next.
 *
 * Shortcuts are ignored when focus is in a text/form/contenteditable field or when
 * Meta, Ctrl, or Alt modifiers are held.
 */

const SHIFTED_DIGITS = '!@#$%^&*(';

/**
 * Resolves a shifted or unshifted digit key (1-9) to a 0-based option index.
 * Supports raw digit keys ('1'-'9'), physical Digit1-Digit9 codes, and shifted US symbols ('!'-'(').
 * @param {string} key
 * @param {string | undefined} code
 * @param {boolean} allowShiftedSymbol
 * @returns {number | null}
 */
function resolveDigitOptionIndex(key, code, allowShiftedSymbol) {
  if (/^[1-9]$/.test(key)) return Number(key) - 1;
  if (allowShiftedSymbol) {
    const codeMatch = /^Digit([1-9])$/.exec(code ?? '');
    if (codeMatch) return Number(codeMatch[1]) - 1;
    const symIdx = SHIFTED_DIGITS.indexOf(key);
    if (symIdx >= 0) return symIdx;
  }
  return null;
}

/**
 * @typedef {'read' | 'test' | 'reveal' | 'mock'} ReviewPhase
 * @typedef {'read' | 'test' | 'reveal' | 'deferred'} FooterShortcutPhase
 * @typedef {{ label: string; aria: string }} FooterShortcutBadge
 * @typedef {{
 *   primary: FooterShortcutBadge;
 *   undo: FooterShortcutBadge | null;
 *   bury: FooterShortcutBadge | null;
 *   suspend: FooterShortcutBadge | null;
 * }} FooterShortcutMap
 * @typedef {'sure' | 'unsure' | 'guess'} ConfidenceKey
 * @typedef {
 *   | { type: 'start_test' }
 *   | { type: 'option'; index: number }
 *   | { type: 'eliminate_option'; index: number }
 *   | { type: 'confidence'; value: ConfidenceKey }
 *   | { type: 'submit' }
 *   | { type: 'next' }
 *   | { type: 'prev' }
 *   | { type: 'toggle_mark' }
 *   | { type: 'clear' }
 *   | { type: 'undo' }
 *   | { type: 'bury' }
 *   | { type: 'suspend' }
 * } ReviewShortcutIntent
 */

/** @type {Record<FooterShortcutPhase, FooterShortcutMap>} */
export const FOOTER_SHORTCUTS = Object.freeze({
  read: Object.freeze({
    primary: Object.freeze({label: 'Space', aria: 'Space Enter'}),
    undo: null,
    bury: Object.freeze({label: 'B', aria: 'b'}),
    suspend: Object.freeze({label: 'Shift+S', aria: 'Shift+S'}),
  }),
  test: Object.freeze({
    primary: Object.freeze({label: 'Enter', aria: 'Enter'}),
    undo: null,
    bury: Object.freeze({label: 'Shift+B', aria: 'Shift+B'}),
    suspend: Object.freeze({label: 'Shift+S', aria: 'Shift+S'}),
  }),
  reveal: Object.freeze({
    primary: Object.freeze({label: 'Enter', aria: 'Enter'}),
    undo: Object.freeze({label: 'Z', aria: 'z'}),
    bury: Object.freeze({label: 'B', aria: 'b'}),
    suspend: Object.freeze({label: 'Shift+S', aria: 'Shift+S'}),
  }),
  deferred: Object.freeze({
    primary: Object.freeze({label: 'Enter', aria: 'Enter'}),
    undo: null,
    bury: null,
    suspend: null,
  }),
});

/**
 * Returns the canonical shortcut badges and aria-keyshortcuts strings for a sticky footer phase.
 * @param {FooterShortcutPhase} phase
 * @returns {FooterShortcutMap}
 */
export function getFooterShortcuts(phase) {
  return FOOTER_SHORTCUTS[phase] ?? FOOTER_SHORTCUTS.test;
}

/**
 * @param {{
 *   key: string;
 *   code?: string;
 *   defaultPrevented?: boolean;
 *   metaKey?: boolean;
 *   ctrlKey?: boolean;
 *   altKey?: boolean;
 *   shiftKey?: boolean;
 *   isEditableTarget?: boolean;
 *   isToolFocused?: boolean;
 *   isModalOpen?: boolean;
 *   isReadingPopoverOpen?: boolean;
 *   isHighlightMode?: boolean;
 *   isInteractiveTarget?: boolean;
 *   isConfidenceRadio?: boolean;
 * }} event
 * @param {{
 *   phase: ReviewPhase;
 *   optionCount: number;
 *   hasSelection: boolean;
 *   locked?: boolean;
 *   canAskConfidence?: boolean;
 *   canUndo?: boolean;
 *   canBury?: boolean;
 *   canSuspend?: boolean;
 *   shortcutsEnabled?: boolean;
 * }} state
 * @returns {ReviewShortcutIntent | null}
 */
export function resolveReviewShortcut(event, state) {
  if (!event || !state) return null;
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return null;
  if (
    event.isEditableTarget ||
    event.isToolFocused ||
    event.isModalOpen ||
    event.isReadingPopoverOpen ||
    event.isHighlightMode
  ) {
    return null;
  }

  const key = event.key ?? '';
  const lower = key.toLowerCase();
  const shift = Boolean(event.shiftKey);

  if (state.phase === 'read') {
    if (key === 'Enter') {
      if (event.isInteractiveTarget) return null;
      return {type: 'start_test'};
    }
    if (state.shortcutsEnabled === false) return null;
    if (key === ' ') {
      if (event.isInteractiveTarget) return null;
      return {type: 'start_test'};
    }
    if (lower === 'p' && !shift) return {type: 'prev'};
    if (lower === 'b' && state.canBury) return {type: 'bury'};
    if (lower === 's' && shift && state.canSuspend) return {type: 'suspend'};
    return null;
  }

  if (state.phase === 'reveal') {
    if (key === 'Enter') {
      if (!event.isConfidenceRadio && event.isInteractiveTarget) return null;
      return {type: 'next'};
    }
    if (state.shortcutsEnabled === false) return null;
    if (lower === 'p' && !shift) return {type: 'prev'};
    if (lower === 'z' && state.canUndo) return {type: 'undo'};
    if (lower === 'b' && state.canBury) return {type: 'bury'};
    if (lower === 's' && shift && state.canSuspend) return {type: 'suspend'};
    return null;
  }

  if (state.phase === 'mock') {
    if (state.locked) return null;

    if (key === 'Enter') {
      if (!event.isConfidenceRadio && event.isInteractiveTarget) return null;
      return {type: 'next'};
    }

    if (state.shortcutsEnabled === false) return null;

    if (shift) {
      const digitIdx = resolveDigitOptionIndex(key, event.code, true);
      if (digitIdx !== null) {
        return digitIdx < state.optionCount ? {type: 'eliminate_option', index: digitIdx} : null;
      }
      if (lower >= 'a' && lower <= 'h') {
        const index = lower.charCodeAt(0) - 97;
        return index < state.optionCount ? {type: 'eliminate_option', index} : null;
      }
      return null;
    }

    if (/^[1-9]$/.test(key)) {
      const index = Number(key) - 1;
      if (index < state.optionCount) return {type: 'option', index};
      return null;
    }

    if (lower >= 'a' && lower <= 'h') {
      const index = lower.charCodeAt(0) - 97;
      if (index < state.optionCount) return {type: 'option', index};
    }

    if (state.canAskConfidence !== false && state.hasSelection && (lower === 's' || lower === 'u' || lower === 'g')) {
      return {
        type: 'confidence',
        value: lower === 's' ? 'sure' : lower === 'u' ? 'unsure' : 'guess',
      };
    }

    if (lower === 'm') return {type: 'toggle_mark'};
    if (lower === 'x') return {type: 'clear'};
    if (lower === 'p') return {type: 'prev'};
    if (lower === 'n') return {type: 'next'};
    return null;
  }

  // phase === 'test'
  if (key === 'Enter') {
    if (!event.isConfidenceRadio && event.isInteractiveTarget) return null;
    return {type: 'submit'};
  }

  if (state.shortcutsEnabled === false) return null;

  if (shift) {
    if (lower === 's' && state.canSuspend) return {type: 'suspend'};
    if (lower === 'b' && state.canBury) return {type: 'bury'};
    if (state.locked) return null;
    const digitIdx = resolveDigitOptionIndex(key, event.code, true);
    if (digitIdx !== null) {
      return digitIdx < state.optionCount ? {type: 'eliminate_option', index: digitIdx} : null;
    }
    if (lower >= 'a' && lower <= 'h') {
      const index = lower.charCodeAt(0) - 97;
      return index < state.optionCount ? {type: 'eliminate_option', index} : null;
    }
    return null;
  }

  if (state.locked) return null;

  if (/^[1-9]$/.test(key)) {
    const index = Number(key) - 1;
    if (index < state.optionCount) return {type: 'option', index};
    return null;
  }

  if (lower >= 'a' && lower <= 'h') {
    const index = lower.charCodeAt(0) - 97;
    if (index < state.optionCount) return {type: 'option', index};
  }

  if (state.canAskConfidence !== false && state.hasSelection && (lower === 's' || lower === 'u' || lower === 'g')) {
    return {
      type: 'confidence',
      value: lower === 's' ? 'sure' : lower === 'u' ? 'unsure' : 'guess',
    };
  }

  if (lower === 'p') return {type: 'prev'};

  return null;
}
