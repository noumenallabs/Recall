import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  migrationBody,
  migrationOptions,
  reconcile,
} from "../ops/apply-migrations.mjs";

test("all versioned SQL has one transaction envelope the runner can own", async () => {
  const dir = new URL("../postgres/migrations/", import.meta.url);
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql"));
  assert.ok(files.length > 0);
  for (const f of files) {
    const sql = await readFile(new URL(f, dir), "utf8");
    assert.ok(migrationBody(sql, f).trim(), f);
  }
});

test("migration envelope respects quoted content, dollar bodies and comments", () => {
  const sql = `-- release migration
    begin /* one /* nested */ comment */;
    do $body$ begin perform 'commit; begin;'; end; $body$;
    select 'begin; ''end;''', 'one; two', "COMMIT", E'one\\\'two;three';
    commit; -- last
  `;
  const body = migrationBody(sql, "test.sql");
  assert.match(body, /do \$body\$/);
  assert.match(body, /"COMMIT"/);
  for (const bad of [
    "begin; select 1; commit; begin; select 2; commit;",
    "begin; select 1; rollback; commit;",
    "begin; select 1; end; commit;",
    "begin; select 1; prepare transaction 'bad'; commit;",
    "begin; savepoint a; select 1; release a; commit;",
    "begin; select 1; commit and chain;",
    "begin; select 1; commit",
    "begin; select $$; commit;",
    "begin; select 1; /* missing terminator",
    "begin; \\include somewhere; commit;",
    "select 1;",
  ])
    assert.throws(() => migrationBody(bad, "test.sql"), /test\.sql:/, bad);
});

test("checkpoints are append-only, with explicit legacy attestation", () => {
  const one = { filename: "202612120001_one.sql", sha256: "d".repeat(64) };
  const two = { filename: "202612120002_two.sql", sha256: "e".repeat(64) };
  const historical = { ...one, checksum_source: "applied" };
  assert.deepEqual(reconcile([one, two], [historical]), {
    legacy: [],
    pending: [two],
  });
  assert.deepEqual(reconcile([one, two], [{ filename: one.filename }]), {
    legacy: [one],
    pending: [two],
  });
  assert.throws(
    () => reconcile([one, two], [{ ...historical, sha256: "1".repeat(64) }]),
    /Checksum/,
  );
  assert.throws(
    () => reconcile([one, two], [{ ...one, checksum_source: "guessed" }]),
    /provenance/,
  );
  assert.throws(
    () => reconcile([one, two], [{ ...two, checksum_source: "attested" }]),
    /not a prefix/,
  );
  assert.throws(
    () => reconcile([one, two], [{ ...historical, filename: "elsewhere.sql" }]),
    /not a prefix/,
  );
});

test("write modes are explicit; the no-argument path is read-only", () => {
  assert.deepEqual(migrationOptions([]), { mode: "check" });
  assert.deepEqual(migrationOptions(["--check"]), { mode: "check" });
  assert.deepEqual(migrationOptions(["--apply", "--confirm-private-staging"]), {
    mode: "apply",
  });
  assert.deepEqual(
    migrationOptions([
      "--adopt-through",
      "202612120001_one.sql",
      "--confirm-private-staging",
    ]),
    { mode: "adopt-through", through: "202612120001_one.sql" },
  );
  for (const invalid of [
    ["--apply"],
    ["--attest-legacy"],
    ["--confirm-private-staging"],
    ["--check", "--apply"],
  ])
    assert.throws(() => migrationOptions(invalid), /Usage/);
});
