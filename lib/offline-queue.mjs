// Offline action queue (§4.11, D7): persists unsaved submissions locally per profile scope
// with idempotency-key deduplication and a 7-day expiry, replaying them in order after sign-in.

export const OFFLINE_QUEUE_KEY = "recall.offlineQueue.v1";
export const OFFLINE_QUEUE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const GUEST_RENEWAL_COOKIE = "recall_guest_renewed";
export const OFFLINE_SYNC_RECEIPT_KEY = "recall.offlineSyncReceipt.v1";
export const OFFLINE_SYNC_RECEIPT_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_QUEUE_ITEMS = 100;
const MAX_SYNC_RECEIPT_ITEMS = 100;
const VALID_CONFIDENCES = new Set(["sure", "unsure", "guess"]);

function defaultStorage() {
  if (typeof window !== "undefined" && window.localStorage)
    return window.localStorage;
  return null;
}

export function queueStorageKey(scopeKey = null) {
  if (typeof scopeKey === "string" && scopeKey.trim()) {
    return `${OFFLINE_QUEUE_KEY}.${scopeKey.trim()}`;
  }
  return OFFLINE_QUEUE_KEY;
}

export function syncReceiptStorageKey(scopeKey = null) {
  if (typeof scopeKey === "string" && scopeKey.trim()) {
    return `${OFFLINE_SYNC_RECEIPT_KEY}.${scopeKey.trim()}`;
  }
  return OFFLINE_SYNC_RECEIPT_KEY;
}

function emptySyncReceipt() {
  return { syncedResults: [], versionChanged: [], updatedAt: null };
}

function sanitizeSyncedResult(entry, defaultSyncedAt) {
  if (!entry || typeof entry !== "object") return null;
  if (typeof entry.idempotencyKey !== "string" || !entry.idempotencyKey.trim())
    return null;
  if (typeof entry.itemId !== "string" || typeof entry.correct !== "boolean")
    return null;
  const syncedAt =
    typeof entry.syncedAt === "number" && Number.isFinite(entry.syncedAt)
      ? entry.syncedAt
      : defaultSyncedAt;
  return {
    idempotencyKey: entry.idempotencyKey.trim(),
    itemId: entry.itemId,
    title:
      typeof entry.title === "string" && entry.title.trim()
        ? entry.title
        : "Question",
    correct: entry.correct,
    confidence:
      typeof entry.confidence === "string" &&
      VALID_CONFIDENCES.has(entry.confidence)
        ? entry.confidence
        : null,
    dueOn: typeof entry.dueOn === "string" ? entry.dueOn : null,
    syncedAt,
  };
}

function sanitizeVersionNotice(entry, defaultSyncedAt) {
  if (!entry || typeof entry !== "object") return null;
  if (typeof entry.idempotencyKey !== "string" || !entry.idempotencyKey.trim())
    return null;
  const syncedAt =
    typeof entry.syncedAt === "number" && Number.isFinite(entry.syncedAt)
      ? entry.syncedAt
      : defaultSyncedAt;
  return {
    idempotencyKey: entry.idempotencyKey.trim(),
    itemId: typeof entry.itemId === "string" ? entry.itemId : "",
    title:
      typeof entry.title === "string" && entry.title.trim()
        ? entry.title
        : "Question",
    versionId: typeof entry.versionId === "string" ? entry.versionId : "",
    syncedAt,
  };
}

function deduplicateByIdempotencyKey(items) {
  const seen = new Set();
  const deduped = [];
  for (const item of items) {
    if (seen.has(item.idempotencyKey)) continue;
    seen.add(item.idempotencyKey);
    deduped.push(item);
  }
  return deduped;
}

function writeSyncReceipt(
  receipt,
  storage = defaultStorage(),
  scopeKey = null,
) {
  if (!storage) return;
  try {
    const key = syncReceiptStorageKey(scopeKey);
    if (
      receipt.syncedResults.length === 0 &&
      receipt.versionChanged.length === 0
    ) {
      storage.removeItem(key);
      return;
    }
    storage.setItem(
      key,
      JSON.stringify({
        syncedResults: receipt.syncedResults.slice(-MAX_SYNC_RECEIPT_ITEMS),
        versionChanged: receipt.versionChanged.slice(-MAX_SYNC_RECEIPT_ITEMS),
        updatedAt: receipt.updatedAt,
      }),
    );
  } catch {
    // Ignore storage quota or blocked storage errors gracefully.
  }
}

export function readOfflineSyncReceipt(
  storage = defaultStorage(),
  scopeKey = null,
  now = Date.now(),
) {
  if (!storage) return emptySyncReceipt();
  try {
    const key = syncReceiptStorageKey(scopeKey);
    const raw = storage.getItem(key);
    if (!raw) return emptySyncReceipt();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return emptySyncReceipt();

    const fallbackSyncedAt =
      typeof parsed.updatedAt === "number" && Number.isFinite(parsed.updatedAt)
        ? parsed.updatedAt
        : now;

    const rawResults = Array.isArray(parsed.syncedResults)
      ? parsed.syncedResults
      : [];
    const rawVersionChanged = Array.isArray(parsed.versionChanged)
      ? parsed.versionChanged
      : [];

    const validResults = deduplicateByIdempotencyKey(
      rawResults
        .map((entry) => sanitizeSyncedResult(entry, fallbackSyncedAt))
        .filter(
          (entry) =>
            entry && now - entry.syncedAt <= OFFLINE_SYNC_RECEIPT_TTL_MS,
        ),
    ).slice(-MAX_SYNC_RECEIPT_ITEMS);

    const validVersionChanged = deduplicateByIdempotencyKey(
      rawVersionChanged
        .map((entry) => sanitizeVersionNotice(entry, fallbackSyncedAt))
        .filter(
          (entry) =>
            entry && now - entry.syncedAt <= OFFLINE_SYNC_RECEIPT_TTL_MS,
        ),
    ).slice(-MAX_SYNC_RECEIPT_ITEMS);

    const changed =
      validResults.length !== rawResults.length ||
      validVersionChanged.length !== rawVersionChanged.length;
    if (validResults.length === 0 && validVersionChanged.length === 0) {
      if (raw) writeSyncReceipt(emptySyncReceipt(), storage, scopeKey);
      return emptySyncReceipt();
    }

    const receipt = {
      syncedResults: validResults,
      versionChanged: validVersionChanged,
      updatedAt:
        typeof parsed.updatedAt === "number" &&
        Number.isFinite(parsed.updatedAt)
          ? parsed.updatedAt
          : now,
    };
    if (changed) {
      writeSyncReceipt(receipt, storage, scopeKey);
    }
    return receipt;
  } catch {
    return emptySyncReceipt();
  }
}

export function appendOfflineSyncReceipt(
  { syncedResults = [], versionChanged = [] } = {},
  storage = defaultStorage(),
  scopeKey = null,
  now = Date.now(),
) {
  const existing = readOfflineSyncReceipt(storage, scopeKey, now);
  const incomingResults = (Array.isArray(syncedResults) ? syncedResults : [])
    .map((entry) => sanitizeSyncedResult(entry, now))
    .filter(Boolean);
  const incomingVersionChanged = (
    Array.isArray(versionChanged) ? versionChanged : []
  )
    .map((entry) => sanitizeVersionNotice(entry, now))
    .filter(Boolean);

  if (incomingResults.length === 0 && incomingVersionChanged.length === 0) {
    return existing;
  }

  const mergedResults = deduplicateByIdempotencyKey([
    ...existing.syncedResults,
    ...incomingResults,
  ]).slice(-MAX_SYNC_RECEIPT_ITEMS);

  const mergedVersionChanged = deduplicateByIdempotencyKey([
    ...existing.versionChanged,
    ...incomingVersionChanged,
  ]).slice(-MAX_SYNC_RECEIPT_ITEMS);

  const next = {
    syncedResults: mergedResults,
    versionChanged: mergedVersionChanged,
    updatedAt: now,
  };
  writeSyncReceipt(next, storage, scopeKey);
  return next;
}

export function clearOfflineSyncReceipt(
  storage = defaultStorage(),
  scopeKey = null,
) {
  if (!storage) return;
  try {
    storage.removeItem(syncReceiptStorageKey(scopeKey));
  } catch {
    // Ignore storage errors.
  }
}

export function getOfflineSyncReceiptCount(
  storage = defaultStorage(),
  scopeKey = null,
  now = Date.now(),
) {
  const receipt = readOfflineSyncReceipt(storage, scopeKey, now);
  return receipt.syncedResults.length + receipt.versionChanged.length;
}

export function readOfflineQueue(
  storage = defaultStorage(),
  scopeKey = null,
  now = Date.now(),
) {
  if (!storage) return [];
  try {
    const key = queueStorageKey(scopeKey);
    const raw = storage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter((x) => {
      if (!x || typeof x.idempotencyKey !== "string") return false;
      if (
        typeof x.queuedAt === "number" &&
        now - x.queuedAt > OFFLINE_QUEUE_TTL_MS
      )
        return false;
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
    storage.setItem(
      queueStorageKey(scopeKey),
      JSON.stringify(items.slice(-MAX_QUEUE_ITEMS)),
    );
    return true;
  } catch {
    // Ignore storage quota errors gracefully.
    return false;
  }
}

export function readGuestRenewalCookie(
  cookieString = typeof document !== "undefined" ? document.cookie : "",
) {
  if (typeof cookieString !== "string" || !cookieString) return null;
  const prefix = `${GUEST_RENEWAL_COOKIE}=`;
  for (const part of cookieString.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      const value = decodeURIComponent(trimmed.slice(prefix.length)).trim();
      return value || null;
    }
  }
  return null;
}

export function clearGuestRenewalCookie() {
  if (typeof document === "undefined") return;
  try {
    const secure =
      typeof window !== "undefined" && window.location?.protocol === "https:"
        ? "; Secure"
        : "";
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
  if (typeof previousProfile !== "string" || !previousProfile.trim())
    return false;
  if (typeof nextProfile !== "string" || !nextProfile.trim()) return false;
  if (previousProfile.trim() === nextProfile.trim()) return false;
  if (previousIsAnonymous !== true || nextIsAnonymous !== true) return false;
  if (
    typeof renewalToken !== "string" ||
    renewalToken.trim() !== nextProfile.trim()
  )
    return false;
  return true;
}

export function migrateOfflineQueue(
  fromScopeKey,
  toScopeKey,
  storage = defaultStorage(),
  now = Date.now(),
) {
  if (!storage) return [];
  if (typeof fromScopeKey !== "string" || !fromScopeKey.trim()) return [];
  if (typeof toScopeKey !== "string" || !toScopeKey.trim()) return [];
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

export function enqueueOfflineAction(
  action,
  storage = defaultStorage(),
  scopeKey = null,
) {
  if (
    !action ||
    typeof action.idempotencyKey !== "string" ||
    !action.idempotencyKey.trim()
  ) {
    throw new Error("idempotencyKey is required");
  }
  const current = readOfflineQueue(storage, scopeKey);
  if (current.some((item) => item.idempotencyKey === action.idempotencyKey)) {
    return current;
  }
  const incomingItemId =
    action.type === "answer" &&
    action.payload &&
    typeof action.payload === "object" &&
    typeof action.payload.itemId === "string" &&
    action.payload.itemId.trim()
      ? action.payload.itemId
      : null;
  if (
    incomingItemId !== null &&
    current.some(
      (item) =>
        item.type === "answer" &&
        item.payload &&
        typeof item.payload === "object" &&
        item.payload.itemId === incomingItemId,
    )
  ) {
    return current;
  }
  const next = [
    ...current,
    { ...action, queuedAt: action.queuedAt ?? Date.now() },
  ].slice(-MAX_QUEUE_ITEMS);
  writeQueue(next, storage, scopeKey);
  return next;
}

export function removeOfflineAction(
  idempotencyKey,
  storage = defaultStorage(),
  scopeKey = null,
) {
  const next = readOfflineQueue(storage, scopeKey).filter(
    (item) => item.idempotencyKey !== idempotencyKey,
  );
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

export function getOfflineQueueCount(
  storage = defaultStorage(),
  scopeKey = null,
) {
  return readOfflineQueue(storage, scopeKey).length;
}

const activeFlushes = new Map();

function newFlushState() {
  return {
    settledKeys: new Set(),
    versionChanged: [],
    syncedSummaries: [],
    versionChangedNotices: [],
    sent: 0,
    failed: 0,
    sessionExpired: false,
  };
}

/** Records one item's outcome. Returns false when the flush must stop and keep the rest queued. */
function recordOutcome(state, item, outcome) {
  const o = outcome && typeof outcome === "object" ? outcome : null;
  if (outcome === true || o?.ok === true) {
    state.sent += 1;
    state.settledKeys.add(item.idempotencyKey);
    if (o?.summary && typeof o.summary === "object") {
      state.syncedSummaries.push({
        ...o.summary,
        idempotencyKey: o.summary.idempotencyKey || item.idempotencyKey,
      });
    }
    return true;
  }
  if (o?.versionChanged) {
    state.versionChanged.push(item);
    state.settledKeys.add(item.idempotencyKey);
    const p =
      item.payload && typeof item.payload === "object" ? item.payload : item;
    state.versionChangedNotices.push({
      idempotencyKey: item.idempotencyKey,
      itemId: typeof p.itemId === "string" ? p.itemId : "",
      title: typeof p.title === "string" && p.title ? p.title : "Question",
      versionId: typeof p.versionId === "string" ? p.versionId : "",
    });
    return true;
  }
  state.failed += 1;
  if (o?.sessionExpired) state.sessionExpired = true;
  return !(o?.sessionExpired || o?.transportError || o?.stop);
}

/** Writes the sync receipt first, then removes settled items by id so mid-flush enqueues survive. */
function finishFlush(state, storage, scopeKey) {
  if (
    state.syncedSummaries.length > 0 ||
    state.versionChangedNotices.length > 0
  ) {
    appendOfflineSyncReceipt(
      {
        syncedResults: state.syncedSummaries,
        versionChanged: state.versionChangedNotices,
      },
      storage,
      scopeKey,
    );
  }
  let live = readOfflineQueue(storage, scopeKey);
  if (state.settledKeys.size > 0) {
    live = live.filter((item) => !state.settledKeys.has(item.idempotencyKey));
    writeQueue(live, storage, scopeKey);
  }
  const result = {
    sent: state.sent,
    failed: state.failed,
    remaining: live.length,
    versionChanged: state.versionChanged,
  };
  if (state.sessionExpired) result.sessionExpired = true;
  return result;
}

async function runFlush(lockKey, sender, storage, scopeKey) {
  try {
    const state = newFlushState();
    for (const item of readOfflineQueue(storage, scopeKey)) {
      let outcome;
      try {
        outcome = await sender(item);
      } catch {
        outcome = { ok: false, transportError: true };
      }
      if (!recordOutcome(state, item, outcome)) break;
    }
    return finishFlush(state, storage, scopeKey);
  } finally {
    activeFlushes.delete(lockKey);
  }
}

export function flushOfflineQueue(
  sender,
  storage = defaultStorage(),
  scopeKey = null,
) {
  const lockKey = queueStorageKey(scopeKey);
  const existing = activeFlushes.get(lockKey);
  if (existing) return existing;

  const promise = Promise.resolve().then(() =>
    runFlush(lockKey, sender, storage, scopeKey),
  );
  activeFlushes.set(lockKey, promise);
  return promise;
}

async function runBatchFlush(lockKey, batchSender, storage, scopeKey) {
  try {
    const items = readOfflineQueue(storage, scopeKey).slice(0, MAX_QUEUE_ITEMS);
    const state = newFlushState();
    if (items.length === 0) return finishFlush(state, storage, scopeKey);

    let batchOutcome;
    try {
      batchOutcome = await batchSender(items);
    } catch {
      batchOutcome = { ok: false, transportError: true };
    }
    const outcomes = Array.isArray(batchOutcome)
      ? batchOutcome
      : batchOutcome?.results;
    if (Array.isArray(outcomes)) {
      const count = Math.min(items.length, outcomes.length);
      for (let i = 0; i < count; i++) {
        if (!recordOutcome(state, items[i], outcomes[i])) break;
      }
    } else {
      state.failed += 1;
      if (batchOutcome?.sessionExpired) state.sessionExpired = true;
    }
    return finishFlush(state, storage, scopeKey);
  } finally {
    activeFlushes.delete(lockKey);
  }
}

export function flushOfflineQueueBatch(
  batchSender,
  storage = defaultStorage(),
  scopeKey = null,
) {
  const lockKey = queueStorageKey(scopeKey);
  const existing = activeFlushes.get(lockKey);
  if (existing) return existing;

  const promise = Promise.resolve().then(() =>
    runBatchFlush(lockKey, batchSender, storage, scopeKey),
  );
  activeFlushes.set(lockKey, promise);
  return promise;
}
