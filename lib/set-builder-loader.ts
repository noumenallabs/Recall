export const SET_BUILDER_DEBOUNCE_MS = 200;

export type SetBuilderLoaderRequest<Input, Result> = {
  /**
   * Called immediately before dispatching a network request (after debounce and/or after
   * a prior in-flight request settles). Return `null` to skip dispatch when caches already
   * satisfy the request.
   */
  resolveInput: () => Input | null;
  /** Called if `resolveInput()` returned `null`. */
  onSkipped?: () => void;
  /** Called when the request settles (unless disposed). `staleEpoch` is true if `invalidateEpoch()` was called while in flight. */
  onSettled: (result: Result, staleEpoch: boolean) => void;
  /** Called if the fetcher throws/rejects unexpectedly (unless disposed). */
  onError?: (error: unknown, staleEpoch: boolean) => void;
};

export type SetBuilderLoader<Input, Result> = {
  schedule: (req: SetBuilderLoaderRequest<Input, Result>, delayMs?: number) => void;
  cancel: () => void;
  invalidateEpoch: () => void;
  dispose: () => void;
  isInFlight: () => boolean;
};

/**
 * Debounced single-flight latest-wins loader for SetBuilder filter requests.
 * At most one request is ever in flight per instance; filter changes arriving while
 * a request is running overwrite the single pending slot and dispatch after settlement.
 */
export function createSetBuilderLoader<Input, Result>(
  fetcher: (input: Input) => Promise<Result>,
  options: {
    debounceMs?: number;
    setTimer?: typeof setTimeout;
    clearTimer?: typeof clearTimeout;
  } = {},
): SetBuilderLoader<Input, Result> {
  const debounceMs = options.debounceMs ?? SET_BUILDER_DEBOUNCE_MS;
  const setTimer = options.setTimer ?? setTimeout;
  const clearTimer = options.clearTimer ?? clearTimeout;

  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight = false;
  let pending: SetBuilderLoaderRequest<Input, Result> | null = null;
  let epoch = 0;
  let disposed = false;

  function clearDebounceTimer() {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  }

  function flushPending() {
    if (disposed || inFlight || !pending) return;
    const req = pending;
    pending = null;

    const input = req.resolveInput();
    if (input === null) {
      req.onSkipped?.();
      return;
    }

    inFlight = true;
    const reqEpoch = epoch;
    Promise.resolve()
      .then(() => fetcher(input))
      .then(
        (result) => {
          inFlight = false;
          if (!disposed) {
            req.onSettled(result, reqEpoch !== epoch);
          }
          flushPending();
        },
        (error) => {
          inFlight = false;
          if (!disposed) {
            req.onError?.(error, reqEpoch !== epoch);
          }
          flushPending();
        },
      );
  }

  function enqueue(req: SetBuilderLoaderRequest<Input, Result>) {
    if (disposed) return;
    pending = req;
    if (!inFlight) {
      flushPending();
    }
  }

  return {
    schedule(req, delayMs = debounceMs) {
      if (disposed) return;
      clearDebounceTimer();
      pending = null;
      if (delayMs <= 0) {
        enqueue(req);
        return;
      }
      timer = setTimer(() => {
        timer = null;
        enqueue(req);
      }, delayMs);
    },
    cancel() {
      clearDebounceTimer();
      pending = null;
    },
    invalidateEpoch() {
      epoch += 1;
    },
    dispose() {
      disposed = true;
      clearDebounceTimer();
      pending = null;
    },
    isInFlight() {
      return inFlight;
    },
  };
}
