import test from 'node:test';
import assert from 'node:assert/strict';
import {
  enqueueOfflineAction,
  flushOfflineQueue,
  getOfflineQueueCount,
  readOfflineQueue,
  removeOfflineAction,
} from '../lib/offline-queue.mjs';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

test('offline queue enqueues, deduplicates by idempotencyKey, and removes items', () => {
  const store = memoryStorage();
  assert.equal(getOfflineQueueCount(store), 0);

  enqueueOfflineAction({idempotencyKey: 'k1', kind: 'answer', payload: {versionId: 'v1', choice: 2}}, store);
  enqueueOfflineAction({idempotencyKey: 'k1', kind: 'answer', payload: {versionId: 'v1', choice: 2}}, store);
  enqueueOfflineAction({idempotencyKey: 'k2', kind: 'answer', payload: {versionId: 'v2', choice: 0}}, store);

  assert.equal(getOfflineQueueCount(store), 2);
  assert.deepEqual(readOfflineQueue(store).map((x) => x.idempotencyKey), ['k1', 'k2']);

  removeOfflineAction('k1', store);
  assert.deepEqual(readOfflineQueue(store).map((x) => x.idempotencyKey), ['k2']);
});

test('flushOfflineQueue retains failed items and clears succeeded ones', async () => {
  const store = memoryStorage();
  enqueueOfflineAction({idempotencyKey: 'ok-1', kind: 'answer', payload: {a: 1}}, store);
  enqueueOfflineAction({idempotencyKey: 'fail-1', kind: 'answer', payload: {a: 2}}, store);
  enqueueOfflineAction({idempotencyKey: 'throw-1', kind: 'answer', payload: {a: 3}}, store);

  const first = await flushOfflineQueue(async (item) => {
    if (item.idempotencyKey === 'ok-1') return true;
    if (item.idempotencyKey === 'fail-1') return false;
    throw new Error('network down');
  }, store);

  assert.deepEqual(first, {sent: 1, failed: 2, remaining: 2, versionChanged: []});
  assert.deepEqual(readOfflineQueue(store).map((x) => x.idempotencyKey), ['fail-1', 'throw-1']);

  const second = await flushOfflineQueue(async () => true, store);
  assert.deepEqual(second, {sent: 2, failed: 0, remaining: 0, versionChanged: []});
  assert.equal(getOfflineQueueCount(store), 0);
});
