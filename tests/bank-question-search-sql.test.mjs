import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";

const DENIED = { code: "42501" };
const INVALID = { code: "22023" };

const CONCEPTS = [
  {
    conceptId: "MED-dka-potassium",
    subject: "Medicine",
    title: "Diabetic ketoacidosis potassium",
    aliases: [],
  },
  {
    conceptId: "PAT-hodgkin",
    subject: "Pathology",
    title: "Hodgkin lymphoma",
    aliases: [],
  },
  {
    conceptId: "PHR-vancomycin",
    subject: "Pharmacology",
    title: "Vancomycin infusion reaction",
    aliases: [],
  },
];

const LONG_STEM =
  "A 52-year-old woman with HbA1c > 6.5% and polyuria presents with serum potassium 3.1 mEq/L, Na+/K+-ATPase shift, and severe anion-gap metabolic acidosis before starting intravenous regular insulin infusion in the emergency department. What is the most appropriate immediate management step?";

const ENTRIES = [
  ...CONCEPTS.map((c) => ({
    kind: "note",
    tier: "C",
    body: {
      itemId: `N-${c.conceptId}`,
      conceptId: c.conceptId,
      title: c.title,
      core: "Core note.",
      trap: "Trap note.",
      anchors: [],
    },
  })),
  {
    kind: "question",
    tier: "C",
    body: {
      itemId: "MED-dka-q1",
      conceptId: "MED-dka-potassium",
      title: "DKA potassium",
      stem: LONG_STEM,
      options: [
        {
          text: "Start insulin immediately",
          rationale: "SECRET_RATIONALE_INSULIN",
        },
        {
          text: "Replete potassium first",
          rationale: "SECRET_RATIONALE_POTASSIUM",
        },
        {
          text: "Give bicarbonate bolus",
          rationale: "SECRET_RATIONALE_BICARB",
        },
        { text: "Restrict fluids", rationale: "SECRET_RATIONALE_FLUIDS" },
      ],
      answerIndex: 1,
      anchors: [],
    },
  },
  {
    kind: "question",
    tier: "C",
    body: {
      itemId: "PAT-hodgkin-q1",
      conceptId: "PAT-hodgkin",
      title: "Hodgkin biopsy",
      stem: "Excisional biopsy of a painless cervical lymph node reveals binucleate Reed-Sternberg cells with owl-eye nucleoli.",
      options: [
        { text: "CD15 and CD30 positive", rationale: "SECRET_RATIONALE_CD15" },
        { text: "CD20 strongly positive", rationale: "SECRET_RATIONALE_CD20" },
        { text: "t(14;18) translocation", rationale: "SECRET_RATIONALE_BCL2" },
        {
          text: "Starry-sky macrophages",
          rationale: "SECRET_RATIONALE_BURKITT",
        },
      ],
      answerIndex: 0,
      anchors: [],
    },
  },
  {
    kind: "question",
    tier: "C",
    body: {
      itemId: "PHR-vanco-q1",
      conceptId: "PHR-vancomycin",
      title: "Vancomycin flushing",
      stem: "During rapid intravenous vancomycin infusion, a patient develops erythematous flushing over the face, neck, and upper torso.",
      options: [
        { text: "IgE-mediated anaphylaxis", rationale: "SECRET_RATIONALE_IGE" },
        {
          text: "Direct mast cell degranulation",
          rationale: "SECRET_RATIONALE_MAST",
        },
        { text: "Immune complex deposition", rationale: "SECRET_RATIONALE_IC" },
        {
          text: "T-cell mediated hypersensitivity",
          rationale: "SECRET_RATIONALE_TCELL",
        },
      ],
      answerIndex: 1,
      anchors: [],
    },
  },
];

test("traps.search_bank_questions SQL contract", async (t) => {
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
  const student1 = await newId("student");
  const student2 = await newId("student");
  const unknownUser = crypto.randomUUID();

  await as(agent, "recall_agent", "select traps.upsert_concepts($1::jsonb)", [
    JSON.stringify(CONCEPTS),
  ]);
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    ["stem-search-fixture", JSON.stringify(ENTRIES)],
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

  const search = (who, query, limit = 8) =>
    call(who, "traps.search_bank_questions($1, $2)", [query, limit]);

  await t.test(
    "1. Matches stems, truncates stemPreview to 160 chars, and never exposes keys or rationales",
    async () => {
      const matches = await search(student1, "owl-eye nucleoli");
      assert.equal(matches.length, 1);
      assert.equal(matches[0].conceptId, "PAT-hodgkin");
      assert.equal(matches[0].subject, "Pathology");
      assert.equal(matches[0].title, "Hodgkin lymphoma");
      assert.match(matches[0].stemPreview, /Reed-Sternberg cells/);
      assert.deepEqual(Object.keys(matches[0]).sort(), [
        "conceptId",
        "itemId",
        "stemPreview",
        "subject",
        "title",
      ]);

      const longMatches = await search(student1, "metabolic acidosis insulin");
      assert.equal(longMatches.length, 1);
      assert.equal(longMatches[0].conceptId, "MED-dka-potassium");
      assert.ok(
        longMatches[0].stemPreview.length <= 160,
        `expected <= 160 chars, got ${longMatches[0].stemPreview.length}`,
      );

      const serialized = JSON.stringify([...matches, ...longMatches]);
      assert.ok(!serialized.includes("answerIndex"));
      assert.ok(!serialized.includes("answerIndices"));
      assert.ok(!serialized.includes("SECRET_RATIONALE"));
      assert.ok(!serialized.includes("options"));
    },
  );

  await t.test(
    "2. Handles punctuation, medical symbols, short queries, and overly long queries safely",
    async () => {
      const hba1c = await search(student1, "HbA1c > 6.5%");
      assert.equal(hba1c.length, 1);
      assert.equal(hba1c[0].conceptId, "MED-dka-potassium");

      const pump = await search(student1, "Na+/K+-ATPase");
      assert.equal(pump.length, 1);
      assert.equal(pump[0].conceptId, "MED-dka-potassium");

      // Pure punctuation or stop-words must return [] without raising syntax errors.
      assert.deepEqual(await search(student1, "!!! ??? ---"), []);
      assert.deepEqual(await search(student1, "a"), []);
      assert.deepEqual(await search(student1, "   "), []);

      // Queries over 120 chars are rejected with 22023.
      await assert.rejects(search(student1, "x".repeat(121)), INVALID);
    },
  );

  await t.test(
    "3. Excludes items held in an open diagnostic for that student only",
    async () => {
      const diag = await call(student1, "traps.start_diagnostic('baseline')");
      const heldIds = new Set(diag.items.map((item) => item.itemId));
      assert.ok(
        heldIds.size > 0,
        "baseline diagnostic should hold published questions",
      );

      // Held items must not appear in search results for student1 while diagnostic is open.
      const s1Results = await search(student1, "Reed-Sternberg");
      assert.equal(s1Results.length, 0);

      // Another student without an open diagnostic still sees the published question.
      const s2Results = await search(student2, "Reed-Sternberg");
      assert.equal(s2Results.length, 1);
      assert.equal(s2Results[0].conceptId, "PAT-hodgkin");

      // Once student1 finishes the diagnostic, the item becomes searchable again.
      await db.query(
        "update traps.diagnostics set finished_at = now() where student_id = $1",
        [student1],
      );
      const s1After = await search(student1, "Reed-Sternberg");
      assert.equal(s1After.length, 1);
    },
  );

  await t.test(
    "4. Enforces student role guard (42501 for non-students)",
    async () => {
      await assert.rejects(search(rev1, "vancomycin"), DENIED);
      await assert.rejects(search(lead, "vancomycin"), DENIED);
      await assert.rejects(search(agent, "vancomycin"), DENIED);
      await assert.rejects(search(unknownUser, "vancomycin"), DENIED);
    },
  );
});
