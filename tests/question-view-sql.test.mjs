import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";

const TARGET_MIGRATION = "202612200221_question_view_sql_plan_cache.sql";

const CONCEPTS = [
  {
    conceptId: "MED-qv-1",
    subject: "Medicine",
    title: "Medicine QV 1",
    aliases: [],
  },
  {
    conceptId: "MED-qv-2",
    subject: "Medicine",
    title: "Medicine QV 2",
    aliases: [],
  },
  {
    conceptId: "PHR-qv-1",
    subject: "Pharmacology",
    title: "Pharmacology QV 1",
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
    stem: `A 45-year-old patient presents with ${itemId}. What is the best next step?`,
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
  ...CONCEPTS.flatMap((c) =>
    [1, 2, 3].map((n) => mkQ(`${c.conceptId}-q${n}`, c.conceptId)),
  ),
];

async function setupDb(applyTargetMigration) {
  const db = new PGlite();
  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  const files = (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    if (!applyTargetMigration && file === TARGET_MIGRATION) break;
    await db.exec(await readFile(`postgres/migrations/${file}`, "utf8"));
  }

  const as = (who, role, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      if (who === null) {
        await tx.query("select set_config('request.jwt.claims', '', true)");
      } else {
        await tx.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: who }),
        ]);
      }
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
  const student = await newId("student");

  await as(agent, "recall_agent", "select traps.upsert_concepts($1::jsonb)", [
    JSON.stringify(CONCEPTS),
  ]);
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    ["qv-fixture", JSON.stringify(ENTRIES)],
  );
  const entries = (
    await db.query("select item_id, version_id from gate.draft_packet_entries")
  ).rows;
  const versionByItem = new Map(entries.map((r) => [r.item_id, r.version_id]));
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

  const qRows = (
    await db.query(
      "select item_id, version_id, concept_id, body from traps.published where kind = 'question' order by concept_id, body->>'itemId'",
    )
  ).rows;

  return { db, as, call, student, qRows, versionByItem };
}

test("question_view and next_interval pg_proc contract, inlining, and caller plan_cache_mode", async (t) => {
  const { db, student, qRows } = await setupDb(true);
  t.after(async () => {
    await db.close();
  });

  const qv = (
    await db.query(
      `select l.lanname, p.prosecdef, p.provolatile, p.proconfig
       from pg_proc p join pg_language l on l.oid = p.prolang
       where p.oid = 'traps.question_view(uuid,text,jsonb)'::regprocedure`,
    )
  ).rows[0];
  assert.equal(qv.lanname, "sql", "traps.question_view must be language sql");
  assert.equal(
    qv.prosecdef,
    true,
    "traps.question_view must stay security definer",
  );
  assert.equal(qv.provolatile, "s", "traps.question_view must stay stable");
  assert.ok(
    (qv.proconfig ?? []).includes("plan_cache_mode=auto"),
    "traps.question_view must set plan_cache_mode=auto",
  );
  assert.ok(
    (qv.proconfig ?? []).some((c) => c.startsWith("search_path=")),
    "traps.question_view must pin search_path",
  );

  const ni = (
    await db.query(
      `select l.lanname, p.prosecdef, p.provolatile, p.proconfig,
              has_function_privilege('recall_web', p.oid, 'execute') as web_exec
       from pg_proc p join pg_language l on l.oid = p.prolang
       where p.oid = 'traps.next_interval(traps.item_schedule,boolean,text,date,integer)'::regprocedure`,
    )
  ).rows[0];
  assert.equal(ni.lanname, "sql", "traps.next_interval must be language sql");
  assert.equal(
    ni.prosecdef,
    false,
    "traps.next_interval must not be security definer so Postgres can inline it",
  );
  assert.equal(ni.provolatile, "i", "traps.next_interval must be immutable");
  assert.equal(
    ni.proconfig,
    null,
    "traps.next_interval must have no SET clause so Postgres can inline it",
  );
  assert.equal(
    ni.web_exec,
    false,
    "traps.next_interval must stay closed to recall_web",
  );

  // Callers must retain force_custom_plan.
  const callers = (
    await db.query(
      `select p.proname, p.proconfig
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'traps' and p.proname in ('daily_set', 'bank_page')`,
    )
  ).rows;
  assert.equal(callers.length, 2);
  for (const c of callers) {
    assert.ok(
      (c.proconfig ?? []).includes("plan_cache_mode=force_custom_plan"),
      `${c.proname} must keep force_custom_plan`,
    );
  }

  // Verify traps.next_interval is inlined and item_schedule is scanned at most once.
  const planLines = (
    await db.query(
      `explain (costs off)
       select case
        when ctx.student_id is null then null
        else (
         select jsonb_build_object(
          'sure', ni_sure.interval_days,
          'unsure', ni_unsure.interval_days,
          'guess', ni_guess.interval_days,
          'wrong', ni_wrong.interval_days,
          'sameDay', ni_sure.same_day
         )
         from traps.next_interval(sched, true, 'sure', ctx.today) ni_sure,
              traps.next_interval(sched, true, 'unsure', ctx.today) ni_unsure,
              traps.next_interval(sched, true, 'guess', ctx.today) ni_guess,
              traps.next_interval(sched, false, 'sure', ctx.today) ni_wrong
        )
       end
       from traps.published p
       cross join (select $1::uuid as student_id, traps.today() as today) ctx
       left join traps.item_schedule sched
         on sched.student_id = ctx.student_id and sched.item_id = p.item_id
       where p.item_id = $2::uuid and p.kind = 'question'`,
      [student, qRows[0].item_id],
    )
  ).rows.map((r) => r["QUERY PLAN"]);
  const planText = planLines.join("\n");
  assert.doesNotMatch(
    planText,
    /Function Scan on next_interval/i,
    "traps.next_interval must be inlined",
  );
  const scheduleScans = planLines.filter((l) => /\bitem_schedule\b/.test(l));
  assert.equal(
    scheduleScans.length,
    1,
    "traps.item_schedule must be queried at most once per call",
  );
});

test("SQL question_view and next_interval match PL/pgSQL output across new, scheduled, same-day, capped, and null actor cases", async (t) => {
  const { db, call, student, qRows, versionByItem } = await setupDb(false);
  t.after(async () => {
    await db.close();
  });

  // Prepare diverse item_schedule states on the same database:
  // qRows[0]: unseen (new)
  // qRows[1]: lapsed (reps=0, interval_days=1, 2 days ago)
  // qRows[2]: aged (reps=2, interval_days=8, 2 days ago) -> sure=20, unsure=12
  // qRows[3]: capped (reps=5, interval_days=150, 5 days ago) -> sure=180, unsure=180
  // qRows[4]: same-day (reps=2, interval_days=10, today) -> sure=10, unsure=10, guess=1, wrong=1, sameDay=true
  await db.query(
    `insert into traps.item_schedule (student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
     values
      ($1, $2, $3, 1, traps.today() - 1, 0, 1, clock_timestamp() - interval '2 days'),
      ($1, $4, $5, 8, traps.today() - 1, 2, 0, clock_timestamp() - interval '2 days'),
      ($1, $6, $7, 150, traps.today() - 1, 5, 0, clock_timestamp() - interval '5 days'),
      ($1, $8, $9, 10, traps.today() + 10, 2, 0, clock_timestamp())`,
    [
      student,
      qRows[1].item_id,
      qRows[1].concept_id,
      qRows[2].item_id,
      qRows[2].concept_id,
      qRows[3].item_id,
      qRows[3].concept_id,
      qRows[4].item_id,
      qRows[4].concept_id,
    ],
  );

  const callQuestionView = (who, row) =>
    db.transaction(async (tx) => {
      if (who === null) {
        await tx.query("select set_config('request.jwt.claims', '', true)");
      } else {
        await tx.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: who }),
        ]);
      }
      return (
        await tx.query(
          "select traps.question_view($1::uuid, $2, $3::jsonb) as r",
          [row.item_id, row.concept_id, JSON.stringify(row.body)],
        )
      ).rows[0].r;
    });

  const seedHex = "0123456789abcdef0123456789abcdef";
  const snapshotAll = async () => ({
    qvNew: await callQuestionView(student, qRows[0]),
    qvLapsed: await callQuestionView(student, qRows[1]),
    qvAged: await callQuestionView(student, qRows[2]),
    qvCapped: await callQuestionView(student, qRows[3]),
    qvSameDay: await callQuestionView(student, qRows[4]),
    qvNullActor: await callQuestionView(null, qRows[2]),
    qvMissing: (
      await db.query(
        "select traps.question_view($1::uuid, 'MED-qv-1', '{}'::jsonb) as r",
        [crypto.randomUUID()],
      )
    ).rows[0].r,
    previewNew: await call(student, "traps.preview_intervals($1::uuid)", [
      qRows[0].item_id,
    ]),
    previewLapsed: await call(student, "traps.preview_intervals($1::uuid)", [
      qRows[1].item_id,
    ]),
    previewAged: await call(student, "traps.preview_intervals($1::uuid)", [
      qRows[2].item_id,
    ]),
    previewCapped: await call(student, "traps.preview_intervals($1::uuid)", [
      qRows[3].item_id,
    ]),
    previewSameDay: await call(student, "traps.preview_intervals($1::uuid)", [
      qRows[4].item_id,
    ]),
    dailyFalse: await call(student, "traps.daily_set(false)"),
    dailyTrue: await call(student, "traps.daily_set(true)"),
    bankPage: await call(
      student,
      "traps.bank_page(null, null, array['all'], 'any', $1, null, null, 10)",
      [seedHex],
    ),
  });

  const before = await snapshotAll();

  // Apply the SQL rewrite migration in place and capture the identical snapshot.
  await db.exec(
    await readFile(`postgres/migrations/${TARGET_MIGRATION}`, "utf8"),
  );
  const after = await snapshotAll();

  assert.deepEqual(
    after.qvNew,
    before.qvNew,
    "question_view new item mismatch",
  );
  assert.deepEqual(
    after.qvLapsed,
    before.qvLapsed,
    "question_view lapsed item mismatch",
  );
  assert.deepEqual(
    after.qvAged,
    before.qvAged,
    "question_view aged item mismatch",
  );
  assert.deepEqual(
    after.qvCapped,
    before.qvCapped,
    "question_view capped item mismatch",
  );
  assert.deepEqual(
    after.qvSameDay,
    before.qvSameDay,
    "question_view same-day item mismatch",
  );
  assert.deepEqual(
    after.qvNullActor,
    before.qvNullActor,
    "question_view null actor mismatch",
  );
  assert.equal(
    after.qvNullActor.intervalPreview,
    null,
    "null actor must yield null intervalPreview",
  );
  assert.equal(after.qvMissing, null, "missing item must yield null");
  assert.deepEqual(
    after.previewNew,
    before.previewNew,
    "preview_intervals new mismatch",
  );
  assert.deepEqual(
    after.previewLapsed,
    before.previewLapsed,
    "preview_intervals lapsed mismatch",
  );
  assert.deepEqual(
    after.previewAged,
    before.previewAged,
    "preview_intervals aged mismatch",
  );
  assert.deepEqual(
    after.previewCapped,
    before.previewCapped,
    "preview_intervals capped mismatch",
  );
  assert.deepEqual(
    after.previewSameDay,
    before.previewSameDay,
    "preview_intervals same-day mismatch",
  );
  assert.deepEqual(
    after.dailyFalse,
    before.dailyFalse,
    "daily_set(false) mismatch",
  );
  assert.deepEqual(
    after.dailyTrue,
    before.dailyTrue,
    "daily_set(true) mismatch",
  );
  assert.deepEqual(after.bankPage, before.bankPage, "bank_page mismatch");

  // Verify explicit expected values on intervalPreview.
  assert.deepEqual(after.qvNew.intervalPreview, {
    sure: 3,
    unsure: 2,
    guess: 1,
    wrong: 1,
    sameDay: false,
  });
  assert.deepEqual(after.qvLapsed.intervalPreview, {
    sure: 3,
    unsure: 2,
    guess: 1,
    wrong: 1,
    sameDay: false,
  });
  assert.deepEqual(after.qvAged.intervalPreview, {
    sure: 20,
    unsure: 12,
    guess: 1,
    wrong: 1,
    sameDay: false,
  });
  assert.deepEqual(after.qvCapped.intervalPreview, {
    sure: 180,
    unsure: 180,
    guess: 1,
    wrong: 1,
    sameDay: false,
  });
  assert.deepEqual(after.qvSameDay.intervalPreview, {
    sure: 10,
    unsure: 10,
    guess: 1,
    wrong: 1,
    sameDay: true,
  });

  // Verify traps.reschedule (via traps.answer) uses the SQL traps.next_interval accurately.
  // 1) New item answered sure -> interval 3, reps 1, lapses 0
  await call(
    student,
    "traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)",
    [
      qRows[0].item_id,
      versionByItem.get(qRows[0].item_id),
      [1],
      "sure",
      "practice",
      null,
    ],
  );
  const sNew = (
    await db.query(
      "select interval_days, (due_on - traps.today())::int as diff, reps, lapses from traps.item_schedule where student_id=$1 and item_id=$2",
      [student, qRows[0].item_id],
    )
  ).rows[0];
  assert.deepEqual(sNew, { interval_days: 3, diff: 3, reps: 1, lapses: 0 });

  // 2) Same-day repeat answered sure -> unchanged (same_day = true)
  await call(
    student,
    "traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)",
    [
      qRows[0].item_id,
      versionByItem.get(qRows[0].item_id),
      [1],
      "sure",
      "practice",
      null,
    ],
  );
  const sSame = (
    await db.query(
      "select interval_days, (due_on - traps.today())::int as diff, reps, lapses from traps.item_schedule where student_id=$1 and item_id=$2",
      [student, qRows[0].item_id],
    )
  ).rows[0];
  assert.deepEqual(sSame, { interval_days: 3, diff: 3, reps: 1, lapses: 0 });

  // 3) Aged item answered unsure -> interval 12, reps 3, lapses 0
  await call(
    student,
    "traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)",
    [
      qRows[2].item_id,
      versionByItem.get(qRows[2].item_id),
      [1],
      "unsure",
      "practice",
      null,
    ],
  );
  const sAged = (
    await db.query(
      "select interval_days, (due_on - traps.today())::int as diff, reps, lapses from traps.item_schedule where student_id=$1 and item_id=$2",
      [student, qRows[2].item_id],
    )
  ).rows[0];
  assert.deepEqual(sAged, { interval_days: 12, diff: 12, reps: 3, lapses: 0 });

  // 4) Capped item answered wrong -> interval 1, reps 0, lapses 1
  await call(
    student,
    "traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)",
    [
      qRows[3].item_id,
      versionByItem.get(qRows[3].item_id),
      [0],
      "sure",
      "practice",
      null,
    ],
  );
  const sWrong = (
    await db.query(
      "select interval_days, (due_on - traps.today())::int as diff, reps, lapses from traps.item_schedule where student_id=$1 and item_id=$2",
      [student, qRows[3].item_id],
    )
  ).rows[0];
  assert.deepEqual(sWrong, { interval_days: 1, diff: 1, reps: 0, lapses: 1 });
});
