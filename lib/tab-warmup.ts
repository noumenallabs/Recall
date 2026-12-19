export const WARMUP_STAGGER_MS = 1_500;
export const WARMUP_EPOCH_COOLDOWN_MS = 2_500;
export const WARMUP_IDLE_TIMEOUT_MS = 2_000;
export const WARMUP_IDLE_FALLBACK_MS = 1_200;

export interface WarmupDocumentLike {
  readonly hidden: boolean;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export type TimerHandle = number | ReturnType<typeof setTimeout>;

export interface WarmupSchedulerLike {
  setTimeout(fn: () => void, ms: number): TimerHandle;
  clearTimeout(id: TimerHandle): void;
  requestIdleCallback?: (cb: () => void, opts?: {timeout: number}) => number;
  cancelIdleCallback?: (id: number) => void;
}

export interface StartTabWarmupOptions {
  targets: readonly string[];
  epoch: number;
  prefetch: (href: string) => void;
  doc: WarmupDocumentLike;
  scheduler: WarmupSchedulerLike;
  staggerMs?: number;
  epochCooldownMs?: number;
  idleTimeoutMs?: number;
  idleFallbackMs?: number;
}

/**
 * Schedules background tab prefetches one at a time while the document is visible.
 *
 * - Skips scheduling while `doc.hidden` is true and cancels any pending cooldown,
 *   idle callback, or stagger timer immediately when the tab becomes hidden.
 * - Resumes remaining targets if the tab becomes visible again.
 * - Applies a quiet cooldown when `epoch > 0` (post-mutation refresh) so rapid
 *   `bumpRefreshEpoch()` calls debounce into a single quiet-period warmup wave.
 * - Fires at most one staggered prefetch timer at a time (sequential chaining).
 */
export function startTabWarmup({
  targets,
  epoch,
  prefetch,
  doc,
  scheduler,
  staggerMs = WARMUP_STAGGER_MS,
  epochCooldownMs = WARMUP_EPOCH_COOLDOWN_MS,
  idleTimeoutMs = WARMUP_IDLE_TIMEOUT_MS,
  idleFallbackMs = WARMUP_IDLE_FALLBACK_MS,
}: StartTabWarmupOptions): () => void {
  if (targets.length === 0) return () => {};

  let disposed = false;
  let nextIndex = 0;
  let cooldownTimer: TimerHandle | null = null;
  let idleHandle: TimerHandle | null = null;
  let idleIsCallback = false;
  let staggerTimer: TimerHandle | null = null;

  const cancelPending = () => {
    if (cooldownTimer !== null) {
      scheduler.clearTimeout(cooldownTimer);
      cooldownTimer = null;
    }
    if (idleHandle !== null) {
      if (idleIsCallback && scheduler.cancelIdleCallback) {
        scheduler.cancelIdleCallback(idleHandle as number);
      } else {
        scheduler.clearTimeout(idleHandle);
      }
      idleHandle = null;
      idleIsCallback = false;
    }
    if (staggerTimer !== null) {
      scheduler.clearTimeout(staggerTimer);
      staggerTimer = null;
    }
  };

  const pumpNext = () => {
    staggerTimer = null;
    if (disposed || doc.hidden || nextIndex >= targets.length) return;
    const href = targets[nextIndex];
    nextIndex += 1;
    prefetch(href);
    if (!disposed && !doc.hidden && nextIndex < targets.length) {
      staggerTimer = scheduler.setTimeout(pumpNext, staggerMs);
    }
  };

  const scheduleIdle = () => {
    cooldownTimer = null;
    if (disposed || doc.hidden || nextIndex >= targets.length) return;
    if (scheduler.requestIdleCallback) {
      idleIsCallback = true;
      idleHandle = scheduler.requestIdleCallback(() => {
        idleHandle = null;
        idleIsCallback = false;
        pumpNext();
      }, {timeout: idleTimeoutMs});
    } else {
      idleIsCallback = false;
      idleHandle = scheduler.setTimeout(() => {
        idleHandle = null;
        pumpNext();
      }, idleFallbackMs);
    }
  };

  const arm = () => {
    if (disposed || doc.hidden || nextIndex >= targets.length) return;
    cancelPending();
    if (epoch > 0 && epochCooldownMs > 0) {
      cooldownTimer = scheduler.setTimeout(scheduleIdle, epochCooldownMs);
    } else {
      scheduleIdle();
    }
  };

  const onVisibilityChange = () => {
    if (disposed) return;
    if (doc.hidden) {
      cancelPending();
    } else if (
      nextIndex < targets.length &&
      cooldownTimer === null &&
      idleHandle === null &&
      staggerTimer === null
    ) {
      arm();
    }
  };

  doc.addEventListener('visibilitychange', onVisibilityChange);
  if (!doc.hidden) {
    arm();
  }

  return () => {
    disposed = true;
    doc.removeEventListener('visibilitychange', onVisibilityChange);
    cancelPending();
  };
}
