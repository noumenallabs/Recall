// Shared coordinator for profile-scoped offline answer queueing and coalesced
// reconnect flushing across QuizFlow, StudyFlow, HuntFlow, and StudentShell.

import {
  enqueueOfflineAction,
  flushOfflineQueue,
  readOfflineQueue,
  type FlushResult,
  type OfflineAction,
  type StorageLike,
} from './offline-queue.mjs';
import type {Mode} from './traps.ts';

export type OfflineConfidence = 'sure' | 'unsure' | 'guess';

export type OfflineAnswerPayload = {
  itemId: string;
  versionId: string;
  selectedIndices: number[];
  confidence: OfflineConfidence | null;
  mode: Mode;
  requestKey: string;
};

export type AnswerSendResult = {
  ok: boolean;
  versionChanged?: boolean;
  sessionExpired?: boolean;
  networkError?: boolean;
  versionSkew?: boolean;
};

export type AnswerSender = (payload: OfflineAnswerPayload) => Promise<AnswerSendResult>;

export type CoordinatedFlushResult = FlushResult & {
  sessionExpired: boolean;
};

export type QueueSnapshot = {
  scope: string;
  count: number;
  versionChangedDelta: number;
  sessionExpired?: boolean;
};

type Listener = (snapshot: QueueSnapshot) => void;

export const OFFLINE_SAVED_MESSAGE =
  'Could not reach Recall. Kept on this phone for 7 days; it will save when you reconnect.';

function browserStorage(): StorageLike | null {
  if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  return null;
}

export function currentProfileScope(storage: StorageLike | null = browserStorage()): string {
  if (!storage) return 'default';
  try {
    return storage.getItem('recall.profile') || 'default';
  } catch {
    return 'default';
  }
}

/**
 * Only transient transport errors (`networkError`) and expired sessions (`sessionExpired`)
 * should enqueue answers locally. Non-transient server errors (validation errors, daily
 * rate limits, or `versionSkew` deployment mismatches) must never be queued.
 */
export function shouldEnqueueAnswerFailure(result: {
  ok: boolean;
  sessionExpired?: boolean;
  networkError?: boolean;
  versionSkew?: boolean;
}): {enqueue: boolean; sessionExpired: boolean; networkError: boolean} {
  if (result.ok || result.versionSkew) {
    return {enqueue: false, sessionExpired: false, networkError: false};
  }
  const sessionExpired = Boolean(result.sessionExpired);
  const networkError = Boolean(result.networkError);
  return {
    enqueue: sessionExpired || networkError,
    sessionExpired,
    networkError,
  };
}

export function createOfflineAnswerCoordinator() {
  const listeners = new Set<Listener>();
  const inFlightByScope = new Map<string, Promise<CoordinatedFlushResult>>();

  function notify(snapshot: QueueSnapshot) {
    for (const listener of listeners) {
      try {
        listener(snapshot);
      } catch {
        // Ignore subscriber errors so other views stay updated.
      }
    }
  }

  function subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function readCount(storage: StorageLike | null = browserStorage(), scope?: string): number {
    if (!storage) return 0;
    const resolvedScope = scope ?? currentProfileScope(storage);
    return readOfflineQueue(storage, resolvedScope).length;
  }

  function enqueue(
    payload: OfflineAnswerPayload,
    options: {storage?: StorageLike | null; scope?: string; sessionExpired?: boolean} = {},
  ): OfflineAction[] {
    const storage = options.storage !== undefined ? options.storage : browserStorage();
    if (!storage) return [];
    const resolvedScope = options.scope ?? currentProfileScope(storage);
    const list = enqueueOfflineAction(
      {idempotencyKey: payload.requestKey, type: 'answer', payload},
      storage,
      resolvedScope,
    );
    notify({
      scope: resolvedScope,
      count: list.length,
      versionChangedDelta: 0,
      sessionExpired: options.sessionExpired,
    });
    return list;
  }

  async function flush(
    sender: AnswerSender,
    options: {storage?: StorageLike | null; scope?: string} = {},
  ): Promise<CoordinatedFlushResult> {
    const storage = options.storage !== undefined ? options.storage : browserStorage();
    const resolvedScope = options.scope ?? currentProfileScope(storage);
    if (!storage) {
      return {sent: 0, failed: 0, remaining: 0, versionChanged: [], sessionExpired: false};
    }

    const existing = inFlightByScope.get(resolvedScope);
    if (existing) return existing;

    const pending = readOfflineQueue(storage, resolvedScope);
    if (pending.length === 0) {
      const empty: CoordinatedFlushResult = {
        sent: 0,
        failed: 0,
        remaining: 0,
        versionChanged: [],
        sessionExpired: false,
      };
      notify({scope: resolvedScope, count: 0, versionChangedDelta: 0, sessionExpired: false});
      return empty;
    }

    const run = (async (): Promise<CoordinatedFlushResult> => {
      let sawSessionExpired = false;
      const result = await flushOfflineQueue(
        async (entry: OfflineAction) => {
          const p = (entry.payload ?? entry) as OfflineAnswerPayload;
          const r = await sender({
            itemId: p.itemId,
            versionId: p.versionId,
            selectedIndices: p.selectedIndices,
            confidence: p.confidence,
            mode: p.mode,
            requestKey: p.requestKey,
          });
          if (r.ok) return {ok: true};
          if (r.sessionExpired) sawSessionExpired = true;
          return {
            ok: false,
            versionChanged: Boolean(r.versionChanged),
          };
        },
        storage,
        resolvedScope,
      );

      const coordinated: CoordinatedFlushResult = {
        ...result,
        sessionExpired: result.remaining > 0 && sawSessionExpired,
      };
      notify({
        scope: resolvedScope,
        count: coordinated.remaining,
        versionChangedDelta: coordinated.versionChanged.length,
        sessionExpired: coordinated.remaining === 0 ? false : sawSessionExpired ? true : undefined,
      });
      return coordinated;
    })();

    inFlightByScope.set(resolvedScope, run);
    try {
      return await run;
    } finally {
      if (inFlightByScope.get(resolvedScope) === run) {
        inFlightByScope.delete(resolvedScope);
      }
    }
  }

  return {subscribe, readCount, enqueue, flush};
}

export const offlineAnswerCoordinator = createOfflineAnswerCoordinator();
