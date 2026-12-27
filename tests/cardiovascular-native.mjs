import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import { Pool } from "pg";
import { PG, ownDataDir } from "./browser/native-tools.mjs";
import { records } from "../content/cardiovascular-draft/draft.mjs";
import { collectPackets } from "../content/cardiovascular-draft/inventory.mjs";
import { importDraftPacket, packetKey } from "../ops/import-review-packet.mjs";

test("all web-checked drafts enter local reviewer queue but cannot publish", async () => {
  const dir = await mkdtemp(join(tmpdir(), "recall-cv-draft-"));
  await ownDataDir(dir);
  const data = join(dir, "pgdata");
  const server = createServer();
  await new Promise((ok, bad) =>
    server.once("error", bad).listen(0, "127.0.0.1", ok),
  );
  const port = server.address().port;
  await new Promise((ok) => server.close(ok));
  let db, ingest;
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
      join(dir, "postgres.log"),
      "-o",
      `-h 127.0.0.1 -p ${port} -c unix_socket_directories=`,
      "-w",
      "start",
    ]);
    db = new Pool({
      host: "127.0.0.1",
      port,
      user: "recall_owner",
      database: "postgres",
      max: 1,
    });
    await db.query(await readFile("postgres/bootstrap-roles.sql", "utf8"));
    for (const name of (await readdir("postgres/migrations"))
      .filter((x) => x.endsWith(".sql"))
      .sort())
      await db.query(await readFile(join("postgres/migrations", name), "utf8"));
    // Isolated test identities validate database permissions only. No one signs or approves any note.
    const ids = ["agent_service", "reviewer", "lead_reviewer", "student"].map(
      (v, i) => [v, "20000000-0000-4000-8000-00000000000" + (i + 1)],
    );
    for (const [role, id] of ids)
      await db.query("insert into gate.members values($1,$2,$3)", [
        id,
        role,
        role === "reviewer" || role === "lead_reviewer"
          ? new Date().toISOString()
          : null,
      ]);
    async function actor(n, group, fn) {
      const c = await db.connect();
      try {
        await c.query("begin");
        await c.query("set local role " + group);
        await c.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: ids[n][1] }),
        ]);
        const result = await fn(c);
        await c.query("commit");
        return result;
      } catch (e) {
        await c.query("rollback");
        throw e;
      } finally {
        c.release();
      }
    }
    await db.query("create role test_draft_login login in role recall_agent");
    ingest = new Pool({
      host: "127.0.0.1",
      port,
      user: "test_draft_login",
      database: "postgres",
      max: 2,
    });
    const first = await Promise.all([
      importDraftPacket(ingest, ids[0][1]),
      importDraftPacket(ingest, ids[0][1]),
    ]);
    assert.deepEqual(
      first.sort((a, b) => a.inserted - b.inserted),
      [
        { inserted: 0, unchanged: 40 },
        { inserted: 40, unchanged: 0 },
      ],
    );
    const changed = structuredClone(records);
    changed[0].body.title += " (edited)";
    await assert.rejects(
      importDraftPacket(ingest, ids[0][1], changed),
      (e) => e.code === "55000",
    );
    await assert.rejects(
      importDraftPacket(ingest, ids[0][1], records.slice(1)),
      (e) => e.code === "55000",
    );
    await assert.rejects(
      importDraftPacket(ingest, ids[0][1], [
        ...records,
        { ...records[0], body: { ...records[0].body, itemId: "CV11-N" } },
      ]),
      (e) => e.code === "55000",
    );
    await assert.rejects(
      importDraftPacket(ingest, ids[0][1], records, packetKey + "-copy"),
      (e) => e.code === "23505",
    );
    await assert.rejects(
      importDraftPacket(ingest, ids[1][1]),
      (e) => e.code === "42501",
    );
    const { packets } = await collectPackets();
    const followups = packets
      .filter((p) => p.key !== packetKey)
      .map(({ key, records }) => [key, records]);
    for (const [key, rows] of followups) {
      assert.deepEqual(await importDraftPacket(ingest, ids[0][1], rows, key), {
        inserted: rows.length,
        unchanged: 0,
      });
      assert.deepEqual(await importDraftPacket(ingest, ids[0][1], rows, key), {
        inserted: 0,
        unchanged: rows.length,
      });
    }
    const all = [...records, ...followups.flatMap(([, rows]) => rows)];
    const notes = all.filter((row) => row.kind === "note").length,
      questions = all.length - notes;
    for (const [role, id] of ids.filter(
      (r) => r[0] === "reviewer" || r[0] === "lead_reviewer",
    ))
      await db.query(
        'insert into recall_auth."user"(id,name,email) values($1,$2,$3)',
        [id, role, role + "@example.test"],
      );
    const getReady = (c) =>
      c.query("select * from study_api.release_readiness()");
    await assert.rejects(
      actor(1, "recall_web", getReady),
      (e) => e.code === "42501",
    );
    await assert.rejects(
      actor(0, "recall_agent", getReady),
      (e) => e.code === "42501",
    );
    await assert.rejects(
      actor(3, "recall_student", getReady),
      (e) => e.code === "42501",
    );
    const ready = await actor(2, "recall_web", getReady);
    assert.deepEqual(ready.rows, [
      {
        notes,
        questions,
        in_review: all.length,
        rejected: 0,
        approved: 0,
        missing_rights: 0,
        eligible: 0,
        released: 0,
        verified_reviewers: 1,
      },
    ]);
    await db.query(
      'update recall_auth."user" set "disabledAt"=now() where id=$1',
      [ids[2][1]],
    );
    await assert.rejects(
      actor(2, "recall_web", getReady),
      (e) => e.code === "42501",
    );
    const receipt = (
      await db.query(
        "select s.status,i.kind,count(*)::int n from gate.status s join gate.items i on s.id=i.id group by 1,2 order by 1,2",
      )
    ).rows;
    assert.deepEqual(receipt, [
      { status: "in_review", kind: "note", n: notes },
      { status: "in_review", kind: "question", n: questions },
    ]);
    const queue = [];
    for (let page = 1; page <= Math.ceil(all.length / 25); page++) {
      const { rows } = await actor(1, "recall_web", (c) =>
        c.query("select * from study_api.review_page($1,25,null)", [page]),
      );
      assert.equal(rows.length, Math.min(26, all.length - (page - 1) * 25));
      queue.push(...rows.slice(0, 25));
    }
    assert.equal(queue.length, all.length);
    assert.equal(new Set(queue.map((r) => r.version_id)).size, all.length);
    assert.ok(queue.every((r) => r.body.anchors.length > 0));
    assert.deepEqual(
      new Set(queue.map((r) => r.body.itemId)),
      new Set(all.map((r) => r.body.itemId)),
    );
    assert.ok(
      (
        await actor(1, "recall_web", (c) =>
          c.query("select * from study_api.review_page(1,25,'C')"),
        )
      ).rows.every((r) => r.tier === "C"),
    );
    await assert.rejects(
      actor(1, "recall_web", (c) =>
        c.query("select * from study_api.review_page(0,25,null)"),
      ),
      (e) => e.code === "22023",
    );
    await assert.rejects(
      actor(0, "recall_agent", (c) =>
        c.query("select * from study_api.review_page(1,25,null)"),
      ),
      (e) => e.code === "42501",
    );
    await assert.rejects(
      actor(3, "recall_web", (c) =>
        c.query("select * from study_api.review_page(1,25,null)"),
      ),
      (e) => e.code === "42501",
    );
    await assert.rejects(
      actor(2, "recall_web", (c) =>
        c.query("select * from study_api.review_page(1,25,null)"),
      ),
      (e) => e.code === "42501",
    );
    const byConcept = (c, unit, tier = null, page = 1, size = 25) =>
      c.query("select * from study_api.review_concept_page($1,$2,$3,$4)", [
        page,
        size,
        tier,
        unit,
      ]);
    for (const u of new Set(all.map((x) => x.body.unitId))) {
      const expected = all.filter((x) => x.body.unitId === u);
      const rows = (await actor(1, "recall_web", (c) => byConcept(c, u))).rows;
      assert.equal(rows.length, expected.length);
      assert.deepEqual(
        new Set(rows.map((r) => r.body.itemId)),
        new Set(expected.map((r) => r.body.itemId)),
      );
      const tier = expected[0].tier;
      assert.equal(
        (await actor(1, "recall_web", (c) => byConcept(c, u, tier))).rowCount,
        expected.filter((r) => r.tier === tier).length,
      );
    }
    assert.equal(
      (await actor(1, "recall_web", (c) => byConcept(c, "CV01", null, 2, 2)))
        .rowCount,
      3,
    );
    await assert.rejects(
      actor(1, "recall_web", (c) => byConcept(c, "CV51")),
      (e) => e.code === "22023",
    );
    await assert.rejects(
      actor(3, "recall_web", (c) => byConcept(c, "CV01")),
      (e) => e.code === "42501",
    );
    await assert.rejects(
      actor(0, "recall_agent", (c) => byConcept(c, "CV01")),
      (e) => e.code === "42501",
    );
    await assert.rejects(
      actor(2, "recall_lead", (c) =>
        c.query("select study_api.release($1::uuid[])", [
          [queue[0].version_id],
        ]),
      ),
      (e) => e.code === "55000",
    );
    assert.equal(
      (
        await actor(3, "recall_student", (c) =>
          c.query("select * from study_api.published()"),
        )
      ).rowCount,
      0,
    );
    assert.equal(
      (await db.query("select count(*)::int n from gate.reviews")).rows[0].n,
      0,
    );
    console.log(
      JSON.stringify({
        queuedNotes: notes,
        queuedQuestions: questions,
        approved: 0,
        reviews: 0,
        published: 0,
        temporaryLocalDatabase: true,
      }),
    );
    // Synthetic transfer proposal only. Never place simulated human review
    // receipts against authored medical items, even in an isolated cluster.
    const transfer = (
      await actor(0, "recall_agent", (c) =>
        c.query(
          "select study_api.draft('question','B','normal',$1::jsonb) id",
          [{ title: "Fictional dial exercise", slot: "transfer-proposal" }],
        ),
      )
    ).rows[0].id;
    const ver = (
      await db.query("select current_version_id from gate.items where id=$1", [
        transfer,
      ])
    ).rows[0].current_version_id;
    const independent = "20000000-0000-4000-8000-000000000009";
    await db.query("insert into gate.members values($1,'reviewer',now())", [
      independent,
    ]);
    for (const who of [ids[1][1], independent]) {
      await db.query(
        "insert into gate.reviews(version_id,reviewer_id,lead_at_review,decision,rationale,checklist,elapsed_seconds) values($1,$2,false,'approve','Synthetic fixture only',array[true,true,true],1)",
        [ver, who],
      );
    }
    await actor(2, "recall_lead", (c) =>
      c.query(
        "select study_api.attest_rights($1,'Synthetic original fixture')",
        [ver],
      ),
    );
    assert.equal(
      (await db.query("select status from gate.status where id=$1", [transfer]))
        .rows[0].status,
      "approved",
    );
    await assert.rejects(
      actor(2, "recall_lead", (c) =>
        c.query("select study_api.release($1::uuid[])", [[ver]]),
      ),
      (e) => e.code === "55000",
    );
    assert.equal(
      (
        await actor(3, "recall_student", (c) =>
          c.query("select * from study_api.published()"),
        )
      ).rowCount,
      0,
    );

    // Reproduce offset loss after reviewing a row before the next page, then prove
    // cursor traversal still returns the expected immediate successor.
    for (let i = 0; i < 20; i++)
      await actor(0, "recall_agent", (c) =>
        c.query("select study_api.draft('question','B','normal',$1)", [
          { title: "Fictional cursor test " + i, unitId: "CV01" },
        ]),
      );
    const cursor = (c, anchor = null, back = false) =>
      c.query("select * from study_api.review_queue_window(12,null,$1,$2,$3)", [
        "CV01",
        anchor,
        back,
      ]);
    const firstWindow = (await actor(1, "recall_web", (c) => cursor(c))).rows;
    assert.equal(firstWindow.length, 13);
    const anchor = firstWindow[11].version_id;
    const removed = firstWindow
      .slice(0, 11)
      .find((r) => r.body.title.startsWith("Fictional cursor test "));
    assert.ok(removed);
    await actor(1, "recall_web", (c) =>
      c.query("select study_api.submit_review($1,$2,$3,$4,$5)", [
        removed.version_id,
        "reject",
        "Fictional queue test only",
        [false, false, false],
        1,
      ]),
    );
    const offset = (
      await actor(1, "recall_web", (c) => byConcept(c, "CV01", null, 2, 12))
    ).rows;
    const next = (await actor(1, "recall_web", (c) => cursor(c, anchor))).rows;
    assert.equal(next[0].version_id, firstWindow[12].version_id);
    assert.notEqual(offset[0].version_id, next[0].version_id);
    const previous = (
      await actor(1, "recall_web", (c) => cursor(c, next[0].version_id, true))
    ).rows;
    assert.deepEqual(
      previous.map((r) => r.version_id).reverse(),
      firstWindow
        .slice(0, 12)
        .filter((r) => r.version_id !== removed.version_id)
        .map((r) => r.version_id),
    );
    assert.equal(
      (
        await actor(1, "recall_web", (c) =>
          cursor(c, "11111111-1111-4111-8111-111111111111"),
        )
      ).rowCount,
      0,
    );
    await assert.rejects(
      actor(3, "recall_web", (c) => cursor(c, anchor)),
      (e) => e.code === "42501",
    );
  } finally {
    await ingest?.end();
    await db?.end();
    try {
      await PG("pg_ctl", ["-D", data, "-w", "-m", "immediate", "stop"]);
    } catch {}
    await rm(dir, { recursive: true, force: true });
  }
});
