import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";

// 202612240200 defines every function that several side-by-side migrations replaced. These checks
// fail if one of the combined features drops out again.

const CONCEPT = {
  conceptId: "MED-rec-1",
  subject: "Medicine",
  title: "Reconcile Concept",
  aliases: [],
};
const mkQ = (n) => ({
  kind: "question",
  tier: "C",
  body: {
    itemId: `MED-rec-1-q${n}`,
    conceptId: CONCEPT.conceptId,
    title: `Q ${n}`,
    stem: `Clinical vignette ${n}. Which option is right?`,
    options: [0, 1, 2, 3].map((i) => ({
      text: `Option ${i} for ${n}`,
      rationale: `Rationale ${i}`,
    })),
    answerIndex: 1,
    anchors: [],
  },
});
const ENTRIES = [
  {
    kind: "note",
    tier: "C",
    body: {
      itemId: "N-MED-rec-1",
      conceptId: CONCEPT.conceptId,
      title: CONCEPT.title,
      core: "Core.",
      trap: "Trap.",
      anchors: [],
    },
  },
  ...Array.from({ length: 12 }, (_, i) => mkQ(i + 1)),
];

test("overlapping function changes stay combined after all migrations", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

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
  const call = async (who, expr, args = []) =>
    (await as(who, "recall_web", `select ${expr} as r`, args)).rows[0].r;
  const newId = async (role) => {
    const id = crypto.randomUUID();
    await db.query(
      "insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())",
      [id, role],
    );
    return id;
  };

  const agent = await newId("agent_service");
  const reviewers = [await newId("reviewer"), await newId("reviewer")];
  const lead = await newId("lead_reviewer");
  await as(agent, "recall_agent", "select traps.upsert_concepts($1::jsonb)", [
    JSON.stringify([CONCEPT]),
  ]);
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    ["reconcile-fixture", JSON.stringify(ENTRIES)],
  );
  const versions = (
    await db.query("select version_id from gate.draft_packet_entries")
  ).rows.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of reviewers) {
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
  const qs = (
    await db.query(
      "select item_id, version_id from traps.published where kind = 'question' order by item_id",
    )
  ).rows;
  assert.equal(qs.length, 12);

  const setPrefs = (who, prefs = {}) => {
    const names = Object.keys(prefs);
    return call(
      who,
      `traps.set_prefs($1, $2, $3${names.map((n, i) => `, ${n} => $${i + 4}`).join("")})`,
      ["neetpg", true, null, ...Object.values(prefs)],
    );
  };

  await t.test("no replaced function keeps a stale overload", async () => {
    const rows = (
      await db.query(
        `select p.proname, count(*)::int as n
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'traps' group by p.proname having count(*) > 1 order by 1`,
      )
    ).rows;
    // Long-standing overloads for older callers, plus answer() with timing and custom run progress.
    assert.deepEqual(rows, [
      { proname: "add_entry", n: 2 },
      { proname: "answer", n: 5 },
      { proname: "log_gt", n: 2 },
    ]);
  });

  await t.test(
    "internal helpers stay closed to every application role",
    async () => {
      const rows = (
        await db.query(
          `select p.proname, r.rolname
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       cross join (values ('recall_web'), ('recall_student'), ('recall_agent'), ('recall_lead'), ('recall_auth_runtime')) r(rolname)
       where n.nspname = 'traps'
         and p.proname in ('_grade_answer', 'next_interval', 'reschedule', 'adaptive_plan_core', 'adaptive_daily_plan',
           'student_daily_size_fast', 'progress_with_plan', 'home_progress_with_plan', 'study_profile_with_plan', 'onboarding_state_with_plan')
         and has_function_privilege(r.rolname, p.oid, 'execute')`,
        )
      ).rows;
      assert.deepEqual(rows, []);
    },
  );

  await t.test(
    "single and batched answers both record time, leeches, and undo state; unmeasured time stays null",
    async () => {
      const elapsed = async (who) =>
        (
          await db.query(
            "select elapsed_ms from traps.attempts where student_id = $1 order by id",
            [who],
          )
        ).rows.map((r) => r.elapsed_ms);
      const lapse = (who, q, lapses) =>
        db.query(
          `insert into traps.item_schedule (student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
         values ($1, $2, $3, 1, traps.today(), 0, $4, now() - interval '3 days')`,
          [who, q.item_id, CONCEPT.conceptId, lapses],
        );
      const suspended = async (who) =>
        (
          await db.query(
            "select suspend_reason from traps.item_deferrals where student_id = $1 and suspended_at is not null",
            [who],
          )
        ).rows;
      const answerArgs = (q, extra = {}) => ({
        itemId: q.item_id,
        versionId: q.version_id,
        selectedIndices: [0],
        confidence: "sure",
        mode: "practice",
        requestKey: crypto.randomUUID(),
        ...extra,
      });

      const single = await newId("student");
      await lapse(single, qs[0], 7);
      const graded = await call(
        single,
        "traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int)",
        [
          qs[0].item_id,
          qs[0].version_id,
          [0],
          "sure",
          "practice",
          crypto.randomUUID(),
          4200,
        ],
      );
      assert.deepEqual(graded.leech, {
        status: "suspended",
        lapses: 8,
        threshold: 8,
      });
      assert.equal(graded.saved, false);
      assert.equal(graded.note, null);
      assert.deepEqual(await suspended(single), [{ suspend_reason: "leech" }]);
      await call(single, "traps.undo_last_attempt($1::uuid, $2)", [
        qs[0].item_id,
        "practice",
      ]);
      assert.deepEqual(await suspended(single), []);

      const batched = await newId("student");
      await lapse(batched, qs[0], 7);
      const results = await call(batched, "traps.answer_batch($1::jsonb)", [
        JSON.stringify([
          answerArgs(qs[0], { elapsedMs: 4200 }),
          answerArgs(qs[1], { elapsedMs: 900_000 }),
          answerArgs(qs[2], { elapsedMs: null }),
          answerArgs(qs[3]),
        ]),
      ]);
      assert.ok(results.every((r) => r.ok));
      assert.deepEqual(await elapsed(batched), [4200, 600_000, null, null]);
      assert.deepEqual(await suspended(batched), [{ suspend_reason: "leech" }]);
      await assert.rejects(
        call(batched, "traps.answer_batch($1::jsonb)", [
          JSON.stringify([answerArgs(qs[4], { elapsedMs: -1 })]),
        ]),
        { code: "22023" },
      );
    },
  );

  await t.test(
    "desired retention reaches the interval shown on a question",
    async () => {
      const who = await newId("student");
      const preview = async () =>
        (await call(who, "traps.daily_set($1)", [false])).items[0]
          .intervalPreview;
      assert.equal((await preview()).sure, 3);
      await setPrefs(who, { p_desired_retention: 80 });
      const relaxed = await preview();
      assert.ok(relaxed.sure > 3, JSON.stringify(relaxed));
      assert.equal(relaxed.wrong, 1);
      assert.equal(relaxed.guess, 1);
    },
  );

  await t.test(
    "explicit caps shape the page plan and the reminder size alike",
    async () => {
      const who = await newId("student");
      const total = qs.length;
      const today = (await db.query("select traps.today()::text as d")).rows[0]
        .d;
      const sizes = async () => {
        const { rows } = await db.query(
          `select a.daily_target, a.new_target,
           traps.student_daily_size_fast($1, p.target_sitting, p.daily_minutes, traps.today(), $2) as reminder
         from traps.prefs p, traps.adaptive_daily_plan($1) a where p.student_id = $1`,
          [who, total],
        );
        assert.equal(rows[0].reminder, rows[0].daily_target);
        return rows[0];
      };
      await setPrefs(who, {
        p_daily_new_cap: 4,
        p_daily_review_cap: 10,
        p_update_caps: true,
      });
      assert.equal((await sizes()).daily_target, 14);
      await db.query(
        "update traps.prefs set target_sitting = $2::date + 8 where student_id = $1",
        [who, today],
      );
      assert.equal((await sizes()).new_target, 4);
      await setPrefs(who, { p_update_caps: true });
      assert.equal((await sizes()).new_target, 12);
    },
  );

  await t.test(
    "profile and Home bundle carry every preference; partial saves keep the others",
    async () => {
      const who = await newId("student");
      await setPrefs(who, {
        p_daily_new_cap: 5,
        p_update_caps: true,
        p_leech_action: "warn",
        p_theme: "dark",
        p_text_size: "l",
      });
      await setPrefs(who, { p_desired_retention: 85 });
      const profile = await call(who, "traps.study_profile()");
      const want = {
        dailyNewCap: 5,
        dailyReviewCap: null,
        desiredRetention: 85,
        leechThreshold: 8,
        leechAction: "warn",
        theme: "dark",
        textSize: "l",
      };
      for (const [k, v] of Object.entries(want)) assert.equal(profile[k], v, k);
      const home = await call(who, "traps.home_bundle(true)");
      assert.deepEqual(home.profile, profile);
      assert.deepEqual(home.progress, {
        dailySize: profile.dailyTarget,
        answered: 0,
        recheckOpen: false,
        baseline: null,
      });
      for (const omitted of [
        "pacing",
        "subjects",
        "retention",
        "streak",
        "dueToday",
        "recheck",
        "comparison",
      ]) {
        assert.equal(
          omitted in home.progress,
          false,
          `home_bundle(true).progress must omit ${omitted}`,
        );
      }
      await assert.rejects(
        call(who, "traps.home_progress_with_plan($1::uuid, 20)", [who]),
        { code: "42501" },
      );
      const progBundle = await call(who, "traps.progress_bundle()");
      assert.equal(progBundle.progress.pacing.measuredCount, 0);
    },
  );

  await t.test(
    "delete_my_data leaves no row in any per-student table",
    async () => {
      const who = await newId("student");
      const other = await newId("student");
      const tables = (
        await db.query(
          `select c.relname from pg_attribute a
       join pg_class c on c.oid = a.attrelid and c.relkind = 'r'
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'traps' and a.attname = 'student_id' and not a.attisdropped order by 1`,
        )
      ).rows.map((r) => r.relname);
      for (const s of [who, other]) {
        await setPrefs(s);
        await call(
          s,
          "traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int)",
          [
            qs[0].item_id,
            qs[0].version_id,
            [1],
            "sure",
            "practice",
            crypto.randomUUID(),
            1000,
          ],
        );
        await call(s, "traps.save_question_note($1::uuid, $2)", [
          qs[0].item_id,
          "Remember",
        ]);
        await call(s, "traps.toggle_saved_item($1::uuid)", [qs[0].item_id]);
        await call(
          s,
          "traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)",
          [null, ["all"], "any", 20, null],
        );
        await call(s, "traps.suspend_item($1::uuid, $2)", [
          qs[1].item_id,
          "daily",
        ]);
        await call(s, "traps.start_mock($1, $2::jsonb)", [
          "neet-pg",
          JSON.stringify({ count: 5, durationMinutes: 10 }),
        ]);
        await call(s, "traps.reset_qbank_progress($1::text[], $2)", [
          null,
          true,
        ]);
      }
      const counts = async (s) => {
        const out = {};
        for (const table of tables) {
          const n = (
            await db.query(
              `select count(*)::int as n from traps."${table}" where student_id = $1`,
              [s],
            )
          ).rows[0].n;
          if (n) out[table] = n;
        }
        return out;
      };
      const before = await counts(other);
      for (const table of [
        "custom_runs",
        "mock_sessions",
        "qbank_resets",
        "question_notes",
        "saved_items",
      ])
        assert.ok(before[table], table);
      await call(who, "traps.delete_my_data()");
      assert.deepEqual(await counts(who), {});
      assert.deepEqual(await counts(other), before);
    },
  );
});
