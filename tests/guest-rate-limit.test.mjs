import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readdir, readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
import net from 'node:net';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';

const harness = {
  db: null,
  headers: new Headers(),
  cookies: new Map(),
};

let chain = Promise.resolve();
const serialized = (fn) => {
  const next = chain.then(fn, fn);
  chain = next.catch(() => {});
  return next;
};

async function runAsRole(role, searchPath, sql, params) {
  return serialized(async () => {
    const db = harness.db;
    if (!db) throw new Error('PGlite test database not initialized');
    const text = typeof sql === 'string' ? sql : sql.text;
    const values = typeof sql === 'string' ? params : sql.values;
    if (!values?.length && /^(commit|rollback)$/i.test(text.trim())) {
      const res = await db.query(text);
      await db.exec('reset role; reset search_path;').catch(() => {});
      return {rows: res.rows ?? [], rowCount: res.rows?.length ?? res.affectedRows ?? 0};
    }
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
    return runAsRole(this.role, this.searchPath, sql, params);
  }
  async connect() {
    const pool = this;
    return {
      query(sql, params) {
        return pool.query(sql, params);
      },
      release() {},
    };
  }
  async end() {}
}

class MockNextResponse extends Response {
  constructor(body, init = {}) {
    super(body, init);
    this._cookies = new Map();
    this.cookies = {
      set: (name, value, opts) => {
        if (typeof name === 'object' && name) this._cookies.set(name.name, name);
        else this._cookies.set(name, {name, value, ...opts});
      },
      get: (name) => this._cookies.get(name),
    };
  }
  static json(data, init = {}) {
    const headers = new Headers(init.headers);
    if (!headers.has('content-type')) headers.set('content-type', 'application/json');
    return new MockNextResponse(JSON.stringify(data), {...init, headers});
  }
}

globalThis.__RECALL_RATE_LIMIT_TEST__ = {
  Pool: MockPool,
  NextResponse: MockNextResponse,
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
    const err = new Error(`NEXT_REDIRECT:${url}`);
    err.url = url;
    throw err;
  },
  revalidatePath: () => {},
};

const VIRTUAL_MODULES = {
  'virtual:server-only': 'export {};',
  'virtual:react': 'export const cache = (fn) => fn;',
  'virtual:next-headers': 'export const {headers, cookies} = globalThis.__RECALL_RATE_LIMIT_TEST__;',
  'virtual:next-server': 'export const {NextResponse} = globalThis.__RECALL_RATE_LIMIT_TEST__;',
  'virtual:next-navigation': 'export const {redirect} = globalThis.__RECALL_RATE_LIMIT_TEST__;',
  'virtual:next-cache': 'export const {revalidatePath} = globalThis.__RECALL_RATE_LIMIT_TEST__;',
  'virtual:pg': 'export const {Pool} = globalThis.__RECALL_RATE_LIMIT_TEST__; export default {Pool};',
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') return {url: 'virtual:server-only', shortCircuit: true};
    if (specifier === 'react') return {url: 'virtual:react', shortCircuit: true};
    if (specifier === 'next/headers' || specifier === 'next/headers.js') {
      return {url: 'virtual:next-headers', shortCircuit: true};
    }
    if (specifier === 'next/server' || specifier === 'next/server.js') {
      return {url: 'virtual:next-server', shortCircuit: true};
    }
    if (specifier === 'next/navigation' || specifier === 'next/navigation.js') {
      return {url: 'virtual:next-navigation', shortCircuit: true};
    }
    if (specifier === 'next/cache' || specifier === 'next/cache.js') {
      return {url: 'virtual:next-cache', shortCircuit: true};
    }
    if (specifier === 'pg') return {url: 'virtual:pg', shortCircuit: true};
    if (
      (specifier === './db-pools' || specifier === './session-policy' || specifier === './session-pipeline' || specifier === './smtp') &&
      context.parentURL?.endsWith('/lib/session.ts')
    ) {
      return nextResolve(`${specifier}.ts`, context);
    }
    if (specifier === '../../lib/session' && context.parentURL?.endsWith('/app/start/route.ts')) {
      return nextResolve(`${specifier}.ts`, context);
    }
    if (specifier === '../../lib/offline-queue' && context.parentURL?.endsWith('/app/start/route.ts')) {
      return nextResolve(`${specifier}.mjs`, context);
    }
    if (specifier === '../lib/session' && context.parentURL?.endsWith('/app/actions.ts')) {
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

async function startMockSmtpServer() {
  const messages = [];
  const server = net.createServer((socket) => {
    let inData = false;
    let current = {to: [], data: ''};
    let buf = '';
    socket.write('220 localhost mock-smtp\r\n');
    socket.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      while (true) {
        if (inData) {
          const endIdx = buf.indexOf('\r\n.\r\n');
          if (endIdx === -1) break;
          current.data += buf.slice(0, endIdx);
          buf = buf.slice(endIdx + 5);
          inData = false;
          messages.push({...current});
          current = {to: [], data: ''};
          socket.write('250 OK\r\n');
          continue;
        }
        const lineEnd = buf.indexOf('\r\n');
        if (lineEnd === -1) break;
        const line = buf.slice(0, lineEnd);
        buf = buf.slice(lineEnd + 2);
        const upper = line.toUpperCase();
        if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          socket.write('250 localhost\r\n');
        } else if (upper.startsWith('MAIL FROM:')) {
          socket.write('250 OK\r\n');
        } else if (upper.startsWith('RCPT TO:')) {
          const match = line.match(/<([^>]+)>/);
          if (match) current.to.push(match[1]);
          socket.write('250 OK\r\n');
        } else if (upper === 'DATA') {
          inData = true;
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (upper === 'QUIT') {
          socket.write('221 Bye\r\n');
          socket.end();
        } else {
          socket.write('250 OK\r\n');
        }
      }
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  return {
    port: addr.port,
    messages,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

async function initAuthDb() {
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

function headersWithCookies(extra = {}) {
  const h = new Headers(extra);
  const parts = [...harness.cookies.entries()].map(([k, v]) => `${k}=${v}`);
  if (parts.length) h.set('cookie', parts.join('; '));
  return h;
}

function bucketHash(secret, kind, key) {
  return createHmac('sha256', secret).update(`${kind}\0${key}`).digest('hex');
}

test('guest session minting, upgrade OTPs, and otp_budget/verification retention are bounded', async (t) => {
  const secret = '0123456789abcdef0123456789abcdef';
  const smtp = await startMockSmtpServer();
  const prevEnv = {
    DATABASE_AUTH_URL: process.env.DATABASE_AUTH_URL,
    DATABASE_REVIEW_URL: process.env.DATABASE_REVIEW_URL,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    SMTP_URL: process.env.SMTP_URL,
    SMTP_FROM: process.env.SMTP_FROM,
    RECALL_GUEST_MODE: process.env.RECALL_GUEST_MODE,
  };
  t.after(async () => {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await smtp.close();
    if (harness.db) {
      await harness.db.close();
      harness.db = null;
    }
  });

  process.env.DATABASE_AUTH_URL = 'postgres://recall_auth_test@127.0.0.1:5432/postgres';
  process.env.DATABASE_REVIEW_URL = 'postgres://recall_review_test@127.0.0.1:5432/postgres';
  process.env.BETTER_AUTH_URL = 'http://127.0.0.1:3000';
  process.env.BETTER_AUTH_SECRET = secret;
  process.env.SMTP_URL = `smtp://127.0.0.1:${smtp.port}`;
  process.env.SMTP_FROM = 'noreply@recall.invalid';
  process.env.RECALL_GUEST_MODE = '1';

  harness.db = await initAuthDb();
  const sessionMod = await import('../lib/session.ts');
  const startRoute = await import('../app/start/route.ts');
  const actions = await import('../app/actions.ts');

  // 1. Unit checks for trusted client IP extraction.
  await t.test('extractClientIp prefers x-real-ip, uses rightmost x-forwarded-for hop, and rejects garbage', () => {
    assert.equal(
      sessionMod.extractClientIp(new Headers({'x-real-ip': '203.0.113.5', 'x-forwarded-for': '198.51.100.1'})),
      '203.0.113.5',
    );
    assert.equal(
      sessionMod.extractClientIp(new Headers({'x-forwarded-for': '198.51.100.1, 203.0.113.10'})),
      '203.0.113.10',
    );
    assert.equal(
      sessionMod.extractClientIp(new Headers({'x-forwarded-for': '::ffff:203.0.113.10'})),
      '203.0.113.10',
    );
    assert.equal(
      sessionMod.extractClientIp(new Headers({'x-forwarded-for': '203.0.113.10:54321'})),
      '203.0.113.10',
    );
    assert.equal(
      sessionMod.extractClientIp(new Headers({'x-forwarded-for': '[2001:db8::1]:443'})),
      '2001:db8::1',
    );
    assert.equal(sessionMod.extractClientIp(new Headers({'x-forwarded-for': 'not-an-ip'})), null);
    assert.equal(sessionMod.extractClientIp(new Headers()), null);
  });

  // 2. Seed stale and active rows before the first budget() call to verify opportunistic pruning.
  await harness.db.query(
    `insert into recall_auth.otp_budget (bucket, window_base, used) values
      ('stale-bucket-1', date_bin(interval '15 minutes', now(), timestamptz '2020-01-01T00:00Z') - interval '2 hours', 5),
      ('active-bucket-1', date_bin(interval '15 minutes', now(), timestamptz '2020-01-01T00:00Z'), 2)`,
  );
  await harness.db.query(
    `insert into recall_auth.verification (id, identifier, value, "expiresAt", "createdAt", "updatedAt") values
      (gen_random_uuid(), 'expired-verif', 'hash:0', now() - interval '10 minutes', now() - interval '15 minutes', now() - interval '15 minutes'),
      (gen_random_uuid(), 'active-verif', 'hash:0', now() + interval '10 minutes', now(), now())`,
  );

  // 3. Rotating guests from one IP cannot exceed GUEST_UPGRADE_SEND_IP_LIMIT SMTP deliveries
  //    and throttled requests do not bloat recall_auth.otp_budget.
  const attackerIp = '203.0.113.10';
  let lastGuestCookies = new Map();
  for (let g = 1; g <= 3; g++) {
    harness.cookies = new Map();
    harness.headers = new Headers({
      host: '127.0.0.1:3000',
      'sec-fetch-site': 'same-origin',
      'x-forwarded-for': attackerIp,
      accept: 'application/json',
    });
    const res = await startRoute.POST({
      headers: harness.headers,
      nextUrl: new URL('http://127.0.0.1:3000/start'),
    });
    assert.equal(res.status, 200, `guest ${g} should start cleanly`);
    lastGuestCookies = new Map(harness.cookies);

    const budgetCountBeforeGuest3 = g === 3
      ? Number((await harness.db.query('select count(*)::int as n from recall_auth.otp_budget')).rows[0].n)
      : null;

    for (let i = 1; i <= 5; i++) {
      harness.headers = headersWithCookies({
        host: '127.0.0.1:3000',
        'x-forwarded-for': g === 3 ? `198.51.100.${i}, ${attackerIp}` : attackerIp,
      });
      const form = new FormData();
      form.set('email', `probe-g${g}-${i}@example.invalid`);
      await actions.upgradeGuestEmail({step: 'email'}, form);
    }

    if (g === 3) {
      const budgetCountAfterGuest3 = Number(
        (await harness.db.query('select count(*)::int as n from recall_auth.otp_budget')).rows[0].n,
      );
      assert.equal(
        budgetCountAfterGuest3,
        budgetCountBeforeGuest3,
        'throttled upgrade OTP requests must not insert per-guest or per-email rows into otp_budget',
      );
    }
  }

  assert.equal(
    smtp.messages.length,
    sessionMod.GUEST_UPGRADE_SEND_IP_LIMIT,
    `expected SMTP sends to be capped at ${sessionMod.GUEST_UPGRADE_SEND_IP_LIMIT}, got ${smtp.messages.length}`,
  );

  // Verify opportunistic pruning ran during budget(): stale rows removed, active rows preserved.
  const remainingSeededBudgets = (
    await harness.db.query(
      `select bucket, used from recall_auth.otp_budget where bucket in ('stale-bucket-1', 'active-bucket-1') order by bucket`,
    )
  ).rows;
  assert.deepEqual(remainingSeededBudgets, [{bucket: 'active-bucket-1', used: 2}]);
  const remainingSeededVerifs = (
    await harness.db.query(
      `select identifier from recall_auth.verification where identifier in ('expired-verif', 'active-verif') order by identifier`,
    )
  ).rows;
  assert.deepEqual(remainingSeededVerifs, [{identifier: 'active-verif'}]);

  // 4. Guest upgrade OTP verify enforces IP cap before per-guest/per-email otp_budget writes.
  const verifyIp = '203.0.113.20';
  const verifyIpBucket = bucketHash(secret, 'upgrade-verify', `ip:${verifyIp}`);
  await harness.db.query(
    `insert into recall_auth.otp_budget (bucket, window_base, used)
     values ($1, date_bin(interval '15 minutes', now(), timestamptz '2020-01-01T00:00Z'), $2)`,
    [verifyIpBucket, sessionMod.GUEST_UPGRADE_VERIFY_IP_LIMIT],
  );
  const budgetCountBeforeVerify = Number(
    (await harness.db.query('select count(*)::int as n from recall_auth.otp_budget')).rows[0].n,
  );
  harness.cookies = new Map(lastGuestCookies);
  harness.headers = headersWithCookies({host: '127.0.0.1:3000', 'x-real-ip': verifyIp});
  const verifyResult = await sessionMod.guestUpgradeOtpVerify('verify-probe@example.invalid', '123456');
  assert.deepEqual(verifyResult, {status: 'invalid'});
  const budgetCountAfterVerify = Number(
    (await harness.db.query('select count(*)::int as n from recall_auth.otp_budget')).rows[0].n,
  );
  assert.equal(
    budgetCountAfterVerify,
    budgetCountBeforeVerify,
    'throttled upgrade verify must not insert per-guest or per-email rows into otp_budget',
  );

  // 5. Repeated POST /start with empty cookies from one IP is throttled after GUEST_START_IP_LIMIT.
  //    attackerIp already minted 3 guests above; mint remaining GUEST_START_IP_LIMIT - 3 guests.
  const remainingMints = sessionMod.GUEST_START_IP_LIMIT - 3;
  for (let m = 0; m < remainingMints; m++) {
    harness.cookies = new Map();
    harness.headers = new Headers({
      host: '127.0.0.1:3000',
      'sec-fetch-site': 'same-origin',
      'x-forwarded-for': attackerIp,
      accept: 'application/json',
    });
    const res = await startRoute.POST({
      headers: harness.headers,
      nextUrl: new URL('http://127.0.0.1:3000/start'),
    });
    assert.equal(res.status, 200, `guest mint ${m + 4} should still be allowed`);
  }

  // Next empty-cookie POST /start from attackerIp is throttled (503 for JSON, 303 /?guest=failed for form).
  harness.cookies = new Map();
  harness.headers = new Headers({
    host: '127.0.0.1:3000',
    'sec-fetch-site': 'same-origin',
    'x-forwarded-for': attackerIp,
    accept: 'application/json',
  });
  const blockedJson = await startRoute.POST({
    headers: harness.headers,
    nextUrl: new URL('http://127.0.0.1:3000/start'),
  });
  assert.equal(blockedJson.status, 503);

  harness.cookies = new Map();
  harness.headers = new Headers({
    host: '127.0.0.1:3000',
    'sec-fetch-site': 'same-origin',
    'x-forwarded-for': attackerIp,
  });
  const blockedRedirect = await startRoute.POST({
    headers: harness.headers,
    nextUrl: new URL('http://127.0.0.1:3000/start'),
  });
  assert.equal(blockedRedirect.status, 303);
  assert.equal(blockedRedirect.headers.get('location'), '/?guest=failed');

  // Reusing an existing live guest session on POST /start from the throttled IP still succeeds.
  harness.cookies = new Map(lastGuestCookies);
  harness.headers = headersWithCookies({
    host: '127.0.0.1:3000',
    'sec-fetch-site': 'same-origin',
    'x-forwarded-for': attackerIp,
    accept: 'application/json',
  });
  const reusedRes = await startRoute.POST({
    headers: harness.headers,
    nextUrl: new URL('http://127.0.0.1:3000/start'),
  });
  assert.equal(reusedRes.status, 200);
  const reusedBody = await reusedRes.json();
  assert.equal(reusedBody.ok, true);
  assert.equal(reusedBody.role, 'guest');

  // 6. Global ceilings block excess upgrade sends and guest mints even across distinct IPs.
  const globalUpgradeBucket = bucketHash(secret, 'upgrade-send', 'global');
  await harness.db.query(
    `insert into recall_auth.otp_budget (bucket, window_base, used)
     values ($1, date_bin(interval '15 minutes', now(), timestamptz '2020-01-01T00:00Z'), $2)
     on conflict (bucket, window_base) do update set used = $2`,
    [globalUpgradeBucket, sessionMod.GUEST_UPGRADE_SEND_GLOBAL_LIMIT],
  );
  const sentBeforeGlobalCap = smtp.messages.length;
  harness.cookies = new Map(lastGuestCookies);
  harness.headers = headersWithCookies({host: '127.0.0.1:3000', 'x-real-ip': '203.0.113.99'});
  const globalUpgradeBlocked = await sessionMod.guestUpgradeOtpRequest('global-cap@example.invalid');
  assert.equal(globalUpgradeBlocked, false);
  assert.equal(smtp.messages.length, sentBeforeGlobalCap, 'global upgrade cap must block SMTP delivery across fresh IPs');

  const globalStartBucket = bucketHash(secret, 'guest-start', 'global');
  await harness.db.query(
    `insert into recall_auth.otp_budget (bucket, window_base, used)
     values ($1, date_bin(interval '15 minutes', now(), timestamptz '2020-01-01T00:00Z'), $2)
     on conflict (bucket, window_base) do update set used = $2`,
    [globalStartBucket, sessionMod.GUEST_START_GLOBAL_LIMIT],
  );
  harness.cookies = new Map();
  harness.headers = new Headers({
    host: '127.0.0.1:3000',
    'sec-fetch-site': 'same-origin',
    'x-real-ip': '203.0.113.100',
    accept: 'application/json',
  });
  const globalStartBlocked = await startRoute.POST({
    headers: harness.headers,
    nextUrl: new URL('http://127.0.0.1:3000/start'),
  });
  assert.equal(globalStartBlocked.status, 503, 'global guest-start cap must block fresh IPs');
});
