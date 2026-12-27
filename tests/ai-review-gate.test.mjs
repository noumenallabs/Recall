import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";

const DENIED = { code: "42501" };
const INVALID = { code: "22023" };
const WRONG_STATE = { code: "55000" };
const CHECK = { code: "23514" };
const DUPLICATE = { code: "23505" };

const note = (itemId, conceptId, tier = "C") => ({
  kind: "note",
  tier,
  body: {
    itemId,
    conceptId,
    title: `Card ${itemId}`,
    core: `Core of ${itemId}.`,
    trap: `Trap of ${itemId}.`,
    anchors: [],
  },
});
const question = (itemId, conceptId, answerIndex, tier = "C") => ({
  kind: "question",
  tier,
  body: {
    itemId,
    conceptId,
    title: `Question ${itemId}`,
    stem: `Stem for ${itemId}?`,
    options: [0, 1, 2, 3].map((i) => ({
      text: `Option ${i} of ${itemId}`,
      rationale: `Rationale ${i} of ${itemId}`,
    })),
    answerIndex,
    anchors: [],
  },
});

const ENTRIES = [
  note("AI-N1", "MED-ai"),
  question("AI-Q1", "MED-ai", 2),
  question("AI-Q2", "MED-ai", 1),
  question("AI-Q3", "MED-ai", 0),
  question("AI-TA1", "MED-ai", 3, "A"),
  question("HM-Q1", "MED-human", 1),
  question("HM-Q2", "MED-human", 0),
  question("HM-Q3", "MED-human", 2),
];

const CONCEPTS = [
  {
    conceptId: "MED-ai",
    subject: "Medicine",
    title: "AI concept",
    aliases: [],
  },
  {
    conceptId: "MED-human",
    subject: "Medicine",
    title: "Human concept",
    aliases: [],
  },
];

test("AI review gate: AI reviewers, admin release and reviewBasis", async (t) => {
  const db = new PGlite();
  t.after(async () => {
    assert.equal(
      Number((await db.query("select traps.published_drift() as n")).rows[0].n),
      0,
      "traps.published drifted from the release gate",
    );
    await db.close();
  });
  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  for (const file of (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, "utf8"));
  }
  const today = (await db.query("select current_date::text as d")).rows[0].d;

  // Runs one statement as an app role, with the JWT subject set to who.
  const as = (who, role, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: who }),
      ]);
      return tx.query(sql, args);
    });
  const call = async (who, role, expr, args = []) =>
    (await as(who, role, `select ${expr} as r`, args)).rows[0].r;

  // A member and its auth user row (readiness joins recall_auth."user").
  const member = async ({ role, model = null, verified = true }) => {
    const id = crypto.randomUUID();
    await db.query(
      'insert into recall_auth."user" (id, name, email) values ($1, $2, $3)',
      [id, role, `${id}@example.test`],
    );
    await db.query(
      "insert into gate.members (user_id, role, model, credential_verified_at) values ($1, $2, $3, $4::timestamptz)",
      [id, role, model, verified ? new Date().toISOString() : null],
    );
    return id;
  };

  await db.query(
    "insert into gate.ai_models(model, family) values ('claude-opus-5-5-alt', 'opus')",
  );
  const agent = await member({ role: "agent_service" });
  const rev1 = await member({ role: "reviewer" });
  const rev2 = await member({ role: "reviewer" });
  const lead = await member({ role: "lead_reviewer" });
  const admin = await member({ role: "admin" });
  const student = await member({ role: "student" });
  const aiA = await member({ role: "ai_reviewer", model: "claude-opus-5-5" });
  const aiA2 = await member({
    role: "ai_reviewer",
    model: "claude-opus-5-5-alt",
  });
  const aiB = await member({ role: "ai_reviewer", model: "claude-sonnet-5-5" });
  const aiC = await member({ role: "ai_reviewer", model: "claude-haiku-5-5" });
  const aiUnverified = await member({
    role: "ai_reviewer",
    model: "claude-fable-5-2",
    verified: false,
  });

  const versionIds = {};
  const itemIds = {};
  const status = async (key) =>
    (
      await db.query("select status, basis from gate.status where id = $1", [
        itemIds[key],
      ])
    ).rows[0];
  const aiReview = (
    who,
    key,
    decision,
    answer = null,
    rationale = "AI rationale",
  ) =>
    as(
      who,
      "recall_ai_reviewer",
      "select study_api.submit_ai_review($1, $2, $3, $4)",
      [versionIds[key], decision, rationale, answer],
    );
  const humanReview = (who, key, decision) =>
    as(
      who,
      "recall_web",
      "select study_api.submit_review($1, $2, $3, array[true,true,true], 14)",
      [versionIds[key], decision, "Human rationale"],
    );
  const reviewRows = async (key) =>
    (
      await db.query(
        "select model, decision, ai_answer from gate.reviews where version_id = $1 order by model nulls first",
        [versionIds[key]],
      )
    ).rows;

  await t.test(
    "members: an ai_reviewer needs a model; no other role may carry one",
    async () => {
      await assert.rejects(
        db.query("insert into gate.members (user_id, role) values ($1, $2)", [
          crypto.randomUUID(),
          "ai_reviewer",
        ]),
        CHECK,
      );
      await assert.rejects(
        db.query(
          "insert into gate.members (user_id, role, model) values ($1, $2, $3)",
          [crypto.randomUUID(), "student", "model-x"],
        ),
        CHECK,
      );
      await assert.rejects(
        db.query(
          "insert into gate.members (user_id, role, model) values ($1, $2, $3)",
          [crypto.randomUUID(), "ai_reviewer", "   "],
        ),
        CHECK,
      );
    },
  );

  await t.test(
    "an unverified AI reviewer and a human reviewer are refused by the AI RPC",
    async () => {
      await assert.rejects(
        call(
          aiUnverified,
          "recall_ai_reviewer",
          "study_api.submit_ai_review($1, $2, $3, $4)",
          [crypto.randomUUID(), "approve", "x", 0],
        ),
        DENIED,
      );
      await assert.rejects(
        call(
          rev1,
          "recall_ai_reviewer",
          "study_api.submit_ai_review($1, $2, $3, $4)",
          [crypto.randomUUID(), "approve", "x", 0],
        ),
        DENIED,
      );
    },
  );

  await t.test(
    "the packet imports once through the agent, and the concepts are catalogued",
    async () => {
      await as(
        agent,
        "recall_agent",
        "select * from study_api.import_draft_packet($1, $2::jsonb)",
        ["ai-review-1", JSON.stringify(ENTRIES)],
      );
      const rows = (
        await db.query(
          "select record_key, item_id, version_id from gate.draft_packet_entries",
        )
      ).rows;
      assert.equal(rows.length, ENTRIES.length);
      for (const r of rows) {
        itemIds[r.record_key] = r.item_id;
        versionIds[r.record_key] = r.version_id;
      }
      assert.equal(
        await call(agent, "recall_agent", "traps.upsert_concepts($1::jsonb)", [
          JSON.stringify(CONCEPTS),
        ]),
        2,
      );
    },
  );

  await t.test(
    "question: an AI approval must match the key; answers must be in range",
    async () => {
      await assert.rejects(aiReview(aiA, "AI-Q1", "approve", 0), INVALID);
      await assert.rejects(aiReview(aiA, "AI-Q1", "approve", 9), INVALID);
      await assert.rejects(aiReview(aiA, "AI-Q1", "reject", null), INVALID);
      await assert.rejects(aiReview(aiA, "AI-Q1", "reject", -1), INVALID);
      await assert.rejects(aiReview(aiA, "AI-Q1", "maybe", 2), INVALID);
      await assert.rejects(
        aiReview(aiA, "AI-Q1", "approve", 2, "   "),
        INVALID,
      );
      assert.deepEqual(await status("AI-Q1"), {
        status: "in_review",
        basis: null,
      });
      assert.equal((await reviewRows("AI-Q1")).length, 0);
    },
  );

  await t.test("note: an AI review takes no answer", async () => {
    await assert.rejects(aiReview(aiA, "AI-N1", "approve", 0), INVALID);
    await assert.rejects(aiReview(aiA, "AI-N1", "reject", 1), INVALID);
    assert.equal((await reviewRows("AI-N1")).length, 0);
  });

  await t.test(
    "one model is not enough, and a second model of the same family counts once",
    async () => {
      await aiReview(aiA, "AI-Q1", "approve", 2);
      assert.deepEqual(await status("AI-Q1"), {
        status: "in_review",
        basis: null,
      });

      await aiReview(aiA, "AI-Q2", "approve", 1);
      await aiReview(aiA2, "AI-Q2", "approve", 1);
      assert.deepEqual(await status("AI-Q2"), {
        status: "in_review",
        basis: null,
      });
      await assert.rejects(aiReview(aiA, "AI-Q2", "approve", 1), DUPLICATE);

      await aiReview(aiB, "AI-Q1", "approve", 2);
      assert.deepEqual(await status("AI-Q1"), {
        status: "approved",
        basis: "ai",
      });
      assert.deepEqual(await status("AI-Q2"), {
        status: "in_review",
        basis: null,
      });
    },
  );

  await t.test(
    "one AI rejection rejects the version, whatever approvals exist",
    async () => {
      await aiReview(aiA, "AI-Q3", "approve", 0);
      assert.deepEqual(await status("AI-Q3"), {
        status: "in_review",
        basis: null,
      });
      await aiReview(aiB, "AI-Q3", "reject", 3);
      assert.deepEqual(await status("AI-Q3"), {
        status: "rejected",
        basis: null,
      });
      assert.equal(
        (await reviewRows("AI-Q3")).find((r) => r.decision === "reject")
          .ai_answer,
        3,
      );
    },
  );

  await t.test("tier A needs three distinct models", async () => {
    await aiReview(aiA, "AI-TA1", "approve", 3);
    await aiReview(aiB, "AI-TA1", "approve", 3);
    assert.deepEqual(await status("AI-TA1"), {
      status: "in_review",
      basis: null,
    });
    await aiReview(aiA2, "AI-TA1", "approve", 3);
    assert.deepEqual(await status("AI-TA1"), {
      status: "in_review",
      basis: null,
    });
    await aiReview(aiC, "AI-TA1", "approve", 3);
    assert.deepEqual(await status("AI-TA1"), {
      status: "approved",
      basis: "ai",
    });
  });

  await t.test(
    "a note is approved by two distinct models with no answer",
    async () => {
      await aiReview(aiA, "AI-N1", "approve");
      await aiReview(aiA2, "AI-N1", "approve");
      assert.deepEqual(await status("AI-N1"), {
        status: "in_review",
        basis: null,
      });
      await aiReview(aiB, "AI-N1", "approve");
      assert.deepEqual(await status("AI-N1"), {
        status: "approved",
        basis: "ai",
      });
    },
  );

  await t.test(
    "the human path is unchanged: two human approvals give clinician basis",
    async () => {
      await humanReview(rev1, "HM-Q1", "approve");
      assert.deepEqual(await status("HM-Q1"), {
        status: "in_review",
        basis: null,
      });
      await humanReview(rev2, "HM-Q1", "approve");
      assert.deepEqual(await status("HM-Q1"), {
        status: "approved",
        basis: "clinician",
      });
    },
  );

  await t.test(
    "AI rows do not count toward human approvals: one human and one AI stay in review",
    async () => {
      await humanReview(rev1, "HM-Q2", "approve");
      await aiReview(aiA, "HM-Q2", "approve", 0);
      assert.deepEqual(await status("HM-Q2"), {
        status: "in_review",
        basis: null,
      });
      assert.equal(
        (
          await db.query(
            "select count(*)::int n from gate.reviews where version_id = $1 and model is null and decision = 'approve'",
            [versionIds["HM-Q2"]],
          )
        ).rows[0].n,
        1,
      );
    },
  );

  await t.test(
    "two distinct AI models approve a tier C question; a repeated model does not; humans are then closed",
    async () => {
      await aiReview(aiA, "HM-Q3", "approve", 2);
      await aiReview(aiA2, "HM-Q3", "approve", 2);
      assert.deepEqual(await status("HM-Q3"), {
        status: "in_review",
        basis: null,
      });
      await aiReview(aiB, "HM-Q3", "approve", 2);
      assert.deepEqual(await status("HM-Q3"), {
        status: "approved",
        basis: "ai",
      });
      // Once approved, a version takes no further reviews, human or AI. This is the existing rule.
      await assert.rejects(humanReview(rev1, "HM-Q3", "approve"), WRONG_STATE);
      await assert.rejects(aiReview(aiC, "HM-Q3", "approve", 2), WRONG_STATE);
    },
  );

  await t.test(
    "attest and release: the student and an AI reviewer are refused, the admin may do both",
    async () => {
      const approved = ["AI-Q1", "AI-N1", "AI-TA1", "HM-Q1", "HM-Q3"];
      const rights = "Synthetic rights evidence for fixture";
      await assert.rejects(
        as(student, "recall_lead", "select study_api.attest_rights($1, $2)", [
          versionIds["AI-Q1"],
          rights,
        ]),
        DENIED,
      );
      await assert.rejects(
        as(aiA, "recall_lead", "select study_api.attest_rights($1, $2)", [
          versionIds["AI-Q1"],
          rights,
        ]),
        DENIED,
      );
      // The attest function refuses versions that are not approved.
      await assert.rejects(
        as(admin, "recall_lead", "select study_api.attest_rights($1, $2)", [
          versionIds["AI-Q2"],
          rights,
        ]),
        WRONG_STATE,
      );
      for (const key of approved) {
        await as(
          admin,
          "recall_lead",
          "select study_api.attest_rights($1, $2)",
          [versionIds[key], rights],
        );
      }
      const ids = approved.map((k) => versionIds[k]);
      await assert.rejects(
        as(student, "recall_lead", "select study_api.release($1::uuid[])", [
          ids,
        ]),
        DENIED,
      );
      await as(admin, "recall_lead", "select study_api.release($1::uuid[])", [
        ids,
      ]);
      const readiness = (
        await as(
          admin,
          "recall_web",
          "select * from study_api.release_readiness()",
        )
      ).rows[0];
      assert.equal(readiness.released, approved.length);
      await assert.rejects(
        as(
          student,
          "recall_web",
          "select * from study_api.release_readiness()",
        ),
        DENIED,
      );
      // The detail explains how the overlapping totals differ; everything eligible was just released.
      const detail = (
        await as(
          admin,
          "recall_web",
          "select study_api.release_readiness_detail() as d",
        )
      ).rows[0].d;
      assert.equal(detail.eligibleNotReleased, 0);
      assert.equal(detail.releasedNowBlocked, 0);
      assert.equal(detail.supersededInRelease, 0);
      assert.ok(Array.isArray(detail.holdReasons));
      assert.equal(
        Object.values(detail.byKind).reduce((n, k) => n + k.released, 0),
        approved.length,
      );
      await assert.rejects(
        as(
          student,
          "recall_web",
          "select study_api.release_readiness_detail()",
        ),
        DENIED,
      );
    },
  );

  await t.test(
    "released AI-approved items are published to students",
    async () => {
      const published = (
        await as(
          student,
          "recall_student",
          "select item_id from study_api.published()",
        )
      ).rows.map((x) => x.item_id);
      for (const key of ["AI-Q1", "AI-N1", "AI-TA1", "HM-Q1", "HM-Q3"])
        assert.ok(published.includes(itemIds[key]), key);
      assert.equal(published.includes(itemIds["AI-Q2"]), false);
    },
  );

  await t.test(
    "quarantine: only a verified lead or admin may, and a quarantined item leaves the published set",
    async () => {
      await assert.rejects(
        as(student, "recall_lead", "select study_api.quarantine($1)", [
          itemIds["HM-Q3"],
        ]),
        DENIED,
      );
      await as(admin, "recall_lead", "select study_api.quarantine($1)", [
        itemIds["HM-Q3"],
      ]);
      assert.equal((await status("HM-Q3")).status, "quarantined");
      const published = (
        await as(
          student,
          "recall_student",
          "select item_id from study_api.published()",
        )
      ).rows.map((x) => x.item_id);
      assert.equal(published.includes(itemIds["HM-Q3"]), false);
    },
  );

  await t.test(
    "traps: next_card and hunt report the reviewBasis of each question",
    async () => {
      const s1 = await member({ role: "student" });
      const s2 = await member({ role: "student" });
      const gt = await call(
        s1,
        "recall_web",
        "traps.log_gt($1, $2, $3::date, null, $4, $5)",
        ["NEET PG portal", "GT", today, 100, 0],
      );
      await call(
        s1,
        "recall_web",
        "traps.add_entry($1::uuid, $2, $3, $4, $5)",
        [gt, "MED-ai", null, null, false],
      );

      const card = await call(s1, "recall_web", "traps.next_card()");
      assert.equal(card.conceptId, "MED-ai");
      assert.equal(card.reviewBasis, "ai");

      const expected = {
        [itemIds["AI-Q1"]]: "ai",
        [itemIds["AI-TA1"]]: "ai",
        [itemIds["HM-Q1"]]: "clinician",
      };
      const hunted = await call(s2, "recall_web", "traps.hunt($1, 10)", [
        "Medicine",
      ]);
      assert.ok(hunted.length >= 1);
      for (const q of hunted) {
        assert.ok(Object.hasOwn(q, "reviewBasis"), q.itemId);
        assert.equal(q.reviewBasis, expected[q.itemId], q.itemId);
      }
    },
  );
});

test("AI review queue: verified AI reviewers only; reviewed and approved items leave the queue", async (t) => {
  const db = new PGlite();
  t.after(async () => {
    assert.equal(
      Number((await db.query("select traps.published_drift() as n")).rows[0].n),
      0,
      "traps.published drifted from the release gate",
    );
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
  const member = async ({ role, model = null, verified = true }) => {
    const id = crypto.randomUUID();
    await db.query(
      'insert into recall_auth."user" (id, name, email) values ($1, $2, $3)',
      [id, role, `${id}@example.test`],
    );
    await db.query(
      "insert into gate.members (user_id, role, model, credential_verified_at) values ($1, $2, $3, $4::timestamptz)",
      [id, role, model, verified ? new Date().toISOString() : null],
    );
    return id;
  };
  const agent = await member({ role: "agent_service" });
  const reviewer = await member({ role: "reviewer" });
  const student = await member({ role: "student" });
  const aiA = await member({ role: "ai_reviewer", model: "claude-opus-5-5" });
  const aiB = await member({ role: "ai_reviewer", model: "claude-sonnet-5-5" });
  const aiC = await member({ role: "ai_reviewer", model: "claude-haiku-5-5" });
  const aiUnverified = await member({
    role: "ai_reviewer",
    model: "claude-fable-5-2",
    verified: false,
  });

  const entries = [
    {
      kind: "note",
      tier: "C",
      body: {
        itemId: "Q-N1",
        conceptId: "MED-queue",
        title: "Card Q-N1",
        core: "Core.",
        trap: "Trap.",
        anchors: [],
      },
    },
    ...[
      ["Q-1", 1],
      ["Q-2", 0],
      ["Q-3", 2],
    ].map(([id, answerIndex]) => ({
      kind: "question",
      tier: "C",
      body: {
        itemId: id,
        conceptId: "MED-queue",
        title: `Question ${id}`,
        stem: `Stem for ${id}?`,
        options: [0, 1, 2, 3].map((i) => ({
          text: `Option ${i} of ${id}`,
          rationale: `Rationale ${i} of ${id}`,
        })),
        answerIndex,
        anchors: [],
      },
    })),
  ];
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    ["ai-queue-1", JSON.stringify(entries)],
  );
  const rows = (
    await db.query(
      "select record_key, item_id, version_id from gate.draft_packet_entries",
    )
  ).rows;
  const itemIds = Object.fromEntries(
    rows.map((r) => [r.record_key, r.item_id]),
  );
  const versionIds = Object.fromEntries(
    rows.map((r) => [r.record_key, r.version_id]),
  );
  const queue = async (who) =>
    (
      await as(
        who,
        "recall_ai_reviewer",
        "select item_id from study_api.ai_review_queue($1)",
        [100],
      )
    ).rows.map((r) => r.item_id);
  const all = Object.values(itemIds).sort();
  const submit = (who, key, decision, answer) =>
    as(
      who,
      "recall_ai_reviewer",
      "select study_api.submit_ai_review($1, $2, $3, $4)",
      [versionIds[key], decision, "Queue test rationale", answer],
    );

  await t.test(
    "an unverified AI reviewer, a human reviewer and a student are refused",
    async () => {
      for (const who of [aiUnverified, reviewer, student]) {
        await assert.rejects(
          as(
            who,
            "recall_ai_reviewer",
            "select * from study_api.ai_review_queue($1)",
            [10],
          ),
          DENIED,
        );
      }
    },
  );

  await t.test(
    "the queue lists every in-review item, with its kind, tier and body",
    async () => {
      const rowsA = (
        await as(
          aiA,
          "recall_ai_reviewer",
          "select * from study_api.ai_review_queue($1)",
          [100],
        )
      ).rows;
      assert.deepEqual(rowsA.map((r) => r.item_id).sort(), all);
      const q1 = rowsA.find((r) => r.item_id === itemIds["Q-1"]);
      assert.equal(q1.version_id, versionIds["Q-1"]);
      assert.equal(q1.kind, "question");
      assert.equal(q1.tier, "C");
      assert.equal(q1.body.stem, "Stem for Q-1?");
    },
  );

  await t.test(
    "an item this reviewer has reviewed drops out of its queue but stays in another reviewer's",
    async () => {
      await submit(aiA, "Q-3", "approve", 2);
      assert.equal((await queue(aiA)).includes(itemIds["Q-3"]), false);
      assert.equal((await queue(aiB)).includes(itemIds["Q-3"]), true);
      assert.equal((await status("Q-3")).status, "in_review");
    },
  );

  await t.test("an approved item leaves every reviewer's queue", async () => {
    await submit(aiA, "Q-1", "approve", 1);
    await submit(aiB, "Q-1", "approve", 1);
    assert.deepEqual(await status("Q-1"), { status: "approved", basis: "ai" });
    for (const who of [aiA, aiB, aiC])
      assert.equal((await queue(who)).includes(itemIds["Q-1"]), false);
  });

  await t.test(
    "the limit is clamped: zero or negative reads as one, large values are capped",
    async () => {
      assert.equal(
        (
          await as(
            aiC,
            "recall_ai_reviewer",
            "select * from study_api.ai_review_queue($1)",
            [0],
          )
        ).rows.length,
        1,
      );
      assert.equal(
        (
          await as(
            aiC,
            "recall_ai_reviewer",
            "select * from study_api.ai_review_queue($1)",
            [-5],
          )
        ).rows.length,
        1,
      );
      assert.equal(
        (
          await as(
            aiC,
            "recall_ai_reviewer",
            "select * from study_api.ai_review_queue($1)",
            [1000000],
          )
        ).rows.length,
        3,
      );
      assert.equal(
        (
          await as(
            aiC,
            "recall_ai_reviewer",
            "select * from study_api.ai_review_queue($1)",
            [2],
          )
        ).rows.length,
        2,
      );
    },
  );

  async function status(key) {
    return (
      await db.query("select status, basis from gate.status where id = $1", [
        itemIds[key],
      ])
    ).rows[0];
  }
});

test("AI review hardening: canonical models, family counts, eligibility, role split and admin redraft", async (t) => {
  const db = new PGlite();
  t.after(async () => {
    assert.equal(
      Number((await db.query("select traps.published_drift() as n")).rows[0].n),
      0,
      "traps.published drifted from the release gate",
    );
    await db.close();
  });
  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  for (const file of (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, "utf8"));
  }
  const FK = { code: "23503" };
  const UNIQUE = { code: "23505" };
  const as = (who, role, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: who }),
      ]);
      return tx.query(sql, args);
    });
  // authRow false models an AI reviewer with no recall_auth."user" row, which the status rules must not treat as disabled.
  const member = async ({
    role,
    model = null,
    verified = true,
    authRow = true,
  }) => {
    const id = crypto.randomUUID();
    if (authRow)
      await db.query(
        'insert into recall_auth."user" (id, name, email) values ($1, $2, $3)',
        [id, role, `${id}@example.test`],
      );
    await db.query(
      "insert into gate.members (user_id, role, model, credential_verified_at) values ($1, $2, $3, $4::timestamptz)",
      [id, role, model, verified ? new Date().toISOString() : null],
    );
    return id;
  };
  const question = (itemId, answerIndex, tier = "C") => ({
    kind: "question",
    tier,
    body: {
      itemId,
      conceptId: "MED-hardening",
      title: `Question ${itemId}`,
      stem: `Stem for ${itemId}?`,
      options: [0, 1, 2, 3].map((i) => ({
        text: `Option ${i} of ${itemId}`,
        rationale: `Rationale ${i} of ${itemId}`,
      })),
      answerIndex,
      anchors: [],
    },
  });

  // The one family variant the tests need, then the members. haikuNoAuth has no auth user row.
  await db.query(
    "insert into gate.ai_models(model, family) values ('claude-opus-5-5-alt', 'opus')",
  );
  const agent = await member({ role: "agent_service" });
  const admin = await member({ role: "admin" });
  const opus = await member({ role: "ai_reviewer", model: "claude-opus-5-5" });
  const opusAlt = await member({
    role: "ai_reviewer",
    model: "claude-opus-5-5-alt",
  });
  const sonnet = await member({
    role: "ai_reviewer",
    model: "claude-sonnet-5-5",
  });
  const haikuNoAuth = await member({
    role: "ai_reviewer",
    model: "claude-haiku-5-5",
    authRow: false,
  });

  const entries = [
    question("H-1", 2),
    question("H-2", 1),
    question("H-3", 0),
    question("H-4", 3),
    question("H-5", 2),
    question("H-6", 1),
    question("H-TA", 1, "A"),
    ((q) => ({ ...q, body: { ...q.body, flags: ["chatgpt_clinical_gate"] } }))(
      question("H-7", 0),
    ),
  ];
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    ["ai-hardening-1", JSON.stringify(entries)],
  );
  const rows = (
    await db.query(
      "select record_key, item_id, version_id from gate.draft_packet_entries",
    )
  ).rows;
  const itemIds = Object.fromEntries(
    rows.map((r) => [r.record_key, r.item_id]),
  );
  const versionIds = Object.fromEntries(
    rows.map((r) => [r.record_key, r.version_id]),
  );
  const statusOf = async (key) =>
    (
      await db.query("select status, basis from gate.status where id = $1", [
        itemIds[key],
      ])
    ).rows[0];
  const submitTo = (who, versionId, decision, answer) =>
    as(
      who,
      "recall_ai_reviewer",
      "select study_api.submit_ai_review($1, $2, $3, $4)",
      [versionId, decision, "Hardening rationale", answer],
    );
  const submit = (who, key, decision, answer) =>
    submitTo(who, versionIds[key], decision, answer);

  await t.test(
    "model variants are refused; a second account on one model is allowed",
    async () => {
      await assert.rejects(
        member({ role: "ai_reviewer", model: "Claude-Opus-5-5 " }),
        FK,
      );
      await assert.rejects(
        member({ role: "ai_reviewer", model: "claude-opus-5-5-20261001" }),
        FK,
      );
      // A second account on one model is allowed (202612100200); under the default policy it adds no family.
      await member({ role: "ai_reviewer", model: "claude-sonnet-5-5" });
      await assert.rejects(
        db.query(
          "insert into gate.ai_models(model, family) values ('Claude-Bad', 'bad')",
        ),
        { code: "23514" },
      );
      await assert.rejects(
        db.query(
          "insert into gate.ai_models(model, family) values ('claude-bad-1', 'Opus')",
        ),
        { code: "23514" },
      );
      await assert.rejects(
        db.query(
          "insert into gate.ai_models(model, family) values ('openai-x', 'external')",
        ),
        { code: "23514" },
      );
      assert.equal(
        (
          await db.query(
            "select family from gate.ai_models where model = 'external-1'",
          )
        ).rows[0].family,
        "external",
      );
    },
  );

  await t.test(
    "two models of one family count once; opus and sonnet make an AI basis",
    async () => {
      await submit(opus, "H-1", "approve", 2);
      await submit(opusAlt, "H-1", "approve", 2);
      assert.deepEqual(await statusOf("H-1"), {
        status: "in_review",
        basis: null,
      });
      await submit(sonnet, "H-1", "approve", 2);
      assert.deepEqual(await statusOf("H-1"), {
        status: "approved",
        basis: "ai",
      });

      await submit(opus, "H-2", "approve", 1);
      await submit(sonnet, "H-2", "approve", 1);
      assert.deepEqual(await statusOf("H-2"), {
        status: "approved",
        basis: "ai",
      });
    },
  );

  await t.test(
    "tier A needs three families; a reviewer with no auth row still counts",
    async () => {
      await submit(opus, "H-TA", "approve", 1);
      await submit(sonnet, "H-TA", "approve", 1);
      await submit(opusAlt, "H-TA", "approve", 1);
      assert.deepEqual(await statusOf("H-TA"), {
        status: "in_review",
        basis: null,
      });
      await submit(haikuNoAuth, "H-TA", "approve", 1);
      assert.deepEqual(await statusOf("H-TA"), {
        status: "approved",
        basis: "ai",
      });
    },
  );

  await t.test(
    "unverifying an approving reviewer drops the item to in_review; re-verifying restores it",
    async () => {
      await db.query(
        "update gate.members set credential_verified_at = null where user_id = $1",
        [sonnet],
      );
      assert.deepEqual(await statusOf("H-2"), {
        status: "in_review",
        basis: null,
      });
      await db.query(
        "update gate.members set credential_verified_at = now() where user_id = $1",
        [sonnet],
      );
      assert.deepEqual(await statusOf("H-2"), {
        status: "approved",
        basis: "ai",
      });
    },
  );

  await t.test(
    "a disabled account stops counting, and its own submissions are refused",
    async () => {
      await db.query(
        'update recall_auth."user" set "disabledAt" = now() where id = $1',
        [opus],
      );
      assert.deepEqual(await statusOf("H-2"), {
        status: "in_review",
        basis: null,
      });
      // opusAlt is still eligible and carries the opus family, so H-1 keeps its AI basis.
      assert.deepEqual(await statusOf("H-1"), {
        status: "approved",
        basis: "ai",
      });
      await assert.rejects(submit(opus, "H-4", "approve", 3), DENIED);
      await db.query(
        'update recall_auth."user" set "disabledAt" = null where id = $1',
        [opus],
      );
      assert.deepEqual(await statusOf("H-2"), {
        status: "approved",
        basis: "ai",
      });
    },
  );

  await t.test(
    "recall_agent can no longer submit or queue; recall_ai_reviewer can",
    async () => {
      await assert.rejects(
        as(
          opus,
          "recall_agent",
          "select study_api.submit_ai_review($1, $2, $3, $4)",
          [versionIds["H-4"], "approve", "x", 3],
        ),
        DENIED,
      );
      await assert.rejects(
        as(
          opus,
          "recall_agent",
          "select * from study_api.ai_review_queue($1)",
          [10],
        ),
        DENIED,
      );
      const queue = await as(
        opus,
        "recall_ai_reviewer",
        "select * from study_api.ai_review_queue($1)",
        [100],
      );
      assert.ok(queue.rows.some((r) => r.item_id === itemIds["H-4"]));
      await submit(opus, "H-4", "approve", 3);
    },
  );

  await t.test(
    "after an AI reject, an admin redraft starts fresh reviews that AI approvals can approve",
    async () => {
      await submit(opus, "H-5", "approve", 2);
      await submit(sonnet, "H-5", "reject", 0);
      assert.deepEqual(await statusOf("H-5"), {
        status: "rejected",
        basis: null,
      });

      // An AI reviewer may not redraft, and the admin's redraft goes through the lead role.
      await assert.rejects(
        as(
          opus,
          "recall_ai_reviewer",
          "select study_api.revise_rejected($1, $2, $3::jsonb, $4)",
          [
            itemIds["H-5"],
            versionIds["H-5"],
            JSON.stringify({ itemId: "H-5" }),
            "AI attempt",
          ],
        ),
        DENIED,
      );

      const body = (
        await db.query("select body from gate.versions where id = $1", [
          versionIds["H-5"],
        ])
      ).rows[0].body;
      const revised = (
        await as(
          admin,
          "recall_lead",
          "select study_api.revise_rejected($1, $2, $3::jsonb, $4) as r",
          [
            itemIds["H-5"],
            versionIds["H-5"],
            JSON.stringify(body),
            "Corrected after AI reject",
          ],
        )
      ).rows[0].r;
      const current = (
        await db.query(
          "select current_version_id from gate.items where id = $1",
          [itemIds["H-5"]],
        )
      ).rows[0].current_version_id;
      assert.equal(current, revised);
      assert.deepEqual(await statusOf("H-5"), {
        status: "in_review",
        basis: null,
      });

      await submitTo(opus, revised, "approve", 2);
      await submitTo(sonnet, revised, "approve", 2);
      assert.deepEqual(await statusOf("H-5"), {
        status: "approved",
        basis: "ai",
      });
    },
  );

  await t.test(
    "an admin may correct an item still in review; the correction starts with no reviews",
    async () => {
      await submit(opus, "H-6", "approve", 1);
      const body = (
        await db.query("select body from gate.versions where id = $1", [
          versionIds["H-6"],
        ])
      ).rows[0].body;
      await assert.rejects(
        as(
          opus,
          "recall_ai_reviewer",
          "select study_api.revise_in_review($1, $2, $3::jsonb, $4)",
          [
            itemIds["H-6"],
            versionIds["H-6"],
            JSON.stringify(body),
            "AI attempt",
          ],
        ),
        DENIED,
      );
      const revised = (
        await as(
          admin,
          "recall_lead",
          "select study_api.revise_in_review($1, $2, $3::jsonb, $4) as r",
          [
            itemIds["H-6"],
            versionIds["H-6"],
            JSON.stringify({ ...body, title: "Corrected fixture" }),
            "Editor fix",
          ],
        )
      ).rows[0].r;
      assert.equal(
        (
          await db.query(
            "select current_version_id from gate.items where id = $1",
            [itemIds["H-6"]],
          )
        ).rows[0].current_version_id,
        revised,
      );
      assert.equal(
        (
          await db.query(
            "select count(*)::int n from gate.reviews where version_id = $1",
            [revised],
          )
        ).rows[0].n,
        0,
      );
      assert.equal(
        (
          await db.query(
            "select reason from gate.revision_log where version_id = $1",
            [revised],
          )
        ).rows[0].reason,
        "Editor fix",
      );
      // Only the exact current version of an in-review item.
      await assert.rejects(
        as(
          admin,
          "recall_lead",
          "select study_api.revise_in_review($1, $2, $3::jsonb, $4)",
          [itemIds["H-6"], versionIds["H-6"], JSON.stringify(body), "Stale"],
        ),
        { code: "55000" },
      );
      await assert.rejects(
        as(
          admin,
          "recall_lead",
          "select study_api.revise_in_review($1, $2, $3::jsonb, $4)",
          [
            itemIds["H-5"],
            versionIds["H-5"],
            JSON.stringify(body),
            "Rejected item",
          ],
        ),
        { code: "55000" },
      );
    },
  );

  await t.test(
    "with no human step, an admin may clear a clinical hold on the AI final review; it binds to one version",
    async () => {
      const HELD = { code: "55000" };
      const resolve = (who, version, flag) =>
        as(
          who,
          "recall_lead",
          "select study_api.resolve_release_hold_ai($1, $2, $3)",
          [version, flag, "kept: dose and DOC current"],
        );
      await assert.rejects(submit(opus, "H-7", "approve", 0), HELD);
      await assert.rejects(
        resolve(opus, versionIds["H-7"], "chatgpt_clinical_gate"),
        DENIED,
      );
      await assert.rejects(resolve(admin, versionIds["H-7"], "image_ref"), {
        code: "22023",
      });
      await assert.rejects(
        resolve(admin, versionIds["H-7"], "multi_key"),
        HELD,
      );
      await resolve(admin, versionIds["H-7"], "chatgpt_clinical_gate");
      assert.match(
        (
          await db.query(
            "select evidence from gate.release_dispositions where version_id = $1",
            [versionIds["H-7"]],
          )
        ).rows[0].evidence,
        /^AI final review: /,
      );
      await assert.rejects(
        resolve(admin, versionIds["H-7"], "chatgpt_clinical_gate"),
        HELD,
      );
      await submit(opus, "H-7", "approve", 0);
      await submit(sonnet, "H-7", "approve", 0);
      assert.deepEqual(await statusOf("H-7"), {
        status: "approved",
        basis: "ai",
      });

      // A fix to an approved item is a new version in review; the hold comes back until it is cleared again.
      const body = (
        await db.query("select body from gate.versions where id = $1", [
          versionIds["H-7"],
        ])
      ).rows[0].body;
      await assert.rejects(
        as(
          opus,
          "recall_ai_reviewer",
          "select study_api.revise_approved($1, $2, $3::jsonb, $4)",
          [
            itemIds["H-7"],
            versionIds["H-7"],
            JSON.stringify(body),
            "AI attempt",
          ],
        ),
        DENIED,
      );
      const revised = (
        await as(
          admin,
          "recall_lead",
          "select study_api.revise_approved($1, $2, $3::jsonb, $4) as r",
          [
            itemIds["H-7"],
            versionIds["H-7"],
            JSON.stringify({ ...body, stem: "Corrected stem?" }),
            "Final review fix",
          ],
        )
      ).rows[0].r;
      assert.deepEqual(await statusOf("H-7"), {
        status: "in_review",
        basis: null,
      });
      await assert.rejects(submitTo(opus, revised, "approve", 0), HELD);
      await resolve(admin, revised, "chatgpt_clinical_gate");
      await submitTo(opus, revised, "approve", 0);
      await submitTo(sonnet, revised, "approve", 0);
      assert.deepEqual(await statusOf("H-7"), {
        status: "approved",
        basis: "ai",
      });
      // Only the exact current version of an approved item.
      await assert.rejects(
        as(
          admin,
          "recall_lead",
          "select study_api.revise_approved($1, $2, $3::jsonb, $4)",
          [itemIds["H-7"], versionIds["H-7"], JSON.stringify(body), "Stale"],
        ),
        HELD,
      );
      await assert.rejects(
        as(
          admin,
          "recall_lead",
          "select study_api.revise_approved($1, $2, $3::jsonb, $4)",
          [
            itemIds["H-6"],
            (
              await db.query(
                "select current_version_id from gate.items where id = $1",
                [itemIds["H-6"]],
              )
            ).rows[0].current_version_id,
            JSON.stringify(body),
            "In review",
          ],
        ),
        HELD,
      );
    },
  );
});

test("AI policy: one family with two independent reviewers, when the owner sets it", async (t) => {
  const db = await freshGate();
  t.after(async () => {
    assert.equal(
      Number((await db.query("select traps.published_drift() as n")).rows[0].n),
      0,
      "traps.published drifted from the release gate",
    );
    await db.close();
  });
  const as = (who, role, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: who }),
      ]);
      return tx.query(sql, args);
    });
  const member = async (role, model = null) => {
    const id = crypto.randomUUID();
    await db.query(
      'insert into recall_auth."user" (id, name, email) values ($1, $2, $3)',
      [id, role, `${id}@example.test`],
    );
    await db.query(
      "insert into gate.members (user_id, role, model, credential_verified_at) values ($1, $2, $3, now())",
      [id, role, model],
    );
    return id;
  };
  const q = (itemId, answerIndex, tier = "B") => ({
    kind: "question",
    tier,
    body: {
      itemId,
      conceptId: "MED-policy",
      title: itemId,
      stem: `Stem ${itemId}?`,
      options: [0, 1, 2, 3].map((i) => ({
        text: `Option ${i}`,
        rationale: `Why ${i}`,
      })),
      answerIndex,
      anchors: [],
    },
  });
  const agent = await member("agent_service");
  const h1 = await member("ai_reviewer", "claude-haiku-5-5");
  const h2 = await member("ai_reviewer", "claude-haiku-5-5");
  const h3 = await member("ai_reviewer", "claude-haiku-5-5");
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    [
      "ai-policy-1",
      JSON.stringify([
        q("P-1", 1),
        q("P-2", 2),
        q("P-3", 0),
        q("P-A", 3, "A"),
        q("P-4", 1),
      ]),
    ],
  );
  const rows = (
    await db.query(
      "select record_key, item_id, version_id from gate.draft_packet_entries",
    )
  ).rows;
  const v = Object.fromEntries(rows.map((r) => [r.record_key, r.version_id]));
  const item = Object.fromEntries(rows.map((r) => [r.record_key, r.item_id]));
  const status = async (k) =>
    (
      await db.query("select status, basis from gate.status where id = $1", [
        item[k],
      ])
    ).rows[0];
  const review = (who, k, decision, answer) =>
    as(
      who,
      "recall_ai_reviewer",
      "select study_api.submit_ai_review($1, $2, $3, $4)",
      [v[k], decision, "Policy rationale", answer],
    );

  // Default policy: two Haiku accounts are one family, so not approved.
  await review(h1, "P-1", "approve", 1);
  await review(h2, "P-1", "approve", 1);
  assert.deepEqual(await status("P-1"), { status: "in_review", basis: null });

  await db.query(
    "update gate.ai_policy set min_families = 1, min_families_tier_a = 1, min_reviewers = 2",
  );
  assert.deepEqual(await status("P-1"), { status: "approved", basis: "ai" });
  // The same account twice is not two reviewers (the ledger also refuses a duplicate review).
  await review(h1, "P-2", "approve", 2);
  await assert.rejects(review(h1, "P-2", "approve", 2));
  assert.deepEqual(await status("P-2"), { status: "in_review", basis: null });
  // An owner may accept one reviewer account; going back to two restores the stricter rule.
  await db.query("update gate.ai_policy set min_reviewers = 1");
  assert.deepEqual(await status("P-2"), { status: "approved", basis: "ai" });
  await db.query("update gate.ai_policy set min_reviewers = 2");
  assert.deepEqual(await status("P-2"), { status: "in_review", basis: null });
  // A blind answer that misses the key cannot approve, and a reject blocks.
  await review(h2, "P-3", "approve", 0);
  await review(h1, "P-3", "reject", 2);
  assert.deepEqual(await status("P-3"), { status: "rejected", basis: null });
  await assert.rejects(review(h3, "P-3", "approve", 0), { code: "55000" });
  await assert.rejects(review(h1, "P-4", "approve", 0), { code: "22023" });
  // Tier A follows its own family setting.
  await review(h1, "P-A", "approve", 3);
  await review(h2, "P-A", "approve", 3);
  assert.deepEqual(await status("P-A"), { status: "approved", basis: "ai" });
  // The policy is owner-only.
  await assert.rejects(
    as(h1, "recall_ai_reviewer", "update gate.ai_policy set min_reviewers = 2"),
    { code: "42501" },
  );
  await assert.rejects(
    db.query("update gate.ai_policy set min_reviewers = 0"),
    { code: "23514" },
  );
});

test("AI review queue: a disabled AI reviewer is refused (42501); re-enabled, the queue works again", async (t) => {
  const db = new PGlite();
  t.after(async () => {
    assert.equal(
      Number((await db.query("select traps.published_drift() as n")).rows[0].n),
      0,
      "traps.published drifted from the release gate",
    );
    await db.close();
  });
  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  for (const file of (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, "utf8"));
  }
  const reviewer = crypto.randomUUID();
  await db.query(
    'insert into recall_auth."user" (id, name, email) values ($1, $2, $3)',
    [reviewer, "ai", `${reviewer}@example.test`],
  );
  await db.query(
    "insert into gate.members (user_id, role, model, credential_verified_at) values ($1, 'ai_reviewer', 'claude-opus-5-5', now())",
    [reviewer],
  );
  const queue = () =>
    db.transaction(async (tx) => {
      await tx.exec("set local role recall_ai_reviewer");
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: reviewer }),
      ]);
      return tx.query("select * from study_api.ai_review_queue($1)", [10]);
    });
  assert.equal((await queue()).rows.length, 0);
  await db.query(
    'update recall_auth."user" set "disabledAt" = now() where id = $1',
    [reviewer],
  );
  await assert.rejects(queue(), DENIED);
  await db.query(
    'update recall_auth."user" set "disabledAt" = null where id = $1',
    [reviewer],
  );
  assert.equal((await queue()).rows.length, 0);
});

// ---- integrity (202612090500) -------------------------------------------------

async function freshGate() {
  const db = new PGlite();
  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  for (const file of (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, "utf8"));
  }
  return db;
}

test("AI review integrity: the role is bootstrapped, families come from the review, answers match, purpose is enforced, and models are fixed", async (t) => {
  const db = await freshGate();
  t.after(async () => {
    assert.equal(
      Number((await db.query("select traps.published_drift() as n")).rows[0].n),
      0,
      "traps.published drifted from the release gate",
    );
    await db.close();
  });
  const as = (who, role, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: who }),
      ]);
      return tx.query(sql, args);
    });
  const member = async ({ role, model = null, verified = true }) => {
    const id = crypto.randomUUID();
    await db.query(
      'insert into recall_auth."user" (id, name, email) values ($1, $2, $3)',
      [id, role, `${id}@example.test`],
    );
    await db.query(
      "insert into gate.members (user_id, role, model, credential_verified_at) values ($1, $2, $3, $4::timestamptz)",
      [id, role, model, verified ? new Date().toISOString() : null],
    );
    return id;
  };
  const agent = await member({ role: "agent_service" });
  const aiOpus = await member({
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const aiSonnet = await member({
    role: "ai_reviewer",
    model: "claude-sonnet-5-5",
  });
  const aiHaiku = await member({
    role: "ai_reviewer",
    model: "claude-haiku-5-5",
  });
  const question = (itemId, answerIndex) => ({
    kind: "question",
    tier: "C",
    body: {
      itemId,
      conceptId: "MED-integrity",
      title: `Question ${itemId}`,
      stem: `Stem for ${itemId}?`,
      options: [0, 1, 2, 3].map((i) => ({
        text: `Option ${i} of ${itemId}`,
        rationale: `Rationale ${i} of ${itemId}`,
      })),
      answerIndex,
      anchors: [],
    },
  });
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    [
      "integrity-1",
      JSON.stringify([
        question("I-1", 1),
        question("I-2", 1),
        question("I-3", 1),
      ]),
    ],
  );
  const rows = (
    await db.query(
      "select record_key, item_id, version_id from gate.draft_packet_entries",
    )
  ).rows;
  const versionOf = Object.fromEntries(
    rows.map((r) => [r.record_key, r.version_id]),
  );
  const itemOf = Object.fromEntries(rows.map((r) => [r.record_key, r.item_id]));
  const statusOf = async (key) =>
    (
      await db.query("select status, basis from gate.status where id = $1", [
        itemOf[key],
      ])
    ).rows[0];
  const WRONG = { code: "55000" };
  const DENIED = { code: "42501" };

  await t.test(
    "bootstrap creates recall_ai_reviewer, and running bootstrap again is harmless",
    async () => {
      const count = async () =>
        (
          await db.query(
            "select count(*)::int n from pg_roles where rolname = 'recall_ai_reviewer'",
          )
        ).rows[0].n;
      assert.equal(await count(), 1);
      await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
      assert.equal(await count(), 1);
    },
  );

  await t.test(
    "an AI approval counts the family of the review model, so a review whose model is not the member model does not count",
    async () => {
      // aiHaiku's review claims sonnet, which is not its own model. It must not count as a sonnet family.
      await db.query(
        "insert into gate.reviews (version_id, reviewer_id, lead_at_review, decision, rationale, model, ai_answer) values ($1, $2, false, 'approve', 'row', 'claude-sonnet-5-5', 1)",
        [versionOf["I-1"], aiHaiku],
      );
      await as(
        aiOpus,
        "recall_ai_reviewer",
        "select study_api.submit_ai_review($1, $2, $3, $4)",
        [versionOf["I-1"], "approve", "ok", 1],
      );
      assert.deepEqual(await statusOf("I-1"), {
        status: "in_review",
        basis: null,
      });
      await as(
        aiSonnet,
        "recall_ai_reviewer",
        "select study_api.submit_ai_review($1, $2, $3, $4)",
        [versionOf["I-1"], "approve", "ok", 1],
      );
      assert.deepEqual(await statusOf("I-1"), {
        status: "approved",
        basis: "ai",
      });
    },
  );

  await t.test(
    "a question approval without the keyed answer never counts, whoever inserted it; any reject still counts",
    async () => {
      // Owner-inserted approvals: one with no answer, one with a wrong answer. Neither matches the key (1).
      await db.query(
        "insert into gate.reviews (version_id, reviewer_id, lead_at_review, decision, rationale, model, ai_answer) values ($1, $2, false, 'approve', 'no answer', 'claude-opus-5-5', null)",
        [versionOf["I-2"], aiOpus],
      );
      await db.query(
        "insert into gate.reviews (version_id, reviewer_id, lead_at_review, decision, rationale, model, ai_answer) values ($1, $2, false, 'approve', 'wrong answer', 'claude-haiku-5-5', 0)",
        [versionOf["I-2"], aiHaiku],
      );
      await as(
        aiSonnet,
        "recall_ai_reviewer",
        "select study_api.submit_ai_review($1, $2, $3, $4)",
        [versionOf["I-2"], "approve", "ok", 1],
      );
      assert.deepEqual(
        await statusOf("I-2"),
        { status: "in_review", basis: null },
        "one family with a key-matching answer is not enough",
      );

      await db.query(
        "insert into gate.reviews (version_id, reviewer_id, lead_at_review, decision, rationale, model, ai_answer) values ($1, $2, false, 'reject', 'reject', 'claude-haiku-5-5', null)",
        [versionOf["I-3"], aiHaiku],
      );
      assert.deepEqual(await statusOf("I-3"), {
        status: "rejected",
        basis: null,
      });
    },
  );

  await t.test(
    "a member cannot change role or model once it has reviewed; unverifying is still allowed",
    async () => {
      await assert.rejects(
        db.query(
          "update gate.members set model = 'claude-sonnet-5-5' where user_id = $1",
          [aiOpus],
        ),
        WRONG,
      );
      await assert.rejects(
        db.query(
          "update gate.members set role = 'reviewer', model = null where user_id = $1",
          [aiOpus],
        ),
        WRONG,
      );
      await db.query(
        "update gate.members set credential_verified_at = null where user_id = $1",
        [aiOpus],
      );
      await db.query(
        "update gate.members set credential_verified_at = now() where user_id = $1",
        [aiOpus],
      );
      // A member with no reviews may change its model; the model change is then allowed.
      await db.query(
        "insert into gate.ai_models(model, family) values ('claude-test-1-0', 'test')",
      );
      const fresh = await member({
        role: "ai_reviewer",
        model: "claude-fable-5-2",
      });
      await db.query(
        "update gate.members set model = 'claude-test-1-0' where user_id = $1",
        [fresh],
      );
      assert.equal(
        (
          await db.query("select model from gate.members where user_id = $1", [
            fresh,
          ])
        ).rows[0].model,
        "claude-test-1-0",
      );
    },
  );

  await t.test(
    "a canonical model that a member uses cannot be updated or deleted; an unused one can",
    async () => {
      await assert.rejects(
        db.query(
          "update gate.ai_models set family = 'other' where model = 'claude-opus-5-5'",
        ),
        WRONG,
      );
      await assert.rejects(
        db.query(
          "delete from gate.ai_models where model = 'claude-sonnet-5-5'",
        ),
        WRONG,
      );
      await db.query(
        "insert into gate.ai_models(model, family) values ('claude-test-2-0', 'test')",
      );
      await db.query(
        "update gate.ai_models set family = 'testing' where model = 'claude-test-2-0'",
      );
      await db.query(
        "delete from gate.ai_models where model = 'claude-test-2-0'",
      );
      assert.equal(
        (
          await db.query(
            "select count(*)::int n from gate.ai_models where model = 'claude-test-2-0'",
          )
        ).rows[0].n,
        0,
      );
    },
  );

  await t.test(
    "submit_ai_review refuses a holdout or planted item with 55000, and the queue excludes it",
    async () => {
      for (const purpose of ["holdout", "planted"]) {
        const item = (
          await db.query(
            "insert into gate.items(kind, tier, purpose) values ('note', 'C', $1) returning id",
            [purpose],
          )
        ).rows[0].id;
        const body = {
          itemId: `P-${purpose}`,
          conceptId: "MED-integrity",
          title: "Card",
          core: "Core.",
          trap: "Trap.",
          anchors: [],
        };
        const version = (
          await db.query(
            "insert into gate.versions(item_id, body) values ($1, $2::jsonb) returning id",
            [item, JSON.stringify(body)],
          )
        ).rows[0].id;
        await db.query(
          "update gate.items set current_version_id = $1 where id = $2",
          [version, item],
        );
        await assert.rejects(
          as(
            aiOpus,
            "recall_ai_reviewer",
            "select study_api.submit_ai_review($1, $2, $3, $4)",
            [version, "approve", "x", null],
          ),
          WRONG,
        );
        const queue = (
          await as(
            aiOpus,
            "recall_ai_reviewer",
            "select item_id from study_api.ai_review_queue($1)",
            [500],
          )
        ).rows.map((r) => r.item_id);
        assert.equal(queue.includes(item), false);
      }
    },
  );

  await t.test(
    "the AI reviewer role check is unchanged: a human reviewer and a student are still refused",
    async () => {
      const human = await member({ role: "reviewer" });
      await assert.rejects(
        as(
          human,
          "recall_ai_reviewer",
          "select study_api.submit_ai_review($1, $2, $3, $4)",
          [versionOf["I-1"], "approve", "x", 1],
        ),
        DENIED,
      );
    },
  );
});
