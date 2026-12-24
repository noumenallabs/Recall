/**
 * Pure keyboard-shortcut resolver shared by QuizFlow and StudyFlow.
 *
 * Phases:
 * - 'read': Space or Enter moves from concept note to test; B buries; Shift+S suspends.
 * - 'test': A-H (without Shift) and 1-9 pick options; S/U/G (without Shift) pick confidence;
 *           Enter checks the answer; Shift+B buries; Shift+S suspends.
 * - 'reveal': Enter advances; Z undoes the last attempt; B buries; Shift+S suspends.
 *
 * Shortcuts are ignored when focus is in a text/form/contenteditable field or when
 * Meta, Ctrl, or Alt modifiers are held.
 */

/**
 * @typedef {'read' | 'test' | 'reveal'} ReviewPhase
 * @typedef {'sure' | 'unsure' | 'guess'} ConfidenceKey
 * @typedef {
 *   | { type: 'start_test' }
 *   | { type: 'option'; index: number }
 *   | { type: 'confidence'; value: ConfidenceKey }
 *   | { type: 'submit' }
 *   | { type: 'next' }
 *   | { type: 'undo' }
 *   | { type: 'bury' }
 *   | { type: 'suspend' }
 * } ReviewShortcutIntent
 */

/**
 * @param {{
 *   key: string;
 *   defaultPrevented?: boolean;
 *   metaKey?: boolean;
 *   ctrlKey?: boolean;
 *   altKey?: boolean;
 *   shiftKey?: boolean;
 *   isEditableTarget?: boolean;
 *   isToolFocused?: boolean;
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
  if (event.isEditableTarget || event.isToolFocused) return null;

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
    if (lower === 'z' && state.canUndo) return {type: 'undo'};
    if (lower === 'b' && state.canBury) return {type: 'bury'};
    if (lower === 's' && shift && state.canSuspend) return {type: 'suspend'};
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

  return null;
}
