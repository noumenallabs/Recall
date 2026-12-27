// Drives a real Recall screen into a state by clicking and typing, the way a student would.
// Each state is rebuilt from scratch, so any frame renders the same on its own.
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  cancelRender,
  continueRender,
  delayRender,
  getRemotionEnvironment,
  useCurrentFrame,
} from "remotion";
import { resetBrowserStore } from "../setup";

export type Step =
  | { click: string; within?: string; nth?: number }
  | { type: string; into: string }
  | { wait: string }
  | { run: (root: HTMLElement) => void | Promise<void> };

// `reset` starts the steps over, for a state that shows a different screen.
export type State = { at: number; steps: Step[]; reset?: boolean };
export type Rect = { x: number; y: number; w: number; h: number };
// Content rects move with the page; screen rects stay put (fixed bars).
export type Anchor = { content: Rect; screen: Rect };
export type Anchors = Record<string, Anchor | undefined>;

/**
 * Live means the video plays in a browser (the help page's player) rather than being rendered.
 * A render waits for each state with delayRender; live playback can't wait, so it keeps showing
 * the last finished state while the next one is built out of sight.
 */
export const isLive = () => !getRemotionEnvironment().isRendering;

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

const visible = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

/** `text=Sure` finds the smallest clickable element showing that text; anything else is a CSS selector. */
export function findIn(
  root: ParentNode,
  target: string,
  nth = 0,
): HTMLElement | null {
  if (!target.startsWith("text=")) {
    const all = Array.from(root.querySelectorAll<HTMLElement>(target)).filter(
      visible,
    );
    return all[nth] ?? null;
  }
  const text = target.slice(5).trim().toLowerCase();
  const candidates = Array.from(
    root.querySelectorAll<HTMLElement>(
      'button, a, label, summary, [role="button"], [role="radio"], [role="tab"], [role="option"], [role="checkbox"], input[type="submit"]',
    ),
  ).filter(
    (el) =>
      visible(el) &&
      (el.textContent ?? "")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase()
        .includes(text),
  );
  candidates.sort(
    (a, b) => (a.textContent ?? "").length - (b.textContent ?? "").length,
  );
  const exact = candidates.filter(
    (el) =>
      (el.textContent ?? "").replace(/\s+/g, " ").trim().toLowerCase() === text,
  );
  return (exact.length ? exact : candidates)[nth] ?? null;
}

async function waitFor(root: HTMLElement, target: string, timeout = 4000) {
  const start = performance.now();
  for (;;) {
    const found = target.startsWith("text=")
      ? (root.textContent ?? "")
          .toLowerCase()
          .includes(target.slice(5).toLowerCase())
      : Boolean(root.querySelector(target));
    if (found) return;
    if (performance.now() - start > timeout)
      throw new Error(`Video script: "${target}" never appeared`);
    await tick(20);
  }
}

function setValue(
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string,
) {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

async function runSteps(root: HTMLElement, steps: Step[]) {
  for (const step of steps) {
    if ("click" in step) {
      const scope = step.within
        ? (root.querySelector(step.within) ?? root)
        : root;
      await waitFor(
        root,
        step.click.startsWith("text=") ? step.click : step.click,
      ).catch(() => undefined);
      const el = findIn(scope, step.click, step.nth);
      if (!el)
        throw new Error(`Video script: nothing to click for "${step.click}"`);
      el.click();
    } else if ("type" in step) {
      const el = root.querySelector<HTMLInputElement>(step.into);
      if (!el) throw new Error(`Video script: no field "${step.into}"`);
      el.focus();
      setValue(el, step.type);
    } else if ("wait" in step) {
      await waitFor(root, step.wait);
    } else {
      await step.run(root);
    }
    await tick();
  }
  await tick(60);
}

function measure(root: HTMLElement, spec: Record<string, string>): Anchors {
  const wrapper = root.closest<HTMLElement>("[data-scroll]");
  const screen = root.closest<HTMLElement>(".device-screen");
  if (!wrapper || !screen) return {};
  const w = wrapper.getBoundingClientRect();
  const s = screen.getBoundingClientRect();
  const k = w.width / wrapper.offsetWidth;
  // The page's own height, so scrolling stops at its end.
  const page = { x: 0, y: 0, w: wrapper.offsetWidth, h: wrapper.scrollHeight };
  const out: Anchors = { __page: { content: page, screen: page } };
  for (const [name, target] of Object.entries(spec)) {
    const [sel, nth] = target.split("@");
    const el =
      findIn(screen, sel, Number(nth ?? 0)) ??
      (sel.startsWith("text=") ? findText(screen, sel.slice(5)) : null);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    out[name] = {
      content: {
        x: (r.left - w.left) / k,
        y: (r.top - w.top) / k,
        w: r.width / k,
        h: r.height / k,
      },
      // The overlay sits inside the screen and moves with its own scrolling.
      screen: {
        x: (r.left - s.left) / k,
        y: (r.top - s.top) / k + screen.scrollTop,
        w: r.width / k,
        h: r.height / k,
      },
    };
  }
  return out;
}

/** The smallest element of any kind whose own text includes this. */
function findText(root: HTMLElement, text: string): HTMLElement | null {
  const t = text.toLowerCase();
  let best: HTMLElement | null = null;
  root.querySelectorAll<HTMLElement>("*").forEach((el) => {
    if (!visible(el)) return;
    if (!(el.textContent ?? "").toLowerCase().includes(t)) return;
    if (
      !best ||
      (el.textContent ?? "").length < (best.textContent ?? "").length
    )
      best = el;
  });
  return best;
}

export type Driven = { idx: number; anchors: Anchors; ready: boolean };
export type DriveProps = {
  steps: Step[];
  anchorSpec: Record<string, string>;
  onSettled: (a: Anchors) => void;
};

/**
 * Picks the state for this frame, rebuilds it and measures the anchors.
 * Wrap the screen in <Drive {...props}> with key={driven.idx}.
 * Live, `target` is the state the frame asks for and `driven` the last one that finished;
 * `propsFor(i)` drives state i, and the screen shows `driven.idx` until `target` is done.
 */
export function useDriven(
  states: State[],
  anchorSpec: Record<string, string> = {},
) {
  const frame = useCurrentFrame();
  let idx = 0;
  states.forEach((s, i) => {
    if (frame >= s.at) idx = i;
  });
  const stepsFor = (i: number) => {
    let from = 0;
    states.forEach((s, j) => {
      if (s.reset && j <= i) from = j;
    });
    return states.slice(from, i + 1).flatMap((s) => s.steps);
  };
  const handle = useRef<{ idx: number; id: number; done: boolean } | null>(
    null,
  );
  if (!handle.current || handle.current.idx !== idx) {
    if (!isLive() && handle.current && !handle.current.done)
      continueRender(handle.current.id);
    resetBrowserStore();
    handle.current = {
      idx,
      id: isLive()
        ? -1
        : delayRender(`Video state ${idx}`, { timeoutInMilliseconds: 60000 }),
      done: false,
    };
  }
  const [settled, setSettled] = useState<{
    idx: number;
    anchors: Anchors;
  } | null>(null);
  useLayoutEffect(() => {
    if (isLive()) return;
    if (
      settled &&
      settled.idx === idx &&
      handle.current &&
      handle.current.idx === idx &&
      !handle.current.done
    ) {
      handle.current.done = true;
      continueRender(handle.current.id);
    }
  }, [settled, idx]);
  const propsFor = (i: number): DriveProps => ({
    steps: stepsFor(i),
    anchorSpec,
    onSettled: (anchors: Anchors) =>
      setSettled((cur) =>
        isLive() && cur && cur.idx === i ? cur : { idx: i, anchors },
      ),
  });
  if (isLive()) {
    const driven: Driven = settled
      ? { idx: settled.idx, anchors: settled.anchors, ready: true }
      : { idx, anchors: {}, ready: false };
    return { driven, props: propsFor(idx), propsFor, target: idx };
  }
  const driven: Driven = {
    idx,
    anchors: settled?.idx === idx ? settled.anchors : {},
    ready: settled?.idx === idx,
  };
  return { driven, props: propsFor(idx), propsFor, target: idx };
}

export const Drive: React.FC<DriveProps & { children: ReactNode }> = ({
  steps,
  anchorSpec,
  onSettled,
  children,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      await document.fonts.ready;
      await tick(40);
      const root = ref.current!;
      try {
        await runSteps(root, steps);
      } catch (e) {
        // A render must stop on a broken script; live playback shows what it reached.
        if (!isLive()) {
          cancelRender(e);
          return;
        }
        console.warn(e);
      }
      if (alive) onSettled(measure(root, anchorSpec));
    })();
    return () => {
      alive = false;
    };
    // The steps never change for one mount: the key changes instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div ref={ref}>{children}</div>;
};
