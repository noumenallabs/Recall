/**
 * Pure keyboard, shortcut-hint, and live-region announcement contract for
 * ExamTools (LabReferencePanel and BasicCalculator).
 *
 * Mirrors lib/review-shortcuts.mjs so keyboard behavior and screen-reader status
 * formatting are unit-testable in Node without DOM mocking.
 */

export const LAB_SEARCH_ANNOUNCE_DEBOUNCE_MS = 300;

export const EXAM_TOOL_SHORTCUTS = Object.freeze({
  labs: 'Shift+L',
  calc: 'Shift+C',
});

/**
 * @typedef {'labs' | 'calc'} ExamToolId
 * @typedef {'+' | '-' | '*' | '/'} CalculatorOperator
 * @typedef {
 *   | { type: 'close_labs' }
 *   | { type: 'close_calc' }
 *   | { type: 'toggle_labs' }
 *   | { type: 'toggle_calc' }
 * } ExamToolShortcutIntent
 * @typedef {
 *   | { type: 'close' }
 *   | { type: 'digit'; digit: string }
 *   | { type: 'decimal' }
 *   | { type: 'operator'; operator: CalculatorOperator }
 *   | { type: 'percent' }
 *   | { type: 'equals' }
 *   | { type: 'backspace' }
 *   | { type: 'clear_entry' }
 * } CalculatorKeyIntent
 */

/**
 * Returns aria-keyshortcuts attribute values for ExamTools trigger buttons.
 * Omits both attributes (undefined) when character-key shortcuts are disabled.
 * @param {boolean} shortcutsEnabled
 * @returns {{ labs: string | undefined; calc: string | undefined }}
 */
export function getExamToolKeyShortcuts(shortcutsEnabled) {
  if (shortcutsEnabled === false) {
    return {labs: undefined, calc: undefined};
  }
  return {
    labs: EXAM_TOOL_SHORTCUTS.labs,
    calc: EXAM_TOOL_SHORTCUTS.calc,
  };
}

/**
 * Resolves global ExamTools keyboard shortcuts (Escape, Shift+L, Shift+C).
 * Escape stays active when a panel is open even if character shortcuts are disabled
 * or focus is in an editable input (such as the lab search box).
 * @param {{
 *   key: string;
 *   defaultPrevented?: boolean;
 *   metaKey?: boolean;
 *   ctrlKey?: boolean;
 *   altKey?: boolean;
 *   shiftKey?: boolean;
 *   isEditableTarget?: boolean;
 *   isModalOpen?: boolean;
 *   isReadingPopoverOpen?: boolean;
 *   isHighlightMode?: boolean;
 *   focusInCalc?: boolean;
 *   focusInLabs?: boolean;
 * }} event
 * @param {{
 *   labsOpen: boolean;
 *   calcOpen: boolean;
 *   lastOpened?: ExamToolId;
 *   shortcutsEnabled?: boolean;
 * }} state
 * @returns {ExamToolShortcutIntent | null}
 */
export function resolveExamToolShortcut(event, state) {
  if (!event || !state) return null;
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return null;
  if (event.isModalOpen || event.isReadingPopoverOpen || event.isHighlightMode) return null;

  const key = event.key ?? '';

  if (key === 'Escape' && (state.labsOpen || state.calcOpen)) {
    if (event.focusInCalc && state.calcOpen) return {type: 'close_calc'};
    if (event.focusInLabs && state.labsOpen) return {type: 'close_labs'};
    if (state.labsOpen && state.calcOpen) {
      return state.lastOpened === 'calc' ? {type: 'close_calc'} : {type: 'close_labs'};
    }
    if (state.calcOpen) return {type: 'close_calc'};
    return {type: 'close_labs'};
  }

  if (state.shortcutsEnabled === false) return null;
  if (!event.shiftKey || event.isEditableTarget) return null;

  const lower = key.toLowerCase();
  if (lower === 'l') return {type: 'toggle_labs'};
  if (lower === 'c') return {type: 'toggle_calc'};
  return null;
}

/**
 * Resolves calculator-scoped keydown events on .et-calc-body.
 * Delegates Enter to native <button> activation when focus is on/inside a keypad
 * button, while preserving Enter evaluation on the calculator container itself
 * and '=' evaluation anywhere inside the calculator.
 * @param {{
 *   key: string;
 *   metaKey?: boolean;
 *   ctrlKey?: boolean;
 *   altKey?: boolean;
 *   shiftKey?: boolean;
 *   isButtonTarget?: boolean;
 * }} event
 * @returns {CalculatorKeyIntent | null}
 */
export function resolveCalculatorKey(event) {
  if (!event) return null;
  if (event.metaKey || event.ctrlKey || event.altKey) return null;

  const key = event.key ?? '';
  const shiftKey = Boolean(event.shiftKey);
  const lower = key.toLowerCase();

  if (key === 'Escape') {
    return {type: 'close'};
  }

  // Let Shift+L / Shift+C bubble to the global ExamTools toggle handler.
  if (shiftKey && (lower === 'c' || lower === 'l')) {
    return null;
  }

  if (/^[0-9]$/.test(key)) {
    return {type: 'digit', digit: key};
  }

  if (key === '.') {
    return {type: 'decimal'};
  }

  if (key === '+' || key === '-' || key === '*' || key === '/') {
    return {type: 'operator', operator: key};
  }

  if (key === '%') {
    return {type: 'percent'};
  }

  if (key === '=') {
    return {type: 'equals'};
  }

  if (key === 'Enter') {
    return event.isButtonTarget ? null : {type: 'equals'};
  }

  if (key === 'Backspace') {
    return {type: 'backspace'};
  }

  if (key === 'Delete' || (!shiftKey && lower === 'c')) {
    return {type: 'clear_entry'};
  }

  return null;
}

/**
 * Formats polite screen-reader status messages for LabReferencePanel filtering.
 * @param {number} matchCount
 * @param {string} query
 * @returns {string}
 */
export function formatLabSearchAnnouncement(matchCount, query) {
  const trimmed = (query ?? '').trim();
  if (matchCount <= 0) {
    return trimmed ? `No lab values match “${trimmed}”.` : 'No lab values found.';
  }
  if (trimmed) {
    return matchCount === 1
      ? `1 lab value matches “${trimmed}”.`
      : `${matchCount} lab values match “${trimmed}”.`;
  }
  const noun = matchCount === 1 ? 'lab value' : 'lab values';
  return `Showing all ${matchCount} ${noun}.`;
}
