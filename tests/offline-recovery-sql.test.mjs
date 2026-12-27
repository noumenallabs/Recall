import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";

const DENIED = { code: "42501" };
const WRONG_STATE = { code: "55000" };

const CONCEPTS = [
  {
    conceptId: "MED-rec-1",
    subject: "Medicine",
    title: "Recovery Concept 1",
    aliases: [],
  },
  {
    conceptId: "PHR-rec-2",
    subject: "Pharmacology",
    title: "Recovery Concept 2",
    aliases: [],
  },
];

const mkQ = (itemId, conceptId) => ({
  kind: "question",
  tier: "C",
  body: {
    itemId,
    conceptId,
    title: `Q ${itemId}`,
    stem: `Clinical vignette for ${itemId}. What is the best next step?`,
    options: [0, 1, 2, 3].map((i) => ({
      text: `Option ${i} for ${itemId}`,
      rationale: `Rationale ${i}`,
    })),
    answerIndex: 1,
    anchors: [],
  },
});

const ENTRIES = [
  ...CONCEPTS.map((c) => ({
    kind: "note",
    tier: "C",
    body: {
      itemId: `N-${c.conceptId}`,
      conceptId: c.conceptId,
      title: c.title,
      core: "Core.",
      trap: "Trap.",
      anchors: [],
    },
  })),
  mkQ("MED-rec-1-q1", "MED-rec-1"),
  mkQ("PHR-rec-2-q1", "PHR-rec-2"),
];

test("practice_item, mock_review versionId, and mock-originated question issue reporting", async (t) => {
  const db = new PGlite();
  t.after(async () => {
    await db.close();
  });

  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  for (const file of (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, "utf8"));
  }

  const as = (who, role, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: who }),
      ]);
      return tx.query(sql, args);
    });
  const call = async (who, expr, args = [], role = "recall_web") =>
    (await as(who, role, `select ${expr} as r`, args)).rows[0].r;
  const newId = async (role) => {
    const id = crypto.randomUUID();
    await db.query(
      "insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())",
      [id, role],
    );
    return id;
  };

  const agent = await newId("agent_service");
  const rev1 = await newId("reviewer");
  const rev2 = await newId("reviewer");
  const lead = await newId("lead_reviewer");
  const studentA = await newId("student");
  const studentB = await newId("student");

  await as(agent, "recall_agent", "select traps.upsert_concepts($1::jsonb)", [
    JSON.stringify(CONCEPTS),
  ]);
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    ["rec-fixture", JSON.stringify(ENTRIES)],
  );
  const entries = (
    await db.query("select item_id, version_id from gate.draft_packet_entries")
  ).rows;
  const versions = entries.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2]) {
      await as(
        r,
        "recall_web",
        "select study_api.submit_review($1, $2, $3, array[true,true,true], 14)",
        [v, "approve", "Reviewed"],
      );
    }
    await as(lead, "recall_lead", "select study_api.attest_rights($1, $2)", [
      v,
      "Rights verified",
    ]);
  }
  await as(lead, "recall_lead", "select study_api.release($1::uuid[])", [
    versions,
  ]);

  const qRows = (
    await db.query(
      "select item_id, version_id from traps.published where kind = 'question' order by item_id",
    )
  ).rows;
  assert.equal(qRows.length, 2);

  await t.test(
    "traps.practice_item returns a single published question without answer keys and denies non-students",
    async () => {
      const item = await call(studentA, "traps.practice_item($1::uuid)", [
        qRows[0].item_id,
      ]);
      assert.equal(item.itemId, qRows[0].item_id);
      assert.equal(item.versionId, qRows[0].version_id);
      assert.equal(Array.isArray(item.options), true);
      assert.equal(typeof item.options[0], "string");
      assert.equal("answerIndex" in item, false);
      assert.equal("answerIndices" in item, false);

      const missing = await call(studentA, "traps.practice_item($1::uuid)", [
        crypto.randomUUID(),
      ]);
      assert.equal(missing, null);

      await assert.rejects(
        call(rev1, "traps.practice_item($1::uuid)", [qRows[0].item_id]),
        DENIED,
      );
    },
  );

  await t.test(
    "traps.mock_review includes versionId and allows reporting wrong mock items without prior attempts",
    async () => {
      const mock = await call(studentA, "traps.start_mock('neet-pg')");
      assert.ok(mock && mock.sessionId);
      assert.ok(mock.items.length >= 1);

      const first = mock.items[0];
      // Answer wrong (correct answerIndex is 1, pick 0)
      await call(
        studentA,
        "traps.save_mock_answer($1::uuid,$2,$3::int[],$4,$5,$6)",
        [mock.sessionId, first.itemIndex, [0], "sure", false, true],
      );

      // Cannot report before mock submission
      await assert.rejects(
        call(studentA, "traps.report_question_issue($1::uuid,$2::uuid,$3,$4)", [
          first.itemId,
          first.versionId,
          "answer_key",
          "Looks wrong",
        ]),
        WRONG_STATE,
      );

      await call(studentA, "traps.submit_mock($1::uuid)", [mock.sessionId]);
      const review = await call(studentA, "traps.mock_review($1::uuid)", [
        mock.sessionId,
      ]);
      assert.equal(review.length, mock.items.length);
      assert.equal(review[0].itemId, first.itemId);
      assert.equal(review[0].versionId, first.versionId);
      assert.equal(review[0].outcome, "wrong");
      assert.equal(review[0].sectionIndex, 0);
      assert.equal(review[0].marked, false);
      if (review.length > 1) {
        assert.equal(review[1].outcome, "skipped");
        assert.ok(review[1].versionId);
      }

      // Student B cannot report student A's mock item
      await assert.rejects(
        call(studentB, "traps.report_question_issue($1::uuid,$2::uuid,$3,$4)", [
          first.itemId,
          first.versionId,
          "answer_key",
          "Not mine",
        ]),
        WRONG_STATE,
      );

      // Student A can report the wrong mock item even with zero rows in traps.attempts
      const reported = await call(
        studentA,
        "traps.report_question_issue($1::uuid,$2::uuid,$3,$4)",
        [
          review[0].itemId,
          review[0].versionId,
          "answer_key",
          "Option A should be right",
        ],
      );
      assert.equal(reported, true);

      const myIssues = await call(studentA, "traps.my_question_issues()");
      assert.equal(myIssues.length, 1);
      assert.equal(myIssues[0].itemId, first.itemId);
      assert.equal(myIssues[0].versionId, first.versionId);

      // delete_my_data removes mock-originated question_issues, push_subscriptions, item_deferrals, and last_attempt_undo
      await call(studentA, "traps.save_push_subscription($1,$2,$3)", [
        "https://push.example/sub-1",
        "p256dh-key",
        "auth-key",
      ]);
      await call(studentA, "traps.bury_item($1::uuid, 'daily')", [
        qRows[0].item_id,
      ]);
      await call(
        studentA,
        "traps.answer($1::uuid, $2::uuid, $3::int[], 'sure', 'daily', $4::uuid)",
        [qRows[1].item_id, qRows[1].version_id, [1], crypto.randomUUID()],
      );
      const deferralsBefore = (
        await db.query(
          "select count(*)::int as c from traps.item_deferrals where student_id = $1",
          [studentA],
        )
      ).rows[0].c;
      const undoBefore = (
        await db.query(
          "select count(*)::int as c from traps.last_attempt_undo where student_id = $1",
          [studentA],
        )
      ).rows[0].c;
      assert.equal(deferralsBefore, 1);
      assert.equal(undoBefore, 1);

      await call(studentA, "traps.delete_my_data()");
      const afterDelete = await call(studentA, "traps.my_question_issues()");
      assert.deepEqual(afterDelete, []);
      const remainingSubs = (
        await db.query(
          "select count(*)::int as c from traps.push_subscriptions where student_id = $1",
          [studentA],
        )
      ).rows[0].c;
      assert.equal(remainingSubs, 0);
      const remainingDeferrals = (
        await db.query(
          "select count(*)::int as c from traps.item_deferrals where student_id = $1",
          [studentA],
        )
      ).rows[0].c;
      assert.equal(remainingDeferrals, 0);
      const remainingUndo = (
        await db.query(
          "select count(*)::int as c from traps.last_attempt_undo where student_id = $1",
          [studentA],
        )
      ).rows[0].c;
      assert.equal(remainingUndo, 0);
    },
  );
});
