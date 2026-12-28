import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  OFFLINE_PACK_TTL_MS,
  OFFLINE_STATE_EVENT,
  clearOfflineDailyPack,
  pruneOfflineDailyPackItem,
  purgeAllOfflineDailyPacks,
  readOfflineDailyPack,
  readOfflinePackMeta,
  sanitizePackItem,
  saveOfflineDailyPack,
} from '../lib/offline-pack.mjs';
import {OFFLINE_QUEUE_TTL_MS} from '../lib/offline-queue.mjs';

function memoryStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key: (i) => Array.from(map.keys())[i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      map.set(k, String(v));
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

function memoryIndexedDB() {
  const stores = new Map();
  return {
    open() {
      const req = {};
      const db = {
        objectStoreNames: {
          contains: (name) => stores.has(name),
        },
        createObjectStore: (name) => {
          if (!stores.has(name)) stores.set(name, new Map());
          return {};
        },
        transaction: (name) => {
          if (!stores.has(name)) stores.set(name, new Map());
          const store = stores.get(name);
          const tx = {
            oncomplete: null,
            onerror: null,
            objectStore: () => ({
              put: (value) => {
                store.set(value.scopeKey, structuredClone(value));
                queueMicrotask(() => tx.oncomplete?.());
              },
              get: (key) => {
                const getReq = {result: undefined, onsuccess: null, onerror: null};
                queueMicrotask(() => {
                  getReq.result = store.has(key) ? structuredClone(store.get(key)) : undefined;
                  getReq.onsuccess?.();
                });
                return getReq;
              },
              delete: (key) => {
                store.delete(key);
                queueMicrotask(() => tx.oncomplete?.());
              },
              clear: () => {
                store.clear();
                queueMicrotask(() => tx.oncomplete?.());
              },
            }),
          };
          return tx;
        },
        close: () => {},
      };
      queueMicrotask(() => {
        req.result = db;
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
}

test('sanitizePackItem strips answer keys and grading rationales while preserving study fields', () => {
  const cleaned = sanitizePackItem({
    itemId: 'item-1',
    versionId: 'ver-1',
    conceptId: 'MED-1',
    title: 'Mitral stenosis',
    subject: 'Medicine',
    stem: 'A 28-year-old presents with opening snap and mid-diastolic murmur.',
    options: [
      {text: 'Mitral stenosis', rationale: 'Correct because...'},
      {text: 'Aortic stenosis', rationale: 'Wrong because...'},
    ],
    selectionKind: 'single',
    reviewBasis: 'clinician',
    reviewedAt: '2026-12-01T00:00:00Z',
    answerIndex: 0,
    answerIndices: [0],
    rationale: 'Top-level rationale',
    sources: [{label: 'Harrison', url: 'https://example.com'}],
  });

  assert.deepEqual(cleaned, {
    itemId: 'item-1',
    versionId: 'ver-1',
    conceptId: 'MED-1',
    title: 'Mitral stenosis',
    subject: 'Medicine',
    stem: 'A 28-year-old presents with opening snap and mid-diastolic murmur.',
    options: ['Mitral stenosis', 'Aortic stenosis'],
    selectionKind: 'single',
    reviewBasis: 'clinician',
    reviewedAt: '2026-12-01T00:00:00Z',
  });
  assert.equal('answerIndex' in cleaned, false);
  assert.equal('answerIndices' in cleaned, false);
  assert.equal('rationale' in cleaned, false);
});

test('offline daily pack is profile-scoped, expires after 7 days, and purges on sign-out', async () => {
  assert.equal(OFFLINE_PACK_TTL_MS, OFFLINE_QUEUE_TTL_MS);
  const idb = memoryIndexedDB();
  const storage = memoryStorage();
  const now = 1_700_000_000_000;

  const sampleItems = [
    {
      itemId: '00000000-0000-4000-8000-000000000001',
      versionId: '11111111-0000-4000-8000-000000000001',
      conceptId: 'MED-1',
      title: 'Concept 1',
      subject: 'Medicine',
      stem: 'Question 1 stem',
      options: ['A', 'B', 'C', 'D'],
      selectionKind: 'single',
      reviewBasis: 'ai',
      reviewedAt: null,
      answerIndex: 1, // must be stripped
    },
  ];

  await saveOfflineDailyPack(
    {items: sampleItems, answeredBefore: 2, cachedAt: now},
    {scopeKey: 'profile-a', idb, storage},
  );

  // Profile A can read its pack; Profile B cannot.
  const packA = await readOfflineDailyPack({scopeKey: 'profile-a', idb, storage, now: now + 1000});
  assert.equal(packA?.items.length, 1);
  assert.equal(packA?.answeredBefore, 2);
  assert.equal('answerIndex' in packA.items[0], false);
  assert.deepEqual(readOfflinePackMeta(storage, 'profile-a', now + 1000), {
    count: 1,
    cachedAt: now,
    answeredBefore: 2,
  });

  const packB = await readOfflineDailyPack({scopeKey: 'profile-b', idb, storage, now: now + 1000});
  assert.equal(packB, null);
  assert.equal(readOfflinePackMeta(storage, 'profile-b', now + 1000), null);

  // Expired after 7 days.
  const expired = await readOfflineDailyPack({
    scopeKey: 'profile-a',
    idb,
    storage,
    now: now + OFFLINE_PACK_TTL_MS + 1,
  });
  assert.equal(expired, null);
  assert.equal(readOfflinePackMeta(storage, 'profile-a', now + OFFLINE_PACK_TTL_MS + 1), null);

  // Save two profiles and purge all on sign-out.
  await saveOfflineDailyPack({items: sampleItems, cachedAt: now}, {scopeKey: 'profile-a', idb, storage});
  await saveOfflineDailyPack({items: sampleItems, cachedAt: now}, {scopeKey: 'profile-b', idb, storage});
  await clearOfflineDailyPack({scopeKey: 'profile-b', idb, storage});
  assert.equal(await readOfflineDailyPack({scopeKey: 'profile-b', idb, storage, now}), null);
  assert.ok(await readOfflineDailyPack({scopeKey: 'profile-a', idb, storage, now}));

  await purgeAllOfflineDailyPacks({idb, storage});
  assert.equal(await readOfflineDailyPack({scopeKey: 'profile-a', idb, storage, now}), null);
  assert.equal(readOfflinePackMeta(storage, 'profile-a', now), null);
});

test('pruneOfflineDailyPackItem removes target itemId, updates metadata and answeredBefore, dispatches OFFLINE_STATE_EVENT, and clears when empty', async () => {
  const idb = memoryIndexedDB();
  const storage = memoryStorage();
  const now = 1_700_000_000_000;
  const makeItem = (n) => ({
    itemId: `00000000-0000-4000-8000-00000000000${n}`,
    versionId: `11111111-0000-4000-8000-00000000000${n}`,
    conceptId: `MED-${n}`,
    title: `Concept ${n}`,
    subject: 'Medicine',
    stem: `Question ${n} stem`,
    options: ['A', 'B', 'C', 'D'],
    selectionKind: 'single',
    reviewBasis: 'ai',
    reviewedAt: null,
  });

  const events = [];
  const prevWindow = globalThis.window;
  globalThis.window = {
    dispatchEvent(event) {
      events.push(event.type);
      return true;
    },
  };

  try {
    await saveOfflineDailyPack(
      {items: [makeItem(1), makeItem(2), makeItem(3)], answeredBefore: 1, cachedAt: now},
      {scopeKey: 'profile-prune', idb, storage},
    );
    assert.equal(events.filter((e) => e === OFFLINE_STATE_EVENT).length, 1);

    // Pruning an answered question removes it and increments answeredBefore.
    const afterAnswered = await pruneOfflineDailyPackItem(makeItem(1).itemId, {
      answered: true,
      scopeKey: 'profile-prune',
      idb,
      storage,
      now: now + 1000,
    });
    assert.deepEqual(afterAnswered?.items.map((x) => x.itemId), [makeItem(2).itemId, makeItem(3).itemId]);
    assert.equal(afterAnswered?.answeredBefore, 2);
    assert.equal(afterAnswered?.cachedAt, now);
    assert.deepEqual(readOfflinePackMeta(storage, 'profile-prune', now + 1000), {
      count: 2,
      cachedAt: now,
      answeredBefore: 2,
    });
    assert.equal(events.filter((e) => e === OFFLINE_STATE_EVENT).length, 2);

    // Pruning a buried/suspended question removes it without incrementing answeredBefore.
    const afterBury = await pruneOfflineDailyPackItem(makeItem(2).itemId, {
      answered: false,
      scopeKey: 'profile-prune',
      idb,
      storage,
      now: now + 2000,
    });
    assert.deepEqual(afterBury?.items.map((x) => x.itemId), [makeItem(3).itemId]);
    assert.equal(afterBury?.answeredBefore, 2);
    assert.deepEqual(readOfflinePackMeta(storage, 'profile-prune', now + 2000), {
      count: 1,
      cachedAt: now,
      answeredBefore: 2,
    });
    assert.equal(events.filter((e) => e === OFFLINE_STATE_EVENT).length, 3);

    // Pruning an absent itemId is a no-op and does not increment answeredBefore or emit events.
    const afterMissing = await pruneOfflineDailyPackItem('missing-item-id', {
      answered: true,
      scopeKey: 'profile-prune',
      idb,
      storage,
      now: now + 3000,
    });
    assert.equal(afterMissing?.items.length, 1);
    assert.equal(afterMissing?.answeredBefore, 2);
    assert.equal(events.filter((e) => e === OFFLINE_STATE_EVENT).length, 3);

    // Pruning the last remaining item deletes the IndexedDB record and metadata.
    const afterLast = await pruneOfflineDailyPackItem(makeItem(3).itemId, {
      answered: true,
      scopeKey: 'profile-prune',
      idb,
      storage,
      now: now + 4000,
    });
    assert.equal(afterLast, null);
    assert.equal(await readOfflineDailyPack({scopeKey: 'profile-prune', idb, storage, now: now + 4000}), null);
    assert.equal(readOfflinePackMeta(storage, 'profile-prune', now + 4000), null);
    assert.equal(events.filter((e) => e === OFFLINE_STATE_EVENT).length, 4);

    // Concurrent prunes on the same scope serialize cleanly without clobbering each other.
    await saveOfflineDailyPack(
      {items: [makeItem(1), makeItem(2), makeItem(3)], answeredBefore: 0, cachedAt: now},
      {scopeKey: 'profile-race', idb, storage},
    );
    await Promise.all([
      pruneOfflineDailyPackItem(makeItem(1).itemId, {answered: true, scopeKey: 'profile-race', idb, storage, now}),
      pruneOfflineDailyPackItem(makeItem(2).itemId, {answered: false, scopeKey: 'profile-race', idb, storage, now}),
    ]);
    const remaining = await readOfflineDailyPack({scopeKey: 'profile-race', idb, storage, now});
    assert.deepEqual(remaining?.items.map((x) => x.itemId), [makeItem(3).itemId]);
    assert.equal(remaining?.answeredBefore, 1);
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});

test('daily pack pruning and clearing are wired across QuizFlow, usePracticeSession, practice page, OfflinePracticeShell, and SettingsForm', () => {
  const quizFlow = readFileSync(new URL('../components/student/QuizFlow.tsx', import.meta.url), 'utf8');
  assert.match(quizFlow, /isDailyPackSession\s*=\s*!preview\s*&&\s*mode === 'daily'\s*&&\s*!extra\s*&&\s*!title\s*&&\s*!pagedRun/);
  assert.match(quizFlow, /pruneOfflineDailyPackItem\(leavingItem\.itemId,\s*\{answered:\s*false/);
  assert.match(quizFlow, /pruneOfflineDailyPackItem\(leavingItem\.itemId,\s*\{answered:\s*true/);
  assert.match(quizFlow, /clearOfflineDailyPack\(\{scopeKey:\s*scope\}\)/);
  assert.match(quizFlow, /pruneDailyPackOnQueue:\s*isDailyPackSession/);

  const sessionHook = readFileSync(new URL('../components/student/usePracticeSession.ts', import.meta.url), 'utf8');
  assert.match(sessionHook, /if \(pruneDailyPackOnQueue\)\s*\{\s*void pruneOfflineDailyPackItem\(payload\.itemId,\s*\{answered:\s*true,\s*scopeKey:\s*scope\}\);/);

  const practicePage = readFileSync(new URL('../app/(student)/practice/page.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(practicePage, /^['"]use client['"]/m, 'practice/page.tsx must remain a Server Component');
  assert.match(practicePage, /<ClearOfflineDailyPack \/>/);
  assert.match(practicePage, /\{!extra \? <ClearOfflineDailyPack \/> : null\}/);

  const offlineShell = readFileSync(new URL('../components/student/OfflinePracticeShell.tsx', import.meta.url), 'utf8');
  assert.match(offlineShell, /readOfflineQueue\(window\.localStorage,\s*scope\)/);
  assert.match(offlineShell, /loaded\.items\.filter\(\(item\)\s*=>\s*!queuedItemIds\.has\(item\.itemId\)\)/);

  const settingsForm = readFileSync(new URL('../components/student/SettingsForm.tsx', import.meta.url), 'utf8');
  assert.match(settingsForm, /handleExam[\s\S]*?savePrefs\(\{\.\.\.prev,\s*exam:\s*nextExam\},\s*prev\)\.then\([\s\S]*?clearOfflineDailyPack\(/);
});

test('service worker keeps API/auth routes network-only and serves offline practice shell', () => {
  const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  for (const prefix of ['/api/', '/start', '/sign-in', '/settings/export']) {
    assert.ok(sw.includes(`'${prefix}'`), `sw.js must keep ${prefix} network-only`);
  }
  assert.match(sw, /OFFLINE_PRACTICE_URL\s*=\s*'\/offline-practice'/);
  assert.match(sw, /caches\.match\(OFFLINE_PRACTICE_URL\)/);
});

test('recovery UIs wire copy-digest/support, targeted report practice, and mock review reporting', () => {
  const errView = readFileSync(new URL('../components/errors/ErrorView.tsx', import.meta.url), 'utf8');
  assert.match(errView, /navigator\.clipboard\.writeText/);
  assert.match(errView, /Copy reference/);
  assert.match(errView, /Contact support/);

  const reportsPage = readFileSync(new URL('../app/(student)/settings/reports/page.tsx', import.meta.url), 'utf8');
  assert.match(reportsPage, /<ReportsView\s+issues=\{issues \?\? \[\]\}/);

  const reportsView = readFileSync(new URL('../components/student/ReportsView.tsx', import.meta.url), 'utf8');
  assert.match(reportsView, /\/practice\?item=\$\{issue\.itemId\}/);

  const mockReviewPage = readFileSync(new URL('../app/(student)/mock/review/[session]/page.tsx', import.meta.url), 'utf8');
  assert.match(mockReviewPage, /<MockReviewClient sessionId=\{session\} items=\{items\} initialFilter=\{initialFilter\} \/>/);

  const mockReviewClient = readFileSync(new URL('../components/student/MockReviewClient.tsx', import.meta.url), 'utf8');
  assert.match(mockReviewClient, /<QuestionIssueForm itemId=\{it\.itemId\} versionId=\{it\.versionId\} \/>/);

  const startRoute = readFileSync(new URL('../app/start/route.ts', import.meta.url), 'utf8');
  // No gates: Start always lands on Home, never on setup or the baseline.
  assert.doesNotMatch(startRoute, /'\/onboarding'/);
  assert.doesNotMatch(startRoute, /'\/diagnostic/);
});

test('saveOfflineDailyPack fails closed when IndexedDB is unavailable or open/write fails, and clears stale metadata', async () => {
  const storage = memoryStorage();
  const now = 1_700_000_000_000;
  const sampleItems = [
    {
      itemId: '00000000-0000-4000-8000-000000000011',
      versionId: '11111111-0000-4000-8000-000000000011',
      conceptId: 'MED-11',
      title: 'Concept 11',
      subject: 'Medicine',
      stem: 'Question 11 stem',
      options: ['A', 'B', 'C', 'D'],
      selectionKind: 'single',
      reviewBasis: 'ai',
      reviewedAt: null,
    },
  ];

  const events = [];
  const prevWindow = globalThis.window;
  globalThis.window = {
    dispatchEvent(event) {
      events.push(event.type);
      return true;
    },
  };

  try {
    // 1. IndexedDB unavailable (idb: null) -> returns null, writes no metadata, clears stale metadata.
    const savedNullIdb = await saveOfflineDailyPack(
      {items: sampleItems, answeredBefore: 1, cachedAt: now},
      {scopeKey: 'scope-null', idb: null, storage},
    );
    assert.equal(savedNullIdb, null);
    assert.equal(readOfflinePackMeta(storage, 'scope-null', now), null);
    assert.equal(events.filter((e) => e === OFFLINE_STATE_EVENT).length, 1);

    // 2. indexedDB.open fails asynchronously -> returns null, writes no metadata.
    const failingOpenIdb = {
      open() {
        const req = {onerror: null, onsuccess: null, onupgradeneeded: null, error: new Error('SecurityError')};
        queueMicrotask(() => req.onerror?.());
        return req;
      },
    };
    const savedOpenErr = await saveOfflineDailyPack(
      {items: sampleItems, answeredBefore: 1, cachedAt: now},
      {scopeKey: 'scope-open-err', idb: failingOpenIdb, storage},
    );
    assert.equal(savedOpenErr, null);
    assert.equal(readOfflinePackMeta(storage, 'scope-open-err', now), null);
    assert.equal(events.filter((e) => e === OFFLINE_STATE_EVENT).length, 2);

    // 3. indexedDB.open throws synchronously -> returns null, clears stale metadata for scope only.
    const goodIdb = memoryIndexedDB();
    await saveOfflineDailyPack({items: sampleItems, cachedAt: now}, {scopeKey: 'scope-stale', idb: goodIdb, storage});
    await saveOfflineDailyPack({items: sampleItems, cachedAt: now}, {scopeKey: 'scope-other', idb: goodIdb, storage});
    assert.ok(readOfflinePackMeta(storage, 'scope-stale', now));
    assert.ok(readOfflinePackMeta(storage, 'scope-other', now));
    const eventsBeforeThrow = events.filter((e) => e === OFFLINE_STATE_EVENT).length;

    const throwingOpenIdb = {
      open() {
        throw new Error('Blocked in private browsing');
      },
    };
    const savedOpenThrow = await saveOfflineDailyPack(
      {items: sampleItems, cachedAt: now + 1000},
      {scopeKey: 'scope-stale', idb: throwingOpenIdb, storage},
    );
    assert.equal(savedOpenThrow, null);
    assert.equal(readOfflinePackMeta(storage, 'scope-stale', now + 1000), null);
    assert.ok(readOfflinePackMeta(storage, 'scope-other', now + 1000));
    assert.equal(events.filter((e) => e === OFFLINE_STATE_EVENT).length, eventsBeforeThrow + 1);

    // 4. IndexedDB readwrite transaction error -> returns null, clears previous metadata for that scope, notifies listeners.
    await saveOfflineDailyPack({items: sampleItems, cachedAt: now}, {scopeKey: 'scope-tx-err', idb: goodIdb, storage});
    assert.ok(readOfflinePackMeta(storage, 'scope-tx-err', now));
    const eventsBeforeTxErr = events.filter((e) => e === OFFLINE_STATE_EVENT).length;

    const failingTxIdb = {
      open() {
        const req = {};
        const db = {
          objectStoreNames: {contains: () => true},
          createObjectStore: () => ({}),
          transaction: () => {
            const tx = {
              error: new Error('QuotaExceededError'),
              oncomplete: null,
              onerror: null,
              onabort: null,
              objectStore: () => ({
                put: () => {
                  queueMicrotask(() => tx.onerror?.());
                },
              }),
            };
            return tx;
          },
          close: () => {},
        };
        queueMicrotask(() => {
          req.result = db;
          req.onsuccess?.();
        });
        return req;
      },
    };
    const savedTxErr = await saveOfflineDailyPack(
      {items: sampleItems, cachedAt: now + 2000},
      {scopeKey: 'scope-tx-err', idb: failingTxIdb, storage},
    );
    assert.equal(savedTxErr, null);
    assert.equal(readOfflinePackMeta(storage, 'scope-tx-err', now + 2000), null);
    assert.ok(readOfflinePackMeta(storage, 'scope-other', now + 2000));
    assert.equal(events.filter((e) => e === OFFLINE_STATE_EVENT).length, eventsBeforeTxErr + 1);

    // 5. IndexedDB readwrite transaction abort -> returns null, clears previous metadata, notifies listeners.
    await saveOfflineDailyPack({items: sampleItems, cachedAt: now}, {scopeKey: 'scope-tx-abort', idb: goodIdb, storage});
    assert.ok(readOfflinePackMeta(storage, 'scope-tx-abort', now));
    const eventsBeforeTxAbort = events.filter((e) => e === OFFLINE_STATE_EVENT).length;

    const abortingTxIdb = {
      open() {
        const req = {};
        const db = {
          objectStoreNames: {contains: () => true},
          createObjectStore: () => ({}),
          transaction: () => {
            const tx = {
              error: new Error('AbortError'),
              oncomplete: null,
              onerror: null,
              onabort: null,
              objectStore: () => ({
                put: () => {
                  queueMicrotask(() => tx.onabort?.());
                },
              }),
            };
            return tx;
          },
          close: () => {},
        };
        queueMicrotask(() => {
          req.result = db;
          req.onsuccess?.();
        });
        return req;
      },
    };
    const savedTxAbort = await saveOfflineDailyPack(
      {items: sampleItems, cachedAt: now + 3000},
      {scopeKey: 'scope-tx-abort', idb: abortingTxIdb, storage},
    );
    assert.equal(savedTxAbort, null);
    assert.equal(readOfflinePackMeta(storage, 'scope-tx-abort', now + 3000), null);
    assert.equal(events.filter((e) => e === OFFLINE_STATE_EVENT).length, eventsBeforeTxAbort + 1);
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});

test('readOfflineDailyPack clears stale localStorage metadata when IndexedDB cannot open or has no record', async () => {
  const idb = memoryIndexedDB();
  const storage = memoryStorage();
  const now = 1_700_000_000_000;
  const sampleItems = [
    {
      itemId: '00000000-0000-4000-8000-000000000021',
      versionId: '11111111-0000-4000-8000-000000000021',
      conceptId: 'MED-21',
      title: 'Concept 21',
      subject: 'Medicine',
      stem: 'Question 21 stem',
      options: ['A', 'B', 'C', 'D'],
      selectionKind: 'single',
      reviewBasis: 'clinician',
      reviewedAt: null,
    },
  ];

  const events = [];
  const prevWindow = globalThis.window;
  globalThis.window = {
    dispatchEvent(event) {
      events.push(event.type);
      return true;
    },
  };

  try {
    // Save two profiles, then simulate browser storage eviction of IndexedDB while localStorage remains intact.
    await saveOfflineDailyPack({items: sampleItems, cachedAt: now}, {scopeKey: 'evicted-scope', idb, storage});
    await saveOfflineDailyPack({items: sampleItems, cachedAt: now}, {scopeKey: 'intact-scope', idb, storage});
    assert.ok(readOfflinePackMeta(storage, 'evicted-scope', now));
    assert.ok(readOfflinePackMeta(storage, 'intact-scope', now));

    const emptyIdb = memoryIndexedDB();
    const eventsBeforeEvictRead = events.filter((e) => e === OFFLINE_STATE_EVENT).length;
    const evictedResult = await readOfflineDailyPack({scopeKey: 'evicted-scope', idb: emptyIdb, storage, now: now + 1000});
    assert.equal(evictedResult, null);
    assert.equal(readOfflinePackMeta(storage, 'evicted-scope', now + 1000), null);
    assert.ok(readOfflinePackMeta(storage, 'intact-scope', now + 1000));
    assert.equal(events.filter((e) => e === OFFLINE_STATE_EVENT).length, eventsBeforeEvictRead + 1);

    // When IndexedDB cannot open, stale metadata for that scope is cleared too.
    const eventsBeforeNullRead = events.filter((e) => e === OFFLINE_STATE_EVENT).length;
    const nullIdbResult = await readOfflineDailyPack({scopeKey: 'intact-scope', idb: null, storage, now: now + 2000});
    assert.equal(nullIdbResult, null);
    assert.equal(readOfflinePackMeta(storage, 'intact-scope', now + 2000), null);
    assert.equal(events.filter((e) => e === OFFLINE_STATE_EVENT).length, eventsBeforeNullRead + 1);

    // Reading an empty scope with no stale metadata does not emit unnecessary events.
    const eventsBeforeCleanRead = events.filter((e) => e === OFFLINE_STATE_EVENT).length;
    const cleanResult = await readOfflineDailyPack({scopeKey: 'intact-scope', idb: emptyIdb, storage, now: now + 3000});
    assert.equal(cleanResult, null);
    assert.equal(events.filter((e) => e === OFFLINE_STATE_EVENT).length, eventsBeforeCleanRead);
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});

test('prefetchDailyPackAction returns daily items with emptyReason without answer keys and OfflinePackControl is wired on Home', () => {
  const actions = readFileSync(new URL('../app/student-actions.ts', import.meta.url), 'utf8');
  assert.match(
    actions,
    /export async function prefetchDailyPackAction\(\)\s*\{\s*return run\(async\(\)=>\s*\{\s*const daily=await traps\.daily\(\);\s*if\(!daily\)return null;\s*return \{items:daily\.items,doneToday:daily\.doneToday,size:daily\.size,emptyReason:daily\.emptyReason\?\?null\};\s*\}\);\s*\}/,
  );
  // traps.daily() returns QuizItem[] before grading; verify no answer key fields are exposed in prefetchDailyPackAction.
  const prefetchBlock = actions.slice(
    actions.indexOf('export async function prefetchDailyPackAction'),
    actions.indexOf('export async function previewIntervalsAction'),
  );
  assert.doesNotMatch(prefetchBlock, /answerIndex|answerIndices|rationale/);

  const clientActions = readFileSync(new URL('../components/student/actions.ts', import.meta.url), 'utf8');
  assert.match(clientActions, /prefetchDailyPackAction/);

  const previewActions = readFileSync(new URL('../components/student/preview-actions.ts', import.meta.url), 'utf8');
  assert.match(previewActions, /prefetchDailyPackAction:\s*async\s*\(\)\s*=>\s*\(\{ok:\s*true,\s*data:\s*\{items:\s*\[\],\s*doneToday:\s*0,\s*size:\s*20,\s*emptyReason:\s*null\}\}\)/);

  const videoBackend = readFileSync(new URL('../video/src/data/backend.ts', import.meta.url), 'utf8');
  assert.match(videoBackend, /export const prefetchDailyPackAction\s*=\s*async\s*\(\)\s*=>[\s\S]*?emptyReason:\s*null/);

  const control = readFileSync(new URL('../components/student/OfflinePackControl.tsx', import.meta.url), 'utf8');
  assert.match(control, /^['"]use client['"];/m);
  assert.match(control, /window\.localStorage\.getItem\('recall\.profile'\)/);
  assert.match(control, /readOfflinePackMeta\(window\.localStorage,\s*scope\)/);
  assert.match(control, /saveOfflineDailyPack\(/);
  assert.match(control, /clearOfflineDailyPack\(\{scopeKey:\s*scope\}\)/);
  assert.match(control, /window\.addEventListener\(OFFLINE_STATE_EVENT,\s*syncState\)/);
  assert.match(control, /window\.addEventListener\('storage',\s*syncState\)/);
  assert.match(control, /window\.addEventListener\('online',\s*syncState\)/);
  assert.match(control, /window\.addEventListener\('offline',\s*syncState\)/);
  assert.match(control, /fetch\('\/offline-practice',\s*\{cache:\s*'no-cache'/);
  assert.match(control, /useAnnouncer\(\)/);
  assert.match(control, /cap_reached/);
  assert.match(control, /no_items_available/);
  assert.match(control, /daily_target_done/);
  assert.match(control, /res\.data\.emptyReason/);
  assert.match(control, /Offline storage isn’t available on this device/);
  assert.match(control, /announceAssertive\(message\)/);
  assert.match(control, /Saved offline ·/);
  assert.match(control, /Save offline/);
  assert.match(control, /Refresh/);

  const today = readFileSync(new URL('../components/student/Today.tsx', import.meta.url), 'utf8');
  assert.match(today, /import \{OfflinePackControl\} from '\.\/OfflinePackControl';/);
  assert.match(today, /\{!preview && paperLeft > 0 \? <OfflinePackControl \/> : null\}/);

  const offlineShell = readFileSync(new URL('../components/student/OfflinePracticeShell.tsx', import.meta.url), 'utf8');
  assert.match(offlineShell, /Save Today’s paper offline from Home, or open it once while online/);

  const pwa = readFileSync(new URL('../components/ui/PwaManager.tsx', import.meta.url), 'utf8');
  assert.match(pwa, /if \(!isOffline && effectivePendingCount === 0 && !showSyncedBanner && !isInstall\) return null;/);
});

