import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  DEFAULT_AUTH_POOL_MAX,
  DEFAULT_CONNECTION_TIMEOUT_MS,
  DEFAULT_IDLE_TIMEOUT_MS,
  DEFAULT_REVIEW_POOL_MAX,
  MAX_POOL_MAX,
  MIN_POOL_MAX,
  attachFluidDatabasePool,
  executeVerifiedBatch,
  resolvePoolConfig,
} from '../lib/session-runtime.ts';
import {
  WARMUP_EPOCH_COOLDOWN_MS,
  WARMUP_IDLE_FALLBACK_MS,
  WARMUP_STAGGER_MS,
  startTabWarmup,
} from '../lib/tab-warmup.ts';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

/** Adapts PGlite to the pg PoolClient query() contract (multi-statement simple protocol + parameterized extended). */
function createPgliteClient(db) {
  let released = 0;
  return {
    get released() {
      return released;
    },
    async query(sql, args) {
      if (args && args.length > 0) {
        return db.query(sql, [...args]);
      }
      if (sql.includes(';')) {
        return db.exec(sql);
      }
      return db.query(sql);
    },
    release() {
      released += 1;
    },
  };
}

test('resolvePoolConfig sets safer defaults, explicit timeouts, and bounded env overrides', () => {
  const authDefault = resolvePoolConfig('auth', 'postgres://auth@localhost/db', {});
  assert.equal(authDefault.max, DEFAULT_AUTH_POOL_MAX);
  assert.equal(authDefault.connectionTimeoutMillis, DEFAULT_CONNECTION_TIMEOUT_MS);
  assert.equal(authDefault.idleTimeoutMillis, DEFAULT_IDLE_TIMEOUT_MS);

  const reviewDefault = resolvePoolConfig('review', 'postgres://review@localhost/db', {});
  assert.equal(reviewDefault.max, DEFAULT_REVIEW_POOL_MAX);
  assert.equal(reviewDefault.connectionTimeoutMillis, DEFAULT_CONNECTION_TIMEOUT_MS);
  assert.equal(reviewDefault.idleTimeoutMillis, DEFAULT_IDLE_TIMEOUT_MS);

  // Specific env vars override shared fallback, clamped to [MIN_POOL_MAX, MAX_POOL_MAX].
  const specific = resolvePoolConfig('review', 'postgres://review@localhost/db', {
    DATABASE_POOL_MAX: '8',
    DATABASE_REVIEW_POOL_MAX: '20',
    DATABASE_CONNECTION_TIMEOUT_MS: '3000',
    DATABASE_IDLE_TIMEOUT_MS: '15000',
  });
  assert.equal(specific.max, 20);
  assert.equal(specific.connectionTimeoutMillis, 3000);
  assert.equal(specific.idleTimeoutMillis, 15000);

  const sharedFallback = resolvePoolConfig('auth', 'postgres://auth@localhost/db', {
    DATABASE_POOL_MAX: '14',
  });
  assert.equal(sharedFallback.max, 14);

  // Out-of-range values clamp cleanly; invalid strings fall back to defaults.
  const clampedHigh = resolvePoolConfig('review', 'postgres://review@localhost/db', {
    DATABASE_REVIEW_POOL_MAX: '9999',
  });
  assert.equal(clampedHigh.max, MAX_POOL_MAX);

  const clampedLow = resolvePoolConfig('auth', 'postgres://auth@localhost/db', {
    DATABASE_AUTH_POOL_MAX: '0',
  });
  assert.equal(clampedLow.max, MIN_POOL_MAX);

  const invalid = resolvePoolConfig('review', 'postgres://review@localhost/db', {
    DATABASE_REVIEW_POOL_MAX: 'not-a-number',
    DATABASE_CONNECTION_TIMEOUT_MS: '12.5',
  });
  assert.equal(invalid.max, DEFAULT_REVIEW_POOL_MAX);
  assert.equal(invalid.connectionTimeoutMillis, DEFAULT_CONNECTION_TIMEOUT_MS);
});

test('attachFluidDatabasePool attaches when available and safely no-ops otherwise', () => {
  const attached = [];
  const fakePool = {name: 'reviewDb'};

  const ok = attachFluidDatabasePool(fakePool, () => ({
    attachDatabasePool(pool) {
      attached.push(pool);
    },
  }));
  assert.equal(ok, true);
  assert.deepEqual(attached, [fakePool]);

  const missing = attachFluidDatabasePool(fakePool, () => null);
  assert.equal(missing, false);

  const throws = attachFluidDatabasePool(fakePool, () => {
    throw new Error('not on vercel');
  });
  assert.equal(throws, false);
});

test('executeVerifiedBatch runs Home and Mark sheet bundles on 1 checkout with SAVEPOINT 42883 resilience', async (t) => {
  const db = new PGlite();
  t.after(async () => {
    await db.close();
  });

  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  for (const file of (await readdir('postgres/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }

  const studentId = crypto.randomUUID();
  await db.query(
    'insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())',
    [studentId, 'student'],
  );

  // 1. Home bundle (read-only) checks out exactly 1 connection and emits 1 perf log.
  let homeConnects = 0;
  const homeLogs = [];
  const homeResult = await executeVerifiedBatch(
    async () => {
      homeConnects += 1;
      return createPgliteClient(db);
    },
    studentId,
    async (batch) => {
      const ov = (await batch.query('select traps.overview() as r')).rows[0]?.r ?? null;
      const prog = (await batch.query('select traps.progress() as r')).rows[0]?.r ?? null;
      const h = (await batch.query('select traps.home() as r')).rows[0]?.r ?? null;
      const act = (await batch.optionalQuery('select traps.activity($1) as r', [7]))?.rows[0]?.r ?? null;
      const queues = (await batch.optionalQuery('select traps.queue_counts() as r'))?.rows[0]?.r ?? null;
      const resolvedIssues =
        (await batch.optionalQuery('select traps.resolved_issues_count() as r'))?.rows[0]?.r ?? null;
      return {ov, prog, h, act, queues, resolvedIssues};
    },
    {timing: 'home', readOnly: true, perfLogs: true, logInfo: (line) => homeLogs.push(JSON.parse(line))},
  );

  assert.equal(homeConnects, 1, 'Home bundle must check out at most 1 reviewDb connection');
  assert.ok(homeResult.ov && Array.isArray(homeResult.ov.concepts));
  assert.ok(homeResult.prog && typeof homeResult.prog.answered === 'number');
  assert.ok(homeResult.h && typeof homeResult.h.today === 'string');
  assert.ok(Array.isArray(homeResult.act) && homeResult.act.length === 7);
  assert.ok(homeResult.queues && typeof homeResult.queues.slipping === 'number');
  assert.equal(homeResult.resolvedIssues, 0);
  assert.equal(homeLogs.length, 1);
  assert.equal(homeLogs[0].event, 'recall_rpc_timing');
  assert.equal(homeLogs[0].op, 'home');
  assert.equal(homeLogs[0].batch, true);
  assert.equal(homeLogs[0].ok, true);

  // 2. Mark sheet bundle (read-only) checks out exactly 1 connection.
  let progressConnects = 0;
  const progressResult = await executeVerifiedBatch(
    async () => {
      progressConnects += 1;
      return createPgliteClient(db);
    },
    studentId,
    async (batch) => {
      const prog = (await batch.query('select traps.progress() as r')).rows[0]?.r ?? null;
      const h = (await batch.query('select traps.home() as r')).rows[0]?.r ?? null;
      const ov = (await batch.query('select traps.overview() as r')).rows[0]?.r ?? null;
      const act = (await batch.optionalQuery('select traps.activity($1) as r', [60]))?.rows[0]?.r ?? null;
      const readiness =
        (await batch.optionalQuery('select traps.subject_readiness() as r'))?.rows[0]?.r ?? null;
      return {prog, h, ov, act, readiness};
    },
    {timing: 'progress', readOnly: true},
  );

  assert.equal(progressConnects, 1, 'Mark sheet bundle must check out at most 1 reviewDb connection');
  assert.ok(progressResult.prog && progressResult.h && progressResult.ov);
  assert.ok(Array.isArray(progressResult.act) && progressResult.act.length === 60);
  assert.ok(Array.isArray(progressResult.readiness));

  // 3. Optional RPC throwing 42883 (both parameter-free and parameterized) returns null
  //    without aborting sibling queries in the same transaction.
  let optConnects = 0;
  const optResult = await executeVerifiedBatch(
    async () => {
      optConnects += 1;
      return createPgliteClient(db);
    },
    studentId,
    async (batch) => {
      const before = (await batch.query('select traps.home() as r')).rows[0]?.r ?? null;
      const missingNoArgs = await batch.optionalQuery('select traps.nonexistent_optional_fn() as r');
      const missingWithArgs = await batch.optionalQuery(
        'select traps.nonexistent_optional_fn($1::int) as r',
        [7],
      );
      const after = (await batch.query('select traps.overview() as r')).rows[0]?.r ?? null;
      return {before, missingNoArgs, missingWithArgs, after};
    },
    {readOnly: true},
  );

  assert.equal(optConnects, 1);
  assert.ok(optResult.before && typeof optResult.before.today === 'string');
  assert.equal(optResult.missingNoArgs, null);
  assert.equal(optResult.missingWithArgs, null);
  assert.ok(optResult.after && Array.isArray(optResult.after.concepts));

  // 4. Onboarding-enabled bundle uses readOnly: false so traps.onboarding_state() upsert succeeds on 1 checkout.
  let obConnects = 0;
  const obResult = await executeVerifiedBatch(
    async () => {
      obConnects += 1;
      return createPgliteClient(db);
    },
    studentId,
    async (batch) => {
      const ob = (await batch.optionalQuery('select traps.onboarding_state() as r'))?.rows[0]?.r ?? null;
      const h = (await batch.query('select traps.home() as r')).rows[0]?.r ?? null;
      return {ob, h};
    },
    {readOnly: false},
  );
  assert.equal(obConnects, 1);
  assert.ok(obResult.ob && typeof obResult.ob.exam === 'string');
  assert.ok(obResult.h && typeof obResult.h.today === 'string');

  // 5. Non-42883 error propagates and rolls back the transaction cleanly.
  const otherId = crypto.randomUUID(); // not in gate.members -> 42501
  await assert.rejects(
    () =>
      executeVerifiedBatch(
        async () => createPgliteClient(db),
        otherId,
        async (batch) => {
          await batch.optionalQuery('select traps.queue_counts() as r');
        },
        {readOnly: true},
      ),
    {code: '42501'},
  );
});

/** Deterministic virtual clock scheduler for testing tab warmup timing, visibility, and debounce. */
function createFakeClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  const idles = new Map();

  const scheduler = {
    setTimeout(fn, ms) {
      const id = nextId++;
      timers.set(id, {at: now + ms, fn});
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    requestIdleCallback(cb, opts) {
      const id = nextId++;
      idles.set(id, {at: now + (opts?.timeout ?? 0), cb});
      return id;
    },
    cancelIdleCallback(id) {
      idles.delete(id);
    },
  };

  function advance(ms) {
    const target = now + ms;
    while (true) {
      let earliestAt = Infinity;
      let earliestKind = null;
      let earliestId = null;

      for (const [id, entry] of timers) {
        if (entry.at <= target && entry.at < earliestAt) {
          earliestAt = entry.at;
          earliestKind = 'timer';
          earliestId = id;
        }
      }
      for (const [id, entry] of idles) {
        if (entry.at <= target && entry.at < earliestAt) {
          earliestAt = entry.at;
          earliestKind = 'idle';
          earliestId = id;
        }
      }
      if (earliestId === null) break;
      now = earliestAt;
      if (earliestKind === 'timer') {
        const entry = timers.get(earliestId);
        timers.delete(earliestId);
        entry.fn();
      } else {
        const entry = idles.get(earliestId);
        idles.delete(earliestId);
        entry.cb();
      }
    }
    now = target;
  }

  function flushIdle() {
    for (const [id, entry] of [...idles]) {
      idles.delete(id);
      entry.cb();
    }
  }

  return {
    scheduler,
    advance,
    flushIdle,
    get now() {
      return now;
    },
    get pendingCount() {
      return timers.size + idles.size;
    },
  };
}

function createFakeDoc(initialHidden = false) {
  let hidden = initialHidden;
  const listeners = new Set();
  return {
    get hidden() {
      return hidden;
    },
    setHidden(next) {
      hidden = next;
      for (const listener of [...listeners]) listener();
    },
    addEventListener(type, listener) {
      if (type === 'visibilitychange') listeners.add(listener);
    },
    removeEventListener(type, listener) {
      if (type === 'visibilitychange') listeners.delete(listener);
    },
  };
}

test('startTabWarmup schedules zero prefetches while hidden and cancels pending timers on hide', () => {
  const clock = createFakeClock();
  const doc = createFakeDoc(true);
  const prefetched = [];

  const cleanup = startTabWarmup({
    targets: ['/bank', '/log', '/progress', '/traps'],
    epoch: 0,
    prefetch: (href) => prefetched.push({href, at: clock.now}),
    doc,
    scheduler: clock.scheduler,
  });

  // While hidden, zero timers or prefetches are scheduled.
  assert.equal(clock.pendingCount, 0);
  clock.advance(20_000);
  assert.equal(prefetched.length, 0);

  // Becoming visible schedules warmup; first prefetch runs on idle, second after WARMUP_STAGGER_MS.
  doc.setHidden(false);
  assert.equal(clock.pendingCount, 1);
  clock.flushIdle();
  assert.deepEqual(prefetched.map((p) => p.href), ['/bank']);
  // Only one stagger timer is active at a time.
  assert.equal(clock.pendingCount, 1);

  // Hiding mid-wave immediately cancels the pending stagger timer.
  doc.setHidden(true);
  assert.equal(clock.pendingCount, 0);
  clock.advance(20_000);
  assert.deepEqual(prefetched.map((p) => p.href), ['/bank']);

  // Becoming visible again resumes from the remaining targets without repeating '/bank'.
  doc.setHidden(false);
  clock.flushIdle();
  assert.deepEqual(prefetched.map((p) => p.href), ['/bank', '/log']);
  clock.advance(WARMUP_STAGGER_MS);
  assert.deepEqual(prefetched.map((p) => p.href), ['/bank', '/log', '/progress']);
  clock.advance(WARMUP_STAGGER_MS);
  assert.deepEqual(prefetched.map((p) => p.href), ['/bank', '/log', '/progress', '/traps']);
  assert.equal(clock.pendingCount, 0);

  cleanup();
});

test('startTabWarmup debounces post-mutation epoch waves with a quiet cooldown and sequential stagger', () => {
  const clock = createFakeClock();
  const doc = createFakeDoc(false);
  const prefetched = [];

  // Use fallback timeout scheduler (no requestIdleCallback) to verify exact timings.
  const fallbackScheduler = {
    setTimeout: clock.scheduler.setTimeout,
    clearTimeout: clock.scheduler.clearTimeout,
  };

  // Rapid mutations bump epoch 1 -> 2 -> 3 within 1500ms: previous cooldowns are cancelled.
  let cleanup = startTabWarmup({
    targets: ['/bank', '/progress'],
    epoch: 1,
    prefetch: (href) => prefetched.push({href, at: clock.now}),
    doc,
    scheduler: fallbackScheduler,
  });
  clock.advance(1_000);
  cleanup();

  cleanup = startTabWarmup({
    targets: ['/bank', '/progress'],
    epoch: 2,
    prefetch: (href) => prefetched.push({href, at: clock.now}),
    doc,
    scheduler: fallbackScheduler,
  });
  clock.advance(1_000);
  cleanup();

  cleanup = startTabWarmup({
    targets: ['/bank', '/progress'],
    epoch: 3,
    prefetch: (href) => prefetched.push({href, at: clock.now}),
    doc,
    scheduler: fallbackScheduler,
  });

  // Zero prefetches during the cooldown + idle window.
  clock.advance(WARMUP_EPOCH_COOLDOWN_MS + WARMUP_IDLE_FALLBACK_MS - 1);
  assert.equal(prefetched.length, 0);

  // First target prefetches once cooldown + idle completes.
  clock.advance(1);
  assert.deepEqual(prefetched.map((p) => p.href), ['/bank']);

  // Second target waits WARMUP_STAGGER_MS.
  clock.advance(WARMUP_STAGGER_MS - 1);
  assert.equal(prefetched.length, 1);
  clock.advance(1);
  assert.deepEqual(prefetched.map((p) => p.href), ['/bank', '/progress']);
  assert.equal(prefetched[1].at - prefetched[0].at, WARMUP_STAGGER_MS);

  cleanup();
});

test('regression guards: Home and Mark sheet stay on single-checkout batches and warmup checks visibility', () => {
  const homePage = src('app/page.tsx');
  assert.match(homePage, /homeBundle\(/);
  assert.doesNotMatch(homePage, /Promise\.all\(\[\s*overview\(\)/);

  const progressPage = src('app/(student)/progress/page.tsx');
  assert.match(progressPage, /progressBundle\(/);
  assert.doesNotMatch(progressPage, /Promise\.all\(\[\s*progress\(\)/);

  const session = src('lib/session.ts');
  assert.match(session, /resolvePoolConfig\('auth'/);
  assert.match(session, /resolvePoolConfig\('review'/);
  assert.match(session, /attachFluidDatabasePool\(authDb\)/);
  assert.match(session, /attachFluidDatabasePool\(reviewDb\)/);
  assert.doesNotMatch(session, /new Pool\(\{connectionString:cfg\.(authDb|reviewDb),max:4\}\)/);

  const warmup = src('components/ui/useTabWarmup.ts');
  assert.match(warmup, /startTabWarmup\(/);
  assert.match(warmup, /doc:\s*document/);
});
