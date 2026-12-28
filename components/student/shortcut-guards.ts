'use client';

/**
 * Shared DOM guard selectors and predicates for session keyboard listeners.
 * Keeps modal-dialog, reading-popover, stem highlight-mode, editable-target,
 * and exam-tool checks consistent across review, practice, exam-tool, and
 * mock-review handlers.
 */

export const OPEN_MODAL_SELECTOR = 'dialog[open], [role="dialog"][aria-modal="true"]';
export const NON_TOOL_MODAL_SELECTOR =
  'dialog[open]:not([data-exam-tool="calculator"]):not([data-exam-tool="labs"]), [role="dialog"][aria-modal="true"]:not([data-exam-tool="calculator"]):not([data-exam-tool="labs"])';
export const READING_POPOVER_SELECTOR = '[data-reading-popover="true"]';
export const HIGHLIGHT_MODE_SELECTOR = '[data-highlight-mode="true"]';
export const EDITABLE_TARGET_SELECTOR = 'input,select,textarea,[contenteditable=true],[contenteditable=""]';
export const EXAM_TOOL_SELECTOR = '[data-exam-tool="calculator"],[data-exam-tool="labs"]';
export const MODAL_OR_TOOL_SELECTOR =
  'dialog[open],[role="dialog"],[data-reading-popover="true"],[data-exam-tool="calculator"],[data-exam-tool="labs"]';

function getRoot(root?: ParentNode): ParentNode | null {
  if (root) return root;
  return typeof document !== 'undefined' ? document : null;
}

/** True when any native `<dialog open>` or ARIA modal dialog is open. */
export function hasOpenModal(root?: ParentNode): boolean {
  const scope = getRoot(root);
  return Boolean(scope?.querySelector(OPEN_MODAL_SELECTOR));
}

/** True when any modal dialog other than a mobile Calculator or Labs sheet is open. */
export function hasOpenNonToolModal(root?: ParentNode): boolean {
  const scope = getRoot(root);
  return Boolean(scope?.querySelector(NON_TOOL_MODAL_SELECTOR));
}

/** True when the ReadingControlsButton popover is open. */
export function hasOpenReadingPopover(root?: ParentNode): boolean {
  const scope = getRoot(root);
  return Boolean(scope?.querySelector(READING_POPOVER_SELECTOR));
}

/** True when keyboard stem highlight mode is currently active. */
export function isHighlightModeActive(root?: ParentNode): boolean {
  const scope = getRoot(root);
  return Boolean(scope?.querySelector(HIGHLIGHT_MODE_SELECTOR));
}

/** True when the event target is inside an editable form field or contenteditable region. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return Boolean(target.closest(EDITABLE_TARGET_SELECTOR));
}

/** True when the target or currently focused element is inside Calculator or Labs. */
export function isExamToolTarget(target: EventTarget | null = null): boolean {
  if (target instanceof HTMLElement && target.closest(EXAM_TOOL_SELECTOR)) {
    return true;
  }
  const active =
    typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  return Boolean(active?.closest(EXAM_TOOL_SELECTOR));
}

/** True when the target is inside an open dialog, reading popover, or exam tool. */
export function isModalOrToolTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest(MODAL_OR_TOOL_SELECTOR));
}
