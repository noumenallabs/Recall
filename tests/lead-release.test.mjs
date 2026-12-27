import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  attest,
  parseArgs,
  planRelease,
  release,
  status,
} from "../ops/lead-release.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FIRST = "MED-lead-first";
const SECOND = "MED-lead-second";
const EVIDENCE = "Synthetic fixture rights reference for the test suite";

const card = (conceptId) => ({
  kind: "note",
  tier: "C",
  body: {
    itemId: `C-${conceptId}`,
    conceptId,
    title: `Card ${conceptId}`,
    core: "Core.",
    trap: "Trap.",
    anchors: [],
  },
});
const question = (itemId, conceptId) => ({
  kind: "question",
  tier: "C",
  body: {
    itemId,
    conceptId,
    title: `Question ${itemId}`,
    stem: "Synthetic stem?",
    options: [
      { text: "A", rationale: "a" },
      { text: "B", rationale: "b" },
    ],
    answerIndex: 0,
    anchors: [],
  },
});

async function migratedDb() {
  const db = new PGlite();
  await db.exec(
    await readFile(path.join(root, "postgres/bootstrap-roles.sql"), "utf8"),
  );
  const files = (await readdir(path.join(root, "postgres/migrations")))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const f of files)
    await db.exec(
      await readFile(path.join(root, "postgres/migrations", f), "utf8"),
    );
  return db;
}

test("lead release tool: attest and release through the database rules", async (t) => {
  const db = await migratedDb();
  t.after(async () => {
    assert.equal(
      Number((await db.query("select traps.published_drift() as n")).rows[0].n),
      0,
      "traps.published drifted from the release gate",
    );
    await db.close();
  });

  // Runs one statement as an app role, with the JWT subject set to who.
  const as = (who, role, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: who }),
      ]);
      return tx.query(sql, args);
    });
  // Creates a verified member and its auth user row (readiness joins recall_auth."user").
  const member = async (role) => {
    const id = crypto.randomUUID();
    await db.query(
      'insert into recall_auth."user" (id, name, email) values ($1, $2, $3)',
      [id, role, `${id}@example.test`],
    );
    await db.query(
      "insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())",
      [id, role],
    );
    return id;
  };
  const agent = await member("agent_service");
  const rev1 = await member("reviewer");
  const rev2 = await member("reviewer");
  const lead = await member("lead_reviewer");
  const student = await member("student");

  const importPacket = (key, entries) =>
    as(
      agent,
      "recall_agent",
      "select * from study_api.import_draft_packet($1, $2::jsonb)",
      [key, JSON.stringify(entries)],
    );
  const versionsOf = async (key) =>
    (
      await db.query(
        "select e.version_id from gate.draft_packet_entries e where e.packet_key = $1 order by e.record_key",
        [key],
      )
    ).rows.map((r) => r.version_id);
  const approveAll = async (key) => {
    for (const v of await versionsOf(key)) {
      for (const reviewer of [rev1, rev2]) {
        await as(
          reviewer,
          "recall_web",
          "select study_api.submit_review($1, $2, $3, array[true,true,true], 14)",
          [v, "approve", "Fixture rationale"],
        );
      }
    }
  };
  const count = async (sql) => (await db.query(sql)).rows[0].n;
  const releaseCount = () =>
    count("select count(*)::int as n from gate.releases");
  const attestedCount = () =>
    count("select count(*)::int as n from gate.rights_attestations");
  const publishedIds = async () =>
    (
      await as(
        student,
        "recall_student",
        "select item_id from study_api.published()",
      )
    ).rows
      .map((r) => r.item_id)
      .sort();
  const ids = async (key) =>
    (
      await db.query(
        "select item_id from gate.draft_packet_entries where packet_key = $1",
        [key],
      )
    ).rows.map((r) => r.item_id);

  await t.test(
    "argument parsing refuses flags that do not belong to the subcommand",
    () => {
      const base = [
        "--db",
        "postgres://owner@localhost/db",
        "--lead",
        crypto.randomUUID(),
      ];
      assert.throws(() => parseArgs(["status", ...base, "--dry-run"]), {
        userError: true,
      });
      assert.throws(
        () => parseArgs(["release", ...base, "--evidence", "text here"]),
        { userError: true },
      );
      assert.throws(
        () => parseArgs(["attest", ...base, "--confirm", "RELEASE 1"]),
        { userError: true },
      );
      assert.throws(
        () =>
          parseArgs([
            "release",
            "--db",
            "postgres://owner@localhost/db",
            "--lead",
            "not-a-uuid",
          ]),
        { userError: true },
      );
      assert.equal(
        parseArgs(["release", ...base, "--confirm", "RELEASE 3"]).confirm,
        "RELEASE 3",
      );
    },
  );

  await t.test(
    "a fixture concept with a card and two questions gets two approvals each",
    async () => {
      await importPacket("lead-first", [
        { ...card(FIRST) },
        { ...question("LQ1", FIRST) },
        { ...question("LQ2", FIRST) },
      ]);
      await approveAll("lead-first");
      assert.equal(
        await count(
          "select count(*)::int as n from gate.status where status = 'approved'",
        ),
        3,
      );
    },
  );

  await t.test(
    "status reads readiness as the lead and counts missing rights",
    async () => {
      const s = await status({ client: db, lead });
      assert.equal(s.approved, 3);
      assert.equal(s.missingRights, 3);
      assert.equal(s.eligible, 0);
      assert.equal(s.listedMissingRights, 3);
      assert.equal(s.agree, true);
      await assert.rejects(status({ client: db, lead: student }), {
        code: "42501",
      });
    },
  );

  await t.test(
    "attest refuses missing evidence, bad selections, and a dry run writes nothing",
    async () => {
      await assert.rejects(attest({ client: db, lead, concepts: [FIRST] }), {
        userError: true,
      });
      await assert.rejects(
        attest({ client: db, lead, evidence: "   ", concepts: [FIRST] }),
        { userError: true },
      );
      await assert.rejects(attest({ client: db, lead, evidence: EVIDENCE }), {
        userError: true,
      });
      await assert.rejects(
        attest({
          client: db,
          lead,
          evidence: EVIDENCE,
          concepts: [FIRST],
          allApproved: true,
        }),
        { userError: true },
      );
      const dry = await attest({
        client: db,
        lead,
        evidence: EVIDENCE,
        concepts: [FIRST],
        dryRun: true,
      });
      assert.equal(dry.candidates, 3);
      assert.equal(await attestedCount(), 0);
    },
  );

  await t.test(
    "attest via the tool records rights for the selected approved versions",
    async () => {
      const r = await attest({
        client: db,
        lead,
        evidence: EVIDENCE,
        concepts: [FIRST],
      });
      assert.equal(r.attested, 3);
      assert.equal(await attestedCount(), 3);
      assert.equal(
        (
          await attest({
            client: db,
            lead,
            evidence: EVIDENCE,
            concepts: [FIRST],
          })
        ).candidates,
        0,
      );
    },
  );

  await t.test(
    "release: dry run shows the count; a wrong confirm is refused; the right one releases",
    async () => {
      const dry = await release({ client: db, lead, dryRun: true });
      assert.equal(dry.count, 3);
      assert.equal(dry.confirmPhrase, "RELEASE 3");
      assert.equal(await releaseCount(), 0);

      await assert.rejects(
        release({ client: db, lead, confirm: "RELEASE 2" }),
        { userError: true },
      );
      await assert.rejects(
        release({ client: db, lead, confirm: "release 3" }),
        { userError: true },
      );
      await assert.rejects(release({ client: db, lead }), { userError: true });
      assert.equal(await releaseCount(), 0);

      const r = await release({ client: db, lead, confirm: "RELEASE 3" });
      assert.equal(typeof r.releaseId, "string");
      assert.equal(await releaseCount(), 1);
      assert.deepEqual(await publishedIds(), (await ids("lead-first")).sort());
    },
  );

  await t.test(
    "a second release keeps the earlier items published; a non-lead uuid is refused by the database",
    async () => {
      await importPacket("lead-second", [
        { ...card(SECOND) },
        { ...question("LQ3", SECOND) },
      ]);
      await approveAll("lead-second");
      assert.equal((await status({ client: db, lead })).missingRights, 2);

      // The student uuid is not a lead, so the database refuses attest_rights.
      await assert.rejects(
        attest({
          client: db,
          lead: student,
          evidence: EVIDENCE,
          allApproved: true,
        }),
        { code: "42501" },
      );
      assert.equal(await attestedCount(), 3);

      assert.equal(
        (
          await attest({
            client: db,
            lead,
            evidence: EVIDENCE,
            allApproved: true,
          })
        ).attested,
        2,
      );
      const plan = await planRelease(db);
      assert.deepEqual([plan.kept, plan.added, plan.dropped], [3, 2, 0]);
      await assert.rejects(
        release({ client: db, lead, confirm: "RELEASE 4" }),
        { userError: true },
      );

      await assert.rejects(
        release({ client: db, lead: student, confirm: "RELEASE 5" }),
        { code: "42501" },
      );
      assert.equal(await releaseCount(), 1);

      await release({ client: db, lead, confirm: "RELEASE 5" });
      assert.equal(await releaseCount(), 2);
      const published = await publishedIds();
      assert.equal(published.length, 5);
      for (const id of await ids("lead-first"))
        assert.ok(published.includes(id));
      const s = await status({ client: db, lead });
      assert.deepEqual([s.released, s.eligible, s.missingRights], [5, 5, 0]);
    },
  );

  await t.test(
    "the published-integrity assertion returns no rows, and flags a quarantined release item",
    async () => {
      const sql = await readFile(
        path.join(root, "ops/assert_published_integrity.sql"),
        "utf8",
      );
      assert.equal((await db.query(sql)).rows.length, 0);
      const [quarantined] = await ids("lead-second");
      await db.query(
        "update gate.items set quarantined_at = now() where id = $1",
        [quarantined],
      );
      assert.equal((await db.query(sql)).rows.length, 1);
    },
  );
});

test("lead release tool: a verified admin runs status, attest and release; a student does not", async (t) => {
  const db = await migratedDb();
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
  const agent = await member("agent_service");
  const rev1 = await member("reviewer");
  const rev2 = await member("reviewer");
  const admin = await member("admin");
  const student = await member("student");
  const aiA = await member("ai_reviewer", "claude-opus-5-5");
  const aiB = await member("ai_reviewer", "claude-sonnet-5-5");

  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    [
      "admin-release-1",
      JSON.stringify([
        {
          kind: "note",
          tier: "C",
          body: {
            itemId: "ADM-N1",
            conceptId: "MED-admin",
            title: "Admin card",
            core: "Core.",
            trap: "Trap.",
            anchors: [],
          },
        },
        {
          kind: "question",
          tier: "C",
          body: {
            itemId: "ADM-Q1",
            conceptId: "MED-admin",
            title: "Admin question",
            stem: "Synthetic stem?",
            options: [
              { text: "A", rationale: "a" },
              { text: "B", rationale: "b" },
            ],
            answerIndex: 1,
            anchors: [],
          },
        },
      ]),
    ],
  );
  const versions = (
    await db.query(
      "select version_id from gate.draft_packet_entries where packet_key = $1 order by record_key",
      ["admin-release-1"],
    )
  ).rows.map((r) => r.version_id);
  const [noteV, questionV] = versions;
  // The question is approved by two distinct AI models; the note by two humans.
  for (const v of versions.slice(1))
    await as(
      aiA,
      "recall_ai_reviewer",
      "select study_api.submit_ai_review($1, $2, $3, $4)",
      [v, "approve", "Fixture", 1],
    );
  for (const v of versions.slice(1))
    await as(
      aiB,
      "recall_ai_reviewer",
      "select study_api.submit_ai_review($1, $2, $3, $4)",
      [v, "approve", "Fixture", 1],
    );
  for (const reviewer of [rev1, rev2])
    await as(
      reviewer,
      "recall_web",
      "select study_api.submit_review($1, $2, $3, array[true,true,true], 14)",
      [noteV, "approve", "Fixture"],
    );

  await t.test(
    "status runs for an admin and counts the approved versions",
    async () => {
      const s = await status({ client: db, lead: admin });
      assert.equal(s.approved, 2);
      assert.equal(s.missingRights, 2);
      await assert.rejects(status({ client: db, lead: student }), {
        code: "42501",
      });
    },
  );

  await t.test(
    "an admin attests rights; a student is refused by the database",
    async () => {
      await assert.rejects(
        attest({
          client: db,
          lead: student,
          evidence: EVIDENCE,
          allApproved: true,
        }),
        { code: "42501" },
      );
      assert.equal(
        (
          await attest({
            client: db,
            lead: admin,
            evidence: EVIDENCE,
            allApproved: true,
          })
        ).attested,
        2,
      );
      assert.equal((await status({ client: db, lead: admin })).eligible, 2);
    },
  );

  await t.test(
    "an admin releases with the confirmation phrase; the phrase is still required",
    async () => {
      await assert.rejects(
        release({ client: db, lead: admin, confirm: "RELEASE 1" }),
        { userError: true },
      );
      await assert.rejects(
        release({ client: db, lead: student, confirm: "RELEASE 2" }),
        { code: "42501" },
      );
      const r = await release({
        client: db,
        lead: admin,
        confirm: "RELEASE 2",
      });
      assert.equal(typeof r.releaseId, "string");
      const published = (
        await as(
          student,
          "recall_student",
          "select item_id from study_api.published()",
        )
      ).rows.map((x) => x.item_id);
      assert.equal(published.length, 2);
      assert.equal((await db.query(integritySql())).rows.length, 0);
    },
  );
});

function integritySql() {
  return readFileSync(
    path.join(root, "ops/assert_published_integrity.sql"),
    "utf8",
  );
}
