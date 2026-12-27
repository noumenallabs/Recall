import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";

const DENIED = { code: "42501" };
const INVALID = { code: "22023" };

const CONCEPTS = [
  {
    conceptId: "MED-bat-1",
    subject: "Medicine",
    title: "Medicine Batch 1",
    aliases: [],
  },
  {
    conceptId: "SUR-bat-1",
    subject: "Surgery",
    title: "Surgery Batch 1",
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
    stem: `Clinical vignette for ${itemId}. What is the most appropriate next step in management?`,
    options: [0, 1, 2, 3].map((i) => ({
      text: `Option ${i} for ${itemId} with clinical detail`,
      rationale: `Detailed rationale for option ${i} explaining why it is ${i === 1 ? "correct" : "incorrect"}.`,
    })),
    answerIndex: 1,
    anchors: [
      { label: "Harrison Ch. 1", url: "https://example.org/harrison-ch1" },
    ],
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
  ...[1, 2, 3, 4].map((n) => mkQ(`MED-bat-1-q${n}`, "MED-bat-1")),
  ...[1, 2].map((n) => mkQ(`SUR-bat-1-q${n}`, "SUR-bat-1")),
];

test("traps.answer_batch SQL parity, subtransaction isolation, idempotency, guards, and lightweight summaries", async (t) => {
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
  const studentSerial = await newId("student");
  const studentBatch = await newId("student");
  const studentMixed = await newId("student");
  const studentLimit = await newId("student");

  await as(agent, "recall_agent", "select traps.upsert_concepts($1::jsonb)", [
    JSON.stringify(CONCEPTS),
  ]);
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    ["batch-fixture", JSON.stringify(ENTRIES)],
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
      "select item_id, version_id, concept_id from traps.published where kind = 'question' order by concept_id, item_id",
    )
  ).rows;
  assert.equal(qRows.length, 6);
  const medQs = qRows.filter((r) => r.concept_id === "MED-bat-1");
  const surQs = qRows.filter((r) => r.concept_id === "SUR-bat-1");

  await t.test(
    "traps.answer_batch produces identical attempts, item_schedule, student_concepts, and last_attempt_undo state as serial traps.answer",
    async () => {
      // Seed identical GT entry + 8-day-old sure-correct attempt on medQs[0] for both students so medQs[1] triggers concept clearance
      for (const st of [studentSerial, studentBatch]) {
        const gtId = await call(
          st,
          "traps.log_gt($1,$2,$3::date,$4::date,$5,$6,$7::uuid)",
          ["Marrow", "GT-1", "2026-12-01", null, 200, 5, crypto.randomUUID()],
        );
        await call(st, "traps.add_entry($1::uuid,$2,$3,$4,$5,$6::uuid)", [
          gtId,
          "MED-bat-1",
          null,
          "12",
          false,
          crypto.randomUUID(),
        ]);
        await call(
          st,
          "traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)",
          [
            medQs[0].item_id,
            medQs[0].version_id,
            [1],
            "sure",
            "practice",
            crypto.randomUUID(),
          ],
        );
        await db.query(
          "update traps.attempts set created_at = clock_timestamp() - interval '8 days' where student_id = $1 and item_id = $2",
          [st, medQs[0].item_id],
        );
        await db.query(
          "update traps.entries set created_at = clock_timestamp() - interval '10 days' where student_id = $1",
          [st],
        );
      }

      const plan = [
        {
          itemId: medQs[1].item_id,
          versionId: medQs[1].version_id,
          selectedIndices: [1],
          confidence: "sure",
          mode: "daily",
        },
        {
          itemId: medQs[2].item_id,
          versionId: medQs[2].version_id,
          selectedIndices: [0],
          confidence: "unsure",
          mode: "daily",
        },
        {
          itemId: medQs[3].item_id,
          versionId: medQs[3].version_id,
          selectedIndices: [1],
          confidence: "guess",
          mode: "practice",
        },
        {
          itemId: surQs[0].item_id,
          versionId: surQs[0].version_id,
          selectedIndices: [2],
          confidence: null,
          mode: "hunt",
        },
        {
          itemId: surQs[1].item_id,
          versionId: surQs[1].version_id,
          selectedIndices: [1],
          confidence: "sure",
          mode: "daily",
        },
      ];

      const serialResults = [];
      for (const step of plan) {
        const r = await call(
          studentSerial,
          "traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)",
          [
            step.itemId,
            step.versionId,
            step.selectedIndices,
            step.confidence,
            step.mode,
            crypto.randomUUID(),
          ],
        );
        serialResults.push(r);
      }

      const batchPayload = plan.map((step) => ({
        ...step,
        requestKey: crypto.randomUUID(),
      }));
      const batchResults = await call(
        studentBatch,
        "traps.answer_batch($1::jsonb)",
        [JSON.stringify(batchPayload)],
      );

      assert.equal(batchResults.length, plan.length);
      for (let i = 0; i < plan.length; i++) {
        assert.equal(batchResults[i].ok, true);
        assert.equal(batchResults[i].requestKey, batchPayload[i].requestKey);
        assert.equal(batchResults[i].correct, serialResults[i].correct);
        assert.equal(batchResults[i].dueOn, serialResults[i].dueOn);
        // Lightweight summary omits heavy fields
        assert.equal("options" in batchResults[i], false);
        assert.equal("sources" in batchResults[i], false);
        assert.equal("optionShares" in batchResults[i], false);
        assert.equal("findings" in batchResults[i], false);
      }

      // Compare traps.attempts
      const normAttempts = async (st) =>
        (
          await db.query(
            `select concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_due_on, result_cleared
         from traps.attempts where student_id = $1 order by id`,
            [st],
          )
        ).rows;
      assert.deepEqual(
        await normAttempts(studentBatch),
        await normAttempts(studentSerial),
      );

      // Compare traps.item_schedule
      const normSchedule = async (st) =>
        (
          await db.query(
            `select item_id, concept_id, interval_days, due_on, reps, lapses
         from traps.item_schedule where student_id = $1 order by item_id`,
            [st],
          )
        ).rows;
      assert.deepEqual(
        await normSchedule(studentBatch),
        await normSchedule(studentSerial),
      );

      // Compare traps.student_concepts (clearance state)
      const normConcepts = async (st) =>
        (
          await db.query(
            `select concept_id, times_logged, (cleared_at is not null) as is_cleared
         from traps.student_concepts where student_id = $1 order by concept_id`,
            [st],
          )
        ).rows;
      const batchConcepts = await normConcepts(studentBatch);
      const serialConcepts = await normConcepts(studentSerial);
      assert.deepEqual(batchConcepts, serialConcepts);
      assert.equal(
        batchConcepts.find((c) => c.concept_id === "MED-bat-1")?.is_cleared,
        true,
      );

      // Compare traps.last_attempt_undo
      const normUndo = async (st) =>
        (
          await db.query(
            `select item_id, concept_id, mode, had_schedule, prev_interval_days, prev_due_on, prev_reps, prev_lapses, cleared_by_attempt
         from traps.last_attempt_undo where student_id = $1`,
            [st],
          )
        ).rows;
      assert.deepEqual(
        await normUndo(studentBatch),
        await normUndo(studentSerial),
      );

      // Replay the exact same batch with the same requestKeys -> idempotent, no duplicate attempts
      const replayResults = await call(
        studentBatch,
        "traps.answer_batch($1::jsonb)",
        [JSON.stringify(batchPayload)],
      );
      assert.deepEqual(replayResults, batchResults);
      assert.deepEqual(
        await normAttempts(studentBatch),
        await normAttempts(studentSerial),
      );
    },
  );

  await t.test(
    "isolates 55000 errors (versionChanged, item not available, answer already saved) in per-item subtransactions",
    async () => {
      const k1 = crypto.randomUUID();
      const k2 = crypto.randomUUID();
      const k3 = crypto.randomUUID();
      const k4 = crypto.randomUUID();
      const k5 = crypto.randomUUID();

      const res = await call(studentMixed, "traps.answer_batch($1::jsonb)", [
        JSON.stringify([
          // 1. Valid daily answer
          {
            itemId: medQs[0].item_id,
            versionId: medQs[0].version_id,
            selectedIndices: [1],
            confidence: "sure",
            mode: "daily",
            requestKey: k1,
          },
          // 2. Stale versionId -> question version changed
          {
            itemId: medQs[1].item_id,
            versionId: crypto.randomUUID(),
            selectedIndices: [1],
            confidence: "sure",
            mode: "daily",
            requestKey: k2,
          },
          // 3. Unknown itemId -> item not available
          {
            itemId: crypto.randomUUID(),
            versionId: crypto.randomUUID(),
            selectedIndices: [0],
            confidence: "guess",
            mode: "daily",
            requestKey: k3,
          },
          // 4. Conflicting daily answer for medQs[0] with different choice -> answer already saved
          {
            itemId: medQs[0].item_id,
            versionId: medQs[0].version_id,
            selectedIndices: [0],
            confidence: "guess",
            mode: "daily",
            requestKey: k4,
          },
          // 5. Valid answer after failures -> must still commit
          {
            itemId: medQs[2].item_id,
            versionId: medQs[2].version_id,
            selectedIndices: [0],
            confidence: "unsure",
            mode: "daily",
            requestKey: k5,
          },
        ]),
      ]);

      assert.equal(res.length, 5);
      assert.equal(res[0].ok, true);
      assert.equal(res[0].correct, true);
      assert.equal(res[1].ok, false);
      assert.equal(res[1].versionChanged, true);
      assert.equal(res[1].skippable, true);
      assert.equal(res[2].ok, false);
      assert.equal(res[2].versionChanged, false);
      assert.equal(res[2].skippable, true);
      assert.equal(res[3].ok, false);
      assert.equal(res[3].skippable, true);
      assert.equal(res[3].error, "answer already saved");
      assert.equal(res[4].ok, true);
      assert.equal(res[4].correct, false);

      const saved = (
        await db.query(
          "select item_id from traps.attempts where student_id = $1 order by id",
          [studentMixed],
        )
      ).rows;
      assert.deepEqual(
        saved.map((r) => r.item_id),
        [medQs[0].item_id, medQs[2].item_id],
      );
    },
  );

  await t.test(
    "rejects non-students (42501), malformed/oversized batches, and duplicate requestKey conflicts (22023) before mutating rows",
    async () => {
      await assert.rejects(
        call(rev1, "traps.answer_batch($1::jsonb)", [
          JSON.stringify([
            {
              itemId: medQs[0].item_id,
              versionId: medQs[0].version_id,
              selectedIndices: [1],
              confidence: "sure",
              mode: "daily",
              requestKey: crypto.randomUUID(),
            },
          ]),
        ]),
        DENIED,
      );

      // Empty array and > 100 items
      await assert.rejects(
        call(studentMixed, "traps.answer_batch($1::jsonb)", ["[]"]),
        INVALID,
      );
      const over100 = Array.from({ length: 101 }, () => ({
        itemId: medQs[0].item_id,
        versionId: medQs[0].version_id,
        selectedIndices: [1],
        confidence: "sure",
        mode: "practice",
        requestKey: crypto.randomUUID(),
      }));
      await assert.rejects(
        call(studentMixed, "traps.answer_batch($1::jsonb)", [
          JSON.stringify(over100),
        ]),
        INVALID,
      );

      // Duplicate requestKey inside a batch must fail with 22023 and mutate 0 rows
      const beforeCount = Number(
        (
          await db.query(
            "select count(*) from traps.attempts where student_id = $1",
            [studentMixed],
          )
        ).rows[0].count,
      );
      const dupKey = crypto.randomUUID();
      await assert.rejects(
        call(studentMixed, "traps.answer_batch($1::jsonb)", [
          JSON.stringify([
            {
              itemId: surQs[0].item_id,
              versionId: surQs[0].version_id,
              selectedIndices: [1],
              confidence: "sure",
              mode: "practice",
              requestKey: dupKey,
            },
            {
              itemId: surQs[1].item_id,
              versionId: surQs[1].version_id,
              selectedIndices: [1],
              confidence: "sure",
              mode: "practice",
              requestKey: dupKey,
            },
          ]),
        ]),
        INVALID,
      );
      const afterCount = Number(
        (
          await db.query(
            "select count(*) from traps.attempts where student_id = $1",
            [studentMixed],
          )
        ).rows[0].count,
      );
      assert.equal(afterCount, beforeCount);

      // Internal helper cannot be called directly by recall_web
      await assert.rejects(
        call(
          studentMixed,
          "traps._grade_answer($1::uuid,$2::uuid,$3::uuid,$4::int[],$5,$6,$7::uuid,null::int)",
          [
            studentMixed,
            medQs[0].item_id,
            medQs[0].version_id,
            [1],
            "sure",
            "practice",
            crypto.randomUUID(),
          ],
        ),
        DENIED,
      );
    },
  );

  await t.test(
    "stops immediately on too many attempts today while committing earlier valid items in the batch",
    async () => {
      // Seed 2999 recent attempts for studentLimit
      await db.query(
        `insert into traps.attempts (student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_cleared)
       select $1, $2, $3, $4, 1, array[1], true, 'sure', 'practice', false
       from generate_series(1, 2999)`,
        [
          studentLimit,
          medQs[0].concept_id,
          medQs[0].item_id,
          medQs[0].version_id,
        ],
      );

      const k1 = crypto.randomUUID();
      const k2 = crypto.randomUUID();
      const k3 = crypto.randomUUID();
      const res = await call(studentLimit, "traps.answer_batch($1::jsonb)", [
        JSON.stringify([
          {
            itemId: medQs[1].item_id,
            versionId: medQs[1].version_id,
            selectedIndices: [1],
            confidence: "sure",
            mode: "practice",
            requestKey: k1,
          },
          {
            itemId: medQs[2].item_id,
            versionId: medQs[2].version_id,
            selectedIndices: [1],
            confidence: "sure",
            mode: "practice",
            requestKey: k2,
          },
          {
            itemId: medQs[3].item_id,
            versionId: medQs[3].version_id,
            selectedIndices: [1],
            confidence: "sure",
            mode: "practice",
            requestKey: k3,
          },
        ]),
      ]);

      assert.equal(
        res.length,
        2,
        "should stop after hitting 3000-attempt limit and skip item 3",
      );
      assert.equal(res[0].ok, true);
      assert.equal(res[0].requestKey, k1);
      assert.equal(res[1].ok, false);
      assert.equal(res[1].requestKey, k2);
      assert.equal(res[1].stop, true);
      assert.equal(res[1].error, "too many attempts today");

      const total = Number(
        (
          await db.query(
            "select count(*) from traps.attempts where student_id = $1",
            [studentLimit],
          )
        ).rows[0].count,
      );
      assert.equal(total, 3000);
    },
  );
});
