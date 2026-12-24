import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  enqueueOfflineAction,
  flushOfflineQueue,
  flushOfflineQueueBatch,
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

test('flushOfflineQueue preserves items enqueued mid-flush via atomic remove-by-id merge', async () => {
  const store = memoryStorage();
  enqueueOfflineAction({idempotencyKey: 'old-1', type: 'answer', payload: {a: 1}}, store, 'merge-scope');
  enqueueOfflineAction({idempotencyKey: 'old-2', type: 'answer', payload: {a: 2}}, store, 'merge-scope');

  const result = await flushOfflineQueue(
    async (item) => {
      if (item.idempotencyKey === 'old-1') {
        enqueueOfflineAction({idempotencyKey: 'mid-flush-1', type: 'answer', payload: {a: 3}}, store, 'merge-scope');
        return {ok: true};
      }
      return {ok: false, versionChanged: true};
    },
    store,
    'merge-scope',
  );

  assert.equal(result.sent, 1);
  assert.equal(result.versionChanged.length, 1);
  assert.equal(result.versionChanged[0].idempotencyKey, 'old-2');
  assert.equal(result.failed, 0);
  assert.equal(result.remaining, 1);
  assert.deepEqual(
    readOfflineQueue(store, 'merge-scope').map((x) => x.idempotencyKey),
    ['mid-flush-1'],
  );
});

test('flushOfflineQueue single-flight lock deduplicates concurrent flushes for the same scope', async () => {
  const store = memoryStorage();
  enqueueOfflineAction({idempotencyKey: 'c1', type: 'answer', payload: {a: 1}}, store, 'sf-scope');
  enqueueOfflineAction({idempotencyKey: 'c2', type: 'answer', payload: {a: 2}}, store, 'sf-scope');

  const sentOrder = [];
  let releaseFirst;
  const firstGate = new Promise((resolve) => { releaseFirst = resolve; });

  const sender = async (item) => {
    sentOrder.push(item.idempotencyKey);
    if (item.idempotencyKey === 'c1') {
      await firstGate;
    }
    return {ok: true};
  };

  const p1 = flushOfflineQueue(sender, store, 'sf-scope');
  const p2 = flushOfflineQueue(sender, store, 'sf-scope');
  assert.strictEqual(p1, p2);

  releaseFirst();
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.deepEqual(sentOrder, ['c1', 'c2']);
  assert.deepEqual(r1, {sent: 2, failed: 0, remaining: 0, versionChanged: []});
  assert.deepEqual(r2, r1);
  assert.equal(getOfflineQueueCount(store, 'sf-scope'), 0);

  // Subsequent flush after completion starts a fresh run
  enqueueOfflineAction({idempotencyKey: 'c3', type: 'answer', payload: {a: 3}}, store, 'sf-scope');
  const r3 = await flushOfflineQueue(async (item) => {
    sentOrder.push(item.idempotencyKey);
    return {ok: true};
  }, store, 'sf-scope');
  assert.deepEqual(sentOrder, ['c1', 'c2', 'c3']);
  assert.deepEqual(r3, {sent: 1, failed: 0, remaining: 0, versionChanged: []});
});

test('flushOfflineQueue stops immediately on transportError, thrown error, or sessionExpired', async () => {
  // Transport error stops after 1 attempt and leaves all 5 items in storage
  const store1 = memoryStorage();
  for (let i = 1; i <= 5; i++) {
    enqueueOfflineAction({idempotencyKey: `t${i}`, type: 'answer', payload: {i}}, store1, 'ff-transport');
  }
  let calls1 = 0;
  const r1 = await flushOfflineQueue(
    async () => {
      calls1 += 1;
      return {ok: false, transportError: true};
    },
    store1,
    'ff-transport',
  );
  assert.equal(calls1, 1);
  assert.deepEqual(r1, {sent: 0, failed: 1, remaining: 5, versionChanged: []});
  assert.deepEqual(readOfflineQueue(store1, 'ff-transport').map((x) => x.idempotencyKey), ['t1', 't2', 't3', 't4', 't5']);

  // Thrown error stops after 1 attempt
  const store2 = memoryStorage();
  for (let i = 1; i <= 5; i++) {
    enqueueOfflineAction({idempotencyKey: `e${i}`, type: 'answer', payload: {i}}, store2, 'ff-throw');
  }
  let calls2 = 0;
  const r2 = await flushOfflineQueue(
    async () => {
      calls2 += 1;
      throw new Error('offline');
    },
    store2,
    'ff-throw',
  );
  assert.equal(calls2, 1);
  assert.deepEqual(r2, {sent: 0, failed: 1, remaining: 5, versionChanged: []});

  // sessionExpired stops immediately after settling earlier items and sets sessionExpired: true
  const store3 = memoryStorage();
  enqueueOfflineAction({idempotencyKey: 's1', type: 'answer', payload: {i: 1}}, store3, 'ff-session');
  enqueueOfflineAction({idempotencyKey: 's2', type: 'answer', payload: {i: 2}}, store3, 'ff-session');
  enqueueOfflineAction({idempotencyKey: 's3', type: 'answer', payload: {i: 3}}, store3, 'ff-session');
  let calls3 = 0;
  const r3 = await flushOfflineQueue(
    async (item) => {
      calls3 += 1;
      if (item.idempotencyKey === 's1') return {ok: true};
      return {ok: false, sessionExpired: true};
    },
    store3,
    'ff-session',
  );
  assert.equal(calls3, 2);
  assert.deepEqual(r3, {sent: 1, failed: 1, remaining: 2, versionChanged: [], sessionExpired: true});
  assert.deepEqual(readOfflineQueue(store3, 'ff-session').map((x) => x.idempotencyKey), ['s2', 's3']);
});

test('flushOfflineQueueBatch flushes 20 queued answers in one batch call, preserves mid-flush enqueues, removes settled and versionChanged items, and stops cleanly on sessionExpired or transportError', async () => {
  const store = memoryStorage();
  for (let i = 1; i <= 20; i++) {
    enqueueOfflineAction(
      {idempotencyKey: `b-${i}`, type: 'answer', payload: {itemId: `item-${i}`, requestKey: `b-${i}`}},
      store,
      'batch-20',
    );
  }
  assert.equal(getOfflineQueueCount(store, 'batch-20'), 20);

  const batchCalls = [];
  const res = await flushOfflineQueueBatch(
    async (items) => {
      batchCalls.push(items.map((x) => x.idempotencyKey));
      // Enqueue a new item mid-flush to verify atomic remove-by-id merge
      enqueueOfflineAction(
        {idempotencyKey: 'mid-batch-1', type: 'answer', payload: {itemId: 'item-mid', requestKey: 'mid-batch-1'}},
        store,
        'batch-20',
      );
      return items.map((item, idx) => {
        if (idx === 5) return {ok: false, versionChanged: true};
        return {ok: true};
      });
    },
    store,
    'batch-20',
  );

  assert.equal(batchCalls.length, 1, 'should invoke batchSender exactly once for 20 items');
  assert.equal(batchCalls[0].length, 20);
  assert.equal(res.sent, 19);
  assert.equal(res.failed, 0);
  assert.equal(res.versionChanged.length, 1);
  assert.equal(res.versionChanged[0].idempotencyKey, 'b-6');
  assert.equal(res.remaining, 1);
  assert.deepEqual(
    readOfflineQueue(store, 'batch-20').map((x) => x.idempotencyKey),
    ['mid-batch-1'],
  );

  // Batch-level sessionExpired retains all items and sets sessionExpired: true
  const storeSess = memoryStorage();
  for (let i = 1; i <= 5; i++) {
    enqueueOfflineAction({idempotencyKey: `bs-${i}`, type: 'answer', payload: {i}}, storeSess, 'batch-sess');
  }
  let sessCalls = 0;
  const rSess = await flushOfflineQueueBatch(
    async () => {
      sessCalls += 1;
      return {ok: false, sessionExpired: true};
    },
    storeSess,
    'batch-sess',
  );
  assert.equal(sessCalls, 1);
  assert.deepEqual(rSess, {sent: 0, failed: 1, remaining: 5, versionChanged: [], sessionExpired: true});
  assert.equal(getOfflineQueueCount(storeSess, 'batch-sess'), 5);

  // Batch-level transportError retains all items
  const storeNet = memoryStorage();
  for (let i = 1; i <= 5; i++) {
    enqueueOfflineAction({idempotencyKey: `bn-${i}`, type: 'answer', payload: {i}}, storeNet, 'batch-net');
  }
  let netCalls = 0;
  const rNet = await flushOfflineQueueBatch(
    async () => {
      netCalls += 1;
      return {ok: false, transportError: true};
    },
    storeNet,
    'batch-net',
  );
  assert.equal(netCalls, 1);
  assert.deepEqual(rNet, {sent: 0, failed: 1, remaining: 5, versionChanged: []});
  assert.equal(getOfflineQueueCount(storeNet, 'batch-net'), 5);

  // Per-item stop (e.g. daily limit) settles earlier items and leaves remaining items queued
  const storeStop = memoryStorage();
  for (let i = 1; i <= 4; i++) {
    enqueueOfflineAction({idempotencyKey: `bl-${i}`, type: 'answer', payload: {i}}, storeStop, 'batch-stop');
  }
  const rStop = await flushOfflineQueueBatch(
    async () => [{ok: true}, {ok: false, stop: true, error: 'too many attempts today'}],
    storeStop,
    'batch-stop',
  );
  assert.deepEqual(rStop, {sent: 1, failed: 1, remaining: 3, versionChanged: []});
  assert.deepEqual(
    readOfflineQueue(storeStop, 'batch-stop').map((x) => x.idempotencyKey),
    ['bl-2', 'bl-3', 'bl-4'],
  );

  // Single-flight lock coalesces concurrent flushOfflineQueueBatch and flushOfflineQueue for the same scope
  const storeSf = memoryStorage();
  enqueueOfflineAction({idempotencyKey: 'sf-1', type: 'answer', payload: {i: 1}}, storeSf, 'batch-sf');
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let sfCalls = 0;
  const pBatch = flushOfflineQueueBatch(
    async (items) => {
      sfCalls += 1;
      await gate;
      return items.map(() => ({ok: true}));
    },
    storeSf,
    'batch-sf',
  );
  const pSingle = flushOfflineQueue(async () => ({ok: true}), storeSf, 'batch-sf');
  assert.strictEqual(pBatch, pSingle);
  release();
  const [rb, rs] = await Promise.all([pBatch, pSingle]);
  assert.equal(sfCalls, 1);
  assert.deepEqual(rb, {sent: 1, failed: 0, remaining: 0, versionChanged: []});
  assert.deepEqual(rs, rb);
});

test('usePracticeSession and OfflineQueueFlusher use batched replay and never revert to per-item replayAnswerAction loops', () => {
  const quizFlow = readFileSync(new URL('../components/student/QuizFlow.tsx', import.meta.url), 'utf8');
  assert.match(quizFlow, /usePracticeSession\(/, 'QuizFlow should delegate offline flush to usePracticeSession');
  const practiceSession = readFileSync(new URL('../components/student/usePracticeSession.ts', import.meta.url), 'utf8');
  const flushMatch = practiceSession.match(/const flushQueued = useCallback\(async \(\) => \{[\s\S]*?\n  \}, \[preview\]\);/);
  assert.ok(flushMatch, 'flushQueued callback should exist in usePracticeSession.ts');
  const flushBody = flushMatch[0];

  // Reads pending count before online gate, then skips network flush when offline
  const readIdx = flushBody.indexOf('readOfflineQueue(window.localStorage, scope)');
  const setCountIdx = flushBody.indexOf('setQueuedCount(pending.length)');
  const onlineGateIdx = flushBody.indexOf('navigator.onLine === false');
  const flushCallIdx = flushBody.indexOf('flushOfflineQueueBatch(');
  assert.ok(readIdx >= 0 && setCountIdx > readIdx, 'reads and sets queuedCount before online gate');
  assert.ok(onlineGateIdx > setCountIdx && onlineGateIdx < flushCallIdx, 'gates flushOfflineQueueBatch on navigator.onLine');

  // Uses batched replayAnswersBatchAction instead of per-item replayAnswerAction or realActions.answerAction
  assert.match(flushBody, /replayAnswersBatchAction\(/);
  assert.doesNotMatch(practiceSession, /replayAnswerAction\(/, 'usePracticeSession.ts must not revert to per-item replayAnswerAction');
  assert.doesNotMatch(flushBody, /realActions\.answerAction\(/);

  // Propagates sessionExpired and transportError to flushOfflineQueueBatch and updates sessionExpired state
  assert.match(flushBody, /sessionExpired:/);
  assert.match(flushBody, /transportError:/);
  assert.match(flushBody, /if \(result\.sessionExpired\)\s*\{\s*setSessionExpired\(true\);/);
  assert.match(flushBody, /const liveRemaining = readOfflineQueue\(window\.localStorage, scope\)\.length;/);

  // OfflineQueueFlusher also uses flushOfflineQueueBatch + replayAnswersBatchAction (compact) and never per-item replayAnswerAction
  const flusher = readFileSync(new URL('../components/student/OfflineQueueFlusher.tsx', import.meta.url), 'utf8');
  assert.match(flusher, /flushOfflineQueueBatch\(/);
  assert.match(flusher, /replayAnswersBatchAction\(\{answers,\s*compact:\s*true\}\)/);
  assert.doesNotMatch(flusher, /replayAnswerAction\(/, 'OfflineQueueFlusher.tsx must not revert to per-item replayAnswerAction');
  assert.doesNotMatch(flusher, /flushOfflineQueue\(/, 'OfflineQueueFlusher.tsx must use flushOfflineQueueBatch');

  // Interactive check() still uses act.answerAction (realActions.answerAction with resilient retry)
  assert.match(quizFlow, /const r = await act\.answerAction\(payload\);/);

  // actions.ts exports both replayAnswerAction (compat) and replayAnswersBatchAction without resilient() sleep
  const actions = readFileSync(new URL('../components/student/actions.ts', import.meta.url), 'utf8');
  const replayMatch = actions.match(/export async function replayAnswerAction[\s\S]*?\n\}/);
  assert.ok(replayMatch, 'replayAnswerAction should remain exported from actions.ts');
  const replayBody = replayMatch[0];
  assert.match(replayBody, /await answerAction\(input\)/);
  assert.match(replayBody, /markDataChanged\(\)/);
  assert.match(replayBody, /transportError:\s*true/);
  assert.doesNotMatch(replayBody, /setTimeout/);

  const batchReplayMatch = actions.match(/export async function replayAnswersBatchAction[\s\S]*?\n\}/);
  assert.ok(batchReplayMatch, 'replayAnswersBatchAction should be exported from actions.ts');
  const batchReplayBody = batchReplayMatch[0];
  assert.match(batchReplayBody, /await answerBatchAction\(input\)/);
  assert.match(batchReplayBody, /markDataChanged\(\)/);
  assert.match(batchReplayBody, /transportError:\s*true/);
  assert.doesNotMatch(batchReplayBody, /setTimeout/);
});
