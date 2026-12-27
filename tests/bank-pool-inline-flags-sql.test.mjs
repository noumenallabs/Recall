import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";

const SUBJECTS = [
  "Anatomy",
  "Physiology",
  "Biochemistry",
  "Pathology",
  "Pharmacology",
  "Microbiology",
  "Forensic Medicine",
  "Community Medicine",
  "ENT",
  "Ophthalmology",
  "Medicine",
  "Surgery",
  "Obstetrics & Gynecology",
  "Pediatrics",
  "Orthopedics",
  "Psychiatry",
  "Dermatology",
  "Anesthesia",
  "Radiology",
];

async function initDb() {
  const db = new PGlite();
  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  for (const file of (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, "utf8"));
  }
  return db;
}

const as = (db, who, role, sql, args = []) =>
  db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: who }),
    ]);
    return tx.query(sql, args);
  });

const call = async (db, who, expr, args = [], role = "recall_web") =>
  (await as(db, who, role, `select ${expr} as r`, args)).rows[0].r;

async function newMember(db, role) {
  const id = crypto.randomUUID();
  await db.query(
    "insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())",
    [id, role],
  );
  return id;
}

async function seedQuestions(db, specs) {
  // specs: [{conceptId, subject, count}]
  const concepts = specs.map((s) => ({
    conceptId: s.conceptId,
    subject: s.subject,
    title: `Concept ${s.conceptId}`,
  }));
  await db.query(
    `insert into traps.concepts (concept_id, subject, title, aliases)
     select x->>'conceptId', x->>'subject', x->>'title', '{}'::text[]
     from jsonb_array_elements($1::jsonb) x
     on conflict (concept_id) do nothing`,
    [JSON.stringify(concepts)],
  );

  const items = [];
  for (const s of specs) {
    for (let i = 0; i < s.count; i++) {
      const itemId = crypto.randomUUID();
      const versionId = crypto.randomUUID();
      items.push({
        itemId,
        versionId,
        conceptId: s.conceptId,
        subject: s.subject,
        body: JSON.stringify({
          itemId: `${s.conceptId}-q${i + 1}`,
          conceptId: s.conceptId,
          title: `Q ${s.conceptId} #${i + 1}`,
          stem: `Clinical vignette for ${s.conceptId} #${i + 1}.`,
          options: [
            { text: "Opt A", rationale: "R0" },
            { text: "Opt B", rationale: "R1" },
            { text: "Opt C", rationale: "R2" },
            { text: "Opt D", rationale: "R3" },
          ],
          answerIndex: 1,
          anchors: [],
        }),
      });
    }
  }

  await db.query(
    `insert into gate.items (id, kind, tier, purpose)
     select u.item_id, 'question', 'C', 'normal'
     from unnest($1::uuid[]) u(item_id)`,
    [items.map((x) => x.itemId)],
  );
  await db.query(
    `insert into gate.versions (id, item_id, body, body_hash)
     select u.version_id, u.item_id, u.body::jsonb, ''
     from unnest($1::uuid[], $2::uuid[], $3::text[]) u(version_id, item_id, body)`,
    [
      items.map((x) => x.versionId),
      items.map((x) => x.itemId),
      items.map((x) => x.body),
    ],
  );
  await db.query(
    `insert into traps.published (item_id, version_id, kind, concept_id, body)
     select u.item_id, u.version_id, 'question', u.concept_id, u.body::jsonb
     from unnest($1::uuid[], $2::uuid[], $3::text[], $4::text[]) u(item_id, version_id, concept_id, body)`,
    [
      items.map((x) => x.itemId),
      items.map((x) => x.versionId),
      items.map((x) => x.conceptId),
      items.map((x) => x.body),
    ],
  );

  return items;
}

test("inline single-pass attempt flags match blind_spot_items and custom blocks balance across subjects", async (t) => {
  const db = await initDb();
  t.after(() => db.close());

  const student = await newMember(db, "student");

  // Seed 4 subjects with skewed counts: Anatomy(2), Pathology(2), Pharmacology(20), Medicine(20) = 44 questions
  const items = await seedQuestions(db, [
    { conceptId: "ANA-reg-1", subject: "Anatomy", count: 2 },
    { conceptId: "PAT-reg-1", subject: "Pathology", count: 2 },
    { conceptId: "PHR-reg-1", subject: "Pharmacology", count: 20 },
    { conceptId: "MED-reg-1", subject: "Medicine", count: 20 },
  ]);

  const phr = items.filter((x) => x.subject === "Pharmacology");
  const med = items.filter((x) => x.subject === "Medicine");
  const ana = items.filter((x) => x.subject === "Anatomy");

  const addAttempt = (q, correct, confidence, isoTime) =>
    db.query(
      `insert into traps.attempts (student_id, concept_id, item_id, chosen, correct, confidence, mode, created_at)
       values ($1, $2, $3, $4, $5, $6, 'practice', $7::timestamptz)`,
      [
        student,
        q.conceptId,
        q.itemId,
        correct ? 1 : 0,
        correct,
        confidence,
        isoTime,
      ],
    );

  await t.test(
    "1. is_confident_miss matches traps.blind_spot_items across multi-attempt histories, cleared blind spots, and pass resets",
    async () => {
      // phr[0]: never attempted -> false
      // phr[1]: wrong + unsure -> false
      await addAttempt(phr[1], false, "unsure", "2026-12-01T10:00:00Z");
      // phr[2]: wrong + sure -> true
      await addAttempt(phr[2], false, "sure", "2026-12-01T10:01:00Z");
      // phr[3]: wrong + sure, then wrong + unsure -> true
      await addAttempt(phr[3], false, "sure", "2026-12-01T10:02:00Z");
      await addAttempt(phr[3], false, "unsure", "2026-12-01T10:03:00Z");
      // phr[4]: wrong + sure, then correct + sure -> false (cleared)
      await addAttempt(phr[4], false, "sure", "2026-12-01T10:04:00Z");
      await addAttempt(phr[4], true, "sure", "2026-12-01T10:05:00Z");
      // phr[5]: wrong + sure, then correct + guess, then wrong + unsure -> false (stays cleared)
      await addAttempt(phr[5], false, "sure", "2026-12-01T10:06:00Z");
      await addAttempt(phr[5], true, "guess", "2026-12-01T10:07:00Z");
      await addAttempt(phr[5], false, "unsure", "2026-12-01T10:08:00Z");
      // phr[6]: wrong + sure, then correct + sure, then wrong + sure -> true (re-opened)
      await addAttempt(phr[6], false, "sure", "2026-12-01T10:09:00Z");
      await addAttempt(phr[6], true, "sure", "2026-12-01T10:10:00Z");
      await addAttempt(phr[6], false, "sure", "2026-12-01T10:11:00Z");
      // phr[7]: correct + sure and wrong + sure at identical timestamp -> false (strict > comparison)
      await addAttempt(phr[7], true, "sure", "2026-12-01T10:12:00Z");
      await addAttempt(phr[7], false, "sure", "2026-12-01T10:12:00Z");
      // med[0]: wrong + sure before subject reset -> stays confident_miss after reset!
      await addAttempt(med[0], false, "sure", "2026-12-01T10:13:00Z");
      // med[1]: wrong + sure before reset, then correct after reset -> cleared
      await addAttempt(med[1], false, "sure", "2026-12-01T10:14:00Z");

      // Verify exact set equality before pass reset
      const checkParity = async (label) => {
        const fromFlags = (
          await db.query(
            `select item_id from traps.bank_pool_flags($1, null, null, 'any') where is_confident_miss order by item_id`,
            [student],
          )
        ).rows.map((r) => r.item_id);
        const fromBlind = (
          await db.query(
            `select item_id from traps.blind_spot_items($1) order by item_id`,
            [student],
          )
        ).rows.map((r) => r.item_id);
        assert.deepEqual(
          fromFlags,
          fromBlind,
          `is_confident_miss must match blind_spot_items (${label})`,
        );
        return fromFlags;
      };

      const beforeReset = await checkParity("before pass reset");
      assert.deepEqual(
        new Set(beforeReset),
        new Set([
          phr[2].itemId,
          phr[3].itemId,
          phr[6].itemId,
          med[0].itemId,
          med[1].itemId,
        ]),
      );

      // Subject pass reset for Medicine at 2026-12-02T00:00:00Z
      await db.query(
        `insert into traps.qbank_resets (student_id, subject, reset_at) values ($1, 'Medicine', '2026-12-02T00:00:00Z')`,
        [student],
      );
      // Answer med[1] correctly after reset; leave med[0] unattempted in new pass
      await addAttempt(med[1], true, "sure", "2026-12-02T01:00:00Z");
      // Answer med[2] wrong + unsure after reset
      await addAttempt(med[2], false, "unsure", "2026-12-02T01:05:00Z");

      const afterReset = await checkParity("after Medicine pass reset");
      assert.deepEqual(
        new Set(afterReset),
        new Set([phr[2].itemId, phr[3].itemId, phr[6].itemId, med[0].itemId]),
      );

      // med[0] must be unseen & not wrong in current pass, yet still is_confident_miss (all-time)
      const med0Flags = (
        await db.query(
          `select is_unseen, is_wrong, is_guessed_right, is_confident_miss
         from traps.bank_pool_flags($1, array['Medicine'], null, 'any')
         where item_id = $2`,
          [student, med[0].itemId],
        )
      ).rows[0];
      assert.deepEqual(med0Flags, {
        is_unseen: true,
        is_wrong: false,
        is_guessed_right: false,
        is_confident_miss: true,
      });

      // Source counts for Medicine reflect reset for unseen/wrong while preserving confident_miss
      const medCounts = await call(
        db,
        student,
        "traps.bank_pool_source_counts(array['Medicine'], null, 'any')",
      );
      assert.equal(medCounts.all, 20);
      assert.equal(medCounts.unseen, 18); // med[1] and med[2] attempted post-reset
      assert.equal(medCounts.wrong, 1); // only med[2]
      assert.equal(medCounts.confident_miss, 1); // med[0] all-time
    },
  );

  await t.test(
    "2. Custom blocks respect subject balancing, sparse-subject fallback, diagnostic holds, and v_requested_count",
    async () => {
      // Open diagnostic holding ana[0]
      await db.query(
        `insert into traps.diagnostics (student_id, kind, item_ids, version_ids, started_at)
       values ($1, 'baseline', $2::uuid[], $3::uuid[], clock_timestamp())`,
        [student, [ana[0].itemId], [ana[0].versionId]],
      );

      // Request 20 questions across all 4 subjects: Anatomy has only 1 unheld, Pathology has 2, Pharmacology 20, Medicine 20.
      // Sparse-subject fallback must still fill all 20 requested items and exclude ana[0].
      const blockAll = await call(
        db,
        student,
        "traps.start_mock($1, $2::jsonb)",
        [
          "neet-pg",
          JSON.stringify({
            subjects: null,
            sources: ["all"],
            difficulty: "any",
            count: 20,
            durationMinutes: 20,
          }),
        ],
      );
      assert.equal(blockAll.totalItems, 20);
      assert.equal(blockAll.items.length, 20);
      assert.ok(
        blockAll.items.every((it) => it.itemId !== ana[0].itemId),
        "held diagnostic item must be excluded",
      );
      const bySubjAll = new Map();
      for (const it of blockAll.items)
        bySubjAll.set(it.subject, (bySubjAll.get(it.subject) ?? 0) + 1);
      assert.equal(bySubjAll.get("Anatomy"), 1);
      assert.equal(bySubjAll.get("Pathology"), 2);
      assert.ok(
        Math.abs(
          (bySubjAll.get("Pharmacology") ?? 0) -
            (bySubjAll.get("Medicine") ?? 0),
        ) <= 1,
      );
      await call(db, student, "traps.submit_mock($1::uuid)", [
        blockAll.sessionId,
      ]);

      // Balanced 12-question block across Pharmacology & Medicine (20 each) must pick exactly 6 + 6
      const blockTwo = await call(
        db,
        student,
        "traps.start_mock($1, $2::jsonb)",
        [
          "neet-pg",
          JSON.stringify({
            subjects: ["Pharmacology", "Medicine"],
            sources: ["all"],
            difficulty: "any",
            count: 12,
            durationMinutes: 15,
          }),
        ],
      );
      assert.equal(blockTwo.totalItems, 12);
      const phrCount = blockTwo.items.filter(
        (it) => it.subject === "Pharmacology",
      ).length;
      const medCount = blockTwo.items.filter(
        (it) => it.subject === "Medicine",
      ).length;
      assert.equal(phrCount, 6);
      assert.equal(medCount, 6);
      await call(db, student, "traps.submit_mock($1::uuid)", [
        blockTwo.sessionId,
      ]);

      // Filtered custom block (sources=['confident_miss']) returns all-time confident misses (4 items across 2 subjects)
      const blockConf = await call(
        db,
        student,
        "traps.start_mock($1, $2::jsonb)",
        [
          "neet-pg",
          JSON.stringify({
            subjects: null,
            sources: ["confident_miss"],
            difficulty: "any",
            count: 10,
            durationMinutes: 10,
          }),
        ],
      );
      assert.equal(blockConf.totalItems, 4);
      await call(db, student, "traps.submit_mock($1::uuid)", [
        blockConf.sessionId,
      ]);
    },
  );
});

test("EXPLAIN plans on 1,000-question, 125-concept, 400-attempt dataset eliminate blind_spot_items, unused attempts scans, and full-bank sorts", async (t) => {
  const db = await initDb();
  t.after(() => db.close());

  const student = await newMember(db, "student");
  const otherStudent = await newMember(db, "student");

  // Verify covering index exists
  const idx = (
    await db.query(
      `select indexdef from pg_indexes where schemaname = 'traps' and tablename = 'attempts' and indexname = 'attempts_student_item_flags_idx'`,
    )
  ).rows;
  assert.equal(idx.length, 1, "attempts_student_item_flags_idx must exist");
  assert.match(
    idx[0].indexdef,
    /include\s*\(\s*concept_id\s*,\s*correct\s*,\s*confidence\s*\)/i,
  );

  // Seed 125 concepts across 19 subjects, 8 questions per concept = 1,000 questions
  const specs = Array.from({ length: 125 }, (_, i) => ({
    conceptId: `BEN-p-${String(i + 1).padStart(3, "0")}`,
    subject: SUBJECTS[i % SUBJECTS.length],
    count: 8,
  }));
  const items = await seedQuestions(db, specs);
  assert.equal(items.length, 1000);

  // 400 attempts for target student + 2,000 attempts for another student so index selectivity is realistic
  const insertAttempts = async (who, count) => {
    const cIds = [];
    const iIds = [];
    const chosen = [];
    const correct = [];
    const conf = [];
    const ats = [];
    const baseMs = Date.parse("2026-12-01T00:00:00Z");
    for (let i = 0; i < count; i++) {
      const q = items[i % 300];
      cIds.push(q.conceptId);
      iIds.push(q.itemId);
      const m = i % 4;
      chosen.push(m < 2 ? 0 : 1);
      correct.push(m >= 2);
      conf.push(
        m === 0 ? "sure" : m === 1 ? "unsure" : m === 2 ? "guess" : "sure",
      );
      ats.push(new Date(baseMs + i * 60_000).toISOString());
    }
    await db.query(
      `insert into traps.attempts (student_id, concept_id, item_id, chosen, correct, confidence, mode, created_at)
       select $1::uuid, u.c, u.i, u.ch, u.co, u.cf, 'practice', u.at
       from unnest($2::text[], $3::uuid[], $4::int[], $5::boolean[], $6::text[], $7::timestamptz[]) u(c, i, ch, co, cf, at)`,
      [who, cIds, iIds, chosen, correct, conf, ats],
    );
  };
  await insertAttempts(student, 400);
  await insertAttempts(otherStudent, 2000);
  await db.exec("vacuum analyze");

  const explainText = async (sql, args = []) =>
    (await db.query(`explain (analyze, buffers) ${sql}`, args)).rows
      .map((r) => r["QUERY PLAN"])
      .join("\n");

  // 1. Unfiltered bank_pool (used by bank_page(sources=['all'])) eliminates blind_spot_items AND attempts completely
  const bankPoolPlan = await explainText(
    `select bp.item_id
     from traps.bank_pool($1::uuid, null, null, array['all'], 'any') bp
     order by uuid_hash_extended(bp.item_id, 1), uuid_hash_extended(bp.item_id, 2), bp.item_id
     limit 10`,
    [student],
  );
  assert.doesNotMatch(
    bankPoolPlan,
    /blind_spot_items/i,
    "bank_pool(all) must not call blind_spot_items",
  );
  assert.doesNotMatch(
    bankPoolPlan,
    /\battempts\b/i,
    "bank_pool(all) must eliminate traps.attempts join",
  );

  // 2. bank_pool_source_counts scans attempts once via attempts_student_item_flags_idx (no blind_spot_items)
  const sourceCountsPlan = await explainText(
    `select
       count(*) filter (where f.is_unseen)::int,
       count(*) filter (where f.is_wrong)::int,
       count(*) filter (where f.is_guessed_right)::int,
       count(*) filter (where f.is_confident_miss)::int,
       count(*) filter (where f.is_due_week)::int,
       count(*) filter (where f.is_saved)::int,
       count(*)::int
     from traps.bank_pool_flags($1::uuid, null, null, 'any') f
     where not f.held`,
    [student],
  );
  assert.doesNotMatch(
    sourceCountsPlan,
    /blind_spot_items/i,
    "bank_pool_source_counts must not call blind_spot_items",
  );
  assert.match(
    sourceCountsPlan,
    /attempts_student_item_flags_idx/i,
    "bank_pool_source_counts should use covering attempts index",
  );

  // 3. start_mock custom block (count=50, sources=['all']) plan check + functional check
  const scopeSubjects = (
    await db.query(
      "select array_agg(distinct c.subject order by c.subject) as s from traps.concepts c",
    )
  ).rows[0].s;
  const customMockPlan = await explainText(
    `with subjects as (
       select unnest($1::text[]) as subject
     ),
     bounded as (
       select t.item_id, s.subject, t.h1, t.h2
       from subjects s
       cross join lateral (
         select p.item_id,
           uuid_hash_extended(p.item_id, 1) as h1,
           uuid_hash_extended(p.item_id, 2) as h2
         from traps.concepts c
         join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
         where c.subject = s.subject
           and not (p.item_id = any($2::uuid[]))
         order by h1, h2, p.item_id
         limit 3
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
       limit 50
     )
     select array_agg(k.item_id order by k.round, k.h1, k.h2, k.item_id),
            array_agg(p.version_id order by k.round, k.h1, k.h2, k.item_id)
     from pick k
     join traps.published p on p.item_id = k.item_id and p.kind = 'question'`,
    [scopeSubjects, []],
  );
  assert.doesNotMatch(customMockPlan, /blind_spot_items/i);
  assert.doesNotMatch(customMockPlan, /\battempts\b/i);
  const conceptScans = customMockPlan.match(/Seq Scan on concepts/gi) ?? [];
  assert.equal(
    conceptScans.length,
    1,
    "custom mock must not duplicate Seq Scan on concepts",
  );
  assert.doesNotMatch(
    customMockPlan,
    /rows=1000\b.*WindowAgg|WindowAgg.*rows=1000/i,
  );

  // Verify the RPCs themselves succeed cleanly on the 1,000-question dataset
  const session = await call(db, student, "traps.start_mock($1, $2::jsonb)", [
    "neet-pg",
    JSON.stringify({
      subjects: null,
      sources: ["all"],
      difficulty: "any",
      count: 50,
      durationMinutes: 50,
    }),
  ]);
  assert.equal(session.totalItems, 50);

  const page = await call(
    db,
    student,
    "traps.bank_page(null, null, array['all'], 'any', $1, null, null, 10)",
    ["0123456789abcdef0123456789abcdef"],
  );
  assert.equal(page.items.length, 10);
  assert.equal(page.remainingFromPosition, 1000);

  const counts = await call(
    db,
    student,
    "traps.bank_pool_source_counts(null, null, 'any')",
  );
  assert.equal(counts.all, 1000);
  assert.equal(counts.unseen, 700);
});
