import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";
import { importRegistry } from "../scripts/registry.mjs";

test("database gate and registry", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const m = await readFile("postgres/migrations/202612060001_gate.sql", "utf8");
  await db.exec("create role authenticated; create role anon");
  await db.exec(m);
  await db.exec(
    await readFile(
      "postgres/migrations/202612060002_review_workflow.sql",
      "utf8",
    ),
  );
  const [agent, student, rev1, rev2, lead, unverified] = Array.from(
    { length: 6 },
    () => crypto.randomUUID(),
  );
  for (const [id, role] of [
    [agent, "agent_service"],
    [student, "student"],
    [rev1, "reviewer"],
    [rev2, "reviewer"],
    [lead, "lead_reviewer"],
    [unverified, "reviewer"],
  ]) {
    await db.query("insert into gate.members values($1,$2,$3)", [
      id,
      role,
      id === unverified ? null : new Date().toISOString(),
    ]);
  }
  const as = (id, sql, args = [], role = "authenticated") =>
    db.transaction(async (tx) => {
      await tx.exec(
        role === "anon"
          ? "set local role anon"
          : "set local role authenticated",
      );
      await tx.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: id }),
      ]);
      return tx.query(sql, args);
    });
  const deny = (...args) => assert.rejects(as(...args));
  const item = async (tier = "B") =>
    (
      await as(agent, "select study_api.draft('question',$1,'normal',$2) id", [
        tier,
        { title: "Fictional test fixture" },
      ])
    ).rows[0].id;
  const version = async (id) =>
    (
      await db.query(
        "select current_version_id v from gate.items where id=$1",
        [id],
      )
    ).rows[0].v;
  const state = async (id) =>
    (await db.query("select status from gate.status where id=$1", [id])).rows[0]
      .status;
  const review = (
    who,
    v,
    decision = "approve",
    checks = [true, true, true],
    seconds = 14,
  ) =>
    as(who, "select study_api.submit_review($1,$2,$3,$4::boolean[],$5)", [
      v,
      decision,
      "Fixture rationale",
      checks,
      seconds,
    ]);
  const attest = (who, v) =>
    as(who, "select study_api.attest_rights($1,$2)", [
      v,
      "Fixture rights evidence",
    ]);
  const release = (who, ...ids) =>
    as(who, "select study_api.release($1::uuid[])", [ids]);
  await t.test(
    "224 registry rows; imports are idempotent and do not grant rights",
    async () => {
      await importRegistry(db);
      await importRegistry(db);
      const p = (
        await db.query(
          "select status,count(*)::int n from gate.source_permissions group by status order by status",
        )
      ).rows;
      assert.deepEqual(p, [
        { status: "not_applicable", n: 3 },
        { status: "unverified", n: 221 },
      ]);
    },
  );
  await t.test(
    "actors cannot read internal tables or use privileged RPCs",
    async () => {
      for (const table of [
        "items",
        "versions",
        "reviews",
        "source_permissions",
        "members",
        "release_items",
      ]) {
        await deny(student, "select * from gate." + table);
        await deny(agent, "select * from gate." + table);
      }
      await deny(
        agent,
        "insert into gate.reviews(version_id) values(gen_random_uuid())",
      );
      await deny(agent, "update gate.items set quarantined_at=now()");
      await deny(agent, "select study_api.draft('note','C','planted','{}')");
      await deny(agent, "select * from study_api.review_entries()");
      await deny(agent, "select * from study_api.published()");
      await deny(student, "select * from study_api.review_entries()");
      await deny(rev1, "select study_api.review($1,$2,$3)", [
        crypto.randomUUID(),
        "approve",
        "legacy bypass denied",
      ]);
      await deny(null, "select * from study_api.published()", [], "anon");
      assert.equal(
        (await as(student, "select * from study_api.published()")).rows.length,
        0,
      );
    },
  );
  await t.test(
    "two independent qualified approvals and lead-only release",
    async () => {
      const id = await item("C"),
        v = await version(id);
      await assert.rejects(review(agent, v));
      await assert.rejects(review(unverified, v));
      await assert.rejects(review(rev1, v, "approve", [true, false, true]));
      await assert.rejects(review(rev1, v, "approve", [true, null, true]));
      await assert.rejects(review(rev1, v, "approve", [true, true, true], -1));
      await review(rev1, v);
      await assert.rejects(review(rev1, v));
      assert.equal(await state(id), "in_review");
      assert.equal(
        (await as(rev2, "select * from study_api.review_entries()")).rows
          .length,
        1,
      );
      await assert.rejects(release(lead, v));
      await review(rev2, v);
      assert.equal(await state(id), "approved");
      await assert.rejects(release(rev1, v));
      await assert.rejects(release(lead, v));
      await assert.rejects(attest(agent, v));
      await attest(lead, v);
      await release(lead, v);
      assert.deepEqual(
        (await as(student, "select item_id from study_api.published()")).rows,
        [{ item_id: id }],
      );
      await assert.rejects(
        as(agent, "select study_api.draft('question','C','normal','{}',$1)", [
          id,
        ]),
      );
      await deny(agent, "select study_api.quarantine($1)", [id]);
      await as(lead, "select study_api.quarantine($1)", [id]);
      assert.equal(
        (await as(student, "select * from study_api.published()")).rows.length,
        0,
      );
    },
  );
  await t.test(
    "high-risk tier requires two subject reviewers and an additional lead",
    async () => {
      const id = await item("A"),
        v = await version(id);
      await review(lead, v);
      await review(rev1, v);
      assert.equal(await state(id), "in_review");
      await review(rev2, v);
      assert.equal(await state(id), "approved");
    },
  );
  await t.test(
    "versions and reviews cannot be mutated; old approvals never carry",
    async () => {
      const id = await item(),
        v = await version(id);
      await review(rev1, v);
      await review(rev2, v);
      await attest(lead, v);
      await release(lead, v);
      await assert.rejects(
        db.query("update gate.versions set body='{}' where id=$1", [v]),
      );
      await assert.rejects(
        db.query("delete from gate.reviews where version_id=$1", [v]),
      );
      const next = (
        await db.query(
          "insert into gate.versions(item_id,body) values($1,'{}') returning id",
          [id],
        )
      ).rows[0].id;
      await db.query(
        "update gate.items set current_version_id=$2 where id=$1",
        [id, next],
      );
      assert.equal(await state(id), "in_review");
      await assert.rejects(review(lead, v));
      await assert.rejects(release(lead, v, next));
      assert.equal(
        (await as(student, "select * from study_api.published()")).rows.length,
        0,
      );
    },
  );
  await t.test("a rejection blocks publication", async () => {
    const id = await item(),
      v = await version(id);
    await review(rev1, v, "reject");
    assert.equal(await state(id), "rejected");
    await assert.rejects(review(rev2, v));
    await assert.rejects(release(lead, v));
    const corrected = (who) =>
      as(who, "select study_api.revise_rejected($1,$2,$3,$4) id", [
        id,
        v,
        { title: "Revised fictional fixture" },
        "Resolve fictional error",
      ]);
    await assert.rejects(corrected(agent));
    await corrected(lead);
    const next = await version(id);
    assert.notEqual(next, v);
    assert.equal(await state(id), "in_review");
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from gate.reviews where version_id=$1",
          [v],
        )
      ).rows[0].n,
      1,
    );
    await assert.rejects(release(lead, next));
  });
  await t.test(
    "planted and holdout items can never enter a normal release",
    async () => {
      for (const purpose of ["planted", "holdout"]) {
        const id = (
          await db.query(
            "insert into gate.items(kind,tier,purpose) values('question','C',$1) returning id",
            [purpose],
          )
        ).rows[0].id;
        const v = (
          await db.query(
            "insert into gate.versions(item_id,body) values($1,'{}') returning id",
            [id],
          )
        ).rows[0].id;
        await db.query(
          "update gate.items set current_version_id=$2 where id=$1",
          [id, v],
        );
        await review(rev1, v);
        await review(rev2, v);
        assert.equal(await state(id), "approved");
        await attest(lead, v);
        await assert.rejects(release(lead, v));
      }
    },
  );
});
