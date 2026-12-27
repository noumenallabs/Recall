import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  GUEST_RENEWAL_COOKIE,
  OFFLINE_QUEUE_TTL_MS,
  OFFLINE_SYNC_RECEIPT_KEY,
  OFFLINE_SYNC_RECEIPT_TTL_MS,
  appendOfflineSyncReceipt,
  clearOfflineSyncReceipt,
  enqueueOfflineAction,
  flushOfflineQueueBatch,
  getOfflineQueueCount,
  getOfflineSyncReceiptCount,
  migrateOfflineQueue,
  queueStorageKey,
  readGuestRenewalCookie,
  readOfflineQueue,
  readOfflineSyncReceipt,
  removeOfflineAction,
  shouldMigrateGuestQueue,
  syncReceiptStorageKey,
} from "../lib/offline-queue.mjs";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      map.set(k, String(v));
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

test("offline queue enqueues, deduplicates by idempotencyKey, and removes items", () => {
  const store = memoryStorage();
  assert.equal(getOfflineQueueCount(store), 0);

  enqueueOfflineAction(
    {
      idempotencyKey: "k1",
      kind: "answer",
      payload: { versionId: "v1", choice: 2 },
    },
    store,
  );
  enqueueOfflineAction(
    {
      idempotencyKey: "k1",
      kind: "answer",
      payload: { versionId: "v1", choice: 2 },
    },
    store,
  );
  enqueueOfflineAction(
    {
      idempotencyKey: "k2",
      kind: "answer",
      payload: { versionId: "v2", choice: 0 },
    },
    store,
  );

  assert.equal(getOfflineQueueCount(store), 2);
  assert.deepEqual(
    readOfflineQueue(store).map((x) => x.idempotencyKey),
    ["k1", "k2"],
  );

  removeOfflineAction("k1", store);
  assert.deepEqual(
    readOfflineQueue(store).map((x) => x.idempotencyKey),
    ["k2"],
  );
});

test("enqueueOfflineAction deduplicates answer actions by payload.itemId within a profile scope even when idempotencyKey differs", () => {
  const store = memoryStorage();

  enqueueOfflineAction(
    {
      idempotencyKey: "req-1",
      type: "answer",
      payload: { itemId: "item-1", selectedIndices: [0] },
    },
    store,
    "profile-a",
  );
  // Different idempotencyKey for the same itemId in the same scope must not enqueue a second answer.
  enqueueOfflineAction(
    {
      idempotencyKey: "req-2",
      type: "answer",
      payload: { itemId: "item-1", selectedIndices: [2] },
    },
    store,
    "profile-a",
  );
  // Different itemId in the same scope is allowed.
  enqueueOfflineAction(
    {
      idempotencyKey: "req-3",
      type: "answer",
      payload: { itemId: "item-2", selectedIndices: [1] },
    },
    store,
    "profile-a",
  );
  // Non-answer action referencing the same itemId is allowed.
  enqueueOfflineAction(
    {
      idempotencyKey: "req-4",
      type: "report",
      payload: { itemId: "item-1", reason: "typo" },
    },
    store,
    "profile-a",
  );
  // Same itemId in a different profile scope is allowed.
  enqueueOfflineAction(
    {
      idempotencyKey: "req-5",
      type: "answer",
      payload: { itemId: "item-1", selectedIndices: [3] },
    },
    store,
    "profile-b",
  );

  const queueA = readOfflineQueue(store, "profile-a");
  assert.equal(queueA.length, 3);
  assert.deepEqual(
    queueA.map((x) => x.idempotencyKey),
    ["req-1", "req-3", "req-4"],
  );
  assert.deepEqual(queueA[0].payload.selectedIndices, [0]);

  const queueB = readOfflineQueue(store, "profile-b");
  assert.equal(queueB.length, 1);
  assert.equal(queueB[0].idempotencyKey, "req-5");
});

test("flushOfflineQueueBatch retains failed items and clears succeeded ones", async () => {
  const store = memoryStorage();
  enqueueOfflineAction(
    { idempotencyKey: "ok-1", kind: "answer", payload: { a: 1 } },
    store,
  );
  enqueueOfflineAction(
    { idempotencyKey: "fail-1", kind: "answer", payload: { a: 2 } },
    store,
  );
  enqueueOfflineAction(
    { idempotencyKey: "throw-1", kind: "answer", payload: { a: 3 } },
    store,
  );

  const first = await flushOfflineQueueBatch(
    async (items) =>
      items.map((item) => {
        if (item.idempotencyKey === "ok-1") return true;
        if (item.idempotencyKey === "fail-1") return false;
        return { ok: false, transportError: true };
      }),
    store,
  );

  assert.deepEqual(first, {
    sent: 1,
    failed: 2,
    remaining: 2,
    versionChanged: [],
  });
  assert.deepEqual(
    readOfflineQueue(store).map((x) => x.idempotencyKey),
    ["fail-1", "throw-1"],
  );

  const second = await flushOfflineQueueBatch(
    async (items) => items.map(() => true),
    store,
  );
  assert.deepEqual(second, {
    sent: 2,
    failed: 0,
    remaining: 0,
    versionChanged: [],
  });
  assert.equal(getOfflineQueueCount(store), 0);
});

test("flushOfflineQueueBatch preserves items enqueued mid-flush via atomic remove-by-id merge", async () => {
  const store = memoryStorage();
  enqueueOfflineAction(
    { idempotencyKey: "old-1", type: "answer", payload: { a: 1 } },
    store,
    "merge-scope",
  );
  enqueueOfflineAction(
    { idempotencyKey: "old-2", type: "answer", payload: { a: 2 } },
    store,
    "merge-scope",
  );

  const result = await flushOfflineQueueBatch(
    async (items) => {
      enqueueOfflineAction(
        { idempotencyKey: "mid-flush-1", type: "answer", payload: { a: 3 } },
        store,
        "merge-scope",
      );
      return items.map((item) =>
        item.idempotencyKey === "old-1"
          ? { ok: true }
          : { ok: false, versionChanged: true },
      );
    },
    store,
    "merge-scope",
  );

  assert.equal(result.sent, 1);
  assert.equal(result.versionChanged.length, 1);
  assert.equal(result.versionChanged[0].idempotencyKey, "old-2");
  assert.equal(result.failed, 0);
  assert.equal(result.remaining, 1);
  assert.deepEqual(
    readOfflineQueue(store, "merge-scope").map((x) => x.idempotencyKey),
    ["mid-flush-1"],
  );
});

test("flushOfflineQueueBatch single-flight lock deduplicates concurrent flushes for the same scope", async () => {
  const store = memoryStorage();
  enqueueOfflineAction(
    { idempotencyKey: "c1", type: "answer", payload: { a: 1 } },
    store,
    "sf-scope",
  );
  enqueueOfflineAction(
    { idempotencyKey: "c2", type: "answer", payload: { a: 2 } },
    store,
    "sf-scope",
  );

  const sentOrder = [];
  let releaseFirst;
  const firstGate = new Promise((resolve) => {
    releaseFirst = resolve;
  });

  const sender = async (items) => {
    sentOrder.push(...items.map((item) => item.idempotencyKey));
    await firstGate;
    return items.map(() => ({ ok: true }));
  };

  const p1 = flushOfflineQueueBatch(sender, store, "sf-scope");
  const p2 = flushOfflineQueueBatch(sender, store, "sf-scope");
  assert.strictEqual(p1, p2);

  releaseFirst();
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.deepEqual(sentOrder, ["c1", "c2"]);
  assert.deepEqual(r1, {
    sent: 2,
    failed: 0,
    remaining: 0,
    versionChanged: [],
  });
  assert.deepEqual(r2, r1);
  assert.equal(getOfflineQueueCount(store, "sf-scope"), 0);

  // Subsequent flush after completion starts a fresh run
  enqueueOfflineAction(
    { idempotencyKey: "c3", type: "answer", payload: { a: 3 } },
    store,
    "sf-scope",
  );
  const r3 = await flushOfflineQueueBatch(
    async (items) => {
      sentOrder.push(...items.map((item) => item.idempotencyKey));
      return items.map(() => ({ ok: true }));
    },
    store,
    "sf-scope",
  );
  assert.deepEqual(sentOrder, ["c1", "c2", "c3"]);
  assert.deepEqual(r3, {
    sent: 1,
    failed: 0,
    remaining: 0,
    versionChanged: [],
  });
});

test("flushOfflineQueueBatch stops immediately on transportError, thrown error, or sessionExpired", async () => {
  // Transport error stops after 1 attempt and leaves all 5 items in storage
  const store1 = memoryStorage();
  for (let i = 1; i <= 5; i++) {
    enqueueOfflineAction(
      { idempotencyKey: `t${i}`, type: "answer", payload: { i } },
      store1,
      "ff-transport",
    );
  }
  let calls1 = 0;
  const r1 = await flushOfflineQueueBatch(
    async () => {
      calls1 += 1;
      return { ok: false, transportError: true };
    },
    store1,
    "ff-transport",
  );
  assert.equal(calls1, 1);
  assert.deepEqual(r1, {
    sent: 0,
    failed: 1,
    remaining: 5,
    versionChanged: [],
  });
  assert.deepEqual(
    readOfflineQueue(store1, "ff-transport").map((x) => x.idempotencyKey),
    ["t1", "t2", "t3", "t4", "t5"],
  );

  // Thrown error stops after 1 attempt
  const store2 = memoryStorage();
  for (let i = 1; i <= 5; i++) {
    enqueueOfflineAction(
      { idempotencyKey: `e${i}`, type: "answer", payload: { i } },
      store2,
      "ff-throw",
    );
  }
  let calls2 = 0;
  const r2 = await flushOfflineQueueBatch(
    async () => {
      calls2 += 1;
      throw new Error("offline");
    },
    store2,
    "ff-throw",
  );
  assert.equal(calls2, 1);
  assert.deepEqual(r2, {
    sent: 0,
    failed: 1,
    remaining: 5,
    versionChanged: [],
  });

  // sessionExpired stops immediately after settling earlier items and sets sessionExpired: true
  const store3 = memoryStorage();
  enqueueOfflineAction(
    { idempotencyKey: "s1", type: "answer", payload: { i: 1 } },
    store3,
    "ff-session",
  );
  enqueueOfflineAction(
    { idempotencyKey: "s2", type: "answer", payload: { i: 2 } },
    store3,
    "ff-session",
  );
  enqueueOfflineAction(
    { idempotencyKey: "s3", type: "answer", payload: { i: 3 } },
    store3,
    "ff-session",
  );
  let calls3 = 0;
  const r3 = await flushOfflineQueueBatch(
    async (items) => {
      calls3 += 1;
      return items.map((item) =>
        item.idempotencyKey === "s1"
          ? { ok: true }
          : { ok: false, sessionExpired: true },
      );
    },
    store3,
    "ff-session",
  );
  assert.equal(calls3, 1);
  assert.deepEqual(r3, {
    sent: 1,
    failed: 1,
    remaining: 2,
    versionChanged: [],
    sessionExpired: true,
  });
  assert.deepEqual(
    readOfflineQueue(store3, "ff-session").map((x) => x.idempotencyKey),
    ["s2", "s3"],
  );
});

test("flushOfflineQueueBatch flushes 20 queued answers in one batch call, preserves mid-flush enqueues, removes settled and versionChanged items, and stops cleanly on sessionExpired or transportError", async () => {
  const store = memoryStorage();
  for (let i = 1; i <= 20; i++) {
    enqueueOfflineAction(
      {
        idempotencyKey: `b-${i}`,
        type: "answer",
        payload: { itemId: `item-${i}`, requestKey: `b-${i}` },
      },
      store,
      "batch-20",
    );
  }
  assert.equal(getOfflineQueueCount(store, "batch-20"), 20);

  const batchCalls = [];
  const res = await flushOfflineQueueBatch(
    async (items) => {
      batchCalls.push(items.map((x) => x.idempotencyKey));
      // Enqueue a new item mid-flush to verify atomic remove-by-id merge
      enqueueOfflineAction(
        {
          idempotencyKey: "mid-batch-1",
          type: "answer",
          payload: { itemId: "item-mid", requestKey: "mid-batch-1" },
        },
        store,
        "batch-20",
      );
      return items.map((item, idx) => {
        if (idx === 5) return { ok: false, versionChanged: true };
        return { ok: true };
      });
    },
    store,
    "batch-20",
  );

  assert.equal(
    batchCalls.length,
    1,
    "should invoke batchSender exactly once for 20 items",
  );
  assert.equal(batchCalls[0].length, 20);
  assert.equal(res.sent, 19);
  assert.equal(res.failed, 0);
  assert.equal(res.versionChanged.length, 1);
  assert.equal(res.versionChanged[0].idempotencyKey, "b-6");
  assert.equal(res.remaining, 1);
  assert.deepEqual(
    readOfflineQueue(store, "batch-20").map((x) => x.idempotencyKey),
    ["mid-batch-1"],
  );

  // Batch-level sessionExpired retains all items and sets sessionExpired: true
  const storeSess = memoryStorage();
  for (let i = 1; i <= 5; i++) {
    enqueueOfflineAction(
      { idempotencyKey: `bs-${i}`, type: "answer", payload: { i } },
      storeSess,
      "batch-sess",
    );
  }
  let sessCalls = 0;
  const rSess = await flushOfflineQueueBatch(
    async () => {
      sessCalls += 1;
      return { ok: false, sessionExpired: true };
    },
    storeSess,
    "batch-sess",
  );
  assert.equal(sessCalls, 1);
  assert.deepEqual(rSess, {
    sent: 0,
    failed: 1,
    remaining: 5,
    versionChanged: [],
    sessionExpired: true,
  });
  assert.equal(getOfflineQueueCount(storeSess, "batch-sess"), 5);

  // Batch-level transportError retains all items
  const storeNet = memoryStorage();
  for (let i = 1; i <= 5; i++) {
    enqueueOfflineAction(
      { idempotencyKey: `bn-${i}`, type: "answer", payload: { i } },
      storeNet,
      "batch-net",
    );
  }
  let netCalls = 0;
  const rNet = await flushOfflineQueueBatch(
    async () => {
      netCalls += 1;
      return { ok: false, transportError: true };
    },
    storeNet,
    "batch-net",
  );
  assert.equal(netCalls, 1);
  assert.deepEqual(rNet, {
    sent: 0,
    failed: 1,
    remaining: 5,
    versionChanged: [],
  });
  assert.equal(getOfflineQueueCount(storeNet, "batch-net"), 5);

  // Per-item stop (e.g. daily limit) settles earlier items and leaves remaining items queued
  const storeStop = memoryStorage();
  for (let i = 1; i <= 4; i++) {
    enqueueOfflineAction(
      { idempotencyKey: `bl-${i}`, type: "answer", payload: { i } },
      storeStop,
      "batch-stop",
    );
  }
  const rStop = await flushOfflineQueueBatch(
    async () => [
      { ok: true },
      { ok: false, stop: true, error: "too many attempts today" },
    ],
    storeStop,
    "batch-stop",
  );
  assert.deepEqual(rStop, {
    sent: 1,
    failed: 1,
    remaining: 3,
    versionChanged: [],
  });
  assert.deepEqual(
    readOfflineQueue(storeStop, "batch-stop").map((x) => x.idempotencyKey),
    ["bl-2", "bl-3", "bl-4"],
  );

  // Single-flight lock coalesces concurrent flushOfflineQueueBatch calls for the same scope
  const storeSf = memoryStorage();
  enqueueOfflineAction(
    { idempotencyKey: "sf-1", type: "answer", payload: { i: 1 } },
    storeSf,
    "batch-sf",
  );
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  let sfCalls = 0;
  const pBatch = flushOfflineQueueBatch(
    async (items) => {
      sfCalls += 1;
      await gate;
      return items.map(() => ({ ok: true }));
    },
    storeSf,
    "batch-sf",
  );
  const pSecond = flushOfflineQueueBatch(
    async (items) => items.map(() => ({ ok: true })),
    storeSf,
    "batch-sf",
  );
  assert.strictEqual(pBatch, pSecond);
  release();
  const [rb, rs] = await Promise.all([pBatch, pSecond]);
  assert.equal(sfCalls, 1);
  assert.deepEqual(rb, {
    sent: 1,
    failed: 0,
    remaining: 0,
    versionChanged: [],
  });
  assert.deepEqual(rs, rb);
});

test("usePracticeSession and OfflineQueueFlusher use batched replay and never revert to per-item replayAnswerAction loops", () => {
  const quizFlow = readFileSync(
    new URL("../components/student/QuizFlow.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    quizFlow,
    /usePracticeSession\(/,
    "QuizFlow should delegate offline flush to usePracticeSession",
  );
  const practiceSession = readFileSync(
    new URL("../components/student/usePracticeSession.ts", import.meta.url),
    "utf8",
  );
  const flushMatch = practiceSession.match(
    /const flushQueued = useCallback\(async \(\) => \{[\s\S]*?\n  \}, \[[^\]]*preview[^\]]*\]\);/,
  );
  assert.ok(
    flushMatch,
    "flushQueued callback should exist in usePracticeSession.ts",
  );
  const flushBody = flushMatch[0];

  // Reads pending count before online gate, then skips network flush when offline
  const readIdx = flushBody.indexOf(
    "readOfflineQueue(window.localStorage, scope)",
  );
  const setCountIdx = flushBody.indexOf("setQueuedCount(pending.length)");
  const onlineGateIdx = flushBody.indexOf("navigator.onLine === false");
  const flushCallIdx = flushBody.indexOf("flushOfflineQueueBatch(");
  assert.ok(
    readIdx >= 0 && setCountIdx > readIdx,
    "reads and sets queuedCount before online gate",
  );
  assert.ok(
    onlineGateIdx > setCountIdx && onlineGateIdx < flushCallIdx,
    "gates flushOfflineQueueBatch on navigator.onLine",
  );

  // Uses batched replayAnswersBatchAction instead of per-item replayAnswerAction or realActions.answerAction
  assert.match(flushBody, /flushOfflineQueueBatch\(\s*replayQueuedAnswers,/);
  assert.doesNotMatch(
    practiceSession,
    /replayAnswerAction\(/,
    "usePracticeSession.ts must not revert to per-item replayAnswerAction",
  );
  assert.doesNotMatch(flushBody, /realActions\.answerAction\(/);

  // Propagates sessionExpired and transportError to flushOfflineQueueBatch and updates sessionExpired state
  const sender =
    readFileSync(
      new URL("../components/student/replay-answer.ts", import.meta.url),
      "utf8",
    ).match(/export async function replayQueuedAnswers[\s\S]*?\n\}/)?.[0] ?? "";
  assert.match(sender, /replayAnswersBatchAction\(/);
  assert.match(sender, /sessionExpired:/);
  assert.match(sender, /transportError:/);
  assert.match(
    sender,
    /summary:/,
    "the batch sender returns receipt summaries",
  );
  assert.match(
    flushBody,
    /if \(result\.sessionExpired\)\s*\{\s*setSessionExpired\(true\);/,
  );
  assert.match(
    flushBody,
    /const liveRemaining = readOfflineQueue\(window\.localStorage, scope\)\.length;/,
  );

  // OfflineQueueFlusher also uses flushOfflineQueueBatch with the shared sender and never per-item replayAnswerAction
  const flusher = readFileSync(
    new URL("../components/student/OfflineQueueFlusher.tsx", import.meta.url),
    "utf8",
  );
  assert.match(flusher, /flushOfflineQueueBatch\(\s*replayQueuedAnswers,/);
  assert.doesNotMatch(
    flusher,
    /replayAnswerAction\(/,
    "OfflineQueueFlusher.tsx must not revert to per-item replayAnswerAction",
  );
  assert.doesNotMatch(
    flusher,
    /flushOfflineQueue\(/,
    "OfflineQueueFlusher.tsx must use flushOfflineQueueBatch",
  );

  // Interactive check() still uses act.answerAction (realActions.answerAction with resilient retry)
  assert.match(quizFlow, /const r = await act\.answerAction\(payload\);/);

  // replay-answer.ts exports replayAnswerAction without resilient() 800ms sleep, and actions.ts re-exports it
  const replayModule = readFileSync(
    new URL("../components/student/replay-answer.ts", import.meta.url),
    "utf8",
  );
  const replayMatch = replayModule.match(
    /export async function replayAnswerAction[\s\S]*?\n\}/,
  );
  assert.ok(
    replayMatch,
    "replayAnswerAction should be exported from replay-answer.ts",
  );
  const replayBody = replayMatch[0];
  assert.match(replayBody, /await answerAction\(input\)/);
  assert.match(replayBody, /markDataChanged\(\)/);
  assert.match(replayBody, /transportError:\s*true/);
  assert.doesNotMatch(replayBody, /setTimeout/);

  const actions = readFileSync(
    new URL("../components/student/actions.ts", import.meta.url),
    "utf8",
  );
  assert.match(
    actions,
    /export \{\s*replayAnswerAction\b[\s\S]*?\} from ["']\.\/replay-answer["']/,
  );
  const batchReplayMatch = replayModule.match(
    /export async function replayAnswersBatchAction[\s\S]*?\n\}/,
  );
  assert.ok(
    batchReplayMatch,
    "replayAnswersBatchAction should be exported from replay-answer.ts",
  );
  const batchReplayBody = batchReplayMatch[0];
  assert.match(batchReplayBody, /await answerBatchAction\(input\)/);
  assert.match(batchReplayBody, /markDataChanged\(\)/);
  assert.match(batchReplayBody, /transportError:\s*true/);
  assert.doesNotMatch(batchReplayBody, /setTimeout/);
});

test("migrateOfflineQueue moves unexpired items, deduplicates by idempotencyKey, and clears old scope", () => {
  const store = memoryStorage();
  const now = Date.now();
  const expiredAt = now - OFFLINE_QUEUE_TTL_MS - 1_000;

  store.setItem(
    queueStorageKey("guest-old"),
    JSON.stringify([
      {
        idempotencyKey: "expired-1",
        queuedAt: expiredAt,
        type: "answer",
        payload: { a: 0 },
      },
      {
        idempotencyKey: "k1",
        queuedAt: now - 5_000,
        type: "answer",
        payload: { a: 1 },
      },
      {
        idempotencyKey: "k2",
        queuedAt: now - 4_000,
        type: "answer",
        payload: { a: 2 },
      },
    ]),
  );
  enqueueOfflineAction(
    {
      idempotencyKey: "k2",
      queuedAt: now - 3_000,
      type: "answer",
      payload: { a: 2 },
    },
    store,
    "guest-new",
  );
  enqueueOfflineAction(
    {
      idempotencyKey: "k3",
      queuedAt: now - 2_000,
      type: "answer",
      payload: { a: 3 },
    },
    store,
    "guest-new",
  );

  const migrated = migrateOfflineQueue("guest-old", "guest-new", store, now);
  assert.deepEqual(
    migrated.map((x) => x.idempotencyKey),
    ["k1", "k2", "k3"],
  );
  assert.equal(
    store.getItem(queueStorageKey("guest-old")),
    null,
    "old profile queue key should be removed",
  );
  assert.deepEqual(
    readOfflineQueue(store, "guest-new", now).map((x) => x.idempotencyKey),
    ["k1", "k2", "k3"],
  );

  // Same-scope migration is a no-op that preserves items
  const same = migrateOfflineQueue("guest-new", "guest-new", store, now);
  assert.deepEqual(
    same.map((x) => x.idempotencyKey),
    ["k1", "k2", "k3"],
  );
});

test("shouldMigrateGuestQueue and readGuestRenewalCookie allow only verified guest-to-guest renewals", () => {
  assert.equal(
    readGuestRenewalCookie(`foo=bar; ${GUEST_RENEWAL_COOKIE}=guest-new; baz=1`),
    "guest-new",
  );
  assert.equal(readGuestRenewalCookie("foo=bar; baz=1"), null);
  assert.equal(readGuestRenewalCookie(""), null);

  // Valid guest-to-guest renewal with matching handoff token
  assert.equal(
    shouldMigrateGuestQueue({
      previousProfile: "guest-old",
      nextProfile: "guest-new",
      previousIsAnonymous: true,
      nextIsAnonymous: true,
      renewalToken: "guest-new",
    }),
    true,
  );

  // Refuses when transitioning from an email-verified account to a guest
  assert.equal(
    shouldMigrateGuestQueue({
      previousProfile: "member-1",
      nextProfile: "guest-new",
      previousIsAnonymous: false,
      nextIsAnonymous: true,
      renewalToken: "guest-new",
    }),
    false,
  );

  // Refuses when transitioning from a guest to an email-verified account
  assert.equal(
    shouldMigrateGuestQueue({
      previousProfile: "guest-old",
      nextProfile: "member-1",
      previousIsAnonymous: true,
      nextIsAnonymous: false,
      renewalToken: "member-1",
    }),
    false,
  );

  // Refuses when transitioning between email-verified accounts
  assert.equal(
    shouldMigrateGuestQueue({
      previousProfile: "member-1",
      nextProfile: "member-2",
      previousIsAnonymous: false,
      nextIsAnonymous: false,
      renewalToken: "member-2",
    }),
    false,
  );

  // Refuses when handoff signal is missing or belongs to another profile
  assert.equal(
    shouldMigrateGuestQueue({
      previousProfile: "guest-old",
      nextProfile: "guest-new",
      previousIsAnonymous: true,
      nextIsAnonymous: true,
      renewalToken: null,
    }),
    false,
  );
  assert.equal(
    shouldMigrateGuestQueue({
      previousProfile: "guest-old",
      nextProfile: "guest-new",
      previousIsAnonymous: true,
      nextIsAnonymous: true,
      renewalToken: "other-guest",
    }),
    false,
  );

  // Refuses after clearRecallStorage() (no previous profile)
  assert.equal(
    shouldMigrateGuestQueue({
      previousProfile: null,
      nextProfile: "guest-new",
      previousIsAnonymous: false,
      nextIsAnonymous: true,
      renewalToken: "guest-new",
    }),
    false,
  );
});

test("guest renewal handoff and inline renewal are wired across /start, ProfileScope, usePracticeSession, StudyFlow, and HuntFlow", () => {
  const startRoute = readFileSync(
    new URL("../app/start/route.ts", import.meta.url),
    "utf8",
  );
  assert.match(startRoute, /startGuestSession\(\)/);
  assert.match(startRoute, /profileKey:\s*nextProfileKey/);
  assert.match(
    startRoute,
    /res\.cookies\.set\(GUEST_RENEWAL_COOKIE,\s*nextProfileKey/,
  );
  assert.match(
    startRoute,
    /status:\s*303,\s*headers:\s*\{\s*Location:\s*location\s*\}/,
  );

  const shell = readFileSync(
    new URL("../components/student/StudentShell.tsx", import.meta.url),
    "utf8",
  );
  assert.match(shell, /isAnonymous=\{isAnonymous\}/);

  const profileScope = readFileSync(
    new URL("../components/student/ProfileScope.tsx", import.meta.url),
    "utf8",
  );
  assert.match(profileScope, /const renewalToken = readGuestRenewalCookie\(\)/);
  assert.match(profileScope, /if \(renewalToken\) clearGuestRenewalCookie\(\)/);
  assert.match(
    profileScope,
    /JSON\.stringify\(\{\s*guestMode,\s*allowSignIn,\s*isAnonymous\s*\}\)/,
  );
  const effectIdx = profileScope.indexOf("useLayoutEffect(");
  const migrateIdx = profileScope.indexOf(
    "migrateOfflineQueue(previousProfile, profile, window.localStorage)",
    effectIdx,
  );
  const wipeIdx = profileScope.indexOf(
    "for (const key of recallKeys())",
    effectIdx,
  );
  assert.ok(
    effectIdx >= 0 && migrateIdx > effectIdx && wipeIdx > migrateIdx,
    "ProfileScope migrates queue before wiping recall.* keys",
  );
  assert.match(
    profileScope,
    /key !== PROFILE_KEY &&\s*key !== migratedQueueKey/,
  );

  const practiceSession = readFileSync(
    new URL("../components/student/usePracticeSession.ts", import.meta.url),
    "utf8",
  );
  const renewMatch = practiceSession.match(
    /const renewGuestAndFlush = useCallback\(async \(\) => \{[\s\S]*?\n  \}, \[flushQueued, renewBusy\]\);/,
  );
  assert.ok(
    renewMatch,
    "renewGuestAndFlush should exist in usePracticeSession.ts",
  );
  const renewBody = renewMatch[0];
  const renewMigrateIdx = renewBody.indexOf(
    "migrateOfflineQueue(prevProfile, nextProfile, window.localStorage)",
  );
  const renewProfileIdx = renewBody.search(
    /window\.localStorage\.setItem\(["']recall\.profile["'],\s*nextProfile\)/,
  );
  const renewFlushIdx = renewBody.indexOf("await flushQueued()");
  assert.ok(
    renewMigrateIdx >= 0 &&
      renewProfileIdx > renewMigrateIdx &&
      renewFlushIdx > renewProfileIdx,
    "renewGuestAndFlush migrates queue and updates recall.profile before calling flushQueued()",
  );

  for (const file of [
    "components/student/StudyFlow.tsx",
    "components/student/HuntFlow.tsx",
  ]) {
    const content = readFileSync(
      new URL(`../${file}`, import.meta.url),
      "utf8",
    );
    assert.match(
      content,
      /useGuestRenewal=\{session\.canRenewGuest \|\| !session\.canEmailSignIn\}/,
      `${file} should wire useGuestRenewal`,
    );
    assert.match(
      content,
      /renewBusy=\{session\.renewBusy\}/,
      `${file} should wire renewBusy`,
    );
    assert.match(
      content,
      /renewError=\{session\.renewError\}/,
      `${file} should wire renewError`,
    );
    assert.match(
      content,
      /onRenewGuest=\{\(\) => \{[\s\S]*?session\.renewGuestAndFlush\(\);[\s\S]*?\}\}/,
      `${file} should wire onRenewGuest`,
    );
  }
});

test("sync receipt uses recall. profile-scoped key, whitelists fields, deduplicates by idempotencyKey, expires after 24h, and clears on dismiss", () => {
  const store = memoryStorage();
  const t0 = Date.UTC(2026, 11, 10, 12, 0, 0);

  assert.equal(OFFLINE_SYNC_RECEIPT_KEY.startsWith("recall."), true);
  assert.equal(
    syncReceiptStorageKey("profile-a"),
    `${OFFLINE_SYNC_RECEIPT_KEY}.profile-a`,
  );
  assert.equal(syncReceiptStorageKey(null), OFFLINE_SYNC_RECEIPT_KEY);
  assert.equal(getOfflineSyncReceiptCount(store, "profile-a", t0), 0);

  appendOfflineSyncReceipt(
    {
      syncedResults: [
        {
          idempotencyKey: "rk-1",
          itemId: "item-1",
          title: "Mitral stenosis",
          correct: true,
          confidence: "sure",
          dueOn: "2026-12-15",
          // Sensitive / extraneous fields must be stripped before persistence.
          answerKey: [1],
          rationale: "Should never be stored",
          userId: "raw-user-id-123",
        },
        {
          idempotencyKey: "rk-1",
          itemId: "item-1",
          title: "Duplicate ignored",
          correct: false,
          confidence: "guess",
          dueOn: "2026-12-11",
        },
      ],
      versionChanged: [
        {
          idempotencyKey: "rk-vc-1",
          itemId: "item-2",
          title: "Updated ECG stem",
          versionId: "v2",
          rationale: "Also stripped",
        },
        {
          idempotencyKey: "rk-vc-1",
          itemId: "item-2",
          title: "Duplicate version notice",
          versionId: "v3",
        },
      ],
    },
    store,
    "profile-a",
    t0,
  );

  // Scoped isolation: profile-b sees nothing
  assert.equal(getOfflineSyncReceiptCount(store, "profile-b", t0), 0);
  assert.equal(getOfflineSyncReceiptCount(store, "profile-a", t0), 2);

  // Raw stored JSON must never contain sensitive fields
  const rawStored = store.getItem(syncReceiptStorageKey("profile-a"));
  assert.ok(rawStored);
  assert.doesNotMatch(rawStored, /answerKey|rationale|raw-user-id-123/);

  const receipt = readOfflineSyncReceipt(store, "profile-a", t0 + 1000);
  assert.equal(receipt.syncedResults.length, 1);
  assert.deepEqual(receipt.syncedResults[0], {
    idempotencyKey: "rk-1",
    itemId: "item-1",
    title: "Mitral stenosis",
    correct: true,
    confidence: "sure",
    dueOn: "2026-12-15",
    syncedAt: t0,
  });
  assert.equal(receipt.versionChanged.length, 1);
  assert.deepEqual(receipt.versionChanged[0], {
    idempotencyKey: "rk-vc-1",
    itemId: "item-2",
    title: "Updated ECG stem",
    versionId: "v2",
    syncedAt: t0,
  });

  // Appending another entry deduplicates existing keys and adds new ones
  appendOfflineSyncReceipt(
    {
      syncedResults: [
        {
          idempotencyKey: "rk-1",
          itemId: "item-1",
          title: "Dup again",
          correct: false,
          confidence: null,
          dueOn: null,
        },
        {
          idempotencyKey: "rk-2",
          itemId: "item-3",
          title: "Aortic stenosis",
          correct: false,
          confidence: "unsure",
          dueOn: "2026-12-11",
        },
      ],
    },
    store,
    "profile-a",
    t0 + 60_000,
  );
  assert.equal(getOfflineSyncReceiptCount(store, "profile-a", t0 + 60_000), 3);

  // Entries older than 24h are pruned on read while fresher entries remain
  const justAfterFirstExpires = t0 + OFFLINE_SYNC_RECEIPT_TTL_MS + 1000;
  const partiallyExpired = readOfflineSyncReceipt(
    store,
    "profile-a",
    justAfterFirstExpires,
  );
  assert.deepEqual(
    partiallyExpired.syncedResults.map((r) => r.idempotencyKey),
    ["rk-2"],
  );
  assert.equal(partiallyExpired.versionChanged.length, 0);

  // Once all entries expire, storage key is cleaned up
  const allExpired = readOfflineSyncReceipt(
    store,
    "profile-a",
    t0 + OFFLINE_SYNC_RECEIPT_TTL_MS + 120_000,
  );
  assert.equal(allExpired.syncedResults.length, 0);
  assert.equal(allExpired.versionChanged.length, 0);
  assert.equal(store.getItem(syncReceiptStorageKey("profile-a")), null);

  // Dismissal clears only the target profile scope
  appendOfflineSyncReceipt(
    {
      syncedResults: [
        {
          idempotencyKey: "rk-3",
          itemId: "item-4",
          title: "PDA",
          correct: true,
          confidence: "sure",
          dueOn: null,
        },
      ],
    },
    store,
    "profile-a",
    t0,
  );
  appendOfflineSyncReceipt(
    {
      syncedResults: [
        {
          idempotencyKey: "rk-4",
          itemId: "item-5",
          title: "VSD",
          correct: true,
          confidence: "sure",
          dueOn: null,
        },
      ],
    },
    store,
    "profile-b",
    t0,
  );
  clearOfflineSyncReceipt(store, "profile-a");
  assert.equal(getOfflineSyncReceiptCount(store, "profile-a", t0), 0);
  assert.equal(getOfflineSyncReceiptCount(store, "profile-b", t0), 1);
});

test("flushOfflineQueueBatch persists settled summary and versionChanged receipt before removing items from queue and degrades gracefully on storage errors", async () => {
  const map = new Map();
  const writeOrder = [];
  const spyStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      writeOrder.push(k);
      map.set(k, String(v));
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };

  const scope = "order-scope";
  enqueueOfflineAction(
    {
      idempotencyKey: "o1",
      type: "answer",
      payload: {
        itemId: "i1",
        title: "Item 1",
        versionId: "v1",
        confidence: "sure",
      },
    },
    spyStorage,
    scope,
  );
  enqueueOfflineAction(
    {
      idempotencyKey: "o2",
      type: "answer",
      payload: {
        itemId: "i2",
        title: "Item 2",
        versionId: "v2",
        confidence: "guess",
      },
    },
    spyStorage,
    scope,
  );
  writeOrder.length = 0;

  const result = await flushOfflineQueueBatch(
    async (items) =>
      items.map((entry) => {
        if (entry.idempotencyKey === "o1") {
          return {
            ok: true,
            summary: {
              itemId: "i1",
              title: "Item 1",
              correct: true,
              confidence: "sure",
              dueOn: "2026-12-20",
            },
          };
        }
        return { ok: false, versionChanged: true };
      }),
    spyStorage,
    scope,
  );

  assert.equal(result.sent, 1);
  assert.equal(result.versionChanged.length, 1);
  assert.equal(result.remaining, 0);

  // Receipt MUST be written before settled items are removed from the queue
  const receiptIdx = writeOrder.indexOf(syncReceiptStorageKey(scope));
  const queueIdx = writeOrder.indexOf(queueStorageKey(scope));
  assert.ok(
    receiptIdx >= 0 && queueIdx > receiptIdx,
    "sync receipt should be written before queue removal",
  );

  const receipt = readOfflineSyncReceipt(spyStorage, scope);
  assert.equal(receipt.syncedResults.length, 1);
  assert.equal(receipt.syncedResults[0].itemId, "i1");
  assert.equal(receipt.syncedResults[0].correct, true);
  assert.equal(receipt.versionChanged.length, 1);
  assert.equal(receipt.versionChanged[0].itemId, "i2");

  // Quota error while writing receipt must not block answer replay or throw uncaught errors
  const quotaMap = new Map();
  const quotaStorage = {
    getItem: (k) => (quotaMap.has(k) ? quotaMap.get(k) : null),
    setItem: (k, v) => {
      if (k.startsWith(OFFLINE_SYNC_RECEIPT_KEY)) {
        throw new Error("QuotaExceededError");
      }
      quotaMap.set(k, String(v));
    },
    removeItem: (k) => {
      quotaMap.delete(k);
    },
  };
  enqueueOfflineAction(
    { idempotencyKey: "q1", type: "answer", payload: { itemId: "i9" } },
    quotaStorage,
    "quota-scope",
  );
  const quotaRes = await flushOfflineQueueBatch(
    async (items) =>
      items.map(() => ({
        ok: true,
        summary: {
          itemId: "i9",
          title: "Quota test",
          correct: false,
          confidence: null,
          dueOn: null,
        },
      })),
    quotaStorage,
    "quota-scope",
  );
  assert.equal(quotaRes.sent, 1);
  assert.equal(quotaRes.remaining, 0);
  assert.equal(getOfflineQueueCount(quotaStorage, "quota-scope"), 0);
});

test("flushOfflineQueueBatch writes the same sync receipt as per-item flushing", async () => {
  const store = memoryStorage();
  for (const id of ["r1", "r2", "r3"]) {
    enqueueOfflineAction(
      {
        idempotencyKey: id,
        type: "answer",
        payload: { itemId: `i-${id}`, title: id, versionId: "v" },
      },
      store,
      "batch-receipt",
    );
  }
  const res = await flushOfflineQueueBatch(
    async () => [
      {
        ok: true,
        summary: {
          itemId: "i-r1",
          title: "r1",
          correct: true,
          confidence: "sure",
          dueOn: "2026-12-20",
        },
      },
      { ok: false },
      { ok: false, versionChanged: true },
    ],
    store,
    "batch-receipt",
  );
  assert.equal(
    res.remaining,
    1,
    "a refused answer stays queued without blocking the others",
  );
  const receipt = readOfflineSyncReceipt(store, "batch-receipt");
  assert.deepEqual(
    receipt.syncedResults.map((r) => r.idempotencyKey),
    ["r1"],
  );
  assert.deepEqual(
    receipt.versionChanged.map((r) => r.idempotencyKey),
    ["r3"],
  );
});
