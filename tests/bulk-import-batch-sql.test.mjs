import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";

const DENIED = { code: "42501" };
const INVALID = { code: "22023" };

const CONCEPTS = [
  // Ranking test concepts: exact title (0), exact alias (1), prefix (2), substring (3)
  {
    conceptId: "MED-alpha-exact",
    subject: "Medicine",
    title: "Alpha",
    aliases: [],
  },
  {
    conceptId: "MED-alpha-alias",
    subject: "Medicine",
    title: "Zebra syndrome",
    aliases: ["alpha", "zebra"],
  },
  {
    conceptId: "MED-alpha-prefix",
    subject: "Medicine",
    title: "Alpha blockade",
    aliases: [],
  },
  {
    conceptId: "MED-alpha-sub",
    subject: "Medicine",
    title: "Beta and alpha receptors",
    aliases: [],
  },
  // Extra concepts matching "cardio" to test top-8 limit (10 released + 1 unreleased)
  ...Array.from({ length: 10 }, (_, i) => ({
    conceptId: `MED-cardio-${String(i + 1).padStart(2, "0")}`,
    subject: "Medicine",
    title: `Cardio topic ${String(i + 1).padStart(2, "0")}`,
    aliases: [`cardio alias ${i + 1}`],
  })),
  {
    conceptId: "MED-cardio-unreleased",
    subject: "Medicine",
    title: "Cardio unreleased draft",
    aliases: ["cardio draft"],
  },
  {
    conceptId: "SUR-whipple",
    subject: "Surgery",
    title: "Whipple triad",
    aliases: ["insulinoma"],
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

const RELEASED_CONCEPTS = CONCEPTS.filter(
  (c) => c.conceptId !== "MED-cardio-unreleased",
);
const ENTRIES = RELEASED_CONCEPTS.map((c) =>
  mkQ(`Q-${c.conceptId}`, c.conceptId),
);

test("bulk import batch SQL RPCs: released_concept_labels_batch and add_entries_batch", async (t) => {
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
  const studentCap = await newId("student");

  await as(agent, "recall_agent", "select traps.upsert_concepts($1::jsonb)", [
    JSON.stringify(CONCEPTS),
  ]);
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    ["bulk-batch-fixture", JSON.stringify(ENTRIES)],
  );
  const draftEntries = (
    await db.query("select version_id from gate.draft_packet_entries")
  ).rows;
  const versions = draftEntries.map((r) => r.version_id);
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

  await t.test(
    "traps.released_concept_labels_batch matches traps.released_concept_labels exactly across ranking, top-8 cap, aliases, and misses",
    async () => {
      const queries = [
        "  ALPHA  ",
        "cardio",
        "insulinoma",
        "cardio unreleased",
        "nonexistent zebra query",
        "alpha", // duplicate query in same batch
      ];

      const singleResults = [];
      for (const q of queries) {
        singleResults.push(
          await call(studentA, "traps.released_concept_labels($1)", [q]),
        );
      }
      const batchResults = await call(
        studentA,
        "traps.released_concept_labels_batch($1::text[])",
        [queries],
      );

      assert.deepEqual(batchResults, singleResults);
      // Verify ranking order for 'alpha': exact title (0), exact alias (1), prefix (2), substring (3)
      assert.deepEqual(
        batchResults[0].map((c) => c.id),
        [
          "MED-alpha-exact",
          "MED-alpha-alias",
          "MED-alpha-prefix",
          "MED-alpha-sub",
        ],
      );
      // Verify top-8 cap for 'cardio' and exclusion of unreleased concept
      assert.equal(batchResults[1].length, 8);
      assert.ok(batchResults[1].every((c) => c.id !== "MED-cardio-unreleased"));
      // Verify alias match
      assert.deepEqual(batchResults[2], [
        { id: "SUR-whipple", t: "Whipple triad", s: "Surgery", a: [] },
      ]);
      // Verify unreleased and miss return empty arrays
      assert.deepEqual(batchResults[3], []);
      assert.deepEqual(batchResults[4], []);
      assert.deepEqual(batchResults[5], batchResults[0]);
    },
  );

  await t.test(
    "traps.released_concept_labels_batch enforces role, bounds (1..60), query length (2..80), and execute permissions",
    async () => {
      await assert.rejects(
        call(rev1, "traps.released_concept_labels_batch($1::text[])", [
          ["alpha"],
        ]),
        DENIED,
      );
      await assert.rejects(
        call(studentA, "traps.released_concept_labels_batch($1::text[])", [
          null,
        ]),
        INVALID,
      );
      await assert.rejects(
        call(studentA, "traps.released_concept_labels_batch($1::text[])", [[]]),
        INVALID,
      );
      await assert.rejects(
        call(studentA, "traps.released_concept_labels_batch($1::text[])", [
          Array.from({ length: 61 }, (_, i) => `q-${i}`),
        ]),
        INVALID,
      );
      await assert.rejects(
        call(studentA, "traps.released_concept_labels_batch($1::text[])", [
          ["alpha", "a"],
        ]),
        INVALID,
      );
      await assert.rejects(
        call(studentA, "traps.released_concept_labels_batch($1::text[])", [
          ["alpha", "x".repeat(81)],
        ]),
        INVALID,
      );
      await assert.rejects(
        call(studentA, "traps.released_concept_labels_batch($1::text[])", [
          ["alpha", null],
        ]),
        INVALID,
      );
      // Permission checks: anon and authenticated cannot execute
      await assert.rejects(
        call(
          studentA,
          "traps.released_concept_labels_batch($1::text[])",
          [["alpha"]],
          "anon",
        ),
        DENIED,
      );
      await assert.rejects(
        call(
          studentA,
          "traps.released_concept_labels_batch($1::text[])",
          [["alpha"]],
          "authenticated",
        ),
        DENIED,
      );
    },
  );

  await t.test(
    "traps.add_entries_batch matches serial traps.add_entry state, upserts student_concepts, and replays requestKey idempotently",
    async () => {
      const gtSerial = await call(
        studentA,
        "traps.log_gt($1,$2,$3::date,$4::date,$5,$6,$7::uuid)",
        [
          "Marrow",
          "GT Serial",
          "2026-12-01",
          null,
          200,
          5,
          crypto.randomUUID(),
        ],
      );
      const gtBatch = await call(
        studentB,
        "traps.log_gt($1,$2,$3::date,$4::date,$5,$6,$7::uuid)",
        ["Marrow", "GT Batch", "2026-12-01", null, 200, 5, crypto.randomUUID()],
      );

      // Pre-seed cleared concept on both students to confirm cleared_at is reset to null
      for (const st of [studentA, studentB]) {
        await db.query(
          "insert into traps.student_concepts (student_id, concept_id, times_logged, cleared_at) values ($1, $2, 1, now())",
          [st, "MED-alpha-exact"],
        );
      }

      const plan = [
        {
          conceptId: "MED-alpha-exact",
          notListedSubject: null,
          questionNo: "12",
          keyDisputed: false,
        },
        {
          conceptId: "MED-alpha-exact",
          notListedSubject: null,
          questionNo: "13",
          keyDisputed: true,
        },
        {
          conceptId: "SUR-whipple",
          notListedSubject: null,
          questionNo: null,
          keyDisputed: false,
        },
        {
          conceptId: null,
          notListedSubject: "Obstetrics & Gynaecology",
          questionNo: "Q88",
          keyDisputed: true,
        },
      ];

      for (const row of plan) {
        await call(studentA, "traps.add_entry($1::uuid,$2,$3,$4,$5,$6::uuid)", [
          gtSerial,
          row.conceptId,
          row.notListedSubject,
          row.questionNo,
          row.keyDisputed,
          crypto.randomUUID(),
        ]);
      }

      const batchPayload = plan.map((row) => ({
        ...row,
        requestKey: crypto.randomUUID(),
      }));
      const batchResults = await call(
        studentB,
        "traps.add_entries_batch($1::uuid,$2::jsonb)",
        [gtBatch, JSON.stringify(batchPayload)],
      );

      assert.equal(batchResults.length, plan.length);
      for (let i = 0; i < plan.length; i++) {
        assert.equal(batchResults[i].ok, true);
        assert.equal(batchResults[i].requestKey, batchPayload[i].requestKey);
        assert.match(batchResults[i].id, /^[a-f\d-]{36}$/i);
      }

      const normEntries = async (gtId) =>
        (
          await db.query(
            `select concept_id, not_listed_subject, question_no, key_disputed
         from traps.entries where gt_id = $1
         order by concept_id nulls last, not_listed_subject nulls last, question_no nulls last, key_disputed`,
            [gtId],
          )
        ).rows;
      assert.deepEqual(await normEntries(gtBatch), await normEntries(gtSerial));

      const normConcepts = async (st) =>
        (
          await db.query(
            `select concept_id, times_logged, (cleared_at is null) as is_open
         from traps.student_concepts where student_id = $1 order by concept_id`,
            [st],
          )
        ).rows;
      const batchConcepts = await normConcepts(studentB);
      assert.deepEqual(batchConcepts, await normConcepts(studentA));
      assert.deepEqual(
        batchConcepts.find((c) => c.concept_id === "MED-alpha-exact"),
        {
          concept_id: "MED-alpha-exact",
          times_logged: 3,
          is_open: true,
        },
      );

      // Replay exact same batch with same requestKeys -> idempotent
      const replayResults = await call(
        studentB,
        "traps.add_entries_batch($1::uuid,$2::jsonb)",
        [gtBatch, JSON.stringify(batchPayload)],
      );
      assert.deepEqual(replayResults, batchResults);
      assert.deepEqual(await normEntries(gtBatch), await normEntries(gtSerial));
      assert.deepEqual(
        await normConcepts(studentB),
        await normConcepts(studentA),
      );
    },
  );

  await t.test(
    "traps.add_entries_batch isolates per-row 22023 and 55000 errors in subtransactions and enforces 60-entry GT cap",
    async () => {
      const gtId = await call(
        studentCap,
        "traps.log_gt($1,$2,$3::date,$4::date,$5,$6,$7::uuid)",
        ["Marrow", "GT Cap", "2026-12-01", null, 200, 0, crypto.randomUUID()],
      );

      // Seed 58 entries in one batch
      const initial58 = Array.from({ length: 58 }, (_, i) => ({
        conceptId: "MED-alpha-exact",
        notListedSubject: null,
        questionNo: String(i + 1),
        keyDisputed: false,
        requestKey: crypto.randomUUID(),
      }));
      const res58 = await call(
        studentCap,
        "traps.add_entries_batch($1::uuid,$2::jsonb)",
        [gtId, JSON.stringify(initial58)],
      );
      assert.equal(res58.length, 58);
      assert.ok(res58.every((r) => r.ok === true));

      // Now submit a mixed batch:
      // 0: valid (59th)
      // 1: invalid subject (22023) -> isolated
      // 2: both conceptId and notListedSubject (22023) -> isolated
      // 3: unknown concept (22023) -> isolated
      // 4: questionNo > 12 chars (22023) -> isolated
      // 5: valid (60th)
      // 6: valid shape but hits 60-entry GT cap (55000) -> isolated
      // 7: replay of initial58[0] requestKey -> still succeeds idempotently even at cap!
      const k0 = crypto.randomUUID();
      const k1 = crypto.randomUUID();
      const k2 = crypto.randomUUID();
      const k3 = crypto.randomUUID();
      const k4 = crypto.randomUUID();
      const k5 = crypto.randomUUID();
      const k6 = crypto.randomUUID();
      const mixed = [
        {
          conceptId: "SUR-whipple",
          notListedSubject: null,
          questionNo: "59",
          keyDisputed: false,
          requestKey: k0,
        },
        {
          conceptId: null,
          notListedSubject: "FakeSubject",
          questionNo: null,
          keyDisputed: false,
          requestKey: k1,
        },
        {
          conceptId: "SUR-whipple",
          notListedSubject: "Surgery",
          questionNo: null,
          keyDisputed: false,
          requestKey: k2,
        },
        {
          conceptId: "MED-does-not-exist",
          notListedSubject: null,
          questionNo: null,
          keyDisputed: false,
          requestKey: k3,
        },
        {
          conceptId: "SUR-whipple",
          notListedSubject: null,
          questionNo: "1234567890123",
          keyDisputed: false,
          requestKey: k4,
        },
        {
          conceptId: null,
          notListedSubject: "Medicine",
          questionNo: "60",
          keyDisputed: false,
          requestKey: k5,
        },
        {
          conceptId: "SUR-whipple",
          notListedSubject: null,
          questionNo: "61",
          keyDisputed: false,
          requestKey: k6,
        },
        {
          conceptId: "MED-alpha-exact",
          notListedSubject: null,
          questionNo: "1",
          keyDisputed: false,
          requestKey: initial58[0].requestKey,
        },
      ];

      const mixedRes = await call(
        studentCap,
        "traps.add_entries_batch($1::uuid,$2::jsonb)",
        [gtId, JSON.stringify(mixed)],
      );

      assert.equal(mixedRes.length, 8);
      assert.equal(mixedRes[0].ok, true);
      assert.equal(mixedRes[1].ok, false);
      assert.equal(mixedRes[1].error, "unknown subject");
      assert.equal(mixedRes[2].ok, false);
      assert.equal(
        mixedRes[2].error,
        "give exactly one of concept or not-listed subject",
      );
      assert.equal(mixedRes[3].ok, false);
      assert.equal(mixedRes[3].error, "unknown concept");
      assert.equal(mixedRes[4].ok, false);
      assert.equal(mixedRes[4].error, "invalid question number");
      assert.equal(mixedRes[5].ok, true);
      assert.equal(mixedRes[6].ok, false);
      assert.equal(mixedRes[6].error, "too many entries for this GT");
      assert.equal(mixedRes[7].ok, true);
      assert.equal(mixedRes[7].id, res58[0].id);

      const total = Number(
        (
          await db.query(
            "select count(*) from traps.entries where gt_id = $1",
            [gtId],
          )
        ).rows[0].count,
      );
      assert.equal(total, 60);
    },
  );

  await t.test(
    "traps.add_entries_batch enforces role, GT ownership, batch bounds, duplicate requestKey rejection, and permissions",
    async () => {
      const gtA = await call(
        studentA,
        "traps.log_gt($1,$2,$3::date,$4::date,$5,$6,$7::uuid)",
        [
          "Marrow",
          "GT Owner Test",
          "2026-12-01",
          null,
          100,
          0,
          crypto.randomUUID(),
        ],
      );

      const oneValid = [
        {
          conceptId: "MED-alpha-exact",
          notListedSubject: null,
          questionNo: "1",
          keyDisputed: false,
          requestKey: crypto.randomUUID(),
        },
      ];

      // Non-student -> 42501
      await assert.rejects(
        call(rev1, "traps.add_entries_batch($1::uuid,$2::jsonb)", [
          gtA,
          JSON.stringify(oneValid),
        ]),
        DENIED,
      );
      // Another student's GT -> 42501
      await assert.rejects(
        call(studentB, "traps.add_entries_batch($1::uuid,$2::jsonb)", [
          gtA,
          JSON.stringify(oneValid),
        ]),
        DENIED,
      );
      // Empty and > 60 -> 22023
      await assert.rejects(
        call(studentA, "traps.add_entries_batch($1::uuid,$2::jsonb)", [
          gtA,
          "[]",
        ]),
        INVALID,
      );
      const over60 = Array.from({ length: 61 }, () => ({
        conceptId: "MED-alpha-exact",
        notListedSubject: null,
        questionNo: null,
        keyDisputed: false,
        requestKey: crypto.randomUUID(),
      }));
      await assert.rejects(
        call(studentA, "traps.add_entries_batch($1::uuid,$2::jsonb)", [
          gtA,
          JSON.stringify(over60),
        ]),
        INVALID,
      );

      // Duplicate requestKey inside batch -> 22023 and 0 rows inserted
      const dupKey = crypto.randomUUID();
      await assert.rejects(
        call(studentA, "traps.add_entries_batch($1::uuid,$2::jsonb)", [
          gtA,
          JSON.stringify([
            {
              conceptId: "MED-alpha-exact",
              notListedSubject: null,
              questionNo: "1",
              keyDisputed: false,
              requestKey: dupKey,
            },
            {
              conceptId: "SUR-whipple",
              notListedSubject: null,
              questionNo: "2",
              keyDisputed: false,
              requestKey: dupKey,
            },
          ]),
        ]),
        INVALID,
      );
      const countAfterDup = Number(
        (
          await db.query(
            "select count(*) from traps.entries where gt_id = $1",
            [gtA],
          )
        ).rows[0].count,
      );
      assert.equal(countAfterDup, 0);

      // Permission checks: anon and authenticated cannot execute
      await assert.rejects(
        call(
          studentA,
          "traps.add_entries_batch($1::uuid,$2::jsonb)",
          [gtA, JSON.stringify(oneValid)],
          "anon",
        ),
        DENIED,
      );
      await assert.rejects(
        call(
          studentA,
          "traps.add_entries_batch($1::uuid,$2::jsonb)",
          [gtA, JSON.stringify(oneValid)],
          "authenticated",
        ),
        DENIED,
      );
    },
  );
});
