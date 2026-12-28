/**
 * Shared DOM guard helpers for global keyboard shortcut listeners.
 *
 * Centralizes detection of open native `<dialog open>` modals (e.g. `Sheet`),
 * ARIA modal dialogs (`role="dialog"` / `role="alertdialog"`), and the reading
 * controls popover (`[data-reading-popover="true"]`) so background session
 * shortcuts never fire behind active overlays.
 */

export const MODAL_DIALOG_SELECTOR = 'dialog, [role="dialog"], [role="alertdialog"]';
export const OPEN_MODAL_DIALOG_SELECTOR =
  'dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]';
export const READING_POPOVER_SELECTOR = '[data-reading-popover="true"]';
export const EXAM_TOOL_CONTAINER_SELECTOR = '[data-exam-tool="calculator"], [data-exam-tool="labs"]';

type GuardElementLike = {
  closest?: (selector: string) => unknown;
  matches?: (selector: string) => boolean;
  getAttribute?: (name: string) => string | null;
  parentElement?: unknown;
};

type GuardDocumentLike = {
  activeElement?: unknown;
  querySelector?: (selector: string) => unknown;
  querySelectorAll?: (selector: string) => Iterable<unknown>;
};

export type BlockingModalOptions = {
  /**
   * When true, open exam-tool `<dialog>` sheets (`[data-exam-tool="calculator"]`
   * or `[data-exam-tool="labs"]`) are not treated as blocking overlays. Used by
   * `ExamTools` so `Shift+L`, `Shift+C`, and `Escape` keep working for its own
   * mobile sheets while remaining blocked behind any other modal or popover.
   */
  ignoreExamToolDialogs?: boolean;
  /** Optional document override for unit tests; defaults to global `document`. */
  doc?: GuardDocumentLike | null;
};

function asElement(value: unknown): GuardElementLike | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as GuardElementLike;
  if (typeof candidate.closest === 'function') return candidate;
  if (candidate.parentElement && typeof (candidate.parentElement as GuardElementLike).closest === 'function') {
    return candidate.parentElement as GuardElementLike;
  }
  return null;
}

function isExamToolDialogElement(el: GuardElementLike): boolean {
  if (typeof el.matches === 'function') {
    return el.matches(EXAM_TOOL_CONTAINER_SELECTOR);
  }
  if (typeof el.getAttribute === 'function') {
    const tool = el.getAttribute('data-exam-tool');
    return tool === 'calculator' || tool === 'labs';
  }
  return false;
}

/**
 * Returns true when `target` is inside a native `<dialog>` or an ARIA
 * `dialog` / `alertdialog` container.
 */
export function isInsideModalDialog(
  target: unknown,
  options?: Pick<BlockingModalOptions, 'ignoreExamToolDialogs'>,
): boolean {
  const el = asElement(target);
  if (!el || typeof el.closest !== 'function') return false;
  const dialog = asElement(el.closest(MODAL_DIALOG_SELECTOR));
  if (!dialog) return false;
  if (options?.ignoreExamToolDialogs && isExamToolDialogElement(dialog)) {
    return false;
  }
  return true;
}

/**
 * Returns true when a blocking modal overlay or reading popover is open in the
 * document, or when `target` or `document.activeElement` is inside a modal
 * dialog container.
 */
export function hasOpenBlockingModal(
  target?: unknown,
  options: BlockingModalOptions = {},
): boolean {
  const {ignoreExamToolDialogs = false} = options;
  const doc =
    options.doc !== undefined ? options.doc : typeof document !== 'undefined' ? document : null;

  if (doc) {
    if (typeof doc.querySelector === 'function' && doc.querySelector(READING_POPOVER_SELECTOR)) {
      return true;
    }

    if (ignoreExamToolDialogs) {
      if (typeof doc.querySelectorAll === 'function') {
        for (const node of doc.querySelectorAll(OPEN_MODAL_DIALOG_SELECTOR)) {
          const modal = asElement(node);
          if (modal && !isExamToolDialogElement(modal)) return true;
        }
      } else if (typeof doc.querySelector === 'function') {
        const modal = asElement(doc.querySelector(OPEN_MODAL_DIALOG_SELECTOR));
        if (modal && !isExamToolDialogElement(modal)) return true;
      }
    } else if (typeof doc.querySelector === 'function' && doc.querySelector(OPEN_MODAL_DIALOG_SELECTOR)) {
      return true;
    }
  }

  if (isInsideModalDialog(target, {ignoreExamToolDialogs})) {
    return true;
  }

  if (doc && isInsideModalDialog(doc.activeElement, {ignoreExamToolDialogs})) {
    return true;
  }

  return false;
}
