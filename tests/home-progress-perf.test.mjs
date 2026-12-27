import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import assert from "node:assert/strict";
import { test } from "node:test";

const OMITTED_KEYS = [
  "pacing",
  "subjects",
  "retention",
  "streak",
  "dueToday",
  "recheck",
  "comparison",
  "answeredToday",
  "dailyDoneToday",
  "missedDays",
  "recheckOpensOn",
  "recheckOpensAt",
];

test("home_progress_with_plan: slim contract, diagnostic states, EXPLAIN plans, and heavy-history benchmark", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  const files = (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`postgres/migrations/${file}`, "utf8"));
  }

  const mkActor = async (role) => {
    const id = crypto.randomUUID();
    await db.query(
      "insert into gate.members(user_id, role, credential_verified_at) values($1, $2, now())",
      [id, role],
    );
    return id;
  };

  const as = (user, expr, args = [], role = "recall_web") =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: user }),
      ]);
      return tx.query(`select ${expr} as res`, args);
    });

  // Seed 20 concepts and 200 published questions across 10 subjects.
  const subjects = [
    "Medicine",
    "Surgery",
    "Pathology",
    "Pharmacology",
    "Anatomy",
    "Physiology",
    "Biochemistry",
    "Microbiology",
    "Pediatrics",
    "Ophthalmology",
  ];
  for (let c = 0; c < 20; c++) {
    await db.query(
      "insert into traps.concepts(concept_id, subject, title) values($1, $2, $3)",
      [`MED-home-${c}`, subjects[c % subjects.length], `Home concept ${c}`],
    );
  }
  const items = [];
  for (let i = 0; i < 200; i++) {
    const itemId = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    const conceptId = `MED-home-${i % 20}`;
    items.push({ itemId, versionId, conceptId });
    const body = {
      itemId: `HOME-q${i}`,
      conceptId,
      title: `Home Q${i}`,
      stem: `Clinical vignette ${i}. Which option is right?`,
      options: [0, 1, 2, 3].map((k) => ({
        text: `Option ${k}`,
        rationale: `Rationale ${k}`,
      })),
      answerIndex: 1,
      anchors: [],
    };
    await db.query(
      "insert into gate.items(id, kind, tier, purpose) values($1, 'question', 'C', 'normal')",
      [itemId],
    );
    await db.query(
      "insert into gate.versions(id, item_id, body) values($1, $2, $3::jsonb)",
      [versionId, itemId, JSON.stringify(body)],
    );
    await db.query(
      "insert into traps.published(item_id, kind, concept_id, body, version_id) values($1, 'question', $2, $3::jsonb, $4)",
      [itemId, conceptId, JSON.stringify(body), versionId],
    );
  }

  // 1. First-time student: 0 attempts, no baseline.
  const fresh = await mkActor("student");
  const freshHome = (await as(fresh, "traps.home_bundle(true)")).rows[0].res;
  assert.deepEqual(freshHome.progress, {
    dailySize: 20,
    answered: 0,
    recheckOpen: false,
    baseline: null,
  });
  for (const key of OMITTED_KEYS) {
    assert.equal(
      key in freshHome.progress,
      false,
      `fresh home_bundle.progress must omit ${key}`,
    );
  }

  // Direct calls to internal helper denied for student roles.
  await assert.rejects(
    as(
      fresh,
      "traps.home_progress_with_plan($1::uuid, 20)",
      [fresh],
      "recall_web",
    ),
    { code: "42501" },
  );
  await assert.rejects(
    as(
      fresh,
      "traps.home_progress_with_plan($1::uuid, 20)",
      [fresh],
      "recall_student",
    ),
    { code: "42501" },
  );

  // 2. Student with in-progress baseline, then finished baseline (<30d, >=30d), then finished recheck.
  const diagStudent = await mkActor("student");
  const diag = (await as(diagStudent, "traps.start_diagnostic('baseline')"))
    .rows[0].res;
  assert.ok(diag.items.length >= 3);
  for (let i = 0; i < 3; i++) {
    const it = diag.items[i];
    await as(
      diagStudent,
      "traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int)",
      [
        it.itemId,
        it.versionId,
        [1],
        "sure",
        "diagnostic",
        crypto.randomUUID(),
        15000,
      ],
    );
  }
  const inProgHome = (await as(diagStudent, "traps.home_bundle(true)")).rows[0]
    .res;
  const inProgFull = (await as(diagStudent, "traps.progress()")).rows[0].res;
  assert.equal(inProgHome.progress.answered, 1);
  assert.equal(inProgHome.progress.recheckOpen, false);
  assert.deepEqual(inProgHome.progress.baseline, {
    finishedAt: null,
    total: inProgFull.baseline.total,
    answered: 3,
  });

  // Mark baseline finished 5 days ago -> recheck not yet open.
  await db.query(
    "update traps.diagnostics set finished_at = clock_timestamp() - interval '5 days' where student_id = $1 and kind = 'baseline'",
    [diagStudent],
  );
  const finRecent = (await as(diagStudent, "traps.home_bundle(true)")).rows[0]
    .res;
  assert.ok(finRecent.progress.baseline.finishedAt !== null);
  assert.equal(
    finRecent.progress.baseline.answered,
    finRecent.progress.baseline.total,
  );
  assert.equal(finRecent.progress.recheckOpen, false);

  // Move baseline finished_at to 31 days ago -> recheck opens.
  await db.query(
    "update traps.diagnostics set finished_at = clock_timestamp() - interval '31 days' where student_id = $1 and kind = 'baseline'",
    [diagStudent],
  );
  const finOpen = (await as(diagStudent, "traps.home_bundle(true)")).rows[0]
    .res;
  assert.equal(finOpen.progress.recheckOpen, true);

  // Finish recheck -> recheckOpen becomes false again.
  const baseRow = (
    await db.query(
      "select item_ids from traps.diagnostics where student_id = $1 and kind = 'baseline'",
      [diagStudent],
    )
  ).rows[0];
  await db.query(
    "insert into traps.diagnostics(student_id, kind, item_ids, started_at, finished_at) values($1, 'recheck', $2, clock_timestamp() - interval '1 hour', clock_timestamp())",
    [diagStudent, baseRow.item_ids],
  );
  const finClosed = (await as(diagStudent, "traps.home_bundle(true)")).rows[0]
    .res;
  assert.equal(finClosed.progress.recheckOpen, false);

  // 3. Heavy-history student: 2,000 attempts + 400 submitted mock answers.
  const heavy = await mkActor("student");
  const attemptValues = [];
  for (let i = 0; i < 2000; i++) {
    const it = items[i % items.length];
    const dayAgo = 1 + (i % 120);
    const mode = i % 3 === 0 ? "daily" : "practice";
    const elapsedMs = 15000 + (i % 75) * 1000;
    attemptValues.push(
      `('${heavy}', '${it.conceptId}', '${it.itemId}', '${it.versionId}', 1, array[1], ${i % 2 === 0}, 'sure', '${mode}', false, ${elapsedMs}, clock_timestamp() - interval '${dayAgo} days')`,
    );
  }
  await db.exec(
    `insert into traps.attempts(student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_cleared, elapsed_ms, created_at)
     values ${attemptValues.join(",")}`,
  );

  // Seed 2 submitted mock sessions x 200 mock_answers = 400 submitted mock answers.
  const allItemIds = items.map((x) => x.itemId);
  const allVersionIds = items.map((x) => x.versionId);
  for (let m = 0; m < 2; m++) {
    const sessionId = crypto.randomUUID();
    const sections = JSON.stringify([
      { index: 0, label: "Part A", startIndex: 0, endIndex: 199 },
    ]);
    await db.query(
      `insert into traps.mock_sessions(id, student_id, profile_id, started_at, deadline_at, submitted_at, item_ids, version_ids, sections)
       values($1, $2, 'neet-pg', clock_timestamp() - interval '${10 + m} days', clock_timestamp() - interval '${10 + m} days' + interval '3 hours', clock_timestamp() - interval '${10 + m} days' + interval '2 hours', $3::uuid[], $4::uuid[], $5::jsonb)`,
      [sessionId, heavy, allItemIds, allVersionIds, sections],
    );
    const mockVals = [];
    for (let i = 0; i < 200; i++) {
      const it = items[i];
      const elapsedMs = 20000 + (i % 60) * 1000;
      mockVals.push(
        `('${sessionId}', ${i}, '${it.itemId}', '${it.versionId}', array[${i % 2 === 0 ? 1 : 0}], 'sure', false, true, ${elapsedMs})`,
      );
    }
    await db.exec(
      `insert into traps.mock_answers(session_id, item_index, item_id, version_id, selected_indices, confidence, marked, visited, elapsed_ms)
       values ${mockVals.join(",")}`,
    );
  }

  // Also seed a finished baseline for heavy student so home_progress_with_plan exercises the finished-baseline path.
  await db.query(
    `insert into traps.diagnostics(student_id, kind, item_ids, started_at, finished_at)
     values($1, 'baseline', $2::uuid[], clock_timestamp() - interval '15 days', clock_timestamp() - interval '15 days' + interval '20 minutes')`,
    [heavy, items.slice(0, 20).map((x) => x.itemId)],
  );

  await db.exec("vacuum analyze");

  // Verify function definitions avoid progress_with_plan, mock_answers, and window functions.
  const bundleDef = (
    await db.query(
      "select pg_get_functiondef('traps.home_bundle(boolean)'::regprocedure) as def",
    )
  ).rows[0].def;
  assert.match(bundleDef, /traps\.home_progress_with_plan\(/);
  assert.doesNotMatch(bundleDef, /traps\.progress_with_plan\(/);

  const helperDef = (
    await db.query(
      "select pg_get_functiondef('traps.home_progress_with_plan(uuid,int)'::regprocedure) as def",
    )
  ).rows[0].def;
  assert.doesNotMatch(
    helperDef,
    /mock_answers|mock_sessions/i,
    "home_progress_with_plan must not touch mock tables",
  );
  assert.doesNotMatch(
    helperDef,
    /\bover\s*\(/i,
    "home_progress_with_plan must not use window functions over attempts",
  );

  // Verify EXPLAIN plans for home_progress_with_plan probes avoid scanning mock_answers and avoid WindowAgg.
  const existsPlanFresh = (
    await db.query(
      "explain (analyze, buffers) select exists (select 1 from traps.attempts a where a.student_id = $1)",
      [fresh],
    )
  ).rows
    .map((r) => r["QUERY PLAN"])
    .join("\n");
  assert.match(
    existsPlanFresh,
    /Index (?:Only )?Scan using attempts_student_/,
    "fresh student existence probe must use a student_id index on traps.attempts",
  );
  assert.doesNotMatch(existsPlanFresh, /WindowAgg|mock_answers/i);

  const existsPlanHeavy = (
    await db.query(
      "explain (analyze, buffers) select exists (select 1 from traps.attempts a where a.student_id = $1)",
      [heavy],
    )
  ).rows
    .map((r) => r["QUERY PLAN"])
    .join("\n");
  assert.doesNotMatch(existsPlanHeavy, /WindowAgg|mock_answers/i);
  assert.match(
    existsPlanHeavy,
    /rows=1(?:\.00)? loops=1/,
    "heavy student existence probe must stop at first row",
  );

  const diagPlan = (
    await db.query(
      "explain (analyze, buffers) select * from traps.diagnostics d where d.student_id = $1 and d.kind = 'baseline'",
      [heavy],
    )
  ).rows
    .map((r) => r["QUERY PLAN"])
    .join("\n");
  assert.doesNotMatch(diagPlan, /WindowAgg|mock_answers/i);
  assert.match(
    diagPlan,
    /rows=1(?:\.00)? loops=1/,
    "baseline diagnostic lookup must return at most 1 row",
  );

  // Confirm slim home_progress_with_plan does dramatically fewer buffer hits than progress_with_plan.
  const parseTopHits = (rows) => {
    const line = rows
      .map((r) => r["QUERY PLAN"])
      .find((l) => /^\s*Buffers:/.test(l));
    const m = line && /shared hit=(\d+)/.exec(line);
    return m ? Number(m[1]) : Infinity;
  };
  const slimHits = parseTopHits(
    (
      await db.query(
        "explain (analyze, buffers) select traps.home_progress_with_plan($1, 20)",
        [heavy],
      )
    ).rows,
  );
  const fullHits = parseTopHits(
    (
      await db.query(
        "explain (analyze, buffers) select traps.progress_with_plan($1, 20, 0)",
        [heavy],
      )
    ).rows,
  );
  assert.ok(
    slimHits < fullHits,
    `expected home_progress_with_plan hits (${slimHits}) < progress_with_plan hits (${fullHits})`,
  );

  // Create a reference full-progress home_bundle function in pg_temp and benchmark both.
  await db.exec(`
    create function pg_temp.home_bundle_full_progress(p_include_onboarding boolean default true) returns jsonb
    language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
    declare
      v_student uuid;
      v_plan record;
      v_trap_summary jsonb;
      v_progress jsonb;
      v_home jsonb;
      v_activity jsonb;
      v_onboarding jsonb := null;
      v_queues jsonb;
      v_resolved_issues int;
    begin
      if gate.role_of() is distinct from 'student' then
        raise exception 'not permitted' using errcode = '42501';
      end if;
      v_student := gate.actor();
      select * into v_plan from traps.adaptive_daily_plan(v_student);
      v_trap_summary := traps.today_trap_summary();
      v_progress := traps.progress_with_plan(v_student, v_plan.daily_target, v_plan.missed_days);
      v_home := traps.home();
      v_activity := traps.activity(7);
      if coalesce(p_include_onboarding, false) then
        v_onboarding := traps.onboarding_state_with_plan(v_student, v_plan.daily_target);
      end if;
      v_queues := traps.queue_counts();
      v_resolved_issues := traps.resolved_issues_count();
      return jsonb_build_object(
        'trapSummary', v_trap_summary,
        'progress', v_progress,
        'home', v_home,
        'activity', v_activity,
        'onboarding', v_onboarding,
        'queues', v_queues,
        'resolvedIssues', v_resolved_issues,
        'profile', traps.study_profile_with_plan(
          v_student, v_plan.daily_target, v_plan.review_target, v_plan.new_target, v_plan.missed_days
        )
      );
    end;
    $$;
    grant execute on function pg_temp.home_bundle_full_progress(boolean) to recall_web;
  `);

  // Warm up both code paths once.
  const slimRes = (await as(heavy, "traps.home_bundle(true)")).rows[0].res;
  const fullRes = (await as(heavy, "pg_temp.home_bundle_full_progress(true)"))
    .rows[0].res;

  // Verify parity on the 4 Home fields while full-progress still has all 2,000 attempts & 400 mock answers.
  assert.equal(fullRes.progress.answered, 2000);
  assert.equal(fullRes.progress.pacing.measuredCount, 2400);
  assert.deepEqual(slimRes.progress, {
    dailySize: fullRes.progress.dailySize,
    answered: 1,
    recheckOpen: fullRes.progress.recheckOpen,
    baseline: {
      finishedAt: fullRes.progress.baseline.finishedAt,
      total: fullRes.progress.baseline.total,
      answered: fullRes.progress.baseline.total,
    },
  });

  // Measure 5 alternating iterations of each to avoid ordering bias.
  const runs = 5;
  let slimTotalMs = 0;
  let fullTotalMs = 0;
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    await as(heavy, "traps.home_bundle(true)");
    slimTotalMs += performance.now() - t0;

    const t1 = performance.now();
    await as(heavy, "pg_temp.home_bundle_full_progress(true)");
    fullTotalMs += performance.now() - t1;
  }

  assert.ok(
    slimTotalMs < fullTotalMs,
    `expected traps.home_bundle(true) (${slimTotalMs.toFixed(1)}ms) to be faster than reference full-progress home_bundle (${fullTotalMs.toFixed(1)}ms)`,
  );
});
