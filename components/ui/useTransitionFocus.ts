'use client';

import {useEffect, useRef, type RefObject} from 'react';

export type TransitionFocusOptions = {
  /** When false, skips focusing (for example, while another branch is active). Defaults to true. */
  enabled?: boolean;
  /** Skip focusing on the initial mount so page loads do not steal focus. Defaults to true. */
  skipInitial?: boolean;
  /** Pass true only when the caller manages reduced-motion scrolling before focusing. */
  preventScroll?: boolean;
};

const INITIAL = Symbol('transition-focus-initial');

/**
 * Moves programmatic focus to `ref` when `transitionKey` changes, skipping initial mount by default
 * so page loads preserve natural focus order (WCAG 2.2 2.4.3).
 */
export function useTransitionFocus(
  ref: RefObject<HTMLElement | null>,
  transitionKey: unknown,
  options: TransitionFocusOptions = {},
): void {
  const {enabled = true, skipInitial = true, preventScroll = false} = options;
  const prevKeyRef = useRef<unknown>(skipInitial ? transitionKey : INITIAL);

  useEffect(() => {
    const changed = !Object.is(prevKeyRef.current, transitionKey);
    prevKeyRef.current = transitionKey;
    if (!enabled || !changed) return;
    const element = ref.current;
    if (!element) return;
    if (preventScroll) element.focus({preventScroll: true});
    else element.focus();
  }, [enabled, preventScroll, ref, transitionKey]);
}
