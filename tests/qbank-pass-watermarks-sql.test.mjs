import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";

const DENIED = { code: "42501" };
const INVALID = { code: "22023" };

const CONCEPTS = [
  {
    conceptId: "PHR-wm-1",
    subject: "Pharmacology",
    title: "Pharmacology Watermark 1",
    aliases: [],
  },
  {
    conceptId: "PHR-wm-2",
    subject: "Pharmacology",
    title: "Pharmacology Watermark 2",
    aliases: [],
  },
  {
    conceptId: "PAT-wm-1",
    subject: "Pathology",
    title: "Pathology Watermark 1",
    aliases: [],
  },
  {
    conceptId: "ANA-wm-1",
    subject: "Anatomy",
    title: "Anatomy Watermark 1",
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
    stem: `A 38-year-old patient presents with ${itemId}. What is the most appropriate next step?`,
    options: [0, 1, 2, 3].map((i) => ({
      text: `Option ${i} for ${itemId}`,
      rationale: `Rationale ${i}`,
    })),
    answerIndex: 1,
    anchors: [],
  },
});

// 4 Pharmacology (2 per concept), 3 Pathology, 2 Anatomy = 9 questions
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
  mkQ("PHR-wm-1-q1", "PHR-wm-1"),
  mkQ("PHR-wm-1-q2", "PHR-wm-1"),
  mkQ("PHR-wm-2-q1", "PHR-wm-2"),
  mkQ("PHR-wm-2-q2", "PHR-wm-2"),
  mkQ("PAT-wm-1-q1", "PAT-wm-1"),
  mkQ("PAT-wm-1-q2", "PAT-wm-1"),
  mkQ("PAT-wm-1-q3", "PAT-wm-1"),
  mkQ("ANA-wm-1-q1", "ANA-wm-1"),
  mkQ("ANA-wm-1-q2", "ANA-wm-1"),
];

test("non-destructive QBank and subject pass watermarks SQL", async (t) => {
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
  const student = await newId("student");

  await as(agent, "recall_agent", "select traps.upsert_concepts($1::jsonb)", [
    JSON.stringify(CONCEPTS),
  ]);
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    ["watermark-fixture", JSON.stringify(ENTRIES)],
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

  const questions = (
    await db.query(`
      select p.item_id, p.version_id, p.concept_id, c.subject
      from traps.published p
      join traps.concepts c on c.concept_id = p.concept_id
      where p.kind = 'question'
      order by c.subject, p.concept_id, p.item_id
    `)
  ).rows;
  const bySubject = (subj) => questions.filter((q) => q.subject === subj);
  const phr = bySubject("Pharmacology");
  const pat = bySubject("Pathology");
  const ana = bySubject("Anatomy");
  assert.equal(phr.length, 4);
  assert.equal(pat.length, 3);
  assert.equal(ana.length, 2);

  const answer = (who, q, chosen, confidence = "sure", mode = "practice") =>
    call(who, "traps.answer($1::uuid, $2::uuid, $3::int[], $4, $5, $6::uuid)", [
      q.item_id,
      q.version_id,
      [chosen],
      confidence,
      mode,
      crypto.randomUUID(),
    ]);

  await t.test("1. Access control & input validation", async () => {
    await assert.rejects(
      call(rev1, "traps.reset_qbank_progress(null, true)"),
      DENIED,
    );
    await assert.rejects(
      call(student, "traps.reset_qbank_progress($1::text[], true)", [[""]]),
      INVALID,
    );
    await assert.rejects(
      as(student, "recall_web", "select * from traps.qbank_resets"),
      /permission denied/,
    );
  });

  await t.test(
    "2. Single-subject reset restores unseen counts without deleting attempts or affecting other subjects",
    async () => {
      // Complete all Pharmacology questions (2 right, 1 wrong, 1 guessed right) and 2 Pathology questions (1 right, 1 wrong).
      await answer(student, phr[0], 1, "sure");
      await answer(student, phr[1], 0, "sure"); // wrong
      await answer(student, phr[2], 1, "guess"); // guessed right
      await answer(student, phr[3], 1, "unsure");
      await answer(student, pat[0], 1, "sure");
      await answer(student, pat[1], 0, "sure"); // wrong

      const attemptsBefore = (
        await db.query(
          "select count(*)::int as n from traps.attempts where student_id = $1",
          [student],
        )
      ).rows[0].n;
      assert.equal(attemptsBefore, 6);

      const phrCountsBefore = await call(
        student,
        "traps.bank_pool_source_counts($1::text[], null, $2)",
        [["Pharmacology"], "any"],
      );
      assert.equal(phrCountsBefore.unseen, 0);
      assert.equal(phrCountsBefore.wrong, 1);
      assert.equal(phrCountsBefore.guessed_right, 1);

      // Reset Pharmacology only, keeping spaced-repetition schedules.
      const res = await call(
        student,
        "traps.reset_qbank_progress($1::text[], $2)",
        [["Pharmacology"], true],
      );
      assert.equal(res.scope, "subjects");
      assert.deepEqual(res.subjects, ["Pharmacology"]);
      assert.equal(res.keptSchedules, true);
      assert.equal(res.schedulesCleared, 0);

      // Raw attempt rows must remain immutable.
      const attemptsAfter = (
        await db.query(
          "select count(*)::int as n from traps.attempts where student_id = $1",
          [student],
        )
      ).rows[0].n;
      assert.equal(attemptsAfter, attemptsBefore);

      // Pharmacology unseen count resets to 4; wrong/guessed_right reset to 0; due_week kept.
      const phrCountsAfter = await call(
        student,
        "traps.bank_pool_source_counts($1::text[], null, $2)",
        [["Pharmacology"], "any"],
      );
      assert.equal(phrCountsAfter.unseen, 4);
      assert.equal(phrCountsAfter.wrong, 0);
      assert.equal(phrCountsAfter.guessed_right, 0);
      assert.equal(phrCountsAfter.due_week, 4);

      // Legacy fallback bank_source_counts also reflects the reset.
      const phrLegacy = await call(
        student,
        "traps.bank_source_counts($1::text[])",
        [["Pharmacology"]],
      );
      assert.equal(phrLegacy.unseen, 4);
      assert.equal(phrLegacy.wrong, 0);

      // Pathology remains untouched.
      const patCountsAfter = await call(
        student,
        "traps.bank_pool_source_counts($1::text[], null, $2)",
        [["Pathology"], "any"],
      );
      assert.equal(patCountsAfter.unseen, 1);
      assert.equal(patCountsAfter.wrong, 1);

      // bank_subjects and bank_concepts reflect the reset for Pharmacology only.
      const subjects = await call(student, "traps.bank_subjects()");
      const phrRow = subjects.find((s) => s.subject === "Pharmacology");
      const patRow = subjects.find((s) => s.subject === "Pathology");
      assert.equal(phrRow.answered, 0);
      assert.equal(phrRow.correct, 0);
      assert.equal(phrRow.wrong, 0);
      assert.equal(patRow.answered, 2);
      assert.equal(patRow.wrong, 1);

      const phrConcepts = await call(student, "traps.bank_concepts($1)", [
        "Pharmacology",
      ]);
      for (const c of phrConcepts) {
        assert.equal(c.answered, 0);
      }
    },
  );

  await t.test(
    "3. Answering after reset marks question seen and updates wrong / guessed_right flags normally",
    async () => {
      await answer(student, phr[0], 0, "sure"); // wrong in pass 2
      await answer(student, phr[1], 1, "guess"); // guessed right in pass 2

      const phrCounts = await call(
        student,
        "traps.bank_pool_source_counts($1::text[], null, $2)",
        [["Pharmacology"], "any"],
      );
      assert.equal(phrCounts.unseen, 2);
      assert.equal(phrCounts.wrong, 1);
      assert.equal(phrCounts.guessed_right, 1);

      const subjects = await call(student, "traps.bank_subjects()");
      const phrRow = subjects.find((s) => s.subject === "Pharmacology");
      assert.equal(phrRow.answered, 2);
      assert.equal(phrRow.correct, 1);
      assert.equal(phrRow.wrong, 1);
    },
  );

  await t.test(
    "4. Clearing schedules (keep_schedules = false) clears only the reset scope",
    async () => {
      const res = await call(
        student,
        "traps.reset_qbank_progress($1::text[], $2)",
        [["Pharmacology"], false],
      );
      assert.equal(res.keptSchedules, false);
      assert.equal(res.schedulesCleared, 4);

      const phrSched = (
        await db.query(
          `select count(*)::int as n from traps.item_schedule s
         join traps.concepts c on c.concept_id = s.concept_id
         where s.student_id = $1 and c.subject = 'Pharmacology'`,
          [student],
        )
      ).rows[0].n;
      const patSched = (
        await db.query(
          `select count(*)::int as n from traps.item_schedule s
         join traps.concepts c on c.concept_id = s.concept_id
         where s.student_id = $1 and c.subject = 'Pathology'`,
          [student],
        )
      ).rows[0].n;
      assert.equal(phrSched, 0);
      assert.equal(patSched, 2);
    },
  );

  await t.test(
    "5. Full-bank reset preserves saved_items, gt_logs, entries, diagnostics (and holds), question_issues, student_concepts, prefs",
    async () => {
      // Seed non-QBank records for the student.
      await call(student, "traps.toggle_saved_item($1::uuid)", [
        pat[0].item_id,
      ]);
      const gtId = await call(
        student,
        "traps.log_gt($1, $2, $3::date, null, 200, 5, $4::uuid)",
        ["Marrow", "GT 1", "2026-12-10", crypto.randomUUID()],
      );
      await call(
        student,
        "traps.add_entry($1::uuid, $2, null, $3, false, $4::uuid)",
        [gtId, "PAT-wm-1", "14", crypto.randomUUID()],
      );
      await call(student, "traps.set_prefs($1, $2, $3, $4, $5, $6)", [
        "inicet",
        true,
        "08:00",
        "Asia/Kolkata",
        true,
        "email",
      ]);
      await call(
        student,
        "traps.report_question_issue($1::uuid, $2::uuid, $3, $4)",
        [pat[0].item_id, pat[0].version_id, "wording", "Minor typo"],
      );
      // Open diagnostic holding Anatomy[0]
      await db.query(
        `insert into traps.diagnostics (student_id, kind, item_ids, version_ids, started_at)
       values ($1, 'baseline', $2::uuid[], $3::uuid[], clock_timestamp())`,
        [student, [ana[0].item_id], [ana[0].version_id]],
      );
      await answer(student, ana[1], 1, "sure");

      // Perform full QBank reset keeping schedules.
      const res = await call(student, "traps.reset_qbank_progress(null, true)");
      assert.equal(res.scope, "all");
      assert.deepEqual(res.subjects, []);

      // All unheld questions (9 total - 1 held = 8) are unseen; Anatomy[0] remains held.
      const allCounts = await call(
        student,
        "traps.bank_pool_source_counts(null, null, $1)",
        ["any"],
      );
      assert.equal(allCounts.all, 8);
      assert.equal(allCounts.unseen, 8);
      assert.equal(allCounts.wrong, 0);
      assert.equal(allCounts.saved, 1);

      const heldRows = (
        await db.query(
          "select item_id from traps.bank_pool_flags($1, null, null, $2) where held",
          [student, "any"],
        )
      ).rows;
      assert.equal(heldRows.length, 1);
      assert.equal(heldRows[0].item_id, ana[0].item_id);

      // Non-QBank tables remain intact.
      for (const [table, expected] of [
        ["traps.saved_items", 1],
        ["traps.gt_logs", 1],
        ["traps.entries", 1],
        ["traps.diagnostics", 1],
        ["traps.question_issues", 1],
        ["traps.student_concepts", 1],
        ["traps.prefs", 1],
      ]) {
        const n = (
          await db.query(
            `select count(*)::int as n from ${table} where student_id = $1`,
            [student],
          )
        ).rows[0].n;
        assert.equal(
          n,
          expected,
          `${table} must stay intact after full QBank reset`,
        );
      }
    },
  );

  await t.test("6. delete_my_data clears traps.qbank_resets", async () => {
    const before = (
      await db.query(
        "select count(*)::int as n from traps.qbank_resets where student_id = $1",
        [student],
      )
    ).rows[0].n;
    assert.ok(before >= 1);
    await call(student, "traps.delete_my_data()");
    const after = (
      await db.query(
        "select count(*)::int as n from traps.qbank_resets where student_id = $1",
        [student],
      )
    ).rows[0].n;
    assert.equal(after, 0);
  });
});
