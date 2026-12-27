import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createResilient } from "../lib/resilient-action.ts";
import {
  formatReconnectSyncAnnouncement,
  shouldEnqueueAnswerFailure,
} from "../lib/practice-session.mjs";
import {
  clearOfflineSyncReceipt,
  enqueueOfflineAction,
  flushOfflineQueueBatch,
  getOfflineSyncReceiptCount,
  readOfflineSyncReceipt,
  syncReceiptStorageKey,
} from "../lib/offline-queue.mjs";

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("createResilient retries once on transport error and succeeds if second attempt resolves", async () => {
  let calls = 0;
  let onSuccessCalls = 0;
  const wrapped = createResilient(
    async () => {
      calls += 1;
      if (calls === 1) throw new TypeError("Failed to fetch");
      return { ok: true, data: 42 };
    },
    {
      onSuccess: () => {
        onSuccessCalls += 1;
      },
      retryDelayMs: 0,
    },
  );

  const res = await wrapped();
  assert.deepEqual(res, { ok: true, data: 42 });
  assert.equal(calls, 2);
  assert.equal(onSuccessCalls, 1);
});

test("createResilient sets networkError: true on exhausted transport retries and skips onSuccess", async () => {
  let calls = 0;
  let onSuccessCalls = 0;
  const wrapped = createResilient(
    async () => {
      calls += 1;
      throw new TypeError("network down");
    },
    {
      onSuccess: () => {
        onSuccessCalls += 1;
      },
      retryDelayMs: 0,
    },
  );

  const res = await wrapped();
  assert.equal(calls, 2);
  assert.equal(onSuccessCalls, 0);
  assert.equal(res.ok, false);
  assert.equal(res.networkError, true);
  assert.equal(res.versionSkew, undefined);
});

test("createResilient honors noRetry and returns networkError: true after a single failure", async () => {
  let calls = 0;
  const wrapped = createResilient(
    async () => {
      calls += 1;
      throw new TypeError("network down");
    },
    { noRetry: true, retryDelayMs: 0 },
  );

  const res = await wrapped();
  assert.equal(calls, 1);
  assert.equal(res.ok, false);
  assert.equal(res.networkError, true);
});

test("createResilient sets versionSkew: true immediately on server-action mismatch without retrying or setting networkError", async () => {
  let calls = 0;
  const wrapped = createResilient(
    async () => {
      calls += 1;
      throw new Error('Failed to find Server Action "abc123"');
    },
    { retryDelayMs: 0 },
  );

  const res = await wrapped();
  assert.equal(calls, 1);
  assert.equal(res.ok, false);
  assert.equal(res.versionSkew, true);
  assert.equal(res.networkError, undefined);
});

test("createResilient preserves non-transient server failures without setting networkError or versionSkew", async () => {
  let onSuccessCalls = 0;
  const wrapped = createResilient(
    async () => ({ ok: false, message: "Daily limit reached." }),
    {
      onSuccess: () => {
        onSuccessCalls += 1;
      },
      retryDelayMs: 0,
    },
  );

  const res = await wrapped();
  assert.deepEqual(res, { ok: false, message: "Daily limit reached." });
  assert.equal(onSuccessCalls, 0);
});

test("shouldEnqueueAnswerFailure queues only networkError and sessionExpired failures", () => {
  assert.deepEqual(
    shouldEnqueueAnswerFailure({ ok: false, networkError: true }),
    { enqueue: true, sessionExpired: false, networkError: true },
  );
  assert.deepEqual(
    shouldEnqueueAnswerFailure({ ok: false, sessionExpired: true }),
    { enqueue: true, sessionExpired: true, networkError: false },
  );
  assert.deepEqual(
    shouldEnqueueAnswerFailure({
      ok: false,
      versionSkew: true,
      networkError: true,
    }),
    { enqueue: false, sessionExpired: false, networkError: false },
  );
  assert.deepEqual(
    shouldEnqueueAnswerFailure({ ok: false, message: "Validation failed" }),
    { enqueue: false, sessionExpired: false, networkError: false },
  );
  assert.deepEqual(shouldEnqueueAnswerFailure({ ok: true }), {
    enqueue: false,
    sessionExpired: false,
    networkError: false,
  });
});

test("QuizFlow, StudyFlow, and HuntFlow delegate answer failures to session.handleAnswerFailure without unreachable catch queueing", () => {
  for (const file of [
    "components/student/QuizFlow.tsx",
    "components/student/StudyFlow.tsx",
    "components/student/HuntFlow.tsx",
  ]) {
    const content = src(file);
    assert.match(
      content,
      /session\.handleAnswerFailure\(payload,\s*r\)/,
      `${file} should call session.handleAnswerFailure`,
    );
    assert.doesNotMatch(
      content,
      /catch\s*\{[\s\S]{0,200}enqueueOfflineAnswer/,
      `${file} should not rely on an unreachable catch block to enqueue offline answers`,
    );
  }
});

test("StudentShell mounts ProfileScope before PwaManager and OfflineQueueFlusher and is used on Home and student layout", () => {
  const shell = src("components/student/StudentShell.tsx");
  const profileIdx = shell.indexOf("<ProfileScope");
  const pwaIdx = shell.indexOf("<PwaManager");
  const flusherIdx = shell.indexOf("<OfflineQueueFlusher");
  assert.ok(
    profileIdx >= 0 && pwaIdx > profileIdx && flusherIdx > profileIdx,
    "ProfileScope mounts before PwaManager and OfflineQueueFlusher",
  );

  const home = src("app/page.tsx");
  assert.match(home, /<StudentShell showGuide=\{obOn\}>/);
  assert.match(home, /<Landing\b/);
  assert.match(
    home,
    /redirect\(query\.size \? `\/review\?\$\{query\}` : ["']\/review["']\)/,
  );
  assert.match(
    src("app/(student)/layout.tsx"),
    /<StudentShell showGuide=\{onboardingEnabled\(\)\}>/,
  );
});

test("formatReconnectSyncAnnouncement formats singular, plural, version-changed, combined, and empty sync outcomes", () => {
  assert.equal(
    formatReconnectSyncAnnouncement({
      rightCount: 1,
      wrongCount: 0,
      versionChangedCount: 0,
    }),
    "Synced 1 queued answer: 1 right, 0 wrong.",
  );
  assert.equal(
    formatReconnectSyncAnnouncement({
      rightCount: 0,
      wrongCount: 1,
      versionChangedCount: 0,
    }),
    "Synced 1 queued answer: 0 right, 1 wrong.",
  );
  assert.equal(
    formatReconnectSyncAnnouncement({
      rightCount: 2,
      wrongCount: 1,
      versionChangedCount: 0,
    }),
    "Synced 3 queued answers: 2 right, 1 wrong.",
  );
  assert.equal(
    formatReconnectSyncAnnouncement({
      rightCount: 0,
      wrongCount: 0,
      versionChangedCount: 1,
    }),
    "1 question was updated while you were offline.",
  );
  assert.equal(
    formatReconnectSyncAnnouncement({
      rightCount: 0,
      wrongCount: 0,
      versionChangedCount: 2,
    }),
    "2 questions were updated while you were offline.",
  );
  assert.equal(
    formatReconnectSyncAnnouncement({
      rightCount: 1,
      wrongCount: 1,
      versionChangedCount: 1,
    }),
    "Synced 2 queued answers: 1 right, 1 wrong. 1 question was updated while you were offline.",
  );
  assert.equal(
    formatReconnectSyncAnnouncement({
      rightCount: 0,
      wrongCount: 0,
      versionChangedCount: 0,
    }),
    null,
  );
});

test("concurrent OfflineQueueFlusher and usePracticeSession flushes coalesce without dropping synced results or version notices", async () => {
  const map = new Map();
  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      map.set(k, String(v));
    },
    removeItem: (k) => {
      map.delete(k);
    },
    get length() {
      return map.size;
    },
    key: (i) => Array.from(map.keys())[i] ?? null,
  };
  const scope = "student-profile-abc";

  enqueueOfflineAction(
    {
      idempotencyKey: "ans-1",
      type: "answer",
      payload: {
        itemId: "item-1",
        versionId: "v1",
        title: "Heart failure",
        confidence: "sure",
      },
    },
    storage,
    scope,
  );
  enqueueOfflineAction(
    {
      idempotencyKey: "ans-2",
      type: "answer",
      payload: {
        itemId: "item-2",
        versionId: "v1",
        title: "Renal tubular acidosis",
        confidence: "unsure",
      },
    },
    storage,
    scope,
  );
  enqueueOfflineAction(
    {
      idempotencyKey: "ans-3",
      type: "answer",
      payload: {
        itemId: "item-3",
        versionId: "v1",
        title: "Updated vignette",
        confidence: "guess",
      },
    },
    storage,
    scope,
  );

  let releaseFlusher;
  const gate = new Promise((resolve) => {
    releaseFlusher = resolve;
  });
  let flusherCalls = 0;
  let practiceSessionCalls = 0;

  // OfflineQueueFlusher acquires the single-flight lock first (as in StudentShell)
  const flusherPromise = flushOfflineQueueBatch(
    async (items) => {
      flusherCalls += 1;
      await gate;
      return items.map((entry) => {
        if (entry.idempotencyKey === "ans-1") {
          return {
            ok: true,
            summary: {
              itemId: entry.payload.itemId,
              title: entry.payload.title,
              correct: true,
              confidence: entry.payload.confidence,
              dueOn: "2026-12-28",
            },
          };
        }
        if (entry.idempotencyKey === "ans-2") {
          return {
            ok: true,
            summary: {
              itemId: entry.payload.itemId,
              title: entry.payload.title,
              correct: false,
              confidence: entry.payload.confidence,
              dueOn: "2026-12-24",
            },
          };
        }
        return { ok: false, versionChanged: true };
      });
    },
    storage,
    scope,
  );

  // usePracticeSession triggers flushOfflineQueueBatch concurrently while flusherPromise is in flight
  const practiceSessionPromise = flushOfflineQueueBatch(
    async (items) => {
      practiceSessionCalls += 1;
      return items.map(() => ({ ok: true }));
    },
    storage,
    scope,
  );

  assert.strictEqual(
    flusherPromise,
    practiceSessionPromise,
    "concurrent flushes for the same scope must coalesce",
  );

  releaseFlusher();
  const [flusherResult, practiceResult] = await Promise.all([
    flusherPromise,
    practiceSessionPromise,
  ]);

  assert.equal(flusherCalls, 1);
  assert.equal(
    practiceSessionCalls,
    0,
    "coalesced caller sender is skipped, so results must come from persisted receipt",
  );
  assert.equal(flusherResult.sent, 2);
  assert.equal(flusherResult.versionChanged.length, 1);
  assert.equal(practiceResult.sent, 2);

  // Both usePracticeSession and StoredReconnectSyncSummary read the persisted receipt and see all verdicts
  const receipt = readOfflineSyncReceipt(storage, scope);
  assert.equal(receipt.syncedResults.length, 2);
  assert.deepEqual(
    receipt.syncedResults.map((r) => ({
      itemId: r.itemId,
      correct: r.correct,
      dueOn: r.dueOn,
    })),
    [
      { itemId: "item-1", correct: true, dueOn: "2026-12-28" },
      { itemId: "item-2", correct: false, dueOn: "2026-12-24" },
    ],
  );
  assert.equal(receipt.versionChanged.length, 1);
  assert.equal(receipt.versionChanged[0].itemId, "item-3");
  assert.equal(getOfflineSyncReceiptCount(storage, scope), 3);

  // ProfileScope / clearRecallStorage clears all `recall.` keys including sync receipts
  const receiptKey = syncReceiptStorageKey(scope);
  assert.ok(
    receiptKey.startsWith("recall."),
    "sync receipt key must use recall. prefix for ProfileScope cleanup",
  );
  for (let i = storage.length - 1; i >= 0; i--) {
    const k = storage.key(i);
    if (k && k.startsWith("recall.")) storage.removeItem(k);
  }
  assert.equal(getOfflineSyncReceiptCount(storage, scope), 0);

  // Dismissal helper clears persisted receipt
  clearOfflineSyncReceipt(storage, scope);
  assert.equal(readOfflineSyncReceipt(storage, scope).syncedResults.length, 0);
});

test("OfflineQueueFlusher, usePracticeSession, PwaManager, and practice page are wired to persisted sync receipts", () => {
  const flusher = src("components/student/OfflineQueueFlusher.tsx");
  assert.match(flusher, /flushOfflineQueueBatch\(\s*replayQueuedAnswers/);
  const sender = src("components/student/replay-answer.ts");
  assert.match(sender, /summary:\s*\{/);
  assert.match(sender, /correct:\s*Boolean\(result\.correct\)/);
  assert.match(sender, /dueOn:\s*result\.dueOn/);
  assert.match(flusher, /notifyOfflineStateChange\(\)/);

  const session = src("components/student/usePracticeSession.ts");
  assert.match(session, /readOfflineSyncReceipt\(/);
  assert.match(session, /clearOfflineSyncReceipt\(/);
  assert.match(session, /addEventListener\(OFFLINE_STATE_EVENT/);
  assert.match(session, /addEventListener\(["']storage["']/);

  const practicePage = src("app/(student)/practice/page.tsx");
  assert.match(practicePage, /StoredReconnectSyncSummary/);

  const pwa = src("components/ui/PwaManager.tsx");
  assert.match(pwa, /getOfflineSyncReceiptCount\(/);
  assert.match(pwa, /Open Today’s paper/);
});
