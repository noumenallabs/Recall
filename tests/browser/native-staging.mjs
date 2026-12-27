// Test-only disposable native PostgreSQL and loopback SMTP, with fictional identities.
import { PG, ownDataDir } from "./native-tools.mjs";
import { Pool } from "pg";
import { createServer as tcp } from "node:net";
import { createServer as http } from "node:http";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { records as cardiovascularDrafts } from "../../content/cardiovascular-draft/draft.mjs";
const data = await mkdtemp(join(tmpdir(), "recall-pg-"));
await ownDataDir(data);
let db;
const messages = new Map();
let smtp, server;
try {
  await PG("initdb", [
    "-D",
    data,
    "-A",
    "trust",
    "-U",
    "recall_owner",
    "--no-locale",
    "--encoding=UTF8",
  ]);
  await PG("pg_ctl", [
    "-D",
    data,
    "-l",
    join(data, "pg.log"),
    "-o",
    `-h 127.0.0.1 -p 4183 -c unix_socket_directories=`,
    "-w",
    "start",
  ]);
  db = new Pool({
    connectionString: "postgres://recall_owner@127.0.0.1:4183/postgres",
  });
  for (const file of [
    "postgres/bootstrap-roles.sql",
    ...(await readdir("postgres/migrations"))
      .filter((x) => x.endsWith(".sql"))
      .sort()
      .map((x) => "postgres/migrations/" + x),
  ]) {
    await db.query(await readFile(file, "utf8"));
  }
  await db.query(
    "create role recall_review_test login in role recall_web; create role recall_auth_test login in role recall_auth_runtime; alter role recall_auth_test in database postgres set search_path=recall_auth",
  );
  const denied = async (role, statement) => {
    const pool = new Pool({
      connectionString: "postgres://" + role + "@127.0.0.1:4183/postgres",
      max: 1,
    });
    try {
      await assert.rejects(
        pool.query(statement),
        (error) => error.code === "42501",
      );
    } finally {
      await pool.end();
    }
  };
  await denied("recall_review_test", "select * from recall_auth.session");
  await denied(
    "recall_review_test",
    "select study_api.release(array[]::uuid[])",
  );
  await denied(
    "recall_review_test",
    "select study_api.draft(null,null,null,null,null)",
  );
  await denied("recall_auth_test", "select * from gate.members");
  await denied("recall_auth_test", "select * from study_api.review_entries()");
  await denied(
    "recall_auth_test",
    "insert into recall_auth.\"user\" (id,name,email) values (gen_random_uuid(),'a','a@fixture.invalid')",
  );
  // Guest mode lets the runtime create anonymous accounts only; this one is rolled back.
  {
    const p = new Pool({
      connectionString: "postgres://recall_auth_test@127.0.0.1:4183/postgres",
      max: 1,
    });
    try {
      await p.query("begin");
      await p.query(
        `insert into recall_auth."user" (id,name,email,"isAnonymous") values (gen_random_uuid(),'Anonymous','x@guest.recall.invalid',true)`,
      );
      await p.query("rollback");
    } finally {
      await p.end();
    }
  }
  await db.query(
    `insert into recall_auth."user"(email,name,"disabledAt") values('revoked@fixture.invalid','Revoked',now())`,
  );
  const users = ["reviewer", "student", "author", "lead"];
  const id = (n) => `10000000-0000-4000-8000-00000000000${n + 1}`;
  for (const [i, name] of users.entries()) {
    await db.query(
      'insert into recall_auth."user" (id,name,email) values ($1,$2,$3)',
      [id(i), name, name + "@fixture.invalid"],
    );
    await db.query("insert into gate.members values($1,$2,$3)", [
      id(i),
      i === 2 ? "agent_service" : i === 3 ? "lead_reviewer" : name,
      i === 0 || i === 3 ? new Date().toISOString() : null,
    ]);
  }
  const c = await db.connect();
  try {
    await c.query("begin");
    await c.query("set local role recall_agent");
    await c.query("select set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ sub: id(2) }),
    ]);
    if (process.env.RECALL_TEST_DRAFT_PACKET === "1") {
      await c.query(
        "select * from study_api.import_draft_packet($1,$2::jsonb)",
        [
          "cardiovascular-foundations-draft-v1",
          JSON.stringify(cardiovascularDrafts),
        ],
      );
    } else {
      await c.query("select study_api.draft('question','B','normal',$1)", [
        {
          title: "Synthetic staging item",
          prompt: "Fictional data for an invite-only review flow.",
          anchors: [
            { label: "Example evidence", url: "https://example.com/reference" },
            { label: "Invalid link", url: "javascript:invalid" },
          ],
        },
      ]);
    }
    await c.query("commit");
  } finally {
    c.release();
  }

  if (process.env.RECALL_TEST_TRAPS === "1") {
    // Fictional fixture content filed under a real concept id, so the public search
    // index finds it. Released through the real review gate: 2 approvals, rights, release.
    const as = async (who, role, sql, args = []) => {
      const k = await db.connect();
      try {
        await k.query("begin");
        await k.query("set local role " + role);
        await k.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: who }),
        ]);
        const r = await k.query(sql, args);
        await k.query("commit");
        return r;
      } catch (e) {
        await k.query("rollback");
        throw e;
      } finally {
        k.release();
      }
    };
    const concept = "MED-wenckebach";
    await as(id(2), "recall_agent", "select traps.upsert_concepts($1::jsonb)", [
      JSON.stringify([
        {
          conceptId: concept,
          subject: "Medicine",
          title: "Wenckebach (Mobitz I)",
          aliases: ["wenckebach", "mobitz i"],
        },
        {
          conceptId: "MED-fixture-unreviewed",
          subject: "Medicine",
          title: "Fixture unreviewed concept",
          aliases: ["fixture"],
        },
      ]),
    ]);
    const q = (n) => ({
      kind: "question",
      tier: "C",
      body: {
        itemId: "FIXQ" + n,
        conceptId: concept,
        title: "Fixture question " + n,
        stem: "Fixture stem " + n + ": which fictional option is keyed?",
        options: [0, 1, 2, 3].map((i) => ({
          text: "Fixture option " + String.fromCharCode(65 + i) + " for " + n,
          rationale:
            i === 1
              ? "Fixture rationale: B is keyed."
              : "Fixture rationale: not keyed.",
        })),
        answerIndex: 1,
        anchors: [],
      },
    });
    const entries = [
      {
        kind: "note",
        tier: "C",
        body: {
          itemId: "C-" + concept,
          conceptId: concept,
          title: "Fixture card",
          core: "Fixture core idea. This is fictional test text, not medicine.",
          trap: "Trap: fixture trap line for the test.",
          anchors: [],
        },
      },
      q(1),
      q(2),
      q(3),
    ];
    await as(
      id(2),
      "recall_agent",
      "select * from study_api.import_draft_packet($1,$2::jsonb)",
      ["traps-fixture-e2e", JSON.stringify(entries)],
    );
    const versions = (
      await db.query(
        "select v.id from gate.versions v join gate.items i on i.current_version_id=v.id where v.body->>'itemId' like 'FIXQ%' or v.body->>'itemId'='C-'||$1",
        [concept],
      )
    ).rows.map((r) => r.id);
    for (const v of versions) {
      for (const who of [0, 3])
        await as(
          id(who),
          "recall_web",
          "select study_api.submit_review($1,$2,$3,$4::boolean[],$5)",
          [
            v,
            "approve",
            "Fixture approval for the end-to-end test.",
            [true, true, true],
            20,
          ],
        );
      await as(id(3), "recall_lead", "select study_api.attest_rights($1,$2)", [
        v,
        "Fixture rights evidence for tests",
      ]);
    }
    await as(id(3), "recall_lead", "select study_api.release($1::uuid[])", [
      versions,
    ]);
  }
  if (process.env.RECALL_TEST_PAGING === "1") {
    // Seed 25 released Medicine questions for the question-sets paging E2E tests (docs/QUESTION-SETS-PAGING.md §5).
    const as = async (who, role, sql, args = []) => {
      const k = await db.connect();
      try {
        await k.query("begin");
        await k.query("set local role " + role);
        await k.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: who }),
        ]);
        const r = await k.query(sql, args);
        await k.query("commit");
        return r;
      } catch (e) {
        await k.query("rollback");
        throw e;
      } finally {
        k.release();
      }
    };
    const concept = "MED-paging-fixture";
    await as(id(2), "recall_agent", "select traps.upsert_concepts($1::jsonb)", [
      JSON.stringify([
        {
          conceptId: concept,
          subject: "Medicine",
          title: "Paging fixture concept",
          aliases: ["paging fixture"],
        },
      ]),
    ]);
    const entries = Array.from({ length: 25 }, (_, idx) => {
      const n = idx + 1;
      return {
        kind: "question",
        tier: "C",
        body: {
          itemId: "PAGEQ" + String(n).padStart(2, "0"),
          conceptId: concept,
          title: "Paging question " + n,
          stem: "Paging fixture stem #" + n + ": pick option B.",
          options: [0, 1, 2, 3].map((i) => ({
            text: "Paging option " + String.fromCharCode(65 + i) + " for #" + n,
            rationale:
              i === 1
                ? "Paging rationale: B is keyed."
                : "Paging rationale: not keyed.",
          })),
          answerIndex: 1,
          anchors: [],
        },
      };
    });
    await as(
      id(2),
      "recall_agent",
      "select * from study_api.import_draft_packet($1,$2::jsonb)",
      ["paging-fixture-e2e", JSON.stringify(entries)],
    );
    const versions = (
      await db.query(
        "select v.id from gate.versions v join gate.items i on i.current_version_id=v.id where v.body->>'itemId' like 'PAGEQ%'",
      )
    ).rows.map((r) => r.id);
    for (const v of versions) {
      for (const who of [0, 3])
        await as(
          id(who),
          "recall_web",
          "select study_api.submit_review($1,$2,$3,$4::boolean[],$5)",
          [v, "approve", "Paging fixture approval.", [true, true, true], 20],
        );
      await as(id(3), "recall_lead", "select study_api.attest_rights($1,$2)", [
        v,
        "Paging fixture rights evidence",
      ]);
    }
    await as(id(3), "recall_lead", "select study_api.release($1::uuid[])", [
      versions,
    ]);
  }
  smtp = tcp((s) => {
    let buf = "",
      body = null,
      to = "";
    s.setEncoding("utf8");
    s.write("220 localhost fixture ESMTP\r\n");
    s.on("data", (d) => {
      buf += d;
      let at;
      while ((at = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, at).replace(/\r$/, "");
        buf = buf.slice(at + 1);
        if (body !== null) {
          if (line !== ".") {
            body += line + "\n";
            continue;
          }
          const otp = body.match(/\b\d{6}\b/)?.[0];
          if (otp) messages.set(to, otp);
          body = null;
          s.write("250 accepted\r\n");
          continue;
        }
        if (/^EHLO|^HELO/i.test(line)) {
          s.write("250 localhost\r\n");
          continue;
        }
        if (/^MAIL FROM:/i.test(line)) {
          s.write("250 OK\r\n");
          continue;
        }
        const recipient = line.match(/^RCPT TO:\s*<([^>]+)>/i);
        if (recipient) {
          to = recipient[1];
          s.write("250 OK\r\n");
          continue;
        }
        if (/^DATA$/i.test(line)) {
          body = "";
          s.write("354 End with .\r\n");
          continue;
        }
        if (/^QUIT$/i.test(line)) {
          s.end("221 bye\r\n");
          continue;
        }
        s.write("500 unexpected command\r\n");
      }
    });
  });
  await new Promise((resolve, reject) =>
    smtp.once("error", reject).listen(4184, "127.0.0.1", resolve),
  );
  server = http((req, res) => {
    const code = messages.get(
      new URL(req.url, "http://localhost").searchParams.get("email"),
    );
    res.writeHead(200, {
      "content-type": "application/json",
      "cache-control": "no-store",
    });
    res.end(JSON.stringify({ ok: true, code: code ?? null }));
  });
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(4181, "127.0.0.1", resolve),
  );
  await new Promise((resolve) => {
    process.once("SIGTERM", resolve);
    process.once("SIGINT", resolve);
  });
} finally {
  server?.close();
  smtp?.close();
  await db?.end();
  try {
    await PG("pg_ctl", ["-D", data, "-w", "-m", "immediate", "stop"]);
  } catch {}
  await rm(data, { recursive: true, force: true });
}
