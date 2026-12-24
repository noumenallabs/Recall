// Offline action queue (§4.11, D7): persists unsaved submissions locally per profile scope
// with idempotency-key deduplication and a 7-day expiry, replaying them in order after sign-in.

export const OFFLINE_QUEUE_KEY = 'recall.offlineQueue.v1';
export const OFFLINE_QUEUE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const GUEST_RENEWAL_COOKIE = 'recall_guest_renewed';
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
  if (!storage) return false;
  try {
    storage.setItem(queueStorageKey(scopeKey), JSON.stringify(items.slice(-MAX_QUEUE_ITEMS)));
    return true;
  } catch {
    // Ignore storage quota errors gracefully.
    return false;
  }
}

export function readGuestRenewalCookie(cookieString = typeof document !== 'undefined' ? document.cookie : '') {
  if (typeof cookieString !== 'string' || !cookieString) return null;
  const prefix = `${GUEST_RENEWAL_COOKIE}=`;
  for (const part of cookieString.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      const value = decodeURIComponent(trimmed.slice(prefix.length)).trim();
      return value || null;
    }
  }
  return null;
}

export function clearGuestRenewalCookie() {
  if (typeof document === 'undefined') return;
  try {
    const secure = typeof window !== 'undefined' && window.location?.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${GUEST_RENEWAL_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
  } catch {
    // Ignore cookie access errors.
  }
}

export function shouldMigrateGuestQueue({
  previousProfile,
  nextProfile,
  previousIsAnonymous,
  nextIsAnonymous,
  renewalToken,
}) {
  if (typeof previousProfile !== 'string' || !previousProfile.trim()) return false;
  if (typeof nextProfile !== 'string' || !nextProfile.trim()) return false;
  if (previousProfile.trim() === nextProfile.trim()) return false;
  if (previousIsAnonymous !== true || nextIsAnonymous !== true) return false;
  if (typeof renewalToken !== 'string' || renewalToken.trim() !== nextProfile.trim()) return false;
  return true;
}

export function migrateOfflineQueue(fromScopeKey, toScopeKey, storage = defaultStorage(), now = Date.now()) {
  if (!storage) return [];
  if (typeof fromScopeKey !== 'string' || !fromScopeKey.trim()) return [];
  if (typeof toScopeKey !== 'string' || !toScopeKey.trim()) return [];
  const fromKey = queueStorageKey(fromScopeKey);
  const toKey = queueStorageKey(toScopeKey);
  if (fromKey === toKey) return readOfflineQueue(storage, toScopeKey, now);

  const sourceItems = readOfflineQueue(storage, fromScopeKey, now);
  const targetItems = readOfflineQueue(storage, toScopeKey, now);
  if (sourceItems.length === 0) {
    clearOfflineQueue(storage, fromScopeKey);
    return targetItems;
  }

  const seen = new Set();
  const merged = [];
  for (const item of [...sourceItems, ...targetItems]) {
    if (seen.has(item.idempotencyKey)) continue;
    seen.add(item.idempotencyKey);
    merged.push(item);
  }
  const finalItems = merged.slice(-MAX_QUEUE_ITEMS);
  if (writeQueue(finalItems, storage, toScopeKey)) {
    clearOfflineQueue(storage, fromScopeKey);
  }
  return finalItems;
}

export function enqueueOfflineAction(action, storage = defaultStorage(), scopeKey = null) {
  if (!action || typeof action.idempotencyKey !== 'string' || !action.idempotencyKey.trim()) {
    throw new Error('idempotencyKey is required');
  }
  const current = readOfflineQueue(storage, scopeKey);
  if (current.some((item) => item.idempotencyKey === action.idempotencyKey)) {
    return current;
  }
  const incomingItemId =
    action.type === 'answer' &&
    action.payload &&
    typeof action.payload === 'object' &&
    typeof action.payload.itemId === 'string' &&
    action.payload.itemId.trim()
      ? action.payload.itemId
      : null;
  if (
    incomingItemId !== null &&
    current.some(
      (item) =>
        item.type === 'answer' &&
        item.payload &&
        typeof item.payload === 'object' &&
        item.payload.itemId === incomingItemId,
    )
  ) {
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
