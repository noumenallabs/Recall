import assert from 'node:assert/strict';
import {readdir, readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';

// Harness with per-request React cache() simulation and query/checkout counters so we can
// assert exact round-trip and traps.whoami() counts against real Recall PostgreSQL migrations.
const harness = {
  db: null,
  headers: new Headers(),
  cookies: new Map(),
  redirects: [],
  notFounds: 0,
  authQueries: [],
  reviewCheckouts: 0,
  reviewQueries: [],
  requestCaches: new WeakMap(),
};

function resetRequestCache() {
  harness.requestCaches = new WeakMap();
}

function resetCounters() {
  harness.authQueries = [];
  harness.reviewCheckouts = 0;
  harness.reviewQueries = [];
  harness.redirects = [];
  harness.notFounds = 0;
}

let chain = Promise.resolve();
const serialized = (fn) => {
  const next = chain.then(fn, fn);
  chain = next.catch(() => {});
  return next;
};

async function runAsRole(role, searchPath, sql, params, isAuth) {
  return serialized(async () => {
    const db = harness.db;
    if (!db) throw new Error('PGlite test database not initialized');
    const text = typeof sql === 'string' ? sql : sql.text;
    const values = typeof sql === 'string' ? params : sql.values;
    if (isAuth) {
      harness.authQueries.push({sql: text, params: values});
    } else {
      harness.reviewQueries.push({sql: text, params: values});
    }
    if (!values?.length && /^(commit|rollback)$/i.test(text.trim())) {
      const res = await db.query(text);
      await db.exec('reset role; reset search_path;').catch(() => {});
      return {rows: res.rows ?? [], rowCount: res.rows?.length ?? res.affectedRows ?? 0};
    }
    const staysInTx = /^begin\b/i.test(text.trim()) && !/\bcommit\b/i.test(text);
    const isMulti = !values?.length && text.includes(';');
    if (!/^(select\s+\*\s+from\s+study_api|select\s+study_api)/i.test(text.trim())) {
      await db.exec(`set role ${role}; set search_path = ${searchPath};`);
    }
    try {
      if (isMulti) {
        const results = await db.exec(text);
        return results.map((r) => ({rows: r.rows ?? [], rowCount: r.rows?.length ?? r.affectedRows ?? 0}));
      }
      const res = await db.query(text, values ?? []);
      return {rows: res.rows ?? [], rowCount: res.rows?.length ?? res.affectedRows ?? 0};
    } finally {
      if (!staysInTx) {
        await db.exec('reset role; reset search_path;').catch(() => {});
      }
    }
  });
}

class MockPool {
  constructor(opts = {}) {
    const u = new URL(opts.connectionString);
    this.isAuth = u.username === 'recall_auth_test';
    this.role = this.isAuth ? 'recall_auth_runtime' : 'recall_web';
    this.searchPath = this.isAuth ? 'recall_auth' : 'public';
  }
  query(sql, params) {
    return runAsRole(this.role, this.searchPath, sql, params, this.isAuth);
  }
  async connect() {
    const pool = this;
    if (!pool.isAuth) harness.reviewCheckouts += 1;
    return {
      query(sql, params) {
        return pool.query(sql, params);
      },
      release() {},
    };
  }
  async end() {}
}

class RedirectSentinel extends Error {
  constructor(url) {
    super(`NEXT_REDIRECT:${url}`);
    this.url = url;
  }
}

class NotFoundSentinel extends Error {
  constructor() {
    super('NEXT_NOT_FOUND');
  }
}

globalThis.__RECALL_PREFLIGHT_TEST__ = {
  Pool: MockPool,
  cache: (fn) => {
    return (...args) => {
      let map = harness.requestCaches.get(fn);
      if (!map) {
        map = new Map();
        harness.requestCaches.set(fn, map);
      }
      const key = JSON.stringify(args);
      if (map.has(key)) return map.get(key);
      const val = fn(...args);
      map.set(key, val);
      return val;
    };
  },
  headers: async () => harness.headers,
  cookies: async () => ({
    get: (name) => (harness.cookies.has(name) ? {name, value: harness.cookies.get(name)} : undefined),
    getAll: () => [...harness.cookies.entries()].map(([name, value]) => ({name, value})),
    set: (name, value) => {
      if (typeof name === 'object' && name) harness.cookies.set(name.name, name.value);
      else harness.cookies.set(name, value);
    },
    delete: (name) => harness.cookies.delete(name),
  }),
  redirect: (url) => {
    harness.redirects.push(url);
    throw new RedirectSentinel(url);
  },
  notFound: () => {
    harness.notFounds += 1;
    throw new NotFoundSentinel();
  },
};

const VIRTUAL_MODULES = {
  'virtual:server-only': 'export {};',
  'virtual:react': 'export const {cache} = globalThis.__RECALL_PREFLIGHT_TEST__;',
  'virtual:next-headers': 'export const {headers, cookies} = globalThis.__RECALL_PREFLIGHT_TEST__;',
  'virtual:next-navigation': 'export const {redirect, notFound} = globalThis.__RECALL_PREFLIGHT_TEST__;',
  'virtual:pg': 'export const {Pool} = globalThis.__RECALL_PREFLIGHT_TEST__; export default {Pool};',
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') return {url: 'virtual:server-only', shortCircuit: true};
    if (specifier === 'react') return {url: 'virtual:react', shortCircuit: true};
    if (specifier === 'next/headers' || specifier === 'next/headers.js') {
      return {url: 'virtual:next-headers', shortCircuit: true};
    }
    if (specifier === 'next/navigation' || specifier === 'next/navigation.js') {
      return {url: 'virtual:next-navigation', shortCircuit: true};
    }
    if (specifier === 'pg') return {url: 'virtual:pg', shortCircuit: true};
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) {
      if (specifier.endsWith('/calibration') || specifier === './calibration') {
        return nextResolve(`${specifier}.mjs`, context);
      }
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

async function initFullDb() {
  const db = new PGlite();
  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  const files = (await readdir('postgres/migrations'))
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }
  return db;
}

function setSessionCookieFromMap() {
  const parts = [...harness.cookies.entries()].map(([k, v]) => `${k}=${v}`);
  harness.headers = new Headers(parts.length ? {cookie: parts.join('; ')} : {});
}

test('shared verified role, export handlers, and pipelined /review eliminate redundant reviewDb round trips', async (t) => {
  const prevEnv = {
    DATABASE_AUTH_URL: process.env.DATABASE_AUTH_URL,
    DATABASE_REVIEW_URL: process.env.DATABASE_REVIEW_URL,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    RECALL_GUEST_MODE: process.env.RECALL_GUEST_MODE,
  };
  t.after(async () => {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    if (harness.db) {
      await harness.db.close();
      harness.db = null;
    }
  });

  process.env.DATABASE_AUTH_URL = 'postgres://recall_auth_test@127.0.0.1:5432/postgres';
  process.env.DATABASE_REVIEW_URL = 'postgres://recall_review_test@127.0.0.1:5432/postgres';
  process.env.BETTER_AUTH_URL = 'http://127.0.0.1:3000';
  process.env.BETTER_AUTH_SECRET = '0123456789abcdef0123456789abcdef';
  process.env.RECALL_GUEST_MODE = '1';

  harness.db = await initFullDb();
  const sessionMod = await import('../lib/session.ts');
  const trapsMod = await import('../lib/traps.ts');
  const exportJsonMod = await import('../app/(student)/settings/export/route.ts');
  const exportAnkiMod = await import('../app/(student)/settings/export/anki/route.ts');

  // Seed a signed guest session cookie so we can reassign its userId for different roles/ages.
  harness.cookies.clear();
  harness.headers = new Headers();
  resetRequestCache();
  assert.equal((await sessionMod.startGuestSession()).status, 'guest');
  setSessionCookieFromMap();
  resetRequestCache();
  const guestUser = await sessionMod.verifiedUser();
  assert.ok(guestUser);

  // 1. Aged email student (> 8h session) runs select traps.whoami() as r at most once across
  //    verifiedUser() and myRole() within one request.
  const agedStudentId = '30000000-0000-4000-8000-000000000001';
  await harness.db.query(
    `insert into recall_auth."user" (id, name, email, "emailVerified", "isAnonymous")
     values ($1, 'Aged Email Student', 'aged-student@fixture.invalid', true, false)`,
    [agedStudentId],
  );
  await harness.db.query(
    `insert into gate.members (user_id, role) values ($1, 'student')`,
    [agedStudentId],
  );
  await harness.db.query(
    `update recall_auth.session
     set "userId" = $1, "createdAt" = now() - interval '9 hours', "updatedAt" = now()
     where "userId" = $2`,
    [agedStudentId, guestUser.id],
  );

  resetRequestCache();
  resetCounters();
  const u = await sessionMod.verifiedUser();
  const r1 = await trapsMod.myRole();
  const r2 = await trapsMod.myRole();
  assert.equal(u?.id, agedStudentId);
  assert.equal(r1, 'student');
  assert.equal(r2, 'student');
  assert.equal(harness.authQueries.length, 1, 'expected 1 authDb query per request');
  const whoamiCount = harness.reviewQueries.filter((q) => /traps\.whoami\(\)/.test(q.sql)).length;
  assert.equal(whoamiCount, 1, `expected traps.whoami() at most once, got ${whoamiCount}`);
  assert.equal(harness.reviewCheckouts, 1, 'expected 1 reviewDb checkout across verifiedUser + myRole');

  // 2. Export handlers: student gets valid export in 1 reviewDb checkout (no preflight whoami).
  resetRequestCache();
  resetCounters();
  await harness.db.query(
    `update recall_auth.session set "createdAt" = now() where "userId" = $1`,
    [agedStudentId],
  );
  const jsonRes = await exportJsonMod.GET();
  assert.equal(jsonRes.status, 200);
  assert.equal(jsonRes.headers.get('cache-control'), 'no-store');
  assert.equal(harness.reviewCheckouts, 1, 'JSON export should use 1 reviewDb checkout for student');
  assert.equal(
    harness.reviewQueries.filter((q) => /traps\.whoami\(\)/.test(q.sql)).length,
    0,
    'JSON export must not run preflight traps.whoami()',
  );

  resetRequestCache();
  resetCounters();
  const ankiRes = await exportAnkiMod.GET(new Request('http://localhost/settings/export/anki?format=tsv'));
  assert.equal(ankiRes.status, 422);
  assert.deepEqual(await ankiRes.json(), {
    error: 'No cards match your current pool and filter selection.',
    code: 'EMPTY_EXPORT',
  });
  assert.equal(ankiRes.headers.get('cache-control'), 'no-store');
  assert.equal(harness.reviewCheckouts, 1, 'Anki export should use 1 reviewDb checkout for student');
  assert.equal(
    harness.reviewQueries.filter((q) => /traps\.whoami\(\)/.test(q.sql)).length,
    0,
    'Anki export must not run preflight traps.whoami()',
  );

  // 2b. Export handlers: signed-out caller gets 404 in 0 reviewDb checkouts.
  const savedHeaders = harness.headers;
  harness.headers = new Headers();
  resetRequestCache();
  resetCounters();
  const signedOutJson = await exportJsonMod.GET();
  assert.equal(signedOutJson.status, 404);
  assert.equal(signedOutJson.headers.get('cache-control'), 'no-store');
  assert.equal(harness.reviewCheckouts, 0, 'signed-out JSON export should use 0 reviewDb checkouts');

  resetRequestCache();
  resetCounters();
  const signedOutAnki = await exportAnkiMod.GET(new Request('http://localhost/settings/export/anki?format=tsv'));
  assert.equal(signedOutAnki.status, 404);
  assert.equal(signedOutAnki.headers.get('cache-control'), 'no-store');
  assert.equal(harness.reviewCheckouts, 0, 'signed-out Anki export should use 0 reviewDb checkouts');
  harness.headers = savedHeaders;

  // 2c. Export handlers: non-student (verified lead_reviewer) gets 404 in 1 reviewDb checkout via Postgres 42501.
  const leadId = '30000000-0000-4000-8000-000000000002';
  await harness.db.query(
    `insert into recall_auth."user" (id, name, email, "emailVerified", "isAnonymous")
     values ($1, 'Lead Reviewer', 'lead@fixture.invalid', true, false)`,
    [leadId],
  );
  await harness.db.query(
    `insert into gate.members (user_id, role, credential_verified_at) values ($1, 'lead_reviewer', now())`,
    [leadId],
  );
  await harness.db.query(
    `update recall_auth.session set "userId" = $1, "createdAt" = now() where "userId" = $2`,
    [leadId, agedStudentId],
  );

  resetRequestCache();
  resetCounters();
  const nonStudentJson = await exportJsonMod.GET();
  assert.equal(nonStudentJson.status, 404);
  assert.equal(nonStudentJson.headers.get('cache-control'), 'no-store');
  assert.equal(harness.reviewCheckouts, 1, 'non-student JSON export should use 1 reviewDb checkout');

  resetRequestCache();
  resetCounters();
  const nonStudentAnki = await exportAnkiMod.GET(new Request('http://localhost/settings/export/anki?format=tsv'));
  assert.equal(nonStudentAnki.status, 404);
  assert.equal(nonStudentAnki.headers.get('cache-control'), 'no-store');
  assert.equal(harness.reviewCheckouts, 1, 'non-student Anki export should use 1 reviewDb checkout');

  // 3. /review (reviewDeskData): executes review_queue_window and can_view_readiness in 1 reviewDb checkout.
  resetRequestCache();
  resetCounters();
  const desk = await sessionMod.reviewDeskData(null, null, null, false);
  assert.ok(desk, 'verified lead_reviewer should load reviewDeskData');
  assert.equal(desk.readiness, true, 'lead_reviewer should have can_view_readiness = true');
  assert.equal(harness.authQueries.length, 1, 'reviewDeskData should use 1 authDb query');
  assert.equal(harness.reviewCheckouts, 1, 'reviewDeskData should use 1 reviewDb checkout instead of 3');
  assert.equal(
    harness.reviewQueries.filter((q) => /traps\.whoami\(\)/.test(q.sql)).length,
    0,
    'reviewDeskData must not run traps.whoami() on the happy path',
  );
  assert.ok(
    harness.reviewQueries.some((q) => /study_api\.review_queue_window/.test(q.sql)),
    'expected review_queue_window query',
  );
  assert.ok(
    harness.reviewQueries.some((q) => /study_api\.can_view_readiness/.test(q.sql)),
    'expected can_view_readiness query',
  );

  // 3b. Student calling reviewDeskData receives SQLSTATE 42501 in 1 reviewDb checkout.
  await harness.db.query(
    `update recall_auth.session set "userId" = $1, "createdAt" = now() where "userId" = $2`,
    [agedStudentId, leadId],
  );
  resetRequestCache();
  resetCounters();
  await assert.rejects(
    () => sessionMod.reviewDeskData(null, null, null, false),
    (err) => sessionMod.errorCode(err) === '42501',
  );
  assert.equal(harness.reviewCheckouts, 1, 'rejected reviewDeskData should use 1 reviewDb checkout');
});
