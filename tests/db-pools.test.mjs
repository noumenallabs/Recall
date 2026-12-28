import assert from 'node:assert/strict';
import {readdirSync, readFileSync, statSync} from 'node:fs';
import {registerHooks} from 'node:module';
import net from 'node:net';
import path from 'node:path';
import {test} from 'node:test';
import pg from 'pg';
import {isConnectionOrProtocolError, runVerifiedPipelined} from '../lib/session-pipeline.ts';

const RealPool = pg.Pool;
const createdPools = [];

class TrackedPool extends RealPool {
  constructor(opts) {
    super(opts);
    createdPools.push({pool: this, opts});
  }
}

globalThis.__RECALL_DB_POOLS_TEST__ = {
  Pool: TrackedPool,
  headers: async () => new Headers(),
  cookies: async () => ({
    get: () => undefined,
    getAll: () => [],
    set: () => {},
    delete: () => {},
  }),
};

const VIRTUAL_MODULES = {
  'virtual:server-only': 'export {};',
  'virtual:react': 'export const cache = (fn) => fn;',
  'virtual:next-headers': 'export const {headers, cookies} = globalThis.__RECALL_DB_POOLS_TEST__;',
  'virtual:pg': 'export const {Pool} = globalThis.__RECALL_DB_POOLS_TEST__; export default {Pool};',
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') return {url: 'virtual:server-only', shortCircuit: true};
    if (specifier === 'react') return {url: 'virtual:react', shortCircuit: true};
    if (specifier === 'next/headers' || specifier === 'next/headers.js') {
      return {url: 'virtual:next-headers', shortCircuit: true};
    }
    if (specifier === 'pg') return {url: 'virtual:pg', shortCircuit: true};
    if (
      (specifier === './db-pools' ||
        specifier === './session-policy' ||
        specifier === './session-pipeline' ||
        specifier === './smtp' ||
        specifier === './session' ||
        specifier === './reminder-dispatch') &&
      (context.parentURL?.endsWith('/lib/session.ts') || context.parentURL?.endsWith('/lib/reminders.ts'))
    ) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url in VIRTUAL_MODULES) {
      return {format: 'module', source: VIRTUAL_MODULES[url], shortCircuit: true};
    }
    return nextLoad(url, context);
  },
});

const dbPoolsMod = await import('../lib/db-pools.ts');
const {
  DB_POOL_BOUNDS,
  DEFAULT_DB_POOL_CONFIG,
  getAuthPool,
  getDbPools,
  getReviewPool,
  resetDbPoolsForTest,
  resolveDbPoolConfig,
} = dbPoolsMod;

const USER_ID = '11111111-1111-4111-8111-111111111111';

function walkFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (/\.(ts|tsx|js|mjs|cjs)$/.test(entry)) {
      results.push(full);
    }
  }
  return results;
}

/**
 * Minimal PostgreSQL v3 TCP server for deterministic real-`pg.Pool` saturation and timeout tests.
 * - `'stall'`: completes startup handshake (AuthenticationOk + ReadyForQuery), then stalls all queries.
 * - `'empty'`: completes startup handshake and replies to extended queries with empty result sets.
 */
async function startMockPgServer(mode = 'stall') {
  const sockets = new Set();
  const authOkAndReady = Buffer.concat([
    // AuthenticationOk ('R', len 8, code 0)
    Buffer.from([0x52, 0, 0, 0, 8, 0, 0, 0, 0]),
    // ReadyForQuery ('Z', len 5, 'I')
    Buffer.from([0x5a, 0, 0, 0, 5, 0x49]),
  ]);

  const emptyExtendedReply = (() => {
    const cmdTag = Buffer.from('SELECT 0\0', 'utf8');
    const cmdComplete = Buffer.alloc(1 + 4 + cmdTag.length);
    cmdComplete[0] = 0x43; // 'C'
    cmdComplete.writeInt32BE(4 + cmdTag.length, 1);
    cmdTag.copy(cmdComplete, 5);
    return Buffer.concat([
      Buffer.from([0x31, 0, 0, 0, 4]), // ParseComplete '1'
      Buffer.from([0x32, 0, 0, 0, 4]), // BindComplete '2'
      Buffer.from([0x6e, 0, 0, 0, 4]), // NoData 'n'
      cmdComplete,
      Buffer.from([0x5a, 0, 0, 0, 5, 0x49]), // ReadyForQuery 'Z' 'I'
    ]);
  })();

  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});

    let handshaked = false;
    socket.on('data', (chunk) => {
      if (!handshaked) {
        // Ignore SSLRequest if any, otherwise complete startup immediately.
        if (chunk.length === 8 && chunk.readInt32BE(4) === 80877103) {
          socket.write('N');
          return;
        }
        handshaked = true;
        socket.write(authOkAndReady);
        return;
      }
      if (mode === 'empty') {
        // When a Sync ('S') arrives in the extended query message batch, reply with 0 rows.
        if (chunk.includes(0x53)) {
          socket.write(emptyExtendedReply);
        }
      }
      // In 'stall' mode, intentionally never reply so query_timeout fires.
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  return {
    port,
    async close() {
      for (const s of sockets) s.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

test('only lib/db-pools.ts calls new Pool(...) across lib/ and app/', () => {
  const files = [...walkFiles('lib'), ...walkFiles('app')];
  const offenders = [];
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    if (/\bnew\s+Pool\s*\(/.test(src) && file !== path.join('lib', 'db-pools.ts')) {
      offenders.push(file);
    }
  }
  assert.deepEqual(offenders, [], `Unexpected new Pool(...) calls outside lib/db-pools.ts: ${offenders.join(', ')}`);

  const dbPoolsSrc = readFileSync('lib/db-pools.ts', 'utf8');
  assert.match(dbPoolsSrc, /import\s+'server-only';/);
  assert.doesNotMatch(dbPoolsSrc, /statement_timeout/, 'Must not set PgBouncer-incompatible startup statement_timeout');
});

test('resolveDbPoolConfig returns safe defaults, applies valid overrides, and clamps invalid or out-of-range RECALL_DB_* values', () => {
  // Unset -> defaults
  assert.deepEqual(resolveDbPoolConfig({}), DEFAULT_DB_POOL_CONFIG);
  assert.equal(DEFAULT_DB_POOL_CONFIG.authPoolMax, 6);
  assert.equal(DEFAULT_DB_POOL_CONFIG.reviewPoolMax, 10);
  assert.equal(DEFAULT_DB_POOL_CONFIG.connectionTimeoutMillis, 5_000);
  assert.equal(DEFAULT_DB_POOL_CONFIG.queryTimeoutMs, 10_000);
  assert.equal(DEFAULT_DB_POOL_CONFIG.idleTimeoutMillis, 10_000);

  // Valid overrides within bounds
  assert.deepEqual(
    resolveDbPoolConfig({
      RECALL_DB_AUTH_POOL_MAX: '8',
      RECALL_DB_REVIEW_POOL_MAX: ' 16 ',
      RECALL_DB_CONNECT_TIMEOUT_MS: '2500',
      RECALL_DB_QUERY_TIMEOUT_MS: '15000',
      RECALL_DB_IDLE_TIMEOUT_MS: '20000',
    }),
    {
      authPoolMax: 8,
      reviewPoolMax: 16,
      connectionTimeoutMillis: 2_500,
      queryTimeoutMs: 15_000,
      idleTimeoutMillis: 20_000,
    },
  );

  // Invalid strings -> fallback to defaults
  assert.deepEqual(
    resolveDbPoolConfig({
      RECALL_DB_AUTH_POOL_MAX: '',
      RECALL_DB_REVIEW_POOL_MAX: 'abc',
      RECALL_DB_CONNECT_TIMEOUT_MS: '500ms',
      RECALL_DB_QUERY_TIMEOUT_MS: '12.5',
      RECALL_DB_IDLE_TIMEOUT_MS: 'NaN',
    }),
    DEFAULT_DB_POOL_CONFIG,
  );

  // Below minimum -> clamped to min (never 0 or negative)
  assert.deepEqual(
    resolveDbPoolConfig({
      RECALL_DB_AUTH_POOL_MAX: '0',
      RECALL_DB_REVIEW_POOL_MAX: '-5',
      RECALL_DB_CONNECT_TIMEOUT_MS: '0',
      RECALL_DB_QUERY_TIMEOUT_MS: '10',
      RECALL_DB_IDLE_TIMEOUT_MS: '100',
    }),
    {
      authPoolMax: DB_POOL_BOUNDS.authPoolMax.min,
      reviewPoolMax: DB_POOL_BOUNDS.reviewPoolMax.min,
      connectionTimeoutMillis: DB_POOL_BOUNDS.connectionTimeoutMillis.min,
      queryTimeoutMs: DB_POOL_BOUNDS.queryTimeoutMs.min,
      idleTimeoutMillis: DB_POOL_BOUNDS.idleTimeoutMillis.min,
    },
  );

  // Above maximum -> clamped to max
  assert.deepEqual(
    resolveDbPoolConfig({
      RECALL_DB_AUTH_POOL_MAX: '9999',
      RECALL_DB_REVIEW_POOL_MAX: '500',
      RECALL_DB_CONNECT_TIMEOUT_MS: '999999',
      RECALL_DB_QUERY_TIMEOUT_MS: '999999',
      RECALL_DB_IDLE_TIMEOUT_MS: '9999999',
    }),
    {
      authPoolMax: DB_POOL_BOUNDS.authPoolMax.max,
      reviewPoolMax: DB_POOL_BOUNDS.reviewPoolMax.max,
      connectionTimeoutMillis: DB_POOL_BOUNDS.connectionTimeoutMillis.max,
      queryTimeoutMs: DB_POOL_BOUNDS.queryTimeoutMs.max,
      idleTimeoutMillis: DB_POOL_BOUNDS.idleTimeoutMillis.max,
    },
  );
});

test('pool error listener prevents unhandled idle-client crashes and never logs credentials or connection strings', async (t) => {
  resetDbPoolsForTest();
  createdPools.length = 0;

  const authUrl = 'postgres://secret_auth_user:super_secret_pw@127.0.0.1:5432/postgres';
  const reviewUrl = 'postgres://secret_review_user:other_secret_pw@127.0.0.1:5432/postgres';
  const {authDb, reviewDb} = getDbPools({authDb: authUrl, reviewDb: reviewUrl}, {});
  t.after(async () => {
    resetDbPoolsForTest();
    await Promise.all([authDb.end(), reviewDb.end()]);
  });

  assert.equal(createdPools.length, 2);
  assert.equal(createdPools[0].opts.pipeline, false);
  assert.equal(createdPools[0].opts.max, DEFAULT_DB_POOL_CONFIG.authPoolMax);
  assert.equal(createdPools[0].opts.connectionTimeoutMillis, DEFAULT_DB_POOL_CONFIG.connectionTimeoutMillis);
  assert.equal(createdPools[0].opts.query_timeout, DEFAULT_DB_POOL_CONFIG.queryTimeoutMs);
  assert.equal(createdPools[0].opts.idleTimeoutMillis, DEFAULT_DB_POOL_CONFIG.idleTimeoutMillis);

  assert.equal(createdPools[1].opts.pipeline, true);
  assert.equal(createdPools[1].opts.max, DEFAULT_DB_POOL_CONFIG.reviewPoolMax);
  assert.equal(createdPools[1].opts.connectionTimeoutMillis, DEFAULT_DB_POOL_CONFIG.connectionTimeoutMillis);
  assert.equal(createdPools[1].opts.query_timeout, DEFAULT_DB_POOL_CONFIG.queryTimeoutMs);
  assert.equal(createdPools[1].opts.idleTimeoutMillis, DEFAULT_DB_POOL_CONFIG.idleTimeoutMillis);

  const logs = [];
  const origError = console.error;
  console.error = (...args) => logs.push(args.join(' '));
  try {
    const err = Object.assign(new Error(`fatal on ${authUrl}`), {code: '57P01'});
    authDb.emit('error', err);
    reviewDb.emit('error', new Error(`fatal on ${reviewUrl}`));
  } finally {
    console.error = origError;
  }

  assert.equal(logs.length, 2);
  const firstLog = JSON.parse(logs[0]);
  const secondLog = JSON.parse(logs[1]);
  assert.deepEqual(firstLog, {event: 'recall_db_pool_error', pool: 'authDb', code: '57P01'});
  assert.deepEqual(secondLog, {event: 'recall_db_pool_error', pool: 'reviewDb'});
  for (const line of logs) {
    assert.ok(!line.includes('super_secret_pw'), 'must never log auth credentials');
    assert.ok(!line.includes('other_secret_pw'), 'must never log review credentials');
    assert.ok(!line.includes('secret_auth_user'), 'must never log connection strings');
  }
});

test('warm instance serving lib/session.ts and dispatchDueReminders() reuses the exact same 2 pools', async (t) => {
  resetDbPoolsForTest();
  createdPools.length = 0;

  const mockPg = await startMockPgServer('empty');
  const prevEnv = {
    DATABASE_AUTH_URL: process.env.DATABASE_AUTH_URL,
    DATABASE_REVIEW_URL: process.env.DATABASE_REVIEW_URL,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    RECALL_GUEST_MODE: process.env.RECALL_GUEST_MODE,
  };

  process.env.DATABASE_AUTH_URL = `postgres://recall_auth_test@127.0.0.1:${mockPg.port}/postgres`;
  process.env.DATABASE_REVIEW_URL = `postgres://recall_review_test@127.0.0.1:${mockPg.port}/postgres`;
  process.env.BETTER_AUTH_URL = 'http://127.0.0.1:3000';
  process.env.BETTER_AUTH_SECRET = '0123456789abcdef0123456789abcdef';
  process.env.RECALL_GUEST_MODE = '1';

  t.after(async () => {
    const poolsToClose = createdPools.map((entry) => entry.pool);
    resetDbPoolsForTest();
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await Promise.all(poolsToClose.map((p) => p.end().catch(() => {})));
    await mockPg.close();
  });

  const sessionMod = await import('../lib/session.ts');
  const remindersMod = await import('../lib/reminders.ts');

  // 1. Touch web session path -> initializes shared authDb and reviewDb singletons via provider()/build().
  // Better Auth validates its schema against authDb on first getSession; tolerate SCHEMA_MISMATCH from the minimal mock PG server.
  await sessionMod.verifiedUser().catch((err) => {
    if (err?.code !== 'SCHEMA_MISMATCH') throw err;
  });
  assert.equal(createdPools.length, 2, 'lib/session.ts should create exactly 2 pools');

  // 2. Invoke scheduled reminder dispatcher on the same warm instance.
  const summary = await remindersMod.dispatchDueReminders();
  assert.deepEqual(summary, {checked: 0, sent: 0, skipped: 0, errors: 0});
  assert.equal(createdPools.length, 2, 'dispatchDueReminders() must reuse the exact same 2 pools without creating duplicates');

  const cfg = sessionMod.authConfig();
  assert.ok(cfg);
  assert.strictEqual(getAuthPool(cfg.authDb), createdPools[0].pool);
  assert.strictEqual(getReviewPool(cfg.reviewDb), createdPools[1].pool);
});

test('saturated pool (max: 1, connectionTimeoutMillis: 50) rejects excess checkouts near 50 ms instead of hanging', async (t) => {
  resetDbPoolsForTest();
  const mockPg = await startMockPgServer('stall');
  const reviewUrl = `postgres://recall_review_sat@127.0.0.1:${mockPg.port}/postgres`;
  const pool = getReviewPool(reviewUrl, {
    RECALL_DB_REVIEW_POOL_MAX: '1',
    RECALL_DB_CONNECT_TIMEOUT_MS: '50',
    RECALL_DB_QUERY_TIMEOUT_MS: '500',
  });

  t.after(async () => {
    resetDbPoolsForTest();
    await pool.end().catch(() => {});
    await mockPg.close();
  });

  const heldClient = await pool.connect();
  try {
    const start = performance.now();
    await assert.rejects(
      () => pool.connect(),
      /timeout exceeded when trying to connect/i,
    );
    const elapsedMs = performance.now() - start;
    assert.ok(elapsedMs >= 35, `Expected checkout timeout near 50 ms, got ${elapsedMs.toFixed(1)} ms`);
    assert.ok(elapsedMs < 500, `Expected checkout to fail fast near 50 ms, got ${elapsedMs.toFixed(1)} ms`);
  } finally {
    heldClient.release();
  }
});

test('stalled query rejects within query_timeout and releases the broken client cleanly via runVerifiedPipelined', async (t) => {
  resetDbPoolsForTest();
  const mockPg = await startMockPgServer('stall');
  const reviewUrl = `postgres://recall_review_timeout@127.0.0.1:${mockPg.port}/postgres`;
  const pool = getReviewPool(reviewUrl, {
    RECALL_DB_REVIEW_POOL_MAX: '1',
    RECALL_DB_CONNECT_TIMEOUT_MS: '500',
    RECALL_DB_QUERY_TIMEOUT_MS: '60',
  });

  t.after(async () => {
    resetDbPoolsForTest();
    await pool.end().catch(() => {});
    await mockPg.close();
  });

  const start = performance.now();
  let caught;
  try {
    await runVerifiedPipelined(() => pool.connect(), USER_ID, 'select $1::int as ok', [1]);
  } catch (err) {
    caught = err;
  }
  const elapsedMs = performance.now() - start;

  assert.ok(caught instanceof Error, 'Expected stalled query to reject with an Error');
  assert.match(caught.message, /Query read timeout/i);
  assert.equal(
    isConnectionOrProtocolError(caught),
    true,
    'Query read timeout has no PG SQLSTATE and must be classified as a connection/protocol error',
  );
  assert.ok(elapsedMs >= 45, `Expected rejection near 60 ms query_timeout, got ${elapsedMs.toFixed(1)} ms`);
  assert.ok(elapsedMs < 600, `Expected stalled query to abort promptly within query_timeout, got ${elapsedMs.toFixed(1)} ms`);

  // Broken client must be evicted from the pool rather than holding the sole slot.
  assert.equal(pool.totalCount, 0, 'Timed-out broken client should be destroyed and removed from pool');
  assert.equal(pool.waitingCount, 0, 'No callers should remain queued');
});
