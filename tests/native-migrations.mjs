import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:net";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { PG, ownDataDir } from "./browser/native-tools.mjs";
import { migrationsFor } from "../ops/apply-migrations.mjs";

const first = "202612120001_native_alpha.sql",
  second = "202612120002_native_beta.sql";
const firstSql =
  "begin; create table migration_probe(id integer primary key); insert into migration_probe values (1); commit;";
const goodSecond =
  "begin; insert into migration_probe values (2); select pg_catalog.pg_sleep(0.1); commit;";

async function freePort() {
  const socket = createServer();
  await new Promise((yes, no) =>
    socket.once("error", no).listen(0, "127.0.0.1", yes),
  );
  const { port } = socket.address();
  await new Promise((ok) => socket.close(ok));
  return port;
}

test(
  "native PostgreSQL: full migration replay, atomicity, locking, drift and legacy provenance",
  { timeout: 60000 },
  async () => {
    const dir = await mkdtemp(join(tmpdir(), "recall-migration-check-"));
    const pgdata = join(dir, "data"),
      sqlDir = join(dir, "fixture"),
      migrations = join(sqlDir, "migrations");
    const clients = [];
    const port = await freePort();
    try {
      await ownDataDir(dir);
      await mkdir(migrations, { recursive: true });
      await writeFile(join(sqlDir, "bootstrap-roles.sql"), "select 1;\n");
      await writeFile(join(migrations, first), firstSql);
      await writeFile(
        join(migrations, second),
        "begin; insert into migration_probe values (2); create table fail_atomic (n integer); select 1/0; commit;",
      );

      await PG("initdb", [
        "-D",
        pgdata,
        "-A",
        "trust",
        "-U",
        "recall_owner",
        "--no-locale",
        "--encoding=UTF8",
      ]);
      await PG("pg_ctl", [
        "-D",
        pgdata,
        "-l",
        join(dir, "pg.log"),
        "-o",
        `-h 127.0.0.1 -p ${port} -c unix_socket_directories=`,
        "-w",
        "start",
      ]);
      const connect = async (database) => {
        const c = new pg.Client({
          host: "127.0.0.1",
          port,
          database,
          user: "recall_owner",
          connectionTimeoutMillis: 5000,
        });
        clients.push(c);
        await c.connect();
        return c;
      };
      const a = await connect("postgres");
      await a.query("create database real_replay");
      const real = await connect("real_replay");
      const replayPlan = await migrationsFor(real);
      assert.ok(replayPlan.pending.length >= 24);
      assert.equal(
        (await migrationsFor(real, { mode: "apply" })).applied,
        replayPlan.pending.length,
      );
      assert.deepEqual((await migrationsFor(real)).pending, []);
      assert.equal(
        (
          await real.query(
            "select count(*)::int as n from recall_ops.applied_migration where checksum_source='applied'",
          )
        ).rows[0].n,
        replayPlan.pending.length,
      );

      const check = await migrationsFor(a, { sqlDir });
      assert.deepEqual(check.pending, [first, second]);
      assert.equal(check.applied, 0);
      await assert.rejects(
        migrationsFor(a, { sqlDir, mode: "apply" }),
        /beta\.sql failed.*22012/,
      );
      const afterFailure = (
        await a.query(`select
      to_regclass('migration_probe') as first, to_regclass('fail_atomic') as second,
      to_regclass('recall_ops.applied_migration') as ledger`)
      ).rows[0];
      assert.deepEqual(afterFailure, {
        first: null,
        second: null,
        ledger: null,
      });

      await writeFile(join(migrations, second), goodSecond);
      const b = await connect("postgres");
      const runs = await Promise.all(
        [a, b].map((c) => migrationsFor(c, { sqlDir, mode: "apply" })),
      );
      assert.deepEqual(runs.map((x) => x.applied).sort(), [0, 2]);
      assert.deepEqual(
        (await a.query("select id from migration_probe order by id")).rows,
        [{ id: 1 }, { id: 2 }],
      );
      const records = (
        await a.query(
          "select filename,sha256,checksum_source from recall_ops.applied_migration order by filename",
        )
      ).rows;
      assert.equal(records.length, 2);
      assert.ok(
        records.every(
          (x) =>
            /^[0-9a-f]{64}$/.test(x.sha256) && x.checksum_source === "applied",
        ),
      );
      assert.deepEqual((await migrationsFor(a, { sqlDir })).pending, []);

      const original = await readFile(join(migrations, first), "utf8");
      await writeFile(
        join(migrations, first),
        original + "\n-- edited after apply\n",
      );
      await assert.rejects(
        migrationsFor(a, { sqlDir }),
        /Checksum or provenance mismatch/,
      );
      await writeFile(join(migrations, first), original);

      await a.query("create database legacy_replay");
      const legacy = await connect("legacy_replay");
      await legacy.query(firstSql);
      await legacy.query(`create schema recall_ops;
      create table recall_ops.applied_migration(filename text primary key, applied_at timestamptz not null default now())`);
      await legacy.query(
        "insert into recall_ops.applied_migration(filename) values($1)",
        [first],
      );
      assert.deepEqual((await migrationsFor(legacy, { sqlDir })).legacy, [
        first,
      ]);
      await assert.rejects(
        migrationsFor(legacy, { mode: "apply", sqlDir }),
        /explicitly attested/,
      );
      assert.equal(
        (await migrationsFor(legacy, { mode: "attest-legacy", sqlDir }))
          .attested,
        1,
      );
      assert.deepEqual(
        (await legacy.query("select id from migration_probe")).rows,
        [{ id: 1 }],
      );
      assert.equal(
        (await migrationsFor(legacy, { mode: "apply", sqlDir })).applied,
        1,
      );
      assert.equal(
        (
          await legacy.query(
            "select checksum_source from recall_ops.applied_migration where filename=$1",
            [first],
          )
        ).rows[0].checksum_source,
        "attested",
      );

      await a.query("create database psql_replay");
      const manual = await connect("psql_replay");
      await manual.query("create schema gate");
      await manual.query(firstSql);
      assert.equal((await migrationsFor(manual, { sqlDir })).untracked, true);
      await assert.rejects(
        migrationsFor(manual, { sqlDir, mode: "apply" }),
        /no migration ledger/,
      );
      const adoption = await migrationsFor(manual, {
        sqlDir,
        mode: "adopt-through",
        through: first,
      });
      assert.equal(adoption.attested, 1);
      assert.deepEqual(adoption.pending, [second]);
      assert.equal(
        (await migrationsFor(manual, { sqlDir, mode: "apply" })).applied,
        1,
      );
    } finally {
      await Promise.allSettled(clients.map((client) => client.end()));
      await PG("pg_ctl", ["-D", pgdata, "-w", "-m", "immediate", "stop"]).catch(
        () => {},
      );
      await rm(dir, { recursive: true, force: true });
    }
  },
);
