"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { buttonClassName } from "../ui/Button";
import { useDialogFocusTrap } from "../ui/useDialogFocusTrap";
import { HOME_TOUR_KEY } from "./home-tour-key";

export { HOME_TOUR_KEY };

export type TourStep = {
  /** Matches a data-tour attribute on Home. A step whose target isn't on screen is skipped. */
  target: string;
  title: string;
  body: string;
};

type Rect = { top: number; left: number; width: number; height: number };

const PAD = 6;
const GAP = 12;
const CARD_W = 320;
const FALLBACK_FOCUS_SELECTORS = ["#home-h1", "main.student-main"] as const;

function readSeen(): boolean {
  try {
    return window.localStorage.getItem(HOME_TOUR_KEY) !== null;
  } catch {
    return true;
  }
}

function markSeen(): void {
  try {
    window.localStorage.setItem(HOME_TOUR_KEY, new Date().toISOString());
  } catch {
    // Storage may be unavailable; the tour simply offers itself again.
  }
}

function findTarget(target: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
}

/**
 * Optional spotlight tour of Home. A first-time student gets a small offer, never a blocker:
 * "Show me" walks the screen one part at a time; "No thanks" or Esc ends it for good.
 * Open it again with /?tour=1 (the first-week list links there).
 */
export function HomeTour({
  steps,
  offer,
}: {
  steps: TourStep[];
  offer: boolean;
}) {
  const [phase, setPhase] = useState<"hidden" | "offer" | "touring">("hidden");
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [live, setLive] = useState<TourStep[]>([]);
  const overlayRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const bodyId = useId();

  const begin = useCallback(() => {
    const onScreen = steps.filter((s) => findTarget(s.target) !== null);
    if (onScreen.length === 0) {
      markSeen();
      setPhase("hidden");
      return;
    }
    setLive(onScreen);
    setIndex(0);
    setPhase("touring");
  }, [steps]);

  const end = useCallback(() => {
    markSeen();
    setPhase("hidden");
    setRect(null);
    const url = new URL(window.location.href);
    if (url.searchParams.has("tour")) {
      url.searchParams.delete("tour");
      window.history.replaceState(
        null,
        "",
        url.pathname + url.search + url.hash,
      );
    }
  }, []);

  useEffect(() => {
    const asked =
      new URLSearchParams(window.location.search).get("tour") === "1";
    if (asked) begin();
    else if (offer && !readSeen()) setPhase("offer");
  }, [offer, begin]);

  const step = phase === "touring" ? live[index] : undefined;
  const isTouring = phase === "touring" && Boolean(step && rect);

  useDialogFocusTrap({
    active: isTouring,
    containerRef: cardRef,
    portalRef: overlayRef,
    onEscape: end,
    fallbackFocusSelector: FALLBACK_FOCUS_SELECTORS,
    initialFocus: false,
  });

  const measure = useCallback(() => {
    if (!step) return;
    const el = findTarget(step.target);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const next = {
      top: r.top - PAD,
      left: r.left - PAD,
      width: r.width + PAD * 2,
      height: r.height + PAD * 2,
    };
    setRect((prev) =>
      prev &&
      prev.top === next.top &&
      prev.left === next.left &&
      prev.width === next.width &&
      prev.height === next.height
        ? prev
        : next,
    );
  }, [step]);

  useLayoutEffect(() => {
    if (!step) return;
    const el = findTarget(step.target);
    if (!el) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)")
      .matches;
    el.scrollIntoView({
      block: "center",
      behavior: smooth ? "smooth" : "auto",
    });
    measure();
    const settle = window.setTimeout(measure, smooth ? 350 : 0);
    let rafId = 0;
    const scheduleMeasure = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        measure();
      });
    };
    window.addEventListener("resize", scheduleMeasure);
    window.addEventListener("scroll", scheduleMeasure, true);
    return () => {
      window.clearTimeout(settle);
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", scheduleMeasure);
      window.removeEventListener("scroll", scheduleMeasure, true);
    };
  }, [step, measure]);

  useEffect(() => {
    if (!isTouring) return;
    cardRef.current?.focus();
  }, [isTouring, index]);

  if (phase === "offer") {
    return (
      <aside className="tour-offer" aria-label="Tour of Home">
        <p className="tour-offer__text">
          New here? See what’s on this screen in a few quick steps.
        </p>
        <div className="tour-offer__actions">
          <button
            type="button"
            className={buttonClassName("primary", "md")}
            onClick={begin}
          >
            Show me
          </button>
          <button
            type="button"
            className={buttonClassName("ghost", "md")}
            onClick={end}
          >
            No thanks
          </button>
        </div>
      </aside>
    );
  }

  if (!step || !rect || typeof document === "undefined") return null;

  const last = index === live.length - 1;
  const vw = typeof window === "undefined" ? 1024 : window.innerWidth;
  const vh = typeof window === "undefined" ? 768 : window.innerHeight;
  const cardW = Math.min(CARD_W, vw - 24);
  const below = rect.top + rect.height + GAP + 180 < vh || rect.top < 200;
  const cardTop = below ? rect.top + rect.height + GAP : undefined;
  const cardBottom = below ? undefined : vh - rect.top + GAP;
  const cardLeft = Math.max(12, Math.min(rect.left, vw - cardW - 12));

  return createPortal(
    <div ref={overlayRef} className="tour" role="presentation">
      <div className="tour__scrim" onClick={end} aria-hidden="true" />
      <div
        className="tour__spot"
        aria-hidden="true"
        style={{
          width: rect.width,
          height: rect.height,
          transform: `translate3d(${rect.left}px, ${rect.top}px, 0)`,
        }}
      />
      <div
        ref={cardRef}
        className="tour__card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
        style={{
          top: cardTop,
          bottom: cardBottom,
          left: cardLeft,
          width: cardW,
        }}
      >
        <p className="tour__count ui-num">
          {index + 1} of {live.length}
        </p>
        <h2 id={titleId} className="tour__title">
          {step.title}
        </h2>
        <p id={bodyId} className="tour__body">
          {step.body}
        </p>
        <div className="tour__actions">
          <button type="button" className="tour__skip" onClick={end}>
            {last ? "Close" : "Skip tour"}
          </button>
          <div className="tour__nav">
            {index > 0 ? (
              <button
                type="button"
                className={buttonClassName("secondary", "md")}
                onClick={() => setIndex(index - 1)}
              >
                Back
              </button>
            ) : null}
            <button
              type="button"
              className={buttonClassName("primary", "md")}
              onClick={() => (last ? end() : setIndex(index + 1))}
            >
              {last ? "Done" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
