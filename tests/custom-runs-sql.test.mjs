import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";

const DENIED = { code: "42501" };
const INVALID = { code: "22023" };
const STATE_ERR = { code: "55000" };

const CONCEPTS = [
  {
    conceptId: "MED-cr-1",
    subject: "Medicine",
    title: "Medicine Custom Run 1",
    aliases: [],
  },
  {
    conceptId: "PHR-cr-1",
    subject: "Pharmacology",
    title: "Pharmacology Custom Run 1",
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
  ...[1, 2, 3, 4, 5].map((n) => mkQ(`MED-cr-1-q${n}`, "MED-cr-1")),
  ...[1, 2, 3].map((n) => mkQ(`PHR-cr-1-q${n}`, "PHR-cr-1")),
];

test("server-backed custom runs SQL: lifecycle, ownership, validation, and paging resume", async (t) => {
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
  const s1 = await newId("student");
  const s2 = await newId("student");

  // Seed 8 released questions (5 Medicine, 3 Pharmacology)
  await as(agent, "recall_agent", "select traps.upsert_concepts($1::jsonb)", [
    JSON.stringify(CONCEPTS),
  ]);
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    ["custom-runs-fixture", JSON.stringify(ENTRIES)],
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

  // 1. Create active custom run with generated seed
  const run1 = await call(
    s1,
    "traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)",
    [["Medicine", "Pharmacology"], ["unseen"], "any", 20, null],
  );
  assert.match(run1.runId, /^[0-9a-f-]{36}$/);
  assert.match(run1.seed, /^[0-9a-f]{32}$/);
  assert.deepEqual(run1.subjects, ["Medicine", "Pharmacology"]);
  assert.deepEqual(run1.sources, ["unseen"]);
  assert.equal(run1.difficulty, "any");
  assert.equal(run1.checkpointSize, 20);
  assert.equal(run1.status, "active");
  assert.equal(run1.answeredCount, 0);
  assert.equal(run1.correctCount, 0);
  assert.equal(run1.resumeHash, null);
  assert.equal(run1.resumeItemId, null);

  // 2. Fetch page 1 via bank_page using run1.seed, advance to item 3, persist cursor, and resume at item 4
  const page1 = await call(
    s1,
    "traps.bank_page($1::text[],$2,$3::text[],$4,$5,$6,$7::uuid,$8)",
    [
      run1.subjects,
      null,
      run1.sources,
      run1.difficulty,
      run1.seed,
      null,
      null,
      8,
    ],
  );
  assert.equal(page1.items.length, 8);
  const thirdItem = page1.items[2];
  const fourthItem = page1.items[3];

  const updated1 = await call(
    s1,
    "traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6)",
    [run1.runId, thirdItem.posHash, thirdItem.itemId, 3, 2, null],
  );
  assert.equal(updated1.answeredCount, 3);
  assert.equal(updated1.correctCount, 2);
  assert.equal(updated1.resumeHash, thirdItem.posHash);
  assert.equal(updated1.resumeItemId, thirdItem.itemId);
  assert.equal(updated1.status, "active");

  const reloaded = await call(s1, "traps.get_custom_run($1::uuid)", [
    run1.runId,
  ]);
  assert.equal(reloaded.resumeHash, thirdItem.posHash);
  assert.equal(reloaded.resumeItemId, thirdItem.itemId);
  assert.equal(reloaded.answeredCount, 3);

  const resumedPage = await call(
    s1,
    "traps.bank_page($1::text[],$2,$3::text[],$4,$5,$6,$7::uuid,$8)",
    [
      reloaded.subjects,
      null,
      reloaded.sources,
      reloaded.difficulty,
      reloaded.seed,
      reloaded.resumeHash,
      reloaded.resumeItemId,
      8,
    ],
  );
  assert.equal(resumedPage.items.length, 5);
  assert.equal(resumedPage.items[0].itemId, fourthItem.itemId);

  // 3. Complete run1 and verify status cannot be downgraded back to active
  const completed1 = await call(
    s1,
    "traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6)",
    [
      run1.runId,
      page1.items[7].posHash,
      page1.items[7].itemId,
      8,
      6,
      "completed",
    ],
  );
  assert.equal(completed1.status, "completed");
  assert.ok(completed1.completedAt);

  const stillCompleted = await call(
    s1,
    "traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6)",
    [run1.runId, page1.items[7].posHash, page1.items[7].itemId, 8, 6, "active"],
  );
  assert.equal(stillCompleted.status, "completed");

  // 4. Create a second run and verify recent_custom_runs ordering and dismiss
  const run2 = await call(
    s1,
    "traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)",
    [null, ["all"], "hard", 10, "abcdef0123456789abcdef0123456789"],
  );
  const recent = await call(s1, "traps.recent_custom_runs($1)", [5]);
  assert.equal(recent.length, 2);
  assert.equal(recent[0].runId, run2.runId);
  assert.equal(recent[1].runId, run1.runId);

  // 5. Cross-student ownership isolation & role enforcement
  assert.equal(
    await call(s2, "traps.get_custom_run($1::uuid)", [run2.runId]),
    null,
  );
  assert.deepEqual(await call(s2, "traps.recent_custom_runs($1)", [5]), []);
  await assert.rejects(
    () =>
      call(s2, "traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6)", [
        run2.runId,
        null,
        null,
        1,
        1,
        null,
      ]),
    STATE_ERR,
  );
  await assert.rejects(
    () => call(s2, "traps.dismiss_custom_run($1::uuid)", [run2.runId]),
    STATE_ERR,
  );
  await assert.rejects(
    () =>
      call(rev1, "traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)", [
        null,
        ["all"],
        "any",
        20,
        null,
      ]),
    DENIED,
  );
  await assert.rejects(
    () => call(rev1, "traps.recent_custom_runs($1)", [5]),
    DENIED,
  );
  await assert.rejects(
    () => call(lead, "traps.get_custom_run($1::uuid)", [run2.runId]),
    DENIED,
  );

  // 6. Dismiss run2 and verify it disappears from get_custom_run and recent_custom_runs
  const dismissed = await call(s1, "traps.dismiss_custom_run($1::uuid)", [
    run2.runId,
  ]);
  assert.equal(dismissed, true);
  assert.equal(
    await call(s1, "traps.get_custom_run($1::uuid)", [run2.runId]),
    null,
  );
  const recentAfterDismiss = await call(
    s1,
    "traps.recent_custom_runs($1)",
    [5],
  );
  assert.equal(recentAfterDismiss.length, 1);
  assert.equal(recentAfterDismiss[0].runId, run1.runId);

  // 7. Validation checks (invalid seed, cursor, sources, difficulty, checkpoint size, counters)
  await assert.rejects(
    () =>
      call(s1, "traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)", [
        null,
        ["all"],
        "any",
        20,
        "not-a-hex-seed",
      ]),
    INVALID,
  );
  await assert.rejects(
    () =>
      call(s1, "traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)", [
        null,
        ["bogus"],
        "any",
        20,
        null,
      ]),
    INVALID,
  );
  await assert.rejects(
    () =>
      call(s1, "traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)", [
        null,
        ["all"],
        "extreme",
        20,
        null,
      ]),
    INVALID,
  );
  await assert.rejects(
    () =>
      call(s1, "traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)", [
        null,
        ["all"],
        "any",
        15,
        null,
      ]),
    INVALID,
  );
  await assert.rejects(
    () =>
      call(s1, "traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6)", [
        run1.runId,
        "bad-hash",
        thirdItem.itemId,
        1,
        1,
        null,
      ]),
    INVALID,
  );
  await assert.rejects(
    () =>
      call(s1, "traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6)", [
        run1.runId,
        thirdItem.posHash,
        null,
        1,
        1,
        null,
      ]),
    INVALID,
  );
  await assert.rejects(
    () =>
      call(s1, "traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6)", [
        run1.runId,
        null,
        null,
        3,
        4,
        null,
      ]),
    INVALID,
  );
  await assert.rejects(
    () =>
      call(s1, "traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6)", [
        run1.runId,
        null,
        null,
        -1,
        0,
        null,
      ]),
    INVALID,
  );
  await assert.rejects(
    () =>
      call(s1, "traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6)", [
        run1.runId,
        null,
        null,
        1,
        1,
        "paused",
      ]),
    INVALID,
  );

  // 8. delete_my_data removes student 1's custom runs without affecting student 2
  const s2Run = await call(
    s2,
    "traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)",
    [null, ["all"], "any", 20, null],
  );
  await call(s1, "traps.delete_my_data()");
  assert.deepEqual(await call(s1, "traps.recent_custom_runs($1)", [5]), []);
  assert.equal(
    (await call(s2, "traps.get_custom_run($1::uuid)", [s2Run.runId])).runId,
    s2Run.runId,
  );
});
