import assert from "node:assert/strict";
import { test } from "node:test";
import { Pool } from "pg";
import { createServer } from "node:net";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PG, ownDataDir } from "./browser/native-tools.mjs";
import { manage, ownerUrl } from "../ops/staging-owner.mjs";

async function nextPort() {
  const server = createServer();
  await new Promise((ok, bad) =>
    server.once("error", bad).listen(0, "127.0.0.1", ok),
  );
  const { port } = server.address();
  await new Promise((ok) => server.close(ok));
  return port;
}
test("native disposable backup and restore: owner attestations and restricted runtime roles", async () => {
  const data = await mkdtemp(join(tmpdir(), "recall-owner-drill-"));
  await ownDataDir(data);
  const pgdata = join(data, "db");
  const archive = join(data, "fixture.backup");
  const port = await nextPort();
  const endpoint = (role, db = "postgres") =>
    "postgresql://" + role + "@127.0.0.1:" + port + "/" + db;
  let original, restored, review, auth;
  try {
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
      join(data, "postgres.log"),
      "-o",
      `-h 127.0.0.1 -p ${port} -c unix_socket_directories=`,
      "-w",
      "start",
    ]);
    original = new Pool({
      connectionString: ownerUrl(endpoint("recall_owner")),
      max: 1,
    });
    await original.query(
      await readFile("postgres/bootstrap-roles.sql", "utf8"),
    );
    for (const f of (await readdir("postgres/migrations"))
      .filter((f) => f.endsWith(".sql"))
      .sort())
      await original.query(
        await readFile(join("postgres/migrations", f), "utf8"),
      );
    const first = await manage(original, { operation: "import-registry" });
    assert.equal(first.source_metadata, 224);
    assert.equal(first.unverified_rights, 221);
    assert.deepEqual(
      await manage(original, { operation: "import-registry" }),
      first,
    );
    const invited = await manage(original, {
      operation: "invite",
      role: "lead_reviewer",
      email: "lead@fixture.invalid",
      name: "Fictional reviewer",
    });
    assert.equal(invited.mailSent, false);
    assert.equal(invited.credentialVerified, false);
    await assert.rejects(
      manage(original, { operation: "verify", id: invited.id, receipt: "" }),
    );
    await manage(original, {
      operation: "verify",
      id: invited.id,
      receipt: "FIXTURE-CREDENTIAL-CHECK-001",
    });
    const another = await manage(original, {
      operation: "invite",
      role: "reviewer",
      email: "revoked@fixture.invalid",
      name: "Fictional revoked reviewer",
    });
    await original.query(
      'insert into recall_auth.session(token,"expiresAt","userId") values ($1,now()+interval \'1 hour\',$2)',
      ["fictional-test-session", another.id],
    );
    await manage(original, { operation: "revoke", id: another.id });
    await assert.rejects(
      manage(original, {
        operation: "verify",
        id: another.id,
        receipt: "NOT-ACCEPTED-REVOKED",
      }),
    );
    assert.equal(
      (await original.query("select count(*)::int n from recall_auth.session"))
        .rows[0].n,
      0,
    );
    await original.query(
      "create role recall_restore_web login in role recall_web; create role recall_restore_auth login in role recall_auth_runtime",
    );
    await original.query("create database recall_restore_drill");
    await PG("pg_dump", [
      "--format=custom",
      "--file=" + archive,
      "--dbname=" + endpoint("recall_owner"),
    ]);
    await PG("pg_restore", [
      "--exit-on-error",
      "--single-transaction",
      "--dbname=" + endpoint("recall_owner", "recall_restore_drill"),
      archive,
    ]);
    restored = new Pool({
      connectionString: endpoint("recall_owner", "recall_restore_drill"),
      max: 1,
    });
    assert.deepEqual(
      await manage(restored, { operation: "inspect" }),
      await manage(original, { operation: "inspect" }),
    );
    assert.equal(
      (
        await restored.query(
          "select count(*)::int n from gate.member_admin_log",
        )
      ).rows[0].n,
      4,
    );
    assert.equal(
      (
        await restored.query(
          'select count(*)::int n from recall_auth."user" where "disabledAt" is not null',
        )
      ).rows[0].n,
      1,
    );
    await assert.rejects(
      restored.query("update gate.member_admin_log set receipt_ref=null"),
    );
    review = new Pool({
      connectionString: endpoint("recall_restore_web", "recall_restore_drill"),
      max: 1,
    });
    auth = new Pool({
      connectionString: endpoint("recall_restore_auth", "recall_restore_drill"),
      max: 1,
    });
    const denied = (err) => err.code === "42501";
    await assert.rejects(
      review.query("select * from gate.member_admin_log"),
      denied,
    );
    await assert.rejects(
      review.query("select study_api.release(array[]::uuid[])"),
      denied,
    );
    await assert.rejects(
      auth.query('update recall_auth."user" set "disabledAt"=null'),
      denied,
    );
    await assert.rejects(
      auth.query("select * from study_api.review_entries()"),
      denied,
    );
  } finally {
    await Promise.allSettled([
      original?.end(),
      restored?.end(),
      review?.end(),
      auth?.end(),
    ]);
    try {
      await PG("pg_ctl", ["-D", pgdata, "-w", "-m", "immediate", "stop"]);
    } catch {}
    await rm(data, { recursive: true, force: true });
  }
});
