// Offline action queue (A16): persists failed submissions locally with idempotency-key deduplication
// and replays them when connectivity returns. Uses injectable storage so it is unit-testable in Node.

export const OFFLINE_QUEUE_KEY = 'recall.offlineQueue.v1';
const MAX_QUEUE_ITEMS = 100;

function defaultStorage() {
  if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  return null;
}

export function readOfflineQueue(storage = defaultStorage()) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => x && typeof x.idempotencyKey === 'string') : [];
  } catch {
    return [];
  }
}

function writeQueue(items, storage = defaultStorage()) {
  if (!storage) return;
  try {
    storage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items.slice(-MAX_QUEUE_ITEMS)));
  } catch {
    // Ignore storage quota errors gracefully.
  }
}

export function enqueueOfflineAction(action, storage = defaultStorage()) {
  if (!action || typeof action.idempotencyKey !== 'string' || !action.idempotencyKey.trim()) {
    throw new Error('idempotencyKey is required');
  }
  const current = readOfflineQueue(storage);
  if (current.some((item) => item.idempotencyKey === action.idempotencyKey)) {
    return current;
  }
  const next = [...current, {...action, queuedAt: action.queuedAt ?? Date.now()}].slice(-MAX_QUEUE_ITEMS);
  writeQueue(next, storage);
  return next;
}

export function removeOfflineAction(idempotencyKey, storage = defaultStorage()) {
  const next = readOfflineQueue(storage).filter((item) => item.idempotencyKey !== idempotencyKey);
  writeQueue(next, storage);
  return next;
}

export function getOfflineQueueCount(storage = defaultStorage()) {
  return readOfflineQueue(storage).length;
}

export async function flushOfflineQueue(sender, storage = defaultStorage()) {
  const items = readOfflineQueue(storage);
  const remaining = [];
  let sent = 0;
  let failed = 0;

  for (const item of items) {
    try {
      const ok = await sender(item);
      if (ok) {
        sent += 1;
      } else {
        failed += 1;
        remaining.push(item);
      }
    } catch {
      failed += 1;
      remaining.push(item);
    }
  }

  writeQueue(remaining, storage);
  return {sent, failed, remaining: remaining.length};
}
