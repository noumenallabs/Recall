/**
 * Single-flight coalescing flusher for timed mock exam answers.
 *
 * Maintains a dirty map keyed by itemIndex with a monotonic revision counter so:
 * - Rapid edits on the same question coalesce into a single batched save call.
 * - At most one save request is in flight per session at any time.
 * - Entries edited while a flush is in flight are preserved for a single trailing flush.
 * - Failed flushes retain dirty entries (and never overwrite newer edits with stale payloads).
 * - Navigation, visibilitychange, and exam submission can flush or drain deterministically.
 */

const DEFAULT_MOCK_FLUSH_DEBOUNCE_MS = 500;

function cloneAnswer(answer) {
  const cloned = {
    itemIndex: answer.itemIndex,
    selectedIndices: [...answer.selectedIndices],
    confidence: answer.confidence,
    marked: Boolean(answer.marked),
    visited: Boolean(answer.visited),
  };
  if (answer.elapsedMs !== undefined) {
    cloned.elapsedMs =
      typeof answer.elapsedMs === "number" && Number.isFinite(answer.elapsedMs)
        ? Math.min(600_000, Math.max(0, Math.round(answer.elapsedMs)))
        : null;
  }
  if (answer.initialSelectedIndices !== undefined) {
    cloned.initialSelectedIndices = Array.isArray(answer.initialSelectedIndices)
      ? [...answer.initialSelectedIndices]
      : null;
  }
  if (answer.changeCount !== undefined) {
    cloned.changeCount =
      typeof answer.changeCount === "number" &&
      Number.isFinite(answer.changeCount)
        ? Math.min(1000, Math.max(0, Math.round(answer.changeCount)))
        : 0;
  }
  return cloned;
}

export function createMockAnswerFlusher({
  saveBatch,
  debounceMs = DEFAULT_MOCK_FLUSH_DEBOUNCE_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
}) {
  /** @type {Map<number, {answer: any, seq: number}>} */
  const dirty = new Map();
  let nextSeq = 1;
  let timerId = null;
  /** @type {Promise<{ok: boolean, message?: string}> | null} */
  let inFlight = null;
  let disposed = false;

  function cancelDebounce() {
    if (timerId !== null) {
      clearTimer(timerId);
      timerId = null;
    }
  }

  function scheduleDebounce() {
    if (disposed || dirty.size === 0 || inFlight !== null) return;
    cancelDebounce();
    timerId = setTimer(() => {
      timerId = null;
      void flushNow();
    }, debounceMs);
  }

  function markDirty(answer) {
    if (disposed) return;
    const next = cloneAnswer(answer);
    const prev = dirty.get(answer.itemIndex)?.answer;
    if (prev) {
      if (
        Array.isArray(prev.initialSelectedIndices) &&
        prev.initialSelectedIndices.length > 0 &&
        (!Array.isArray(next.initialSelectedIndices) ||
          next.initialSelectedIndices.length === 0)
      ) {
        next.initialSelectedIndices = [...prev.initialSelectedIndices];
      }
      if (
        typeof prev.changeCount === "number" &&
        typeof next.changeCount === "number"
      ) {
        next.changeCount = Math.max(prev.changeCount, next.changeCount);
      } else if (
        typeof prev.changeCount === "number" &&
        next.changeCount === undefined
      ) {
        next.changeCount = prev.changeCount;
      }
    }
    dirty.set(answer.itemIndex, {
      answer: next,
      seq: nextSeq++,
    });
    if (inFlight === null) {
      scheduleDebounce();
    }
  }

  async function executeSingleBatch() {
    if (disposed || dirty.size === 0) {
      return { ok: true };
    }

    const snapshot = Array.from(dirty.entries()).map(([itemIndex, rec]) => ({
      itemIndex,
      seq: rec.seq,
      answer: cloneAnswer(rec.answer),
    }));

    let result;
    try {
      result = await saveBatch(snapshot.map((s) => s.answer));
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : "Could not reach Recall. Check your connection and try again.";
      return { ok: false, message };
    }

    if (!result || result.ok !== true) {
      return {
        ok: false,
        message:
          (result && typeof result.message === "string" && result.message) ||
          "Could not save your latest answers. Check your connection and try again.",
      };
    }

    // Remove only entries whose revision has not changed since the snapshot began.
    for (const snap of snapshot) {
      const current = dirty.get(snap.itemIndex);
      if (current && current.seq === snap.seq) {
        dirty.delete(snap.itemIndex);
      }
    }

    return { ok: true };
  }

  function startFlushLoop() {
    if (inFlight !== null) return inFlight;
    if (disposed || dirty.size === 0) return Promise.resolve({ ok: true });

    cancelDebounce();

    const run = (async () => {
      try {
        let lastResult = { ok: true };
        while (!disposed && dirty.size > 0) {
          lastResult = await executeSingleBatch();
          if (!lastResult.ok) {
            // Retain failed entries in dirty map; do not spin in a tight loop.
            break;
          }
        }
        return lastResult;
      } finally {
        if (inFlight === run) {
          inFlight = null;
        }
      }
    })();

    inFlight = run;
    return inFlight;
  }

  function flushNow() {
    if (disposed) return Promise.resolve({ ok: true });
    cancelDebounce();
    if (inFlight !== null) {
      return inFlight;
    }
    if (dirty.size === 0) {
      return Promise.resolve({ ok: true });
    }
    return startFlushLoop();
  }

  async function drain() {
    if (disposed) return { ok: true };
    cancelDebounce();
    if (inFlight !== null) {
      await inFlight;
    }
    if (dirty.size === 0) {
      return { ok: true };
    }
    return startFlushLoop();
  }

  function dispose() {
    disposed = true;
    cancelDebounce();
    dirty.clear();
  }

  return {
    markDirty,
    flushNow,
    drain,
    dispose,
    dirtySize: () => dirty.size,
    hasInFlight: () => inFlight !== null,
  };
}
