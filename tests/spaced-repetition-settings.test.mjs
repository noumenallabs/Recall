import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { describe, it, test } from "node:test";
import { buildCountdownPlan } from "../lib/countdown-planner.mjs";

async function loadMigrations(db) {
  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  const files = (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`postgres/migrations/${file}`, "utf8"));
  }
}

async function seedQuestions(db, count, subject = "Pharmacology") {
  const mkActor = async (role) => {
    const id = crypto.randomUUID();
    await db.query(
      "insert into gate.members(user_id, role, credential_verified_at) values($1, $2, now())",
      [id, role],
    );
    return id;
  };
  const agent = await mkActor("agent_service");
  const rev1 = await mkActor("reviewer");
  const rev2 = await mkActor("reviewer");
  const lead = await mkActor("lead_reviewer");

  const runAs = (who, role, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: who }),
      ]);
      return tx.query(sql, args);
    });

  const conceptId = `PHA-sr-test-${crypto.randomUUID().slice(0, 8)}`;
  const concepts = [
    {
      conceptId,
      subject,
      title: "Spaced Repetition Test Concept",
      aliases: [],
    },
  ];
  const entries = [
    {
      kind: "note",
      tier: "C",
      body: {
        itemId: `C-${conceptId}`,
        conceptId,
        title: "Spaced Repetition Test Concept",
        core: "Core.",
        trap: "Trap.",
        anchors: [],
      },
    },
    ...Array.from({ length: count }, (_, i) => ({
      kind: "question",
      tier: "C",
      body: {
        itemId: `${conceptId}-q${i + 1}`,
        conceptId,
        title: `SR Test Question ${i + 1}`,
        stem: `Clinical vignette #${i + 1} testing spaced repetition caps and leech rules.`,
        options: [
          { text: "Option A", rationale: "Wrong rationale A" },
          { text: "Option B", rationale: "Correct rationale B" },
          { text: "Option C", rationale: "Wrong rationale C" },
          { text: "Option D", rationale: "Wrong rationale D" },
        ],
        answerIndex: 1,
        anchors: [],
      },
    })),
  ];

  await runAs(
    agent,
    "recall_agent",
    "select traps.upsert_concepts($1::jsonb)",
    [JSON.stringify(concepts)],
  );
  await runAs(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    ["sr-settings-fixture", JSON.stringify(entries)],
  );
  const packetRows = (
    await db.query("select item_id, version_id from gate.draft_packet_entries")
  ).rows;
  const versions = packetRows.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2]) {
      await runAs(
        r,
        "recall_web",
        "select study_api.submit_review($1, $2, $3, array[true,true,true], 14)",
        [v, "approve", "Reviewed"],
      );
    }
    await runAs(lead, "recall_lead", "select study_api.attest_rights($1, $2)", [
      v,
      "Rights verified",
    ]);
  }
  await runAs(lead, "recall_lead", "select study_api.release($1::uuid[])", [
    versions,
  ]);

  const rows = (
    await db.query(
      "select item_id, version_id, concept_id from traps.published where kind = 'question' and concept_id = $1 order by item_id",
      [conceptId],
    )
  ).rows;
  return rows.map((r) => ({
    itemId: r.item_id,
    versionId: r.version_id,
    conceptId: r.concept_id,
  }));
}

async function asStudent(db, studentId, fn) {
  return db.transaction(async (tx) => {
    await tx.exec("set local role recall_web");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: studentId, role: "authenticated" }),
    ]);
    return fn(tx);
  });
}

describe("countdown-planner explicit daily caps", () => {
  const register = [
    {
      subject: "Pharmacology",
      total: 200,
      unseen: 120,
      slipping: 45,
      holding: 20,
      solid: 15,
    },
    {
      subject: "Pathology",
      total: 200,
      unseen: 100,
      slipping: 25,
      holding: 40,
      solid: 35,
    },
  ];

  it("honors explicit dailyReviewCap and dailyNewCap over the default 60% split", () => {
    const plan = buildCountdownPlan({
      examDate: "2027-06-01",
      today: "2027-05-01",
      dailyMinutes: 60,
      register,
      dueNow: 55,
      dailyReviewCap: 40,
      dailyNewCap: 10,
    });
    assert.equal(plan.hasCustomCaps, true);
    assert.equal(plan.dailyReviewCap, 40);
    assert.equal(plan.dailyNewCap, 10);
    assert.equal(plan.dailyReviewTarget, 40);
    assert.equal(plan.dailyNewTarget, 10);
    assert.equal(plan.dailyTotalTarget, 50);
  });

  it("restores adaptive split when caps are null or omitted", () => {
    const withNull = buildCountdownPlan({
      examDate: "2027-06-01",
      today: "2027-05-01",
      dailyMinutes: 60,
      register,
      dueNow: 55,
      dailyReviewCap: null,
      dailyNewCap: null,
    });
    const omitted = buildCountdownPlan({
      examDate: "2027-06-01",
      today: "2027-05-01",
      dailyMinutes: 60,
      register,
      dueNow: 55,
    });
    assert.equal(withNull.hasCustomCaps, false);
    assert.equal(withNull.dailyReviewTarget, omitted.dailyReviewTarget);
    assert.equal(withNull.dailyNewTarget, omitted.dailyNewTarget);
    assert.equal(withNull.dailyTotalTarget, omitted.dailyTotalTarget);
  });
});

test("SQL: prefs persistence, daily_set explicit caps, desired_retention scaling, and leech handling", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await loadMigrations(db);

  const studentId = crypto.randomUUID();
  await db.query(
    "insert into gate.members(user_id, role, credential_verified_at) values($1, $2, now())",
    [studentId, "student"],
  );

  // Seed 45 questions: 25 due reviews + 20 unseen
  const items = await seedQuestions(db, 45);
  const dueItems = items.slice(0, 25);
  const today = (await db.query("select traps.today() as d")).rows[0].d;

  for (const item of dueItems) {
    await db.query(
      `insert into traps.item_schedule(student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
       values($1, $2, $3, 10, $4::date, 2, 0, now() - interval '10 days')`,
      [studentId, item.itemId, item.conceptId, today],
    );
  }

  // 1. Default study_profile exposes defaults (null caps, 90% retention, 8 lapses, suspend)
  const initialProfile = await asStudent(
    db,
    studentId,
    async (tx) =>
      (await tx.query("select traps.study_profile() as r")).rows[0].r,
  );
  assert.equal(initialProfile.dailyNewCap, null);
  assert.equal(initialProfile.dailyReviewCap, null);
  assert.equal(initialProfile.desiredRetention, 90);
  assert.equal(initialProfile.leechThreshold, 8);
  assert.equal(initialProfile.leechAction, "suspend");

  // 2. Validation rejects out-of-range caps/retention/leech values
  await assert.rejects(
    asStudent(db, studentId, (tx) =>
      tx.query(
        `select traps.set_prefs('neetpg', false, null, 'Asia/Kolkata', false, 'email', 0, 0, 90, 8, 'suspend', true)`,
      ),
    ),
    /invalid preferences/,
  );
  await assert.rejects(
    asStudent(db, studentId, (tx) =>
      tx.query(
        `select traps.set_prefs('neetpg', false, null, 'Asia/Kolkata', false, 'email', 201, 15, 90, 8, 'suspend', true)`,
      ),
    ),
    /invalid preferences/,
  );
  await assert.rejects(
    asStudent(db, studentId, (tx) =>
      tx.query(
        `select traps.set_prefs('neetpg', false, null, 'Asia/Kolkata', false, 'email', 5, 15, 99, 8, 'suspend', true)`,
      ),
    ),
    /invalid preferences/,
  );

  // 3. Explicit caps (new=5, review=15) WITHOUT exam date: daily_set returns at most 15 due and 5 fresh
  await asStudent(db, studentId, (tx) =>
    tx.query(
      `select traps.set_prefs('neetpg', false, null, 'Asia/Kolkata', false, 'email', 5, 15, 90, 8, 'suspend', true)`,
    ),
  );
  const cappedNoExam = await asStudent(
    db,
    studentId,
    async (tx) =>
      (await tx.query("select traps.daily_set(false) as r")).rows[0].r,
  );
  assert.equal(cappedNoExam.due, 15);
  assert.equal(cappedNoExam.fresh, 5);
  assert.equal(cappedNoExam.items.length, 20);

  // 4. Explicit caps (new=5, review=15) WITH exam date: still returns at most 15 due and 5 fresh
  await asStudent(db, studentId, (tx) =>
    tx.query(`select traps.save_planner(($1::date + 30)::date, 120)`, [today]),
  );
  const cappedWithExam = await asStudent(
    db,
    studentId,
    async (tx) =>
      (await tx.query("select traps.daily_set(false) as r")).rows[0].r,
  );
  assert.ok(
    cappedWithExam.due <= 15,
    `expected due <= 15, got ${cappedWithExam.due}`,
  );
  assert.ok(
    cappedWithExam.fresh <= 5,
    `expected fresh <= 5, got ${cappedWithExam.fresh}`,
  );
  assert.equal(cappedWithExam.due, 15);
  assert.ok(cappedWithExam.fresh >= 1);

  // 5. Clearing caps back to NULL restores adaptive planner
  await asStudent(db, studentId, (tx) =>
    tx.query(
      `select traps.set_prefs('neetpg', false, null, 'Asia/Kolkata', false, 'email', null, null, 90, 8, 'suspend', true)`,
    ),
  );
  const clearedProfile = await asStudent(
    db,
    studentId,
    async (tx) =>
      (await tx.query("select traps.study_profile() as r")).rows[0].r,
  );
  assert.equal(clearedProfile.dailyNewCap, null);
  assert.equal(clearedProfile.dailyReviewCap, null);

  // 6. Desired retention scaling: 80% > 90% > 95% on same schedule row, ceiling <= 180
  const sampleItem = dueItems[0];
  const prev90 = await asStudent(
    db,
    studentId,
    async (tx) =>
      (
        await tx.query("select traps.preview_intervals($1::uuid) as r", [
          sampleItem.itemId,
        ])
      ).rows[0].r,
  );
  await asStudent(db, studentId, (tx) =>
    tx.query(
      `select traps.set_prefs('neetpg', false, null, 'Asia/Kolkata', false, 'email', null, null, 80, 8, 'suspend', true)`,
    ),
  );
  const prev80 = await asStudent(
    db,
    studentId,
    async (tx) =>
      (
        await tx.query("select traps.preview_intervals($1::uuid) as r", [
          sampleItem.itemId,
        ])
      ).rows[0].r,
  );
  await asStudent(db, studentId, (tx) =>
    tx.query(
      `select traps.set_prefs('neetpg', false, null, 'Asia/Kolkata', false, 'email', null, null, 95, 8, 'suspend', true)`,
    ),
  );
  const prev95 = await asStudent(
    db,
    studentId,
    async (tx) =>
      (
        await tx.query("select traps.preview_intervals($1::uuid) as r", [
          sampleItem.itemId,
        ])
      ).rows[0].r,
  );
  assert.ok(
    prev80.sure > prev90.sure,
    `expected 80% (${prev80.sure}) > 90% (${prev90.sure})`,
  );
  assert.ok(
    prev95.sure < prev90.sure,
    `expected 95% (${prev95.sure}) < 90% (${prev90.sure})`,
  );
  assert.ok(prev80.sure <= 180);

  // 7. Leech warn mode: warns without suspending
  const leechItem = dueItems[1];
  await db.query(
    `update traps.item_schedule set lapses = 2, last_at = now() - interval '2 days'
     where student_id = $1 and item_id = $2`,
    [studentId, leechItem.itemId],
  );
  await asStudent(db, studentId, (tx) =>
    tx.query(
      `select traps.set_prefs('neetpg', false, null, 'Asia/Kolkata', false, 'email', null, null, 90, 3, 'warn', true)`,
    ),
  );
  const warnAns = await asStudent(
    db,
    studentId,
    async (tx) =>
      (
        await tx.query(
          `select traps.answer($1::uuid, $2::uuid, array[0]::int[], 'sure', 'practice', $3::uuid) as r`,
          [leechItem.itemId, leechItem.versionId, crypto.randomUUID()],
        )
      ).rows[0].r,
  );
  assert.equal(warnAns.correct, false);
  assert.deepEqual(warnAns.leech, {
    status: "warned",
    lapses: 3,
    threshold: 3,
  });
  const pausedAfterWarn = await asStudent(
    db,
    studentId,
    async (tx) =>
      (await tx.query("select traps.suspended_items() as r")).rows[0].r,
  );
  assert.equal(pausedAfterWarn.length, 0);

  // 8. Leech suspend mode: auto-suspends, exposes Leech + lapses in suspended_items, removes from queue,
  //    and un-suspending restores item without deleting lapse history.
  await asStudent(db, studentId, (tx) =>
    tx.query(
      `select traps.set_prefs('neetpg', false, null, 'Asia/Kolkata', false, 'email', null, null, 90, 4, 'suspend', true)`,
    ),
  );
  const suspendAns = await asStudent(
    db,
    studentId,
    async (tx) =>
      (
        await tx.query(
          `select traps.answer($1::uuid, $2::uuid, array[0]::int[], 'sure', 'practice', $3::uuid) as r`,
          [leechItem.itemId, leechItem.versionId, crypto.randomUUID()],
        )
      ).rows[0].r,
  );
  assert.deepEqual(suspendAns.leech, {
    status: "suspended",
    lapses: 4,
    threshold: 4,
  });

  const pausedAfterSuspend = await asStudent(
    db,
    studentId,
    async (tx) =>
      (await tx.query("select traps.suspended_items() as r")).rows[0].r,
  );
  assert.equal(pausedAfterSuspend.length, 1);
  assert.equal(pausedAfterSuspend[0].itemId, leechItem.itemId);
  assert.equal(pausedAfterSuspend[0].suspendReason, "leech");
  assert.equal(pausedAfterSuspend[0].lapses, 4);

  // Item is excluded from slipping queue while suspended
  const slippingWhileSuspended = await asStudent(
    db,
    studentId,
    async (tx) =>
      (await tx.query(`select traps.queue_set('slipping', 50) as r`)).rows[0].r,
  );
  assert.equal(
    slippingWhileSuspended.some((q) => q.itemId === leechItem.itemId),
    false,
  );

  // Un-suspend restores item without deleting lapse history
  await asStudent(db, studentId, (tx) =>
    tx.query("select traps.unsuspend_item($1::uuid)", [leechItem.itemId]),
  );
  const lapsesAfterUnsuspend = (
    await db.query(
      "select lapses from traps.item_schedule where student_id = $1 and item_id = $2",
      [studentId, leechItem.itemId],
    )
  ).rows[0].lapses;
  assert.equal(lapsesAfterUnsuspend, 4);

  // 9. Undo reverts auto-leech suspension
  const undoAns = await asStudent(
    db,
    studentId,
    async (tx) =>
      (
        await tx.query(
          `select traps.answer($1::uuid, $2::uuid, array[0]::int[], 'sure', 'practice', $3::uuid) as r`,
          [leechItem.itemId, leechItem.versionId, crypto.randomUUID()],
        )
      ).rows[0].r,
  );
  assert.equal(undoAns.leech.status, "suspended");
  await asStudent(db, studentId, (tx) =>
    tx.query(`select traps.undo_last_attempt($1::uuid, 'practice')`, [
      leechItem.itemId,
    ]),
  );
  const pausedAfterUndo = await asStudent(
    db,
    studentId,
    async (tx) =>
      (await tx.query("select traps.suspended_items() as r")).rows[0].r,
  );
  assert.equal(pausedAfterUndo.length, 0);
});
