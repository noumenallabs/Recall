import assert from 'node:assert/strict';
import {readdir, readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';

// Shared harness for runtime verification of lib/session.ts (roleForUser / verifiedUser)
// and lib/traps.ts (myRole / requireStudent) under simulated reviewDb outages.
const harness = {
  db: null,
  headers: new Headers(),
  cookies: new Map(),
  reviewDbFailure: null,
  redirects: [],
};

let chain = Promise.resolve();
const serialized = (fn) => {
  const next = chain.then(fn, fn);
  chain = next.catch(() => {});
  return next;
};

async function runAsRole(role, searchPath, sql, params, isAuth) {
  return serialized(async () => {
    if (!isAuth && harness.reviewDbFailure) {
      throw harness.reviewDbFailure;
    }
    const db = harness.db;
    if (!db) throw new Error('PGlite test database not initialized');
    const text = typeof sql === 'string' ? sql : sql.text;
    const values = typeof sql === 'string' ? params : sql.values;
    const isMulti = !values?.length && text.includes(';');
    await db.exec(`set role ${role}; set search_path = ${searchPath};`);
    try {
      if (isMulti) {
        const results = await db.exec(text);
        return results.map((r) => ({rows: r.rows ?? [], rowCount: r.rows?.length ?? r.affectedRows ?? 0}));
      }
      const res = await db.query(text, values ?? []);
      return {rows: res.rows ?? [], rowCount: res.rows?.length ?? res.affectedRows ?? 0};
    } finally {
      await db.exec('reset role; reset search_path;').catch(() => {});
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
    if (!pool.isAuth && harness.reviewDbFailure) {
      throw harness.reviewDbFailure;
    }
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

globalThis.__RECALL_ERROR_PROP_TEST__ = {
  Pool: MockPool,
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
};

const VIRTUAL_MODULES = {
  'virtual:server-only': 'export {};',
  'virtual:react': 'export const cache = (fn) => fn;',
  'virtual:next-headers': 'export const {headers, cookies} = globalThis.__RECALL_ERROR_PROP_TEST__;',
  'virtual:next-navigation': 'export const {redirect} = globalThis.__RECALL_ERROR_PROP_TEST__;',
  'virtual:pg': 'export const {Pool} = globalThis.__RECALL_ERROR_PROP_TEST__; export default {Pool};',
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
    if (
      (specifier === './db-pools' || specifier === './session-policy' || specifier === './session-pipeline' || specifier === './smtp' || specifier === './session' || specifier === './paged-run') &&
      (context.parentURL?.endsWith('/lib/session.ts') || context.parentURL?.endsWith('/lib/traps.ts'))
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

async function initDb() {
  const db = new PGlite();
  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  const files = (await readdir('postgres/migrations'))
    .filter((f) => f.endsWith('.sql') && f <= '202612100100_guest_mode.sql')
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

test('verifiedUser and requireStudent propagate reviewDb outages while preserving auth redirects', async (t) => {
  const prevEnv = {
    DATABASE_AUTH_URL: process.env.DATABASE_AUTH_URL,
    DATABASE_REVIEW_URL: process.env.DATABASE_REVIEW_URL,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    RECALL_GUEST_MODE: process.env.RECALL_GUEST_MODE,
  };
  t.after(async () => {
    harness.reviewDbFailure = null;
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

  harness.db = await initDb();
  const sessionMod = await import('../lib/session.ts');
  const trapsMod = await import('../lib/traps.ts');

  // 1. Signed-out visitor: requireStudent and runAsStudent redirect to '/'.
  harness.cookies.clear();
  harness.headers = new Headers();
  harness.redirects = [];
  await assert.rejects(
    () => trapsMod.requireStudent(),
    (err) => err instanceof RedirectSentinel && err.url === '/',
  );
  assert.deepEqual(harness.redirects, ['/']);
  harness.redirects = [];
  await assert.rejects(
    () => trapsMod.runAsStudent(() => trapsMod.overview()),
    (err) => err instanceof RedirectSentinel && err.url === '/',
  );
  assert.deepEqual(harness.redirects, ['/']);

  // 2. Active guest student: requireStudent and runAsStudent succeed when DB is healthy.
  assert.equal((await sessionMod.startGuestSession()).status, 'guest');
  setSessionCookieFromMap();
  harness.redirects = [];
  await trapsMod.requireStudent();
  assert.ok(await trapsMod.runAsStudent(() => trapsMod.overview()));
  assert.deepEqual(harness.redirects, []);

  // 3. Active guest student during reviewDb outage: requireStudent and runAsStudent reject instead of redirecting.
  harness.reviewDbFailure = new Error('simulated reviewDb outage');
  harness.redirects = [];
  await assert.rejects(() => trapsMod.requireStudent(), /simulated reviewDb outage/);
  await assert.rejects(() => trapsMod.runAsStudent(() => trapsMod.overview()), /simulated reviewDb outage/);
  assert.deepEqual(harness.redirects, [], 'student guards must not redirect on backend outage');
  harness.reviewDbFailure = null;

  // 4. Aged non-guest session (> 8h): roleForUser checks reviewDb.
  const agedUserId = '20000000-0000-4000-8000-000000000099';
  const currentGuest = await sessionMod.verifiedUser();
  assert.ok(currentGuest);
  await harness.db.query(
    `insert into recall_auth."user" (id, name, email, "emailVerified", "isAnonymous")
     values ($1, 'Aged Student', 'aged@fixture.invalid', true, false)`,
    [agedUserId],
  );
  await harness.db.query(
    `update recall_auth.session set "userId" = $1, "createdAt" = now() - interval '9 hours' where "userId" = $2`,
    [agedUserId, currentGuest.id],
  );

  // 4a. Without any reviewDb error and without a role row, verifiedUser returns null cleanly.
  assert.equal(await sessionMod.verifiedUser(), null);

  // 4b. During a reviewDb outage, roleForUser propagates the error instead of returning null.
  harness.reviewDbFailure = new Error('reviewDb connection refused');
  await assert.rejects(() => sessionMod.verifiedUser(), /reviewDb connection refused/);
  harness.reviewDbFailure = null;

  // 5. Non-student role (reviewer): requireStudent and runAsStudent redirect cleanly to '/'.
  await harness.db.query(
    `insert into gate.members (user_id, role) values ($1, 'reviewer')
     on conflict (user_id) do update set role = excluded.role`,
    [agedUserId],
  );
  await harness.db.query(
    `update recall_auth.session set "createdAt" = now() where "userId" = $1`,
    [agedUserId],
  );
  harness.redirects = [];
  await assert.rejects(
    () => trapsMod.requireStudent(),
    (err) => err instanceof RedirectSentinel && err.url === '/',
  );
  assert.deepEqual(harness.redirects, ['/']);
  harness.redirects = [];
  await assert.rejects(
    () => trapsMod.runAsStudent(() => trapsMod.overview()),
    (err) => err instanceof RedirectSentinel && err.url === '/',
  );
  assert.deepEqual(harness.redirects, ['/']);
});

test('student layout, home page, and ten student pages propagate backend failures instead of redirecting or rendering static retry text', () => {
  const src = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

  // Request-level memoization preserved.
  assert.match(src('lib/session.ts'), /export const verifiedSession\s*=\s*cache\(/);
  assert.match(src('lib/session.ts'), /export const verifiedUser\s*=\s*cache\(/);
  assert.match(src('lib/traps.ts'), /export const myRole\s*=\s*cache\(/);

  // requireStudent and runAsStudent do not swallow backend outages.
  const trapsSrc = src('lib/traps.ts');
  assert.doesNotMatch(trapsSrc, /myRole\(\)\.catch\(/);
  assert.match(trapsSrc, /if\s*\(\s*await myRole\(\)\s*!==\s*'student'\s*\)\s*redirect\('\/'\)/);
  assert.match(trapsSrc, /export async function runAsStudent</);
  assert.match(trapsSrc, /if\s*\(\s*errorCode\(error\)\s*===\s*'42501'\s*\)\s*redirect\('\/'\)/);

  // StudentLayout does not wrap myRole() in try/catch redirect('/').
  const layoutSrc = src('app/(student)/layout.tsx');
  assert.doesNotMatch(layoutSrc, /try\s*\{[\s\S]*myRole\(\)[\s\S]*catch/);
  assert.match(layoutSrc, /const role = await myRole\(\);/);
  assert.match(layoutSrc, /if \(role !== 'student'\) redirect\('\/'\);/);

  // Home route propagates myRole and missing homeBundle payloads to app/error.tsx (no static refresh text).
  const homeSrc = src('app/page.tsx');
  assert.doesNotMatch(homeSrc, /Today couldn’t load/);
  assert.doesNotMatch(homeSrc, /Recall couldn’t load/);
  assert.doesNotMatch(homeSrc, /Refresh to try again\./);
  assert.doesNotMatch(homeSrc, /try\s*\{[^}]*myRole\(\)/);
  assert.match(homeSrc, /if \(!prog \|\| !h\)\s*\{\s*throw new Error\(/);

  // Ten student pages throw on null required payloads instead of redirecting to '/'.
  const studentPages = [
    {rel: 'app/(student)/practice/page.tsx', check: /if \(!set\) throw new Error\(/},
    {rel: 'app/(student)/progress/page.tsx', check: /if \(!data \|\| !h\) throw new Error\(/},
    {rel: 'app/(student)/bank/page.tsx', check: /if \(!subjects\) throw new Error\(/},
    {rel: 'app/(student)/bank/[subject]/page.tsx', check: /if \(!found\) throw new Error\(/},
    {rel: 'app/(student)/bank/practice/page.tsx', check: /if \(!page\) throw new Error\(/},
    {rel: 'app/(student)/settings/page.tsx', check: /if \(!bundle\?\.profile\) throw new Error\(/},
    {rel: 'app/(student)/diagnostic/page.tsx', check: /if \(!set\) throw new Error\(/},
    {rel: 'app/(student)/recheck/page.tsx', check: /if \(!p\) throw new Error\([\s\S]*if \(!set\) throw new Error\(/},
    {rel: 'app/(student)/traps/page.tsx', check: /if \(!data\) throw new Error\(/},
    {rel: 'app/(student)/receipt/[gt]/page.tsx', check: /if \(!r\)\s*\{[\s\S]*?throw new Error\(/},
  ];
  for (const {rel, check} of studentPages) {
    const content = src(rel);
    assert.match(content, check, `${rel} should throw on unexpected null payload`);
  }

  // Valid notFound() and EmptyFocusScreen paths remain intact.
  assert.match(src('app/(student)/bank/[subject]/page.tsx'), /if \(found\.length === 0\) notFound\(\);/);
  assert.match(
    src('app/(student)/receipt/[gt]/page.tsx'),
    /if \(errorCode\(error\) === '42501'\)\s*\{\s*if \(\(await myRole\(\)\) !== 'student'\) redirect\('\/'\);\s*notFound\(\);\s*\}/,
  );
  assert.match(src('app/(student)/diagnostic/page.tsx'), /if \(errorCode\(e\) !== '55000'\) throw e;[\s\S]*<EmptyFocusScreen/);
  assert.match(src('app/(student)/recheck/page.tsx'), /if \(errorCode\(e\) !== '55000'\) throw e;[\s\S]*<EmptyFocusScreen/);

  // Existing error boundaries remain wired to ErrorView with interactive Try again.
  assert.match(src('app/error.tsx'), /<ErrorView error=\{error\} retry=\{retry\} \/>/);
  assert.match(src('app/(student)/error.tsx'), /<ErrorView error=\{error\} retry=\{retry\} inApp \/>/);
  assert.match(src('components/errors/ErrorView.tsx'), /onClick=\{\(\) => retry\(\)\}>Try again<\/button>/);
});
