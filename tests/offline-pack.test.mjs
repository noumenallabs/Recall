import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  OFFLINE_PACK_TTL_MS,
  clearOfflineDailyPack,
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

  const reports = readFileSync(new URL('../app/(student)/settings/reports/page.tsx', import.meta.url), 'utf8');
  assert.match(reports, /\/practice\?item=\$\{issue\.itemId\}/);

  const mockReviewPage = readFileSync(new URL('../app/(student)/mock/review/[session]/page.tsx', import.meta.url), 'utf8');
  assert.match(mockReviewPage, /<MockReviewClient sessionId=\{session\} items=\{items\} \/>/);

  const mockReviewClient = readFileSync(new URL('../components/student/MockReviewClient.tsx', import.meta.url), 'utf8');
  assert.match(mockReviewClient, /<QuestionIssueForm itemId=\{it\.itemId\} versionId=\{it\.versionId\} \/>/);

  const startRoute = readFileSync(new URL('../app/start/route.ts', import.meta.url), 'utf8');
  // No gates: Start always lands on Home, never on setup or the baseline.
  assert.doesNotMatch(startRoute, /'\/onboarding'/);
  assert.doesNotMatch(startRoute, /'\/diagnostic/);
});
