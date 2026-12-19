'use client';

import {useRef, useState} from 'react';
import type {ReactNode} from 'react';

type Tip = {value: string; label: string; x: number; y: number; edge: 'start' | 'end' | 'middle'};

/**
 * One tooltip for every mark inside it. A mark opts in with `data-tip` (the value, shown strong)
 * and `data-tip-label` (what it is). Shows on hover and on keyboard focus. It only repeats what
 * the page already says in text, so nothing depends on it.
 */
export function ChartTip({children, className}: {children: ReactNode; className?: string}) {
  const box = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip | null>(null);

  function show(target: EventTarget | null, x?: number, y?: number) {
    const mark = (target as HTMLElement | null)?.closest?.('[data-tip]') as HTMLElement | null;
    const frame = box.current?.getBoundingClientRect();
    if (!mark || !frame || !box.current?.contains(mark)) return setTip(null);
    const r = mark.getBoundingClientRect();
    const tipX = (x ?? r.left + r.width / 2) - frame.left;
    const tipY = (y ?? r.top) - frame.top;
    setTip({
      value: mark.dataset.tip ?? '',
      label: mark.dataset.tipLabel ?? '',
      x: tipX,
      y: tipY,
      edge: edge(tipX, box.current.clientWidth),
    });
  }

  return (
    <div
      ref={box}
      className={className ? `chart-tip-frame ${className}` : 'chart-tip-frame'}
      onPointerMove={(e) => show(e.target, e.clientX, e.clientY)}
      onPointerLeave={() => setTip(null)}
      onFocus={(e) => show(e.target)}
      onBlur={() => setTip(null)}
    >
      {children}
      {tip ? (
        <div className="chart-tip" aria-hidden="true" style={{left: tip.x, top: tip.y}} data-edge={tip.edge}>
          <strong>{tip.value}</strong>
          {tip.label ? <span>{tip.label}</span> : null}
        </div>
      ) : null}
    </div>
  );
}

// Keep the tooltip inside the frame near either edge.
function edge(x: number, width: number) {
  if (x < 90) return 'start';
  if (width - x < 90) return 'end';
  return 'middle';
}
