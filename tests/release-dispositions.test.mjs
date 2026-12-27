import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  holds,
  planRelease,
  release,
  resolve,
  status,
} from "../ops/lead-release.mjs";
import { buildEntries } from "../ops/import-traps-bank.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migration = "202612120400_release_dispositions.sql";
const sql = (f) => readFile(path.join(root, f), "utf8");
const concept = (conceptId, title) => ({
  conceptId,
  title,
  subject: "Medicine",
  aliases: [title + " alias"],
});
const row = (id, c, flags = [], tier = "C") => ({
  id,
  conceptId: c.conceptId,
  flags,
  tier,
  stem: "A fictional QA stem.",
  options: [
    { text: "Synthetic A", rationale: "Fixture A." },
    { text: "Synthetic B", rationale: "Fixture B." },
  ],
  answerIndex: 0,
  anchors: [],
});
const body = (id, c, flags = [], tier = "C") => ({
  kind: "question",
  tier,
  body: { ...row(id, c, flags, tier), itemId: id, title: "QA item" },
});

test("draft planning preserves hold flags and native item meaning; malformed flags fail closed", () => {
  const c = concept("MED-test-flags", "Test flags");
  const single = row("TR-1", c, ["key_doubtful", "chatgpt_clinical_gate"]);
  const { answerIndex, ...native } = row("TR-2", c, ["multi_key"]);
  native.options.push({ text: "Synthetic C", rationale: "Fixture C." });
  const plan = buildEntries({
    concepts: [c],
    questions: [
      single,
      {
        ...native,
        formatVersion: 1,
        selectionKind: "multiple",
        answerIndices: [0, 1],
      },
      row("TR-3", c, ["held_clinical"]),
      row("TR-4", c, ["image_ref"]),
      row("TR-5", c, "key_doubtful"),
    ],
  });
  const rows = plan.packets.flatMap((p) => p.entries).map((e) => e.body);
  assert.deepEqual(
    rows.map((r) => r.itemId),
    ["TR-1", "TR-2", "TR-4"],
  );
  assert.deepEqual(rows[0].flags, single.flags);
  assert.deepEqual(rows[1].answerIndices, [0, 1]);
  assert.ok(!Object.hasOwn(rows[1], "answerIndex"));
  assert.equal(plan.stats.provisionalQuestionHolds, 3);
  assert.deepEqual(plan.stats.provisionalHoldReasons, {
    key_doubtful: 1,
    multi_key: 1,
    image_ref: 1,
    chatgpt_clinical_gate: 1,
  });
  assert.ok(
    plan.skipped.some(
      (r) => r.id === "TR-5" && r.reason.includes("malformed flag"),
    ),
  );
});

test("release holds are exact-version, preserve the legacy snapshot and never expose draft labels", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(await sql("postgres/bootstrap-roles.sql"));
  const files = (await readdir(path.join(root, "postgres/migrations")))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const f of files)
    if (f < migration) await db.exec(await sql(`postgres/migrations/${f}`));
  const as = (who, role, q, p = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: who }),
      ]);
      return tx.query(q, p);
    });
  const member = async (role, model = null) => {
    const id = crypto.randomUUID();
    await db.query(
      'insert into recall_auth."user" (id,name,email) values ($1,$2,$3)',
      [id, role, id + "@example.test"],
    );
    await db.query(
      "insert into gate.members(user_id,role,model,credential_verified_at) values ($1,$2,$3,now())",
      [id, role, model],
    );
    return id;
  };
  const ag = await member("agent_service"),
    dr1 = await member("reviewer"),
    dr2 = await member("reviewer");
  const lead = await member("lead_reviewer"),
    learner = await member("student"),
    ai = await member("ai_reviewer", "claude-opus-5-5");
  const entries = async (batch, rows) => {
    await as(
      ag,
      "recall_agent",
      "select * from study_api.import_draft_packet($1,$2::jsonb)",
      [batch, JSON.stringify(rows)],
    );
    const r = await db.query(
      `select v.body->>'itemId' as name,v.id from gate.draft_packet_entries e
                         join gate.versions v on v.id=e.version_id where e.packet_key=$1`,
      [batch],
    );
    return Object.fromEntries(r.rows.map((x) => [x.name, x.id]));
  };
  const approve = async (v) => {
    for (const doc of [dr1, dr2])
      await as(
        doc,
        "recall_web",
        "select study_api.submit_review($1,'approve','Fixture review',array[true,true,true],30)",
        [v],
      );
  };
  const attest = async (v) =>
    as(
      lead,
      "recall_lead",
      "select study_api.attest_rights($1,'Fixture rights evidence')",
      [v],
    );
  const releaseDb = async (versions) =>
    as(lead, "recall_lead", "select study_api.release($1::uuid[]) as r", [
      versions,
    ]);
  const lookup = async (q, actor = learner) =>
    (
      await as(
        actor,
        "recall_web",
        "select traps.released_concept_labels($1) r",
        [q],
      )
    ).rows[0].r;
  const before = concept("MED-legacy-figure", "Legacy fictional figure"),
    later = concept("MED-new-label", "New fictional label");
  const never = concept("MED-unreleased-label", "Unreleased fictional label");
  await as(ag, "recall_agent", "select traps.upsert_concepts($1::jsonb)", [
    JSON.stringify([before, later, never]),
  ]);
  const legacy = (
    await entries("release-hold-legacy", [body("HL-0", before, ["image_ref"])])
  )["HL-0"];
  await approve(legacy);
  await attest(legacy);
  const initialRelease = (await releaseDb([legacy])).rows[0].r;
  await db.exec(await sql(`postgres/migrations/${migration}`));
  for (const f of files)
    if (f > migration) await db.exec(await sql(`postgres/migrations/${f}`));
  const active = async () =>
    (await db.query("select release_id from gate.active_release")).rows[0]
      .release_id;
  const audit = await sql("ops/assert_release_dispositions.sql");
  assert.equal(await active(), initialRelease);
  assert.deepEqual(
    (await db.query(audit)).rows.map((r) => r.blockers),
    [["image_ref"]],
  );
  assert.equal((await holds({ client: db, lead }))[0].active, true);
  assert.equal((await status({ client: db, lead })).blockedActive, 1);
  await assert.rejects(holds({ client: db, lead: learner }), {
    userError: true,
  });
  await assert.rejects(releaseDb([legacy]), { code: "55000" });
  await assert.rejects(lookup("legacy", dr1), { code: "42501" });

  const v = await entries("release-hold-fixtures", [
    body("HL-1", later),
    body("HL-2", never, ["key_doubtful", "multi_key"]),
    body("HL-3", never, ["image_ref"]),
    body("HL-4", never, ["held_clinical"]),
    body("HL-5", never, ["chatgpt_clinical_gate"], "A"),
    body("HL-6", never, ["key_doubtful"]),
  ]);
  const queued = (
    await as(
      ai,
      "recall_ai_reviewer",
      "select version_id from study_api.ai_review_queue(25)",
    )
  ).rows.map((r) => r.version_id);
  assert.deepEqual(queued, [v["HL-1"]]);
  await assert.rejects(
    as(
      ai,
      "recall_ai_reviewer",
      "select study_api.submit_ai_review($1,'approve','Fixture',0)",
      [v["HL-2"]],
    ),
    { code: "55000" },
  );
  await assert.rejects(
    resolve({
      client: db,
      lead,
      version: v["HL-2"],
      flag: "key_doubtful",
      evidence: "Checked against fictional evidence.",
    }),
    { code: "55000" },
  );
  await assert.rejects(
    resolve({
      client: db,
      lead,
      version: v["HL-3"],
      flag: "image_ref",
      evidence: "Fixture evidence.",
    }),
    { userError: true },
  );

  for (const name of ["HL-1", "HL-2", "HL-3", "HL-4", "HL-6"]) {
    await approve(v[name]);
    await attest(v[name]);
  }
  await approve(v["HL-5"]);
  // Tier A also needs a lead review before a separate adjudication can be filed.
  await assert.rejects(
    resolve({
      client: db,
      lead,
      version: v["HL-5"],
      flag: "chatgpt_clinical_gate",
      evidence: "Fixture clinical review.",
    }),
    { code: "55000" },
  );
  await assert.rejects(releaseDb([v["HL-1"], v["HL-2"]]), { code: "55000" });
  await assert.rejects(releaseDb([v["HL-3"]]), { code: "55000" });
  await assert.rejects(releaseDb([v["HL-4"]]), { code: "55000" });
  assert.equal(await active(), initialRelease);

  const plan = await planRelease(db);
  assert.deepEqual(plan.versions, [v["HL-1"]]);
  assert.equal(plan.droppedHeld, 1);
  const dry = await release({ client: db, lead, dryRun: true });
  assert.equal(dry.confirmPhrase, "RELEASE 1; DROP 1 HELD");
  await assert.rejects(release({ client: db, lead, confirm: "RELEASE 1" }), {
    userError: true,
  });
  assert.equal(await active(), initialRelease);
  assert.deepEqual(await lookup("new fictional label"), []);
  await release({ client: db, lead, confirm: dry.confirmPhrase });
  assert.deepEqual(await lookup("new fictional label alias"), [
    { id: later.conceptId, t: later.title, s: later.subject, a: [] },
  ]);
  assert.deepEqual(await lookup("unreleased fictional"), []);
  assert.deepEqual(await lookup("legacy fictional"), []);
  assert.equal((await db.query(audit)).rows.length, 0);
  assert.equal(
    Number((await db.query("select traps.published_drift() as n")).rows[0].n),
    0,
  );

  const evidence =
    "Checked this exact fixture version; two clinicians affirmed.";
  await assert.rejects(
    resolve({
      client: db,
      lead: learner,
      version: v["HL-2"],
      flag: "key_doubtful",
      evidence,
    }),
    { code: "42501" },
  );
  await resolve({
    client: db,
    lead,
    version: v["HL-2"],
    flag: "key_doubtful",
    evidence,
  });
  await assert.rejects(releaseDb([v["HL-2"]]), { code: "55000" });
  await resolve({
    client: db,
    lead,
    version: v["HL-2"],
    flag: "multi_key",
    evidence,
  });
  assert.ok((await planRelease(db)).versions.includes(v["HL-2"]));
  assert.ok(
    !(await planRelease(db)).versions.includes(v["HL-6"]),
    "a disposition never transfers to another version",
  );
  assert.deepEqual(
    await lookup("unreleased fictional"),
    [],
    "approved is not the same as released",
  );
});
