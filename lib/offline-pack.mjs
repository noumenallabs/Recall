// Profile-scoped IndexedDB cache for Today's paper (offline daily pack).
// Stores ONLY pre-answer question fields (stems, options, itemIds, versionIds) —
// never answer keys or grading rationales — with a 7-day TTL matching OFFLINE_QUEUE_TTL_MS.

import {OFFLINE_QUEUE_TTL_MS} from './offline-queue.mjs';

const OFFLINE_PACK_DB_NAME = 'recall-offline-v1';
const OFFLINE_PACK_STORE_NAME = 'dailyPacks';
const OFFLINE_PACK_META_KEY = 'recall.offlinePackMeta.v1';
export const OFFLINE_STATE_EVENT = 'recall:offline-state';
export const OFFLINE_PACK_TTL_MS = OFFLINE_QUEUE_TTL_MS;

function defaultStorage() {
  if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  return null;
}

function defaultIndexedDB() {
  if (typeof indexedDB !== 'undefined') return indexedDB;
  return null;
}

function normalizeScopeKey(scopeKey = null) {
  if (typeof scopeKey === 'string' && scopeKey.trim()) return scopeKey.trim();
  return 'default';
}

function packMetaStorageKey(scopeKey = null) {
  const scope = normalizeScopeKey(scopeKey);
  return scope === 'default' ? OFFLINE_PACK_META_KEY : `${OFFLINE_PACK_META_KEY}.${scope}`;
}

export function notifyOfflineStateChange() {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new Event(OFFLINE_STATE_EVENT));
    } catch {
      // Ignore event dispatch errors in non-DOM test environments.
    }
  }
}

/**
 * Strictly whitelists pre-answer fields so answer keys and grading rationales
 * can never be written to IndexedDB or any offline store.
 */
export function sanitizePackItem(item) {
  if (!item || typeof item !== 'object') return null;
  if (typeof item.itemId !== 'string' || typeof item.versionId !== 'string' || typeof item.stem !== 'string') {
    return null;
  }
  const rawOptions = Array.isArray(item.options) ? item.options : [];
  const options = rawOptions
    .map((opt) => (typeof opt === 'string' ? opt : opt && typeof opt.text === 'string' ? opt.text : null))
    .filter((text) => typeof text === 'string');
  if (options.length === 0) return null;

  return {
    itemId: item.itemId,
    versionId: item.versionId,
    conceptId: typeof item.conceptId === 'string' ? item.conceptId : '',
    title: typeof item.title === 'string' ? item.title : '',
    subject: typeof item.subject === 'string' ? item.subject : null,
    stem: item.stem,
    options,
    selectionKind: item.selectionKind === 'multiple' ? 'multiple' : 'single',
    reviewBasis: item.reviewBasis === 'ai' || item.reviewBasis === 'clinician' ? item.reviewBasis : null,
    reviewedAt: typeof item.reviewedAt === 'string' ? item.reviewedAt : null,
  };
}

function openPackDb(idb = defaultIndexedDB()) {
  if (!idb) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    try {
      const req = idb.open(OFFLINE_PACK_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(OFFLINE_PACK_STORE_NAME)) {
          db.createObjectStore(OFFLINE_PACK_STORE_NAME, {keyPath: 'scopeKey'});
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Could not open offline pack database.'));
    } catch (error) {
      reject(error);
    }
  });
}

function writeMeta(scopeKey, meta, storage = defaultStorage()) {
  if (!storage) return;
  try {
    const key = packMetaStorageKey(scopeKey);
    if (meta === null) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors gracefully.
  }
}

function clearStaleMeta(scopeKey, storage = defaultStorage()) {
  if (!storage) return;
  try {
    const key = packMetaStorageKey(scopeKey);
    if (storage.getItem(key) != null) {
      storage.removeItem(key);
      notifyOfflineStateChange();
    }
  } catch {
    // Ignore storage errors gracefully.
  }
}

export function readOfflinePackMeta(storage = defaultStorage(), scopeKey = null, now = Date.now()) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(packMetaStorageKey(scopeKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.cachedAt !== 'number' || typeof parsed.count !== 'number') return null;
    if (now - parsed.cachedAt > OFFLINE_PACK_TTL_MS) {
      writeMeta(scopeKey, null, storage);
      return null;
    }
    return {
      count: parsed.count,
      cachedAt: parsed.cachedAt,
      answeredBefore: typeof parsed.answeredBefore === 'number' ? parsed.answeredBefore : 0,
    };
  } catch {
    return null;
  }
}

export async function saveOfflineDailyPack(
  {items, answeredBefore = 0, cachedAt = Date.now()},
  {scopeKey = null, idb = defaultIndexedDB(), storage = defaultStorage()} = {},
) {
  const scope = normalizeScopeKey(scopeKey);
  const sanitized = (Array.isArray(items) ? items : []).map(sanitizePackItem).filter(Boolean);
  if (sanitized.length === 0) {
    await clearOfflineDailyPack({scopeKey: scope, idb, storage});
    return null;
  }

  const record = {
    scopeKey: scope,
    cachedAt,
    answeredBefore: Number.isFinite(answeredBefore) && answeredBefore >= 0 ? answeredBefore : 0,
    items: sanitized,
  };

  const db = await openPackDb(idb).catch(() => null);
  if (!db) {
    writeMeta(scope, null, storage);
    notifyOfflineStateChange();
    return null;
  }

  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(OFFLINE_PACK_STORE_NAME, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to write offline daily pack.'));
      tx.onabort = () => reject(tx.error ?? new Error('Offline daily pack write aborted.'));
      tx.objectStore(OFFLINE_PACK_STORE_NAME).put(record);
    });
  } catch {
    writeMeta(scope, null, storage);
    notifyOfflineStateChange();
    return null;
  } finally {
    db.close();
  }

  writeMeta(scope, {count: sanitized.length, cachedAt, answeredBefore: record.answeredBefore}, storage);
  notifyOfflineStateChange();
  return record;
}

export async function readOfflineDailyPack({
  scopeKey = null,
  idb = defaultIndexedDB(),
  storage = defaultStorage(),
  now = Date.now(),
} = {}) {
  const scope = normalizeScopeKey(scopeKey);
  const db = await openPackDb(idb).catch(() => null);
  if (!db) {
    clearStaleMeta(scope, storage);
    return null;
  }

  let record = null;
  try {
    record = await new Promise((resolve, reject) => {
      const tx = db.transaction(OFFLINE_PACK_STORE_NAME, 'readonly');
      const req = tx.objectStore(OFFLINE_PACK_STORE_NAME).get(scope);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error ?? new Error('Failed to read offline daily pack.'));
    });
  } catch {
    record = null;
  } finally {
    db.close();
  }

  if (!record || typeof record.cachedAt !== 'number' || !Array.isArray(record.items)) {
    clearStaleMeta(scope, storage);
    return null;
  }
  if (now - record.cachedAt > OFFLINE_PACK_TTL_MS) {
    await clearOfflineDailyPack({scopeKey: scope, idb, storage});
    return null;
  }
  const items = record.items.map(sanitizePackItem).filter(Boolean);
  if (items.length === 0) {
    await clearOfflineDailyPack({scopeKey: scope, idb, storage});
    return null;
  }
  return {
    scopeKey: scope,
    cachedAt: record.cachedAt,
    answeredBefore: typeof record.answeredBefore === 'number' ? record.answeredBefore : 0,
    items,
  };
}

const pendingScopeOps = new Map();

function enqueueScopeOp(scope, op) {
  const prev = pendingScopeOps.get(scope) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(op);
  pendingScopeOps.set(scope, next);
  next.finally(() => {
    if (pendingScopeOps.get(scope) === next) {
      pendingScopeOps.delete(scope);
    }
  });
  return next;
}

export async function pruneOfflineDailyPackItem(
  itemId,
  {
    answered = false,
    scopeKey = null,
    idb = defaultIndexedDB(),
    storage = defaultStorage(),
    now = Date.now(),
  } = {},
) {
  if (typeof itemId !== 'string' || !itemId) return null;
  const scope = normalizeScopeKey(scopeKey);
  return enqueueScopeOp(scope, async () => {
    const pack = await readOfflineDailyPack({scopeKey: scope, idb, storage, now});
    if (!pack) return null;
    const remaining = pack.items.filter((item) => item.itemId !== itemId);
    if (remaining.length === pack.items.length) return pack;
    if (remaining.length === 0) {
      await clearOfflineDailyPack({scopeKey: scope, idb, storage});
      return null;
    }
    const nextAnsweredBefore = answered ? pack.answeredBefore + 1 : pack.answeredBefore;
    return saveOfflineDailyPack(
      {items: remaining, answeredBefore: nextAnsweredBefore, cachedAt: pack.cachedAt},
      {scopeKey: scope, idb, storage},
    );
  });
}

export async function clearOfflineDailyPack({
  scopeKey = null,
  idb = defaultIndexedDB(),
  storage = defaultStorage(),
} = {}) {
  const scope = normalizeScopeKey(scopeKey);
  writeMeta(scope, null, storage);
  const db = await openPackDb(idb).catch(() => null);
  if (db) {
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(OFFLINE_PACK_STORE_NAME, 'readwrite');
        tx.objectStore(OFFLINE_PACK_STORE_NAME).delete(scope);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to clear offline daily pack.'));
      });
    } catch {
      // Ignore delete errors.
    } finally {
      db.close();
    }
  }
  notifyOfflineStateChange();
}

export async function purgeAllOfflineDailyPacks({
  idb = defaultIndexedDB(),
  storage = defaultStorage(),
} = {}) {
  if (storage) {
    try {
      const keys = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k && k.startsWith(OFFLINE_PACK_META_KEY)) keys.push(k);
      }
      for (const k of keys) storage.removeItem(k);
    } catch {
      // Ignore storage errors.
    }
  }
  const db = await openPackDb(idb).catch(() => null);
  if (db) {
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(OFFLINE_PACK_STORE_NAME, 'readwrite');
        tx.objectStore(OFFLINE_PACK_STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to purge offline daily packs.'));
      });
    } catch {
      // Ignore clear errors.
    } finally {
      db.close();
    }
  }
  notifyOfflineStateChange();
}
