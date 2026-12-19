import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {
  claimsSql,
  errorCode,
  isConnectionOrProtocolError,
  runVerifiedPipelined,
} from '../lib/session-pipeline.ts';

const USER_ID = '11111111-2222-3333-4444-555555555555';

function pgError(message, code) {
  const err = new Error(message);
  if (code !== undefined) err.code = code;
  return err;
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return {promise, resolve, reject};
}

test('runVerifiedPipelined dispatches all three queries synchronously before awaiting settlement', async () => {
  const calls = [];
  const gates = [deferred(), deferred(), deferred()];
  const released = [];
  const hooks = [];

  const client = {
    _queryable: true,
    _txStatus: 'I',
    query(text, values) {
      const idx = calls.length;
      calls.push({text, values});
      return gates[idx].promise;
    },
    release(err) {
      released.push(err);
    },
  };

  const pending = runVerifiedPipelined(
    async () => client,
    USER_ID,
    'with cte as (select $1::int as n) select n as r from cte',
    [7],
    {
      onConnected: () => hooks.push('connected'),
      onSettled: () => hooks.push('settled'),
    },
  );

  // Yield one microtask so `await connect()` finishes; all 3 queries must be queued immediately.
  await Promise.resolve();
  assert.equal(calls.length, 3, 'all three queries should be dispatched synchronously without intermediate awaits');
  assert.equal(calls[0].text, `begin; ${claimsSql(USER_ID)}`);
  assert.equal(calls[0].values, undefined);
  assert.equal(calls[1].text, 'with cte as (select $1::int as n) select n as r from cte');
  assert.deepEqual(calls[1].values, [7]);
  assert.equal(calls[2].text, 'commit');
  assert.equal(calls[2].values, undefined);
  assert.deepEqual(hooks, ['connected']);
  assert.deepEqual(released, []);

  gates[0].resolve({rows: []});
  gates[1].resolve({rows: [{r: 7}]});
  gates[2].resolve({rows: [], command: 'COMMIT'});

  const result = await pending;
  assert.deepEqual(result, {rows: [{r: 7}]});
  assert.deepEqual(hooks, ['connected', 'settled']);
  assert.deepEqual(released, [false]);
});

test('runVerifiedPipelined rethrows exact SQL error from statement 2 without rollback when commit resolves as rollback', async () => {
  for (const code of ['42501', '55000', '42883']) {
    const calls = [];
    const released = [];
    const sqlErr = pgError(`sql error ${code}`, code);

    const client = {
      _queryable: true,
      _txStatus: 'I',
      query(text, values) {
        calls.push({text, values});
        if (calls.length === 1) return Promise.resolve({rows: []});
        if (calls.length === 2) return Promise.reject(sqlErr);
        // In PostgreSQL, COMMIT on an aborted transaction rolls back and succeeds with command 'ROLLBACK'.
        return Promise.resolve({rows: [], command: 'ROLLBACK'});
      },
      release(err) {
        released.push(err);
      },
    };

    await assert.rejects(
      () => runVerifiedPipelined(async () => client, USER_ID, 'select traps.answer($1)', ['x']),
      err => err === sqlErr && errorCode(err) === code,
    );

    assert.equal(calls.length, 3, 'should not issue an extra rollback when commit already resolved');
    assert.deepEqual(released, [false], 'SQL error should release client cleanly without evicting it');
  }
});

test('runVerifiedPipelined issues rollback when begin succeeded and commit rejected with a SQL error', async () => {
  const calls = [];
  const released = [];
  const stmtErr = pgError('permission denied', '42501');
  const commitErr = pgError('tx aborted', '25P02');

  const client = {
    _queryable: true,
    _txStatus: 'E',
    query(text, values) {
      calls.push({text, values});
      if (calls.length === 1) return Promise.resolve({rows: []});
      if (calls.length === 2) return Promise.reject(stmtErr);
      if (calls.length === 3) return Promise.reject(commitErr);
      return Promise.resolve({rows: [], command: 'ROLLBACK'});
    },
    release(err) {
      released.push(err);
    },
  };

  await assert.rejects(
    () => runVerifiedPipelined(async () => client, USER_ID, 'select traps.answer($1)', ['x']),
    err => err === stmtErr,
  );

  assert.equal(calls.length, 4);
  assert.equal(calls[3].text, 'rollback');
  assert.deepEqual(released, [false]);
});

test('runVerifiedPipelined marks broken = true when rollback itself fails', async () => {
  const calls = [];
  const released = [];
  const commitErr = pgError('serialization failure', '40001');

  const client = {
    _queryable: true,
    _txStatus: 'E',
    query(text) {
      calls.push(text);
      if (calls.length === 3) return Promise.reject(commitErr);
      if (calls.length === 4) return Promise.reject(new Error('socket closed'));
      return Promise.resolve({rows: []});
    },
    release(err) {
      released.push(err);
    },
  };

  await assert.rejects(
    () => runVerifiedPipelined(async () => client, USER_ID, 'select 1 where $1', [true]),
    err => err === commitErr,
  );

  assert.equal(calls[3], 'rollback');
  assert.deepEqual(released, [true]);
});

test('runVerifiedPipelined marks broken = true and skips rollback on connection or protocol errors', async () => {
  for (const connErr of [
    new Error('Query read timeout'),
    pgError('read ECONNRESET', 'ECONNRESET'),
    pgError('connection failure', '08006'),
    pgError('terminating connection due to administrator command', '57P01'),
  ]) {
    const calls = [];
    const released = [];
    const client = {
      _queryable: false,
      query(text) {
        calls.push(text);
        if (calls.length === 1) return Promise.resolve({rows: []});
        return Promise.reject(connErr);
      },
      release(err) {
        released.push(err);
      },
    };

    assert.equal(isConnectionOrProtocolError(connErr), true);
    await assert.rejects(
      () => runVerifiedPipelined(async () => client, USER_ID, 'select $1', [1]),
      err => err === connErr,
    );
    assert.equal(calls.length, 3, 'should not attempt rollback on a broken connection');
    assert.deepEqual(released, [true]);
  }
});

test('runVerifiedPipelined marks broken = true if client.query throws synchronously during dispatch', async () => {
  const released = [];
  const syncErr = new TypeError('sync dispatch failure');
  const client = {
    _queryable: true,
    query(text) {
      if (text.startsWith('begin;')) return Promise.reject(new Error('later rejection'));
      throw syncErr;
    },
    release(err) {
      released.push(err);
    },
  };

  await assert.rejects(
    () => runVerifiedPipelined(async () => client, USER_ID, 'select $1', [1]),
    err => err === syncErr,
  );
  assert.deepEqual(released, [true]);
});

test('runVerifiedPipelined validates userId before connecting', async () => {
  let connected = false;
  await assert.rejects(
    () => runVerifiedPipelined(async () => { connected = true; throw new Error('should not connect'); }, 'not-a-uuid', 'select $1', [1]),
    /invalid user id/,
  );
  assert.equal(connected, false);
});

test('runVerifiedPipelined attaches client error listener during checkout and removes it only on healthy release', async () => {
  const listeners = new Set();
  const released = [];
  const client = {
    _queryable: true,
    on(event, fn) { if (event === 'error') listeners.add(fn); },
    removeListener(event, fn) { if (event === 'error') listeners.delete(fn); },
    query() { return Promise.resolve({rows: [{ok: true}]}); },
    release(err) { released.push(err); },
  };

  await runVerifiedPipelined(async () => client, USER_ID, 'select $1 as ok', [true]);
  assert.equal(listeners.size, 0, 'listener should be removed on healthy release');
  assert.deepEqual(released, [false]);

  const brokenClient = {
    _queryable: true,
    on(event, fn) { if (event === 'error') listeners.add(fn); },
    removeListener(event, fn) { if (event === 'error') listeners.delete(fn); },
    query() {
      for (const fn of listeners) fn(new Error('Connection terminated unexpectedly'));
      return Promise.reject(new Error('Query read timeout'));
    },
    release(err) { released.push(err); },
  };

  await assert.rejects(
    () => runVerifiedPipelined(async () => brokenClient, USER_ID, 'select $1', [1]),
    /Query read timeout/,
  );
  assert.equal(listeners.size, 1, 'listener should stay attached on evicted client to absorb late socket close errors');
  assert.deepEqual(released, [false, true]);
});

test('pool configuration and single-statement caller routing contracts', () => {
  const sessionSrc = readFileSync('lib/session.ts', 'utf8');
  assert.match(sessionSrc, /const authDb\s*=\s*new Pool\(\{[^}]*pipeline\s*:\s*false[^}]*\}\)/);
  assert.match(sessionSrc, /const reviewDb\s*=\s*new Pool\(\{[^}]*pipeline\s*:\s*true[^}]*\}\)/);

  const trapsSrc = readFileSync('lib/traps.ts', 'utf8');
  assert.doesNotMatch(trapsSrc, /\basVerified\s*\(/);
  assert.match(trapsSrc, /\basVerifiedPipelined\b/);
  assert.match(trapsSrc, /\basVerifiedOnce\b/);

  for (const file of [
    'app/question-issue-actions.ts',
    'app/api/released-concept-labels/route.ts',
  ]) {
    const src = readFileSync(file, 'utf8');
    assert.doesNotMatch(src, /\basVerified\s*\(/, `${file} should use asVerifiedPipelined`);
    assert.match(src, /\basVerifiedPipelined\s*[<(]/, `${file} should call asVerifiedPipelined`);
  }

  const exportSrc = readFileSync('app/(student)/settings/export/route.ts', 'utf8');
  assert.doesNotMatch(exportSrc, /\basVerified\s*\(/);
  assert.match(exportSrc, /\basVerifiedOnce\s*[<(]/);
});
