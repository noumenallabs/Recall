// Offline action queue (§4.11, D7): persists unsaved submissions locally per profile scope
// with idempotency-key deduplication and a 7-day expiry, replaying them in order after sign-in.

export const OFFLINE_QUEUE_KEY = 'recall.offlineQueue.v1';
export const OFFLINE_QUEUE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_QUEUE_ITEMS = 100;

function defaultStorage() {
  if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  return null;
}

export function queueStorageKey(scopeKey = null) {
  if (typeof scopeKey === 'string' && scopeKey.trim()) {
    return `${OFFLINE_QUEUE_KEY}.${scopeKey.trim()}`;
  }
  return OFFLINE_QUEUE_KEY;
}

export function readOfflineQueue(storage = defaultStorage(), scopeKey = null, now = Date.now()) {
  if (!storage) return [];
  try {
    const key = queueStorageKey(scopeKey);
    const raw = storage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter((x) => {
      if (!x || typeof x.idempotencyKey !== 'string') return false;
      if (typeof x.queuedAt === 'number' && now - x.queuedAt > OFFLINE_QUEUE_TTL_MS) return false;
      return true;
    });
    if (valid.length !== parsed.length) {
      writeQueue(valid, storage, scopeKey);
    }
    return valid;
  } catch {
    return [];
  }
}

function writeQueue(items, storage = defaultStorage(), scopeKey = null) {
  if (!storage) return;
  try {
    storage.setItem(queueStorageKey(scopeKey), JSON.stringify(items.slice(-MAX_QUEUE_ITEMS)));
  } catch {
    // Ignore storage quota errors gracefully.
  }
}

export function enqueueOfflineAction(action, storage = defaultStorage(), scopeKey = null) {
  if (!action || typeof action.idempotencyKey !== 'string' || !action.idempotencyKey.trim()) {
    throw new Error('idempotencyKey is required');
  }
  const current = readOfflineQueue(storage, scopeKey);
  if (current.some((item) => item.idempotencyKey === action.idempotencyKey)) {
    return current;
  }
  const next = [...current, {...action, queuedAt: action.queuedAt ?? Date.now()}].slice(-MAX_QUEUE_ITEMS);
  writeQueue(next, storage, scopeKey);
  return next;
}

export function removeOfflineAction(idempotencyKey, storage = defaultStorage(), scopeKey = null) {
  const next = readOfflineQueue(storage, scopeKey).filter((item) => item.idempotencyKey !== idempotencyKey);
  writeQueue(next, storage, scopeKey);
  return next;
}

export function clearOfflineQueue(storage = defaultStorage(), scopeKey = null) {
  if (!storage) return;
  try {
    storage.removeItem(queueStorageKey(scopeKey));
  } catch {
    // Ignore storage errors.
  }
}

export function getOfflineQueueCount(storage = defaultStorage(), scopeKey = null) {
  return readOfflineQueue(storage, scopeKey).length;
}

const activeFlushes = new Map();

async function runFlush(lockKey, sender, storage, scopeKey) {
  try {
    const items = readOfflineQueue(storage, scopeKey);
    const settledKeys = new Set();
    const versionChanged = [];
    let sent = 0;
    let failed = 0;
    let sessionExpired = false;

    for (const item of items) {
      try {
        const outcome = await sender(item);
        if (outcome === true || (outcome && typeof outcome === 'object' && outcome.ok === true)) {
          sent += 1;
          settledKeys.add(item.idempotencyKey);
        } else if (outcome && typeof outcome === 'object' && outcome.versionChanged) {
          versionChanged.push(item);
          settledKeys.add(item.idempotencyKey);
        } else {
          failed += 1;
          const isObj = Boolean(outcome && typeof outcome === 'object');
          if (isObj && outcome.sessionExpired) {
            sessionExpired = true;
            break;
          }
          if (isObj && (outcome.transportError || outcome.stop)) {
            break;
          }
        }
      } catch {
        failed += 1;
        break;
      }
    }

    const liveItems = readOfflineQueue(storage, scopeKey);
    let remainingCount = liveItems.length;
    if (settledKeys.size > 0) {
      const next = liveItems.filter((item) => !settledKeys.has(item.idempotencyKey));
      writeQueue(next, storage, scopeKey);
      remainingCount = next.length;
    }

    const result = {sent, failed, remaining: remainingCount, versionChanged};
    if (sessionExpired) result.sessionExpired = true;
    return result;
  } finally {
    activeFlushes.delete(lockKey);
  }
}

export function flushOfflineQueue(sender, storage = defaultStorage(), scopeKey = null) {
  const lockKey = queueStorageKey(scopeKey);
  const existing = activeFlushes.get(lockKey);
  if (existing) return existing;

  const promise = Promise.resolve().then(() => runFlush(lockKey, sender, storage, scopeKey));
  activeFlushes.set(lockKey, promise);
  return promise;
}

async function runBatchFlush(lockKey, batchSender, storage, scopeKey) {
  try {
    const items = readOfflineQueue(storage, scopeKey).slice(0, MAX_QUEUE_ITEMS);
    if (items.length === 0) {
      return {sent: 0, failed: 0, remaining: 0, versionChanged: []};
    }

    const settledKeys = new Set();
    const versionChanged = [];
    let sent = 0;
    let failed = 0;
    let sessionExpired = false;

    try {
      const batchOutcome = await batchSender(items);
      const outcomes = Array.isArray(batchOutcome)
        ? batchOutcome
        : batchOutcome && typeof batchOutcome === 'object' && Array.isArray(batchOutcome.results)
          ? batchOutcome.results
          : null;

      if (outcomes) {
        const count = Math.min(items.length, outcomes.length);
        for (let i = 0; i < count; i++) {
          const item = items[i];
          const outcome = outcomes[i];
          if (outcome === true || (outcome && typeof outcome === 'object' && outcome.ok === true)) {
            sent += 1;
            settledKeys.add(item.idempotencyKey);
          } else if (outcome && typeof outcome === 'object' && outcome.versionChanged) {
            versionChanged.push(item);
            settledKeys.add(item.idempotencyKey);
          } else {
            failed += 1;
            const isObj = Boolean(outcome && typeof outcome === 'object');
            if (isObj && outcome.sessionExpired) {
              sessionExpired = true;
              break;
            }
            if (isObj && (outcome.transportError || outcome.stop)) {
              break;
            }
          }
        }
      } else {
        failed += 1;
        if (batchOutcome && typeof batchOutcome === 'object' && batchOutcome.sessionExpired) {
          sessionExpired = true;
        }
      }
    } catch {
      failed += 1;
    }

    const liveItems = readOfflineQueue(storage, scopeKey);
    let remainingCount = liveItems.length;
    if (settledKeys.size > 0) {
      const next = liveItems.filter((item) => !settledKeys.has(item.idempotencyKey));
      writeQueue(next, storage, scopeKey);
      remainingCount = next.length;
    }

    const result = {sent, failed, remaining: remainingCount, versionChanged};
    if (sessionExpired) result.sessionExpired = true;
    return result;
  } finally {
    activeFlushes.delete(lockKey);
  }
}

export function flushOfflineQueueBatch(batchSender, storage = defaultStorage(), scopeKey = null) {
  const lockKey = queueStorageKey(scopeKey);
  const existing = activeFlushes.get(lockKey);
  if (existing) return existing;

  const promise = Promise.resolve().then(() => runBatchFlush(lockKey, batchSender, storage, scopeKey));
  activeFlushes.set(lockKey, promise);
  return promise;
}
