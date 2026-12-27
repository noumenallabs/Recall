"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

type Edge = "start" | "middle" | "end";
type Tip = { value: string; label: string; x: number; y: number; edge: Edge };

const CLOSE_DELAY_MS = 150;

/**
 * One tooltip for every mark inside it. A mark opts in with `data-tip` (the value, shown strong)
 * and `data-tip-label` (what it is). Shows on hover and on keyboard focus, stays open while
 * hovering the tooltip itself, and dismisses on Escape without moving pointer or focus.
 * It only repeats what the page already says in text, so nothing depends on it.
 */
export function ChartTip({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeMarkRef = useRef<HTMLElement | null>(null);
  const dismissedMarkRef = useRef<HTMLElement | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);

  function cancelClose() {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }

  function clearTip() {
    cancelClose();
    activeMarkRef.current = null;
    setTip(null);
  }

  function scheduleClose() {
    if (closeTimerRef.current !== null) return;
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      activeMarkRef.current = null;
      setTip(null);
    }, CLOSE_DELAY_MS);
  }

  function showMark(mark: HTMLElement) {
    const frame = box.current?.getBoundingClientRect();
    if (!frame || !box.current?.contains(mark)) return clearTip();
    cancelClose();
    const r = mark.getBoundingClientRect();
    const x = r.left + r.width / 2 - frame.left;
    const y = r.top - frame.top;
    activeMarkRef.current = mark;
    setTip({
      value: mark.dataset.tip ?? "",
      label: mark.dataset.tipLabel ?? "",
      x,
      y,
      edge: edge(x, frame.width),
    });
  }

  function handlePointer(target: EventTarget | null) {
    const el = target as HTMLElement | null;
    if (el?.closest?.(".chart-tip")) {
      cancelClose();
      return;
    }
    const mark = el?.closest?.("[data-tip]") as HTMLElement | null;
    if (mark && box.current?.contains(mark)) {
      if (mark === dismissedMarkRef.current) return;
      dismissedMarkRef.current = null;
      showMark(mark);
      return;
    }
    dismissedMarkRef.current = null;
    if (activeMarkRef.current) {
      scheduleClose();
    }
  }

  useEffect(() => {
    if (!tip) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        cancelClose();
        dismissedMarkRef.current = activeMarkRef.current;
        activeMarkRef.current = null;
        setTip(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [tip]);

  useEffect(() => () => cancelClose(), []);

  return (
    <div
      ref={box}
      className={className ? `chart-tip-frame ${className}` : "chart-tip-frame"}
      onPointerOver={(e) => handlePointer(e.target)}
      onPointerMove={(e) => handlePointer(e.target)}
      onPointerLeave={() => {
        dismissedMarkRef.current = null;
        if (activeMarkRef.current) scheduleClose();
      }}
      onFocus={(e) => {
        const mark = (e.target as HTMLElement | null)?.closest?.(
          "[data-tip]",
        ) as HTMLElement | null;
        if (mark && box.current?.contains(mark)) {
          dismissedMarkRef.current = null;
          showMark(mark);
        }
      }}
      onBlur={(e) => {
        const next = e.relatedTarget as HTMLElement | null;
        if (next && box.current?.contains(next) && next.closest?.("[data-tip]"))
          return;
        dismissedMarkRef.current = null;
        clearTip();
      }}
    >
      {children}
      {tip ? (
        <div
          className="chart-tip"
          aria-hidden="true"
          style={{ left: tip.x, top: tip.y }}
          data-edge={tip.edge}
          onPointerEnter={cancelClose}
          onPointerLeave={() => {
            if (activeMarkRef.current) scheduleClose();
          }}
        >
          <strong>{tip.value}</strong>
          {tip.label ? <span>{tip.label}</span> : null}
        </div>
      ) : null}
    </div>
  );
}

// Keep the tooltip inside the frame near either edge.
function edge(x: number, width: number): Edge {
  if (x < 90) return "start";
  if (width - x < 90) return "end";
  return "middle";
}
