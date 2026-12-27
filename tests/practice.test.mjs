import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";

// Daily practice, the baseline diagnostic and its day-30 recheck, and progress.
const DENIED = { code: "42501" };
const INVALID = { code: "22023" };
const WRONG_STATE = { code: "55000" };
const SUBJECTS = { MED: "Medicine", SUR: "Surgery", PAT: "Pathology" };
// 3 subjects x 3 concepts x 3 questions = 27 questions; the key is always option 2.
const CONCEPTS = Object.entries(SUBJECTS).flatMap(([p, subject]) =>
  [1, 2, 3].map((n) => ({
    conceptId: `${p}-fixture-${n}`,
    subject,
    title: `${subject} fixture ${n}`,
    aliases: [],
  })),
);
const question = (itemId, conceptId) => ({
  kind: "question",
  tier: "C",
  body: {
    itemId,
    conceptId,
    title: `Question ${itemId}`,
    stem: `Stem for ${itemId}?`,
    options: [0, 1, 2, 3].map((i) => ({
      text: `Option ${i} of ${itemId}`,
      rationale: `Rationale ${i}`,
    })),
    answerIndex: 2,
    anchors: [],
  },
});
const ENTRIES = CONCEPTS.flatMap((c) => [
  {
    kind: "note",
    tier: "C",
    body: {
      itemId: `C-${c.conceptId}`,
      conceptId: c.conceptId,
      title: c.title,
      core: "Core.",
      trap: "Trap.",
      anchors: [],
    },
  },
  ...[1, 2, 3].map((n) => question(`${c.conceptId}-q${n}`, c.conceptId)),
]);

test("daily practice, diagnostic, recheck and progress", async (t) => {
  const db = new PGlite();
  t.after(async () => {
    assert.equal(
      Number((await db.query("select traps.published_drift() as n")).rows[0].n),
      0,
      "traps.published drifted from the release gate",
    );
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
  const agent = await newId("agent_service"),
    rev1 = await newId("reviewer"),
    rev2 = await newId("reviewer");
  const lead = await newId("lead_reviewer"),
    s1 = await newId("student"),
    s2 = await newId("student");
  const versionByItem = new Map();
  const grade = (who, item, version, choices, confidence, mode, key = null) =>
    call(who, "traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)", [
      item,
      version,
      choices,
      confidence,
      mode,
      key,
    ]);
  const answer = (who, item, chosen, confidence, mode) =>
    grade(who, item, versionByItem.get(item), [chosen], confidence, mode);

  await as(agent, "recall_agent", "select traps.upsert_concepts($1::jsonb)", [
    JSON.stringify(CONCEPTS),
  ]);
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    ["practice-fixture", JSON.stringify(ENTRIES)],
  );
  const entries = (
    await db.query("select item_id,version_id from gate.draft_packet_entries")
  ).rows;
  for (const { item_id, version_id } of entries)
    versionByItem.set(item_id, version_id);
  const versions = entries.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2])
      await as(
        r,
        "recall_web",
        "select study_api.submit_review($1, $2, $3, array[true,true,true], 14)",
        [v, "approve", "Fixture rationale"],
      );
    await as(lead, "recall_lead", "select study_api.attest_rights($1, $2)", [
      v,
      "Fixture rights evidence",
    ]);
  }
  await as(lead, "recall_lead", "select study_api.release($1::uuid[])", [
    versions,
  ]);

  await t.test(
    "only students can call the new functions; the new tables stay private",
    async () => {
      for (const who of [agent, rev1, lead, null]) {
        await assert.rejects(call(who, "traps.daily()"), DENIED);
        await assert.rejects(
          call(who, "traps.start_diagnostic($1)", ["baseline"]),
          DENIED,
        );
        await assert.rejects(call(who, "traps.progress()"), DENIED);
      }
      await assert.rejects(
        as(s1, "recall_web", "select * from traps.item_schedule"),
        DENIED,
      );
      await assert.rejects(
        as(s1, "recall_web", "select * from traps.diagnostics"),
        DENIED,
      );
      await assert.rejects(
        call(s1, "traps.reschedule($1::uuid, $1::uuid, $2, true, $3)", [
          s1,
          "MED-fixture-1",
          "sure",
        ]),
        DENIED,
      );
      await assert.rejects(
        call(s1, "traps.start_diagnostic($1)", ["other"]),
        INVALID,
      );
    },
  );

  let baseline;
  await t.test(
    "the baseline covers every subject first and hides the keys",
    async () => {
      baseline = await call(s1, "traps.start_diagnostic($1)", ["baseline"]);
      assert.equal(baseline.total, 20);
      assert.equal(baseline.answeredBefore, 0);
      assert.ok(
        baseline.items.every(
          (i) =>
            i.versionId === versionByItem.get(i.itemId) &&
            i.selectionKind === "single",
        ),
      );
      assert.equal(baseline.items.length, 20);
      assert.deepEqual(
        new Set(baseline.items.slice(0, 3).map((i) => i.subject)),
        new Set(Object.values(SUBJECTS)),
      );
      assert.equal(new Set(baseline.items.map((i) => i.itemId)).size, 20);
      const text = JSON.stringify(baseline);
      assert.ok(
        !text.includes("answerIndices") &&
          !text.includes("answerIndex") &&
          !text.includes("rationale") &&
          !text.includes("Rationale"),
      );
      assert.equal(baseline.items[0].reviewBasis, "clinician");
      // Resuming returns the same questions.
      assert.deepEqual(
        (await call(s1, "traps.start_diagnostic($1)", ["baseline"])).items,
        baseline.items,
      );
      // The recheck is closed until 30 days after the baseline is finished.
      await assert.rejects(
        call(s1, "traps.start_diagnostic($1)", ["recheck"]),
        WRONG_STATE,
      );
    },
  );

  await t.test(
    "diagnostic answers must belong to the open diagnostic; finishing closes it",
    async () => {
      const outside = (
        await db.query(
          "select item_id from traps.published_items() where kind = $1 and not (item_id = any($2::uuid[])) limit 1",
          ["question", baseline.items.map((i) => i.itemId)],
        )
      ).rows[0].item_id;
      await assert.rejects(
        answer(s1, outside, 2, "sure", "diagnostic"),
        WRONG_STATE,
      );
      await assert.rejects(
        answer(s2, baseline.items[0].itemId, 2, "sure", "diagnostic"),
        WRONG_STATE,
      );
      await assert.rejects(
        answer(s1, baseline.items[0].itemId, 2, null, "diagnostic"),
        INVALID,
      );
      // Half right (sure), half wrong.
      for (const [i, item] of baseline.items.entries()) {
        const r = await answer(
          s1,
          item.itemId,
          i % 2 === 0 ? 2 : 0,
          i % 2 === 0 ? "sure" : "unsure",
          "diagnostic",
        );
        assert.equal(r.correct, i % 2 === 0);
        assert.equal(r.answerIndex, 2);
        if (i === 0) {
          // A resent answer (dropped connection, second tap) returns the saved grading and writes nothing.
          const again = await answer(s1, item.itemId, 2, "sure", "diagnostic");
          assert.deepEqual(again, r);
          await assert.rejects(
            answer(s1, item.itemId, 0, "guess", "diagnostic"),
            /answer already saved/,
          );
          const resumed = await call(s1, "traps.start_diagnostic($1)", [
            "baseline",
          ]);
          assert.equal(resumed.answeredBefore, 1);
          assert.equal(resumed.items.length, 19);
        }
      }
      // The diagnostic is now closed; a resent last answer still gets its saved result.
      const last = baseline.items.at(-1);
      assert.equal(
        (await answer(s1, last.itemId, 0, "unsure", "diagnostic")).correct,
        false,
      );
      const saved = (
        await db.query(
          "select count(*)::int as n from traps.attempts where student_id = $1 and mode = 'diagnostic'",
          [s1],
        )
      ).rows[0].n;
      assert.equal(saved, baseline.items.length);
      await assert.rejects(
        call(s1, "traps.start_diagnostic($1)", ["baseline"]),
        WRONG_STATE,
      );
      const p = await call(s1, "traps.progress()");
      assert.equal(p.baseline.correct, 10);
      assert.equal(p.baseline.answered, 20);
      assert.ok(p.baseline.finishedAt);
      assert.equal(p.recheck, null);
      assert.equal(p.streak, 1);
      assert.equal(p.answeredToday, 20);
      assert.equal(
        p.subjects.reduce((n, s) => n + s.answered, 0),
        20,
      );
    },
  );

  await t.test(
    "answers reschedule: wrong comes back tomorrow, sure stretches the gap",
    async () => {
      const rows = (
        await db.query(
          "select item_id, interval_days, due_on - current_date as days, reps, lapses from traps.item_schedule where student_id = $1",
          [s1],
        )
      ).rows;
      assert.equal(rows.length, 20);
      const byItem = Object.fromEntries(rows.map((r) => [r.item_id, r]));
      const right = byItem[baseline.items[0].itemId],
        wrong = byItem[baseline.items[1].itemId];
      assert.equal(right.interval_days, 3);
      assert.equal(right.reps, 1);
      assert.equal(wrong.interval_days, 1);
      assert.equal(wrong.lapses, 1);
      assert.equal(wrong.reps, 0);
    },
  );

  await t.test(
    "daily: nothing is due today, so it serves the 7 unseen questions; due reviews come first",
    async () => {
      let d = await call(s1, "traps.daily()");
      assert.equal(d.due, 0);
      assert.equal(d.fresh, 7);
      assert.equal(d.size, 20);
      assert.ok(!JSON.stringify(d).includes("answerIndex"));
      // Make two baseline questions due today: they lead the set.
      const dueItems = [baseline.items[1].itemId, baseline.items[3].itemId];
      await db.query(
        "update traps.item_schedule set due_on = current_date - 1 where student_id = $1 and item_id = any($2::uuid[])",
        [s1, dueItems],
      );
      // Answered today already (in the diagnostic), so not yet served again today.
      d = await call(s1, "traps.daily()");
      assert.equal(d.due, 0);
      await db.query(
        "update traps.attempts set created_at = created_at - interval '2 days' where student_id = $1",
        [s1],
      );
      await db.query(
        "update traps.item_schedule set last_at = last_at - interval '2 days' where student_id = $1",
        [s1],
      );
      await db.query(
        "update traps.diagnostics set started_at = started_at - interval '2 days', finished_at = finished_at - interval '2 days' where student_id = $1",
        [s1],
      );
      d = await call(s1, "traps.daily()");
      assert.equal(d.due, 2);
      assert.deepEqual(
        new Set(d.items.slice(0, 2).map((i) => i.itemId)),
        new Set(dueItems),
      );
      // A sure-correct review of a lapsed question: interval grows from 1.
      await answer(s1, dueItems[0], 2, "sure", "daily");
      const row = (
        await db.query(
          "select interval_days, reps from traps.item_schedule where student_id = $1 and item_id = $2",
          [s1, dueItems[0]],
        )
      ).rows[0];
      assert.equal(row.interval_days, 3);
      d = await call(s1, "traps.daily()");
      assert.equal(d.doneToday, 1);
      assert.ok(!d.items.some((i) => i.itemId === dueItems[0]));
    },
  );

  await t.test(
    "daily fast path preserves due-first ordering, weak-subject rotation, determinism and exact counts at 0, partial and 20+ eligible due",
    async () => {
      const who = await newId("student");
      const ids = (
        await db.query(
          "select item_id from traps.published where kind = 'question' order by item_id",
        )
      ).rows.map((row) => row.item_id);
      const check = async (due, fresh, doneToday) => {
        const first = await call(who, "traps.daily_set(true)");
        const repeat = await call(who, "traps.daily_set(true)");
        assert.deepEqual(
          repeat,
          first,
          "daily_set must stay deterministic across repeated calls",
        );
        assert.equal(first.extra, true);
        assert.deepEqual(
          [first.due, first.fresh, first.doneToday, first.size],
          [due, fresh, doneToday, 20],
        );
        assert.equal(first.items.length, due + fresh);
        assert.equal(
          new Set(first.items.map((i) => i.itemId)).size,
          first.items.length,
        );
        assert.ok(
          first.items.every((i) => i.versionId === versionByItem.get(i.itemId)),
        );
        assert.ok(!JSON.stringify(first).includes("answerIndex"));
        if (due > 0) {
          const dueRows = (
            await db.query(
              `select s.item_id, s.due_on::text as due_on from traps.item_schedule s
      where s.student_id = $1 and s.due_on <= traps.today()
       and not exists (select 1 from traps.attempts a
        where a.student_id = $1 and a.item_id = s.item_id
         and a.created_at >= (traps.today()::timestamp at time zone 'Asia/Kolkata')
         and a.created_at < ((traps.today() + 1)::timestamp at time zone 'Asia/Kolkata'))`,
              [who],
            )
          ).rows;
          const dueOnById = new Map(dueRows.map((r) => [r.item_id, r.due_on]));
          const servedDue = first.items.slice(0, due);
          assert.ok(
            servedDue.every((i) => dueOnById.has(i.itemId)),
            "due items must lead the set",
          );
          for (let i = 1; i < servedDue.length; i++) {
            assert.ok(
              dueOnById.get(servedDue[i - 1].itemId) <=
                dueOnById.get(servedDue[i].itemId),
              "due items must be ordered by due_on",
            );
          }
          const servedFresh = first.items.slice(due);
          assert.ok(
            servedFresh.every((i) => !dueOnById.has(i.itemId)),
            "fresh items must follow due items",
          );
        }
        return first;
      };
      const schedule = (ids) =>
        db.query(
          `insert into traps.item_schedule
    (student_id,item_id,concept_id,interval_days,due_on,last_at)
    select $1,p.item_id,p.concept_id,1,traps.today()-(get_byte(uuid_send(p.item_id),0)%3),clock_timestamp()-interval '2 days'
    from traps.published p where p.item_id = any($2::uuid[])`,
          [who, ids],
        );
      const zeroDue = await check(0, 20, 0);
      // Weak-subject rotation: with 0 attempts, all 3 subjects rotate in alphabetical tie-break order.
      assert.deepEqual(
        zeroDue.items.slice(0, 3).map((i) => i.subject),
        ["Medicine", "Pathology", "Surgery"],
      );
      assert.deepEqual(
        zeroDue.items.slice(3, 6).map((i) => i.subject),
        ["Medicine", "Pathology", "Surgery"],
      );
      await schedule(ids.slice(0, 3));
      await check(3, 17, 0);
      await schedule(ids.slice(3, 26));
      // A practice answer at the first instant of the India day excludes that item;
      // the previous day's last instant does not, even if the older question is due.
      await answer(who, ids[0], 2, "sure", "practice");
      await answer(who, ids[1], 2, "sure", "practice");
      await db.query(
        `update traps.attempts set created_at=(traps.today()::timestamp at time zone 'Asia/Kolkata')
    - case when item_id=$2 then interval '1 microsecond' else interval '0 seconds' end
    where student_id=$1`,
        [who, ids[1]],
      );
      await db.query(
        "update traps.item_schedule set due_on=traps.today()-5 where student_id=$1 and item_id=any($2::uuid[])",
        [who, ids.slice(0, 2)],
      );
      const full = await check(20, 0, 0);
      assert.ok(!full.items.some((i) => i.itemId === ids[0]));
      assert.equal(full.items[0].itemId, ids[1]);
      const paper = await call(who, "traps.daily()");
      assert.equal(paper.extra, false);
      assert.deepEqual(
        paper.items.map((i) => i.itemId),
        full.items.map((i) => i.itemId),
      );
      // Leave after 3 and come back: the paper is the remaining 17, not 20 more.
      for (const item of full.items.slice(0, 3))
        await answer(who, item.itemId, 2, "sure", "daily");
      const resumed = await call(who, "traps.daily()");
      assert.equal(resumed.items.length, 17);
      assert.equal(resumed.doneToday, 3);
      assert.equal(resumed.size, 20);
      const seen = new Set(full.items.slice(0, 3).map((i) => i.itemId));
      assert.ok(resumed.items.every((i) => !seen.has(i.itemId)));
      for (const item of resumed.items) {
        seen.add(item.itemId);
        await answer(who, item.itemId, 2, "sure", "daily");
      }
      const finished = await call(who, "traps.daily()");
      assert.deepEqual(
        [finished.items.length, finished.doneToday, finished.extra],
        [0, 20, false],
      );
      const rest = await check(5, 1, 20);
      assert.ok(
        rest.items.every((i) => !seen.has(i.itemId)),
        "the extra set repeats nothing answered today",
      );
    },
  );

  await t.test("open traps come first among new questions", async () => {
    const fresh = await call(s2, "traps.daily()");
    assert.equal(fresh.fresh, 20);
    const gt = await call(
      s2,
      "traps.log_gt($1, $2, current_date, null, 100, 0)",
      ["Portal", "GT 1"],
    );
    await call(s2, "traps.add_entry($1::uuid, $2, null, null, false)", [
      gt,
      "PAT-fixture-3",
    ]);
    const d = await call(s2, "traps.daily()");
    assert.deepEqual(
      d.items.slice(0, 3).map((i) => i.conceptId),
      ["PAT-fixture-3", "PAT-fixture-3", "PAT-fixture-3"],
    );
    // Then subjects alternate.
    assert.equal(new Set(d.items.slice(3, 6).map((i) => i.subject)).size, 3);
  });

  await t.test(
    "daily practice has no cap: after 20 the next set is served",
    async () => {
      await db.query(
        "update traps.attempts set created_at = created_at - interval '3 days' where student_id = $1",
        [s2],
      );
      const d = await call(s2, "traps.daily()");
      for (const item of d.items)
        await answer(s2, item.itemId, 0, "guess", "daily");
      // A resent daily answer is not counted twice.
      if (d.items.length)
        await answer(s2, d.items[0].itemId, 0, "guess", "daily");
      const after = await call(s2, "traps.daily()");
      assert.equal(after.doneToday, d.items.length);
      // The next set holds only questions not answered today, and they can be answered.
      const done = new Set(d.items.map((i) => i.itemId));
      assert.ok(after.items.every((i) => !done.has(i.itemId)));
      if (after.items.length)
        assert.equal(
          typeof (await answer(s2, after.items[0].itemId, 2, "sure", "daily"))
            .correct,
          "boolean",
        );
    },
  );

  await t.test(
    "home: forecast, register, paper, blind spots and miss reasons",
    async () => {
      const s4 = await newId("student");
      for (const who of [agent, rev1, lead, null]) {
        await assert.rejects(call(who, "traps.home()"), DENIED);
        await assert.rejects(call(who, "traps.blind_spots($1)", [5]), DENIED);
      }
      let h = await call(s4, "traps.home()");
      assert.equal(h.forecast.length, 7);
      assert.equal(h.register.length, 3);
      assert.equal(
        h.register.reduce((n, r) => n + r.unseen, 0),
        27,
      );
      assert.deepEqual(h.paper, []);
      assert.equal(h.blindSpots.count, 0);

      const d = await call(s4, "traps.daily()");
      const [a, b, c] = d.items;
      await answer(s4, a.itemId, 0, "sure", "daily");
      await answer(s4, b.itemId, 2, "sure", "daily");
      await answer(s4, c.itemId, 1, "unsure", "daily");
      await call(s4, "traps.tag_miss($1::uuid, $2)", [a.itemId, "mixed_up"]);
      await assert.rejects(
        call(s4, "traps.tag_miss($1::uuid, $2)", [b.itemId, "misread"]),
        WRONG_STATE,
      );
      await assert.rejects(
        call(s4, "traps.tag_miss($1::uuid, $2)", [c.itemId, "lazy"]),
        INVALID,
      );
      h = await call(s4, "traps.home()");
      assert.deepEqual(
        h.paper.map((p) => [
          p.correct,
          p.sure,
          p.missReason,
          p.chosen,
          p.key,
          p.options,
        ]),
        [
          [false, true, "mixed_up", 0, 2, 4],
          [true, true, null, 2, 2, 4],
          [false, false, null, 1, 2, 4],
        ],
      );
      assert.equal(h.blindSpots.count, 1);
      assert.deepEqual(h.missReasons, { mixed_up: 1 });
      // Wrong answers are due tomorrow, so all three fall inside the forecast or are slipping.
      assert.equal(
        h.forecast.reduce((n, f) => n + f.count, 0),
        3,
      );
      assert.equal(
        h.register.reduce((n, r) => n + r.slipping, 0),
        3,
      );

      const blind = await call(s4, "traps.blind_spots($1)", [10]);
      assert.deepEqual(
        blind.map((i) => i.itemId),
        [a.itemId],
      );
      assert.equal(blind[0].answerIndex, undefined);
      // Answering it correctly clears the blind spot.
      await answer(s4, a.itemId, 2, "sure", "practice");
      assert.equal((await call(s4, "traps.home()")).blindSpots.count, 0);
    },
  );

  await t.test(
    "the recheck opens at the exact minute the server allows, not from the start of the day",
    async () => {
      const who = await newId("student");
      const set = await call(who, "traps.start_diagnostic($1)", ["baseline"]);
      for (const item of set.items)
        await answer(who, item.itemId, 2, "sure", "diagnostic");
      // Age the baseline window and its answers by a month, as the test above does, so the recheck can open.
      await db.query(
        "update traps.diagnostics set started_at = started_at - interval '31 days' where student_id = $1 and kind = 'baseline'",
        [who],
      );
      await db.query(
        "update traps.attempts set created_at = created_at - interval '31 days' where student_id = $1",
        [who],
      );
      const baselineAt =
        "(select finished_at from traps.diagnostics where student_id = $1 and kind = 'baseline')";
      // Ten minutes before the opening instant: the date has already come, but the server says no.
      await db.query(
        `update traps.diagnostics set finished_at = clock_timestamp() - interval '30 days' + interval '10 minutes' where student_id = $1 and kind = 'baseline'`,
        [who],
      );
      let p = await call(who, "traps.progress()");
      assert.equal(p.recheckOpen, false);
      assert.ok(p.recheckOpensAt);
      assert.ok(new Date(p.recheckOpensAt) > new Date());
      const exact = (
        await db.query(`select (${baselineAt} + interval '30 days') as t`, [
          who,
        ])
      ).rows[0].t;
      assert.equal(new Date(p.recheckOpensAt).getTime(), exact.getTime());
      await assert.rejects(
        call(who, "traps.start_diagnostic($1)", ["recheck"]),
        WRONG_STATE,
      );
      // One minute after the opening instant: open, and the recheck can start.
      await db.query(
        `update traps.diagnostics set finished_at = clock_timestamp() - interval '30 days' - interval '1 minute' where student_id = $1 and kind = 'baseline'`,
        [who],
      );
      p = await call(who, "traps.progress()");
      assert.equal(p.recheckOpen, true);
      const re = await call(who, "traps.start_diagnostic($1)", ["recheck"]);
      assert.equal(re.items.length, set.items.length);
      p = await call(who, "traps.progress()");
      assert.equal(p.recheckOpen, true, "still open while it is in progress");
    },
  );

  await t.test(
    "the recheck opens 30 days after the baseline and asks the same questions",
    async () => {
      await db.query(
        "update traps.diagnostics set finished_at = finished_at - interval '31 days', started_at = started_at - interval '31 days' where student_id = $1",
        [s1],
      );
      await db.query(
        "update traps.attempts set created_at = created_at - interval '31 days' where student_id = $1",
        [s1],
      );
      let p = await call(s1, "traps.progress()");
      assert.ok(p.recheckOpensOn);
      const re = await call(s1, "traps.start_diagnostic($1)", ["recheck"]);
      assert.deepEqual(
        new Set(re.items.map((i) => i.itemId)),
        new Set(baseline.items.map((i) => i.itemId)),
      );
      const [first, ...rest] = re.items;
      await answer(s1, first.itemId, 2, "sure", "recheck");
      assert.equal(
        (await call(s1, "traps.diagnostic_summary($1)", ["recheck"])).result
          .answered,
        1,
      );
      const resumed = await call(s1, "traps.start_diagnostic($1)", ["recheck"]);
      assert.equal(resumed.answeredBefore, 1);
      assert.deepEqual(resumed.items, rest);
      for (const item of resumed.items)
        await answer(s1, item.itemId, 2, "sure", "recheck");
      const summary = await call(s1, "traps.diagnostic_summary($1)", [
        "recheck",
      ]);
      assert.equal(summary.result.answered, 20);
      assert.deepEqual(
        {
          matched: summary.comparison.matched,
          baselineCorrect: summary.comparison.baselineCorrect,
          recheckCorrect: summary.comparison.recheckCorrect,
          excluded: summary.comparison.excluded,
        },
        { matched: 20, baselineCorrect: 10, recheckCorrect: 20, excluded: 0 },
      );
      assert.equal(summary.comparison.byConfidence.sure.total, 10);
      assert.equal(summary.comparison.byConfidence.unsure.recheckRight, 10);
      p = await call(s1, "traps.progress()");
      assert.deepEqual(p.comparison, summary.comparison);
      assert.equal(p.recheck.correct, 20);
      assert.equal(p.baseline.correct, 10);
      assert.ok(p.retention.answered >= 20);
      await assert.rejects(
        call(s1, "traps.start_diagnostic($1)", ["recheck"]),
        WRONG_STATE,
      );
    },
  );

  await t.test(
    "a request key makes every write safe to send again",
    async () => {
      const s3 = await newId("student");
      const items = (
        await db.query(
          "select item_id from traps.published_items() where kind = $1 order by item_id limit 2",
          ["question"],
        )
      ).rows.map((r) => r.item_id);
      const keyed = (key, item, chosen) =>
        grade(s3, item, versionByItem.get(item), [chosen], "sure", "hunt", key);
      const count = async (table) =>
        (
          await db.query(
            `select count(*)::int as n from traps.${table} where student_id = $1`,
            [s3],
          )
        ).rows[0].n;
      const k1 = crypto.randomUUID();
      const receipt = await keyed(k1, items[0], 2);
      assert.equal(receipt.correct, true);
      assert.deepEqual(
        await keyed(k1, items[0], 2),
        receipt,
        "same request returns its original due date and result",
      );
      await assert.rejects(
        keyed(k1, items[0], 0),
        INVALID,
        "changed choices are not the same request",
      );
      assert.equal(await count("attempts"), 1);
      // A key belongs to one question.
      await assert.rejects(keyed(k1, items[1], 2), INVALID);
      // A new answer in hunt is saved independently.
      await answer(s3, items[1], 2, null, "hunt");
      assert.equal(await count("attempts"), 2);

      const kg = crypto.randomUUID();
      const gtArgs = [
        "Fixture",
        "GT 1",
        new Date().toISOString().slice(0, 10),
        null,
        200,
        20,
        kg,
      ];
      const gt = await call(
        s3,
        "traps.log_gt($1, $2, $3::date, $4::date, $5, $6, $7::uuid)",
        gtArgs,
      );
      assert.equal(
        await call(
          s3,
          "traps.log_gt($1, $2, $3::date, $4::date, $5, $6, $7::uuid)",
          gtArgs,
        ),
        gt,
      );
      assert.equal(await count("gt_logs"), 1);
      const ke = crypto.randomUUID();
      const entryArgs = [gt, "MED-fixture-1", null, "12", false, ke];
      const entry = await call(
        s3,
        "traps.add_entry($1::uuid, $2, $3, $4, $5, $6::uuid)",
        entryArgs,
      );
      assert.equal(
        await call(
          s3,
          "traps.add_entry($1::uuid, $2, $3, $4, $5, $6::uuid)",
          entryArgs,
        ),
        entry,
      );
      // The same trap logged twice on purpose (two keys) is two entries.
      await call(s3, "traps.add_entry($1::uuid, $2, $3, $4, $5, $6::uuid)", [
        gt,
        "MED-fixture-1",
        null,
        "12",
        false,
        crypto.randomUUID(),
      ]);
      assert.equal(await count("entries"), 2);
      assert.equal(
        (
          await db.query(
            "select times_logged from traps.student_concepts where student_id = $1",
            [s3],
          )
        ).rows[0].times_logged,
        2,
      );
      // Keys are per student: another student's identical key is a separate write.
      const s4 = await newId("student");
      await grade(
        s4,
        items[0],
        versionByItem.get(items[0]),
        [2],
        "sure",
        "hunt",
        k1,
      );
      assert.equal(
        (
          await db.query(
            "select count(*)::int as n from traps.attempts where request_key = $1",
            [k1],
          )
        ).rows[0].n,
        2,
      );
      // The lock helper is not callable from the web role.
      await assert.rejects(
        call(s3, "traps.lock_student($1::uuid)", [s3]),
        DENIED,
      );
    },
  );

  await t.test(
    "the stored release list follows the gate at once: quarantine, retire, policy",
    async () => {
      const pub = async (id) =>
        (
          await db.query(
            "select count(*)::int as n from traps.published_items() where item_id = $1",
            [id],
          )
        ).rows[0].n;
      const drift = async () =>
        Number(
          (await db.query("select traps.published_drift() as n")).rows[0].n,
        );
      const id = (
        await db.query(
          "select item_id from traps.published_items() where kind = 'question' order by item_id limit 1",
        )
      ).rows[0].item_id;
      assert.equal(await pub(id), 1);
      await db.query(
        "update gate.items set quarantined_at = now() where id = $1",
        [id],
      );
      assert.equal(
        await pub(id),
        0,
        "a quarantined question leaves practice in the same transaction",
      );
      await assert.rejects(
        answer(s2, id, 0, "sure", "practice"),
        /not available/,
      );
      await db.query(
        "update gate.items set quarantined_at = null where id = $1",
        [id],
      );
      assert.equal(await pub(id), 1);
      await db.query("update gate.items set retired_at = now() where id = $1", [
        id,
      ]);
      assert.equal(await pub(id), 0, "a retired question leaves at once");
      // A change to a global input (the AI policy) rebuilds the whole list.
      await db.query("update gate.ai_policy set min_reviewers = min_reviewers");
      assert.equal(await pub(id), 0);
      assert.equal(await drift(), 0);
      // The drift check itself notices a list that is out of step.
      await db.query(
        "delete from traps.published where item_id = (select item_id from traps.published limit 1)",
      );
      assert.equal(await drift(), 1);
      await db.query("select traps.refresh_published(null)");
      assert.equal(await drift(), 0);
    },
  );

  await t.test(
    "all questions: browse by subject or concept, unseen / wrong / all, no cool-down",
    async () => {
      const s3 = await newId("student");
      for (const who of [agent, rev1, lead, null]) {
        await assert.rejects(call(who, "traps.bank_subjects()"), DENIED);
        await assert.rejects(
          call(who, "traps.bank_set($1, null, $2)", ["Medicine", "all"]),
          DENIED,
        );
        await assert.rejects(call(who, "traps.activity($1)", [14]), DENIED);
      }
      await assert.rejects(
        call(s3, "traps.bank_set($1, null, $2)", ["Medicine", "other"]),
        INVALID,
      );
      await assert.rejects(
        call(s3, "traps.bank_set(null, null, $1)", ["all"]),
        INVALID,
      );
      await assert.rejects(
        as(s3, "recall_web", "select * from traps.my_latest()"),
        DENIED,
      );
      const subjects = await call(s3, "traps.bank_subjects()");
      assert.deepEqual(
        subjects.map((s) => s.subject),
        ["Medicine", "Pathology", "Surgery"],
      );
      const live = Object.fromEntries(
        (
          await db.query(
            "select c.subject, count(*)::int as n from traps.published p join traps.concepts c using (concept_id) where p.kind = 'question' group by 1",
          )
        ).rows.map((r) => [r.subject, r.n]),
      );
      assert.ok(
        subjects.every((s) => s.total === live[s.subject] && s.answered === 0),
      );
      const medTotal = live.Medicine;
      const concepts = await call(s3, "traps.bank_concepts($1)", ["Medicine"]);
      assert.equal(
        concepts.reduce((n, c) => n + c.total, 0),
        medTotal,
      );

      const set = await call(s3, "traps.bank_set($1, null, $2)", [
        "Medicine",
        "unseen",
      ]);
      assert.ok(medTotal >= 4);
      assert.equal(set.length, medTotal);
      assert.ok(set.every((i) => i.subject === "Medicine"));
      assert.ok(
        !JSON.stringify(set).includes("answerIndex") &&
          !JSON.stringify(set).includes("Rationale"),
      );
      // Answer two: one right, one wrong. Answering the same question again straight away is allowed.
      await answer(s3, set[0].itemId, 2, "sure", "practice");
      await answer(s3, set[1].itemId, 0, "guess", "practice");
      await answer(s3, set[1].itemId, 0, "guess", "practice");
      assert.equal(
        (await call(s3, "traps.bank_set($1, null, $2)", ["Medicine", "unseen"]))
          .length,
        medTotal - 2,
      );
      assert.deepEqual(
        (
          await call(s3, "traps.bank_set($1, null, $2)", ["Medicine", "wrong"])
        ).map((i) => i.itemId),
        [set[1].itemId],
      );
      assert.equal(
        (await call(s3, "traps.bank_set($1, null, $2)", ["Medicine", "all"]))
          .length,
        medTotal,
      );
      const byConcept = await call(s3, "traps.bank_set(null, $1, $2)", [
        set[0].conceptId,
        "all",
      ]);
      assert.ok(
        byConcept.length >= 1 &&
          byConcept.every((i) => i.conceptId === set[0].conceptId),
      );
      const med = (await call(s3, "traps.bank_subjects()")).find(
        (s) => s.subject === "Medicine",
      );
      assert.deepEqual([med.answered, med.correct, med.wrong], [2, 1, 1]);

      // Activity: answers per day for the last N days, today last; students only.
      const days = await call(s3, "traps.activity($1)", [14]);
      assert.equal(days.length, 14);
      assert.ok(days.slice(0, 13).every((d) => d.answered === 0));
      // Every answer counts, retries included.
      const today = (
        await db.query(
          "select count(*)::int as n, count(*) filter (where correct)::int as c from traps.attempts where student_id = $1",
          [s3],
        )
      ).rows[0];
      assert.deepEqual(
        [days[13].answered, days[13].correct],
        [today.n, today.c],
      );
      assert.ok(today.n >= 2);
      await assert.rejects(call(s3, "traps.activity($1)", [0]), INVALID);
      await assert.rejects(call(s3, "traps.activity($1)", [61]), INVALID);
    },
  );

  await t.test(
    "export includes the schedule and diagnostics; delete removes them",
    async () => {
      const data = await call(s1, "traps.export_my_data()");
      assert.ok(data.schedule.length > 0);
      assert.equal(data.diagnostics.length, 2);
      await call(s1, "traps.delete_my_data()");
      assert.equal(
        (
          await db.query(
            "select count(*)::int as n from traps.item_schedule where student_id = $1",
            [s1],
          )
        ).rows[0].n,
        0,
      );
      assert.equal(
        (
          await db.query(
            "select count(*)::int as n from traps.diagnostics where student_id = $1",
            [s1],
          )
        ).rows[0].n,
        0,
      );
      const p = await call(s1, "traps.progress()");
      assert.equal(p.baseline, null);
      assert.equal(p.streak, 0);
    },
  );

  await t.test(
    "saved versions govern grading, the paper, and exact Day-30 pairs through a release change",
    async () => {
      const who = await newId("student");
      const set = await call(who, "traps.start_diagnostic($1)", ["baseline"]);
      const [replacement, legacy, removal] = set.items;
      for (const item of set.items)
        await answer(who, item.itemId, 2, "sure", "diagnostic");
      const dailyUser = await newId("student");
      const saveKey = crypto.randomUUID();
      const original = await grade(
        dailyUser,
        replacement.itemId,
        replacement.versionId,
        [2],
        "sure",
        "daily",
        saveKey,
      );
      assert.equal(original.versionId, replacement.versionId);
      assert.deepEqual(original.answerIndices, [2]);
      assert.equal(typeof original.dueOn, "string");

      // This row simulates a pre-migration attempt: the score is known; the served version is not.
      await db.query(
        `update traps.attempts set version_id=null,choice_indices=null,result_cleared=null,result_due_on=null
    where student_id=$1 and item_id=$2 and mode='diagnostic'`,
        [who, legacy.itemId],
      );
      await db.query(
        "update traps.diagnostics set started_at=started_at-interval '31 days',finished_at=finished_at-interval '31 days' where student_id=$1",
        [who],
      );
      await db.query(
        "update traps.attempts set created_at=created_at-interval '31 days' where student_id=$1",
        [who],
      );

      // A lead publishes a reviewed revision of a fictional item; the learner's old tab is not regraded.
      const active = (
        await db.query("select release_id from gate.active_release")
      ).rows[0].release_id;
      const nextVersion = (
        await db.query(
          `insert into gate.versions(item_id,body)
   select item_id,jsonb_set(body,'{answerIndex}','0'::jsonb) from gate.versions where id=$1 returning id`,
          [replacement.versionId],
        )
      ).rows[0].id;
      await db.query(
        "update gate.items set current_version_id=$2 where id=$1",
        [replacement.itemId, nextVersion],
      );
      for (const r of [rev1, rev2]) {
        await as(
          r,
          "recall_web",
          "select study_api.submit_review($1,$2,$3,array[true,true,true],14)",
          [nextVersion, "approve", "Fictional revision review"],
        );
      }
      await as(lead, "recall_lead", "select study_api.attest_rights($1,$2)", [
        nextVersion,
        "Fictional revision rights evidence",
      ]);
      const available = (
        await db.query("select version_id from traps.published")
      ).rows.map((r) => r.version_id);
      await as(lead, "recall_lead", "select study_api.release($1::uuid[])", [
        [...available, nextVersion],
      ]);
      await assert.rejects(
        grade(
          dailyUser,
          replacement.itemId,
          replacement.versionId,
          [2],
          "sure",
          "daily",
          saveKey,
        ),
        /question version changed/,
      );
      const attempts = (
        await db.query(
          "select version_id,correct from traps.attempts where student_id=$1",
          [dailyUser],
        )
      ).rows;
      assert.deepEqual(attempts, [
        { version_id: replacement.versionId, correct: true },
      ]);
      const paper = (await call(dailyUser, "traps.home()")).paper[0];
      assert.equal(paper.key, null);
      assert.deepEqual(paper.answerIndices, []);
      assert.equal(paper.options, 0);

      const check = await call(who, "traps.start_diagnostic($1)", ["recheck"]);
      assert.equal(check.items.length, 18);
      assert.ok(
        !check.items.some(
          (i) => i.itemId === replacement.itemId || i.itemId === legacy.itemId,
        ),
      );
      assert.ok(check.items.some((i) => i.itemId === removal.itemId));
      await db.query(
        "update gate.items set quarantined_at=clock_timestamp() where id=$1",
        [removal.itemId],
      );
      await assert.rejects(
        grade(who, removal.itemId, removal.versionId, [2], "sure", "recheck"),
        /item not available/,
      );
      const remaining = (
        await call(who, "traps.start_diagnostic($1)", ["recheck"])
      ).items;
      assert.equal(remaining.length, 17);
      for (const item of remaining)
        await answer(who, item.itemId, 2, "sure", "recheck");
      const result = await call(who, "traps.diagnostic_summary($1)", [
        "recheck",
      ]);
      assert.ok(result.result.finishedAt);
      assert.equal(result.result.answered, 17);
      assert.deepEqual(
        {
          matched: result.comparison.matched,
          baselineCorrect: result.comparison.baselineCorrect,
          recheckCorrect: result.comparison.recheckCorrect,
          excluded: result.comparison.excluded,
        },
        { matched: 17, baselineCorrect: 17, recheckCorrect: 17, excluded: 3 },
      );
      assert.equal(result.comparison.byConfidence.sure.recheckRight, 17);
      const other = await newId("student");
      assert.deepEqual(
        await call(other, "traps.diagnostic_summary($1)", ["recheck"]),
        { result: null, comparison: null },
      );
      await assert.rejects(
        call(who, "traps.answer($1::uuid,2,$2,$3)", [
          replacement.itemId,
          "sure",
          "daily",
        ]),
        /question version required/,
      );

      await db.query(
        "update gate.items set current_version_id=$2 where id=$1",
        [replacement.itemId, replacement.versionId],
      );
      await db.query("update gate.items set quarantined_at=null where id=$1", [
        removal.itemId,
      ]);
      await db.query("update gate.active_release set release_id=$1", [active]);
    },
  );

  await t.test(
    "daily practice does not serve questions reserved by an unfinished baseline",
    async () => {
      const fresh = await newId("student");
      const open = await call(fresh, "traps.start_diagnostic($1)", [
        "baseline",
      ]);
      const diag = (
        await db.query(
          "select id, item_ids from traps.diagnostics where student_id = $1 and kind = 'baseline'",
          [fresh],
        )
      ).rows[0];
      assert.equal(diag.item_ids.length, 20);
      assert.deepEqual(
        new Set(diag.item_ids),
        new Set(open.items.map((i) => i.itemId)),
      );
      const reserved = new Set(diag.item_ids);
      // The fixture has 27 questions, so 7 are unreserved while the baseline is open: both sets are non-empty.
      const daily = await call(fresh, "traps.daily()");
      const extra = await call(fresh, "traps.daily_set(true)");
      for (const set of [daily, extra]) {
        assert.ok(set.items.length > 0);
        assert.ok(
          set.items.every((i) => !reserved.has(i.itemId)),
          "daily practice served a reserved baseline question",
        );
      }
      // Finishing the baseline releases its questions; with 27 questions, a 20-item set must include some of them.
      await db.query(
        "update traps.diagnostics set finished_at = clock_timestamp() where id = $1",
        [diag.id],
      );
      const after = await call(fresh, "traps.daily_set(true)");
      assert.ok(after.items.some((i) => reserved.has(i.itemId)));
    },
  );

  await t.test(
    "progress single-pass CTE matches the original definition across zero, IST midnight, legacy, and retention cases",
    async () => {
      const prevSql = await readFile(
        "postgres/migrations/202612121700_recheck_clock.sql",
        "utf8",
      );
      const refFn = prevSql.slice(
        prevSql.indexOf("create or replace function traps.progress()"),
        prevSql.lastIndexOf("commit;"),
      );
      await db.exec(
        refFn.replace("traps.progress()", "traps.progress_reference()"),
      );
      await db.exec(
        "revoke execute on function traps.progress_reference() from public; grant execute on function traps.progress_reference() to recall_web",
      );

      const compare = async (studentId) => {
        const optimized = await call(studentId, "traps.progress()");
        const original = await call(studentId, "traps.progress_reference()");
        const { missedDays, pacing, answerChanges, ...rest } = optimized;
        assert.equal(typeof missedDays, "number");
        assert.equal(typeof pacing?.targetSec, "number");
        assert.equal(typeof answerChanges?.mocksTracked, "number");
        assert.deepEqual(rest, original);
        return optimized;
      };

      // 1. Zero attempts: streak is 0, counts are 0, subjects is [], retention is {answered: 0, correct: 0}.
      const who = await newId("student");
      let p = await compare(who);
      assert.equal(p.streak, 0);
      assert.equal(p.answered, 0);
      assert.equal(p.answeredToday, 0);
      assert.equal(p.dailyDoneToday, 0);
      assert.deepEqual(p.subjects, []);
      assert.deepEqual(p.retention, { answered: 0, correct: 0 });

      // 2. IST midnight boundary timestamps: dayStart - 1us (yesterday), dayStart (today),
      //    dayEnd - 1us (today), and dayEnd (tomorrow).
      const qs = (
        await db.query(
          "select item_id, version_id, concept_id from traps.published where kind = 'question' order by item_id limit 4",
        )
      ).rows;
      const insertAttempt = (item, opts) =>
        db.query(
          `
   insert into traps.attempts (student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_cleared, created_at)
   values ($1, $2, $3, $4, $5, $6, $7, 'sure', $8, $9, (traps.today()::timestamp at time zone 'Asia/Kolkata') + $10::interval)
  `,
          [
            who,
            item.concept_id,
            item.item_id,
            opts.legacy ? null : item.version_id,
            opts.correct ? 2 : 0,
            opts.legacy ? null : [opts.correct ? 2 : 0],
            opts.correct,
            opts.mode,
            opts.legacy ? null : false,
            opts.offset,
          ],
        );

      await insertAttempt(qs[0], {
        correct: true,
        mode: "daily",
        offset: "-1 microsecond",
      });
      await insertAttempt(qs[1], {
        correct: true,
        mode: "daily",
        offset: "0 seconds",
      });
      await insertAttempt(qs[2], {
        correct: false,
        mode: "practice",
        offset: "1 day - 1 microsecond",
      });
      await insertAttempt(qs[3], {
        correct: true,
        mode: "daily",
        offset: "1 day",
      });
      p = await compare(who);
      assert.equal(p.streak, 2);
      assert.equal(p.answered, 4);
      assert.equal(p.answeredToday, 2);
      assert.equal(p.dailyDoneToday, 1);
      assert.deepEqual(p.retention, { answered: 0, correct: 0 });

      // 3. Legacy unversioned attempts (version_id is null) separated by > 7 days must not count for retention.
      await insertAttempt(qs[0], {
        legacy: true,
        correct: true,
        mode: "practice",
        offset: "-20 days",
      });
      await insertAttempt(qs[0], {
        legacy: true,
        correct: true,
        mode: "practice",
        offset: "-10 days",
      });
      p = await compare(who);
      assert.deepEqual(p.retention, { answered: 0, correct: 0 });

      // 4. Repeat versioned attempts separated by < 7 days vs >= 7 days (exact 7 days and > 7 days).
      await insertAttempt(qs[1], {
        correct: false,
        mode: "practice",
        offset: "-10 days",
      });
      await insertAttempt(qs[1], {
        correct: true,
        mode: "practice",
        offset: "-3 days - 1 minute",
      }); // 6d 23h 59m: excluded
      await insertAttempt(qs[1], {
        correct: true,
        mode: "practice",
        offset: "-3 days",
      }); // exact 7d: included (correct)
      await insertAttempt(qs[1], {
        correct: false,
        mode: "practice",
        offset: "-1 day",
      }); // 9d: included (incorrect)
      // qs[1] also has an attempt at offset '0 seconds' (10d after -10d, correct): included (correct)
      await insertAttempt(qs[2], {
        correct: true,
        mode: "practice",
        offset: "-15 days",
      });
      // qs[2] has an attempt at offset '1 day - 1 microsecond' (~16d after -15d, incorrect): included (incorrect)
      p = await compare(who);
      assert.deepEqual(p.retention, { answered: 4, correct: 2 });
    },
  );

  await t.test(
    "progress single-pass CTE scans traps.attempts once and reduces latency on 5,000 seeded attempts",
    async () => {
      const heavy = await newId("student");
      const qs = (
        await db.query(
          "select item_id, version_id, concept_id from traps.published where kind = 'question' order by item_id",
        )
      ).rows;
      assert.ok(qs.length >= 20);
      await db.query(
        `
   with q as (
    select item_id, version_id, concept_id, row_number() over (order by item_id) - 1 as idx
    from traps.published where kind = 'question'
   ),
   q_count as (select count(*)::int as n from q)
   insert into traps.attempts (student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_cleared, created_at)
   select
    $1,
    q.concept_id,
    q.item_id,
    q.version_id,
    case when g % 3 = 0 then 0 else 2 end,
    array[case when g % 3 = 0 then 0 else 2 end],
    (g % 3 <> 0),
    'sure',
    case when g % 2 = 0 then 'daily' else 'practice' end,
    false,
    (traps.today()::timestamp at time zone 'Asia/Kolkata') - ((5000 - g) * interval '15 minutes')
   from generate_series(1, 5000) g
   cross join q_count
   join q on q.idx = (g % q_count.n)
  `,
        [heavy],
      );
      await db.exec("analyze traps.attempts");

      const optimized = await call(heavy, "traps.progress()");
      const original = await call(heavy, "traps.progress_reference()");
      const { missedDays, pacing, answerChanges, ...rest } = optimized;
      assert.equal(typeof missedDays, "number");
      assert.equal(typeof pacing?.targetSec, "number");
      assert.equal(typeof answerChanges?.mocksTracked, "number");
      assert.deepEqual(rest, original);
      assert.equal(optimized.answered, 5000);
      assert.ok(optimized.retention.answered > 4000);

      const countNodes = (plan, pred) =>
        (pred(plan) ? 1 : 0) +
        (plan.Plans ?? []).reduce(
          (sum, child) => sum + countNodes(child, pred),
          0,
        );

      const beforePlan = (
        await db.query(
          `
   explain (analyze, buffers, format json)
   select jsonb_build_object(
    'days', (select array_agg(distinct (a.created_at at time zone 'Asia/Kolkata')::date)
      from traps.attempts a where a.student_id = $1 and a.created_at > clock_timestamp() - interval '400 days'),
    'answered', (select count(*)::int from traps.attempts a where a.student_id = $1),
    'answeredToday', (select count(*)::int from traps.attempts a where a.student_id = $1
      and (a.created_at at time zone 'Asia/Kolkata')::date = traps.today()),
    'dailyDoneToday', (select count(*)::int from traps.attempts a where a.student_id = $1 and a.mode = 'daily'
      and (a.created_at at time zone 'Asia/Kolkata')::date = traps.today()),
    'subjects', coalesce((select jsonb_agg(jsonb_build_object('subject', x.subject, 'answered', x.n, 'correct', x.ok) order by x.subject)
      from (select c.subject, count(*)::int as n, count(*) filter (where a.correct)::int as ok
       from traps.attempts a join traps.concepts c on c.concept_id = a.concept_id
       where a.student_id = $1 group by c.subject) x), '[]'::jsonb),
    'retention', (select jsonb_build_object('answered', count(*)::int, 'correct', count(*) filter (where a.correct)::int)
      from traps.attempts a
      where a.student_id = $1 and exists (select 1 from traps.attempts f
       where f.student_id = $1 and f.item_id = a.item_id and f.version_id = a.version_id and f.created_at <= a.created_at - interval '7 days'))
   )
  `,
          [heavy],
        )
      ).rows[0]["QUERY PLAN"][0];

      const afterPlan = (
        await db.query(
          `
   explain (analyze, buffers, format json)
   with params as (
    select
     traps.today() as v_today,
     clock_timestamp() as v_now,
     (traps.today()::timestamp at time zone 'Asia/Kolkata') as v_day_start,
     ((traps.today() + 1)::timestamp at time zone 'Asia/Kolkata') as v_day_end
   ),
   my_attempts as materialized (
    select
     a.concept_id,
     a.mode,
     a.correct,
     a.created_at,
     a.version_id,
     min(a.created_at) over (partition by a.item_id, a.version_id) as first_version_at
    from traps.attempts a
    where a.student_id = $1
   ),
   summary as (
    select
     array_agg(distinct (m.created_at at time zone 'Asia/Kolkata')::date)
      filter (where m.created_at > p.v_now - interval '400 days') as days,
     count(*)::int as answered,
     count(*) filter (where m.created_at >= p.v_day_start and m.created_at < p.v_day_end)::int as answered_today,
     count(*) filter (where m.mode = 'daily' and m.created_at >= p.v_day_start and m.created_at < p.v_day_end)::int as daily_done_today,
     jsonb_build_object(
      'answered', count(*) filter (where m.version_id is not null and m.first_version_at <= m.created_at - interval '7 days')::int,
      'correct', count(*) filter (where m.version_id is not null and m.first_version_at <= m.created_at - interval '7 days' and m.correct)::int
     ) as retention
    from my_attempts m cross join params p
   ),
   subjects as (
    select coalesce(
     jsonb_agg(jsonb_build_object('subject', x.subject, 'answered', x.n, 'correct', x.ok) order by x.subject),
     '[]'::jsonb
    ) as val
    from (
     select c.subject, count(*)::int as n, count(*) filter (where m.correct)::int as ok
     from my_attempts m
     join traps.concepts c on c.concept_id = m.concept_id
     group by c.subject
    ) x
   )
   select s.days, s.answered, s.answered_today, s.daily_done_today, s.retention, subj.val
   from summary s, subjects subj
  `,
          [heavy],
        )
      ).rows[0]["QUERY PLAN"][0];

      const beforeScans = countNodes(
        beforePlan.Plan,
        (n) => n["Relation Name"] === "attempts",
      );
      const afterScans = countNodes(
        afterPlan.Plan,
        (n) => n["Relation Name"] === "attempts",
      );
      const afterCteScans = countNodes(
        afterPlan.Plan,
        (n) => n["Node Type"] === "CTE Scan" && n["CTE Name"] === "my_attempts",
      );
      assert.ok(
        beforeScans >= 6,
        `expected >= 6 scans of traps.attempts before migration, got ${beforeScans}`,
      );
      assert.equal(
        afterScans,
        1,
        `expected exactly 1 scan of traps.attempts after migration, got ${afterScans}`,
      );
      assert.equal(
        afterCteScans,
        2,
        `expected 2 CTE Scans of my_attempts (summary + subjects), got ${afterCteScans}`,
      );
      if (process.env.RECALL_BENCH === "1") {
        assert.ok(
          afterPlan["Execution Time"] < beforePlan["Execution Time"],
          `expected single-pass CTE (${afterPlan["Execution Time"]}ms) to beat multi-scan (${beforePlan["Execution Time"]}ms)`,
        );

        // End-to-end function latency benchmark (5 runs after warm-up).
        const bench = async (fn) => {
          await call(heavy, fn);
          const start = performance.now();
          for (let i = 0; i < 5; i++) await call(heavy, fn);
          return (performance.now() - start) / 5;
        };
        const beforeMs = await bench("traps.progress_reference()");
        const afterMs = await bench("traps.progress()");
        assert.ok(
          afterMs < beforeMs,
          `expected traps.progress() (${afterMs.toFixed(1)}ms) to be faster than traps.progress_reference() (${beforeMs.toFixed(1)}ms)`,
        );
      }
    },
  );
});

test("daily_set uses bounded per-subject lateral selection with covering index and zero disk spill", async (t) => {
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

  // Verify function configuration, covering index, and absence of MD5 full-bank sort.
  const proc = (
    await db.query(
      `select proconfig, pg_get_functiondef(oid) as def
   from pg_proc
   where oid = 'traps.daily_set(boolean)'::regprocedure`,
    )
  ).rows[0];
  assert.ok(
    proc.proconfig?.includes("plan_cache_mode=force_custom_plan"),
    "daily_set must set plan_cache_mode=force_custom_plan",
  );
  assert.match(
    proc.def,
    /uuid_hash_extended/i,
    "daily_set must use uuid_hash_extended",
  );
  assert.match(
    proc.def,
    /lateral/i,
    "daily_set must use bounded lateral selection",
  );
  assert.doesNotMatch(
    proc.def,
    /\bmd5\s*\(/i,
    "daily_set must not revert to full-bank md5() hashing",
  );

  const idx = (
    await db.query(
      `select indexdef from pg_indexes
   where schemaname = 'traps' and tablename = 'published' and indexname = 'published_question_concept_item_idx'`,
    )
  ).rows[0];
  assert.ok(idx, "published_question_concept_item_idx must exist");
  assert.match(idx.indexdef, /\(concept_id, item_id\).*kind = 'question'/i);

  // Seed 2,000 synthetic published questions across 19 subjects and 190 concepts.
  const studentId = crypto.randomUUID();
  await db.query(
    "insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())",
    [studentId, "student"],
  );
  const subjects = Array.from(
    { length: 19 },
    (_, i) => `Subject-${String(i + 1).padStart(2, "0")}`,
  );
  const concepts = [];
  for (let s = 0; s < 19; s++) {
    const code =
      String.fromCharCode(65 + Math.floor(s / 26)) +
      String.fromCharCode(65 + (s % 26)) +
      "A";
    for (let c = 1; c <= 10; c++) {
      concepts.push({
        concept_id: `${code}-scale-${c}`,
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
  await db.query(
    `insert into traps.published (item_id, kind, concept_id, body, version_id)
   select gen_random_uuid(), 'question', c.concept_id,
    jsonb_build_object(
     'itemId', 'S-' || g, 'conceptId', c.concept_id, 'title', 'Scale Q ' || g,
     'stem', repeat('Clinical vignette text. ', 15) || g,
     'options', jsonb_build_array(
      jsonb_build_object('text', 'A', 'rationale', 'RA'),
      jsonb_build_object('text', 'B', 'rationale', 'RB'),
      jsonb_build_object('text', 'C', 'rationale', 'RC'),
      jsonb_build_object('text', 'D', 'rationale', 'RD')
     ),
     'answerIndex', 2, 'anchors', '[]'::jsonb
    ),
    gen_random_uuid()
   from generate_series(1, 2000) as g
   join lateral (select concept_id from traps.concepts offset ((g - 1) % 190) limit 1) c on true`,
  );
  for (const tbl of [
    "traps.published",
    "traps.concepts",
    "traps.item_schedule",
    "traps.attempts",
    "traps.student_concepts",
    "traps.diagnostics",
  ]) {
    await db.query(`vacuum analyze ${tbl}`);
  }

  // Verify daily_set(false) returns 20 deterministic items covering all 19 subjects.
  const runDaily = () =>
    db.transaction(async (tx) => {
      await tx.exec("set local role recall_web");
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: studentId }),
      ]);
      return (await tx.query("select traps.daily_set(false) as r")).rows[0].r;
    });
  const set1 = await runDaily();
  const set2 = await runDaily();
  assert.deepEqual(
    set2,
    set1,
    "daily_set(false) must be deterministic at scale",
  );
  assert.equal(set1.items.length, 20);
  assert.equal(set1.fresh, 20);
  assert.equal(new Set(set1.items.map((i) => i.subject)).size, 19);

  // Verify the Stage 2 candidate plan uses Index Only Scan, zero temp buffers, no Seq Scan on published,
  // and no full-bank WindowAgg.
  const planJson = (
    await db.query(
      `explain (analyze, buffers, format json)
   with subject_rank as (
    select c.subject,
     row_number() over (order by
      coalesce(avg(case when a.correct then 1.0 else 0.0 end), 0.5),
      count(a.id), c.subject) as r
    from traps.concepts c
    left join traps.attempts a on a.student_id = $1::uuid and a.concept_id = c.concept_id
    group by c.subject
   ),
   excluded as materialized (
    select s.item_id from traps.item_schedule s where s.student_id = $1::uuid
    union
    select a.item_id from traps.attempts a where a.student_id = $1::uuid
    union
    select unnest('{}'::uuid[]) as item_id
   ),
   bounded as (
    select t.item_id, t.concept_id, sr.subject, sr.r, t.h1, t.h2
    from subject_rank sr
    cross join lateral (
     select p.item_id, p.concept_id,
      uuid_hash_extended(p.item_id, hashtextextended($1::text, 1)) as h1,
      uuid_hash_extended(p.item_id, hashtextextended($1::text, 2)) as h2
     from traps.concepts c
     join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
     where c.subject = sr.subject
      and not exists (select 1 from traps.student_concepts sc
       where sc.student_id = $1::uuid and sc.concept_id = c.concept_id and sc.cleared_at is null)
      and not exists (select 1 from excluded ex where ex.item_id = p.item_id)
     order by h1, h2, p.item_id
     limit 20
    ) t
   ),
   ranked as (
    select b.item_id, b.concept_id,
     row_number() over (partition by b.subject order by b.h1, b.h2, b.item_id)::int * 100 + b.r::int as k2,
     b.h1, b.h2
    from bounded b
   ),
   pick as (
    select r.item_id, r.concept_id, r.k2, r.h1, r.h2
    from ranked r
    order by r.k2, r.h1, r.h2, r.item_id
    limit 20
   )
   select
    coalesce(jsonb_agg(traps.question_view(k.item_id, k.concept_id, p.body) order by k.k2, k.h1, k.h2, k.item_id), '[]'::jsonb),
    count(*)::int
   from pick k
   join traps.published p on p.item_id = k.item_id`,
      [studentId],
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
    "candidate selection must not spill temporary buffers to disk",
  );
  assert.ok(
    nodes.some(
      (n) =>
        n["Node Type"] === "Index Only Scan" &&
        n["Index Name"] === "published_question_concept_item_idx",
    ),
    "candidate selection must use Index Only Scan on published_question_concept_item_idx",
  );
  assert.ok(
    !nodes.some(
      (n) =>
        n["Node Type"] === "Seq Scan" && n["Relation Name"] === "published",
    ),
    "candidate selection must not Seq Scan traps.published",
  );
  assert.ok(
    nodes
      .filter((n) => n["Node Type"] === "WindowAgg")
      .every((n) => (n["Actual Rows"] ?? 0) <= 400),
    "WindowAgg must remain bounded to per-subject top-K candidates, not the full bank",
  );
});

test("start_diagnostic baseline uses bounded per-subject lateral selection with covering index and zero disk spill", async (t) => {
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

  // Verify function configuration and absence of MD5 full-bank sort.
  const proc = (
    await db.query(
      `select proconfig, pg_get_functiondef(oid) as def
   from pg_proc
   where oid = 'traps.start_diagnostic(text)'::regprocedure`,
    )
  ).rows[0];
  assert.ok(
    proc.proconfig?.includes("plan_cache_mode=force_custom_plan"),
    "start_diagnostic must set plan_cache_mode=force_custom_plan",
  );
  assert.match(
    proc.def,
    /uuid_hash_extended/i,
    "start_diagnostic must use uuid_hash_extended",
  );
  assert.match(
    proc.def,
    /lateral/i,
    "start_diagnostic must use bounded lateral selection",
  );
  assert.doesNotMatch(
    proc.def,
    /\bmd5\s*\(/i,
    "start_diagnostic must not revert to full-bank md5() hashing",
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
    runAs(studentId, "select traps.start_diagnostic($1) as r", ["baseline"]),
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
      "D";
    for (let c = 1; c <= 10; c++) {
      concepts.push({
        concept_id: `${code}-diag-${c}`,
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
  await db.query(
    `insert into traps.published (item_id, kind, concept_id, body, version_id)
   select gen_random_uuid(), 'question', c.concept_id,
    jsonb_build_object(
     'itemId', 'D-' || g, 'conceptId', c.concept_id, 'title', 'Diag Q ' || g,
     'stem', repeat('Clinical vignette text. ', 15) || g,
     'options', jsonb_build_array(
      jsonb_build_object('text', 'A', 'rationale', 'RA'),
      jsonb_build_object('text', 'B', 'rationale', 'RB'),
      jsonb_build_object('text', 'C', 'rationale', 'RC'),
      jsonb_build_object('text', 'D', 'rationale', 'RD')
     ),
     'answerIndex', 2, 'anchors', '[]'::jsonb
    ),
    gen_random_uuid()
   from generate_series(1, 2000) as g
   join lateral (select concept_id from traps.concepts offset ((g - 1) % 190) limit 1) c on true`,
  );
  for (const tbl of [
    "traps.published",
    "traps.concepts",
    "traps.diagnostics",
  ]) {
    await db.query(`vacuum analyze ${tbl}`);
  }

  // Verify round-robin subject coverage (first 19 items cover all 19 subjects) and determinism.
  const base1 = await runAs(
    studentId,
    "select traps.start_diagnostic($1) as r",
    ["baseline"],
  );
  assert.equal(base1.total, 20);
  assert.equal(base1.items.length, 20);
  assert.equal(new Set(base1.items.map((i) => i.itemId)).size, 20);
  assert.equal(
    new Set(base1.items.slice(0, 19).map((i) => i.subject)).size,
    19,
    "first 19 baseline items must cover all 19 subjects",
  );
  assert.ok(
    !JSON.stringify(base1).includes("answerIndex") &&
      !JSON.stringify(base1).includes("Rationale"),
  );
  await db.query("delete from traps.diagnostics where student_id = $1", [
    studentId,
  ]);
  const base2 = await runAs(
    studentId,
    "select traps.start_diagnostic($1) as r",
    ["baseline"],
  );
  assert.deepEqual(
    base2.items.map((i) => i.itemId),
    base1.items.map((i) => i.itemId),
    "baseline draw must be deterministic for a student",
  );
  await db.query("delete from traps.diagnostics where student_id = $1", [
    studentId,
  ]);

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
     order by h1, h2, p.item_id
     limit 20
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
    limit 20
   )
   select array_agg(k.item_id order by k.round, k.h1, k.h2, k.item_id),
          array_agg(p.version_id order by k.round, k.h1, k.h2, k.item_id)
   from pick k
   join traps.published p on p.item_id = k.item_id and p.kind = 'question'`,
      [studentId],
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
    "baseline selection must not spill temporary buffers to disk",
  );
  assert.ok(
    nodes.some(
      (n) =>
        n["Node Type"] === "Index Only Scan" &&
        n["Index Name"] === "published_question_concept_item_idx",
    ),
    "baseline selection must use Index Only Scan on published_question_concept_item_idx",
  );
  assert.ok(
    nodes.some(
      (n) =>
        n["Node Type"] === "Index Only Scan" &&
        n["Index Name"] === "published_question_pool_idx",
    ),
    "baseline version_id lookup must use Index Only Scan on published_question_pool_idx",
  );
  assert.ok(
    !nodes.some(
      (n) =>
        n["Node Type"] === "Seq Scan" && n["Relation Name"] === "published",
    ),
    "baseline selection must not Seq Scan traps.published",
  );
  assert.ok(
    nodes
      .filter((n) => n["Node Type"] === "WindowAgg")
      .every((n) => (n["Actual Rows"] ?? 0) <= 400),
    "baseline WindowAgg must remain bounded to per-subject top-K candidates, not the full bank",
  );

  if (process.env.RECALL_BENCH === "1") {
    // Before-vs-after RPC latency regression check against the pre-migration full-bank MD5 sort
    // (seed 2,000 more rows -> 4,000 total so the O(N log N) full-bank sort has a clear margin under parallel CI load).
    await db.query(
      `insert into traps.published (item_id, kind, concept_id, body, version_id)
    select gen_random_uuid(), 'question', c.concept_id,
     jsonb_build_object(
      'itemId', 'D2-' || g, 'conceptId', c.concept_id, 'title', 'Diag Q2 ' || g,
      'stem', repeat('Clinical vignette text. ', 15) || g,
      'options', jsonb_build_array(
       jsonb_build_object('text', 'A', 'rationale', 'RA'),
       jsonb_build_object('text', 'B', 'rationale', 'RB'),
       jsonb_build_object('text', 'C', 'rationale', 'RC'),
       jsonb_build_object('text', 'D', 'rationale', 'RD')
      ),
      'answerIndex', 2, 'anchors', '[]'::jsonb
     ),
     gen_random_uuid()
    from generate_series(2001, 4000) as g
    join lateral (select concept_id from traps.concepts offset ((g - 1) % 190) limit 1) c on true`,
    );
    await db.query("vacuum analyze traps.published");
    await db.exec(`
   create or replace function traps.start_diagnostic_legacy(p_kind text) returns jsonb
   language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
   declare v_student uuid; v_diag traps.diagnostics; v_ids uuid[]; v_versions uuid[]; v_items jsonb; v_answered int;
   begin
    v_student := gate.actor();
    perform traps.lock_student(v_student);
    select array_agg(x.item_id order by x.round, x.h, x.item_id), array_agg(x.version_id order by x.round, x.h, x.item_id)
    into v_ids, v_versions
    from (
     select p.item_id, p.version_id, md5(v_student::text || p.item_id::text) as h,
      row_number() over (partition by c.subject order by md5(v_student::text || p.item_id::text), p.item_id) as round
     from traps.published p join traps.concepts c on c.concept_id = p.concept_id
     where p.kind = 'question' order by round, h, p.item_id limit 20
    ) x;
    insert into traps.diagnostics(student_id, kind, item_ids, version_ids) values (v_student, p_kind, v_ids, v_versions)
    returning * into v_diag;
    v_diag := traps.finish_diagnostic_if_exhausted(v_diag);
    select coalesce(jsonb_agg(traps.question_view(p.item_id, p.concept_id, p.body) order by t.ord), '[]'::jsonb)
    into v_items from traps.diagnostic_pending(v_diag) t join traps.published p on p.item_id = t.item_id;
    select count(*)::int into v_answered from traps.diagnostic_answers(v_diag);
    return jsonb_build_object('kind', v_diag.kind, 'total', v_answered + jsonb_array_length(v_items), 'items', v_items, 'answeredBefore', v_answered);
   end;
   $$;
   grant execute on function traps.start_diagnostic_legacy(text) to recall_web;
  `);

    const beforeTimes = [];
    const afterTimes = [];
    for (let i = 0; i < 7; i++) {
      let t0 = performance.now();
      await runAs(studentId, "select traps.start_diagnostic_legacy($1) as r", [
        "baseline",
      ]);
      const beforeDt = performance.now() - t0;
      await db.query("delete from traps.diagnostics where student_id = $1", [
        studentId,
      ]);

      t0 = performance.now();
      await runAs(studentId, "select traps.start_diagnostic($1) as r", [
        "baseline",
      ]);
      const afterDt = performance.now() - t0;
      await db.query("delete from traps.diagnostics where student_id = $1", [
        studentId,
      ]);

      if (i >= 2) {
        beforeTimes.push(beforeDt);
        afterTimes.push(afterDt);
      }
    }
    const median = (arr) =>
      [...arr].sort((a, b) => a - b)[Math.floor(arr.length / 2)];
    const beforeMs = median(beforeTimes);
    const afterMs = median(afterTimes);
    assert.ok(
      afterMs < beforeMs,
      `expected bounded lateral start_diagnostic (${afterMs.toFixed(2)}ms) to beat full-bank md5 (${beforeMs.toFixed(2)}ms)`,
    );
  }
});

test("daily_set preloads excluded uuid array and uses concepts covering index with exact equivalence", async (t) => {
  const db = new PGlite();
  t.after(async () => {
    await db.close();
  });
  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  const allFiles = (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const baselineFiles = allFiles.filter(
    (f) => f <= "202612200302_spaced_repetition_settings.sql",
  );
  const upgradeFiles = allFiles.filter(
    (f) => f > "202612200302_spaced_repetition_settings.sql",
  );
  for (const file of baselineFiles) {
    await db.exec(await readFile(`postgres/migrations/${file}`, "utf8"));
  }

  // Seed 19 subjects, 190 concepts, 1,000 published questions, and two students:
  // activeStudent (due reviews, open traps, active/expired deferrals, reserved baseline, 400 attempts)
  // freshStudent (empty v_excluded edge case).
  const activeStudent = crypto.randomUUID();
  const freshStudent = crypto.randomUUID();
  await db.query(
    "insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now()), ($3, $2, now())",
    [activeStudent, "student", freshStudent],
  );

  const subjects = Array.from(
    { length: 19 },
    (_, i) => `Subject-${String(i + 1).padStart(2, "0")}`,
  );
  const concepts = [];
  for (let i = 0; i < 190; i++) {
    const s = i % 19;
    const code =
      String.fromCharCode(65 + Math.floor(s / 26)) +
      String.fromCharCode(65 + (s % 26)) +
      "E";
    concepts.push({
      concept_id: `${code}-equiv-${i + 1}`,
      subject: subjects[s],
      title: `${subjects[s]} Concept ${i + 1} clinical overview`,
    });
  }
  await db.query(
    `insert into traps.concepts (concept_id, subject, title)
   select x.concept_id, x.subject, x.title
   from jsonb_to_recordset($1::jsonb) as x(concept_id text, subject text, title text)`,
    [JSON.stringify(concepts)],
  );

  const items = [];
  for (let g = 1; g <= 1000; g++) {
    const c = concepts[(g - 1) % 190];
    items.push({
      item_id: crypto.randomUUID(),
      version_id: crypto.randomUUID(),
      concept_id: c.concept_id,
      g,
    });
  }
  await db.query(
    `insert into gate.items (id, kind, tier, purpose)
   select x.item_id, 'question', 'A', 'normal'
   from jsonb_to_recordset($1::jsonb) as x(item_id uuid, version_id uuid, concept_id text, g int)`,
    [JSON.stringify(items)],
  );
  await db.query(
    `insert into traps.published (item_id, kind, concept_id, body, version_id)
   select x.item_id, 'question', x.concept_id,
    jsonb_build_object(
     'itemId', 'EQ-' || x.g, 'conceptId', x.concept_id, 'title', 'Equiv Q ' || x.g,
     'stem', repeat('Clinical vignette text. ', 10) || x.g,
     'options', jsonb_build_array(
      jsonb_build_object('text', 'A', 'rationale', 'RA'),
      jsonb_build_object('text', 'B', 'rationale', 'RB'),
      jsonb_build_object('text', 'C', 'rationale', 'RC'),
      jsonb_build_object('text', 'D', 'rationale', 'RD')
     ),
     'answerIndex', 1, 'anchors', '[]'::jsonb
    ),
    x.version_id
   from jsonb_to_recordset($1::jsonb) as x(item_id uuid, version_id uuid, concept_id text, g int)`,
    [JSON.stringify(items)],
  );

  // 400 prior attempts (excluded from fresh selection, also drive subject_rank accuracy & counts).
  await db.query(
    `insert into traps.attempts (student_id, concept_id, item_id, chosen, correct, confidence, mode, created_at)
   select $1::uuid, x.concept_id, x.item_id, 1, (x.g % 3 = 0), 'sure', 'practice', now() - interval '4 days'
   from jsonb_to_recordset($2::jsonb) as x(item_id uuid, version_id uuid, concept_id text, g int)`,
    [activeStudent, JSON.stringify(items.slice(0, 400))],
  );

  // 3 due reviews (items 400..402) and 2 future scheduled items (items 403..404).
  const today = (await db.query("select traps.today() as d")).rows[0].d;
  await db.query(
    `insert into traps.item_schedule (student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
   select $1::uuid, x.item_id, x.concept_id, 3,
    case when x.g <= 403 then $2::date - 1 else $2::date + 5 end,
    1, 0, now() - interval '3 days'
   from jsonb_to_recordset($3::jsonb) as x(item_id uuid, version_id uuid, concept_id text, g int)`,
    [activeStudent, today, JSON.stringify(items.slice(400, 405))],
  );

  // Open traps on 2 concepts (will supply Stage 1 items, leaving Stage 2 to backfill the rest).
  const openTrapConcepts = [concepts[10].concept_id, concepts[25].concept_id];
  await db.query(
    `insert into traps.student_concepts (student_id, concept_id, times_logged, cleared_at)
   values ($1, $2, 2, null), ($1, $3, 1, null)`,
    [activeStudent, openTrapConcepts[0], openTrapConcepts[1]],
  );

  // Deferrals: 1 suspended item (405), 1 actively buried item (406), 1 expired burial (407, eligible).
  await db.query(
    `insert into traps.item_deferrals (student_id, item_id, suspended_at, buried_until)
   values ($1, $2, now(), null), ($1, $3, null, $5::date + 2), ($1, $4, null, $5::date)`,
    [
      activeStudent,
      items[405].item_id,
      items[406].item_id,
      items[407].item_id,
      today,
    ],
  );

  // Unfinished baseline reservation (items 408..410).
  await db.query(
    `insert into traps.diagnostics (student_id, kind, item_ids, version_ids)
   values ($1, 'baseline', $2::uuid[], $3::uuid[])`,
    [
      activeStudent,
      items.slice(408, 411).map((x) => x.item_id),
      items.slice(408, 411).map((x) => x.version_id),
    ],
  );

  for (const tbl of [
    "traps.published",
    "traps.concepts",
    "traps.item_schedule",
    "traps.attempts",
    "traps.student_concepts",
    "traps.diagnostics",
    "traps.item_deferrals",
  ]) {
    await db.query(`vacuum analyze ${tbl}`);
  }

  const runDaily = (uid, extra) =>
    db.transaction(async (tx) => {
      await tx.exec("set local role recall_web");
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: uid }),
      ]);
      return (await tx.query("select traps.daily_set($1) as r", [extra]))
        .rows[0].r;
    });

  // Capture baseline outputs before upgrading from 202612200302.
  const baseActive = await runDaily(activeStudent, false);
  const baseActiveExtra = await runDaily(activeStudent, true);
  const baseFresh = await runDaily(freshStudent, false);

  // Measure baseline Stage 2 EXPLAIN (ANALYZE, BUFFERS) over 5 runs after warmup.
  const baselineStage2Sql = `
  explain (analyze, buffers, format json)
  with subject_rank as (
   select c.subject,
    row_number() over (order by
     coalesce(avg(case when a.correct then 1.0 else 0.0 end), 0.5),
     count(a.id), c.subject) as r
   from traps.concepts c
   left join traps.attempts a on a.student_id = $1::uuid and a.concept_id = c.concept_id
   group by c.subject
  ),
  excluded as materialized (
   select s.item_id from traps.item_schedule s where s.student_id = $1::uuid
   union
   select a.item_id from traps.attempts a where a.student_id = $1::uuid
   union
   select def.item_id from traps.item_deferrals def
   where def.student_id = $1::uuid
    and (def.suspended_at is not null or def.buried_until > $2::date)
   union
   select unnest($3::uuid[]) as item_id
  ),
  bounded as (
   select t.item_id, t.concept_id, sr.subject, sr.r, t.h1, t.h2
   from subject_rank sr
   cross join lateral (
    select p.item_id, p.concept_id,
     uuid_hash_extended(p.item_id, hashtextextended($1::text, 1)) as h1,
     uuid_hash_extended(p.item_id, hashtextextended($1::text, 2)) as h2
    from traps.concepts c
    join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
    where c.subject = sr.subject
     and not exists (select 1 from traps.student_concepts sc
      where sc.student_id = $1::uuid and sc.concept_id = c.concept_id and sc.cleared_at is null)
     and not exists (select 1 from excluded ex where ex.item_id = p.item_id)
    order by h1, h2, p.item_id
    limit 20
   ) t
  ),
  ranked as (
   select b.item_id, b.concept_id,
    row_number() over (partition by b.subject order by b.h1, b.h2, b.item_id)::int * 100 + b.r::int as k2,
    b.h1, b.h2
   from bounded b
  ),
  pick as (
   select r.item_id, r.concept_id, r.k2, r.h1, r.h2
   from ranked r
   order by r.k2, r.h1, r.h2, r.item_id
   limit 20
  )
  select
   coalesce(jsonb_agg(traps.question_view(k.item_id, k.concept_id, p.body) order by k.k2, k.h1, k.h2, k.item_id), '[]'::jsonb),
   count(*)::int
  from pick k
  join traps.published p on p.item_id = k.item_id`;
  const reservedIds = items.slice(408, 411).map((x) => x.item_id);
  const baseTimes = [];
  for (let i = 0; i < 6; i++) {
    const plan = (
      await db.query(baselineStage2Sql, [activeStudent, today, reservedIds])
    ).rows[0]["QUERY PLAN"][0];
    if (i > 0) baseTimes.push(plan["Execution Time"]);
  }

  // Upgrade database from 202612200302 through the new migration.
  for (const file of upgradeFiles) {
    await db.exec(await readFile(`postgres/migrations/${file}`, "utf8"));
  }
  for (const tbl of [
    "traps.published",
    "traps.concepts",
    "traps.item_schedule",
    "traps.attempts",
    "traps.student_concepts",
    "traps.diagnostics",
    "traps.item_deferrals",
  ]) {
    await db.query(`vacuum analyze ${tbl}`);
  }

  // Verify concepts_subject_concept_idx and daily_set function definition.
  const conceptsIdx = (
    await db.query(
      `select indexdef from pg_indexes
   where schemaname = 'traps' and tablename = 'concepts' and indexname = 'concepts_subject_concept_idx'`,
    )
  ).rows[0];
  assert.ok(
    conceptsIdx,
    "concepts_subject_concept_idx must exist on traps.concepts",
  );
  assert.match(conceptsIdx.indexdef, /\(subject, concept_id\)/i);

  const proc = (
    await db.query(
      `select proconfig, pg_get_functiondef(oid) as def
   from pg_proc
   where oid = 'traps.daily_set(boolean)'::regprocedure`,
    )
  ).rows[0];
  assert.ok(
    proc.proconfig?.includes("plan_cache_mode=force_custom_plan"),
    "daily_set must preserve plan_cache_mode=force_custom_plan",
  );
  assert.match(
    proc.def,
    /!= all\(v_excluded\)/i,
    "daily_set must filter with != all(v_excluded)",
  );
  assert.doesNotMatch(
    proc.def,
    /excluded\s+as\s+materialized/i,
    "daily_set must not materialize an excluded CTE",
  );

  // Confirm 100% output equivalence across due reviews, open traps, deferrals, reservations, and backfill.
  const afterActive = await runDaily(activeStudent, false);
  const afterActiveExtra = await runDaily(activeStudent, true);
  const afterFresh = await runDaily(freshStudent, false);

  assert.deepEqual(
    afterActive.items.map((i) => i.itemId),
    baseActive.items.map((i) => i.itemId),
    "daily_set(false) ordered item_ids must match baseline across due, open traps, deferrals, and backfill",
  );
  // Later migrations add these counts for separate new/review caps; everything else must be unchanged.
  const { doneNewToday, doneReviewsToday, emptyReason, ...sharedActive } =
    afterActive;
  assert.deepEqual(
    { doneNewToday, doneReviewsToday, emptyReason },
    { doneNewToday: 0, doneReviewsToday: 0, emptyReason: null },
  );
  assert.deepEqual(
    sharedActive,
    baseActive,
    "daily_set(false) full payload must match baseline",
  );
  assert.deepEqual(
    afterActiveExtra.items.map((i) => i.itemId),
    baseActiveExtra.items.map((i) => i.itemId),
    "daily_set(true) ordered item_ids must match baseline",
  );
  assert.deepEqual(
    afterFresh.items.map((i) => i.itemId),
    baseFresh.items.map((i) => i.itemId),
    "daily_set(false) with empty v_excluded must match baseline",
  );
  assert.equal(afterActive.due, 3);
  assert.equal(afterActive.fresh, 17);
  const excludedSet = new Set([
    ...items.slice(0, 400).map((x) => x.item_id),
    items[403].item_id,
    items[404].item_id,
    items[405].item_id,
    items[406].item_id,
    ...reservedIds,
  ]);
  assert.ok(
    afterActive.items.every((i) => !excludedSet.has(i.itemId)),
    "daily_set must never return attempted, future-scheduled, suspended, actively buried, or reserved items",
  );

  // Verify optimized Stage 2 EXPLAIN (ANALYZE, BUFFERS) plan and speedup.
  const vExcluded = (
    await db.query(
      `select coalesce(array_agg(ex.item_id), '{}'::uuid[]) as arr from (
    select s.item_id from traps.item_schedule s where s.student_id = $1::uuid
    union
    select a.item_id from traps.attempts a where a.student_id = $1::uuid
    union
    select def.item_id from traps.item_deferrals def
    where def.student_id = $1::uuid and (def.suspended_at is not null or def.buried_until > $2::date)
    union
    select u.item_id from unnest($3::uuid[]) as u(item_id) where u.item_id is not null
   ) ex`,
      [activeStudent, today, reservedIds],
    )
  ).rows[0].arr;
  const vSubjectRank = (
    await db.query(
      `select coalesce(array_agg(sr.subject order by sr.acc, sr.attempts, sr.subject), '{}'::text[]) as arr from (
    select c.subject,
     coalesce(avg(case when a.correct then 1.0 else 0.0 end), 0.5) as acc,
     count(a.id) as attempts
    from traps.concepts c
    left join traps.attempts a on a.student_id = $1::uuid and a.concept_id = c.concept_id
    group by c.subject
   ) sr`,
      [activeStudent],
    )
  ).rows[0].arr;

  const optStage2Sql = `
  explain (analyze, buffers, format json)
  with bounded as (
   select t.item_id, t.concept_id, sr.subject, sr.r, t.h1, t.h2
   from unnest($2::text[]) with ordinality as sr(subject, r)
   cross join lateral (
    select p.item_id, p.concept_id,
     uuid_hash_extended(p.item_id, hashtextextended($1::text, 1)) as h1,
     uuid_hash_extended(p.item_id, hashtextextended($1::text, 2)) as h2
    from traps.concepts c
    join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
    where c.subject = sr.subject
     and not exists (select 1 from traps.student_concepts sc
      where sc.student_id = $1::uuid and sc.concept_id = c.concept_id and sc.cleared_at is null)
     and p.item_id != all($3::uuid[])
    order by h1, h2, p.item_id
    limit 20
   ) t
  ),
  ranked as (
   select b.item_id, b.concept_id,
    row_number() over (partition by b.subject order by b.h1, b.h2, b.item_id)::int * 100 + b.r::int as k2,
    b.h1, b.h2
   from bounded b
  ),
  pick as (
   select r.item_id, r.concept_id, r.k2, r.h1, r.h2
   from ranked r
   order by r.k2, r.h1, r.h2, r.item_id
   limit 20
  )
  select
   coalesce(jsonb_agg(traps.question_view(k.item_id, k.concept_id, p.body) order by k.k2, k.h1, k.h2, k.item_id), '[]'::jsonb),
   count(*)::int
  from pick k
  join traps.published p on p.item_id = k.item_id`;

  await db.exec("set plan_cache_mode = force_custom_plan");
  const optTimes = [];
  let lastPlan = null;
  for (let i = 0; i < 6; i++) {
    const plan = (
      await db.query(optStage2Sql, [activeStudent, vSubjectRank, vExcluded])
    ).rows[0]["QUERY PLAN"][0];
    lastPlan = plan;
    if (i > 0) optTimes.push(plan["Execution Time"]);
  }

  const nodes = [];
  const walk = (n) => {
    nodes.push(n);
    for (const child of n.Plans ?? []) walk(child);
  };
  walk(lastPlan.Plan);

  assert.equal(
    nodes.filter(
      (n) => n["Node Type"] === "CTE Scan" && n["CTE Name"] === "excluded",
    ).length,
    0,
    "Stage 2 must have zero CTE Scan on excluded nodes",
  );
  assert.equal(
    nodes.filter(
      (n) => n["Node Type"] === "Seq Scan" && n["Relation Name"] === "concepts",
    ).length,
    0,
    "Stage 2 must have zero Seq Scan on concepts nodes",
  );
  assert.ok(
    nodes.some(
      (n) =>
        n["Node Type"] === "Index Only Scan" &&
        n["Index Name"] === "concepts_subject_concept_idx",
    ),
    "Stage 2 must use Index Only Scan on concepts_subject_concept_idx",
  );
  assert.ok(
    nodes.some(
      (n) =>
        n["Node Type"] === "Index Only Scan" &&
        n["Index Name"] === "published_question_concept_item_idx",
    ),
    "Stage 2 must use Index Only Scan on published_question_concept_item_idx",
  );
  assert.ok(
    nodes.every(
      (n) =>
        (n["Temp Read Blocks"] ?? 0) === 0 &&
        (n["Temp Written Blocks"] ?? 0) === 0,
    ),
    "Stage 2 must not spill temporary buffers to disk",
  );
  assert.ok(
    nodes
      .filter((n) => n["Node Type"] === "WindowAgg")
      .every((n) => (n["Actual Rows"] ?? 0) <= 400),
    "Stage 2 WindowAgg must remain bounded to per-subject top-K candidates",
  );

  if (process.env.RECALL_BENCH === "1") {
    const median = (arr) =>
      [...arr].sort((a, b) => a - b)[Math.floor(arr.length / 2)];
    const baseMedian = median(baseTimes);
    const optMedian = median(optTimes);
    assert.ok(
      optMedian < baseMedian,
      `expected preloaded v_excluded Stage 2 (${optMedian.toFixed(2)}ms) to beat materialized excluded CTE (${baseMedian.toFixed(2)}ms)`,
    );
  }
});
