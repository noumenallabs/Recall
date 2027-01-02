import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readdir, readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {
  claimsSql,
  errorCode,
  isConnectionOrProtocolError,
  runVerifiedOnceBatch,
  runVerifiedPipelined,
  runVerifiedPipelinedBatch,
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
  const dbPoolsSrc = readFileSync('lib/db-pools.ts', 'utf8');
  assert.match(dbPoolsSrc, /buildPoolOptions\(connectionString,\s*cfg\.authPoolMax,\s*false,\s*cfg\)/);
  assert.match(dbPoolsSrc, /buildPoolOptions\(connectionString,\s*cfg\.reviewPoolMax,\s*true,\s*cfg\)/);
  const sessionSrc = readFileSync('lib/session.ts', 'utf8');
  assert.match(sessionSrc, /from '\.\/db-pools'/);
  assert.doesNotMatch(sessionSrc, /\bnew Pool\s*\(/);

  const trapsSrc = readFileSync('lib/traps.ts', 'utf8');
  const asVerifiedCalls = trapsSrc.match(/\basVerified\s*\(/g) ?? [];
  assert.equal(asVerifiedCalls.length, 1, 'lib/traps.ts should only use asVerified for multi-step savedBankPage');
  const savedBankPageSrc = trapsSrc.match(/export async function savedBankPage[\s\S]*?\n\}\n/)?.[0] ?? '';
  assert.match(savedBankPageSrc, /\basVerified\s*\(/);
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

  const homeSrc = readFileSync('app/page.tsx', 'utf8');
  assert.match(homeSrc, /\bhomeBundle\(/);
  assert.doesNotMatch(homeSrc, /Promise\.all\(\[\s*todayTrapSummary\(\)/);

  const progressSrc = readFileSync('app/(student)/progress/page.tsx', 'utf8');
  assert.match(progressSrc, /\bprogressBundle\(/);
  assert.doesNotMatch(progressSrc, /Promise\.all\(\[\s*progress\(\)/);

  const settingsSrc = readFileSync('app/(student)/settings/page.tsx', 'utf8');
  assert.match(settingsSrc, /\bsettingsBundle\(/);
  assert.doesNotMatch(settingsSrc, /\b(overview|studyProfile|resolvedIssuesCount|suspendedItems)\s*\(/);

  const trapsPageSrc = readFileSync('app/(student)/traps/page.tsx', 'utf8');
  assert.match(trapsPageSrc, /\btrapsBundle\(/);
  assert.doesNotMatch(trapsPageSrc, /\b(overview|recentMocks|onboardingState)\s*\(/);

  const mockSrc = readFileSync('app/(student)/mock/page.tsx', 'utf8');
  assert.match(mockSrc, /\bmockBundle\(/);
  assert.doesNotMatch(mockSrc, /\b(studentPrefs|activeMock|recentMocks)\s*\(/);

  const bankSrc = readFileSync('app/(student)/bank/page.tsx', 'utf8');
  assert.match(bankSrc, /\bbankBundle\(/);
  assert.doesNotMatch(
    bankSrc,
    /\b(bankSubjects|bankPoolSourceCounts|bankSourceCounts|getSetSize|listReleasedContrasts|studentPrefs|recentCustomRuns)\s*\(/,
  );

  const bankSubjectSrc = readFileSync('app/(student)/bank/[subject]/page.tsx', 'utf8');
  assert.match(bankSubjectSrc, /\bbankSubjectBundle\(/);
  assert.doesNotMatch(bankSubjectSrc, /\b(bankConcepts|bankPoolSourceCounts|getSetSize)\s*\(/);

  const bankPracticeSrc = readFileSync('app/(student)/bank/practice/page.tsx', 'utf8');
  assert.match(bankPracticeSrc, /\bbankPracticeBundle\(/);
  assert.doesNotMatch(bankPracticeSrc, /\b(getSetSize|bankPage)\s*\(/);

  // Verify mockBundle runs active_mock before recent_mocks(10) inside one transaction.
  const mockBundleMatch = trapsSrc.match(/export async function mockBundle\([\s\S]*?\n\}/);
  assert.ok(mockBundleMatch, 'mockBundle should exist in lib/traps.ts');
  const activeIdx = mockBundleMatch[0].indexOf('traps.active_mock()');
  const recentIdx = mockBundleMatch[0].indexOf('traps.recent_mocks(10)');
  assert.ok(activeIdx > 0 && recentIdx > activeIdx, 'mockBundle must run active_mock before recent_mocks(10)');

  // Parameterized bundles must use asVerifiedPipelinedBatch (never asVerifiedOnceBatch).
  assert.match(trapsSrc, /\basVerifiedPipelinedBatch\b/);
  for (const fnName of ['bankSubjectBundle', 'bankPracticeBundle']) {
    const fnMatch = trapsSrc.match(new RegExp(`export async function ${fnName}\\([\\s\\S]*?\\n\\}`));
    assert.ok(fnMatch, `${fnName} should exist in lib/traps.ts`);
    assert.match(fnMatch[0], /\basVerifiedPipelinedBatch\(/, `${fnName} must use asVerifiedPipelinedBatch`);
    assert.doesNotMatch(fnMatch[0], /\basVerifiedOnceBatch\(/, `${fnName} must not use asVerifiedOnceBatch`);
  }
  assert.match(trapsSrc, /select traps\.home_bundle\(/);
  assert.match(trapsSrc, /select traps\.progress_bundle\(\)/);
  assert.match(trapsSrc, /errorCode\(e\)!=='42883'/);
});

test('runVerifiedOnceBatch sends begin, claims, all statements, and commit in one query on one checkout', async () => {
  const calls = [];
  const released = [];
  const hooks = [];
  const client = {
    _queryable: true,
    query(text) {
      calls.push(text);
      return Promise.resolve([
        {rows: []},
        {rows: [{set_config: '{}'}]},
        {rows: [{r: 'a'}]},
        {rows: [{r: 'b'}]},
        {rows: []},
      ]);
    },
    release(err) {
      released.push(err);
    },
  };

  const results = await runVerifiedOnceBatch(
    async () => client,
    USER_ID,
    ['select 1 as r', 'select 2 as r'],
    {
      onConnected: () => hooks.push('connected'),
      onSettled: () => hooks.push('settled'),
    },
  );

  assert.equal(calls.length, 1);
  assert.equal(calls[0], `begin; ${claimsSql(USER_ID)}; select 1 as r; select 2 as r; commit`);
  assert.deepEqual(results, [{rows: [{r: 'a'}]}, {rows: [{r: 'b'}]}]);
  assert.deepEqual(hooks, ['connected', 'settled']);
  assert.deepEqual(released, [false]);
});

test('runVerifiedOnceBatch validates inputs before connecting', async () => {
  let connected = false;
  const connect = async () => {
    connected = true;
    throw new Error('should not connect');
  };

  await assert.rejects(() => runVerifiedOnceBatch(connect, USER_ID, []), /at least one statement/);
  await assert.rejects(
    () => runVerifiedOnceBatch(connect, USER_ID, ['select 1; select 2']),
    /single statements/,
  );
  await assert.rejects(
    () => runVerifiedOnceBatch(connect, 'not-a-uuid', ['select 1']),
    /invalid user id/,
  );
  assert.equal(connected, false);
});

test('runVerifiedOnceBatch rolls back cleanly on SQL errors and evicts client on connection errors', async () => {
  // SQL error (42883): rolls back and releases cleanly.
  const sqlCalls = [];
  const sqlReleased = [];
  const missingFnErr = pgError('function does not exist', '42883');
  const healthyClient = {
    _queryable: true,
    query(text) {
      sqlCalls.push(text);
      if (sqlCalls.length === 1) return Promise.reject(missingFnErr);
      return Promise.resolve({rows: [], command: 'ROLLBACK'});
    },
    release(err) {
      sqlReleased.push(err);
    },
  };

  await assert.rejects(
    () => runVerifiedOnceBatch(async () => healthyClient, USER_ID, ['select traps.missing() as r']),
    err => err === missingFnErr && errorCode(err) === '42883',
  );
  assert.equal(sqlCalls.length, 2);
  assert.equal(sqlCalls[1], 'rollback');
  assert.deepEqual(sqlReleased, [false]);

  // Connection error (08006): skips rollback and evicts client.
  const connCalls = [];
  const connReleased = [];
  const connErr = pgError('connection failure', '08006');
  const brokenClient = {
    _queryable: false,
    query(text) {
      connCalls.push(text);
      return Promise.reject(connErr);
    },
    release(err) {
      connReleased.push(err);
    },
  };

  await assert.rejects(
    () => runVerifiedOnceBatch(async () => brokenClient, USER_ID, ['select 1']),
    err => err === connErr,
  );
  assert.equal(connCalls.length, 1);
  assert.deepEqual(connReleased, [true]);
});

test('runVerifiedOnceBatch runs Home and Mark sheet bundles in 1 checkout against real Recall migrations', async (t) => {
  const db = new PGlite();
  t.after(async () => {
    await db.close();
  });

  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  for (const file of (await readdir('postgres/migrations')).filter(f => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }

  const studentId = crypto.randomUUID();
  await db.query(
    'insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())',
    [studentId, 'student'],
  );

  const createClient = () => ({
    _queryable: true,
    query(sql) {
      return sql.includes(';') ? db.exec(sql) : db.query(sql);
    },
    release() {},
  });

  let homeConnects = 0;
  const homeRes = await runVerifiedOnceBatch(
    async () => {
      homeConnects += 1;
      return createClient();
    },
    studentId,
    [
      'select traps.today_trap_summary() as r',
      'select traps.progress() as r',
      'select traps.home() as r',
      'select traps.activity(7) as r',
      'select traps.onboarding_state() as r',
      'select traps.queue_counts() as r',
      'select traps.resolved_issues_count() as r',
    ],
  );
  assert.equal(homeConnects, 1);
  assert.equal(homeRes.length, 7);
  assert.equal(typeof homeRes[1].rows[0]?.r?.answered, 'number');
  assert.equal(typeof homeRes[2].rows[0]?.r?.today, 'string');
  assert.equal(homeRes[3].rows[0]?.r?.length, 7);
  assert.equal(typeof homeRes[4].rows[0]?.r?.exam, 'string');
  assert.equal(typeof homeRes[5].rows[0]?.r?.slipping, 'number');
  assert.equal(homeRes[6].rows[0]?.r, 0);

  let progressConnects = 0;
  const progressRes = await runVerifiedOnceBatch(
    async () => {
      progressConnects += 1;
      return createClient();
    },
    studentId,
    [
      'select traps.progress() as r',
      'select traps.home() as r',
      'select traps.onboarding_state() as r',
      'select traps.overview() as r',
      'select traps.activity(60) as r',
      'select traps.subject_readiness() as r',
      'select traps.study_profile() as r',
    ],
  );
  assert.equal(progressConnects, 1);
  assert.equal(progressRes.length, 7);
  assert.equal(typeof progressRes[0].rows[0]?.r?.answered, 'number');
  assert.equal(typeof progressRes[1].rows[0]?.r?.today, 'string');
  assert.equal(typeof progressRes[2].rows[0]?.r?.exam, 'string');
  assert.ok(Array.isArray(progressRes[3].rows[0]?.r?.concepts));
  assert.equal(progressRes[4].rows[0]?.r?.length, 60);
  assert.ok(Array.isArray(progressRes[5].rows[0]?.r));
  assert.equal(typeof progressRes[6].rows[0]?.r?.exam, 'string');

  // Missing optional RPC triggers 42883 and rolls back cleanly without poisoning subsequent queries.
  await assert.rejects(
    () =>
      runVerifiedOnceBatch(
        async () => createClient(),
        studentId,
        ['select traps.home() as r', 'select traps.nonexistent_optional_fn() as r'],
      ),
    {code: '42883'},
  );
  const afterError = await runVerifiedOnceBatch(
    async () => createClient(),
    studentId,
    ['select traps.home() as r'],
  );
  assert.equal(typeof afterError[0].rows[0]?.r?.today, 'string');
});

test('runVerifiedPipelinedBatch dispatches begin, all parameterized statements, and commit synchronously before awaiting', async () => {
  const calls = [];
  const gates = [deferred(), deferred(), deferred(), deferred(), deferred()];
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

  const pending = runVerifiedPipelinedBatch(
    async () => client,
    USER_ID,
    [
      {sql: 'select traps.bank_concepts($1) as r', args: ['Anatomy']},
      {sql: 'select traps.bank_pool_source_counts($1::text[],$2,$3) as r', args: [['Anatomy'], null, 'any']},
      {sql: 'select traps.get_set_size() as r'},
    ],
    {
      onConnected: () => hooks.push('connected'),
      onSettled: () => hooks.push('settled'),
    },
  );

  // Yield one microtask so `await connect()` finishes; all 5 queries must be queued immediately.
  await Promise.resolve();
  assert.equal(calls.length, 5, 'begin, 3 statements, and commit should be dispatched synchronously');
  assert.equal(calls[0].text, `begin; ${claimsSql(USER_ID)}`);
  assert.equal(calls[0].values, undefined);
  assert.equal(calls[1].text, 'select traps.bank_concepts($1) as r');
  assert.deepEqual(calls[1].values, ['Anatomy']);
  assert.equal(calls[2].text, 'select traps.bank_pool_source_counts($1::text[],$2,$3) as r');
  assert.deepEqual(calls[2].values, [['Anatomy'], null, 'any']);
  assert.equal(calls[3].text, 'select traps.get_set_size() as r');
  assert.equal(calls[3].values, undefined);
  assert.equal(calls[4].text, 'commit');
  assert.equal(calls[4].values, undefined);
  assert.deepEqual(hooks, ['connected']);
  assert.deepEqual(released, []);

  gates[0].resolve({rows: []});
  gates[1].resolve({rows: [{r: [{conceptId: 'c1'}]}]});
  gates[2].resolve({rows: [{r: {all: 12}}]});
  gates[3].resolve({rows: [{r: 20}]});
  gates[4].resolve({rows: [], command: 'COMMIT'});

  const results = await pending;
  assert.deepEqual(results, [
    {rows: [{r: [{conceptId: 'c1'}]}]},
    {rows: [{r: {all: 12}}]},
    {rows: [{r: 20}]},
  ]);
  assert.deepEqual(hooks, ['connected', 'settled']);
  assert.deepEqual(released, [false]);
});

test('runVerifiedPipelinedBatch validates inputs before connecting', async () => {
  let connected = false;
  const connect = async () => {
    connected = true;
    throw new Error('should not connect');
  };

  await assert.rejects(() => runVerifiedPipelinedBatch(connect, USER_ID, []), /at least one statement/);
  await assert.rejects(
    () => runVerifiedPipelinedBatch(connect, 'not-a-uuid', [{sql: 'select $1', args: [1]}]),
    /invalid user id/,
  );
  assert.equal(connected, false);
});

test('runVerifiedPipelinedBatch rethrows first SQL error without rollback when commit resolves as rollback', async () => {
  const calls = [];
  const released = [];
  const missingErr = pgError('function does not exist', '42883');
  const abortedErr = pgError('current transaction is aborted', '25P02');

  const client = {
    _queryable: true,
    _txStatus: 'I',
    query(text, values) {
      calls.push({text, values});
      if (calls.length === 1) return Promise.resolve({rows: []});
      if (calls.length === 2) return Promise.reject(missingErr);
      if (calls.length === 3) return Promise.reject(abortedErr);
      return Promise.resolve({rows: [], command: 'ROLLBACK'});
    },
    release(err) {
      released.push(err);
    },
  };

  await assert.rejects(
    () =>
      runVerifiedPipelinedBatch(async () => client, USER_ID, [
        {sql: 'select traps.missing($1)', args: ['x']},
        {sql: 'select traps.get_set_size()'},
      ]),
    err => err === missingErr && errorCode(err) === '42883',
  );
  assert.equal(calls.length, 4, 'should not issue an extra rollback when commit resolved as ROLLBACK');
  assert.deepEqual(released, [false]);
});

test('runVerifiedPipelinedBatch rolls back open aborted tx on commit SQL error and evicts on rollback or connection errors', async () => {
  // Open aborted tx: rollback succeeds -> healthy release.
  const rbCalls = [];
  const rbReleased = [];
  const stmtErr = pgError('permission denied', '42501');
  const commitErr = pgError('tx aborted', '25P02');
  const rbClient = {
    _queryable: true,
    _txStatus: 'E',
    query(text) {
      rbCalls.push(text);
      if (rbCalls.length === 1) return Promise.resolve({rows: []});
      if (rbCalls.length === 2) return Promise.reject(stmtErr);
      if (rbCalls.length === 3) return Promise.reject(commitErr);
      return Promise.resolve({rows: [], command: 'ROLLBACK'});
    },
    release(err) {
      rbReleased.push(err);
    },
  };
  await assert.rejects(
    () => runVerifiedPipelinedBatch(async () => rbClient, USER_ID, [{sql: 'select $1', args: [1]}]),
    err => err === stmtErr,
  );
  assert.equal(rbCalls[3], 'rollback');
  assert.deepEqual(rbReleased, [false]);

  // Connection error (08006 / 57P01): skips rollback, keeps error listener, and evicts client.
  for (const connErr of [
    pgError('connection failure', '08006'),
    pgError('admin shutdown', '57P01'),
  ]) {
    const calls = [];
    const released = [];
    const listeners = new Set();
    const brokenClient = {
      _queryable: false,
      on(event, fn) { if (event === 'error') listeners.add(fn); },
      removeListener(event, fn) { if (event === 'error') listeners.delete(fn); },
      query(text) {
        calls.push(text);
        if (calls.length === 1) return Promise.resolve({rows: []});
        return Promise.reject(connErr);
      },
      release(err) {
        released.push(err);
      },
    };

    await assert.rejects(
      () => runVerifiedPipelinedBatch(async () => brokenClient, USER_ID, [{sql: 'select $1', args: [1]}]),
      err => err === connErr,
    );
    assert.equal(calls.length, 3, 'should not attempt rollback on a broken connection');
    assert.equal(listeners.size, 1, 'error listener stays attached on evicted client');
    assert.deepEqual(released, [true]);
  }
});

test('runVerifiedPipelinedBatch marks broken = true if client.query throws synchronously during dispatch', async () => {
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
    () =>
      runVerifiedPipelinedBatch(async () => client, USER_ID, [
        {sql: 'select $1', args: [1]},
        {sql: 'select $1', args: [2]},
      ]),
    err => err === syncErr,
  );
  assert.deepEqual(released, [true]);
});

test('new student route bundles run in 1 checkout against real Recall migrations', async (t) => {
  const db = new PGlite();
  t.after(async () => {
    await db.close();
  });

  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  for (const file of (await readdir('postgres/migrations')).filter(f => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }

  const studentId = crypto.randomUUID();
  await db.query(
    'insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())',
    [studentId, 'student'],
  );

  // Emulate pg PoolClient over PGlite (serializing pipelined statements in dispatch order).
  let queue = Promise.resolve();
  const createClient = () => ({
    _queryable: true,
    query(sql, values) {
      const run = async () => {
        if (values !== undefined) return db.query(sql, values);
        if (sql.includes(';')) return db.exec(sql);
        return db.query(sql);
      };
      const next = queue.then(run, run);
      queue = next.catch(() => {});
      return next;
    },
    release() {},
  });

  // 1. settingsBundle (1 checkout via runVerifiedOnceBatch)
  let settingsConnects = 0;
  const settingsRes = await runVerifiedOnceBatch(
    async () => {
      settingsConnects += 1;
      return createClient();
    },
    studentId,
    [
      'select traps.settings_counts() as r',
      'select traps.study_profile() as r',
      'select traps.resolved_issues_count() as r',
      'select traps.bank_subjects() as r',
    ],
  );
  assert.equal(settingsConnects, 1);
  assert.equal(settingsRes.length, 4);
  assert.ok(Array.isArray(settingsRes[3].rows[0]?.r));
  assert.equal(typeof settingsRes[0].rows[0]?.r?.conceptCount, 'number');
  assert.equal(typeof settingsRes[1].rows[0]?.r?.exam, 'string');
  assert.equal(settingsRes[2].rows[0]?.r, 0);

  // 2. trapsBundle (1 checkout via runVerifiedOnceBatch)
  let trapsConnects = 0;
  const trapsRes = await runVerifiedOnceBatch(
    async () => {
      trapsConnects += 1;
      return createClient();
    },
    studentId,
    [
      'select traps.overview() as r',
      'select traps.recent_mocks(10) as r',
      'select traps.onboarding_state() as r',
    ],
  );
  assert.equal(trapsConnects, 1);
  assert.equal(trapsRes.length, 3);
  assert.ok(Array.isArray(trapsRes[0].rows[0]?.r?.concepts));
  assert.ok(Array.isArray(trapsRes[1].rows[0]?.r));
  assert.equal(typeof trapsRes[2].rows[0]?.r?.exam, 'string');

  // 3. mockBundle (1 checkout via runVerifiedOnceBatch, active_mock before recent_mocks(10))
  let mockConnects = 0;
  const mockRes = await runVerifiedOnceBatch(
    async () => {
      mockConnects += 1;
      return createClient();
    },
    studentId,
    [
      'select traps.student_prefs() as r',
      'select traps.active_mock() as r',
      'select traps.recent_mocks(10) as r',
    ],
  );
  assert.equal(mockConnects, 1);
  assert.equal(mockRes.length, 3);
  assert.equal(mockRes[1].rows[0]?.r ?? null, null);
  assert.ok(Array.isArray(mockRes[2].rows[0]?.r));

  // 4a. bankBundle default path (includeContrasts: false -> count_released_contrasts, 1 checkout)
  let bankConnects = 0;
  const bankRes = await runVerifiedOnceBatch(
    async () => {
      bankConnects += 1;
      return createClient();
    },
    studentId,
    [
      'select traps.bank_subjects() as r',
      "select traps.bank_pool_source_counts(null::text[],null,'any') as r",
      'select traps.get_set_size() as r',
      'select traps.count_released_contrasts() as r',
      'select traps.student_prefs() as r',
      'select traps.recent_custom_runs(5) as r',
      "select traps.list_bookmark_tags(null::text[],'any') as r",
    ],
  );
  assert.equal(bankConnects, 1);
  assert.equal(bankRes.length, 7);
  assert.ok(Array.isArray(bankRes[0].rows[0]?.r));
  assert.equal(typeof bankRes[1].rows[0]?.r?.all, 'number');
  assert.equal(typeof bankRes[2].rows[0]?.r, 'number');
  assert.equal(typeof bankRes[3].rows[0]?.r, 'number');
  assert.ok(bankRes[4].rows[0]?.r === null || typeof bankRes[4].rows[0]?.r === 'object');
  assert.ok(Array.isArray(bankRes[5].rows[0]?.r));
  assert.ok(Array.isArray(bankRes[6].rows[0]?.r?.tags));

  // 4b. bankBundle contrast-tab path (includeContrasts: true -> list_released_contrast_summaries, 1 checkout)
  let bankContrastConnects = 0;
  const bankContrastRes = await runVerifiedOnceBatch(
    async () => {
      bankContrastConnects += 1;
      return createClient();
    },
    studentId,
    [
      'select traps.bank_subjects() as r',
      "select traps.bank_pool_source_counts(null::text[],null,'any') as r",
      'select traps.get_set_size() as r',
      'select traps.list_released_contrast_summaries() as r',
      'select traps.student_prefs() as r',
      'select traps.recent_custom_runs(5) as r',
    ],
  );
  assert.equal(bankContrastConnects, 1);
  assert.equal(bankContrastRes.length, 6);
  assert.ok(Array.isArray(bankContrastRes[3].rows[0]?.r));

  // 5. bankSubjectBundle (1 checkout via runVerifiedPipelinedBatch)
  let bankSubjectConnects = 0;
  const bankSubjectRes = await runVerifiedPipelinedBatch(
    async () => {
      bankSubjectConnects += 1;
      return createClient();
    },
    studentId,
    [
      {sql: 'select traps.bank_concepts($1) as r', args: ['Anatomy']},
      {sql: 'select traps.bank_pool_source_counts($1::text[],$2,$3) as r', args: [['Anatomy'], null, 'any']},
      {sql: 'select traps.get_set_size() as r'},
    ],
  );
  assert.equal(bankSubjectConnects, 1);
  assert.equal(bankSubjectRes.length, 3);
  assert.ok(Array.isArray(bankSubjectRes[0].rows[0]?.r));
  assert.equal(typeof bankSubjectRes[1].rows[0]?.r?.all, 'number');
  assert.equal(typeof bankSubjectRes[2].rows[0]?.r, 'number');

  // 6. bankPracticeBundle (1 checkout via runVerifiedPipelinedBatch)
  let bankPracticeConnects = 0;
  const bankPracticeRes = await runVerifiedPipelinedBatch(
    async () => {
      bankPracticeConnects += 1;
      return createClient();
    },
    studentId,
    [
      {sql: 'select traps.get_set_size() as r'},
      {
        sql: 'select traps.bank_page($1::text[],$2,$3::text[],$4,$5,$6,$7::uuid,$8) as r',
        args: [['Anatomy'], null, ['unseen'], 'any', '0123456789abcdef0123456789abcdef', null, null, 10],
      },
      {sql: 'select traps.bank_concepts($1) as r', args: ['Anatomy']},
    ],
  );
  assert.equal(bankPracticeConnects, 1);
  assert.equal(bankPracticeRes.length, 3);
  assert.equal(typeof bankPracticeRes[0].rows[0]?.r, 'number');
  assert.ok(Array.isArray(bankPracticeRes[1].rows[0]?.r?.items));
  assert.ok(Array.isArray(bankPracticeRes[2].rows[0]?.r));

  // Missing optional RPC in runVerifiedPipelinedBatch triggers 42883 and leaves subsequent queries healthy.
  await assert.rejects(
    () =>
      runVerifiedPipelinedBatch(
        async () => createClient(),
        studentId,
        [
          {sql: 'select traps.get_set_size() as r'},
          {sql: 'select traps.nonexistent_optional_fn($1) as r', args: ['Anatomy']},
        ],
      ),
    {code: '42883'},
  );
  const afterPipelinedErr = await runVerifiedPipelinedBatch(
    async () => createClient(),
    studentId,
    [{sql: 'select traps.get_set_size() as r'}],
  );
  assert.equal(typeof afterPipelinedErr[0].rows[0]?.r, 'number');
});
