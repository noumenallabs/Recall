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
const DEFAULT_RETRY_BASE_MS = 2000;
const DEFAULT_MAX_RETRY_MS = 30_000;
const MOCK_DRAFT_STORAGE_PREFIX = 'recall.mockDraft.v1';
const VALID_CONFIDENCES = new Set(['sure', 'unsure', 'guess']);

export const TERMINAL_MOCK_ERROR_CODES = new Set([
  'section_deadline_passed',
  'mock_deadline_passed',
  'section_locked',
  'mock_paused',
  'mock_submitted',
  'mock_discarded',
  'mock_not_found',
]);

const TRANSITION_UNBLOCKING_CODES = new Set([
  'section_deadline_passed',
  'section_locked',
  'mock_deadline_passed',
]);

export function isTerminalMockErrorCode(code) {
  return typeof code === 'string' && TERMINAL_MOCK_ERROR_CODES.has(code);
}

export function isMockDeadlineError(message) {
  return (
    message === 'The time limit for this mock has passed.' ||
    message === 'Time for this section has expired.'
  );
}

export function canProceedPastFlushFailure(result) {
  if (!result || result.ok) return true;
  if (typeof result.mockErrorCode === 'string' && TRANSITION_UNBLOCKING_CODES.has(result.mockErrorCode)) {
    return true;
  }
  return isMockDeadlineError(result.message);
}

export function mockDraftStorageKey(sessionId, profileScope = null) {
  const scope = typeof profileScope === 'string' && profileScope.trim() ? profileScope.trim() : 'default';
  return `${MOCK_DRAFT_STORAGE_PREFIX}.${scope}.${sessionId}`;
}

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
      typeof answer.elapsedMs === 'number' && Number.isFinite(answer.elapsedMs)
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
      typeof answer.changeCount === 'number' && Number.isFinite(answer.changeCount)
        ? Math.min(1000, Math.max(0, Math.round(answer.changeCount)))
        : 0;
  }
  return cloned;
}

function sanitizeStoredAnswer(entry) {
  if (!entry || typeof entry !== 'object') return null;
  if (!Number.isInteger(entry.itemIndex) || entry.itemIndex < 0 || entry.itemIndex >= 200) return null;
  if (!Array.isArray(entry.selectedIndices) || entry.selectedIndices.length > 12) return null;
  if (entry.selectedIndices.some((idx) => !Number.isInteger(idx) || idx < 0 || idx > 11)) return null;
  const confidence =
    entry.confidence === null || (typeof entry.confidence === 'string' && VALID_CONFIDENCES.has(entry.confidence))
      ? entry.confidence
      : null;
  const sanitized = {
    itemIndex: entry.itemIndex,
    selectedIndices: [...entry.selectedIndices],
    confidence,
    marked: Boolean(entry.marked),
    visited: Boolean(entry.visited),
  };
  if (typeof entry.elapsedMs === 'number' && Number.isFinite(entry.elapsedMs)) {
    sanitized.elapsedMs = Math.min(600_000, Math.max(0, Math.round(entry.elapsedMs)));
  } else if (entry.elapsedMs === null) {
    sanitized.elapsedMs = null;
  }
  if (Array.isArray(entry.initialSelectedIndices)) {
    const validInit = entry.initialSelectedIndices.every((idx) => Number.isInteger(idx) && idx >= 0 && idx <= 11);
    if (validInit && entry.initialSelectedIndices.length <= 12) {
      sanitized.initialSelectedIndices = [...entry.initialSelectedIndices];
    }
  } else if (entry.initialSelectedIndices === null) {
    sanitized.initialSelectedIndices = null;
  }
  if (typeof entry.changeCount === 'number' && Number.isFinite(entry.changeCount)) {
    sanitized.changeCount = Math.min(1000, Math.max(0, Math.round(entry.changeCount)));
  }
  return sanitized;
}

export function readMockDraftBackup(storage, sessionId, profileScope = null) {
  if (!storage || typeof sessionId !== 'string' || !sessionId.trim()) return [];
  try {
    const raw = storage.getItem(mockDraftStorageKey(sessionId, profileScope));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return [];
    if (parsed.sessionId && parsed.sessionId !== sessionId) return [];
    const rawAnswers = Array.isArray(parsed.answers) ? parsed.answers : [];
    const byIndex = new Map();
    for (const entry of rawAnswers) {
      const clean = sanitizeStoredAnswer(entry);
      if (clean) byIndex.set(clean.itemIndex, clean);
    }
    return Array.from(byIndex.values());
  } catch {
    return [];
  }
}

export function clearMockDraftBackup(storage, sessionId, profileScope = null) {
  if (!storage || typeof sessionId !== 'string' || !sessionId.trim()) return;
  try {
    storage.removeItem(mockDraftStorageKey(sessionId, profileScope));
  } catch {
    // Ignore blocked storage errors gracefully.
  }
}

export function mergeMockDraftIntoItems(items, backupAnswers, activeSection = null) {
  if (!Array.isArray(items) || !Array.isArray(backupAnswers) || backupAnswers.length === 0) {
    return {items, applied: []};
  }
  const minIndex = activeSection ? activeSection.startIndex : 0;
  const maxIndex = activeSection ? activeSection.endIndex : items.length;
  const backupByIndex = new Map();
  for (const entry of backupAnswers) {
    if (entry.itemIndex >= minIndex && entry.itemIndex < maxIndex) {
      backupByIndex.set(entry.itemIndex, cloneAnswer(entry));
    }
  }
  if (backupByIndex.size === 0) {
    return {items, applied: []};
  }
  const applied = [];
  const merged = items.map((item) => {
    const draft = backupByIndex.get(item.itemIndex);
    if (!draft) return item;
    const nextElapsedMs =
      typeof draft.elapsedMs === 'number'
        ? Math.max(item.elapsedMs ?? 0, draft.elapsedMs)
        : item.elapsedMs;
    const nextChangeCount =
      typeof draft.changeCount === 'number'
        ? Math.max(item.changeCount ?? 0, draft.changeCount)
        : item.changeCount;
    const nextInitialSelected =
      Array.isArray(draft.initialSelectedIndices) && draft.initialSelectedIndices.length > 0
        ? [...draft.initialSelectedIndices]
        : item.initialSelectedIndices;
    const mergedItem = {
      ...item,
      selectedIndices: [...draft.selectedIndices],
      confidence: draft.confidence,
      marked: draft.marked,
      visited: Boolean(draft.visited || item.visited),
      ...(nextElapsedMs !== undefined ? {elapsedMs: nextElapsedMs} : {}),
      ...(nextInitialSelected !== undefined ? {initialSelectedIndices: nextInitialSelected} : {}),
      ...(nextChangeCount !== undefined ? {changeCount: nextChangeCount} : {}),
    };
    applied.push({
      itemIndex: mergedItem.itemIndex,
      selectedIndices: [...mergedItem.selectedIndices],
      confidence: mergedItem.confidence,
      marked: mergedItem.marked,
      visited: Boolean(mergedItem.visited),
      ...(mergedItem.elapsedMs !== undefined ? {elapsedMs: mergedItem.elapsedMs} : {}),
      ...(mergedItem.initialSelectedIndices !== undefined
        ? {initialSelectedIndices: mergedItem.initialSelectedIndices}
        : {}),
      ...(mergedItem.changeCount !== undefined ? {changeCount: mergedItem.changeCount} : {}),
    });
    return mergedItem;
  });
  return {items: merged, applied};
}

export function createMockAnswerFlusher({
  saveBatch,
  debounceMs = DEFAULT_MOCK_FLUSH_DEBOUNCE_MS,
  retryBaseMs = DEFAULT_RETRY_BASE_MS,
  maxRetryMs = DEFAULT_MAX_RETRY_MS,
  storage = null,
  sessionId = null,
  profileScope = null,
  storageKey = null,
  onStateChange = null,
  isDeadlineError = isMockDeadlineError,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
}) {
  /** @type {Map<number, {answer: any, seq: number}>} */
  const dirty = new Map();
  let nextSeq = 1;
  let timerId = null;
  let retryTimerId = null;
  let retryAttempt = 0;
  let retryStopped = false;
  /** @type {Promise<{ok: boolean, message?: string, sessionExpired?: boolean, mockErrorCode?: string}> | null} */
  let inFlight = null;
  let disposed = false;

  const resolvedStorageKey =
    storageKey || (storage && typeof sessionId === 'string' && sessionId.trim() ? mockDraftStorageKey(sessionId, profileScope) : null);

  let state = {
    status: 'synced',
    pendingCount: 0,
    lastError: null,
    mockErrorCode: null,
  };

  function emitState(nextStatus, nextError = state.lastError, nextMockErrorCode = null) {
    if (disposed) return;
    const next = {
      status: nextStatus,
      pendingCount: dirty.size,
      lastError: nextError ?? null,
      mockErrorCode: nextMockErrorCode ?? null,
    };
    if (
      next.status === state.status &&
      next.pendingCount === state.pendingCount &&
      next.lastError === state.lastError &&
      next.mockErrorCode === state.mockErrorCode
    ) {
      return;
    }
    state = next;
    if (typeof onStateChange === 'function') {
      onStateChange({...state});
    }
  }

  function persistDirty() {
    if (!storage || !resolvedStorageKey) return;
    try {
      if (dirty.size === 0) {
        storage.removeItem(resolvedStorageKey);
        return;
      }
      const answers = Array.from(dirty.values()).map((rec) => cloneAnswer(rec.answer));
      storage.setItem(
        resolvedStorageKey,
        JSON.stringify({
          version: 1,
          sessionId: sessionId || null,
          updatedAt: Date.now(),
          answers,
        }),
      );
    } catch {
      // Handle quota or blocked-storage errors gracefully without interrupting navigation.
    }
  }

  function clearBackup() {
    if (!storage || !resolvedStorageKey) return;
    try {
      storage.removeItem(resolvedStorageKey);
    } catch {
      // Ignore blocked storage errors.
    }
  }

  function cancelDebounce() {
    if (timerId !== null) {
      clearTimer(timerId);
      timerId = null;
    }
  }

  function cancelRetry() {
    if (retryTimerId !== null) {
      clearTimer(retryTimerId);
      retryTimerId = null;
    }
  }

  function scheduleDebounce() {
    if (disposed || dirty.size === 0 || inFlight !== null || retryStopped) return;
    cancelDebounce();
    timerId = setTimer(() => {
      timerId = null;
      void flushNow();
    }, debounceMs);
  }

  function scheduleRetry() {
    if (disposed || dirty.size === 0 || inFlight !== null || retryStopped) return;
    if (typeof retryBaseMs !== 'number' || retryBaseMs <= 0) return;
    cancelRetry();
    const delay = Math.min(maxRetryMs, retryBaseMs * Math.pow(2, retryAttempt));
    retryAttempt += 1;
    retryTimerId = setTimer(() => {
      retryTimerId = null;
      void flushNow();
    }, delay);
  }

  function markDirty(answer) {
    if (disposed) return;
    const next = cloneAnswer(answer);
    const prev = dirty.get(answer.itemIndex)?.answer;
    if (prev) {
      if (
        Array.isArray(prev.initialSelectedIndices) &&
        prev.initialSelectedIndices.length > 0 &&
        (!Array.isArray(next.initialSelectedIndices) || next.initialSelectedIndices.length === 0)
      ) {
        next.initialSelectedIndices = [...prev.initialSelectedIndices];
      }
      if (typeof prev.changeCount === 'number' && typeof next.changeCount === 'number') {
        next.changeCount = Math.max(prev.changeCount, next.changeCount);
      } else if (typeof prev.changeCount === 'number' && next.changeCount === undefined) {
        next.changeCount = prev.changeCount;
      }
    }
    dirty.set(answer.itemIndex, {
      answer: next,
      seq: nextSeq++,
    });
    persistDirty();

    if (inFlight !== null) {
      emitState('saving', state.lastError, null);
    } else if (state.status === 'session_expired') {
      emitState('session_expired', state.lastError, null);
    } else if (state.status === 'terminal_error') {
      emitState('terminal_error', state.lastError, state.mockErrorCode);
    } else if (state.status === 'unsaved') {
      emitState('unsaved', state.lastError, null);
      if (retryTimerId === null && !retryStopped) {
        scheduleDebounce();
      }
    } else {
      emitState('saving', null, null);
      scheduleDebounce();
    }
  }

  async function executeSingleBatch() {
    if (disposed || dirty.size === 0) {
      return {ok: true};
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
      const message = error instanceof Error && error.message
        ? error.message
        : 'Could not reach Recall. Check your connection and try again.';
      return {ok: false, message};
    }

    if (!result || result.ok !== true) {
      const message = (result && typeof result.message === 'string' && result.message)
        || 'Could not save your latest answers. Check your connection and try again.';
      const mockErrorCode =
        result && isTerminalMockErrorCode(result.mockErrorCode)
          ? result.mockErrorCode
          : undefined;
      return {
        ok: false,
        message,
        ...(result && result.sessionExpired ? {sessionExpired: true} : {}),
        ...(mockErrorCode ? {mockErrorCode} : {}),
      };
    }

    // Remove only entries whose revision has not changed since the snapshot began.
    for (const snap of snapshot) {
      const current = dirty.get(snap.itemIndex);
      if (current && current.seq === snap.seq) {
        dirty.delete(snap.itemIndex);
      }
    }
    persistDirty();

    return {ok: true};
  }

  function startFlushLoop() {
    if (inFlight !== null) return inFlight;
    if (disposed || dirty.size === 0) return Promise.resolve({ok: true});

    cancelDebounce();
    cancelRetry();
    emitState('saving', null);

    const run = (async () => {
      try {
        let lastResult = {ok: true};
        while (!disposed && dirty.size > 0) {
          lastResult = await executeSingleBatch();
          if (!lastResult.ok) {
            // Retain failed entries in dirty map; do not spin in a tight loop.
            break;
          }
          retryAttempt = 0;
          retryStopped = false;
        }
        return lastResult;
      } finally {
        if (inFlight === run) {
          inFlight = null;
        }
      }
    })();

    inFlight = run;
    void run.then((res) => {
      if (disposed) return;
      if (res.ok && dirty.size === 0) {
        retryAttempt = 0;
        retryStopped = false;
        cancelRetry();
        emitState('synced', null, null);
      } else if (!res.ok) {
        if (res.sessionExpired) {
          retryStopped = true;
          cancelRetry();
          emitState('session_expired', res.message || 'Your session ended. Sign in again.', null);
        } else if (
          isTerminalMockErrorCode(res.mockErrorCode) ||
          (typeof isDeadlineError === 'function' && isDeadlineError(res.message))
        ) {
          retryStopped = true;
          cancelRetry();
          emitState('terminal_error', res.message || null, res.mockErrorCode ?? null);
        } else {
          emitState('unsaved', res.message || 'Could not save your latest answers. Check your connection and try again.', null);
          scheduleRetry();
        }
      }
    });
    return inFlight;
  }

  function flushNow() {
    if (disposed) return Promise.resolve({ok: true});
    cancelDebounce();
    cancelRetry();
    if (inFlight !== null) {
      return inFlight;
    }
    if (dirty.size === 0) {
      emitState('synced', null);
      return Promise.resolve({ok: true});
    }
    return startFlushLoop();
  }

  async function drain() {
    if (disposed) return {ok: true};
    cancelDebounce();
    cancelRetry();
    if (inFlight !== null) {
      await inFlight;
    }
    if (dirty.size === 0) {
      return {ok: true};
    }
    return startFlushLoop();
  }

  function dispose() {
    disposed = true;
    cancelDebounce();
    cancelRetry();
    dirty.clear();
  }

  return {
    markDirty,
    flushNow,
    drain,
    dispose,
    clearBackup,
    getState: () => ({...state}),
    dirtySize: () => dirty.size,
    hasInFlight: () => inFlight !== null,
  };
}
