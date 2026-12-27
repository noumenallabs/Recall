import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";
import { authoredAnswer, selectionMatches } from "../lib/exam-format.mjs";
import { decodeQueue } from "../lib/queue.ts";

const options = ["One", "Two", "Three", "Four"].map((text) => ({
  text,
  rationale: "Fictional explanation: " + text,
}));
const native = {
  stem: "Synthetic fixture",
  options,
  formatVersion: 1,
  selectionKind: "multiple",
  answerIndices: [0, 2],
};
const single = { ...native, selectionKind: "single", answerIndices: [1] };
const legacy = { options, answerIndex: 1 };
const invalidKeys = [
  { ...native, formatVersion: "1" },
  { ...native, formatVersion: 2 },
  { ...native, formatVersion: null },
  { ...native, selectionKind: "set" },
  { ...native, answerIndex: 0 },
  { ...native, answerIndex: null },
  { ...native, answerIndices: [2, 0] },
  { ...native, answerIndices: [0, 0] },
  { ...native, answerIndices: [0, "2"] },
  { ...native, answerIndices: [0, null] },
  { ...native, answerIndices: [0, 2.4] },
  { ...native, answerIndices: [-1, 2] },
  { ...native, answerIndices: [0, 4] },
  { ...native, answerIndices: [0, 1, 2, 3] },
  { ...native, answerIndices: [0] },
  { ...native, answerIndices: [] },
  { ...native, answerIndices: { 0: 0, 1: 2 } },
  { ...single, answerIndices: [1, 2] },
  { options, answerIndices: [1, 2] },
  {
    ...native,
    options: [...options.slice(0, 3), { text: "  \n\t", rationale: "hold" }],
  },
  {
    ...native,
    options: [...options.slice(0, 3), { text: "valid", rationale: "" }],
  },
  {
    ...native,
    options: [...options.slice(0, 3), { text: "valid", rationale: 1 }],
  },
  { ...native, options: Array(13).fill(options[0]) },
  { options, answerIndex: "1" },
  { options, answerIndex: 1.5 },
  { options: [], answerIndex: 0 },
  { answerIndex: 1 },
  null,
];

test("normalized input carries a canonical native key without a legacy alias", () => {
  assert.deepEqual(authoredAnswer(native)?.fields, {
    formatVersion: 1,
    selectionKind: "multiple",
    answerIndices: [0, 2],
  });
  assert.deepEqual(authoredAnswer(single)?.fields, {
    formatVersion: 1,
    selectionKind: "single",
    answerIndices: [1],
  });
  assert.deepEqual(authoredAnswer(legacy)?.fields, { answerIndex: 1 });
  for (const body of invalidKeys)
    assert.equal(authoredAnswer(body), null, JSON.stringify(body));

  // Multi-answer, pick-a-pair *text* is still one scalar choice.
  const pair = {
    options: [{ text: "1 and 3" }, { text: "2 and 4" }],
    answerIndex: 0,
  };
  assert.equal(authoredAnswer(pair)?.selectionKind, "single");
  assert.equal(selectionMatches(pair, [1, 3]), null);
  assert.equal(selectionMatches(pair, [0]), true);
});

test("pure revision verdict treats order as irrelevant, never gives partial credit", () => {
  assert.equal(selectionMatches(native, [2, 0]), true);
  assert.equal(selectionMatches(native, [2]), false);
  assert.equal(selectionMatches(native, [0, 2, 3]), false);
  assert.equal(selectionMatches(native, [0, 1, 2, 3]), false);
  assert.equal(selectionMatches(native, [0, 0, 2]), null);
  assert.equal(selectionMatches(native, [0, 4]), null);
  assert.equal(selectionMatches(native, []), null);
  assert.equal(selectionMatches(single, [1, 2]), null);
  assert.equal(selectionMatches(single, [1]), true);
});

test("human review desk presents every keyed option and the format, not just the JSON dump", () => {
  const out = decodeQueue([
    {
      item_id: "item",
      version_id: "version",
      kind: "question",
      tier: "C",
      body: native,
    },
  ])[0];
  assert.equal(
    out.blocks.find((b) => b.label === "Question format").text,
    "Versioned multiple selection · clinician review required",
  );
  assert.equal(out.blocks.find((b) => b.label === "Answer key").text, "A, C");
  assert.equal(out.options.length, 4);
});

test("exam profiles are session-specific reference metadata with no simulator defaults", async () => {
  const { schemaVersion, profiles } = JSON.parse(
    await readFile("data/exam-profiles.json", "utf8"),
  );
  assert.equal(schemaVersion, 1);
  assert.equal(new Set(profiles.map((p) => p.id)).size, profiles.length);
  for (const p of profiles) {
    assert.equal(p.mode, "reference-only");
    assert.ok(
      p.sources.every((s) => new URL(s.url).protocol === "https:" && s.locator),
    );
    if (p.sectionPattern) {
      assert.equal(
        p.sectionPattern.count * p.sectionPattern.questionsPerSection,
        p.questionCount,
      );
      assert.equal(
        p.sectionPattern.count * p.sectionPattern.minutesPerSection,
        p.durationMinutes,
      );
    }
  }
  assert.equal(
    profiles.find((p) => p.id === "neet-pg-2026").sectionPattern,
    null,
  );
  const ini = profiles.find((p) => p.id === "ini-cet-2027-jan");
  assert.deepEqual(ini.selectionKinds, ["single", "multiple"]);
  assert.deepEqual(ini.marks.incorrect, { numerator: -1, denominator: 3 });
});

test("exact version gate validates native bodies and separates clinician and scalar AI review", async (t) => {
  const db = new PGlite();
  t.after(async () => {
    await db.close();
  });
  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  for (const file of (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(await readFile("postgres/migrations/" + file, "utf8"));
  }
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
      "insert into gate.members (user_id, role, model, credential_verified_at) values ($1,$2,$3, now())",
      [id, role, model],
    );
    return id;
  };
  const [agent, doctor1, doctor2, lead, ai, student] = await Promise.all(
    [
      ["agent_service"],
      ["reviewer"],
      ["reviewer"],
      ["lead_reviewer"],
      ["ai_reviewer", "claude-opus-5-5"],
      ["student"],
    ].map((a) => member(...a)),
  );
  const draft = (kind, body) =>
    as(
      agent,
      "recall_agent",
      "select study_api.draft($1,'C','normal',$2::jsonb) as id",
      [kind, JSON.stringify(body)],
    );

  for (const body of invalidKeys) {
    const {
      rows: [result],
    } = await db.query(
      "select traps.question_answer_indices($1::jsonb) as indices, traps.question_selection_kind($1::jsonb) as kind",
      [JSON.stringify(body)],
    );
    assert.deepEqual(
      result,
      { indices: null, kind: null },
      JSON.stringify(body),
    );
  }
  for (const body of [legacy, single, native]) {
    const { selectionKind, answerIndices } = authoredAnswer(body);
    const {
      rows: [result],
    } = await db.query(
      "select traps.question_answer_indices($1::jsonb) as indices, traps.question_selection_kind($1::jsonb) as kind",
      [JSON.stringify(body)],
    );
    assert.deepEqual(result, { indices: answerIndices, kind: selectionKind });
  }
  await assert.rejects(
    draft("question", { ...native, answerIndices: [0, 0] }),
    { code: "22023" },
  );
  await assert.rejects(draft("note", native), { code: "22023" });
  const conceptId = "MED-format-fixture";
  await as(agent, "recall_agent", "select traps.upsert_concepts($1::jsonb)", [
    JSON.stringify([
      {
        conceptId,
        subject: "Medicine",
        title: "Fictional format fixture",
        aliases: [],
      },
    ]),
  ]);
  const nativeItem = (
    await draft("question", {
      ...native,
      conceptId,
      title: "Fictional format fixture",
    })
  ).rows[0].id;
  const legacyItem = (await draft("question", legacy)).rows[0].id;
  const {
    rows: [row],
  } = await db.query(
    "select current_version_id as v from gate.items where id=$1",
    [nativeItem],
  );
  const version = row.v;
  assert.deepEqual(
    (
      await as(
        ai,
        "recall_ai_reviewer",
        "select item_id from study_api.ai_review_queue(25)",
      )
    ).rows.map((r) => r.item_id),
    [legacyItem],
  );
  await assert.rejects(
    as(
      ai,
      "recall_ai_reviewer",
      "select study_api.submit_ai_review($1,$2,$3,$4)",
      [version, "reject", "Does not fit the scalar-only workflow", 0],
    ),
    { code: "55000" },
  );
  await assert.rejects(
    as(
      student,
      "recall_web",
      "select traps.question_answer_indices($1::jsonb)",
      [JSON.stringify(native)],
    ),
    { code: "42501" },
  );
  await assert.rejects(
    as(lead, "recall_lead", "select study_api.release($1::uuid[])", [
      [version],
    ]),
    { code: "55000" },
  );
  for (const doctor of [doctor1, doctor2]) {
    await as(
      doctor,
      "recall_web",
      "select study_api.submit_review($1,'approve','Synthetic fixture, verified all keys',array[true,true,true],12)",
      [version],
    );
  }
  const {
    rows: [approved],
  } = await db.query("select status,basis from gate.status where id=$1", [
    nativeItem,
  ]);
  assert.deepEqual(approved, { status: "approved", basis: "clinician" });
  await assert.rejects(
    as(lead, "recall_lead", "select study_api.release($1::uuid[])", [
      [version],
    ]),
    { code: "55000" },
  );
  await as(
    lead,
    "recall_lead",
    "select study_api.attest_rights($1,'Synthetic test fixture rights evidence')",
    [version],
  );
  await as(lead, "recall_lead", "select study_api.release($1::uuid[])", [
    [version],
  ]);
  assert.equal(
    (await db.query("select traps.published_drift() as n")).rows[0].n,
    0,
  );
  assert.equal(
    (
      await db.query(
        "select count(*)::int as n from traps.published where item_id=$1",
        [nativeItem],
      )
    ).rows[0].n,
    1,
  );

  await t.test(
    "learner receives the version and control type, never the pre-check answer or explanations",
    async () => {
      const {
        rows: [{ session }],
      } = await as(student, "recall_web", "select traps.daily() as session");
      const display = session.items.find((i) => i.itemId === nativeItem);
      assert.equal(display.versionId, version);
      assert.equal(display.selectionKind, "multiple");
      assert.deepEqual(
        display.options,
        options.map((o) => o.text),
      );
      for (const key of [
        "answerIndex",
        "answerIndices",
        "rationale",
        "reviewedKey",
        "sources",
      ]) {
        assert.equal(Object.hasOwn(display, key), false, key);
      }
    },
  );

  await t.test(
    "server grades full selections only, preserves the real version, and does not store malformed choices",
    async () => {
      const submit = async (choices, requestKey = crypto.randomUUID()) =>
        (
          await as(
            student,
            "recall_web",
            "select traps.answer($1::uuid,$2::uuid,$3::int[], $4, $5, $6::uuid) as grade",
            [nativeItem, version, choices, "sure", "practice", requestKey],
          )
        ).rows[0].grade;
      const attempts = async () =>
        (
          await db.query(
            "select count(*)::int as n from traps.attempts where student_id=$1",
            [student],
          )
        ).rows[0].n;
      for (const chosen of [[], [0, 0], [0, null], [-1, 2], [0, 4]]) {
        await assert.rejects(submit(chosen), { code: "22023" });
      }
      assert.equal(await attempts(), 0);
      const key = crypto.randomUUID();
      const full = await submit([2, 0], key);
      assert.equal(full.correct, true);
      assert.equal(full.versionId, version);
      assert.equal(full.answerIndex, null);
      assert.deepEqual(full.answerIndices, [0, 2]);
      assert.deepEqual(await submit([0, 2], key), full);
      assert.equal((await submit([2])).correct, false);
      assert.equal((await submit([0, 1, 2])).correct, false);
      assert.equal(await attempts(), 3);
      const {
        rows: [receipt],
      } = await db.query(
        "select version_id,choice_indices from traps.attempts where request_key=$1",
        [key],
      );
      assert.deepEqual(receipt, {
        version_id: version,
        choice_indices: [0, 2],
      });
    },
  );
});
