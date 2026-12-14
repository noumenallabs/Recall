// Offline action queue (§4.11, D7): persists unsaved submissions locally per profile scope
// with idempotency-key deduplication and a 7-day expiry, replaying them in order after sign-in.

export const OFFLINE_QUEUE_KEY = 'recall.offlineQueue.v1';
export const OFFLINE_QUEUE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_QUEUE_ITEMS = 100;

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

export async function flushOfflineQueue(sender, storage = defaultStorage(), scopeKey = null) {
  const items = readOfflineQueue(storage, scopeKey);
  const remaining = [];
  const versionChanged = [];
  let sent = 0;
  let failed = 0;

  for (const item of items) {
    try {
      const outcome = await sender(item);
      if (outcome === true || (outcome && typeof outcome === 'object' && outcome.ok === true)) {
        sent += 1;
      } else if (outcome && typeof outcome === 'object' && outcome.versionChanged) {
        versionChanged.push(item);
      } else {
        failed += 1;
        remaining.push(item);
      }
    } catch {
      failed += 1;
      remaining.push(item);
    }
  }

  writeQueue(remaining, storage, scopeKey);
  return {sent, failed, remaining: remaining.length, versionChanged};
}
