"use client";

import { useEffect, useRef } from "react";
import type { RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "object",
  "embed",
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

const IGNORED_SIBLING_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "TEMPLATE",
  "NOSCRIPT",
  "LINK",
  "META",
]);

type SavedSiblingState = {
  el: Element;
  hadInert: boolean;
  prevAriaHidden: string | null;
};

export type UseDialogFocusTrapOptions = {
  active: boolean;
  containerRef: RefObject<HTMLElement | null>;
  /**
   * Optional outer overlay/portal wrapper whose siblings should be marked inert and aria-hidden.
   * Useful when the overlay contains a clickable scrim outside `containerRef`.
   */
  portalRef?: RefObject<HTMLElement | null>;
  onEscape?: () => void;
  /** CSS selector(s) to focus on close when the original trigger unmounted or is not focusable. */
  fallbackFocusSelector?: string | readonly string[];
  /** Whether to mark background sibling elements `inert` and `aria-hidden="true"` while active. Defaults to true. */
  inertBackground?: boolean;
  /** Whether to move initial focus to `containerRef` when activated. Defaults to true. */
  initialFocus?: boolean;
};

function isVisibleAndFocusable(el: HTMLElement): boolean {
  if (el.hasAttribute("disabled")) return false;
  if (el.getAttribute("tabindex") === "-1") return false;
  if (el.closest("[inert], [hidden]")) return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;
  return (
    el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0
  );
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const nodes = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
  const result: HTMLElement[] = [];
  for (const el of nodes) {
    if (isVisibleAndFocusable(el)) result.push(el);
  }
  return result;
}

function canRestoreFocusTo(
  el: HTMLElement | null,
  container?: HTMLElement | null,
): el is HTMLElement {
  if (!el || !el.isConnected) return false;
  if (el === document.body || el === document.documentElement) return false;
  if (container && container.contains(el)) return false;
  if (el.hasAttribute("disabled") || el.closest("[inert], [hidden]"))
    return false;
  return true;
}

function focusWithTemporaryTabIndex(target: HTMLElement): void {
  const hadTabIndex = target.hasAttribute("tabindex");
  if (!hadTabIndex) {
    target.setAttribute("tabindex", "-1");
    const cleanup = () => {
      target.removeAttribute("tabindex");
    };
    target.addEventListener("blur", cleanup, { once: true });
  }
  target.focus();
}

/**
 * Restores focus to `previousFocus` when it is still connected and focusable; otherwise focuses
 * the first matching element from `fallbackFocusSelector` using a temporary `tabindex="-1"`.
 */
export function restoreDialogFocus(
  previousFocus: HTMLElement | null,
  fallbackFocusSelector?: string | readonly string[],
  container?: HTMLElement | null,
): boolean {
  if (typeof document === "undefined") return false;

  if (canRestoreFocusTo(previousFocus, container)) {
    previousFocus.focus({ preventScroll: true });
    if (document.activeElement === previousFocus) return true;
  }

  if (!fallbackFocusSelector) return false;
  const selectors =
    typeof fallbackFocusSelector === "string"
      ? [fallbackFocusSelector]
      : fallbackFocusSelector;

  for (const selector of selectors) {
    const target = document.querySelector<HTMLElement>(selector);
    if (!target || !target.isConnected) continue;
    if (target.closest("[inert], [hidden]")) continue;
    focusWithTemporaryTabIndex(target);
    if (document.activeElement === target) return true;
  }

  return false;
}

function setBackgroundInert(root: HTMLElement): () => void {
  const saved: SavedSiblingState[] = [];
  const seen = new Set<Element>();

  let current: HTMLElement | null = root;
  while (current && current !== document.body && current.parentElement) {
    const parent: HTMLElement = current.parentElement;
    for (const child of Array.from(parent.children)) {
      if (child === current || seen.has(child)) continue;
      if (IGNORED_SIBLING_TAGS.has(child.tagName)) continue;
      seen.add(child);
      saved.push({
        el: child,
        hadInert: child.hasAttribute("inert"),
        prevAriaHidden: child.getAttribute("aria-hidden"),
      });
      child.setAttribute("inert", "");
      if ("inert" in child) {
        (child as HTMLElement).inert = true;
      }
      child.setAttribute("aria-hidden", "true");
    }
    current = parent;
  }

  return () => {
    for (const { el, hadInert, prevAriaHidden } of saved) {
      if (!hadInert) {
        el.removeAttribute("inert");
        if ("inert" in el) {
          (el as HTMLElement).inert = false;
        }
      }
      if (prevAriaHidden === null) {
        el.removeAttribute("aria-hidden");
      } else {
        el.setAttribute("aria-hidden", prevAriaHidden);
      }
    }
  };
}

/**
 * Shared modal dialog focus trap:
 * - Confines Tab and Shift+Tab inside `containerRef`
 * - Handles Escape via `onEscape`
 * - Marks background siblings `inert` and `aria-hidden="true"` while active, restoring prior values
 * - Captures `document.activeElement` on open and restores focus (or fallback landmark) on close/unmount
 */
export function useDialogFocusTrap({
  active,
  containerRef,
  portalRef,
  onEscape,
  fallbackFocusSelector,
  inertBackground = true,
  initialFocus = true,
}: UseDialogFocusTrapOptions): void {
  const onEscapeRef = useRef(onEscape);
  const fallbackRef = useRef(fallbackFocusSelector);

  useEffect(() => {
    onEscapeRef.current = onEscape;
    fallbackRef.current = fallbackFocusSelector;
  });

  useEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    if (!container) return;

    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const exemptRoot = portalRef?.current ?? container;
    const restoreBackground = inertBackground
      ? setBackgroundInert(exemptRoot)
      : () => {};

    if (initialFocus) {
      if (!container.hasAttribute("tabindex")) {
        container.setAttribute("tabindex", "-1");
      }
      container.focus();
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (onEscapeRef.current) {
          event.preventDefault();
          onEscapeRef.current();
        }
        return;
      }

      if (event.key !== "Tab") return;

      const focusables = getFocusableElements(container);
      if (focusables.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;

      if (event.shiftKey) {
        if (
          !current ||
          current === container ||
          current === first ||
          !container.contains(current)
        ) {
          event.preventDefault();
          last.focus();
        }
      } else {
        if (
          !current ||
          current === container ||
          current === last ||
          !container.contains(current)
        ) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as Node | null;
      if (target && !container.contains(target)) {
        const focusables = getFocusableElements(container);
        (focusables[0] ?? container).focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", onFocusIn);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", onFocusIn);
      restoreBackground();
      restoreDialogFocus(previousFocus, fallbackRef.current, container);
    };
  }, [active, containerRef, portalRef, inertBackground, initialFocus]);
}
