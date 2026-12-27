import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { describe, it, test } from "node:test";
import { buildCountdownPlan } from "../lib/countdown-planner.mjs";
import { createSettingsSaveCoordinator } from "../lib/settings-save.mjs";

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

test("SQL: daily_set enforces per-cap counts across reloads and reports emptyReason accurately", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await loadMigrations(db);

  const mkStudent = async () => {
    const id = crypto.randomUUID();
    await db.query(
      "insert into gate.members(user_id, role, credential_verified_at) values($1, $2, now())",
      [id, "student"],
    );
    return id;
  };

  const items = await seedQuestions(db, 30);
  const today = (await db.query("select traps.today() as d")).rows[0].d;

  // Scenario A: daily_review_cap = 5, daily_new_cap = 0 with 15 due reviews and 15 unseen
  const sA = await mkStudent();
  const dueA = items.slice(0, 15);
  for (const item of dueA) {
    await db.query(
      `insert into traps.item_schedule(student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
       values($1, $2, $3, 10, $4::date, 2, 0, now() - interval '10 days')`,
      [sA, item.itemId, item.conceptId, today],
    );
  }
  await asStudent(db, sA, (tx) =>
    tx.query(
      `select traps.set_prefs('neetpg', false, null, 'Asia/Kolkata', false, 'email', 0, 5, 90, 8, 'suspend', true)`,
    ),
  );

  const setA1 = await asStudent(
    db,
    sA,
    async (tx) =>
      (await tx.query("select traps.daily_set(false) as r")).rows[0].r,
  );
  assert.equal(setA1.due, 5);
  assert.equal(setA1.fresh, 0);
  assert.equal(setA1.items.length, 5);
  assert.equal(setA1.emptyReason, null);

  // Answer all 5 due reviews in daily mode
  for (const q of setA1.items) {
    await asStudent(db, sA, (tx) =>
      tx.query(
        `select traps.answer($1::uuid, $2::uuid, array[1]::int[], 'sure', 'daily', $3::uuid)`,
        [q.itemId, q.versionId, crypto.randomUUID()],
      ),
    );
  }

  // Reloading /practice returns zero items with emptyReason = 'cap_reached'
  const setA2 = await asStudent(
    db,
    sA,
    async (tx) =>
      (await tx.query("select traps.daily_set(false) as r")).rows[0].r,
  );
  assert.equal(setA2.items.length, 0);
  assert.equal(setA2.due, 0);
  assert.equal(setA2.fresh, 0);
  assert.equal(setA2.doneToday, 5);
  assert.equal(setA2.doneReviewsToday, 5);
  assert.equal(setA2.doneNewToday, 0);
  assert.equal(setA2.emptyReason, "cap_reached");

  // Extra practice remains exempt from explicit daily caps
  const extraA = await asStudent(
    db,
    sA,
    async (tx) =>
      (await tx.query("select traps.daily_set(true) as r")).rows[0].r,
  );
  assert.ok(
    extraA.items.length > 0,
    "extra practice should still serve items after daily cap is reached",
  );
  assert.equal(extraA.emptyReason, null);

  // Scenario B: daily_review_cap = 3, daily_new_cap = 2 with 15 due reviews and 15 unseen
  // Answering 3 reviews and reloading must serve 0 more reviews and 2 new items (not 2 more reviews!)
  const sB = await mkStudent();
  for (const item of items.slice(0, 15)) {
    await db.query(
      `insert into traps.item_schedule(student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
       values($1, $2, $3, 10, $4::date, 2, 0, now() - interval '10 days')`,
      [sB, item.itemId, item.conceptId, today],
    );
  }
  await asStudent(db, sB, (tx) =>
    tx.query(
      `select traps.set_prefs('neetpg', false, null, 'Asia/Kolkata', false, 'email', 2, 3, 90, 8, 'suspend', true)`,
    ),
  );
  const setB1 = await asStudent(
    db,
    sB,
    async (tx) =>
      (await tx.query("select traps.daily_set(false) as r")).rows[0].r,
  );
  assert.equal(setB1.due, 3);
  assert.equal(setB1.fresh, 2);

  // Answer the 3 due reviews (first 3 items)
  for (const q of setB1.items.slice(0, 3)) {
    await asStudent(db, sB, (tx) =>
      tx.query(
        `select traps.answer($1::uuid, $2::uuid, array[1]::int[], 'sure', 'daily', $3::uuid)`,
        [q.itemId, q.versionId, crypto.randomUUID()],
      ),
    );
  }
  const setB2 = await asStudent(
    db,
    sB,
    async (tx) =>
      (await tx.query("select traps.daily_set(false) as r")).rows[0].r,
  );
  assert.equal(
    setB2.due,
    0,
    "reloading after reaching review cap must serve 0 additional reviews",
  );
  assert.equal(
    setB2.fresh,
    2,
    "reloading after reaching review cap must still serve remaining new cap",
  );
  assert.equal(setB2.doneReviewsToday, 3);
  assert.equal(setB2.doneNewToday, 0);

  // Answer the 2 fresh items and reload -> cap_reached
  for (const q of setB2.items) {
    await asStudent(db, sB, (tx) =>
      tx.query(
        `select traps.answer($1::uuid, $2::uuid, array[1]::int[], 'sure', 'daily', $3::uuid)`,
        [q.itemId, q.versionId, crypto.randomUUID()],
      ),
    );
  }
  const setB3 = await asStudent(
    db,
    sB,
    async (tx) =>
      (await tx.query("select traps.daily_set(false) as r")).rows[0].r,
  );
  assert.equal(setB3.items.length, 0);
  assert.equal(setB3.doneReviewsToday, 3);
  assert.equal(setB3.doneNewToday, 2);
  assert.equal(setB3.emptyReason, "cap_reached");

  // Scenario C: daily_review_cap = 5, daily_new_cap = 0 with only 2 due reviews and 28 unseen
  // After answering the 2 due reviews, doneToday (2) < size (5), emptyReason must still be 'cap_reached'
  const sC = await mkStudent();
  for (const item of items.slice(0, 2)) {
    await db.query(
      `insert into traps.item_schedule(student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
       values($1, $2, $3, 10, $4::date, 2, 0, now() - interval '10 days')`,
      [sC, item.itemId, item.conceptId, today],
    );
  }
  await asStudent(db, sC, (tx) =>
    tx.query(
      `select traps.set_prefs('neetpg', false, null, 'Asia/Kolkata', false, 'email', 0, 5, 90, 8, 'suspend', true)`,
    ),
  );
  const setC1 = await asStudent(
    db,
    sC,
    async (tx) =>
      (await tx.query("select traps.daily_set(false) as r")).rows[0].r,
  );
  assert.equal(setC1.items.length, 2);
  for (const q of setC1.items) {
    await asStudent(db, sC, (tx) =>
      tx.query(
        `select traps.answer($1::uuid, $2::uuid, array[1]::int[], 'sure', 'daily', $3::uuid)`,
        [q.itemId, q.versionId, crypto.randomUUID()],
      ),
    );
  }
  const setC2 = await asStudent(
    db,
    sC,
    async (tx) =>
      (await tx.query("select traps.daily_set(false) as r")).rows[0].r,
  );
  assert.equal(setC2.items.length, 0);
  assert.equal(setC2.doneToday, 2);
  assert.equal(setC2.size, 5);
  assert.equal(setC2.emptyReason, "cap_reached");

  // Scenario D: default caps (null) completing daily target -> 'daily_target_done'
  const sD = await mkStudent();
  const setD1 = await asStudent(
    db,
    sD,
    async (tx) =>
      (await tx.query("select traps.daily_set(false) as r")).rows[0].r,
  );
  assert.equal(setD1.items.length, 20);
  for (const q of setD1.items) {
    await asStudent(db, sD, (tx) =>
      tx.query(
        `select traps.answer($1::uuid, $2::uuid, array[1]::int[], 'sure', 'daily', $3::uuid)`,
        [q.itemId, q.versionId, crypto.randomUUID()],
      ),
    );
  }
  const setD2 = await asStudent(
    db,
    sD,
    async (tx) =>
      (await tx.query("select traps.daily_set(false) as r")).rows[0].r,
  );
  assert.equal(setD2.items.length, 0);
  assert.equal(setD2.emptyReason, "daily_target_done");
});

describe("createSettingsSaveCoordinator", () => {
  function makeClock() {
    let nextId = 1;
    const timers = new Map();
    return {
      setTimer(fn) {
        const id = nextId++;
        timers.set(id, fn);
        return id;
      },
      clearTimer(id) {
        timers.delete(id);
      },
      runAll() {
        const fns = [...timers.values()];
        timers.clear();
        for (const fn of fns) fn();
      },
      pendingCount() {
        return timers.size;
      },
    };
  }

  it("rolls back to the last server-confirmed snapshot after rapid keystrokes and a failed save", async () => {
    const clock = makeClock();
    const sent = [];
    const rollbacks = [];
    const coord = createSettingsSaveCoordinator({
      initialConfirmed: {
        dailyNewCap: 10,
        dailyReviewCap: 40,
        leechThreshold: 8,
      },
      save: async (next) => {
        sent.push(next);
        return { ok: false, message: "Server error" };
      },
      onFailure: ({ confirmed }) => rollbacks.push(confirmed),
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
    });

    // Rapid two-digit typing: '2' then '25'
    coord.scheduleDebounced({
      dailyNewCap: 2,
      dailyReviewCap: 40,
      leechThreshold: 8,
    });
    coord.scheduleDebounced({
      dailyNewCap: 25,
      dailyReviewCap: 40,
      leechThreshold: 8,
    });

    assert.equal(clock.pendingCount(), 1);
    clock.runAll();
    await Promise.resolve();
    await Promise.resolve();

    assert.equal(sent.length, 1);
    assert.equal(sent[0].dailyNewCap, 25);
    assert.equal(rollbacks.length, 1);
    assert.deepEqual(rollbacks[0], {
      dailyNewCap: 10,
      dailyReviewCap: 40,
      leechThreshold: 8,
    });
  });

  it("flushes a pending debounced two-digit edit immediately on blur/pagehide/unmount without double-sending", async () => {
    const clock = makeClock();
    const sent = [];
    const coord = createSettingsSaveCoordinator({
      initialConfirmed: {
        dailyNewCap: null,
        dailyReviewCap: null,
        leechThreshold: 8,
      },
      save: async (next) => {
        sent.push(next);
        return { ok: true };
      },
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
    });

    coord.scheduleDebounced({
      dailyNewCap: 1,
      dailyReviewCap: null,
      leechThreshold: 8,
    });
    coord.scheduleDebounced({
      dailyNewCap: 15,
      dailyReviewCap: null,
      leechThreshold: 8,
    });
    assert.equal(coord.hasPending(), true);

    // Flush before the 350ms debounce timer fires (e.g. blur or unmount)
    const p = coord.flushPending();
    assert.ok(p !== null);
    assert.equal(await p, true);
    assert.equal(clock.pendingCount(), 0);
    assert.equal(coord.hasPending(), false);

    // Second flush (e.g. unmount after blur) is a no-op
    assert.equal(coord.flushPending(), null);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].dailyNewCap, 15);
    assert.deepEqual(coord.getConfirmed(), {
      dailyNewCap: 15,
      dailyReviewCap: null,
      leechThreshold: 8,
    });
  });

  it("cancels pending debounced saves when invalidated or superseded by an immediate save", async () => {
    const clock = makeClock();
    const sent = [];
    const coord = createSettingsSaveCoordinator({
      initialConfirmed: {
        dailyNewCap: 10,
        dailyReviewCap: 40,
        leechThreshold: 8,
        leechAction: "suspend",
      },
      save: async (next) => {
        sent.push(next);
        return { ok: true };
      },
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
    });

    coord.scheduleDebounced({
      dailyNewCap: 25,
      dailyReviewCap: 40,
      leechThreshold: 8,
      leechAction: "suspend",
    });
    coord.cancelPending();
    assert.equal(coord.hasPending(), false);
    assert.equal(clock.pendingCount(), 0);

    coord.scheduleDebounced({
      dailyNewCap: 25,
      dailyReviewCap: 40,
      leechThreshold: 8,
      leechAction: "suspend",
    });
    await coord.saveImmediate({
      dailyNewCap: 25,
      dailyReviewCap: 40,
      leechThreshold: 8,
      leechAction: "warn",
    });
    assert.equal(clock.pendingCount(), 0);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].leechAction, "warn");
    assert.equal(sent[0].dailyNewCap, 25);
  });
});
