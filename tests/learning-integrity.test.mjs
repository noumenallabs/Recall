import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";

// UX audit containment: same-day repeats, clearing, and blind spots (202612121200_ux_audit_learning.sql).
const CONCEPTS = [1, 2].map((n) => ({
  conceptId: `MED-fix-${n}`,
  subject: "Medicine",
  title: `Fixture ${n}`,
  aliases: [],
}));
const question = (itemId, conceptId) => ({
  kind: "question",
  tier: "C",
  body: {
    itemId,
    conceptId,
    title: `Q ${itemId}`,
    stem: `Stem ${itemId}?`,
    options: [0, 1, 2, 3].map((i) => ({
      text: `Option ${i}`,
      rationale: `Rationale ${i}`,
    })),
    answerIndex: 2,
    anchors: [],
  },
});
const ENTRIES = CONCEPTS.flatMap((c) => [
  {
    kind: "note",
    tier: "C",
    body: {
      itemId: `C-${c.conceptId}`,
      conceptId: c.conceptId,
      title: c.title,
      core: "Core.",
      trap: "Trap.",
      anchors: [],
    },
  },
  ...[1, 2, 3].map((n) => question(`${c.conceptId}-q${n}`, c.conceptId)),
]);

test("learning integrity", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  for (const f of (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(await readFile(`postgres/migrations/${f}`, "utf8"));
  const as = (who, role, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: who }),
      ]);
      return tx.query(sql, args);
    });
  const call = async (who, expr, args = []) =>
    (await as(who, "recall_web", `select ${expr} as r`, args)).rows[0].r;
  const newId = async (role) => {
    const id = crypto.randomUUID();
    await db.query(
      "insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())",
      [id, role],
    );
    return id;
  };
  const agent = await newId("agent_service"),
    rev1 = await newId("reviewer"),
    rev2 = await newId("reviewer"),
    lead = await newId("lead_reviewer");
  await as(agent, "recall_agent", "select traps.upsert_concepts($1::jsonb)", [
    JSON.stringify(CONCEPTS),
  ]);
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    ["fixture", JSON.stringify(ENTRIES)],
  );
  const rows = (
    await db.query(
      "select e.item_id, e.version_id, v.body->>'itemId' as code from gate.draft_packet_entries e join gate.versions v on v.id = e.version_id",
    )
  ).rows;
  const ver = new Map(rows.map((r) => [r.item_id, r.version_id]));
  const id = new Map(rows.map((r) => [r.code, r.item_id]));
  // MED-fix-2's questions are approved by two AI models; everything else, and every note, by clinicians.
  const aiIds = [];
  for (const model of ["claude-opus-5-5", "claude-sonnet-5-5"]) {
    const u = crypto.randomUUID();
    aiIds.push(u);
    await db.query(
      "insert into gate.members (user_id, role, model, credential_verified_at) values ($1, $2, $3, now())",
      [u, "ai_reviewer", model],
    );
  }
  const aiApproved = new Set(
    ["MED-fix-2-q1", "MED-fix-2-q2", "MED-fix-2-q3"].map((c) =>
      ver.get(id.get(c)),
    ),
  );
  for (const v of ver.values()) {
    if (aiApproved.has(v))
      for (const a of aiIds)
        await as(
          a,
          "recall_ai_reviewer",
          "select study_api.submit_ai_review($1, $2, $3, $4)",
          [v, "approve", "Fixture AI rationale", 2],
        );
    else
      for (const r of [rev1, rev2])
        await as(
          r,
          "recall_web",
          "select study_api.submit_review($1, $2, $3, array[true,true,true], 14)",
          [v, "approve", "Fixture rationale"],
        );
    await as(lead, "recall_lead", "select study_api.attest_rights($1, $2)", [
      v,
      "Fixture rights evidence",
    ]);
  }
  await as(lead, "recall_lead", "select study_api.release($1::uuid[])", [
    [...ver.values()],
  ]);
  const answer = (who, item, chosen, confidence, mode = "practice") =>
    call(who, "traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)", [
      id.get(item),
      ver.get(id.get(item)),
      [chosen],
      confidence,
      mode,
      crypto.randomUUID(),
    ]);
  const schedule = async (who, item) =>
    (
      await db.query(
        "select interval_days, due_on::text from traps.item_schedule where student_id=$1 and item_id=$2",
        [who, id.get(item)],
      )
    ).rows[0];
  const ageDays = async (who, days) => {
    for (const tbl of ["traps.attempts", "traps.entries"])
      await db.query(
        `update ${tbl} set created_at=created_at-make_interval(days=>$2) where student_id=$1`,
        [who, days],
      );
    await db.query(
      "update traps.item_schedule set last_at=last_at-make_interval(days=>$2) where student_id=$1",
      [who, days],
    );
  };
  const item = "MED-fix-1-q1";

  await t.test(
    "same-day correct repeats do not push the review out",
    async () => {
      const s = await newId("student");
      await answer(s, item, 2, "sure");
      const first = await schedule(s, item);
      assert.equal(first.interval_days, 3);
      for (let i = 0; i < 5; i++) await answer(s, item, 2, "sure");
      assert.deepEqual(await schedule(s, item), first);
      // A miss still brings it forward; a correct repeat the same day does not cancel tomorrow's check.
      await answer(s, item, 0, "sure");
      assert.equal((await schedule(s, item)).interval_days, 1);
      await answer(s, item, 2, "sure");
      assert.equal((await schedule(s, item)).interval_days, 1);
      // The next day it advances normally.
      await ageDays(s, 1);
      await answer(s, item, 2, "sure");
      assert.equal((await schedule(s, item)).interval_days, 3);
    },
  );

  await t.test(
    "a later unsure miss does not hide an earlier sure miss",
    async () => {
      const s = await newId("student");
      await answer(s, item, 0, "sure");
      await answer(s, item, 1, "unsure");
      const blind = await call(s, "traps.blind_spots(20)");
      assert.deepEqual(
        blind.map((b) => b.itemId),
        [id.get(item)],
      );
      await answer(s, item, 2, "unsure");
      assert.deepEqual(await call(s, "traps.blind_spots(20)"), []);
      // A wrong unsure answer after a correct one is not a blind spot.
      await answer(s, item, 1, "unsure");
      assert.deepEqual(await call(s, "traps.blind_spots(20)"), []);
    },
  );

  await t.test(
    "clearing needs a sure-correct answer now, in the current episode",
    async () => {
      const s = await newId("student");
      const log = async () => {
        const gt = await call(
          s,
          "traps.log_gt($1,$2,$3::date,null,null,null,$4::uuid)",
          ["Other", "GT", "2026-12-01", crypto.randomUUID()],
        );
        await call(s, "traps.add_entry($1::uuid,$2,null,null,false,$3::uuid)", [
          gt,
          "MED-fix-1",
          crypto.randomUUID(),
        ]);
      };
      const cleared = async () =>
        (
          await db.query(
            "select cleared_at is not null c from traps.student_concepts where student_id=$1 and concept_id=$2",
            [s, "MED-fix-1"],
          )
        ).rows[0].c;
      await log();
      await answer(s, "MED-fix-1-q1", 2, "sure");
      await ageDays(s, 8);
      // A wrong answer never clears, even with old successes on record.
      await answer(s, "MED-fix-1-q2", 0, "sure");
      assert.equal(await cleared(), false);
      const r = await answer(s, "MED-fix-1-q2", 2, "sure");
      assert.equal(r.cleared, true);
      // Re-logged: earlier evidence no longer counts; a wrong answer cannot clear it.
      await log();
      assert.equal(await cleared(), false);
      await ageDays(s, 8);
      await answer(s, "MED-fix-1-q3", 0, "sure");
      assert.equal(await cleared(), false);
      // A sure-correct now, with the only earlier sure-correct answers from before the re-log: still open.
      await answer(s, "MED-fix-1-q3", 2, "sure");
      assert.equal(await cleared(), false);
    },
  );
  await t.test(
    "a study card labels its note with the note's own review basis",
    async () => {
      const basis = async (code) =>
        (
          await db.query("select basis from gate.status where id=$1", [
            id.get(code),
          ])
        ).rows[0].basis;
      assert.equal(await basis("MED-fix-2-q1"), "ai");
      assert.equal(await basis("C-MED-fix-2"), "clinician");
      const s = await newId("student");
      const gt = await call(
        s,
        "traps.log_gt($1,$2,$3::date,null,null,null,$4::uuid)",
        ["Other", "GT", "2026-12-01", crypto.randomUUID()],
      );
      await call(s, "traps.add_entry($1::uuid,$2,null,null,false,$3::uuid)", [
        gt,
        "MED-fix-2",
        crypto.randomUUID(),
      ]);
      const c = await call(s, "traps.next_card()");
      assert.equal(c.reviewBasis, "ai");
      assert.equal(c.card.reviewBasis, "clinician");
      assert.equal(c.card.itemId, id.get("C-MED-fix-2"));
    },
  );
});
