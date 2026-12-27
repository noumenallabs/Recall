import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

// Test harness state shared with the module hooks below so we can import the real
// lib/session.ts against an in-process PGlite database with exact PostgreSQL grants.
const harness = {
  db: null,
  authQueries: [],
  authDelayMs: 0,
  headers: new Headers(),
  cookies: new Map(),
};

let chain = Promise.resolve();
const serialized = (fn) => {
  const next = chain.then(fn, fn);
  chain = next.catch(() => {});
  return next;
};

async function runAsRole(role, searchPath, sql, params, recordAuth) {
  return serialized(async () => {
    const db = harness.db;
    if (!db) throw new Error("PGlite test database not initialized");
    if (recordAuth) {
      harness.authQueries.push({ sql, params });
      if (harness.authDelayMs > 0) {
        await new Promise((r) => setTimeout(r, harness.authDelayMs));
      }
    }
    const text = typeof sql === "string" ? sql : sql.text;
    const values = typeof sql === "string" ? params : sql.values;
    if (!values?.length && /^(commit|rollback)$/i.test(text.trim())) {
      const res = await db.query(text);
      await db.exec("reset role; reset search_path;").catch(() => {});
      return {
        rows: res.rows ?? [],
        rowCount: res.rows?.length ?? res.affectedRows ?? 0,
      };
    }
    // Simple-protocol multi-statement batches (used by asVerifiedOnce / beginAs)
    // do not take bind parameters; execute them via db.exec after setting role.
    const isMulti = !values?.length && text.includes(";");
    await db.exec(`set role ${role}; set search_path = ${searchPath};`);
    try {
      if (isMulti) {
        const results = await db.exec(text);
        return results.map((r) => ({
          rows: r.rows ?? [],
          rowCount: r.rows?.length ?? r.affectedRows ?? 0,
        }));
      }
      const res = await db.query(text, values ?? []);
      return {
        rows: res.rows ?? [],
        rowCount: res.rows?.length ?? res.affectedRows ?? 0,
      };
    } finally {
      await db.exec("reset role; reset search_path;").catch(() => {});
    }
  });
}

class MockPool {
  constructor(opts = {}) {
    const u = new URL(opts.connectionString);
    this.isAuth = u.username === "recall_auth_test";
    this.role = this.isAuth ? "recall_auth_runtime" : "recall_web";
    this.searchPath = this.isAuth ? "recall_auth" : "public";
  }
  query(sql, params) {
    return runAsRole(this.role, this.searchPath, sql, params, this.isAuth);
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

globalThis.__RECALL_SESSION_TEST__ = {
  Pool: MockPool,
  headers: async () => harness.headers,
  cookies: async () => ({
    get: (name) =>
      harness.cookies.has(name)
        ? { name, value: harness.cookies.get(name) }
        : undefined,
    getAll: () =>
      [...harness.cookies.entries()].map(([name, value]) => ({ name, value })),
    set: (name, value) => {
      if (typeof name === "object" && name)
        harness.cookies.set(name.name, name.value);
      else harness.cookies.set(name, value);
    },
    delete: (name) => harness.cookies.delete(name),
  }),
};

const VIRTUAL_MODULES = {
  "virtual:server-only": "export {};",
  "virtual:react": "export const cache = (fn) => fn;",
  "virtual:next-headers":
    "export const {headers, cookies} = globalThis.__RECALL_SESSION_TEST__;",
  "virtual:pg":
    "export const {Pool} = globalThis.__RECALL_SESSION_TEST__; export default {Pool};",
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only")
      return { url: "virtual:server-only", shortCircuit: true };
    if (specifier === "react")
      return { url: "virtual:react", shortCircuit: true };
    if (specifier === "next/headers" || specifier === "next/headers.js") {
      return { url: "virtual:next-headers", shortCircuit: true };
    }
    if (specifier === "pg") return { url: "virtual:pg", shortCircuit: true };
    if (
      (specifier === "./session-policy" ||
        specifier === "./session-pipeline" ||
        specifier === "./smtp") &&
      context.parentURL?.endsWith("/lib/session.ts")
    ) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url in VIRTUAL_MODULES) {
      return {
        format: "module",
        source: VIRTUAL_MODULES[url],
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

async function initAuthDb() {
  const db = new PGlite();
  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  const files = (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql") && f <= "202612100100_guest_mode.sql")
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`postgres/migrations/${file}`, "utf8"));
  }
  return db;
}

function setSessionCookieFromMap() {
  const parts = [...harness.cookies.entries()].map(([k, v]) => `${k}=${v}`);
  harness.headers = new Headers(
    parts.length ? { cookie: parts.join("; ") } : {},
  );
}

test("verifiedUser checks disabledAt in 1 authDb query, revokes immediately, and allows guest signInAnonymous under recall_auth_runtime grants", async (t) => {
  const prevEnv = {
    DATABASE_AUTH_URL: process.env.DATABASE_AUTH_URL,
    DATABASE_REVIEW_URL: process.env.DATABASE_REVIEW_URL,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    RECALL_GUEST_MODE: process.env.RECALL_GUEST_MODE,
    RECALL_PERF_LOGS: process.env.RECALL_PERF_LOGS,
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

  process.env.DATABASE_AUTH_URL =
    "postgres://recall_auth_test@127.0.0.1:5432/postgres";
  process.env.DATABASE_REVIEW_URL =
    "postgres://recall_review_test@127.0.0.1:5432/postgres";
  process.env.BETTER_AUTH_URL = "http://127.0.0.1:3000";
  process.env.BETTER_AUTH_SECRET = "0123456789abcdef0123456789abcdef";
  process.env.RECALL_GUEST_MODE = "1";

  harness.db = await initAuthDb();
  const sessionMod = await import("../lib/session.ts");

  // 1. Guest creation via startGuestSession() -> Better Auth signInAnonymous under recall_auth_runtime column grants.
  harness.cookies.clear();
  harness.headers = new Headers();
  const guestResult = await sessionMod.startGuestSession();
  assert.equal(
    guestResult.status,
    "guest",
    "startGuestSession should create a guest under recall_auth_runtime grants",
  );
  assert.ok(
    harness.cookies.size > 0,
    "signInAnonymous should set a session cookie",
  );

  // Active guest passes verifiedUser in exactly 1 authDb query.
  setSessionCookieFromMap();
  harness.authQueries = [];
  const guestUser = await sessionMod.verifiedUser();
  assert.ok(guestUser, "active guest should pass verifiedUser");
  assert.equal(guestUser.isAnonymous, true);
  assert.equal(
    harness.authQueries.length,
    1,
    `expected 1 authDb query for active guest, got ${harness.authQueries.length}: ${harness.authQueries.map((q) => q.sql).join(" | ")}`,
  );
  assert.ok(
    !harness.authQueries.some((q) => /"disabledAt"\s+is\s+null/i.test(q.sql)),
    "verifiedUser must not run a separate disabledAt query",
  );

  // Disabling the guest revokes access immediately on the next request in 1 authDb query.
  await harness.db.query(
    'update recall_auth."user" set "disabledAt" = now() where id = $1',
    [guestUser.id],
  );
  harness.authQueries = [];
  const revokedGuest = await sessionMod.verifiedUser();
  assert.equal(
    revokedGuest,
    null,
    "disabled guest must be rejected immediately",
  );
  assert.equal(
    harness.authQueries.length,
    1,
    "revoked guest check should execute 1 authDb query",
  );

  // 2. Active invited user (non-anonymous, emailVerified = true, fresh session).
  // Use Better Auth cookie signing by creating a real session row for an invited user via guest token signing:
  // Sign in a second guest to grab a valid signed cookie, then reassign its session to an invited user.
  harness.cookies.clear();
  harness.headers = new Headers();
  assert.equal((await sessionMod.startGuestSession()).status, "guest");
  setSessionCookieFromMap();
  const tempGuest = await sessionMod.verifiedUser();
  assert.ok(tempGuest);

  const invitedId = "10000000-0000-4000-8000-000000000042";
  await harness.db.query(
    `insert into recall_auth."user" (id, name, email, "emailVerified", "isAnonymous")
     values ($1, 'Invited Student', 'invited@fixture.invalid', true, false)`,
    [invitedId],
  );
  await harness.db.query(
    'update recall_auth.session set "userId" = $1, "createdAt" = now() where "userId" = $2',
    [invitedId, tempGuest.id],
  );

  harness.authQueries = [];
  const invitedUser = await sessionMod.verifiedUser();
  assert.ok(invitedUser, "active invited user should pass verifiedUser");
  assert.equal(invitedUser.id, invitedId);
  assert.equal(invitedUser.isAnonymous, false);
  assert.equal(
    harness.authQueries.length,
    1,
    `expected 1 authDb query for active invited user, got ${harness.authQueries.length}`,
  );

  // Existing policy checks remain intact: expired invited session (> 8h) is rejected.
  await harness.db.query(
    `update recall_auth.session set "createdAt" = now() - interval '9 hours' where "userId" = $1`,
    [invitedId],
  );
  harness.authQueries = [];
  assert.equal(
    await sessionMod.verifiedUser(),
    null,
    "expired invited session must be rejected",
  );
  assert.equal(harness.authQueries.length, 1);

  // Restore fresh session, verify unverified email is rejected.
  await harness.db.query(
    'update recall_auth.session set "createdAt" = now() where "userId" = $1',
    [invitedId],
  );
  await harness.db.query(
    'update recall_auth."user" set "emailVerified" = false where id = $1',
    [invitedId],
  );
  assert.equal(
    await sessionMod.verifiedUser(),
    null,
    "unverified invited user must be rejected",
  );

  // Restore emailVerified = true, then set disabledAt = now() -> immediate rejection in 1 query.
  await harness.db.query(
    'update recall_auth."user" set "emailVerified" = true, "disabledAt" = now() where id = $1',
    [invitedId],
  );
  harness.authQueries = [];
  assert.equal(
    await sessionMod.verifiedUser(),
    null,
    "disabled invited user must be rejected immediately",
  );
  assert.equal(harness.authQueries.length, 1);

  // Re-enable user and confirm asVerified + RECALL_PERF_LOGS=1 emits recall_rpc_timing with 1 authDb query.
  await harness.db.query(
    'update recall_auth."user" set "disabledAt" = null where id = $1',
    [invitedId],
  );
  process.env.RECALL_PERF_LOGS = "1";
  const perfLogs = [];
  const origInfo = console.info;
  console.info = (...args) => perfLogs.push(args.join(" "));
  try {
    harness.authQueries = [];
    const val = await sessionMod.asVerified(async (c) => {
      const r = await c.query("select 1 as ok");
      return r.rows[0]?.ok;
    }, "rpc");
    assert.equal(val, 1);
    assert.equal(
      harness.authQueries.length,
      1,
      "asVerified should execute 1 authDb query",
    );
  } finally {
    console.info = origInfo;
  }
  const timing = perfLogs
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .find((entry) => entry?.event === "recall_rpc_timing");
  assert.ok(timing, "expected recall_rpc_timing log when RECALL_PERF_LOGS=1");
  assert.equal(timing.ok, true);
  assert.equal(typeof timing.authMs, "number");

  // Verify recall_rpc_timing for asVerifiedPipelined, asVerifiedPipelinedBatch, and asVerifiedOnceBatch
  // across success, error, null-user, and disabled/omitted-timing paths.
  const captureTimingLogs = async (fn) => {
    const captured = [];
    const prevInfo = console.info;
    console.info = (...args) => captured.push(args.join(" "));
    try {
      await fn();
    } finally {
      console.info = prevInfo;
    }
    return captured
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter((entry) => entry?.event === "recall_rpc_timing");
  };

  const assertTimingEntry = (entry, expected) => {
    assert.ok(entry, "expected a recall_rpc_timing log entry");
    const expectedKeys = ["event", "op", "ok"];
    if (expected.pipelined) expectedKeys.push("pipelined");
    if (expected.single) expectedKeys.push("single");
    if (expected.batch) expectedKeys.push("batch");
    expectedKeys.push("authMs", "poolMs", "dbMs", "totalMs");
    assert.deepEqual(Object.keys(entry), expectedKeys);
    assert.equal(entry.event, "recall_rpc_timing");
    assert.equal(entry.op, expected.op);
    assert.equal(entry.ok, expected.ok);
    if (expected.pipelined) assert.equal(entry.pipelined, true);
    if (expected.single) assert.equal(entry.single, true);
    if (expected.batch) assert.equal(entry.batch, true);
    for (const field of ["authMs", "poolMs", "dbMs", "totalMs"]) {
      assert.equal(typeof entry[field], "number", `expected numeric ${field}`);
      assert.ok(entry[field] >= 0, `expected non-negative ${field}`);
    }
    if (expected.zeroPoolAndDb) {
      assert.equal(entry.poolMs, 0);
      assert.equal(entry.dbMs, 0);
    }
  };

  // Success paths
  {
    const logs = await captureTimingLogs(async () => {
      const r1 = await sessionMod.asVerifiedPipelined(
        "select $1::int as ok",
        [7],
        "rpc",
      );
      assert.deepEqual(r1, { rows: [{ ok: 7 }] });

      const r2 = await sessionMod.asVerifiedPipelinedBatch(
        [
          { sql: "select $1::int as a", args: [1] },
          { sql: "select $1::int as b", args: [2] },
        ],
        "bank-subject",
      );
      assert.deepEqual(r2, [{ rows: [{ a: 1 }] }, { rows: [{ b: 2 }] }]);

      const r3 = await sessionMod.asVerifiedOnceBatch(
        ["select 1 as a", "select 2 as b"],
        "home",
      );
      assert.deepEqual(r3, [{ rows: [{ a: 1 }] }, { rows: [{ b: 2 }] }]);
    });
    assert.equal(logs.length, 3);
    assertTimingEntry(logs[0], { op: "rpc", ok: true, pipelined: true });
    assertTimingEntry(logs[1], {
      op: "bank-subject",
      ok: true,
      pipelined: true,
      batch: true,
    });
    assertTimingEntry(logs[2], {
      op: "home",
      ok: true,
      single: true,
      batch: true,
    });
  }

  // Error paths
  {
    const logs = await captureTimingLogs(async () => {
      await assert.rejects(() =>
        sessionMod.asVerifiedPipelined(
          "select $1::int as bad",
          ["not-an-int"],
          "answer",
        ),
      );
      await assert.rejects(() =>
        sessionMod.asVerifiedPipelinedBatch(
          [{ sql: "select $1::int as bad", args: ["not-an-int"] }],
          "bank-practice",
        ),
      );
      await assert.rejects(() =>
        sessionMod.asVerifiedOnceBatch(["select 1/0 as bad"], "progress"),
      );
    });
    assert.equal(logs.length, 3);
    assertTimingEntry(logs[0], { op: "answer", ok: false, pipelined: true });
    assertTimingEntry(logs[1], {
      op: "bank-practice",
      ok: false,
      pipelined: true,
      batch: true,
    });
    assertTimingEntry(logs[2], {
      op: "progress",
      ok: false,
      single: true,
      batch: true,
    });
  }

  // Null-user paths
  {
    const savedHeaders = harness.headers;
    harness.headers = new Headers();
    try {
      const logs = await captureTimingLogs(async () => {
        assert.equal(
          await sessionMod.asVerifiedPipelined(
            "select $1::int as ok",
            [1],
            "rpc",
          ),
          null,
        );
        assert.equal(
          await sessionMod.asVerifiedPipelinedBatch(
            [{ sql: "select $1::int as a", args: [1] }],
            "bank-subject",
          ),
          null,
        );
        assert.equal(
          await sessionMod.asVerifiedOnceBatch(["select 1 as a"], "home"),
          null,
        );
      });
      assert.equal(logs.length, 3);
      assertTimingEntry(logs[0], {
        op: "rpc",
        ok: false,
        pipelined: true,
        zeroPoolAndDb: true,
      });
      assertTimingEntry(logs[1], {
        op: "bank-subject",
        ok: false,
        pipelined: true,
        batch: true,
        zeroPoolAndDb: true,
      });
      assertTimingEntry(logs[2], {
        op: "home",
        ok: false,
        single: true,
        batch: true,
        zeroPoolAndDb: true,
      });
    } finally {
      harness.headers = savedHeaders;
    }
  }

  // Omitted timing and RECALL_PERF_LOGS !== '1' emit no recall_rpc_timing logs
  {
    const logsNoTiming = await captureTimingLogs(async () => {
      assert.deepEqual(
        await sessionMod.asVerifiedPipelined("select $1::int as ok", [3]),
        { rows: [{ ok: 3 }] },
      );
      assert.deepEqual(
        await sessionMod.asVerifiedPipelinedBatch([
          { sql: "select $1::int as a", args: [4] },
        ]),
        [{ rows: [{ a: 4 }] }],
      );
      assert.deepEqual(
        await sessionMod.asVerifiedOnceBatch(["select 5 as a"]),
        [{ rows: [{ a: 5 }] }],
      );
    });
    assert.equal(
      logsNoTiming.length,
      0,
      "omitted timing should not emit recall_rpc_timing logs",
    );

    process.env.RECALL_PERF_LOGS = "0";
    const logsDisabled = await captureTimingLogs(async () => {
      assert.deepEqual(
        await sessionMod.asVerifiedPipelined(
          "select $1::int as ok",
          [3],
          "rpc",
        ),
        { rows: [{ ok: 3 }] },
      );
      assert.deepEqual(
        await sessionMod.asVerifiedPipelinedBatch(
          [{ sql: "select $1::int as a", args: [4] }],
          "bank-subject",
        ),
        [{ rows: [{ a: 4 }] }],
      );
      assert.deepEqual(
        await sessionMod.asVerifiedOnceBatch(["select 5 as a"], "home"),
        [{ rows: [{ a: 5 }] }],
      );
    });
    assert.equal(
      logsDisabled.length,
      0,
      "RECALL_PERF_LOGS=0 should not emit recall_rpc_timing logs",
    );
  }
});
