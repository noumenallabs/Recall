import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const denied = { code: "55000" };
const sourceHold = "medmcqa_not_reworded";
const entry = (itemId, fields = {}) => ({
  kind: "question",
  tier: "C",
  body: {
    itemId,
    conceptId: "MED-medmcqa-gate-fixture",
    title: "Synthetic test item",
    stem: "Synthetic test stem?",
    options: [
      { text: "Fixture A", rationale: "Fixture explanation A." },
      { text: "Fixture B", rationale: "Fixture explanation B." },
    ],
    answerIndex: 0,
    anchors: [],
    ...fields,
  },
});

test("MedMCQA reaches release only when reworded and fully explained", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  for (const f of (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(await readFile(`postgres/migrations/${f}`, "utf8"));
  }
  const as = (who, role, q, p = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: who }),
      ]);
      return tx.query(q, p);
    });
  const member = async (role, model = null) => {
    const id = crypto.randomUUID();
    await db.query(
      'insert into recall_auth."user" (id,name,email) values ($1,$2,$3)',
      [id, role, `${id}@example.test`],
    );
    await db.query(
      "insert into gate.members(user_id,role,model,credential_verified_at) values ($1,$2,$3,now())",
      [id, role, model],
    );
    return id;
  };
  const agent = await member("agent_service"),
    lead = await member("lead_reviewer");
  const ai = await member("ai_reviewer", "claude-opus-5-5");
  const clinicians = [await member("reviewer"), await member("reviewer")];
  const ordinary = entry("QA-ordinary");
  const complete = entry("QA-s222", { provenance: { sourceId: "S222" } });
  const incomplete = entry("QA-medmcqa", {
    provenance: { batch: "medmcqa" },
    flags: ["key_unverified"],
    options: [
      { text: "Fixture A", rationale: " \t\n" },
      { text: "Fixture B", rationale: "Fixture explanation B." },
    ],
  });
  const card = {
    kind: "note",
    tier: "C",
    body: {
      itemId: "C-MED-medmcqa-gate-fixture",
      conceptId: "MED-medmcqa-gate-fixture",
      title: "Synthetic card",
      core: "Synthetic core.",
      trap: "Synthetic trap.",
      sourceIds: [],
      anchors: [],
      provenance: { cardFor: "medmcqa" },
    },
  };
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1,$2::jsonb)",
    [
      "medmcqa-gate-fixture",
      JSON.stringify([card, ordinary, complete, incomplete]),
    ],
  );
  const { rows } =
    await db.query(`select e.record_key, e.item_id, e.version_id, gate.release_blockers(v.id,v.body) blockers
    from gate.draft_packet_entries e join gate.versions v on v.id=e.version_id where e.packet_key='medmcqa-gate-fixture'`);
  const [base, clean, held, note] = [
    "QA-ordinary",
    "QA-s222",
    "QA-medmcqa",
    "C-MED-medmcqa-gate-fixture",
  ].map((id) => rows.find((r) => r.record_key === id));
  assert.deepEqual(
    note.blockers,
    [],
    "a card made for MedMCQA is original text and needs no rewording",
  );
  assert.deepEqual(base.blockers, []);
  assert.deepEqual(clean.blockers, [sourceHold]);
  assert.deepEqual(held.blockers, [
    "key_unverified",
    sourceHold,
    "missing_option_rationale",
  ]);
  const queue = await as(
    ai,
    "recall_ai_reviewer",
    "select version_id from study_api.ai_review_queue(25)",
  );
  assert.deepEqual(
    queue.rows.map((r) => r.version_id).sort(),
    [base.version_id, note.version_id].sort(),
  );
  await assert.rejects(
    as(
      ai,
      "recall_ai_reviewer",
      "select study_api.submit_ai_review($1,'approve','Fixture review',0)",
      [clean.version_id],
    ),
    { ...denied, message: /unresolved release flags/ },
  );
  const corrected = { ...complete.body, title: "Revised fixture" };
  const { provenance, ...untagged } = corrected;
  const revise = (b) =>
    as(
      lead,
      "recall_lead",
      "select study_api.revise_in_review($1,$2,$3::jsonb,$4) as v",
      [
        clean.item_id,
        clean.version_id,
        JSON.stringify(b),
        "Synthetic correction",
      ],
    );
  await assert.rejects(revise(untagged), {
    ...denied,
    message: /provenance must be retained/,
  });
  const current = (await revise(corrected)).rows[0].v;
  const mark = async (v) => {
    for (const reviewer of clinicians)
      await as(
        reviewer,
        "recall_web",
        "select study_api.submit_review($1,'approve','Synthetic review',array[true,true,true],30)",
        [v],
      );
    await as(
      lead,
      "recall_lead",
      "select study_api.attest_rights($1,'Synthetic evidence for a single version')",
      [v],
    );
  };
  await mark(base.version_id);
  await mark(current);
  const release = (versions) =>
    as(lead, "recall_lead", "select study_api.release($1::uuid[]) as r", [
      versions,
    ]);
  await assert.rejects(release([base.version_id, current]), denied);

  // Reworded with every option explained: no MedMCQA hold, so it can be AI-reviewed and released.
  const reworded = (
    await as(
      lead,
      "recall_lead",
      "select study_api.revise_approved($1,$2,$3::jsonb,$4) as v",
      [
        clean.item_id,
        current,
        JSON.stringify({ ...corrected, flags: ["reworded"] }),
        "Synthetic rewrite",
      ],
    )
  ).rows[0].v;
  const after = await db.query(
    "select gate.release_blockers(v.id,v.body) b from gate.versions v where v.id=$1",
    [reworded],
  );
  assert.deepEqual(after.rows[0].b, []);
  const queued = await as(
    ai,
    "recall_ai_reviewer",
    "select version_id from study_api.ai_review_queue(25)",
  );
  assert.ok(queued.rows.some((r) => r.version_id === reworded));
  await mark(reworded);
  await mark(note.version_id);
  const expected = (await release([base.version_id, reworded, note.version_id]))
    .rows[0].r;
  const released = await db.query(
    "select version_id from gate.release_items where release_id=$1 order by version_id",
    [expected],
  );
  assert.deepEqual(
    released.rows.map((r) => r.version_id).sort(),
    [base.version_id, reworded, note.version_id].sort(),
  );

  // The owner switch takes MedMCQA questions and cards out of what students see, and puts them back.
  const shown = async () =>
    (
      await db.query("select item_id from traps.published order by item_id")
    ).rows
      .map((r) => r.item_id)
      .sort();
  const everything = [base.item_id, clean.item_id, note.item_id].sort();
  assert.deepEqual(await shown(), everything);
  await assert.rejects(
    as(lead, "recall_lead", "update gate.medmcqa_switch set enabled=false"),
    { code: "42501" },
  );
  await db.query(
    "update gate.medmcqa_switch set enabled=false, changed_at=clock_timestamp(), note='fixture off'",
  );
  assert.deepEqual(
    await shown(),
    [base.item_id],
    "only the original bank stays",
  );
  assert.equal(
    Number((await db.query("select traps.published_drift() n")).rows[0].n),
    0,
  );
  await db.query(
    "update gate.medmcqa_switch set enabled=true, changed_at=clock_timestamp(), note='fixture on'",
  );
  assert.deepEqual(await shown(), everything);
  await db.query("delete from gate.medmcqa_switch");
  assert.deepEqual(
    await shown(),
    everything,
    "a missing switch row counts as on",
  );

  // The reworded flag alone does not clear a missing explanation or an unverified key.
  const stillHeld = await db.query(
    "select gate.release_blockers(null,$1::jsonb) b",
    [
      JSON.stringify({
        ...incomplete.body,
        flags: ["key_unverified", "reworded"],
      }),
    ],
  );
  assert.deepEqual(stillHeld.rows[0].b, [
    "key_unverified",
    "missing_option_rationale",
  ]);
});
