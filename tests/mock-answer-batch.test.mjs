import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import {readdir, readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {
  canProceedPastFlushFailure,
  clearMockDraftBackup,
  createMockAnswerFlusher,
  isMockDeadlineError,
  isTerminalMockErrorCode,
  mergeMockDraftIntoItems,
  mockDraftStorageKey,
  readMockDraftBackup,
} from '../lib/mock-answer-flusher.mjs';

const DENIED = {code: '42501'};
const INVALID = {code: '22023'};
const WRONG_STATE = {code: '55000'};

function makeFakeClock() {
  let nextId = 1;
  const timers = new Map();
  return {
    setTimer(fn, ms) {
      const id = nextId++;
      timers.set(id, {fn, ms});
      return id;
    },
    clearTimer(id) {
      timers.delete(id);
    },
    pendingCount() {
      return timers.size;
    },
    pendingDelays() {
      return Array.from(timers.values()).map((t) => t.ms);
    },
    fireAll() {
      const entries = Array.from(timers.entries());
      timers.clear();
      for (const [, t] of entries) t.fn();
    },
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return {promise, resolve, reject};
}

test('flusher coalesces 4 rapid clicks (option, confidence, mark, clear) into 1 saveMockAnswersAction call', async () => {
  const clock = makeFakeClock();
  const calls = [];
  const flusher = createMockAnswerFlusher({
    debounceMs: 500,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    saveBatch: async (answers) => {
      calls.push(answers);
      return {ok: true};
    },
  });

  // 4 rapid clicks on question 0 within the debounce window
  flusher.markDirty({itemIndex: 0, selectedIndices: [1], confidence: null, marked: false, visited: true});
  flusher.markDirty({itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: false, visited: true});
  flusher.markDirty({itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: true, visited: true});
  flusher.markDirty({itemIndex: 0, selectedIndices: [], confidence: null, marked: true, visited: true});

  assert.equal(calls.length, 0);
  assert.equal(clock.pendingCount(), 1);

  clock.fireAll();
  await flusher.drain();

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], [
    {itemIndex: 0, selectedIndices: [], confidence: null, marked: true, visited: true},
  ]);
  assert.equal(flusher.dirtySize(), 0);
});

test('flusher enforces single-flight and runs one trailing flush only for items edited mid-flight', async () => {
  const clock = makeFakeClock();
  const firstGate = deferred();
  const secondGate = deferred();
  const calls = [];
  let inFlightNow = 0;
  let maxInFlight = 0;

  const flusher = createMockAnswerFlusher({
    debounceMs: 500,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    saveBatch: async (answers) => {
      inFlightNow++;
      maxInFlight = Math.max(maxInFlight, inFlightNow);
      calls.push(answers);
      try {
        if (calls.length === 1) await firstGate.promise;
        else await secondGate.promise;
        return {ok: true};
      } finally {
        inFlightNow--;
      }
    },
  });

  flusher.markDirty({itemIndex: 0, selectedIndices: [0], confidence: 'guess', marked: false, visited: true});
  flusher.markDirty({itemIndex: 1, selectedIndices: [2], confidence: 'unsure', marked: false, visited: true});

  // Start first flush immediately (e.g. navigation)
  const firstFlush = flusher.flushNow();
  assert.equal(calls.length, 1);
  assert.equal(flusher.hasInFlight(), true);

  // While first flush is in flight, edit item 1 again and edit item 2; item 0 is untouched.
  flusher.markDirty({itemIndex: 1, selectedIndices: [3], confidence: 'sure', marked: true, visited: true});
  flusher.markDirty({itemIndex: 2, selectedIndices: [1], confidence: 'sure', marked: false, visited: true});

  // Still only 1 request in flight
  assert.equal(calls.length, 1);
  assert.equal(maxInFlight, 1);

  // Resolve first flush -> trailing flush should automatically start with only items 1 and 2
  firstGate.resolve();
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(calls.length, 2);
  assert.equal(maxInFlight, 1);
  assert.deepEqual(
    calls[1].map((a) => a.itemIndex).sort((a, b) => a - b),
    [1, 2],
  );
  assert.deepEqual(
    calls[1].find((a) => a.itemIndex === 1),
    {itemIndex: 1, selectedIndices: [3], confidence: 'sure', marked: true, visited: true},
  );

  secondGate.resolve();
  const res = await firstFlush;
  assert.equal(res.ok, true);
  assert.equal(flusher.dirtySize(), 0);
});

test('transient failure on earlier edit never overwrites newer edit on same itemIndex when retry runs', async () => {
  const clock = makeFakeClock();
  const firstGate = deferred();
  const calls = [];

  const flusher = createMockAnswerFlusher({
    debounceMs: 500,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    saveBatch: async (answers) => {
      calls.push(answers);
      if (calls.length === 1) {
        await firstGate.promise;
        return {ok: false, message: 'Temporary network drop'};
      }
      return {ok: true};
    },
  });

  // Earlier edit starts flushing
  flusher.markDirty({itemIndex: 0, selectedIndices: [0], confidence: 'guess', marked: false, visited: true});
  const p1 = flusher.flushNow();
  assert.equal(calls.length, 1);

  // Newer edit arrives while earlier edit is failing in flight
  flusher.markDirty({itemIndex: 0, selectedIndices: [2], confidence: 'sure', marked: true, visited: true});

  // First flush fails -> dirty entry must retain the NEWER edit, not the failed older one
  firstGate.resolve();
  const r1 = await p1;
  assert.equal(r1.ok, false);
  assert.equal(flusher.dirtySize(), 1);

  // Retry (via next flush/drain) sends the newer snapshot
  const r2 = await flusher.drain();
  assert.equal(r2.ok, true);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], [
    {itemIndex: 0, selectedIndices: [2], confidence: 'sure', marked: true, visited: true},
  ]);
  assert.equal(flusher.dirtySize(), 0);
});

test('submit barrier drains pending edits before submit and aborts manual submit on drain failure', async () => {
  const clock = makeFakeClock();
  const events = [];
  let failSave = true;

  const flusher = createMockAnswerFlusher({
    debounceMs: 500,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    saveBatch: async (answers) => {
      events.push({type: 'save', answers});
      if (failSave) return {ok: false, message: 'Offline'};
      return {ok: true};
    },
  });

  // Student edits last answer and immediately submits before 500ms debounce fires
  flusher.markDirty({itemIndex: 5, selectedIndices: [1], confidence: 'sure', marked: false, visited: true});
  assert.equal(clock.pendingCount(), 1);

  // First submit attempt: drain fails -> submit must NOT run, dirty entry stays queued,
  // and bounded backoff retry timer replaces the 500ms debounce timer.
  const firstDrain = await flusher.drain();
  assert.equal(firstDrain.ok, false);
  assert.equal(firstDrain.message, 'Offline');
  assert.equal(clock.pendingCount(), 1);
  assert.deepEqual(clock.pendingDelays(), [2000]);
  assert.equal(flusher.dirtySize(), 1);

  // Connection recovers; student retries submit -> drain succeeds BEFORE submitMockAction
  failSave = false;
  const secondDrain = await flusher.drain();
  assert.equal(secondDrain.ok, true);
  events.push({type: 'submit'});

  assert.deepEqual(
    events.map((e) => e.type),
    ['save', 'save', 'submit'],
  );
  assert.deepEqual(events[1].answers, [
    {itemIndex: 5, selectedIndices: [1], confidence: 'sure', marked: false, visited: true},
  ]);
});

test('navigating to already-visited items without pending edits emits zero saveBatch calls', async () => {
  const clock = makeFakeClock();
  const calls = [];
  const flusher = createMockAnswerFlusher({
    debounceMs: 500,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    saveBatch: async (answers) => {
      calls.push(answers);
      return {ok: true};
    },
  });

  const items = Array.from({length: 5}, (_, itemIndex) => ({
    itemIndex,
    selectedIndices: [],
    confidence: null,
    marked: false,
    visited: true,
  }));

  // Simulate navigating across already-visited items with no edits pending.
  for (const targetIndex of [1, 2, 3, 4, 0, 2]) {
    const target = items[targetIndex];
    if (target && !target.visited) {
      flusher.markDirty({...target, visited: true});
    }
    const res = await flusher.flushNow();
    assert.equal(res.ok, true);
  }

  assert.equal(calls.length, 0);
  assert.equal(clock.pendingCount(), 0);
  assert.equal(flusher.dirtySize(), 0);
});

test('editing a question and navigating to an already-visited question flushes the pending edit immediately', async () => {
  const clock = makeFakeClock();
  const calls = [];
  const flusher = createMockAnswerFlusher({
    debounceMs: 500,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    saveBatch: async (answers) => {
      calls.push(answers);
      return {ok: true};
    },
  });

  const items = [
    {itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: false, visited: true},
    {itemIndex: 1, selectedIndices: [], confidence: null, marked: false, visited: true},
  ];

  // Edit question 1 (queued under debounce, not yet flushed).
  flusher.markDirty({itemIndex: 1, selectedIndices: [2], confidence: 'unsure', marked: false, visited: true});
  assert.equal(calls.length, 0);
  assert.equal(clock.pendingCount(), 1);

  // Navigate to already-visited question 0: do not mark question 0 dirty, but still flushNow().
  const target = items[0];
  if (target && !target.visited) {
    flusher.markDirty({...target, visited: true});
  }
  const res = await flusher.flushNow();

  assert.equal(res.ok, true);
  assert.equal(clock.pendingCount(), 0);
  assert.equal(flusher.dirtySize(), 0);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], [
    {itemIndex: 1, selectedIndices: [2], confidence: 'unsure', marked: false, visited: true},
  ]);
});

test('source-level regression guards: submit flush barrier, visibility flush, unvisited nav guard, and no blind retry', () => {
  const flow = readFileSync(new URL('../components/student/ServerMockFlow.tsx', import.meta.url), 'utf8');
  assert.match(flow, /createMockAnswerFlusher/);
  assert.match(flow, /flusherRef\.current\?\.drain\(\)/);
  assert.match(flow, /visibilitychange/);
  assert.match(flow, /goToQuestion/);
  assert.match(
    flow,
    /const target = itemsRef\.current\[currentIndex\];\s*if \(target && !target\.visited\) \{[\s\S]*?flusherRef\.current\?\.markDirty\(\{[\s\S]*?\}\);\s*\}\s*void flusherRef\.current\?\.flushNow\(\);/,
    'navigation effect must gate state clone and markDirty on !target.visited while keeping flushNow() outside the guard',
  );
  const drainMatches = flow.match(/flusherRef\.current\?\.drain\(\)/g) ?? [];
  assert.equal(drainMatches.length, 1, 'flusherRef.current?.drain() should appear once in the shared transition helper');
  const drainPos = flow.indexOf('flusherRef.current?.drain()');
  const submitPos = flow.indexOf('act.submitMockAction');
  const advancePos = flow.indexOf('act.advanceMockSectionAction');
  assert.ok(drainPos > 0 && submitPos > drainPos, 'drain() must execute before submitMockAction');
  assert.ok(advancePos > drainPos, 'drain() must execute before advanceMockSectionAction');

  const actions = readFileSync(new URL('../components/student/actions.ts', import.meta.url), 'utf8');
  assert.match(actions, /NO_RETRY\s*=\s*new Set\(\[[\s\S]*'saveMockAnswersAction'[\s\S]*\]\)/);

  // Offline persistence, reconnect sync, beforeunload guard, and sync UI contracts
  assert.match(flow, /window\.addEventListener\('online'/);
  assert.match(flow, /window\.addEventListener\('beforeunload'/);
  assert.match(flow, /readMockDraftBackup/);
  assert.match(flow, /mergeMockDraftIntoItems/);
  assert.match(flow, /clearMockDraftBackup/);
  assert.match(flow, /mp-sync-pill/);
  assert.match(flow, /mp-offline-banner/);
  assert.match(flow, /Sign in and save/);
  assert.match(flow, /answers are.*backed up on this device/);
});

function makeMemoryStorage() {
  const store = new Map();
  return {
    store,
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, val) {
      store.set(key, String(val));
    },
    removeItem(key) {
      store.delete(key);
    },
  };
}

test('flusher persists dirty map to localStorage scoped by profile & sessionId, preserves on dispose, and clears on flush/clearBackup', async () => {
  const clock = makeFakeClock();
  const storage = makeMemoryStorage();
  const sessionId = '11111111-1111-4111-8111-111111111111';
  const profileScope = 'profile-abc';
  const expectedKey = mockDraftStorageKey(sessionId, profileScope);
  assert.ok(expectedKey.startsWith('recall.'), 'storage key must start with recall. so ProfileScope clears it');

  let failSave = true;
  const states = [];
  const flusher = createMockAnswerFlusher({
    debounceMs: 500,
    retryBaseMs: 2000,
    maxRetryMs: 10000,
    storage,
    sessionId,
    profileScope,
    onStateChange: (s) => states.push(s),
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    saveBatch: async () => (failSave ? {ok: false, message: 'Offline'} : {ok: true}),
  });

  flusher.markDirty({itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: false, visited: true});
  flusher.markDirty({itemIndex: 1, selectedIndices: [2], confidence: 'unsure', marked: true, visited: true});
  flusher.markDirty({itemIndex: 2, selectedIndices: [0], confidence: null, marked: false, visited: true});

  const savedDraft = readMockDraftBackup(storage, sessionId, profileScope);
  assert.equal(savedDraft.length, 3);
  assert.deepEqual(savedDraft.map((a) => a.itemIndex).sort((a, b) => a - b), [0, 1, 2]);
  // Verify no answer keys or rationales are ever persisted
  const rawJson = storage.getItem(expectedKey);
  assert.doesNotMatch(rawJson, /answerIndex|rationale/);

  // Failed flush keeps backup and emits unsaved state
  const r1 = await flusher.flushNow();
  assert.equal(r1.ok, false);
  assert.equal(readMockDraftBackup(storage, sessionId, profileScope).length, 3);
  assert.equal(flusher.getState().status, 'unsaved');
  assert.equal(flusher.getState().pendingCount, 3);

  // Dispose on tab reload must NOT wipe localStorage backup
  flusher.dispose();
  assert.equal(readMockDraftBackup(storage, sessionId, profileScope).length, 3);

  // New flusher after reload hydrates and flushes when online -> clears backup & emits synced
  failSave = false;
  const flusher2 = createMockAnswerFlusher({
    debounceMs: 500,
    storage,
    sessionId,
    profileScope,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    saveBatch: async () => ({ok: true}),
  });
  for (const entry of readMockDraftBackup(storage, sessionId, profileScope)) {
    flusher2.markDirty(entry);
  }
  const r2 = await flusher2.flushNow();
  assert.equal(r2.ok, true);
  assert.equal(flusher2.getState().status, 'synced');
  assert.equal(flusher2.getState().pendingCount, 0);
  assert.equal(storage.getItem(expectedKey), null);

  // Explicit clearBackup removes any remaining backup
  flusher2.markDirty({itemIndex: 3, selectedIndices: [1], confidence: null, marked: false, visited: true});
  assert.ok(storage.getItem(expectedKey) !== null);
  flusher2.clearBackup();
  assert.equal(storage.getItem(expectedKey), null);
});

test('flusher schedules bounded exponential backoff on transient failure and stops retries on sessionExpired or deadline error', async () => {
  const clock = makeFakeClock();
  const storage = makeMemoryStorage();
  const sessionId = '22222222-2222-4222-8222-222222222222';
  let nextResponse = {ok: false, message: 'Network drop'};
  let calls = 0;

  const flusher = createMockAnswerFlusher({
    debounceMs: 500,
    retryBaseMs: 2000,
    maxRetryMs: 8000,
    storage,
    sessionId,
    profileScope: 'p1',
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    saveBatch: async () => {
      calls++;
      return nextResponse;
    },
  });

  flusher.markDirty({itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: false, visited: true});
  await flusher.flushNow();
  assert.equal(calls, 1);
  assert.deepEqual(clock.pendingDelays(), [2000]);

  // Retry 1 fails -> backoff doubles to 4000ms
  clock.fireAll();
  await new Promise((r) => setImmediate(r));
  assert.equal(calls, 2);
  assert.deepEqual(clock.pendingDelays(), [4000]);

  // Retry 2 fails -> backoff doubles to 8000ms (cap)
  clock.fireAll();
  await new Promise((r) => setImmediate(r));
  assert.equal(calls, 3);
  assert.deepEqual(clock.pendingDelays(), [8000]);

  // Retry 3 fails -> stays bounded at 8000ms
  clock.fireAll();
  await new Promise((r) => setImmediate(r));
  assert.equal(calls, 4);
  assert.deepEqual(clock.pendingDelays(), [8000]);

  // Session expires on next retry -> stops scheduling retries, preserves backup, emits session_expired
  nextResponse = {ok: false, message: 'Your session ended. Sign in again.', sessionExpired: true};
  clock.fireAll();
  await new Promise((r) => setImmediate(r));
  assert.equal(calls, 5);
  assert.equal(clock.pendingCount(), 0);
  assert.equal(flusher.getState().status, 'session_expired');
  assert.equal(flusher.getState().pendingCount, 1);
  assert.equal(readMockDraftBackup(storage, sessionId, 'p1').length, 1);

  // Additional answers while session_expired are still backed up locally without restarting retries
  flusher.markDirty({itemIndex: 1, selectedIndices: [2], confidence: null, marked: false, visited: true});
  assert.equal(clock.pendingCount(), 0);
  assert.equal(flusher.getState().status, 'session_expired');
  assert.equal(flusher.getState().pendingCount, 2);
  assert.equal(readMockDraftBackup(storage, sessionId, 'p1').length, 2);

  // Deadline error also stops retries (message-only fallback with exact server string)
  const clock2 = makeFakeClock();
  const deadlineFlusher = createMockAnswerFlusher({
    debounceMs: 500,
    retryBaseMs: 2000,
    maxRetryMs: 8000,
    setTimer: clock2.setTimer,
    clearTimer: clock2.clearTimer,
    saveBatch: async () => ({ok: false, message: 'Time for this section has expired.'}),
  });
  deadlineFlusher.markDirty({itemIndex: 0, selectedIndices: [0], confidence: null, marked: false, visited: true});
  await deadlineFlusher.flushNow();
  assert.equal(clock2.pendingCount(), 0);
  assert.equal(deadlineFlusher.getState().status, 'terminal_error');
  assert.equal(deadlineFlusher.getState().lastError, 'Time for this section has expired.');
});

test('flusher halts retries and emits terminal_error for every terminal mockErrorCode without triggering offline state', async () => {
  const terminalCases = [
    {
      dbMsg: 'section deadline passed',
      code: 'section_deadline_passed',
      display: 'Time for this section has expired.',
      unblocksTransition: true,
    },
    {
      dbMsg: 'mock deadline passed',
      code: 'mock_deadline_passed',
      display: 'The time limit for this mock has passed.',
      unblocksTransition: true,
    },
    {
      dbMsg: 'section is locked',
      code: 'section_locked',
      display: 'This section is locked and can no longer be edited.',
      unblocksTransition: true,
    },
    {
      dbMsg: 'mock is paused',
      code: 'mock_paused',
      display: 'This mock is currently paused. Resume it before continuing.',
      unblocksTransition: false,
    },
    {
      dbMsg: 'mock already submitted',
      code: 'mock_submitted',
      display: 'This mock has already been submitted.',
      unblocksTransition: false,
    },
    {
      dbMsg: 'mock already discarded',
      code: 'mock_discarded',
      display: 'This mock session has already been discarded.',
      unblocksTransition: false,
    },
    {
      dbMsg: 'mock session not found',
      code: 'mock_not_found',
      display: 'That mock session could not be found.',
      unblocksTransition: false,
    },
  ];

  assert.equal(isMockDeadlineError('Time for this section has expired.'), true);
  assert.equal(isMockDeadlineError('The time limit for this mock has passed.'), true);
  assert.equal(isMockDeadlineError('The time limit for this section has passed.'), false);
  assert.equal(isMockDeadlineError('Network drop'), false);

  for (const tc of terminalCases) {
    assert.equal(isTerminalMockErrorCode(tc.code), true, `expected ${tc.code} to be terminal`);

    const clock = makeFakeClock();
    const emitted = [];
    let calls = 0;
    const flusher = createMockAnswerFlusher({
      debounceMs: 500,
      retryBaseMs: 2000,
      maxRetryMs: 8000,
      onStateChange: (s) => emitted.push(s),
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
      saveBatch: async () => {
        calls++;
        return {ok: false, message: tc.display, mockErrorCode: tc.code};
      },
    });

    flusher.markDirty({itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: false, visited: true});
    const res = await flusher.drain();

    assert.equal(calls, 1);
    assert.equal(res.ok, false);
    assert.equal(res.message, tc.display);
    assert.equal(res.mockErrorCode, tc.code);
    assert.equal(clock.pendingCount(), 0, `${tc.dbMsg} must schedule zero retry timers`);
    assert.equal(flusher.getState().status, 'terminal_error');
    assert.equal(flusher.getState().mockErrorCode, tc.code);
    assert.equal(flusher.getState().lastError, tc.display);
    assert.equal(emitted.some((s) => s.status === 'unsaved'), false, `${tc.dbMsg} must not emit unsaved`);
    assert.equal(canProceedPastFlushFailure(res), tc.unblocksTransition);

    // Subsequent edits after a terminal error must not restart debounce or retry timers
    flusher.markDirty({itemIndex: 1, selectedIndices: [2], confidence: null, marked: false, visited: true});
    assert.equal(clock.pendingCount(), 0, `${tc.dbMsg} must not restart timers on subsequent markDirty`);
    assert.equal(flusher.getState().status, 'terminal_error');
    assert.equal(flusher.getState().mockErrorCode, tc.code);
  }

  // Transient network errors remain blocked for transitions and do not match terminal codes
  assert.equal(isTerminalMockErrorCode('network_error'), false);
  assert.equal(canProceedPastFlushFailure({ok: false, message: 'Could not reach Recall.'}), false);
});

test('source-level contract: student-actions maps all 7 terminal mock errors and ServerMockFlow unblocks expired transitions', () => {
  const actionsSrc = readFileSync(new URL('../app/student-actions.ts', import.meta.url), 'utf8');
  for (const [dbMsg, code] of [
    ['section deadline passed', 'section_deadline_passed'],
    ['mock deadline passed', 'mock_deadline_passed'],
    ['section is locked', 'section_locked'],
    ['mock is paused', 'mock_paused'],
    ['mock already submitted', 'mock_submitted'],
    ['mock already discarded', 'mock_discarded'],
    ['mock session not found', 'mock_not_found'],
  ]) {
    assert.match(
      actionsSrc,
      new RegExp(`'${dbMsg}'\\s*:\\s*'${code}'`),
      `app/student-actions.ts must map '${dbMsg}' to '${code}'`,
    );
  }

  const flowSrc = readFileSync(new URL('../components/student/ServerMockFlow.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(
    flowSrc,
    /const isDeadlineError\s*=/,
    'ServerMockFlow.tsx must not duplicate local isDeadlineError string check',
  );
  assert.match(flowSrc, /canProceedPastFlushFailure\(flushed\)/);
  assert.match(
    flowSrc,
    /act\.submitMockAction\(activeSession\.sessionId\)[\s\S]{0,60}\{allowExpiredFlush:\s*true\}/,
    'finishMock must allow proceeding past expired flush failure',
  );
  assert.match(
    flowSrc,
    /act\.advanceMockSectionAction\(activeSession\.sessionId,\s*activeSession\.activeSectionIndex\)[\s\S]{0,60}\{allowExpiredFlush:\s*true\}/,
    'advanceSection must allow proceeding past expired flush failure',
  );
  assert.doesNotMatch(
    flowSrc,
    /act\.pauseMockAction\(activeSession\.sessionId\)[\s\S]{0,60}allowExpiredFlush:\s*true/,
    'suspendMock must remain blocked on flush failure',
  );
  assert.match(
    flowSrc,
    /onBeforeUnload[\s\S]{0,120}status === 'terminal_error'/,
    'beforeunload guard must not block navigation after a terminal mock error',
  );
});

test('flusher handles localStorage quota/blocked errors gracefully and mergeMockDraftIntoItems scopes to active section', async () => {
  const brokenStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
    removeItem() {
      throw new Error('SecurityError');
    },
  };
  const sessionId = '33333333-3333-4333-8333-333333333333';
  assert.deepEqual(readMockDraftBackup(brokenStorage, sessionId, 'p1'), []);
  clearMockDraftBackup(brokenStorage, sessionId, 'p1');

  const flusher = createMockAnswerFlusher({
    storage: brokenStorage,
    sessionId,
    profileScope: 'p1',
    saveBatch: async () => ({ok: true}),
  });
  flusher.markDirty({itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: false, visited: true});
  const res = await flusher.flushNow();
  assert.equal(res.ok, true);
  assert.equal(flusher.dirtySize(), 0);

  // mergeMockDraftIntoItems applies only active section entries and preserves higher elapsedMs/changeCount
  const serverItems = [
    {itemIndex: 0, selectedIndices: [0], confidence: null, marked: false, visited: true, elapsedMs: 10000, changeCount: 0},
    {itemIndex: 1, selectedIndices: [], confidence: null, marked: false, visited: false, elapsedMs: 5000, changeCount: 1},
    {itemIndex: 2, selectedIndices: [], confidence: null, marked: false, visited: false, elapsedMs: 0, changeCount: 0},
  ];
  const backup = [
    {itemIndex: 0, selectedIndices: [3], confidence: 'sure', marked: true, visited: true, elapsedMs: 15000, changeCount: 2},
    {itemIndex: 1, selectedIndices: [2], confidence: 'unsure', marked: true, visited: true, elapsedMs: 3000, changeCount: 0},
    {itemIndex: 2, selectedIndices: [1], confidence: 'guess', marked: false, visited: true, elapsedMs: 8000, changeCount: 1},
  ];
  const {items: merged, applied} = mergeMockDraftIntoItems(serverItems, backup, {startIndex: 1, endIndex: 3});
  assert.equal(applied.length, 2);
  // Item 0 is in locked section (< startIndex 1), so untouched
  assert.deepEqual(merged[0].selectedIndices, [0]);
  // Item 1 gets draft selection, keeps max elapsedMs (5000) and max changeCount (1)
  assert.deepEqual(merged[1].selectedIndices, [2]);
  assert.equal(merged[1].confidence, 'unsure');
  assert.equal(merged[1].marked, true);
  assert.equal(merged[1].elapsedMs, 5000);
  assert.equal(merged[1].changeCount, 1);
  // Item 2 gets draft selection and elapsedMs
  assert.deepEqual(merged[2].selectedIndices, [1]);
  assert.equal(merged[2].elapsedMs, 8000);
});

async function createPgliteWithMigrations() {
  const db = new PGlite();
  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  for (const file of (await readdir('postgres/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }
  return db;
}

test('traps.save_mock_answers SQL RPC validates identically to save_mock_answer and grades with exact parity', async (t) => {
  const db = await createPgliteWithMigrations();
  t.after(async () => {
    await db.close();
  });

  const as = (who, role, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: who})]);
      return tx.query(sql, args);
    });
  const call = async (who, expr, args = [], role = 'recall_web') =>
    (await as(who, role, `select ${expr} as r`, args)).rows[0].r;
  const newId = async (role) => {
    const id = crypto.randomUUID();
    await db.query('insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())', [id, role]);
    return id;
  };

  // Seed 200 published questions through the gate tables so traps.start_mock('ini-cet') serves 200 items.
  const studentA = await newId('student');
  const studentB = await newId('student');
  const reviewer = await newId('reviewer');
  const reviewer2 = await newId('reviewer');
  const lead = await newId('lead_reviewer');

  await db.query(`
    insert into traps.concepts (concept_id, subject, title, aliases)
    values ('MED-bench-1', 'Medicine', 'Bench Medicine', '{}'),
           ('PHR-bench-1', 'Pharmacology', 'Bench Pharm', '{}')
  `);
  await db.query(`
    with nums as (select generate_series(1, 200) as n),
    ins_items as (
      insert into gate.items (kind, tier, purpose)
      select 'question', 'C', 'normal' from nums
      returning id
    ),
    numbered_items as (
      select id, row_number() over () as n from ins_items
    )
    insert into gate.versions (item_id, body)
    select ni.id, jsonb_build_object(
      'itemId', 'BENCH-' || ni.n,
      'conceptId', case when ni.n % 2 = 0 then 'MED-bench-1' else 'PHR-bench-1' end,
      'title', 'Bench Q ' || ni.n,
      'stem', 'Bench stem ' || ni.n,
      'options', jsonb_build_array(
        jsonb_build_object('text', 'Opt A', 'rationale', 'Rat A'),
        jsonb_build_object('text', 'Opt B', 'rationale', 'Rat B'),
        jsonb_build_object('text', 'Opt C', 'rationale', 'Rat C'),
        jsonb_build_object('text', 'Opt D', 'rationale', 'Rat D')
      ),
      'answerIndex', 1,
      'anchors', '[]'::jsonb
    )
    from numbered_items ni
  `);
  await db.query(`
    update gate.items i
    set current_version_id = v.id
    from gate.versions v
    where v.item_id = i.id
  `);
  await db.query(`
    insert into gate.reviews (version_id, reviewer_id, lead_at_review, decision, rationale)
    select v.id, $1::uuid, false, 'approve', 'Bench reviewed 1' from gate.versions v
    union all
    select v.id, $2::uuid, false, 'approve', 'Bench reviewed 2' from gate.versions v
  `, [reviewer, reviewer2]);
  await db.query(`
    insert into gate.rights_attestations (version_id, lead_id, evidence)
    select v.id, $1::uuid, 'Bench original fixture' from gate.versions v
  `, [lead]);
  await db.query(`
    with ins_rel as (
      insert into gate.releases (created_by) values ($1::uuid) returning id
    ),
    ins_rel_items as (
      insert into gate.release_items (release_id, item_id, version_id)
      select r.id, i.id, i.current_version_id from ins_rel r cross join gate.items i
      returning release_id
    )
    insert into gate.active_release (singleton, release_id)
    select true, id from ins_rel
    on conflict (singleton) do update set release_id = excluded.release_id
  `, [lead]);
  await db.query('select traps.refresh_published(null)');

  await t.test('validation rules match traps.save_mock_answer', async () => {
    const mock = await call(studentA, 'traps.start_mock($1)', ['ini-cet']);
    assert.equal(mock.items.length, 200);

    // Non-student denied
    await assert.rejects(
      call(reviewer, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [
        mock.sessionId,
        JSON.stringify([{itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: false, visited: true}]),
      ]),
      DENIED,
    );

    // Wrong student rejected
    await assert.rejects(
      call(studentB, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [
        mock.sessionId,
        JSON.stringify([{itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: false, visited: true}]),
      ]),
      WRONG_STATE,
    );

    // Invalid batch shapes and item fields
    const badPayloads = [
      [], // empty
      {itemIndex: 0}, // not array
      Array.from({length: 201}, (_, i) => ({itemIndex: i % 200, selectedIndices: [0], confidence: 'sure', marked: false, visited: true})), // >200
      [{itemIndex: -1, selectedIndices: [1], confidence: 'sure', marked: false, visited: true}], // negative itemIndex
      [{itemIndex: 200, selectedIndices: [1], confidence: 'sure', marked: false, visited: true}], // out of range itemIndex
      [{itemIndex: 1.5, selectedIndices: [1], confidence: 'sure', marked: false, visited: true}], // non-integer itemIndex
      [{itemIndex: '0', selectedIndices: [1], confidence: 'sure', marked: false, visited: true}], // string itemIndex
      [{itemIndex: 0, selectedIndices: [1], confidence: 'maybe', marked: false, visited: true}], // invalid confidence
      [{itemIndex: 0, selectedIndices: [12], confidence: 'sure', marked: false, visited: true}], // option >= 12
      [{itemIndex: 0, selectedIndices: [-1], confidence: 'sure', marked: false, visited: true}], // negative option
      [{itemIndex: 0, selectedIndices: 'bad', confidence: 'sure', marked: false, visited: true}], // non-array selectedIndices
      [{itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: 'yes', visited: true}], // non-boolean marked
      [{itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: false, visited: 1}], // non-boolean visited
    ];
    for (const payload of badPayloads) {
      await assert.rejects(
        call(studentA, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [mock.sessionId, JSON.stringify(payload)]),
        INVALID,
        `expected 22023 for ${JSON.stringify(payload).slice(0, 100)}`,
      );
    }

    // Valid batch with duplicate itemIndex: last entry wins
    const res = await call(studentA, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [
      mock.sessionId,
      JSON.stringify([
        {itemIndex: 0, selectedIndices: [0], confidence: 'guess', marked: false, visited: true},
        {itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: true, visited: true},
        {itemIndex: 1, selectedIndices: [2, 0, 2], confidence: 'unsure', marked: false, visited: true},
      ]),
    ]);
    assert.equal(res.ok, true);
    assert.equal(res.savedCount, 2);

    const rows = (await db.query('select item_index, selected_indices, confidence, marked, visited from traps.mock_answers where session_id = $1 order by item_index', [mock.sessionId])).rows;
    assert.deepEqual(rows, [
      {item_index: 0, selected_indices: [1], confidence: 'sure', marked: true, visited: true},
      {item_index: 1, selected_indices: [0, 2], confidence: 'unsure', marked: false, visited: true},
    ]);

    // Within 60s grace window after deadline: succeeds
    await db.query("update traps.mock_sessions set deadline_at = clock_timestamp() - interval '30 seconds' where id = $1", [mock.sessionId]);
    const graceRes = await call(studentA, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [
      mock.sessionId,
      JSON.stringify([{itemIndex: 2, selectedIndices: [1], confidence: 'guess', marked: false, visited: true}]),
    ]);
    assert.equal(graceRes.ok, true);

    // Past 60s grace window: rejected with 55000 (mock deadline passed)
    await db.query("update traps.mock_sessions set deadline_at = clock_timestamp() - interval '90 seconds' where id = $1", [mock.sessionId]);
    await assert.rejects(
      call(studentA, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [
        mock.sessionId,
        JSON.stringify([{itemIndex: 3, selectedIndices: [1], confidence: 'sure', marked: false, visited: true}]),
      ]),
      WRONG_STATE,
    );

    // Restore deadline, submit, verify post-submit save rejected
    await db.query("update traps.mock_sessions set deadline_at = clock_timestamp() + interval '1 hour' where id = $1", [mock.sessionId]);
    await call(studentA, 'traps.submit_mock($1::uuid)', [mock.sessionId]);
    await assert.rejects(
      call(studentA, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [
        mock.sessionId,
        JSON.stringify([{itemIndex: 0, selectedIndices: [0], confidence: 'sure', marked: false, visited: true}]),
      ]),
      WRONG_STATE,
    );
  });

  await t.test('before vs after benchmark: 200 questions x 3 rapid clicks + immediate submit', async () => {
    // Deterministic 3-click sequence per question for 200 questions:
    // click 1: pick option, click 2: change option or set confidence, click 3: toggle mark or finalize confidence
    const finalAnswerFor = (i) => ({
      itemIndex: i,
      selectedIndices: [i % 3 === 0 ? 1 : 0], // option 1 is correct on every bench question
      confidence: i % 3 === 0 ? 'sure' : i % 3 === 1 ? 'unsure' : 'guess',
      marked: i % 5 === 0,
      visited: true,
    });

    // BEFORE: unthrottled save_mock_answer on every click (600 calls + 1 submit)
    const beforeStudent = await newId('student');
    const beforeSession = await call(beforeStudent, 'traps.start_mock($1)', ['ini-cet']);
    let beforeActionCalls = 0;
    let beforeTxCount = 0;
    let beforeLockCount = 0;

    for (let i = 0; i < 200; i++) {
      if (i > 0 && i % 50 === 0) {
        await call(beforeStudent, 'traps.advance_mock_section($1::uuid, $2)', [beforeSession.sessionId, (i / 50) - 1]);
      }
      const fin = finalAnswerFor(i);
      const clicks = [
        {selectedIndices: [2], confidence: null, marked: false, visited: true},
        {selectedIndices: fin.selectedIndices, confidence: fin.confidence, marked: false, visited: true},
        {selectedIndices: fin.selectedIndices, confidence: fin.confidence, marked: fin.marked, visited: true},
      ];
      for (const c of clicks) {
        beforeActionCalls++;
        beforeTxCount++;
        beforeLockCount++;
        await call(beforeStudent, 'traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)', [
          beforeSession.sessionId, i, c.selectedIndices, c.confidence, c.marked, c.visited,
        ]);
      }
    }
    const beforeResult = await call(beforeStudent, 'traps.submit_mock($1::uuid)', [beforeSession.sessionId]);

    // AFTER: coalesced dirty-map flusher + batched traps.save_mock_answers + submit drain barrier
    // Simulate answering 200 questions with 3 rapid clicks each, flushing every 5 questions (debounce/nav) + immediate submit on Q200
    const afterStudent = await newId('student');
    const afterSession = await call(afterStudent, 'traps.start_mock($1)', ['ini-cet']);
    const clock = makeFakeClock();
    let afterActionCalls = 0;
    let afterTxCount = 0;
    let afterLockCount = 0;
    let activeInFlight = 0;
    let maxConcurrentLocks = 0;

    const flusher = createMockAnswerFlusher({
      debounceMs: 500,
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
      saveBatch: async (answers) => {
        activeInFlight++;
        maxConcurrentLocks = Math.max(maxConcurrentLocks, activeInFlight);
        afterActionCalls++;
        afterTxCount++;
        afterLockCount++;
        try {
          const r = await call(afterStudent, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [
            afterSession.sessionId,
            JSON.stringify(answers),
          ]);
          return {ok: Boolean(r?.ok)};
        } finally {
          activeInFlight--;
        }
      },
    });

    for (let i = 0; i < 200; i++) {
      if (i > 0 && i % 50 === 0) {
        const sectionDrained = await flusher.drain();
        assert.equal(sectionDrained.ok, true);
        await call(afterStudent, 'traps.advance_mock_section($1::uuid, $2)', [afterSession.sessionId, (i / 50) - 1]);
      }
      const fin = finalAnswerFor(i);
      flusher.markDirty({itemIndex: i, selectedIndices: [2], confidence: null, marked: false, visited: true});
      flusher.markDirty({itemIndex: i, selectedIndices: fin.selectedIndices, confidence: fin.confidence, marked: false, visited: true});
      flusher.markDirty({itemIndex: i, selectedIndices: fin.selectedIndices, confidence: fin.confidence, marked: fin.marked, visited: true});
      // Flush at debounce window boundaries (every 5 questions), leaving the last question unflushed until immediate submit
      if ((i + 1) % 5 === 0 && i < 199) {
        clock.fireAll();
      }
    }

    // Immediate submit after Q200's 3rd click -> drain() flushes remaining dirty entries before submit_mock
    const drained = await flusher.drain();
    assert.equal(drained.ok, true);
    const afterResult = await call(afterStudent, 'traps.submit_mock($1::uuid)', [afterSession.sessionId]);

    const reductionPct = Math.round(((beforeActionCalls - afterActionCalls) / beforeActionCalls) * 1000) / 10;
    console.info(
      `[mock-answer-batch benchmark] BEFORE: ${beforeActionCalls} action calls, ${beforeTxCount} tx, ${beforeLockCount} FOR UPDATE locks | ` +
      `AFTER: ${afterActionCalls} action calls, ${afterTxCount} tx, ${afterLockCount} FOR UPDATE locks (${reductionPct}% reduction, maxConcurrentLocks=${maxConcurrentLocks})`,
    );

    assert.equal(beforeActionCalls, 600);
    assert.ok(afterActionCalls <= 40, `expected <=40 batched calls, got ${afterActionCalls}`);
    assert.ok(reductionPct > 75, `expected >75% reduction, got ${reductionPct}%`);
    assert.equal(maxConcurrentLocks, 1);

    // Exact grading & confidence parity across all 200 items
    assert.equal(afterResult.answered, beforeResult.answered);
    assert.equal(afterResult.correct, beforeResult.correct);
    assert.equal(afterResult.wrong, beforeResult.wrong);
    assert.equal(afterResult.skipped, beforeResult.skipped);
    assert.equal(afterResult.score, beforeResult.score);
    assert.deepEqual(afterResult.byConfidence, beforeResult.byConfidence);
    assert.deepEqual(afterResult.guessAccuracy, beforeResult.guessAccuracy);
    assert.equal(afterResult.confidentMisses.count, beforeResult.confidentMisses.count);
  });

  await t.test('expired section past 15s grace halts flusher retries and unblocks advance_mock_section and submit_mock', async () => {
    const expStudent = await newId('student');
    const expMock = await call(expStudent, 'traps.start_mock($1)', ['ini-cet']);
    assert.ok(expMock.sections.length > 1, 'expected multi-section mock');

    // Expire section 0 past the 15-second grace window
    const expiredAt = new Date(Date.now() - 30_000).toISOString();
    await db.query(
      `update traps.mock_sessions
       set sections = jsonb_set(sections, '{0,deadlineAt}', to_jsonb($2::text))
       where id = $1`,
      [expMock.sessionId, expiredAt],
    );

    const clock = makeFakeClock();
    const flusher = createMockAnswerFlusher({
      debounceMs: 500,
      retryBaseMs: 2000,
      maxRetryMs: 8000,
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
      saveBatch: async (answers) => {
        try {
          await call(expStudent, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [
            expMock.sessionId,
            JSON.stringify(answers),
          ]);
          return {ok: true};
        } catch (err) {
          if (err?.code === '55000' && err?.message === 'section deadline passed') {
            return {
              ok: false,
              message: 'Time for this section has expired.',
              mockErrorCode: 'section_deadline_passed',
            };
          }
          throw err;
        }
      },
    });

    flusher.markDirty({itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: false, visited: true});
    const drained = await flusher.drain();
    assert.equal(drained.ok, false);
    assert.equal(drained.mockErrorCode, 'section_deadline_passed');
    assert.equal(clock.pendingCount(), 0);
    assert.equal(flusher.getState().status, 'terminal_error');
    assert.equal(canProceedPastFlushFailure(drained), true);

    // Transition proceeds cleanly to section 1 and final submit succeeds
    const advanced = await call(expStudent, 'traps.advance_mock_section($1::uuid, $2)', [expMock.sessionId, 0]);
    assert.equal(advanced.activeSectionIndex, 1);
    const submitted = await call(expStudent, 'traps.submit_mock($1::uuid)', [expMock.sessionId]);
    assert.equal(submitted.sessionId, expMock.sessionId);
  });
});
