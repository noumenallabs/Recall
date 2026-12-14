import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  OFFLINE_QUEUE_TTL_MS,
  clearOfflineQueue,
  enqueueOfflineAction,
  flushOfflineQueue,
  readOfflineQueue,
} from '../lib/offline-queue.mjs';

function makeStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
  };
}

test('offline queue enforces 7-day TTL and profile scoping', () => {
  const storage = makeStorage();
  const t0 = Date.UTC(2026, 11, 1, 0, 0, 0);
  const eightDaysLater = t0 + OFFLINE_QUEUE_TTL_MS + 60_000;

  enqueueOfflineAction(
    {idempotencyKey: 'k1', type: 'answer', queuedAt: t0, payload: {itemId: 'i1', versionId: 'v1'}},
    storage,
    'profile-a',
  );
  enqueueOfflineAction(
    {idempotencyKey: 'k2', type: 'answer', queuedAt: t0, payload: {itemId: 'i2', versionId: 'v2'}},
    storage,
    'profile-b',
  );

  // Scoped reads isolate profiles
  assert.equal(readOfflineQueue(storage, 'profile-a', t0 + 1000).length, 1);
  assert.equal(readOfflineQueue(storage, 'profile-b', t0 + 1000).length, 1);

  // Expired entries (>7 days) are pruned on read
  assert.equal(readOfflineQueue(storage, 'profile-a', eightDaysLater).length, 0);

  // Clear removes only the requested scope
  enqueueOfflineAction(
    {idempotencyKey: 'k3', type: 'answer', queuedAt: eightDaysLater, payload: {itemId: 'i3', versionId: 'v3'}},
    storage,
    'profile-a',
  );
  clearOfflineQueue(storage, 'profile-a');
  assert.equal(readOfflineQueue(storage, 'profile-a', eightDaysLater).length, 0);
});

test('flushOfflineQueue reports sent, versionChanged, failed, and remaining counts accurately', async () => {
  const storage = makeStorage();

  enqueueOfflineAction({idempotencyKey: 'rk-1', type: 'answer', payload: {itemId: 'ok-1'}}, storage, 'p1');
  enqueueOfflineAction({idempotencyKey: 'rk-2', type: 'answer', payload: {itemId: 'changed-1'}}, storage, 'p1');
  enqueueOfflineAction({idempotencyKey: 'rk-3', type: 'answer', payload: {itemId: 'retry-1'}}, storage, 'p1');

  const result = await flushOfflineQueue(
    async (entry) => {
      if (entry.idempotencyKey === 'rk-1') return {ok: true};
      if (entry.idempotencyKey === 'rk-2') return {ok: false, versionChanged: true};
      return {ok: false};
    },
    storage,
    'p1',
  );

  assert.equal(result.sent, 1);
  assert.equal(result.versionChanged.length, 1);
  assert.equal(result.versionChanged[0].idempotencyKey, 'rk-2');
  assert.equal(result.failed, 1);
  assert.equal(result.remaining, 1);
  assert.equal(readOfflineQueue(storage, 'p1')[0].idempotencyKey, 'rk-3');
});

test('Missing Pieces UI contracts: no streak on Mark sheet, honest report copy, and findings gated to reveal', () => {
  const progressView = readFileSync(new URL('../components/student/ProgressView.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(progressView, /days? in a row/);
  assert.match(progressView, /<ProgressTabs/);

  const issueForm = readFileSync(new URL('../components/student/QuestionIssueForm.tsx', import.meta.url), 'utf8');
  assert.match(issueForm, /Your earlier answer stays as recorded/);
  assert.match(issueForm, /\/settings\/reports/);

  const qView = readFileSync(new URL('../components/student/QuestionView.tsx', import.meta.url), 'utf8');
  assert.match(qView, /Underlined: the findings that decide it\./);
  assert.match(qView, /Share who picked each option/);
  assert.match(qView, /reveal\?\.findings/);
});
