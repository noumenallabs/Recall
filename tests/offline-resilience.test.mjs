import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createResilient} from '../lib/resilient-action.ts';
import {
  createOfflineAnswerCoordinator,
  currentProfileScope,
  shouldEnqueueAnswerFailure,
} from '../lib/offline-answer-coordinator.ts';
import {readOfflineQueue} from '../lib/offline-queue.mjs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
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

test('createResilient retries once on transport failure and returns networkError: true', async () => {
  let calls = 0;
  let succeeded = 0;
  const wrapped = createResilient(
    async () => {
      calls += 1;
      throw new TypeError('Failed to fetch');
    },
    {onSuccess: () => { succeeded += 1; }, retryDelayMs: 0},
  );

  const result = await wrapped();
  assert.equal(calls, 2);
  assert.equal(succeeded, 0);
  assert.equal(result.ok, false);
  assert.equal(result.networkError, true);
  assert.equal(result.versionSkew, undefined);
});

test('createResilient succeeds on retry and invokes onSuccess', async () => {
  let calls = 0;
  let succeeded = 0;
  const wrapped = createResilient(
    async () => {
      calls += 1;
      if (calls === 1) throw new Error('network reset');
      return {ok: true, data: {correct: true}};
    },
    {onSuccess: () => { succeeded += 1; }, retryDelayMs: 0},
  );

  const result = await wrapped();
  assert.equal(calls, 2);
  assert.equal(succeeded, 1);
  assert.deepEqual(result, {ok: true, data: {correct: true}});
});

test('createResilient classifies server-action mismatch as versionSkew without retrying', async () => {
  let calls = 0;
  const wrapped = createResilient(
    async () => {
      calls += 1;
      throw new Error('Failed to find Server Action "abc123"');
    },
    {retryDelayMs: 0},
  );

  const result = await wrapped();
  assert.equal(calls, 1);
  assert.equal(result.ok, false);
  assert.equal(result.versionSkew, true);
  assert.equal(result.networkError, undefined);
});

test('createResilient preserves non-transient server errors without setting networkError or versionSkew', async () => {
  let succeeded = 0;
  const wrapped = createResilient(
    async () => ({ok: false, message: 'You have reached today’s answer limit. Come back tomorrow.'}),
    {onSuccess: () => { succeeded += 1; }, retryDelayMs: 0},
  );

  const result = await wrapped();
  assert.equal(succeeded, 0);
  assert.equal(result.ok, false);
  assert.equal(result.networkError, undefined);
  assert.equal(result.versionSkew, undefined);
});

test('shouldEnqueueAnswerFailure only enqueues networkError and sessionExpired failures', () => {
  assert.deepEqual(shouldEnqueueAnswerFailure({ok: false, networkError: true}), {
    enqueue: true,
    sessionExpired: false,
    networkError: true,
  });
  assert.deepEqual(shouldEnqueueAnswerFailure({ok: false, sessionExpired: true}), {
    enqueue: true,
    sessionExpired: true,
    networkError: false,
  });
  assert.deepEqual(shouldEnqueueAnswerFailure({ok: false, versionSkew: true}), {
    enqueue: false,
    sessionExpired: false,
    networkError: false,
  });
  assert.deepEqual(shouldEnqueueAnswerFailure({ok: false}), {
    enqueue: false,
    sessionExpired: false,
    networkError: false,
  });
  assert.deepEqual(shouldEnqueueAnswerFailure({ok: true}), {
    enqueue: false,
    sessionExpired: false,
    networkError: false,
  });
});

test('offline answer coordinator enqueues all modes under active profile scope and replays once on concurrent flush', async () => {
  const storage = memoryStorage({'recall.profile': 'profile-xyz'});
  assert.equal(currentProfileScope(storage), 'profile-xyz');

  const coordinator = createOfflineAnswerCoordinator();
  const snapshots = [];
  const unsub = coordinator.subscribe((s) => snapshots.push(s));

  const modes = ['practice', 'retest', 'hunt', 'daily', 'diagnostic', 'recheck'];
  for (const [i, mode] of modes.entries()) {
    const payload = {
      itemId: `00000000-0000-4000-8000-00000000000${i + 1}`,
      versionId: `11111111-0000-4000-8000-00000000000${i + 1}`,
      selectedIndices: [1],
      confidence: mode === 'retest' ? null : 'sure',
      mode,
      requestKey: `22222222-0000-4000-8000-00000000000${i + 1}`,
    };
    coordinator.enqueue(payload, {storage});
    // Duplicate attempt with same requestKey must deduplicate.
    coordinator.enqueue(payload, {storage});
  }

  assert.equal(coordinator.readCount(storage), modes.length);

  const replayed = [];
  const sender = async (payload) => {
    replayed.push({requestKey: payload.requestKey, mode: payload.mode});
    await new Promise((resolve) => setTimeout(resolve, 10));
    return {ok: true};
  };

  // Simulate concurrent reconnect flush from both StudentShell (OfflineQueueFlusher) and a quiz flow.
  const [r1, r2] = await Promise.all([
    coordinator.flush(sender, {storage}),
    coordinator.flush(sender, {storage}),
  ]);

  unsub();

  assert.equal(r1.sent, modes.length);
  assert.equal(r1.remaining, 0);
  assert.deepEqual(r1, r2);
  assert.equal(replayed.length, modes.length);
  assert.deepEqual(
    replayed.map((x) => x.mode),
    modes,
  );
  assert.equal(coordinator.readCount(storage), 0);
  assert.equal(snapshots.at(-1).count, 0);
});

test('offline answer coordinator removes versionChanged items and surfaces sessionExpired during flush', async () => {
  const storage = memoryStorage({'recall.profile': 'profile-abc'});
  const coordinator = createOfflineAnswerCoordinator();
  const snapshots = [];
  coordinator.subscribe((s) => snapshots.push(s));

  coordinator.enqueue(
    {
      itemId: '00000000-0000-4000-8000-000000000011',
      versionId: '11111111-0000-4000-8000-000000000011',
      selectedIndices: [0],
      confidence: 'unsure',
      mode: 'hunt',
      requestKey: 'rk-version-changed',
    },
    {storage},
  );
  coordinator.enqueue(
    {
      itemId: '00000000-0000-4000-8000-000000000012',
      versionId: '11111111-0000-4000-8000-000000000012',
      selectedIndices: [2],
      confidence: 'guess',
      mode: 'retest',
      requestKey: 'rk-expired',
    },
    {storage},
  );

  const result = await coordinator.flush(
    async (payload) => {
      if (payload.requestKey === 'rk-version-changed') {
        return {ok: false, versionChanged: true};
      }
      return {ok: false, sessionExpired: true};
    },
    {storage},
  );

  assert.equal(result.sent, 0);
  assert.equal(result.versionChanged.length, 1);
  assert.equal(result.versionChanged[0].idempotencyKey, 'rk-version-changed');
  assert.equal(result.remaining, 1);
  assert.equal(result.sessionExpired, true);
  assert.deepEqual(
    readOfflineQueue(storage, 'profile-abc').map((x) => x.idempotencyKey),
    ['rk-expired'],
  );
  assert.equal(snapshots.at(-1).versionChangedDelta, 1);
  assert.equal(snapshots.at(-1).sessionExpired, true);
});

test('QuizFlow, StudyFlow, and HuntFlow share useOfflineAnswerQueue and OfflineQueueBanner', () => {
  for (const file of [
    'components/student/QuizFlow.tsx',
    'components/student/StudyFlow.tsx',
    'components/student/HuntFlow.tsx',
  ]) {
    const code = src(file);
    assert.match(code, /useOfflineAnswerQueue/, file);
    assert.match(code, /<OfflineQueueBanner/, file);
    assert.match(code, /shouldEnqueueAnswerFailure/, file);
    assert.match(code, /offlineQueue\.enqueue\(/, file);
  }

  // QuizFlow must not keep the unreachable catch queueing block.
  const quiz = src('components/student/QuizFlow.tsx');
  assert.doesNotMatch(quiz, /enqueueOfflineAction/);
});

test('StudentShell unifies ProfileScope, PwaManager, and OfflineQueueFlusher on Home and student sub-routes', () => {
  const shell = src('components/student/StudentShell.tsx');
  const profileIdx = shell.indexOf('<ProfileScope');
  const pwaIdx = shell.indexOf('<PwaManager');
  const flusherIdx = shell.indexOf('<OfflineQueueFlusher');
  assert.ok(profileIdx !== -1 && pwaIdx !== -1 && flusherIdx !== -1);
  assert.ok(profileIdx < pwaIdx && profileIdx < flusherIdx, 'ProfileScope must mount before PwaManager and OfflineQueueFlusher');

  const home = src('app/page.tsx');
  assert.match(home, /<StudentShell showGuide=\{obOn\}>/);
  assert.match(home, /<Landing /);
  assert.match(home, /redirect\(query\.size \? `\/review\?\$\{query\}` : '\/review'\)/);

  const layout = src('app/(student)/layout.tsx');
  assert.match(layout, /<StudentShell showGuide=\{onboardingEnabled\(\)\}>[\s\S]*\{children\}[\s\S]*<\/StudentShell>/);
});
