import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";

test("a categorical question issue follows its own graded version, export and deletion", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  for (const file of (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, "utf8"));
  }
  const actor = async (role) => {
    const id = crypto.randomUUID();
    await db.query(
      "insert into gate.members(user_id,role,credential_verified_at) values($1,$2,now())",
      [id, role],
    );
    return id;
  };
  const a = await actor("student"),
    b = await actor("student"),
    lead = await actor("lead_reviewer");
  const as = async (user, expression, args = [], role = "recall_web") =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: user }),
      ]);
      return tx.query(`select ${expression} as res`, args);
    });
  const item = crypto.randomUUID(),
    version = crypto.randomUUID(),
    newer = crypto.randomUUID();
  await db.query(
    "insert into gate.items(id,kind,tier,purpose) values($1,'question','C','normal')",
    [item],
  );
  await db.query(
    "insert into gate.versions(id,item_id,body) values($1,$2,'{}'),($3,$2,'{}')",
    [version, item, newer],
  );
  await db.exec(
    "insert into traps.concepts(concept_id,subject,title) values('MED-audit-fixture','Medicine','Fictional concept')",
  );
  await db.query(
    `insert into traps.attempts(student_id,concept_id,item_id,version_id,chosen,choice_indices,correct,confidence,mode,result_cleared)
  values($1,'MED-audit-fixture',$2,$3,0,array[0],true,'sure','practice',false)`,
    [a, item, version],
  );
  const report = (who, v, kind) =>
    as(who, "traps.report_question_issue($1,$2,$3)", [item, v, kind]);
  await assert.rejects(report(b, version, "answer_key"), { code: "55000" });
  await assert.rejects(report(a, newer, "answer_key"), { code: "55000" });
  await assert.rejects(report(a, version, "unclassified"), { code: "22023" });
  assert.equal((await report(a, version, "answer_key")).rows[0].res, true);
  assert.equal((await report(a, version, "answer_key")).rows[0].res, true);
  const own = (await as(a, "traps.export_my_question_issues()")).rows[0].res;
  assert.equal(own.length, 1);
  assert.deepEqual(
    { ...own[0], createdAt: "fixture" },
    {
      itemId: item,
      versionId: version,
      category: "answer_key",
      createdAt: "fixture",
    },
  );
  assert.deepEqual(
    (await as(b, "traps.export_my_question_issues()")).rows[0].res,
    [],
  );
  assert.equal(
    (await as(lead, "study_api.question_issue_summary(10)", [], "recall_lead"))
      .rows.length,
    1,
  );
  await as(a, "traps.delete_my_data()");
  assert.deepEqual(
    (await as(a, "traps.export_my_question_issues()")).rows[0].res,
    [],
  );
  assert.equal(
    (await as(lead, "study_api.question_issue_summary(10)", [], "recall_lead"))
      .rows.length,
    0,
  );
});
