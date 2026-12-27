import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  classifyReviewAnswerChange,
  formatOptionLetters,
  formatSignedMarks,
  isChangedReviewItem,
  mockSwitchTakeaway,
  progressSwitchTakeaway,
  trackAnswerSelection,
} from "../lib/answer-changes.mjs";
import { createMockAnswerFlusher } from "../lib/mock-answer-flusher.mjs";

const INVALID = { code: "22023" };

test("trackAnswerSelection records first pick, counts distinct switches, and ignores clear+repick same option", () => {
  // Single-select: pick A -> initial=[0], count=0
  let s = trackAnswerSelection(
    { selectedIndices: [], initialSelectedIndices: null, changeCount: 0 },
    [0],
  );
  assert.deepEqual(s, {
    selectedIndices: [0],
    initialSelectedIndices: [0],
    lastNonEmptySelectedIndices: [0],
    changeCount: 0,
  });

  // Clear selection -> initial stays [0], count stays 0
  s = trackAnswerSelection(s, []);
  assert.deepEqual(s, {
    selectedIndices: [],
    initialSelectedIndices: [0],
    lastNonEmptySelectedIndices: [0],
    changeCount: 0,
  });

  // Re-pick A after clearing -> not counted as a change
  s = trackAnswerSelection(s, [0]);
  assert.deepEqual(s, {
    selectedIndices: [0],
    initialSelectedIndices: [0],
    lastNonEmptySelectedIndices: [0],
    changeCount: 0,
  });

  // Switch to B -> count becomes 1, initial remains [0]
  s = trackAnswerSelection(s, [1]);
  assert.deepEqual(s, {
    selectedIndices: [1],
    initialSelectedIndices: [0],
    lastNonEmptySelectedIndices: [1],
    changeCount: 1,
  });

  // Clear and pick C -> differs from lastNonEmpty [1], so count becomes 2
  s = trackAnswerSelection(s, []);
  s = trackAnswerSelection(s, [2]);
  assert.deepEqual(s, {
    selectedIndices: [2],
    initialSelectedIndices: [0],
    lastNonEmptySelectedIndices: [2],
    changeCount: 2,
  });

  // Multi-select: pick A -> add C -> remove A (leaving C)
  let m = trackAnswerSelection(
    { selectedIndices: [], initialSelectedIndices: null, changeCount: 0 },
    [0],
  );
  assert.deepEqual(m.initialSelectedIndices, [0]);
  assert.equal(m.changeCount, 0);
  m = trackAnswerSelection(m, [2, 0]);
  assert.deepEqual(m.selectedIndices, [0, 2]);
  assert.deepEqual(m.initialSelectedIndices, [0]);
  assert.equal(m.changeCount, 1);
  m = trackAnswerSelection(m, [2]);
  assert.deepEqual(m.selectedIndices, [2]);
  assert.deepEqual(m.initialSelectedIndices, [0]);
  assert.equal(m.changeCount, 2);
});

test("formatting and review classification helpers handle single/multi-select and mark takeaways", () => {
  assert.equal(formatOptionLetters([1]), "B");
  assert.equal(formatOptionLetters([2, 0]), "A+C");
  assert.equal(formatOptionLetters([]), "–");

  assert.equal(formatSignedMarks(-20), "−20");
  assert.equal(formatSignedMarks(15), "+15");
  assert.equal(formatSignedMarks(-1.33), "−1.33");
  assert.equal(formatSignedMarks(0), "0");

  assert.equal(
    classifyReviewAnswerChange({
      selectedIndices: [2],
      initialSelectedIndices: [1],
      answerIndices: [1],
    }),
    "right_to_wrong",
  );
  assert.equal(
    classifyReviewAnswerChange({
      selectedIndices: [1],
      initialSelectedIndices: [0],
      answerIndices: [1],
    }),
    "wrong_to_right",
  );
  assert.equal(
    classifyReviewAnswerChange({
      selectedIndices: [2],
      initialSelectedIndices: [0],
      answerIndices: [1],
    }),
    "wrong_to_wrong",
  );
  assert.equal(
    classifyReviewAnswerChange({
      selectedIndices: [1],
      initialSelectedIndices: [1],
      answerIndices: [1],
    }),
    null,
  );
  assert.equal(
    isChangedReviewItem({ selectedIndices: [1], initialSelectedIndices: [1] }),
    false,
  );
  assert.equal(
    isChangedReviewItem({ selectedIndices: [2], initialSelectedIndices: [1] }),
    true,
  );

  assert.match(
    mockSwitchTakeaway({ totalChanged: 0, netMarks: 0 }),
    /kept your first pick/i,
  );
  assert.match(
    mockSwitchTakeaway({ totalChanged: 14, netMarks: -20 }),
    /saved 20 marks/,
  );
  assert.match(
    mockSwitchTakeaway({ totalChanged: 3, netMarks: 15 }),
    /gained 15 marks/,
  );
  assert.match(
    progressSwitchTakeaway({
      mocksTracked: 2,
      totalChanged: 10,
      netMarks: -15,
    }),
    /cost 15 marks/,
  );
  assert.match(
    progressSwitchTakeaway({ mocksTracked: 1, totalChanged: 4, netMarks: 10 }),
    /gained 10 marks/,
  );
});

test("mock-answer-flusher preserves initialSelectedIndices and monotonic changeCount across rapid coalescing", async () => {
  const calls = [];
  const flusher = createMockAnswerFlusher({
    debounceMs: 500,
    setTimer: () => 1,
    clearTimer: () => {},
    saveBatch: async (answers) => {
      calls.push(answers);
      return { ok: true };
    },
  });

  flusher.markDirty({
    itemIndex: 0,
    selectedIndices: [1],
    initialSelectedIndices: [1],
    changeCount: 0,
    confidence: "sure",
    marked: false,
    visited: true,
  });
  // Second rapid edit changes selection to [2] with changeCount 1
  flusher.markDirty({
    itemIndex: 0,
    selectedIndices: [2],
    initialSelectedIndices: [1],
    changeCount: 1,
    confidence: "unsure",
    marked: false,
    visited: true,
  });
  // A subsequent update missing initialSelectedIndices / lower changeCount must not wipe them
  flusher.markDirty({
    itemIndex: 0,
    selectedIndices: [2],
    confidence: "unsure",
    marked: true,
    visited: true,
  });

  await flusher.flushNow();
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], [
    {
      itemIndex: 0,
      selectedIndices: [2],
      initialSelectedIndices: [1],
      changeCount: 1,
      confidence: "unsure",
      marked: true,
      visited: true,
    },
  ]);
});

async function createPgliteWithMigrations() {
  const db = new PGlite();
  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  for (const file of (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, "utf8"));
  }
  return db;
}

test("SQL answer-change analytics: persist, reload, grade NEET-PG & INI-CET, review, and aggregate progress while excluding legacy mocks", async (t) => {
  const db = await createPgliteWithMigrations();
  t.after(async () => {
    await db.close();
  });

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

  const student = await newId("student");
  const legacyStudent = await newId("student");
  const reviewer = await newId("reviewer");
  const reviewer2 = await newId("reviewer");
  const lead = await newId("lead_reviewer");

  await db.query(`
    insert into traps.concepts (concept_id, subject, title, aliases)
    values ('MED-ac-1', 'Medicine', 'AC Medicine', '{}'),
           ('PHR-ac-1', 'Pharmacology', 'AC Pharmacology', '{}')
  `);
  // Create 12 single-select questions where answerIndex = 1 (Option B)
  await db.query(`
    with nums as (select generate_series(1, 12) as n),
    ins_items as (
      insert into gate.items (kind, tier, purpose)
      select 'question', 'C', 'normal' from nums
      returning id
    ),
    numbered_items as (
      select id, row_number() over () as n from ins_items
    )
    insert into gate.versions (item_id, body)
    select ni.id, jsonb_build_object(
      'itemId', 'AC-' || ni.n,
      'conceptId', case when ni.n % 2 = 0 then 'MED-ac-1' else 'PHR-ac-1' end,
      'title', 'AC Q ' || ni.n,
      'stem', 'AC stem ' || ni.n,
      'options', jsonb_build_array(
        jsonb_build_object('text', 'Opt A', 'rationale', 'Rat A'),
        jsonb_build_object('text', 'Opt B', 'rationale', 'Rat B'),
        jsonb_build_object('text', 'Opt C', 'rationale', 'Rat C'),
        jsonb_build_object('text', 'Opt D', 'rationale', 'Rat D')
      ),
      'answerIndex', 1,
      'anchors', '[]'::jsonb
    )
    from numbered_items ni
  `);
  await db.query(`
    update gate.items i
    set current_version_id = v.id
    from gate.versions v
    where v.item_id = i.id
  `);
  await db.query(
    `
    insert into gate.reviews (version_id, reviewer_id, lead_at_review, decision, rationale)
    select v.id, $1::uuid, false, 'approve', 'AC rev 1' from gate.versions v
    union all
    select v.id, $2::uuid, false, 'approve', 'AC rev 2' from gate.versions v
  `,
    [reviewer, reviewer2],
  );
  const versions = (await db.query("select id from gate.versions")).rows.map(
    (r) => r.id,
  );
  for (const v of versions) {
    await as(lead, "recall_lead", "select study_api.attest_rights($1, $2)", [
      v,
      "Rights ok",
    ]);
  }
  await as(lead, "recall_lead", "select study_api.release($1::uuid[])", [
    versions,
  ]);

  // 1. Fresh student has zero mocks tracked in progress().answerChanges
  const initialProg = await call(student, "traps.progress()");
  assert.deepEqual(initialProg.answerChanges, {
    mocksTracked: 0,
    trackedCount: 0,
    totalChanged: 0,
    rightToWrong: 0,
    wrongToRight: 0,
    wrongToWrong: 0,
    netMarks: 0,
  });

  // 2. Start a NEET-PG custom timed block of 10 questions (all in Section 1)
  const block1 = await call(student, "traps.start_mock($1, $2::jsonb)", [
    "neet-pg",
    JSON.stringify({
      subjects: null,
      sources: ["all"],
      difficulty: "any",
      count: 10,
      durationMinutes: 15,
    }),
  ]);
  assert.equal(block1.totalItems, 10);

  // Validation rejects invalid initialSelectedIndices and negative changeCount
  await assert.rejects(
    call(student, "traps.save_mock_answers($1::uuid, $2::jsonb)", [
      block1.sessionId,
      JSON.stringify([
        {
          itemIndex: 0,
          selectedIndices: [1],
          initialSelectedIndices: [99],
          changeCount: 0,
          confidence: "sure",
          marked: false,
          visited: true,
        },
      ]),
    ]),
    INVALID,
  );
  await assert.rejects(
    call(student, "traps.save_mock_answers($1::uuid, $2::jsonb)", [
      block1.sessionId,
      JSON.stringify([
        {
          itemIndex: 0,
          selectedIndices: [1],
          initialSelectedIndices: [1],
          changeCount: -1,
          confidence: "sure",
          marked: false,
          visited: true,
        },
      ]),
    ]),
    INVALID,
  );

  // Save initial selections on Q0..Q4 (answerIndex is 1 = Option B for all questions):
  // Q0: pick B (right) -> later switch to C (wrong) => Right to wrong (-5)
  // Q1: pick A (wrong) -> later switch to B (right) => Wrong to right (+5)
  // Q2: pick A (wrong) -> later switch to C (wrong) => Wrong to wrong (0)
  // Q3: pick B (right) -> switch to C -> switch back to B => NOT counted as changed (final === initial)
  // Q4: pick B (right) -> unchanged
  await call(student, "traps.save_mock_answers($1::uuid, $2::jsonb)", [
    block1.sessionId,
    JSON.stringify([
      {
        itemIndex: 0,
        selectedIndices: [1],
        initialSelectedIndices: [1],
        changeCount: 0,
        confidence: "sure",
        marked: false,
        visited: true,
      },
      {
        itemIndex: 1,
        selectedIndices: [0],
        initialSelectedIndices: [0],
        changeCount: 0,
        confidence: "unsure",
        marked: false,
        visited: true,
      },
      {
        itemIndex: 2,
        selectedIndices: [0],
        initialSelectedIndices: [0],
        changeCount: 0,
        confidence: "guess",
        marked: false,
        visited: true,
      },
      {
        itemIndex: 3,
        selectedIndices: [1],
        initialSelectedIndices: [1],
        changeCount: 0,
        confidence: "sure",
        marked: false,
        visited: true,
      },
      {
        itemIndex: 4,
        selectedIndices: [1],
        initialSelectedIndices: [1],
        changeCount: 0,
        confidence: "sure",
        marked: false,
        visited: true,
      },
    ]),
  ]);

  // Simulate switches + even a malicious/stale payload trying to overwrite initialSelectedIndices on Q0
  await call(student, "traps.save_mock_answers($1::uuid, $2::jsonb)", [
    block1.sessionId,
    JSON.stringify([
      {
        itemIndex: 0,
        selectedIndices: [2],
        initialSelectedIndices: [2],
        changeCount: 1,
        confidence: "unsure",
        marked: false,
        visited: true,
      },
      {
        itemIndex: 1,
        selectedIndices: [1],
        initialSelectedIndices: [0],
        changeCount: 1,
        confidence: "sure",
        marked: false,
        visited: true,
      },
      {
        itemIndex: 2,
        selectedIndices: [2],
        initialSelectedIndices: [0],
        changeCount: 1,
        confidence: "guess",
        marked: false,
        visited: true,
      },
      {
        itemIndex: 3,
        selectedIndices: [1],
        initialSelectedIndices: [1],
        changeCount: 2,
        confidence: "sure",
        marked: false,
        visited: true,
      },
    ]),
  ]);

  // Reload mid-mock via active_mock(): initialSelectedIndices and changeCount must be preserved!
  const reloaded = await call(student, "traps.active_mock()");
  assert.deepEqual(reloaded.items[0].initialSelectedIndices, [1]);
  assert.deepEqual(reloaded.items[0].selectedIndices, [2]);
  assert.equal(reloaded.items[0].changeCount, 1);
  assert.deepEqual(reloaded.items[3].initialSelectedIndices, [1]);
  assert.equal(reloaded.items[3].changeCount, 2);

  // Submit NEET-PG mock
  const res1 = await call(student, "traps.submit_mock($1::uuid)", [
    block1.sessionId,
  ]);
  assert.deepEqual(res1.answerChanges, {
    trackedCount: 5,
    totalChanged: 3,
    rightToWrong: 1,
    wrongToRight: 1,
    wrongToWrong: 1,
    rightToWrongMarks: -5,
    wrongToRightMarks: 5,
    netMarks: 0,
  });

  // Check mock_review() returns initialSelectedIndices, changeCount, and answerChange
  const review1 = await call(student, "traps.mock_review($1::uuid)", [
    block1.sessionId,
  ]);
  const byIdx = new Map(review1.map((r) => [r.itemIndex, r]));
  assert.equal(byIdx.get(0).answerChange, "right_to_wrong");
  assert.deepEqual(byIdx.get(0).initialSelectedIndices, [1]);
  assert.deepEqual(byIdx.get(0).selectedIndices, [2]);
  assert.equal(byIdx.get(0).changeCount, 1);
  assert.equal(byIdx.get(1).answerChange, "wrong_to_right");
  assert.equal(byIdx.get(2).answerChange, "wrong_to_wrong");
  assert.equal(byIdx.get(3).answerChange, null);
  assert.equal(byIdx.get(4).answerChange, null);

  // 3. Start an INI-CET custom block (+1 / -1/3 -> ±1.33 per flip) with 2 Right->Wrong switches
  const block2 = await call(student, "traps.start_mock($1, $2::jsonb)", [
    "ini-cet",
    JSON.stringify({
      subjects: null,
      sources: ["all"],
      difficulty: "any",
      count: 10,
      durationMinutes: 15,
    }),
  ]);
  await call(student, "traps.save_mock_answers($1::uuid, $2::jsonb)", [
    block2.sessionId,
    JSON.stringify([
      {
        itemIndex: 0,
        selectedIndices: [2],
        initialSelectedIndices: [1],
        changeCount: 1,
        confidence: "sure",
        marked: false,
        visited: true,
      },
      {
        itemIndex: 1,
        selectedIndices: [3],
        initialSelectedIndices: [1],
        changeCount: 1,
        confidence: "unsure",
        marked: false,
        visited: true,
      },
    ]),
  ]);
  const res2 = await call(student, "traps.submit_mock($1::uuid)", [
    block2.sessionId,
  ]);
  assert.deepEqual(res2.answerChanges, {
    trackedCount: 2,
    totalChanged: 2,
    rightToWrong: 2,
    wrongToRight: 0,
    wrongToWrong: 0,
    rightToWrongMarks: -2.67,
    wrongToRightMarks: 0,
    netMarks: -2.67,
  });

  // 4. Cumulative Mark sheet progress() aggregates both submitted mocks
  const cumProg = await call(student, "traps.progress()");
  assert.deepEqual(cumProg.answerChanges, {
    mocksTracked: 2,
    trackedCount: 7,
    totalChanged: 5,
    rightToWrong: 3,
    wrongToRight: 1,
    wrongToWrong: 1,
    netMarks: -2.67,
  });

  // 5. Legacy mock with null initial_selected_indices stays excluded from cumulative counts
  //    and renders review + progress without errors.
  const legacyBlock = await call(
    legacyStudent,
    "traps.start_mock($1, $2::jsonb)",
    [
      "neet-pg",
      JSON.stringify({
        subjects: null,
        sources: ["all"],
        difficulty: "any",
        count: 10,
        durationMinutes: 15,
      }),
    ],
  );
  await call(legacyStudent, "traps.save_mock_answers($1::uuid, $2::jsonb)", [
    legacyBlock.sessionId,
    JSON.stringify([
      {
        itemIndex: 0,
        selectedIndices: [2],
        confidence: "sure",
        marked: false,
        visited: true,
      },
    ]),
  ]);
  // Simulate pre-migration row where initial_selected_indices is NULL
  await db.query(
    "update traps.mock_answers set initial_selected_indices = null, change_count = 0 where session_id = $1",
    [legacyBlock.sessionId],
  );
  const legacyRes = await call(legacyStudent, "traps.submit_mock($1::uuid)", [
    legacyBlock.sessionId,
  ]);
  assert.equal(legacyRes.answerChanges.trackedCount, 0);
  assert.equal(legacyRes.answerChanges.totalChanged, 0);

  const legacyReview = await call(
    legacyStudent,
    "traps.mock_review($1::uuid)",
    [legacyBlock.sessionId],
  );
  assert.equal(legacyReview.length, 10);
  assert.equal(legacyReview[0].initialSelectedIndices, null);
  assert.equal(legacyReview[0].answerChange, null);

  const legacyProg = await call(legacyStudent, "traps.progress()");
  assert.equal(legacyProg.answerChanges.mocksTracked, 0);
  assert.equal(legacyProg.answerChanges.trackedCount, 0);

  // 6. Ticking the options of a multiple-answer question one by one is not a change of answer.
  const multiStudent = await newId("student");
  const multiBlock = await call(
    multiStudent,
    "traps.start_mock($1, $2::jsonb)",
    [
      "neet-pg",
      JSON.stringify({
        subjects: null,
        sources: ["all"],
        difficulty: "any",
        count: 10,
        durationMinutes: 15,
      }),
    ],
  );
  await db.exec("alter table gate.versions disable trigger user");
  await db.query(
    `update gate.versions
     set body = (body - 'answerIndex') || '{"formatVersion": 1, "selectionKind": "multiple", "answerIndices": [0, 2]}'::jsonb
     where id = $1`,
    [multiBlock.items[0].versionId],
  );
  await db.exec("alter table gate.versions enable trigger user");
  for (const selectedIndices of [[0], [0, 2]]) {
    await call(multiStudent, "traps.save_mock_answers($1::uuid, $2::jsonb)", [
      multiBlock.sessionId,
      JSON.stringify([
        {
          itemIndex: 0,
          selectedIndices,
          initialSelectedIndices: [0],
          changeCount: 0,
          confidence: "sure",
          marked: false,
          visited: true,
        },
      ]),
    ]);
  }
  const multiRes = await call(multiStudent, "traps.submit_mock($1::uuid)", [
    multiBlock.sessionId,
  ]);
  assert.equal(multiRes.correct, 1);
  assert.equal(multiRes.answerChanges.trackedCount, 0);
  assert.equal(multiRes.answerChanges.totalChanged, 0);
  const multiReview = await call(multiStudent, "traps.mock_review($1::uuid)", [
    multiBlock.sessionId,
  ]);
  assert.equal(multiReview.find((r) => r.itemIndex === 0).answerChange, null);
});
