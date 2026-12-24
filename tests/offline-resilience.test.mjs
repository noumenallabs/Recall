import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createResilient} from '../lib/resilient-action.ts';
import {formatReconnectSyncAnnouncement, shouldEnqueueAnswerFailure} from '../lib/practice-session.mjs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('createResilient retries once on transport error and succeeds if second attempt resolves', async () => {
  let calls = 0;
  let onSuccessCalls = 0;
  const wrapped = createResilient(
    async () => {
      calls += 1;
      if (calls === 1) throw new TypeError('Failed to fetch');
      return {ok: true, data: 42};
    },
    {onSuccess: () => { onSuccessCalls += 1; }, retryDelayMs: 0},
  );

  const res = await wrapped();
  assert.deepEqual(res, {ok: true, data: 42});
  assert.equal(calls, 2);
  assert.equal(onSuccessCalls, 1);
});

test('createResilient sets networkError: true on exhausted transport retries and skips onSuccess', async () => {
  let calls = 0;
  let onSuccessCalls = 0;
  const wrapped = createResilient(
    async () => {
      calls += 1;
      throw new TypeError('network down');
    },
    {onSuccess: () => { onSuccessCalls += 1; }, retryDelayMs: 0},
  );

  const res = await wrapped();
  assert.equal(calls, 2);
  assert.equal(onSuccessCalls, 0);
  assert.equal(res.ok, false);
  assert.equal(res.networkError, true);
  assert.equal(res.versionSkew, undefined);
});

test('createResilient honors noRetry and returns networkError: true after a single failure', async () => {
  let calls = 0;
  const wrapped = createResilient(
    async () => {
      calls += 1;
      throw new TypeError('network down');
    },
    {noRetry: true, retryDelayMs: 0},
  );

  const res = await wrapped();
  assert.equal(calls, 1);
  assert.equal(res.ok, false);
  assert.equal(res.networkError, true);
});

test('createResilient sets versionSkew: true immediately on server-action mismatch without retrying or setting networkError', async () => {
  let calls = 0;
  const wrapped = createResilient(
    async () => {
      calls += 1;
      throw new Error('Failed to find Server Action "abc123"');
    },
    {retryDelayMs: 0},
  );

  const res = await wrapped();
  assert.equal(calls, 1);
  assert.equal(res.ok, false);
  assert.equal(res.versionSkew, true);
  assert.equal(res.networkError, undefined);
});

test('createResilient preserves non-transient server failures without setting networkError or versionSkew', async () => {
  let onSuccessCalls = 0;
  const wrapped = createResilient(
    async () => ({ok: false, message: 'Daily limit reached.'}),
    {onSuccess: () => { onSuccessCalls += 1; }, retryDelayMs: 0},
  );

  const res = await wrapped();
  assert.deepEqual(res, {ok: false, message: 'Daily limit reached.'});
  assert.equal(onSuccessCalls, 0);
});

test('shouldEnqueueAnswerFailure queues only networkError and sessionExpired failures', () => {
  assert.deepEqual(
    shouldEnqueueAnswerFailure({ok: false, networkError: true}),
    {enqueue: true, sessionExpired: false, networkError: true},
  );
  assert.deepEqual(
    shouldEnqueueAnswerFailure({ok: false, sessionExpired: true}),
    {enqueue: true, sessionExpired: true, networkError: false},
  );
  assert.deepEqual(
    shouldEnqueueAnswerFailure({ok: false, versionSkew: true, networkError: true}),
    {enqueue: false, sessionExpired: false, networkError: false},
  );
  assert.deepEqual(
    shouldEnqueueAnswerFailure({ok: false, message: 'Validation failed'}),
    {enqueue: false, sessionExpired: false, networkError: false},
  );
  assert.deepEqual(
    shouldEnqueueAnswerFailure({ok: true}),
    {enqueue: false, sessionExpired: false, networkError: false},
  );
});

test('QuizFlow, StudyFlow, and HuntFlow delegate answer failures to session.handleAnswerFailure without unreachable catch queueing', () => {
  for (const file of [
    'components/student/QuizFlow.tsx',
    'components/student/StudyFlow.tsx',
    'components/student/HuntFlow.tsx',
  ]) {
    const content = src(file);
    assert.match(content, /session\.handleAnswerFailure\(payload,\s*r\)/, `${file} should call session.handleAnswerFailure`);
    assert.doesNotMatch(
      content,
      /catch\s*\{[\s\S]{0,200}enqueueOfflineAnswer/,
      `${file} should not rely on an unreachable catch block to enqueue offline answers`,
    );
  }
});

test('StudentShell mounts ProfileScope before PwaManager and OfflineQueueFlusher and is used on Home and student layout', () => {
  const shell = src('components/student/StudentShell.tsx');
  const profileIdx = shell.indexOf('<ProfileScope');
  const pwaIdx = shell.indexOf('<PwaManager');
  const flusherIdx = shell.indexOf('<OfflineQueueFlusher');
  assert.ok(profileIdx >= 0 && pwaIdx > profileIdx && flusherIdx > profileIdx, 'ProfileScope mounts before PwaManager and OfflineQueueFlusher');

  const home = src('app/page.tsx');
  assert.match(home, /<StudentShell showGuide=\{obOn\}>/);
  assert.match(home, /<Landing /);
  assert.match(home, /redirect\(query\.size \? `\/review\?\$\{query\}` : '\/review'\)/);
  assert.match(src('app/(student)/layout.tsx'), /<StudentShell showGuide=\{onboardingEnabled\(\)\}>/);
});

test('formatReconnectSyncAnnouncement formats singular, plural, version-changed, combined, and empty sync outcomes', () => {
  assert.equal(
    formatReconnectSyncAnnouncement({rightCount: 1, wrongCount: 0, versionChangedCount: 0}),
    'Synced 1 queued answer: 1 right, 0 wrong.',
  );
  assert.equal(
    formatReconnectSyncAnnouncement({rightCount: 0, wrongCount: 1, versionChangedCount: 0}),
    'Synced 1 queued answer: 0 right, 1 wrong.',
  );
  assert.equal(
    formatReconnectSyncAnnouncement({rightCount: 2, wrongCount: 1, versionChangedCount: 0}),
    'Synced 3 queued answers: 2 right, 1 wrong.',
  );
  assert.equal(
    formatReconnectSyncAnnouncement({rightCount: 0, wrongCount: 0, versionChangedCount: 1}),
    '1 question was updated while you were offline.',
  );
  assert.equal(
    formatReconnectSyncAnnouncement({rightCount: 0, wrongCount: 0, versionChangedCount: 2}),
    '2 questions were updated while you were offline.',
  );
  assert.equal(
    formatReconnectSyncAnnouncement({rightCount: 1, wrongCount: 1, versionChangedCount: 1}),
    'Synced 2 queued answers: 1 right, 1 wrong. 1 question was updated while you were offline.',
  );
  assert.equal(
    formatReconnectSyncAnnouncement({rightCount: 0, wrongCount: 0, versionChangedCount: 0}),
    null,
  );
});
