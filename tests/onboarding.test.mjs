import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";

async function loadMigrations(db, upTo = null) {
  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  const files = (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    if (upTo && file > upTo) break;
    await db.exec(await readFile(`postgres/migrations/${file}`, "utf8"));
  }
}

test("onboarding backfill marks students with attempts, diagnostics, or gt_logs as completed (v0) and leaves new students pending", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  // Apply all migrations BEFORE 202612130100_onboarding_state.sql
  await loadMigrations(db, "202612129999_end.sql");

  const mkStudent = async () => {
    const id = crypto.randomUUID();
    await db.query(
      "insert into gate.members(user_id, role, credential_verified_at) values($1, 'student', now())",
      [id],
    );
    return id;
  };

  const sAttempt = await mkStudent();
  const sDiag = await mkStudent();
  const sGt = await mkStudent();
  const sFresh = await mkStudent();

  const item = crypto.randomUUID();
  const version = crypto.randomUUID();
  await db.query(
    "insert into gate.items(id, kind, tier, purpose) values($1, 'question', 'C', 'normal')",
    [item],
  );
  await db.query(
    "insert into gate.versions(id, item_id, body) values($1, $2, '{}')",
    [version, item],
  );
  await db.exec(
    "insert into traps.concepts(concept_id, subject, title) values('MED-ob-test', 'Medicine', 'Test concept')",
  );

  await db.query(
    `insert into traps.attempts(student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_cleared)
     values($1, 'MED-ob-test', $2, $3, 0, array[0], true, 'sure', 'practice', false)`,
    [sAttempt, item, version],
  );
  await db.query(
    `insert into traps.diagnostics(student_id, kind, item_ids) values($1, 'baseline', array[$2]::uuid[])`,
    [sDiag, item],
  );
  await db.query(
    `insert into traps.gt_logs(student_id, platform, name, taken_on) values($1, 'Marrow', 'GT 1', current_date)`,
    [sGt],
  );

  // Now apply the onboarding migration
  await db.exec(
    await readFile(
      "postgres/migrations/202612130100_onboarding_state.sql",
      "utf8",
    ),
  );

  const rows = (
    await db.query(
      "select student_id, onboarding_completed_at, onboarding_version from traps.prefs",
    )
  ).rows;
  const byId = new Map(rows.map((r) => [r.student_id, r]));

  for (const id of [sAttempt, sDiag, sGt]) {
    assert.ok(
      byId.get(id)?.onboarding_completed_at,
      `expected ${id} backfilled`,
    );
    assert.equal(byId.get(id)?.onboarding_version, 0);
  }
  assert.equal(
    byId.has(sFresh),
    false,
    "fresh student should not be backfilled",
  );
});

test("onboarding RPCs enforce roles, validate inputs, are idempotent, support replay/export/delete, and expose lead-only aggregates", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await loadMigrations(db);

  const mkActor = async (role) => {
    const id = crypto.randomUUID();
    await db.query(
      "insert into gate.members(user_id, role, credential_verified_at) values($1, $2, now())",
      [id, role],
    );
    return id;
  };

  const s1 = await mkActor("student");
  const s2 = await mkActor("student");
  const reviewer = await mkActor("reviewer");
  const lead = await mkActor("lead_reviewer");

  const as = async (user, expression, args = [], role = "recall_web") =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: user }),
      ]);
      return tx.query(`select ${expression} as res`, args);
    });

  // Role enforcement: reviewer cannot call student onboarding RPCs
  await assert.rejects(as(reviewer, "traps.onboarding_state()"), {
    code: "42501",
  });
  await assert.rejects(
    as(reviewer, "traps.save_onboarding_paper('neetpg', null)"),
    { code: "42501" },
  );
  await assert.rejects(as(reviewer, "traps.finish_onboarding('complete')"), {
    code: "42501",
  });
  await assert.rejects(as(reviewer, "traps.mark_tip_seen('traps')"), {
    code: "42501",
  });
  await assert.rejects(as(reviewer, "traps.mute_tips()"), { code: "42501" });
  await assert.rejects(as(reviewer, "traps.dismiss_first_week()"), {
    code: "42501",
  });
  await assert.rejects(as(reviewer, "traps.replay_onboarding()"), {
    code: "42501",
  });

  // Initial state for fresh student
  const init = (await as(s1, "traps.onboarding_state()")).rows[0].res;
  assert.equal(init.exam, "neetpg");
  assert.equal(init.step, 1);
  assert.equal(init.completedAt, null);
  assert.equal(init.skippedAt, null);
  assert.equal(init.hasActivity, false);
  assert.deepEqual(init.seenTips, []);
  assert.equal(init.tipsMuted, false);
  assert.deepEqual(init.firstWeek, {
    baselineDone: false,
    dailyDone: false,
    blindSpotRedone: false,
    gtLogged: false,
  });

  // Validation errors (22023)
  await assert.rejects(as(s1, "traps.save_onboarding_paper('usmle', null)"), {
    code: "22023",
  });
  await assert.rejects(
    as(s1, "traps.save_onboarding_paper('neetpg', '2020-01-01'::date)"),
    { code: "22023" },
  );
  await assert.rejects(
    as(s1, "traps.save_onboarding_paper('neetpg', '2099-01-01'::date)"),
    { code: "22023" },
  );
  await assert.rejects(as(s1, "traps.finish_onboarding('cancel')"), {
    code: "22023",
  });
  await assert.rejects(as(s1, "traps.mark_tip_seen('mock')"), {
    code: "22023",
  });

  // Valid paper save
  const nextMonth = new Date();
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 3);
  const validSitting = `${nextMonth.getUTCFullYear()}-${String(nextMonth.getUTCMonth() + 1).padStart(2, "0")}-01`;
  const saved = (
    await as(s1, "traps.save_onboarding_paper($1, $2::date)", [
      "inicet",
      validSitting,
    ])
  ).rows[0].res;
  assert.equal(saved.exam, "inicet");
  assert.equal(saved.targetSitting, validSitting);
  assert.equal(saved.step, 2);

  // Set show_marks and reminder so we can verify replay preserves them
  await as(s1, "traps.set_prefs('inicet', true, '08:30')");

  // Idempotent finish_onboarding
  const fin1 = (await as(s1, "traps.finish_onboarding('complete')")).rows[0]
    .res;
  assert.ok(fin1.completedAt);
  assert.equal(fin1.skippedAt, null);
  const fin2 = (await as(s1, "traps.finish_onboarding('skip')")).rows[0].res;
  assert.equal(fin2.completedAt, fin1.completedAt);
  assert.equal(fin2.skippedAt, null);

  // Tips idempotency & muting
  assert.equal(
    (await as(s1, "traps.mark_tip_seen('traps')")).rows[0].res,
    true,
  );
  assert.equal(
    (await as(s1, "traps.mark_tip_seen('traps')")).rows[0].res,
    true,
  );
  assert.equal((await as(s1, "traps.mark_tip_seen('log')")).rows[0].res, true);
  assert.equal((await as(s1, "traps.mute_tips()")).rows[0].res, true);
  assert.equal((await as(s1, "traps.dismiss_first_week()")).rows[0].res, true);

  const afterTips = (await as(s1, "traps.onboarding_state()")).rows[0].res;
  assert.deepEqual(afterTips.seenTips, ["traps", "log"]);
  assert.equal(afterTips.tipsMuted, true);
  assert.ok(afterTips.firstWeekDismissedAt);

  // Export projects only agreed prefs fields (excludes seenTips, tipsMuted, firstWeekDismissedAt)
  const exported = (await as(s1, "traps.export_my_data()")).rows[0].res;
  assert.equal(exported.prefs.exam, "inicet");
  assert.equal(exported.prefs.showMarks, true);
  assert.equal(exported.prefs.reminder, "08:30");
  assert.equal(exported.prefs.targetSitting, validSitting);
  assert.ok(exported.prefs.onboardingStartedAt);
  assert.ok(exported.prefs.onboardingCompletedAt);
  assert.equal(exported.prefs.onboardingSkippedAt, null);
  assert.equal("seenTips" in exported.prefs, false);
  assert.equal("seen_tips" in exported.prefs, false);
  assert.equal("tipsMuted" in exported.prefs, false);
  assert.equal("firstWeekDismissedAt" in exported.prefs, false);

  // Student 2 skips at step 1
  await as(s2, "traps.onboarding_state()");
  await as(s2, "traps.finish_onboarding('skip')");

  // Lead-only aggregate summary
  await assert.rejects(
    as(s1, "study_api.onboarding_summary()", [], "recall_web"),
    { code: "42501" },
  );
  const summary = (
    await as(lead, "study_api.onboarding_summary()", [], "recall_lead")
  ).rows[0].res;
  assert.equal(summary.started, 2);
  assert.equal(summary.completed, 1);
  assert.equal(summary.skipped, 1);
  assert.equal(summary.skippedAtStep1, 1);
  assert.equal(summary.skippedAtStep2, 0);
  assert.equal(summary.tipsMutedCount, 1);
  assert.equal(
    JSON.stringify(summary).includes(s1),
    false,
    "summary must not leak student IDs",
  );
  assert.equal(
    JSON.stringify(summary).includes(s2),
    false,
    "summary must not leak student IDs",
  );

  // Replay onboarding resets onboarding + tips while preserving exam, targetSitting, showMarks, reminder
  assert.equal((await as(s1, "traps.replay_onboarding()")).rows[0].res, true);
  const replayed = (await as(s1, "traps.onboarding_state()")).rows[0].res;
  assert.equal(replayed.step, 1);
  assert.equal(replayed.completedAt, null);
  assert.equal(replayed.skippedAt, null);
  assert.deepEqual(replayed.seenTips, []);
  assert.equal(replayed.tipsMuted, false);
  assert.equal(replayed.firstWeekDismissedAt, null);
  assert.equal(replayed.exam, "inicet");
  assert.equal(replayed.targetSitting, validSitting);

  // delete_my_data() removes prefs row completely
  await as(s1, "traps.delete_my_data()");
  const afterDelete = (await as(s1, "traps.export_my_data()")).rows[0].res;
  assert.equal(afterDelete.prefs, null);
});

test("onboarding_state() computes firstWeek.dailyDone accurately and keeps buffer hits bounded across study days", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await loadMigrations(db);

  const mkStudent = async () => {
    const id = crypto.randomUUID();
    await db.query(
      "insert into gate.members(user_id, role, credential_verified_at) values($1, 'student', now())",
      [id],
    );
    return id;
  };

  const as = async (user, expression, args = [], role = "recall_web") =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: user }),
      ]);
      return tx.query(`select ${expression} as res`, args);
    });

  // Seed a concept, attemptable item/version, and a 500-question published bank
  const item = crypto.randomUUID();
  const version = crypto.randomUUID();
  await db.query(
    "insert into gate.items(id, kind, tier, purpose) values($1, 'question', 'C', 'normal')",
    [item],
  );
  await db.query(
    "insert into gate.versions(id, item_id, body) values($1, $2, '{}')",
    [version, item],
  );
  await db.exec(
    "insert into traps.concepts(concept_id, subject, title) values('MED-daily-test', 'Medicine', 'Daily quota test concept')",
  );
  await db.query(
    `insert into traps.published (item_id, kind, concept_id, body, version_id)
     select gen_random_uuid(), 'question', 'MED-daily-test',
       jsonb_build_object(
         'itemId', 'OB-' || g,
         'conceptId', 'MED-daily-test',
         'title', 'Onboarding Q ' || g,
         'stem', repeat('Clinical vignette text. ', 12) || g,
         'options', jsonb_build_array(
           jsonb_build_object('text', 'A', 'rationale', 'RA'),
           jsonb_build_object('text', 'B', 'rationale', 'RB'),
           jsonb_build_object('text', 'C', 'rationale', 'RC'),
           jsonb_build_object('text', 'D', 'rationale', 'RD')
         ),
         'answerIndex', 0,
         'anchors', '[]'::jsonb
       ),
       gen_random_uuid()
     from generate_series(1, 500) as g`,
  );
  for (const tbl of [
    "traps.published",
    "traps.concepts",
    "traps.item_schedule",
    "traps.attempts",
  ]) {
    await db.query(`vacuum analyze ${tbl}`);
  }

  const insertAttempts = async (studentId, count, mode, daysAgo) => {
    await db.query(
      `insert into traps.attempts(
         student_id, concept_id, item_id, version_id, chosen, choice_indices,
         correct, confidence, mode, result_cleared, created_at
       )
       select
         $1, 'MED-daily-test', $2, $3, 0, array[0],
         true, 'sure', $4, false,
         (date_trunc('day', now() at time zone 'Asia/Kolkata') - ($5::int * interval '1 day') + interval '10 hours' + (g * interval '1 second'))
           at time zone 'Asia/Kolkata'
       from generate_series(1, $6::int) as g`,
      [studentId, item, version, mode, daysAgo, count],
    );
  };

  // 1. Adaptive-plan student: verify zero daily attempts, multi-day below quota, and quota met
  const sAdaptive = await mkStudent();
  const sitting = new Date();
  sitting.setUTCDate(sitting.getUTCDate() + 90);
  const validSitting = sitting.toISOString().slice(0, 10);
  await as(sAdaptive, "traps.save_onboarding_paper($1, $2::date, $3::int)", [
    "neetpg",
    validSitting,
    15,
  ]);

  const adaptiveQuota = (
    await db.query("select traps.student_daily_size($1) as q", [sAdaptive])
  ).rows[0].q;
  assert.ok(
    adaptiveQuota >= 2 && adaptiveQuota < 20,
    `expected adaptive quota in [2, 19], got ${adaptiveQuota}`,
  );

  // Practice attempts alone must not satisfy dailyDone
  await insertAttempts(sAdaptive, adaptiveQuota, "practice", 1);
  assert.equal(
    (await as(sAdaptive, "traps.onboarding_state()")).rows[0].res.firstWeek
      .dailyDone,
    false,
  );

  // Multi-day daily attempts below quota each day (total > quota) must stay false
  await insertAttempts(sAdaptive, adaptiveQuota - 1, "daily", 3);
  await insertAttempts(sAdaptive, adaptiveQuota - 1, "daily", 2);
  assert.equal(
    (await as(sAdaptive, "traps.onboarding_state()")).rows[0].res.firstWeek
      .dailyDone,
    false,
  );

  // Reaching quota on a single study day flips dailyDone to true
  await insertAttempts(sAdaptive, 1, "daily", 2);
  assert.equal(
    (await as(sAdaptive, "traps.onboarding_state()")).rows[0].res.firstWeek
      .dailyDone,
    true,
  );

  // 2. Fallback student (no target_sitting): uses traps.daily_size() = 20
  const sFallback = await mkStudent();
  await insertAttempts(sFallback, 19, "daily", 1);
  assert.equal(
    (await as(sFallback, "traps.onboarding_state()")).rows[0].res.firstWeek
      .dailyDone,
    false,
  );
  await insertAttempts(sFallback, 1, "daily", 1);
  assert.equal(
    (await as(sFallback, "traps.onboarding_state()")).rows[0].res.firstWeek
      .dailyDone,
    true,
  );

  // 3. Scaling check: buffer hits stay bounded as study days grow (and zero daily attempts skips bank scan)
  const sScale = await mkStudent();
  await as(sScale, "traps.save_onboarding_paper($1, $2::date, $3::int)", [
    "neetpg",
    validSitting,
    60,
  ]);
  await as(sScale, "traps.onboarding_state()"); // warm up prefs row

  const measureBuffers = async (user) =>
    db.transaction(async (tx) => {
      await tx.exec("set local role recall_web");
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: user }),
      ]);
      const plan = (
        await tx.query(
          "explain (analyze, buffers, format json) select traps.onboarding_state()",
        )
      ).rows[0]["QUERY PLAN"][0];
      const top = plan.Plan;
      return (top["Shared Hit Blocks"] ?? 0) + (top["Shared Read Blocks"] ?? 0);
    });

  const zeroDayBuffers = await measureBuffers(sScale);

  await insertAttempts(sScale, 1, "daily", 1);
  const oneDayBuffers = await measureBuffers(sScale);

  for (let d = 2; d <= 15; d++) {
    await insertAttempts(sScale, 1, "daily", d);
  }
  const fifteenDayBuffers = await measureBuffers(sScale);

  assert.equal(
    (await as(sScale, "traps.onboarding_state()")).rows[0].res.firstWeek
      .dailyDone,
    false,
  );

  const singleScanDelta = oneDayBuffers - zeroDayBuffers;
  assert.ok(
    singleScanDelta > 0,
    `expected zero daily attempts (${zeroDayBuffers}) to skip the bank scan done on 1 day (${oneDayBuffers})`,
  );
  assert.ok(
    fifteenDayBuffers < zeroDayBuffers + singleScanDelta * 2,
    `expected 15-day buffer hits (${fifteenDayBuffers}) to stay bounded near 1-day (${oneDayBuffers}, zero-day=${zeroDayBuffers})`,
  );
});
