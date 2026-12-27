import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";

const DENIED = { code: "42501" };
const INVALID = { code: "22023" };
const WRONG_STATE = { code: "55000" };

const CONCEPTS = [
  ...Array.from({ length: 4 }, (_, i) => ({
    conceptId: `MED-mp-${i + 1}`,
    subject: "Medicine",
    title: `Medicine MP ${i + 1}`,
    aliases: [],
  })),
  ...Array.from({ length: 2 }, (_, i) => ({
    conceptId: `PHR-mp-${i + 1}`,
    subject: "Pharmacology",
    title: `Pharmacology MP ${i + 1}`,
    aliases: [],
  })),
];

const mkQ = (itemId, conceptId, findings = undefined) => ({
  kind: "question",
  tier: "C",
  body: {
    itemId,
    conceptId,
    title: `Q ${itemId}`,
    stem: `A 52-year-old patient presents with finding ${itemId}. What is the diagnosis?`,
    options: [0, 1, 2, 3].map((i) => ({
      text: `Option ${i} for ${itemId}`,
      rationale: `Rationale ${i}`,
    })),
    answerIndex: 1,
    anchors: [],
    ...(findings ? { findings } : {}),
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
      core: "Core rule.",
      trap: "Trap rule.",
      anchors: [],
    },
  })),
  // 12 Medicine questions (enough to exceed 10-question readiness floor) + 4 Pharmacology questions
  ...CONCEPTS.slice(0, 4).flatMap((c) =>
    [1, 2, 3].map((n) =>
      mkQ(
        `${c.conceptId}-q${n}`,
        c.conceptId,
        n === 1 ? [{ start: 0, end: 12 }] : undefined,
      ),
    ),
  ),
  ...CONCEPTS.slice(4).flatMap((c) =>
    [1, 2].map((n) => mkQ(`${c.conceptId}-q${n}`, c.conceptId)),
  ),
];

test("missing-pieces SQL migrations (Phases 1-4)", async (t) => {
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

  await as(agent, "recall_agent", "select traps.upsert_concepts($1::jsonb)", [
    JSON.stringify(CONCEPTS),
  ]);
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    ["mp-fixture", JSON.stringify(ENTRIES)],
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
      "select item_id, version_id, concept_id, body from traps.published where kind = 'question' order by concept_id, item_id",
    )
  ).rows;
  const answer = (who, item, chosen, confidence, mode = "practice") =>
    call(who, "traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)", [
      item,
      versionByItem.get(item),
      [chosen],
      confidence,
      mode,
      null,
    ]);

  await t.test(
    "4.4 preview_intervals matches traps.answer across new, same-day, aged, and wrong",
    async () => {
      const item = qRows[0].item_id;
      const pNew = await call(s1, "traps.preview_intervals($1::uuid)", [item]);
      assert.deepEqual(pNew, {
        sure: 3,
        unsure: 2,
        guess: 1,
        wrong: 1,
        sameDay: false,
      });

      const g1 = await answer(s1, item, 1, "sure");
      assert.equal(g1.correct, true);
      const today = (await db.query("select traps.today() as d")).rows[0].d;
      const due1 = (
        await db.query(
          "select due_on - traps.today() as diff from traps.item_schedule where student_id = $1 and item_id = $2",
          [s1, item],
        )
      ).rows[0].diff;
      assert.equal(due1, pNew.sure);
      assert.ok(today);

      // Same-day repeat: preview reports sameDay = true and interval does not move on repeat.
      const pSame = await call(s1, "traps.preview_intervals($1::uuid)", [item]);
      assert.equal(pSame.sameDay, true);
      assert.equal(pSame.sure, 3);
      await answer(s1, item, 1, "sure");
      const dueSame = (
        await db.query(
          "select due_on - traps.today() as diff from traps.item_schedule where student_id = $1 and item_id = $2",
          [s1, item],
        )
      ).rows[0].diff;
      assert.equal(dueSame, 3);

      // Aged reps=2 at 8 days: sure = ceil(8 * 2.5) = 20, unsure = ceil(8 * 1.5) = 12
      await db.query(
        "update traps.item_schedule set reps = 2, interval_days = 8, last_at = clock_timestamp() - interval '2 days' where student_id = $1 and item_id = $2",
        [s1, item],
      );
      const pAged = await call(s1, "traps.preview_intervals($1::uuid)", [item]);
      assert.deepEqual(pAged, {
        sure: 20,
        unsure: 12,
        guess: 1,
        wrong: 1,
        sameDay: false,
      });
      await answer(s1, item, 1, "sure");
      const dueAged = (
        await db.query(
          "select due_on - traps.today() as diff from traps.item_schedule where student_id = $1 and item_id = $2",
          [s1, item],
        )
      ).rows[0].diff;
      assert.equal(dueAged, 20);

      // Wrong answer resets to 1 day
      await answer(s1, item, 0, "sure");
      const dueWrong = (
        await db.query(
          "select due_on - traps.today() as diff, reps from traps.item_schedule where student_id = $1 and item_id = $2",
          [s1, item],
        )
      ).rows[0];
      assert.equal(dueWrong.diff, 1);
      assert.equal(dueWrong.reps, 0);
    },
  );

  await t.test(
    "4.4 question_view embeds intervalPreview matching preview_intervals in daily_set and bank_page across new, same-day, aged, and wrong schedules",
    async () => {
      const who = await newId("student");
      // Pick 4 items from distinct concepts so daily_set includes due + fresh items together
      const byConcept = new Map();
      for (const r of qRows)
        if (!byConcept.has(r.concept_id)) byConcept.set(r.concept_id, r);
      const [rNew, rSameDay, rAged, rWrong] = [...byConcept.values()].slice(
        0,
        4,
      );
      const [qNew, qSameDay, qAged, qWrong] = [
        rNew.item_id,
        rSameDay.item_id,
        rAged.item_id,
        rWrong.item_id,
      ];

      // Same-day right answer
      await answer(who, qSameDay, 1, "sure");

      // Aged reps=2 at 8 days (due today so it also appears in daily_set)
      await answer(who, qAged, 1, "sure");
      await db.query(
        "update traps.attempts set created_at = created_at - interval '2 days' where student_id = $1 and item_id = $2",
        [who, qAged],
      );
      await db.query(
        "update traps.item_schedule set reps = 2, interval_days = 8, due_on = traps.today(), last_at = clock_timestamp() - interval '2 days' where student_id = $1 and item_id = $2",
        [who, qAged],
      );

      // Wrong answer (reps=0, interval=1; backdate attempt and due_on so it also appears in daily_set)
      await answer(who, qWrong, 0, "sure");
      await db.query(
        "update traps.attempts set created_at = created_at - interval '1 day' where student_id = $1 and item_id = $2",
        [who, qWrong],
      );
      await db.query(
        "update traps.item_schedule set due_on = traps.today(), last_at = clock_timestamp() - interval '1 day' where student_id = $1 and item_id = $2",
        [who, qWrong],
      );

      const expected = new Map();
      for (const id of [qNew, qSameDay, qAged, qWrong]) {
        expected.set(
          id,
          await call(who, "traps.preview_intervals($1::uuid)", [id]),
        );
      }
      assert.deepEqual(expected.get(qNew), {
        sure: 3,
        unsure: 2,
        guess: 1,
        wrong: 1,
        sameDay: false,
      });
      assert.deepEqual(expected.get(qSameDay), {
        sure: 3,
        unsure: 3,
        guess: 1,
        wrong: 1,
        sameDay: true,
      });
      assert.deepEqual(expected.get(qAged), {
        sure: 20,
        unsure: 12,
        guess: 1,
        wrong: 1,
        sameDay: false,
      });
      assert.deepEqual(expected.get(qWrong), {
        sure: 3,
        unsure: 2,
        guess: 1,
        wrong: 1,
        sameDay: false,
      });

      // bank_page covers all 4 schedule states across initial and cursor load-ahead pages
      const bankItems = [];
      let afterHash = null;
      let afterId = null;
      for (let guard = 0; guard < 5; guard++) {
        const page = await call(
          who,
          "traps.bank_page($1::text[], $2::text, $3::text[], $4::text, $5::text, $6::text, $7::uuid, $8::int)",
          [
            null,
            null,
            ["all"],
            "any",
            "0123456789abcdef0123456789abcdef",
            afterHash,
            afterId,
            10,
          ],
        );
        bankItems.push(...page.items);
        if (!page.hasMore || !page.nextCursor) break;
        [afterHash, afterId] = page.nextCursor.split(".");
      }
      const bankById = new Map(bankItems.map((it) => [it.itemId, it]));
      for (const id of [qNew, qSameDay, qAged, qWrong]) {
        assert.ok(bankById.has(id), `bank_page missing ${id}`);
        assert.deepEqual(
          bankById.get(id).intervalPreview,
          expected.get(id),
          `bank_page intervalPreview mismatch for ${id}`,
        );
      }
      assert.ok(!JSON.stringify(bankItems).includes("answerIndex"));
      assert.ok(!JSON.stringify(bankItems).includes("Rationale"));
      assert.ok(!JSON.stringify(bankItems).includes('"findings"'));

      // daily_set returns items whose intervalPreview matches preview_intervals exactly
      const daily = await call(who, "traps.daily_set(false)");
      assert.ok(daily.items.length > 0);
      for (const item of daily.items) {
        const p = await call(who, "traps.preview_intervals($1::uuid)", [
          item.itemId,
        ]);
        assert.deepEqual(
          item.intervalPreview,
          p,
          `daily_set intervalPreview mismatch for ${item.itemId}`,
        );
      }
      const dailyById = new Map(daily.items.map((it) => [it.itemId, it]));
      assert.deepEqual(
        dailyById.get(qNew)?.intervalPreview,
        expected.get(qNew),
      );
      assert.deepEqual(
        dailyById.get(qAged)?.intervalPreview,
        expected.get(qAged),
      );
      assert.deepEqual(
        dailyById.get(qWrong)?.intervalPreview,
        expected.get(qWrong),
      );
      assert.ok(!JSON.stringify(daily.items).includes("answerIndex"));
      assert.ok(!JSON.stringify(daily.items).includes("Rationale"));
      assert.ok(!JSON.stringify(daily.items).includes('"findings"'));

      // Without gate.actor(), traps.question_view still works and returns intervalPreview: null
      const noActor = (
        await db.query(
          "select traps.question_view($1::uuid, $2::text, $3::jsonb) as r",
          [qNew, rNew.concept_id, rNew.body],
        )
      ).rows[0].r;
      assert.equal(noActor.itemId, qNew);
      assert.equal(noActor.intervalPreview, null);
    },
  );

  await t.test(
    "4.1 queue_counts equals queue_set length for all three queues",
    async () => {
      const who = await newId("student");
      // Seed 2 wrong answers (one sure -> confident miss + recent mistake, one unsure -> recent mistake)
      await answer(who, qRows[0].item_id, 0, "sure");
      await answer(who, qRows[1].item_id, 0, "unsure");
      // Make qRows[2] slipping (due today)
      await answer(who, qRows[2].item_id, 1, "sure");
      await db.query(
        "update traps.item_schedule set due_on = traps.today() where student_id = $1 and item_id = $2",
        [who, qRows[2].item_id],
      );

      const counts = await call(who, "traps.queue_counts()");
      const sSet = await call(who, "traps.queue_set($1, $2)", ["slipping", 50]);
      const rSet = await call(who, "traps.queue_set($1, $2)", [
        "recent_mistakes",
        50,
      ]);
      const cSet = await call(who, "traps.queue_set($1, $2)", [
        "confident_misses",
        50,
      ]);

      assert.equal(counts.slipping, sSet.length);
      assert.equal(counts.recentMistakes, rSet.length);
      assert.equal(counts.confidentMisses, cSet.length);
      assert.equal(counts.slipping, 1);
      assert.equal(counts.recentMistakes, 2);
      assert.equal(counts.confidentMisses, 1);
      // Keys never leaked
      assert.ok(!JSON.stringify(cSet).includes("answerIndex"));
    },
  );

  await t.test(
    "4.3 concept_clearance matches SQL clearance rule across edge cases",
    async () => {
      const who = await newId("student");
      const cId = "MED-mp-1";
      const cQs = qRows.filter((r) => r.concept_id === cId);
      const gt = await call(
        who,
        "traps.log_gt($1, $2, current_date, null, 100, 10)",
        ["Portal", "GT 1"],
      );
      await call(who, "traps.add_entry($1::uuid, $2, null, null, false)", [
        gt,
        cId,
      ]);

      // Hunt answer does not count toward clearance
      await answer(who, cQs[0].item_id, 1, null, "hunt");
      let cc = await call(who, "traps.concept_clearance($1)", [cId]);
      assert.equal(cc.sureCorrect.length, 0);
      assert.equal(cc.clearedAt, null);

      // Same question answered Sure-correct twice -> still 1 distinct item
      await answer(who, cQs[0].item_id, 1, "sure", "practice");
      await answer(who, cQs[0].item_id, 1, "sure", "practice");
      cc = await call(who, "traps.concept_clearance($1)", [cId]);
      assert.equal(cc.sureCorrect.length, 1);
      assert.ok(cc.nextEligibleOn);
      assert.equal(cc.clearedAt, null);

      // Different question less than 7 days apart -> still not cleared
      await answer(who, cQs[1].item_id, 1, "sure", "practice");
      cc = await call(who, "traps.concept_clearance($1)", [cId]);
      assert.equal(cc.clearedAt, null);

      // Backdate first attempt by 8 days, then answer different question -> cleared!
      await db.query(
        "update traps.entries set created_at = created_at - interval '10 days' where student_id = $1 and concept_id = $2",
        [who, cId],
      );
      await db.query(
        "update traps.attempts set created_at = created_at - interval '8 days' where student_id = $1 and item_id = $2",
        [who, cQs[0].item_id],
      );
      await answer(who, cQs[2].item_id, 1, "sure", "practice");
      cc = await call(who, "traps.concept_clearance($1)", [cId]);
      assert.ok(cc.clearedAt);
    },
  );

  await t.test(
    "5.1 & D5 saved_items, bank_source_counts, and bank_custom_set",
    async () => {
      const who = await newId("student");
      const t1 = await call(who, "traps.toggle_saved_item($1::uuid)", [
        qRows[0].item_id,
      ]);
      assert.equal(t1.saved, true);
      assert.deepEqual(await call(who, "traps.saved_item_ids()"), [
        qRows[0].item_id,
      ]);
      // Student isolation
      assert.deepEqual(await call(s2, "traps.saved_item_ids()"), []);

      await answer(who, qRows[1].item_id, 1, "guess");
      const counts = await call(who, "traps.bank_source_counts($1::text[])", [
        ["Medicine"],
      ]);
      assert.equal(counts.saved, 1);
      assert.equal(counts.guessed_right, 1);

      const custom = await call(
        who,
        "traps.bank_custom_set($1::text[], $2::text[], $3, $4)",
        [["Medicine"], ["saved", "guessed_right"], "any", 10],
      );
      assert.equal(custom.length, 2);
      assert.ok(!JSON.stringify(custom).includes("answerIndex"));

      const t2 = await call(who, "traps.toggle_saved_item($1::uuid)", [
        qRows[0].item_id,
      ]);
      assert.equal(t2.saved, false);
    },
  );

  await t.test(
    "5.3 & D4 subject_readiness enforces 10-question minimum and 80/60 bands",
    async () => {
      const who = await newId("student");
      const medQs = qRows.filter((r) => r.concept_id.startsWith("MED-"));
      // Answer 10 Medicine questions Sure-correct with long interval -> Ready; Pharmacology has 0 -> insufficient
      for (const q of medQs.slice(0, 10)) {
        await answer(who, q.item_id, 1, "sure");
      }
      await db.query(
        "update traps.item_schedule set interval_days = 120 where student_id = $1",
        [who],
      );
      const rows = await call(who, "traps.subject_readiness()");
      const med = rows.find((r) => r.subject === "Medicine");
      const phr = rows.find((r) => r.subject === "Pharmacology");
      assert.equal(med.studied, 10);
      assert.equal(med.band, "ready");
      assert.ok(med.projectedRecall >= 80);
      assert.equal(phr.band, "insufficient");
      assert.equal(phr.projectedRecall, null);

      // Regression check: function uses double-precision sqrt instead of arbitrary-precision power(
      const fnDef = (
        await db.query(
          "select pg_get_functiondef('traps.subject_readiness()'::regprocedure) as def",
        )
      ).rows[0].def;
      assert.match(
        fnDef,
        /\bsqrt\s*\(/i,
        "traps.subject_readiness() should use sqrt(",
      );
      assert.doesNotMatch(
        fnDef,
        /\bpower\s*\(/i,
        "traps.subject_readiness() should not invoke power(",
      );

      // Reference numeric power(..., -0.5) computation for parity checks
      const refNumericRecall = async (studentId) => {
        const { rows: refRows } = await db.query(
          `with ctx as (
           select traps.today() as v_today,
            case
             when p.target_sitting is not null and p.target_sitting > traps.today()
              then least((p.target_sitting - traps.today())::int, 365)
             else 30
            end as v_horizon
           from (select $1::uuid as student_id) u
           left join traps.prefs p on p.student_id = u.student_id
         ),
         per_item as (
           select c.subject,
            power(
             1.0 + (19.0 / 81.0)
              * (greatest(0, (ctx.v_today - (s.last_at at time zone 'Asia/Kolkata')::date)) + ctx.v_horizon)::numeric
              / greatest(s.interval_days, 1)::numeric,
             -0.5
            ) as projected_r
           from traps.published pub
           join traps.concepts c on c.concept_id = pub.concept_id
           join traps.item_schedule s on s.item_id = pub.item_id and s.student_id = $1
           cross join ctx
           where pub.kind = 'question'
         )
         select subject, round(avg(projected_r) * 100)::int as projected_recall
         from per_item
         group by subject`,
          [studentId],
        );
        return new Map(refRows.map((r) => [r.subject, r.projected_recall]));
      };

      // Exact parity across varied intervals, elapsed days, and horizons (default 30d, 7d, >365d clamped)
      const variedIntervals = [1, 2, 4, 7, 12, 18, 28, 45, 75, 120];
      for (let i = 0; i < 10; i++) {
        await db.query(
          `update traps.item_schedule
         set interval_days = $3, last_at = clock_timestamp() - ($4::text || ' days')::interval
         where student_id = $1 and item_id = $2`,
          [who, medQs[i].item_id, variedIntervals[i], String(i)],
        );
      }
      for (const targetOffset of [null, 7, 30, 180, 500]) {
        if (targetOffset === null) {
          await db.query("delete from traps.prefs where student_id = $1", [
            who,
          ]);
        } else {
          await db.query(
            `insert into traps.prefs (student_id, target_sitting)
           values ($1, traps.today() + $2::int)
           on conflict (student_id) do update set target_sitting = excluded.target_sitting`,
            [who, targetOffset],
          );
        }
        const actual = (await call(who, "traps.subject_readiness()")).find(
          (r) => r.subject === "Medicine",
        );
        const expected = (await refNumericRecall(who)).get("Medicine");
        assert.equal(
          actual.projectedRecall,
          expected,
          `parity mismatch for targetOffset=${targetOffset}`,
        );
      }

      // Band threshold boundary checks: 59 (weak), 60 (close), 79 (close), 80 (ready)
      const boundaryCases = [
        {
          intervalDays: 4,
          targetOffset: 32,
          expectedRecall: 59,
          expectedBand: "weak",
        },
        {
          intervalDays: 4,
          targetOffset: 31,
          expectedRecall: 60,
          expectedBand: "close",
        },
        {
          intervalDays: 12,
          targetOffset: 30,
          expectedRecall: 79,
          expectedBand: "close",
        },
        {
          intervalDays: 12,
          targetOffset: 29,
          expectedRecall: 80,
          expectedBand: "ready",
        },
      ];
      for (const tc of boundaryCases) {
        await db.query(
          "update traps.item_schedule set interval_days = $2, last_at = clock_timestamp() where student_id = $1",
          [who, tc.intervalDays],
        );
        await db.query(
          `insert into traps.prefs (student_id, target_sitting)
         values ($1, traps.today() + $2::int)
         on conflict (student_id) do update set target_sitting = excluded.target_sitting`,
          [who, tc.targetOffset],
        );
        const actual = (await call(who, "traps.subject_readiness()")).find(
          (r) => r.subject === "Medicine",
        );
        const expected = (await refNumericRecall(who)).get("Medicine");
        assert.equal(
          actual.projectedRecall,
          expected,
          `numeric parity mismatch at threshold ${tc.expectedRecall}`,
        );
        assert.equal(actual.projectedRecall, tc.expectedRecall);
        assert.equal(actual.band, tc.expectedBand);
      }
    },
  );

  await t.test(
    "5.4 & D2 option shares are live: null below 50 first attempts, shown from the 50th",
    async () => {
      const target = qRows.at(-1);
      // 49 students answer (first attempts): 30 pick option 1, 19 pick option 0. No refresh job needed.
      let last = null;
      let repeat = null;
      for (let i = 0; i < 49; i++) {
        const st = await newId("student");
        last = await answer(st, target.item_id, i < 30 ? 1 : 0, "sure");
        if (i === 0) repeat = st;
      }
      assert.equal(last.optionShares, null); // 49 first attempts
      // A second answer by the same student is not a first attempt and does not count.
      const again = await answer(repeat, target.item_id, 0, "sure");
      assert.equal(again.optionShares, null);

      // The 50th student's own answer is counted before shares are returned.
      const at50 = await answer(
        await newId("student"),
        target.item_id,
        1,
        "sure",
      );
      assert.ok(at50.optionShares);
      assert.equal(at50.optionShares.attempts, 50);
      assert.equal(
        at50.optionShares.shares.find((s) => s.optionIndex === 1).picks,
        31,
      );
      assert.equal(
        at50.optionShares.shares.find((s) => s.optionIndex === 0).picks,
        19,
      );
      assert.equal(at50.optionShares.correctPct, 62);

      // The repair rebuild gives the same numbers as the trigger.
      await as(lead, "recall_lead", "select study_api.refresh_option_shares()");
      const rebuilt = await answer(
        await newId("student"),
        target.item_id,
        1,
        "sure",
      );
      assert.equal(rebuilt.optionShares.attempts, 51);
      assert.equal(
        rebuilt.optionShares.shares.find((s) => s.optionIndex === 1).picks,
        32,
      );
    },
  );

  await t.test(
    "5.5 followable question_issues lifecycle and student isolation",
    async () => {
      const who = await newId("student");
      const target = qRows[1];
      await answer(who, target.item_id, 0, "sure");
      await call(
        who,
        "traps.report_question_issue($1::uuid, $2::uuid, $3, $4)",
        [
          target.item_id,
          target.version_id,
          "wording",
          "Stem says mg instead of mcg",
        ],
      );

      const mine = await call(who, "traps.my_question_issues()");
      assert.equal(mine.length, 1);
      assert.equal(mine[0].status, "received");
      assert.equal(mine[0].note, "Stem says mg instead of mcg");
      assert.deepEqual(await call(s2, "traps.my_question_issues()"), []);

      // Student cannot update status
      await assert.rejects(
        call(
          who,
          "study_api.update_question_issue($1::uuid, $2, $3, null, $4)",
          [mine[0].id, "fixed", "Nope", "Medicine"],
        ),
        DENIED,
      );

      // Lead reviewer moves to in_review -> fixed
      await as(
        lead,
        "recall_lead",
        "select study_api.update_question_issue($1::uuid, $2, $3, null, $4)",
        [mine[0].id, "in_review", null, "Pharmacology"],
      );
      await as(
        lead,
        "recall_lead",
        "select study_api.update_question_issue($1::uuid, $2, $3, $4::uuid, $5)",
        [
          mine[0].id,
          "fixed",
          "Corrected unit to mcg.",
          target.version_id,
          "Pharmacology",
        ],
      );
      const updated = (await call(who, "traps.my_question_issues()"))[0];
      assert.equal(updated.status, "fixed");
      assert.equal(updated.resolutionNote, "Corrected unit to mcg.");
      assert.equal(updated.reviewerRole, "A pharmacology reviewer");
      assert.ok(updated.resolvedAt);
      assert.equal(await call(who, "traps.resolved_issues_count()"), 1);
    },
  );

  await t.test(
    "6.1 findings validation and post-grade reveal only",
    async () => {
      const withFindings = qRows.find(
        (r) => Array.isArray(r.body.findings) && r.body.findings.length > 0,
      );
      assert.ok(withFindings);
      // Out-of-bounds finding rejected on insert
      await assert.rejects(
        db.query(
          `insert into gate.versions(item_id, body) values ($1, $2::jsonb)`,
          [
            withFindings.item_id,
            JSON.stringify({
              stem: "Short",
              findings: [{ start: 0, end: 99 }],
            }),
          ],
        ),
        INVALID,
      );
      // Pre-grade question_view has no findings; post-grade answer has findings
      const pre = await call(s2, "traps.queue_set($1, $2)", ["slipping", 5]);
      assert.ok(!JSON.stringify(pre).includes("findings"));
      const graded = await answer(s2, withFindings.item_id, 1, "sure");
      assert.deepEqual(graded.findings, [{ start: 0, end: 12 }]);
    },
  );

  await t.test("6.2 contrast cards obey the review gate", async () => {
    const who = await newId("student");
    assert.equal(
      await call(who, "traps.contrast_card_for_concept($1)", ["MED-mp-1"]),
      null,
    );

    // Draft a contrast card through the gate
    const body = {
      conceptA: "MED-mp-1",
      conceptB: "MED-mp-2",
      titleA: "Medicine MP 1",
      titleB: "Medicine MP 2",
      rows: [
        { feature: "Onset", a: "Acute", b: "Insidious" },
        { feature: "Marker", a: "Positive A", b: "Positive B" },
        { feature: "First-line", a: "Drug X", b: "Drug Y" },
        { feature: "Biopsy", a: "Pattern 1", b: "Pattern 2" },
      ],
      tell: "Look for acute onset with Positive A.",
      sources: [],
    };
    const cardItemId = (
      await as(
        agent,
        "recall_agent",
        "select study_api.draft($1, $2, $3, $4::jsonb)",
        ["contrast", "C", "normal", JSON.stringify(body)],
      )
    ).rows[0].draft;
    const cardVerId = (
      await db.query(
        "select current_version_id from gate.items where id = $1",
        [cardItemId],
      )
    ).rows[0].current_version_id;
    // Unreleased contrast card is still invisible to students
    assert.equal(
      await call(who, "traps.contrast_card_for_concept($1)", ["MED-mp-1"]),
      null,
    );

    for (const r of [rev1, rev2]) {
      await as(
        r,
        "recall_web",
        "select study_api.submit_review($1, $2, $3, array[true,true,true], 14)",
        [cardVerId, "approve", "Contrast reviewed"],
      );
    }
    await as(lead, "recall_lead", "select study_api.attest_rights($1, $2)", [
      cardVerId,
      "Original table",
    ]);
    await as(lead, "recall_lead", "select study_api.release($1::uuid[])", [
      [...versions, cardVerId],
    ]);

    const card = await call(who, "traps.contrast_card_for_concept($1)", [
      "MED-mp-1",
    ]);
    assert.ok(card);
    assert.equal(card.rows.length, 4);
    assert.equal(card.tell, "Look for acute onset with Positive A.");
    const set = await call(who, "traps.contrast_set($1::uuid, $2)", [
      card.cardId,
      5,
    ]);
    assert.equal(set.length, 5);
    assert.ok(
      set.every(
        (q) => q.conceptId === "MED-mp-1" || q.conceptId === "MED-mp-2",
      ),
    );
    assert.ok(!JSON.stringify(set).includes("answerIndex"));

    // Second trigger: two misses on either concept within 30 days, no tag needed.
    assert.equal(
      await call(who, "traps.contrast_card_after_misses($1)", ["MED-mp-1"]),
      null,
    );
    const a1 = qRows.find((r) => r.concept_id === "MED-mp-1").item_id;
    const b1 = qRows.find((r) => r.concept_id === "MED-mp-2").item_id;
    await answer(who, a1, 0, "unsure");
    assert.equal(
      await call(who, "traps.contrast_card_after_misses($1)", ["MED-mp-1"]),
      null,
    );
    await answer(who, b1, 0, "unsure");
    const after = await call(who, "traps.contrast_card_after_misses($1)", [
      "MED-mp-1",
    ]);
    assert.equal(after?.cardId, card.cardId);
    // Older than 30 days no longer counts.
    await db.query(
      "update traps.attempts set created_at = created_at - interval '31 days' where student_id = $1",
      [who],
    );
    assert.equal(
      await call(who, "traps.contrast_card_after_misses($1)", ["MED-mp-2"]),
      null,
    );
  });

  await t.test(
    "7.1 & 7.2 server-graded timed mock hides keys, persists answers, and grades accurately",
    async () => {
      const who = await newId("student");
      const mock = await call(who, "traps.start_mock($1)", ["neet-pg"]);
      assert.ok(mock.sessionId);
      assert.ok(mock.deadlineAt);
      assert.ok(mock.items.length > 0);
      assert.ok(
        !JSON.stringify(mock).includes("answerIndex") &&
          !JSON.stringify(mock).includes("Rationale"),
      );

      // Resuming returns same session
      const resumed = await call(who, "traps.start_mock($1)", ["neet-pg"]);
      assert.equal(resumed.sessionId, mock.sessionId);

      // Save 3 answers: 1 sure-right (+4), 1 sure-wrong (-1), 1 guess-right (+4)
      await call(
        who,
        "traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)",
        [mock.sessionId, 0, [1], "sure", false, true],
      );
      await call(
        who,
        "traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)",
        [mock.sessionId, 1, [0], "sure", true, true],
      );
      await call(
        who,
        "traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)",
        [mock.sessionId, 2, [1], "guess", false, true],
      );

      // Another student cannot save to this session
      await assert.rejects(
        call(
          s2,
          "traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)",
          [mock.sessionId, 0, [0], "sure", false, true],
        ),
        WRONG_STATE,
      );

      const res = await call(who, "traps.submit_mock($1::uuid)", [
        mock.sessionId,
      ]);
      assert.equal(res.correct, 2);
      assert.equal(res.wrong, 1);
      assert.equal(res.score, 7); // 2*4 - 1 = 7
      assert.equal(res.byConfidence.sure.right, 1);
      assert.equal(res.byConfidence.sure.wrong, 1);
      assert.equal(res.byConfidence.sure.marks, 3);
      assert.equal(res.confidentMisses.count, 1);
      assert.equal(res.confidentMisses.marksLost, 1);
      assert.equal(res.guessAccuracy.answered, 1);
      assert.equal(res.guessAccuracy.correct, 1);
      assert.equal(res.guessAccuracy.breakEvenRate, 20);

      // Idempotent re-submit & post-submit save rejected
      assert.deepEqual(
        await call(who, "traps.submit_mock($1::uuid)", [mock.sessionId]),
        res,
      );
      await assert.rejects(
        call(
          who,
          "traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)",
          [mock.sessionId, 0, [0], "sure", false, true],
        ),
        WRONG_STATE,
      );

      const recent = await call(who, "traps.recent_mocks($1)", [5]);
      assert.equal(recent.length, 1);
      assert.equal(recent[0].sessionId, mock.sessionId);
    },
  );

  await t.test(
    "7 mock review and confident-miss practice only after submit; held baseline items stay out",
    async () => {
      const who = await newId("student");
      // An unfinished baseline holds its questions: the mock and the builder must not serve them.
      const base = await call(who, "traps.start_diagnostic($1)", ["baseline"]);
      // The fixture bank is smaller than a baseline, so it holds every question: no mock can start.
      assert.equal(base.items.length, qRows.length);
      await assert.rejects(
        call(who, "traps.start_mock($1)", ["ini-cet"]),
        WRONG_STATE,
      );
      // Hold just three, as a full-size bank would leave most questions free.
      const keep = base.items.slice(0, 3).map((i) => i.itemId);
      await db.query(
        `update traps.diagnostics set item_ids = $2::uuid[],
        version_ids = (select array_agg(p.version_id order by array_position($2::uuid[], p.item_id)) from traps.published p where p.item_id = any($2::uuid[]))
       where student_id = $1 and kind = 'baseline'`,
        [who, keep],
      );
      const held = new Set(keep);
      const mock = await call(who, "traps.start_mock($1)", ["ini-cet"]);
      assert.ok(mock.items.every((i) => !held.has(i.itemId)));
      const custom = await call(
        who,
        "traps.bank_custom_set($1::text[], $2::text[], $3, $4)",
        [null, ["all"], "any", 50],
      );
      assert.ok(custom.every((i) => !held.has(i.itemId)));
      const counts = await call(who, "traps.bank_source_counts($1::text[])", [
        null,
      ]);
      assert.equal(counts.all, qRows.length - held.size);

      // Before submission there is no review and no practice set.
      await assert.rejects(
        call(who, "traps.mock_review($1::uuid)", [mock.sessionId]),
        WRONG_STATE,
      );
      await assert.rejects(
        call(who, "traps.mock_misses_set($1::uuid, $2)", [mock.sessionId, 20]),
        WRONG_STATE,
      );

      // Every fixture key is option 1: 0 = Sure-wrong, 1 = Unsure-wrong, 2 = Sure-right.
      await call(
        who,
        "traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)",
        [mock.sessionId, 0, [0], "sure", false, true],
      );
      await call(
        who,
        "traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)",
        [mock.sessionId, 1, [2], "unsure", false, true],
      );
      await call(
        who,
        "traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)",
        [mock.sessionId, 2, [1], "sure", false, true],
      );
      await call(who, "traps.submit_mock($1::uuid)", [mock.sessionId]);

      const review = await call(who, "traps.mock_review($1::uuid)", [
        mock.sessionId,
      ]);
      assert.equal(review.length, mock.items.length);
      assert.deepEqual(
        review.filter((r) => r.outcome === "wrong").map((r) => r.itemIndex),
        [0, 1],
      ); // Sure-and-wrong first
      assert.equal(review[0].itemIndex, 0);
      assert.equal(review[0].outcome, "wrong");
      assert.equal(review[0].sectionIndex, 0);
      assert.deepEqual(review[0].answerIndices, [1]);
      assert.deepEqual(review[0].selectedIndices, [0]);
      assert.equal(review[0].options[1].rationale, "Rationale 1");
      assert.equal(review.find((r) => r.itemIndex === 2).outcome, "correct");
      assert.equal(review.find((r) => r.itemIndex === 3).outcome, "skipped");

      const misses = await call(who, "traps.mock_misses_set($1::uuid, $2)", [
        mock.sessionId,
        20,
      ]);
      assert.equal(misses.length, 1);
      assert.equal(misses[0].itemId, mock.items[0].itemId);
      assert.ok(!JSON.stringify(misses).includes("Rationale"));

      // Another student cannot read this mock's review.
      await assert.rejects(
        call(s2, "traps.mock_review($1::uuid)", [mock.sessionId]),
        WRONG_STATE,
      );
    },
  );

  await t.test(
    "7.3 server-enforced section timers, section locking, active_mock auto-resume, and zero-wrong review",
    async () => {
      const who = await newId("student");

      // No active mock initially; active_mock does not create a session.
      assert.equal(await call(who, "traps.active_mock()"), null);

      const mock = await call(who, "traps.start_mock($1)", ["neet-pg"]);
      assert.equal(mock.activeSectionIndex, 0);
      assert.equal(mock.lastVisitedIndex, 0);
      assert.equal(mock.sections.length, 5);
      assert.ok(mock.sections[0].durationSeconds >= 60);
      assert.ok(mock.sections[0].startedAt);
      assert.ok(mock.sections[0].deadlineAt);
      assert.equal(mock.sections[0].locked, false);
      assert.equal(mock.sections[1].startedAt, null);
      assert.equal(mock.sections[1].deadlineAt, null);
      assert.equal(mock.sections[1].locked, false);

      // Saving in active section succeeds; saving in a future section is rejected and leaves answers unchanged.
      const sec0End = mock.sections[0].endIndex;
      await call(
        who,
        "traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)",
        [mock.sessionId, 0, [1], "sure", true, true],
      );
      // lastVisitedIndex is the most recently saved answer. PGlite's clock ticks once per millisecond, so two
      // back-to-back saves can share a timestamp; wait for the clock to pass the first save before the second.
      for (let i = 0; i < 100; i++) {
        const { rows } = await db.query(
          "select clock_timestamp() > max(updated_at) as ticked from traps.mock_answers where session_id = $1",
          [mock.sessionId],
        );
        if (rows[0].ticked) break;
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      await call(
        who,
        "traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)",
        [mock.sessionId, 1, [1], "unsure", false, true],
      );
      await assert.rejects(
        call(
          who,
          "traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)",
          [mock.sessionId, sec0End, [1], "sure", false, true],
        ),
        WRONG_STATE,
      );
      const futureSaved = (
        await db.query(
          "select count(*)::int as c from traps.mock_answers where session_id = $1 and item_index = $2",
          [mock.sessionId, sec0End],
        )
      ).rows[0].c;
      assert.equal(futureSaved, 0);

      // active_mock resumes the active session with saved answers, marked flag, and lastVisitedIndex.
      const active = await call(who, "traps.active_mock()");
      assert.equal(active.sessionId, mock.sessionId);
      assert.equal(active.activeSectionIndex, 0);
      assert.equal(active.lastVisitedIndex, 1);
      assert.equal(active.items[0].marked, true);
      assert.deepEqual(active.items[0].selectedIndices, [1]);

      // Advance from Section 0 to Section 1: Section 0 locks permanently, Section 1 opens with a fresh deadline.
      const afterAdv = await call(
        who,
        "traps.advance_mock_section($1::uuid, $2)",
        [mock.sessionId, 0],
      );
      assert.equal(afterAdv.activeSectionIndex, 1);
      assert.equal(afterAdv.sections[0].locked, true);
      assert.ok(afterAdv.sections[0].lockedAt);
      assert.equal(afterAdv.sections[1].locked, false);
      assert.ok(afterAdv.sections[1].startedAt);
      assert.ok(afterAdv.sections[1].deadlineAt);

      // Idempotent duplicate advance with stale expectedSection returns current state without skipping Section 1.
      const dupAdv = await call(
        who,
        "traps.advance_mock_section($1::uuid, $2)",
        [mock.sessionId, 0],
      );
      assert.equal(dupAdv.activeSectionIndex, 1);

      // Writing to locked Section 0 is rejected and preserves the previously saved answer.
      await assert.rejects(
        call(
          who,
          "traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)",
          [mock.sessionId, 0, [0], "guess", false, true],
        ),
        WRONG_STATE,
      );
      const lockedRow = (
        await db.query(
          "select selected_indices, confidence, marked from traps.mock_answers where session_id = $1 and item_index = 0",
          [mock.sessionId],
        )
      ).rows[0];
      assert.deepEqual(lockedRow.selected_indices, [1]);
      assert.equal(lockedRow.confidence, "sure");
      assert.equal(lockedRow.marked, true);

      // Saving in active Section 1 succeeds.
      await call(
        who,
        "traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)",
        [mock.sessionId, sec0End, [1], "sure", false, true],
      );

      // Expired section deadline beyond grace window rejects save_mock_answer.
      await db.query(
        `update traps.mock_sessions
       set sections = jsonb_set(sections, '{1,deadlineAt}', to_jsonb(clock_timestamp() - interval '30 seconds'))
       where id = $1`,
        [mock.sessionId],
      );
      await assert.rejects(
        call(
          who,
          "traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)",
          [mock.sessionId, sec0End, [0], "guess", false, true],
        ),
        WRONG_STATE,
      );

      // active_mock auto-advances an expired section into Section 2.
      const autoAdv = await call(who, "traps.active_mock()");
      assert.equal(autoAdv.activeSectionIndex, 2);
      assert.equal(autoAdv.sections[1].locked, true);
      assert.equal(autoAdv.sections[2].locked, false);
      assert.ok(autoAdv.sections[2].deadlineAt);

      // Expiring all remaining sections causes active_mock to auto-submit the session.
      await db.query(
        `update traps.mock_sessions
       set sections = jsonb_set(sections, '{2,deadlineAt}', to_jsonb(clock_timestamp() - interval '30 minutes'))
       where id = $1`,
        [mock.sessionId],
      );
      assert.equal(await call(who, "traps.active_mock()"), null);

      // Auto-submitted mock has zero wrong answers, yet mock_review returns all items with outcome, marked, and sectionIndex.
      const res = await call(who, "traps.mock_result($1::uuid)", [
        mock.sessionId,
      ]);
      assert.equal(res.wrong, 0);
      assert.equal(res.correct, 3);
      const fullReview = await call(who, "traps.mock_review($1::uuid)", [
        mock.sessionId,
      ]);
      assert.equal(fullReview.length, mock.items.length);
      assert.equal(fullReview.filter((r) => r.outcome === "correct").length, 3);
      assert.equal(
        fullReview.filter((r) => r.outcome === "skipped").length,
        mock.items.length - 3,
      );
      assert.equal(fullReview.filter((r) => r.marked).length, 1);
      assert.equal(
        fullReview.find((r) => r.itemIndex === sec0End).sectionIndex,
        1,
      );
    },
  );

  await t.test(
    "4.9 recheck_dropped_set serves the Sure-at-baseline items missed on day 30, and only after both finish",
    async () => {
      const who = await newId("student");
      const picks = qRows.slice(0, 3);
      const ids = picks.map((r) => r.item_id);
      const vers = picks.map((r) => r.version_id);
      await db.query(
        `insert into traps.diagnostics (student_id, kind, item_ids, version_ids, started_at)
       values ($1, 'baseline', $2::uuid[], $3::uuid[], clock_timestamp() - interval '1 hour')`,
        [who, ids, vers],
      );
      await answer(who, ids[0], 1, "sure", "diagnostic");
      await answer(who, ids[1], 1, "sure", "diagnostic");
      await answer(who, ids[2], 1, "unsure", "diagnostic");
      await db.query(
        "update traps.diagnostics set finished_at = clock_timestamp() where student_id = $1 and kind = 'baseline'",
        [who],
      );
      assert.deepEqual(await call(who, "traps.recheck_dropped_set()"), []);

      await db.query(
        `insert into traps.diagnostics (student_id, kind, item_ids, version_ids, started_at)
       values ($1, 'recheck', $2::uuid[], $3::uuid[], clock_timestamp())`,
        [who, ids, vers],
      );
      await answer(who, ids[0], 0, "unsure", "recheck");
      await answer(who, ids[1], 1, "sure", "recheck");
      // Not finished yet: nothing to practise.
      assert.deepEqual(await call(who, "traps.recheck_dropped_set()"), []);
      // The last answer closes the recheck.
      await answer(who, ids[2], 0, "sure", "recheck");
      await db.query(
        "update traps.diagnostics set finished_at = coalesce(finished_at, clock_timestamp()) where student_id = $1 and kind = 'recheck'",
        [who],
      );

      const set = await call(who, "traps.recheck_dropped_set()");
      // Sure then missed (even answered Unsure on day 30) is in; Unsure at baseline is not.
      assert.deepEqual(
        set.map((i) => i.itemId),
        [ids[0]],
      );
      assert.ok(!JSON.stringify(set).includes("Rationale"));
      // The set matches the comparison's own list.
      const cmp = await call(who, "traps.progress()");
      if (cmp?.comparison?.sureDropped)
        assert.deepEqual(
          cmp.comparison.sureDropped.map((d) => d.itemId),
          [ids[0]],
        );
    },
  );
});

test("start_mock uses bounded per-subject lateral selection with covering index, held baseline exclusion, sparse fallback, and zero disk spill", async (t) => {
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

  // Verify function configuration and absence of MD5 full-bank sort / correlated NOT EXISTS.
  const proc = (
    await db.query(
      `select proconfig, pg_get_functiondef(oid) as def
     from pg_proc
     where oid = 'traps.start_mock(text,jsonb)'::regprocedure`,
    )
  ).rows[0];
  assert.ok(
    proc.proconfig?.includes("plan_cache_mode=force_custom_plan"),
    "start_mock must set plan_cache_mode=force_custom_plan",
  );
  assert.match(
    proc.def,
    /uuid_hash_extended/i,
    "start_mock must use uuid_hash_extended",
  );
  assert.match(
    proc.def,
    /lateral/i,
    "start_mock must use bounded lateral selection",
  );
  assert.doesNotMatch(
    proc.def,
    /\bmd5\s*\(/i,
    "start_mock must not revert to full-bank md5() hashing",
  );
  assert.doesNotMatch(
    proc.def,
    /not\s+exists\s*\(\s*select\s+1\s+from\s+traps\.diagnostics/i,
    "start_mock must preload reserved diagnostic IDs instead of correlated NOT EXISTS",
  );

  const studentId = crypto.randomUUID();
  await db.query(
    "insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())",
    [studentId, "student"],
  );
  const runAs = (who, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec("set local role recall_web");
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: who }),
      ]);
      return (await tx.query(sql, args)).rows[0].r;
    });

  // Empty bank must still raise SQLSTATE 55000.
  await assert.rejects(
    runAs(studentId, "select traps.start_mock($1) as r", ["neet-pg"]),
    WRONG_STATE,
  );

  // Seed 2,000 synthetic published questions across 19 subjects and 190 concepts.
  const subjects = Array.from(
    { length: 19 },
    (_, i) => `Subject-${String(i + 1).padStart(2, "0")}`,
  );
  const concepts = [];
  for (let s = 0; s < 19; s++) {
    const code =
      String.fromCharCode(65 + Math.floor(s / 26)) +
      String.fromCharCode(65 + (s % 26)) +
      "M";
    for (let c = 1; c <= 10; c++) {
      concepts.push({
        concept_id: `${code}-mock-${c}`,
        subject: subjects[s],
        title: `${subjects[s]} Concept ${c}`,
      });
    }
  }
  await db.query(
    `insert into traps.concepts (concept_id, subject, title)
     select x.concept_id, x.subject, x.title
     from jsonb_to_recordset($1::jsonb) as x(concept_id text, subject text, title text)`,
    [JSON.stringify(concepts)],
  );
  await db.query(`
    with seed as (
      select gen_random_uuid() as item_id, gen_random_uuid() as version_id, c.concept_id,
       jsonb_build_object(
        'itemId', 'M-' || g, 'conceptId', c.concept_id, 'title', 'Mock Q ' || g,
        'stem', repeat('Clinical vignette text. ', 15) || g,
        'options', jsonb_build_array(
         jsonb_build_object('text', 'A', 'rationale', 'RA'),
         jsonb_build_object('text', 'B', 'rationale', 'RB'),
         jsonb_build_object('text', 'C', 'rationale', 'RC'),
         jsonb_build_object('text', 'D', 'rationale', 'RD')
        ),
        'answerIndex', 2, 'anchors', '[]'::jsonb
       ) as body
      from generate_series(1, 2000) as g
      join lateral (select concept_id from traps.concepts offset ((g - 1) % 190) limit 1) c on true
    ),
    ins_items as (
      insert into gate.items (id, kind, tier, purpose)
      select item_id, 'question', 'C', 'normal' from seed
    )
    insert into gate.versions (id, item_id, body, body_hash)
    select version_id, item_id, body, '' from seed
  `);
  await db.query(`
    insert into traps.published (item_id, kind, concept_id, body, version_id)
    select item_id, 'question', body->>'conceptId', body, id from gate.versions
  `);
  for (const tbl of [
    "traps.published",
    "traps.concepts",
    "traps.diagnostics",
    "traps.mock_sessions",
    "gate.versions",
  ]) {
    await db.query(`vacuum analyze ${tbl}`);
  }

  // Open a baseline diagnostic so its 20 items are reserved and must be excluded from mocks.
  const base = await runAs(
    studentId,
    "select traps.start_diagnostic($1) as r",
    ["baseline"],
  );
  const heldIds = base.items.map((i) => i.itemId);
  const heldSet = new Set(heldIds);
  assert.equal(heldSet.size, 20);

  // Verify round-robin subject coverage and held baseline exclusion for both NEET PG (180) and INI-CET (200).
  const neet = await runAs(studentId, "select traps.start_mock($1) as r", [
    "neet-pg",
  ]);
  assert.equal(neet.items.length, 180);
  assert.equal(new Set(neet.items.map((i) => i.itemId)).size, 180);
  assert.equal(
    new Set(neet.items.slice(0, 19).map((i) => i.subject)).size,
    19,
    "first 19 NEET PG items must cover all 19 subjects",
  );
  assert.ok(
    neet.items.every((i) => !heldSet.has(i.itemId)),
    "NEET PG mock must exclude open baseline items",
  );
  assert.ok(
    !JSON.stringify(neet).includes("answerIndex") &&
      !JSON.stringify(neet).includes("Rationale"),
  );

  // Only one mock can be open at a time.
  await db.query("delete from traps.mock_sessions where student_id = $1", [
    studentId,
  ]);
  const inicet = await runAs(studentId, "select traps.start_mock($1) as r", [
    "ini-cet",
  ]);
  assert.equal(inicet.items.length, 200);
  assert.equal(new Set(inicet.items.map((i) => i.itemId)).size, 200);
  assert.equal(
    new Set(inicet.items.slice(0, 19).map((i) => i.subject)).size,
    19,
    "first 19 INI-CET items must cover all 19 subjects",
  );
  assert.ok(
    inicet.items.every((i) => !heldSet.has(i.itemId)),
    "INI-CET mock must exclude open baseline items",
  );

  // Verify EXPLAIN (ANALYZE, BUFFERS) uses Index Only Scan, zero temp spills, no Seq Scan on published, and bounded WindowAgg.
  const planJson = (
    await db.query(
      `explain (analyze, buffers, format json)
     with subjects as (
      select distinct c.subject from traps.concepts c
     ),
     bounded as (
      select t.item_id, s.subject, t.h1, t.h2
      from subjects s
      cross join lateral (
       select p.item_id,
        uuid_hash_extended(p.item_id, hashtextextended($1::text, 1)) as h1,
        uuid_hash_extended(p.item_id, hashtextextended($1::text, 2)) as h2
       from traps.concepts c
       join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
       where c.subject = s.subject
        and not (p.item_id = any($2::uuid[]))
       order by h1, h2, p.item_id
       limit 10
      ) t
     ),
     ranked as (
      select b.item_id, b.h1, b.h2,
       row_number() over (partition by b.subject order by b.h1, b.h2, b.item_id) as round
      from bounded b
     ),
     pick as (
      select r.item_id, r.round, r.h1, r.h2
      from ranked r
      order by r.round, r.h1, r.h2, r.item_id
      limit 180
     )
     select array_agg(k.item_id order by k.round, k.h1, k.h2, k.item_id),
            array_agg(p.version_id order by k.round, k.h1, k.h2, k.item_id)
     from pick k
     join traps.published p on p.item_id = k.item_id and p.kind = 'question'`,
      [studentId, heldIds],
    )
  ).rows[0]["QUERY PLAN"][0];

  const nodes = [];
  const walk = (node) => {
    nodes.push(node);
    for (const child of node.Plans ?? []) walk(child);
  };
  walk(planJson.Plan);

  assert.ok(
    nodes.every(
      (n) =>
        (n["Temp Read Blocks"] ?? 0) === 0 &&
        (n["Temp Written Blocks"] ?? 0) === 0,
    ),
    "mock selection must not spill temporary buffers to disk",
  );
  assert.ok(
    nodes.some(
      (n) =>
        n["Node Type"] === "Index Only Scan" &&
        n["Index Name"] === "published_question_concept_item_idx",
    ),
    "mock selection must use Index Only Scan on published_question_concept_item_idx",
  );
  assert.ok(
    nodes.some(
      (n) =>
        n["Node Type"] === "Index Only Scan" &&
        n["Index Name"] === "published_question_pool_idx",
    ),
    "mock version_id lookup must use Index Only Scan on published_question_pool_idx",
  );
  assert.ok(
    !nodes.some(
      (n) =>
        n["Node Type"] === "Seq Scan" && n["Relation Name"] === "published",
    ),
    "mock selection must not Seq Scan traps.published",
  );
  assert.ok(
    nodes
      .filter((n) => n["Node Type"] === "WindowAgg")
      .every((n) => (n["Actual Rows"] ?? 0) <= 250),
    "mock WindowAgg must remain bounded to per-subject top-K candidates, not the full bank",
  );

  if (process.env.RECALL_BENCH === "1") {
    // Before-vs-after RPC latency regression check against the pre-migration full-bank MD5 + NOT EXISTS query.
    await db.exec(`
      create or replace function traps.start_mock_legacy(p_profile text default 'neet-pg') returns jsonb
      language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
      declare
       v_student uuid := gate.actor();
       v_target_total int := case when p_profile = 'neet-pg' then 180 else 200 end;
       v_ids uuid[]; v_versions uuid[]; v_now timestamptz := clock_timestamp();
       v_session traps.mock_sessions;
      begin
       perform traps.lock_student(v_student);
       select array_agg(x.item_id order by x.round, x.h, x.item_id),
              array_agg(x.version_id order by x.round, x.h, x.item_id)
       into v_ids, v_versions
       from (
        select p.item_id, p.version_id,
         md5(v_student::text || p.item_id::text || clock_timestamp()::text) as h,
         row_number() over (partition by c.subject order by md5(v_student::text || p.item_id::text || clock_timestamp()::text), p.item_id) as round
        from traps.published p
        join traps.concepts c on c.concept_id = p.concept_id
        where p.kind = 'question'
         and not exists (
          select 1 from traps.diagnostics d
          where d.student_id = v_student and d.finished_at is null and p.item_id = any(d.item_ids)
         )
        order by round, h, p.item_id
        limit v_target_total
       ) x;
       insert into traps.mock_sessions(student_id, profile_id, started_at, deadline_at, item_ids, version_ids, sections, active_section_index)
       values (v_student, p_profile, v_now, v_now + interval '3 hours', v_ids, v_versions, '[]'::jsonb, 0)
       returning * into v_session;
       return traps.mock_session_payload(v_session);
      end;
      $$;
      grant execute on function traps.start_mock_legacy(text) to recall_web;
    `);

    // Compare best times: a busy machine only ever adds time to a run.
    const best = (arr) => Math.min(...arr);
    for (const profile of ["neet-pg", "ini-cet"]) {
      const beforeTimes = [];
      const afterTimes = [];
      for (let i = 0; i < 9; i++) {
        await db.query(
          "delete from traps.mock_sessions where student_id = $1",
          [studentId],
        );
        let t0 = performance.now();
        await runAs(studentId, "select traps.start_mock_legacy($1) as r", [
          profile,
        ]);
        const beforeDt = performance.now() - t0;

        await db.query(
          "delete from traps.mock_sessions where student_id = $1",
          [studentId],
        );
        t0 = performance.now();
        await runAs(studentId, "select traps.start_mock($1) as r", [profile]);
        const afterDt = performance.now() - t0;

        if (i >= 2) {
          beforeTimes.push(beforeDt);
          afterTimes.push(afterDt);
        }
      }
      const beforeMs = best(beforeTimes);
      const afterMs = best(afterTimes);
      assert.ok(
        afterMs < beforeMs,
        `expected bounded lateral start_mock(${profile}) (${afterMs.toFixed(2)}ms) to beat full-bank md5 (${beforeMs.toFixed(2)}ms)`,
      );
    }
  }

  // Sparse / skewed subject bank fallback: 15 subjects have only 2 questions each, 4 subjects have 60 each (total 270).
  // Initial ceil(target/19) = 10 or 11 yields only 70 or 74 items; fallback to v_target_total must still fill 180 and 200.
  await db.query("delete from traps.diagnostics where student_id = $1", [
    studentId,
  ]);
  await db.query("delete from traps.mock_sessions where student_id = $1", [
    studentId,
  ]);
  await db.query(`
    with ranked as (
      select p.item_id, c.subject,
       row_number() over (partition by c.subject order by p.item_id) as rn
      from traps.published p
      join traps.concepts c on c.concept_id = p.concept_id
      where p.kind = 'question'
    )
    delete from traps.published p
    using ranked r
    where p.item_id = r.item_id
      and ((r.subject <= 'Subject-15' and r.rn > 2) or (r.subject > 'Subject-15' and r.rn > 60))
  `);
  const skewedNeet = await runAs(
    studentId,
    "select traps.start_mock($1) as r",
    ["neet-pg"],
  );
  assert.equal(
    skewedNeet.items.length,
    180,
    "skewed bank fallback must still fill 180 NEET PG items",
  );
  assert.equal(
    new Set(skewedNeet.items.slice(0, 19).map((i) => i.subject)).size,
    19,
  );

  // Only one mock can be open at a time.
  await db.query("delete from traps.mock_sessions where student_id = $1", [
    studentId,
  ]);
  const skewedInicet = await runAs(
    studentId,
    "select traps.start_mock($1) as r",
    ["ini-cet"],
  );
  assert.equal(
    skewedInicet.items.length,
    200,
    "skewed bank fallback must still fill 200 INI-CET items",
  );
  assert.equal(
    new Set(skewedInicet.items.slice(0, 19).map((i) => i.subject)).size,
    19,
  );

  // When every remaining published question is reserved by an open diagnostic, start_mock must raise SQLSTATE 55000.
  await db.query("delete from traps.mock_sessions where student_id = $1", [
    studentId,
  ]);
  await db.query(`
    delete from traps.published
    where item_id not in (select item_id from traps.published where kind = 'question' order by item_id limit 20)
  `);
  await runAs(studentId, "select traps.start_diagnostic($1) as r", [
    "baseline",
  ]);
  await assert.rejects(
    runAs(studentId, "select traps.start_mock($1) as r", ["neet-pg"]),
    WRONG_STATE,
  );
});
