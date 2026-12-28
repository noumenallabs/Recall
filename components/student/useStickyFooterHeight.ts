'use client';

import {useCallback, useEffect, useState} from 'react';

/**
 * Observes a sticky footer element's height and publishes `--sticky-footer-h`
 * on the nearest `.student-main` (or parent element) and `document.documentElement`.
 *
 * Returns a callback ref so conditionally rendered or swapped sticky footers
 * automatically rebind ResizeObserver and clean up `--sticky-footer-h` on unmount.
 */
export function useStickyFooterHeight<T extends HTMLElement = HTMLDivElement>() {
  const [node, setNode] = useState<T | null>(null);
  const ref = useCallback((el: T | null) => {
    setNode(el);
  }, []);

  useEffect(() => {
    if (!node) return;
    const container = (node.closest('.student-main') as HTMLElement | null) ?? node.parentElement;
    const root = document.documentElement;

    const syncHeight = () => {
      const measured = Math.ceil(node.getBoundingClientRect().height);
      if (measured <= 0) return;
      const value = `${measured}px`;
      container?.style.setProperty('--sticky-footer-h', value);
      root.style.setProperty('--sticky-footer-h', value);
    };

    syncHeight();

    if (typeof ResizeObserver === 'undefined') {
      return () => {
        container?.style.removeProperty('--sticky-footer-h');
        root.style.removeProperty('--sticky-footer-h');
      };
    }

    const observer = new ResizeObserver(syncHeight);
    observer.observe(node);
    return () => {
      observer.disconnect();
      container?.style.removeProperty('--sticky-footer-h');
      root.style.removeProperty('--sticky-footer-h');
    };
  }, [node]);

  return ref;
}
