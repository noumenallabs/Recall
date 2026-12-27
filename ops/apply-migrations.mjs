// Owner-only; keep credentials in the environment. No-argument invocation is a read-only plan.
// See docs/OPERATOR-RUNBOOK.md for legacy attestation and manually applied histories.
import pg from "pg";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ownerUrl } from "./staging-owner.mjs";

const repoSql = fileURLToPath(new URL("../postgres/", import.meta.url));
const fileName = /^\d{12}_[a-z0-9_]+\.sql$/;
const digest = /^[0-9a-f]{64}$/;
const schemas = ["gate", "traps", "study_api", "recall_auth"];

// Scan statement boundaries, ignoring quoted strings, identifier names, comments, and
// dollar-quoted function bodies. This is an envelope check, not a validator for trusted SQL.
function statements(sql) {
  const result = [];
  let start = 0,
    tokens = [],
    first = null;
  const token = (s, i) => {
    first ??= i;
    if (tokens.length < 3) tokens.push(s);
  };
  for (let i = 0; i < sql.length; ) {
    const c = sql[i],
      pair = sql.slice(i, i + 2);
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (pair === "--") {
      const newline = sql.indexOf("\n", i + 2);
      i = newline === -1 ? sql.length : newline + 1;
      continue;
    }
    if (pair === "/*") {
      let depth = 1;
      for (i += 2; i < sql.length && depth; ) {
        const p = sql.slice(i, i + 2);
        if (p === "/*") {
          depth++;
          i += 2;
        } else if (p === "*/") {
          depth--;
          i += 2;
        } else i++;
      }
      if (depth) throw Error("unterminated block comment");
      continue;
    }
    if (c === ";") {
      if (tokens.length) result.push({ start, first, end: i + 1, tokens });
      start = ++i;
      first = null;
      tokens = [];
      continue;
    }
    if (c === "'" || c === '"') {
      token(c, i);
      const escapes =
        c === "'" && /(?:^|[^\w$])[eE]$/.test(sql.slice(Math.max(i - 2, 0), i));
      const type = c;
      let closed = false;
      for (i++; i < sql.length; ) {
        if (escapes && sql[i] === "\\") {
          i += 2;
          continue;
        }
        if (sql[i] === type) {
          if (sql[i + 1] === type) {
            i += 2;
            continue;
          }
          i++;
          closed = true;
          break;
        }
        i++;
      }
      if (!closed) throw Error("unterminated SQL quote");
      continue;
    }
    if (c === "$") {
      const tag = sql.slice(i).match(/^\$(?:[a-zA-Z_][a-zA-Z_0-9]*)?\$/)?.[0];
      if (tag) {
        token("$", i);
        const end = sql.indexOf(tag, i + tag.length);
        if (end === -1) throw Error("unterminated dollar quote");
        i = end + tag.length;
        continue;
      }
    }
    const word = sql.slice(i).match(/^[a-z_][a-z0-9_$]*/i)?.[0];
    if (word) {
      token(word.toLowerCase(), i);
      i += word.length;
    } else {
      token(c, i);
      i++;
    }
  }
  if (tokens.length) throw Error("missing final semicolon");
  return result;
}

const transactionCommand = ([head, next]) =>
  [
    "begin",
    "commit",
    "end",
    "rollback",
    "abort",
    "savepoint",
    "release",
  ].includes(head) ||
  ((head === "start" || head === "prepare") && next === "transaction");

export function migrationBody(sql, name) {
  try {
    const all = statements(sql);
    const first = all[0],
      last = all.at(-1);
    if (
      first?.tokens.join(" ") !== "begin" ||
      last?.tokens.join(" ") !== "commit" ||
      all.length < 3
    )
      throw Error("each migration must have a single outer BEGIN; … COMMIT;");
    if (
      all
        .slice(1, -1)
        .some((s) => transactionCommand(s.tokens) || s.tokens[0] === "\\")
    )
      throw Error(
        "nested transaction commands or psql directives are not allowed",
      );
    return sql.slice(first.end, last.first);
  } catch (e) {
    throw Error(`${name}: ${e.message}`);
  }
}

async function bundle(sqlDir) {
  const files = (await readdir(join(sqlDir, "migrations")))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  if (
    !files.length ||
    files.some((f) => !fileName.test(f)) ||
    new Set(files.map((f) => f.slice(0, 12))).size !== files.length
  )
    throw Error("Use unique timestamp-prefixed migration filenames.");
  const migrations = await Promise.all(
    files.map(async (filename) => {
      const bytes = await readFile(join(sqlDir, "migrations", filename));
      const hash = createHash("sha256").update(bytes).digest("hex");
      return {
        filename,
        sha256: hash,
        sql: migrationBody(bytes.toString("utf8"), filename),
      };
    }),
  );
  const bootstrap = await readFile(join(sqlDir, "bootstrap-roles.sql"), "utf8");
  if (
    statements(bootstrap).some(
      (s) => transactionCommand(s.tokens) || s.tokens[0] === "\\",
    )
  )
    throw Error(
      "bootstrap-roles.sql must not manage transactions or use psql directives.",
    );
  return { migrations, bootstrap };
}

export function reconcile(migrations, rows) {
  const existing = new Map(rows.map((r) => [r.filename, r]));
  if (
    existing.size !== rows.length ||
    rows.length > migrations.length ||
    migrations.slice(0, rows.length).some((f) => !existing.has(f.filename))
  )
    throw Error(
      "Migration history is not a prefix of this checkout (unknown file, gap, or out-of-order change).",
    );

  const legacy = [];
  for (const file of migrations.slice(0, rows.length)) {
    const previous = existing.get(file.filename);
    if (previous.sha256 == null && previous.checksum_source == null) {
      legacy.push(file);
      continue;
    }
    if (
      !digest.test(previous.sha256 ?? "") ||
      !["applied", "attested"].includes(previous.checksum_source) ||
      previous.sha256 !== file.sha256
    )
      throw Error(
        `Checksum or provenance mismatch for ${file.filename}. Restore the matching checkout; do not rewrite history.`,
      );
  }
  return { legacy, pending: migrations.slice(rows.length) };
}

async function currentState(client) {
  const exists = (
    await client.query(
      `select
    to_regclass('recall_ops.applied_migration') is not null as ledger,
    exists(select 1 from pg_catalog.pg_namespace where nspname=any($1::text[])) as app`,
      [schemas],
    )
  ).rows[0];
  // Composite -> JSON keeps this read safe on the old two-column ledger.
  const history = exists.ledger
    ? (
        await client.query(`select filename,
    to_jsonb(m)->>'sha256' as sha256, to_jsonb(m)->>'checksum_source' as checksum_source
    from recall_ops.applied_migration m`)
      ).rows
    : [];
  return { history, untracked: exists.app && history.length === 0 };
}

async function ensureLedger(client) {
  await client.query(`
    create schema if not exists recall_ops;
    revoke all on schema recall_ops from public;
    create table if not exists recall_ops.applied_migration(
      filename text primary key, applied_at timestamptz not null default now()
    );
    alter table recall_ops.applied_migration
      add column if not exists sha256 text check (sha256 ~ '^[0-9a-f]{64}$'),
      add column if not exists checksum_source text check (checksum_source in ('applied','attested')),
      add column if not exists checksum_recorded_at timestamptz;
    revoke all on table recall_ops.applied_migration from public;
  `);
}

async function record(client, file, source) {
  await client.query(
    `insert into recall_ops.applied_migration
    (filename,sha256,checksum_source,checksum_recorded_at) values ($1,$2,$3,clock_timestamp())`,
    [file.filename, file.sha256, source],
  );
}

export async function migrationsFor(
  client,
  { mode = "check", through, sqlDir = repoSql } = {},
) {
  if (
    !["check", "apply", "attest-legacy", "adopt-through"].includes(mode) ||
    (mode === "adopt-through"
      ? !fileName.test(through ?? "")
      : through !== undefined)
  )
    throw Error("Invalid migration mode.");
  const { migrations, bootstrap } = await bundle(sqlDir);
  await client.query(mode === "check" ? "begin read only" : "begin");
  try {
    // One transaction makes the complete batch and its ledger atomic. The fixed, database-scoped
    // lock is shared by every invocation (including check), and released automatically.
    await client.query(
      "set local lock_timeout = '30s'; set local standard_conforming_strings = on",
    );
    await client.query(
      "select pg_catalog.pg_advisory_xact_lock($1::integer, $2::integer)",
      [0x52454341, 0x4d494752],
    );
    const { history, untracked } = await currentState(client);
    const { legacy, pending } = reconcile(migrations, history);
    const report = {
      mode,
      applied: 0,
      attested: 0,
      tracked: history.length,
      legacy: legacy.map((f) => f.filename),
      pending: pending.map((f) => f.filename),
      untracked,
    };
    if (mode === "attest-legacy") {
      if (!legacy.length) throw Error("No filename-only history to attest.");
      await ensureLedger(client);
      for (const file of legacy) {
        await client.query(
          `update recall_ops.applied_migration
          set sha256=$2,checksum_source='attested',checksum_recorded_at=clock_timestamp()
          where filename=$1`,
          [file.filename, file.sha256],
        );
        report.attested++;
      }
      report.legacy = [];
    }
    if (mode === "adopt-through") {
      const count = migrations.findIndex((f) => f.filename === through) + 1;
      if (!untracked || !count)
        throw Error(
          "Adoption requires an untracked existing schema and a known last-applied filename.",
        );
      await ensureLedger(client);
      for (const file of migrations.slice(0, count))
        await record(client, file, "attested");
      report.attested = count;
      report.tracked = count;
      report.pending = pending.slice(count).map((f) => f.filename);
      report.untracked = false;
    }
    if (mode === "apply") {
      if (untracked)
        throw Error(
          "Existing Recall schema has no migration ledger. Verify and adopt the exact installed prefix before applying.",
        );
      if (legacy.length)
        throw Error(
          "Filename-only history must be verified and explicitly attested before applying.",
        );
      if (pending.length) {
        await client.query(bootstrap);
        await ensureLedger(client);
        for (const file of pending) {
          try {
            await client.query(file.sql);
            await record(client, file, "applied");
          } catch (e) {
            const state = /^[0-9A-Z]{5}$/.test(e?.code ?? "")
              ? ` (SQLSTATE ${e.code})`
              : "";
            throw Error(
              `${file.filename} failed${state}; pending batch rolled back.`,
            );
          }
          report.applied++;
        }
        report.tracked += pending.length;
        report.pending = [];
      }
    }
    await client.query("commit");
    return report;
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  }
}

export function migrationOptions(args) {
  if (!args.length || (args.length === 1 && args[0] === "--check"))
    return { mode: "check" };
  const [mode, ...rest] = args;
  if (
    args.length === 2 &&
    rest[0] === "--confirm-private-staging" &&
    ["--apply", "--attest-legacy"].includes(mode)
  )
    return { mode: mode.slice(2) };
  if (
    args.length === 3 &&
    mode === "--adopt-through" &&
    fileName.test(rest[0]) &&
    rest[1] === "--confirm-private-staging"
  )
    return { mode: "adopt-through", through: rest[0] };
  throw Error(
    "Usage: node ops/apply-migrations.mjs [--check | --apply --confirm-private-staging | --attest-legacy --confirm-private-staging | --adopt-through FILE.sql --confirm-private-staging]",
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  let client;
  try {
    const options = migrationOptions(process.argv.slice(2));
    client = new pg.Client({
      connectionString: ownerUrl(process.env.STAGING_OWNER_DATABASE_URL),
      connectionTimeoutMillis: 10000,
    });
    await client.connect();
    console.log(JSON.stringify(await migrationsFor(client, options), null, 2));
  } catch (e) {
    const code = e?.code;
    const msg = /^[0-9A-Z]{5}$/.test(code ?? "")
      ? `database rejected operation (SQLSTATE ${code}).`
      : code
        ? "database or file access failed."
        : e.message;
    console.error("Migration command stopped: " + msg);
    process.exitCode = 1;
  } finally {
    await client?.end();
  }
}
