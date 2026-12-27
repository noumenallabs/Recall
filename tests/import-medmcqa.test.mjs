import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { PGlite } from "@electric-sql/pglite";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { buildEntries, importInto } from "../ops/import-traps-bank.mjs";
import {
  CREDIT,
  hasPastExamMarker,
  importReserve,
  liveConfig,
  loadConcepts,
  planMedmcqa,
  preflightLive,
  prepareMedmcqa,
  reserveRows,
  SET_SIZE,
} from "../ops/import-medmcqa.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function migratedDb({ reserveDefaultGrants = false } = {}) {
  const db = new PGlite();
  for (const role of [
    "authenticated",
    "anon",
    "recall_web",
    "recall_auth_runtime",
    "recall_agent",
    "recall_lead",
    "recall_student",
  ]) {
    await db.exec(
      `do $$ begin create role ${role}; exception when duplicate_object then null; end $$`,
    );
  }
  const files = (await readdir(path.join(root, "postgres/migrations")))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const f of files) {
    if (reserveDefaultGrants && f === "202612170100_past_exam_reserve.sql") {
      await db.exec(
        "alter default privileges grant select on tables to recall_web; alter default privileges grant usage on schemas to recall_agent;",
      );
    }
    await db.exec(
      await readFile(path.join(root, "postgres/migrations", f), "utf8"),
    );
  }
  return db;
}

const concepts = JSON.parse(
  await readFile(
    path.join(root, "data/content/normalized/concepts.json"),
    "utf8",
  ),
);

// Synthetic records in the merge file's shape (no MedMCQA text in the repository).
function record(n, subject, { conceptId = null, split = "train" } = {}) {
  return {
    id: `S222-test-${String(n).padStart(5, "0")}`,
    conceptId,
    subject,
    kind: "question",
    format: "single",
    tier: null,
    stem: `Synthetic stem ${n}?`,
    options: ["A", "B", "C", "D"].map((x) => ({
      text: `Option ${x}${n}`,
      rationale: null,
    })),
    answerIndex: n % 4,
    anchors: [],
    flags: ["ai_screened_not_doctor_verified"],
    flagNote: "MedMCQA question, AI-screened, not doctor-verified",
    provenance: {
      sourceId: "S222",
      split,
      revision: "synthetic-v1",
      recordId: `test-${n}`,
    },
  };
}

test("MedMCQA prep keeps known concepts, groups the rest into sets and skips the NEET PG split", () => {
  const records = [
    record(1, "Medicine", { conceptId: "MED-dka" }),
    record(2, "Pathology", { conceptId: "MED-dka" }), // subject disagrees with the concept: goes to a set
    record(3, "Pathology", { split: "validation" }),
    record(4, "Dental"),
    ...Array.from({ length: SET_SIZE + 1 }, (_, i) =>
      record(100 + i, "Pathology"),
    ),
  ];
  const prep = prepareMedmcqa(records, concepts);
  assert.equal(prep.stats.reserved, 1);
  assert.deepEqual(
    prep.reserve.map((r) => r.id),
    ["S222-test-00003"],
  );
  assert.equal(prep.stats.mappedToExistingConcepts, 1);
  assert.equal(prep.stats.medmcqaSets, 2);
  assert.equal(prep.skipped.length, 1);
  assert.match(prep.skipped[0].reason, /subject/i);
  assert.deepEqual(
    prep.concepts.map((c) => c.conceptId),
    ["MED-dka", "PAT-medmcqa-001", "PAT-medmcqa-002"],
  );
  assert.ok(
    prep.questions.every(
      (q) =>
        q.options.every((o) => o.rationale === "") &&
        q.provenance.batch === "medmcqa",
    ),
  );

  const { plan } = planMedmcqa(records, concepts);
  assert.equal(plan.stats.questions, SET_SIZE + 3);
  assert.equal(plan.stats.notes, 0);
  assert.equal(
    prep.stats.records,
    plan.stats.questions + prep.reserve.length + prep.skipped.length,
  );
  assert.deepEqual(plan.packets.map((p) => p.key).sort(), [
    "traps-med-dka-medmcqa",
    "traps-pat-medmcqa-001-medmcqa",
    "traps-pat-medmcqa-002-medmcqa",
  ]);
  assert.ok(plan.packets.every((p) => p.entries.length <= 250));
});

test("MedMCQA packets import into the gate as drafts and re-run idempotently", async (t) => {
  const db = await migratedDb();
  t.after(() => db.close());
  const agent = crypto.randomUUID();
  await db.query(
    "insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())",
    [agent, "agent_service"],
  );

  const base = {
    ...record(900, "Medicine", { conceptId: "MED-dka" }),
    id: "BASE-synthetic-900",
    provenance: {},
  };
  base.options = base.options.map((o) => ({
    ...o,
    rationale: "Synthetic rationale",
  }));
  await importInto(
    db,
    buildEntries({
      concepts,
      questions: [base],
      conceptIds: ["MED-dka"],
      batch: "base",
    }),
    { agent },
  );
  const original =
    "select record_key,item_id,version_id from gate.draft_packet_entries where packet_key='traps-med-dka' order by record_key";
  const before = (await db.query(original)).rows;
  assert.ok(
    before.some((r) => r.item_id === base.id || r.record_key === base.id),
  );
  const records = [
    record(1, "Medicine", { conceptId: "MED-dka" }),
    record(2, "Surgery"),
    record(3, "Surgery"),
  ];
  const { plan } = planMedmcqa(records, concepts);
  const first = await importInto(db, plan, { agent });
  assert.equal(
    first.packets.reduce((n, p) => n + p.inserted, 0),
    3,
  );
  const { rows } = await db.query(
    "select count(*)::int as n from traps.concepts where concept_id = 'SUR-medmcqa-001'",
  );
  assert.equal(rows[0].n, 1);

  const second = await importInto(
    db,
    planMedmcqa([...records].reverse(), concepts).plan,
    { agent },
  );
  assert.equal(
    second.packets.reduce((n, p) => n + p.inserted, 0),
    0,
  );
  assert.equal(
    second.packets.reduce((n, p) => n + p.unchanged, 0),
    3,
  );
  assert.deepEqual((await db.query(original)).rows, before);
  const statuses = await db.query(
    "select distinct s.status from gate.draft_packet_entries e join gate.status s on s.id=e.item_id where e.packet_key like '%-medmcqa'",
  );
  assert.deepEqual(statuses.rows, [{ status: "in_review" }]);
});

test("the NEET PG split goes to the owner reserve and re-runs idempotently", async (t) => {
  const db = await migratedDb({ reserveDefaultGrants: true });
  t.after(() => db.close());
  const prep = prepareMedmcqa(
    [
      record(1, "Medicine"),
      record(2, "Anatomy", { split: "validation" }),
      record(3, "Surgery", { split: "validation" }),
    ],
    concepts,
  );
  const rows = reserveRows(prep.reserve);
  assert.deepEqual(
    rows.map((r) => r.collection),
    ["medmcqa-neet-pg", "medmcqa-neet-pg"],
  );
  assert.deepEqual(await importReserve(db, rows), {
    inserted: 2,
    unchanged: 0,
  });
  assert.deepEqual(await importReserve(db, rows), {
    inserted: 0,
    unchanged: 2,
  });
  const { rows: stored } = await db.query(
    "select item_id, answer_index, options->0->>'rationale' as r from question_reserve.past_exam_questions order by item_id",
  );
  assert.deepEqual(stored, [
    { item_id: "S222-test-00002", answer_index: 2, r: "" },
    { item_id: "S222-test-00003", answer_index: 3, r: "" },
  ]);
  const { rows: drafts } = await db.query(
    "select count(*)::int as n from gate.draft_packet_entries",
  );
  assert.equal(drafts[0].n, 0);
  for (const role of [
    "authenticated",
    "anon",
    "recall_web",
    "recall_auth_runtime",
    "recall_agent",
    "recall_lead",
    "recall_student",
  ]) {
    const acl = await db.query(
      "select has_schema_privilege($1,'question_reserve','USAGE,CREATE') as schema_access, has_table_privilege($1,'question_reserve.past_exam_questions','SELECT,INSERT,UPDATE,DELETE') as table_access",
      [role],
    );
    assert.deepEqual(
      acl.rows,
      [{ schema_access: false, table_access: false }],
      role,
    );
  }
  await assert.rejects(
    importReserve(db, [
      { ...rows[0], item_id: "S222-test-atomic-good" },
      {
        ...rows[1],
        item_id: "S222-test-atomic-bad",
        answer_index: rows[1].options.length,
      },
    ]),
  );
  assert.deepEqual(
    (
      await db.query(
        "select count(*)::int as n from question_reserve.past_exam_questions",
      )
    ).rows,
    [{ n: 2 }],
  );
});

test("intake reserves marked exams and holds blocked splits and every copy of conflicting IDs", () => {
  const healthy = record(1000, "Medicine");
  const validation = record(1001, "Medicine", { split: "validation" });
  const testSplit = record(1002, "Medicine", { split: "test" });
  const markedStem = {
    ...record(1003, "Medicine"),
    stem: "Synthetic past-exam label? (AIIMS 07)",
  };
  const markedFlag = {
    ...record(1004, "Medicine"),
    flags: ["ai_screened_not_doctor_verified", "past_exam"],
  };
  const badSource = record(1005, "Medicine");
  badSource.provenance.sourceId = "S999";
  const absentProvenance = { ...record(1006, "Medicine"), provenance: null };
  const wrongSplit = record(1007, "Medicine", { split: "unknown" });
  const missingRevision = record(1008, "Medicine");
  delete missingRevision.provenance.revision;
  const badKey = { ...record(1009, "Medicine"), answerIndex: 4 };
  const emptyOption = record(1010, "Medicine");
  emptyOption.options[0].text = " ";
  const duplicateOption = record(1011, "Medicine");
  duplicateOption.options[2].text = duplicateOption.options[1].text;
  const invalidReserve = {
    ...record(1012, "Medicine", { split: "validation" }),
    answerIndex: null,
  };
  const duplicateId = record(1013, "Medicine");
  const sameId = { ...record(1014, "Medicine"), id: duplicateId.id };
  const duplicateSource = record(1015, "Medicine");
  const sameSource = record(1016, "Medicine");
  sameSource.provenance.recordId = duplicateSource.provenance.recordId;
  const restored = {
    ...record(1017, "Medicine"),
    flags: ["ai_screened_not_doctor_verified", "key_restored_from_source"],
  };
  const multi = {
    ...record(1018, "Medicine"),
    format: "multiple",
    flags: [
      "ai_screened_not_doctor_verified",
      "key_restored_from_source",
      "key_unverified",
      "multiple_choice_needs_complete_key",
    ],
  };
  const badFormat = { ...record(1019, "Medicine"), format: "matching" };
  const rows = [
    healthy,
    validation,
    testSplit,
    markedStem,
    markedFlag,
    badSource,
    absentProvenance,
    wrongSplit,
    missingRevision,
    badKey,
    emptyOption,
    duplicateOption,
    invalidReserve,
    duplicateId,
    sameId,
    duplicateSource,
    sameSource,
    restored,
    multi,
    badFormat,
  ];
  for (const input of [rows, [...rows].reverse()]) {
    const { prep, plan } = planMedmcqa(input, concepts);
    assert.deepEqual(
      prep.reserve.map((r) => r.id),
      [validation.id, markedStem.id, markedFlag.id],
    );
    assert.deepEqual(
      reserveRows(prep.reserve).map((r) => r.collection),
      ["medmcqa-neet-pg", "medmcqa-past-exam", "medmcqa-past-exam"],
    );
    const bodies = plan.packets.flatMap((p) => p.entries.map((e) => e.body));
    assert.deepEqual(
      bodies.map((b) => b.itemId),
      [healthy.id, restored.id, multi.id],
    );
    const flagsOf = (id) => bodies.find((b) => b.itemId === id).flags;
    // MedMCQA's own key markers become the gate's clearable holds; key_unverified is never emitted.
    assert.deepEqual(flagsOf(restored.id), [
      "ai_screened_not_doctor_verified",
      "key_restored_from_source",
      "key_doubtful",
    ]);
    assert.deepEqual(flagsOf(multi.id), [
      "ai_screened_not_doctor_verified",
      "key_restored_from_source",
      "multiple_choice_needs_complete_key",
      "key_doubtful",
      "multi_key",
    ]);
    const multiBody = bodies.find((b) => b.itemId === multi.id);
    assert.equal(multiBody.answerIndex, multi.answerIndex);
    assert.equal(multiBody.provenance.sourceFormat, "multiple");
    assert.ok(bodies.every((b) => !b.flags.includes("key_unverified")));
    assert.equal(prep.stats.records, rows.length);
    assert.equal(
      plan.stats.questions + prep.reserve.length + plan.skipped.length,
      rows.length,
    );
  }
  assert.throws(() => reserveRows([healthy]), /validation-split or past-exam/);
});

test("CLI dry run redacts row content; unsafe flags and DB destinations fail before connect", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "medmcqa-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const input = path.join(dir, "synthetic.jsonl");
  const allowed = record(1100, "Medicine");
  allowed.stem = "SYNTHETIC_STEM_CANARY";
  allowed.options[0].text = "SYNTHETIC_OPTION_CANARY";
  allowed.options[0].rationale = "SYNTHETIC_RATIONALE_CANARY";
  const invalid = {
    ...record(1101, "Medicine"),
    subject: "SYNTHETIC_INVALID_SUBJECT_CANARY",
    id: "S222-SYNTHETIC_RECORD_ID_CANARY",
  };
  await writeFile(
    input,
    [allowed, invalid].map((r) => JSON.stringify(r)).join("\n"),
  );
  const entry = path.join(root, "ops/import-medmcqa.mjs");
  const run = (...args) => {
    const result = spawnSync(
      process.execPath,
      [entry, "--file", input, ...args],
      { encoding: "utf8", timeout: 15_000 },
    );
    assert.ifError(result.error);
    return result;
  };
  const dry = run("--dry-run");
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /records:\s*2/);
  assert.match(dry.stdout, /questions in plan:\s*1\b/);
  assert.doesNotMatch(dry.stdout + dry.stderr, /SYNTHETIC_[A-Z_]+_CANARY/);
  const override = run("--dry-run", "--include-neet-pg");
  assert.equal(override.status, 1);
  assert.match(override.stderr, /--include-neet-pg/);
  const write = run(
    "--db",
    "postgres://fixture:fixture@127.0.0.1:1/fixture",
    "--agent",
    crypto.randomUUID(),
  );
  assert.equal(write.status, 1);
  assert.match(write.stderr, /--private-staging/);
  for (const url of [
    "postgres://fixture@db.example.test/recall_medmcqa_staging",
    "postgres://fixture@127.0.0.1/recall_medmcqa_staging?host=example.test",
    "postgres://fixture@localhost/recall",
  ]) {
    const guarded = run(
      "--private-staging",
      "--db",
      url,
      "--agent",
      crypto.randomUUID(),
    );
    assert.equal(guarded.status, 1);
    assert.match(guarded.stderr, /local recall_medmcqa_staging/);
  }
});

test("MedMCQA new concepts load beside concepts.json and may not reuse its IDs", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "medmcqa-concepts-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const base = path.join(dir, "concepts.json"),
    added = path.join(dir, "new-concepts.json");
  await writeFile(
    base,
    JSON.stringify([
      { conceptId: "MED-a", subject: "Medicine", title: "A", aliases: [] },
    ]),
  );
  assert.deepEqual(
    (await loadConcepts(base, added)).map((c) => c.conceptId),
    ["MED-a"],
  );
  const fresh = {
    conceptId: "MED-b",
    subject: "Medicine",
    title: "B",
    aliases: [],
    card: { core: "core", trap: "Trap: t", sourceIds: [] },
  };
  await writeFile(added, JSON.stringify([fresh]));
  const loaded = await loadConcepts(base, added);
  assert.deepEqual(
    loaded.map((c) => c.conceptId),
    ["MED-a", "MED-b"],
  );
  const prep = prepareMedmcqa(
    [record(1, "Medicine", { conceptId: "MED-b" })],
    loaded,
  );
  assert.deepEqual(
    prep.questions.map((q) => q.conceptId),
    ["MED-b"],
  );
  await writeFile(added, JSON.stringify([{ ...fresh, conceptId: "MED-a" }]));
  await assert.rejects(loadConcepts(base, added), /repeats a conceptId/);
});

test("--file takes a folder of per-subject JSONL files", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "medmcqa-folder-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(
    path.join(dir, "medicine.jsonl"),
    JSON.stringify(record(1200, "Medicine")),
  );
  await writeFile(
    path.join(dir, "surgery.jsonl"),
    JSON.stringify(record(1201, "Surgery")) + "\n",
  );
  await writeFile(path.join(dir, "notes.txt"), "not a question file");
  const entry = path.join(root, "ops/import-medmcqa.mjs");
  const dry = spawnSync(process.execPath, [entry, "--file", dir, "--dry-run"], {
    encoding: "utf8",
    timeout: 15_000,
  });
  assert.ifError(dry.error);
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /records:\s*2/);
});

test("the committed MedMCQA files are the filtered bank, one subject per file", async () => {
  const dir = path.join(root, "data/content/medmcqa/questions");
  const files = (await readdir(dir)).filter((f) => f.endsWith(".jsonl")).sort();
  assert.equal(files.length, 19);
  const ids = new Set();
  for (const file of files) {
    const lines = (await readFile(path.join(dir, file), "utf8"))
      .split("\n")
      .filter((l) => l.trim());
    for (const line of lines) {
      const r = JSON.parse(line);
      const slug = r.subject
        .toLowerCase()
        .replace("&", "and")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      assert.equal(
        `${slug}.jsonl`,
        file,
        `${r.id} is filed under the wrong subject`,
      );
      assert.equal(r.provenance?.sourceId, "S222");
      assert.ok(r.flags.includes("ai_screened_not_doctor_verified"));
      assert.ok(
        !r.flags.includes("reworded"),
        "source wording must not carry the reworded flag",
      );
      assert.equal(r.options.length, 4);
      assert.ok(!ids.has(r.id), `duplicate id ${r.id}`);
      ids.add(r.id);
    }
  }
  assert.equal(ids.size, 77994);
});

test("the committed reworded MedMCQA files are the import input, with past exams and doubtful items kept out", async () => {
  const read = async (dir) => {
    const out = new Map();
    for (const file of (await readdir(dir))
      .filter((f) => f.endsWith(".jsonl"))
      .sort()) {
      for (const line of (await readFile(path.join(dir, file), "utf8")).split(
        "\n",
      )) {
        if (!line.trim()) continue;
        const r = JSON.parse(line);
        const slug = r.subject
          .toLowerCase()
          .replace("&", "and")
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");
        assert.equal(
          `${slug}.jsonl`,
          file,
          `${r.id} is filed under the wrong subject`,
        );
        assert.ok(!out.has(r.id), `duplicate id ${r.id}`);
        out.set(r.id, r);
      }
    }
    return out;
  };
  const source = await read(path.join(root, "data/content/medmcqa/questions"));
  const reworded = await read(path.join(root, "data/content/medmcqa/reworded"));
  assert.equal(reworded.size, 77992);
  const holds = new Set([
    "held_editorial",
    "held_clinical",
    "duplicate",
    "held_concept",
  ]);
  for (const r of reworded.values()) {
    const s = source.get(r.id);
    assert.ok(s, `${r.id} is not in the filtered bank`);
    assert.equal(r.provenance.recordId, s.provenance.recordId);
    assert.equal(r.provenance.split, s.provenance.split);
    assert.ok(r.flags.includes("ai_screened_not_doctor_verified"));
    if (r.provenance.split === "validation") continue;
    // A rewrite can drop the source's exam label, so the label is judged on the source wording.
    if (hasPastExamMarker(s))
      assert.ok(
        r.flags.includes("past_exam_label") ||
          r.flags.some((f) => holds.has(f)),
        `${r.id} lost its exam label`,
      );
    if (r.flags.some((f) => holds.has(f))) continue;
    assert.ok(
      r.flags.includes("reworded"),
      `${r.id} is neither reworded nor held`,
    );
    assert.equal(r.options.length, 4);
    assert.ok(
      r.options.every(
        (o) => typeof o.rationale === "string" && o.rationale.trim(),
      ),
      `${r.id} has an option without an explanation`,
    );
  }
  // concepts.json plus the MedMCQA new-concepts.json, as the importer loads them.
  const { plan, prep } = planMedmcqa(
    [...reworded.values()],
    await loadConcepts(),
  );
  assert.equal(plan.stats.questions, 72031);
  // Every planned question sits on a named concept: none falls into a placeholder subject set.
  assert.equal(prep.stats.mappedToExistingConcepts, 72031);
  assert.equal(prep.reserve.length, 3530);
  // 1,299 held in the rewrite check, 1,132 on concepts held as too broad or on the wrong subject.
  assert.equal(plan.skipped.length, 2431);
  // Every question credits MedMCQA once, and every card made for MedMCQA is marked for the off switch.
  const entries = plan.packets.flatMap((p) => p.entries);
  const questions = entries.filter((e) => e.kind === "question"),
    notes = entries.filter((e) => e.kind === "note");
  assert.ok(
    questions.every(
      (e) =>
        e.body.anchors.filter((a) => a.url === CREDIT.url).length === 1 &&
        e.body.anchors.length <= 8,
    ),
  );
  assert.equal(notes.length, 1872);
  assert.ok(notes.every((e) => e.body.provenance?.cardFor === "medmcqa"));
});

test("live mode needs a verified remote connection and an exact confirmation", async (t) => {
  assert.deepEqual(
    liveConfig(
      "postgres://agent:pw@db.example.test/recall?sslmode=verify-full",
    ),
    {
      connectionString:
        "postgres://agent:pw@db.example.test/recall?sslmode=verify-full",
    },
  );
  assert.ok(liveConfig("postgres://agent@127.0.0.1:5432/recall"));
  for (const [url, why] of [
    ["postgres://agent@db.example.test/recall", /verify-full/],
    ["postgres://agent@db.example.test/recall?sslmode=require", /verify-full/],
    [
      "postgres://agent@db.example.test/recall?sslmode=verify-full&host=other.test",
      /sslmode and channel_binding/,
    ],
    [
      "postgres://db.example.test/recall?sslmode=verify-full",
      /valid postgres URL/,
    ],
    [
      "mysql://agent@db.example.test/recall?sslmode=verify-full",
      /valid postgres URL/,
    ],
    ["", /required/],
  ])
    assert.throws(() => liveConfig(url), why);

  const dir = await mkdtemp(path.join(tmpdir(), "medmcqa-live-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const input = path.join(dir, "synthetic.jsonl");
  await writeFile(input, JSON.stringify(record(1200, "Medicine")));
  const run = (...args) =>
    spawnSync(
      process.execPath,
      [path.join(root, "ops/import-medmcqa.mjs"), "--file", input, ...args],
      { encoding: "utf8", timeout: 15_000 },
    );
  const agent = crypto.randomUUID();
  const plain = run(
    "--live",
    "--db",
    "postgres://agent@db.example.test/recall",
    "--agent",
    agent,
  );
  assert.equal(plain.status, 1);
  assert.match(plain.stderr, /verify-full/);
  const both = run(
    "--live",
    "--dry-run",
    "--db",
    "postgres://agent@127.0.0.1:1/recall",
    "--agent",
    agent,
  );
  assert.equal(both.status, 1);
  assert.match(both.stderr, /one of --dry-run, --private-staging or --live/);
  const stray = run("--dry-run", "--confirm", "IMPORT 1");
  assert.equal(stray.status, 1);
  assert.match(stray.stderr, /go with --live/);
  const wrong = run(
    "--live",
    "--db",
    "postgres://agent@127.0.0.1:1/recall",
    "--agent",
    agent,
    "--confirm",
    "IMPORT 2",
  );
  assert.equal(wrong.status, 1);
  assert.match(wrong.stderr, /exactly "IMPORT 1"/);
});

test("live preflight finds the gate, the MedMCQA holds, the switch and the reserve", async (t) => {
  const db = await migratedDb();
  t.after(() => db.close());
  assert.deepEqual(await preflightLive(db, db), []);
  await db.exec(
    "drop function gate.from_medmcqa(jsonb); drop table question_reserve.past_exam_questions;",
  );
  assert.deepEqual(await preflightLive(db, db), [
    "migration 202612180100_medmcqa_switch is not applied",
    "migration 202612170100_past_exam_reserve is not applied on the --reserve-db database",
  ]);
});
