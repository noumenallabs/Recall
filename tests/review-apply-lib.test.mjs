import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  UUID_RE,
  CLEARABLE,
  fail,
  sameQuestion,
  fixedQuestion,
  fixedCard,
  heldTarget,
  pyDumps,
  parseArgs,
  readRows,
  loadBank,
  patchBank,
  asLead,
  runPool,
  finishHold,
  applyItem,
  formatReviewSummary,
  runReviewApply,
  runReviewCli,
} from "../ops/review-apply-lib.mjs";

const opts = (n = 4) =>
  Array.from({ length: n }, (_, i) => ({ text: `o${i}`, rationale: `r${i}` }));

function makeMockPool(handler) {
  const calls = [];
  const events = [];
  let ended = 0;
  const pool = {
    calls,
    events,
    get ended() {
      return ended;
    },
    on(event, listener) {
      events.push({ event, listener });
    },
    async end() {
      ended += 1;
      calls.push({ via: "end" });
    },
    async query(sql, params) {
      calls.push({ via: "pool", sql, params });
      return handler({ via: "pool", sql, params });
    },
    async connect() {
      let released = false;
      return {
        on() {},
        async query(sql, params) {
          calls.push({ via: "client", sql, params });
          return handler({ via: "client", sql, params });
        },
        release() {
          released = true;
          calls.push({ via: "release" });
        },
        get released() {
          return released;
        },
      };
    },
  };
  return pool;
}

test("shared constants and pure helpers", () => {
  assert.equal(UUID_RE.test("11111111-2222-3333-4444-555555555555"), true);
  assert.equal(UUID_RE.test("not-a-uuid"), false);
  assert.deepEqual(CLEARABLE, [
    "key_doubtful",
    "multi_key",
    "chatgpt_clinical_gate",
  ]);
  const err = fail("bad arg");
  assert.equal(err.message, "bad arg");
  assert.equal(err.usage, true);

  const q = { stem: "s", answerIndex: 1, options: opts(2) };
  assert.equal(sameQuestion({ ...q, itemId: "Q1" }, q), true);
  assert.equal(sameQuestion({ ...q, stem: "other" }, q), false);
  assert.equal(fixedQuestion(q, { stem: "new" }).stem, "new");
  assert.equal(fixedCard({ core: "a", trap: "b" }, { core: "c" }).core, "c");
  assert.deepEqual(
    heldTarget(
      { ...q, flags: ["image_ref", "multi_key"] },
      { stem: "standalone" },
    ).flags,
    ["multi_key"],
  );
  assert.equal(pyDumps({ a: 1, b: "é" }), '{"a": 1, "b": "é"}');
  assert.deepEqual(
    parseArgs(["--write-bank", "--dir", "reviews/x", "--concurrency", "3"]),
    { writeBank: true, dir: "reviews/x", concurrency: 3 },
  );
  assert.throws(() => parseArgs(["--bogus"]), /unknown argument/);
});

test("readRows and loadBank read jsonl and concepts files", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "recall-lib-"));
  try {
    const revDir = path.join(tmp, "reviews");
    const qDir = path.join(tmp, "questions");
    await mkdir(revDir);
    await mkdir(qDir);
    await writeFile(
      path.join(revDir, "MED-0-1.jsonl"),
      '{"id":"Q1","decision":"keep"}\n',
    );
    await writeFile(
      path.join(revDir, "CARDS-0-1.jsonl"),
      '{"conceptId":"C1","decision":"keep"}\n',
    );
    const rows = await readRows(revDir);
    assert.deepEqual(rows.question, [{ id: "Q1", decision: "keep" }]);
    assert.deepEqual(rows.card, [{ conceptId: "C1", decision: "keep" }]);

    await writeFile(
      path.join(qDir, "MED.jsonl"),
      pyDumps({
        id: "Q1",
        stem: "s",
        options: opts(2),
        answerIndex: 0,
        flags: [],
      }) + "\n",
    );
    const conceptsPath = path.join(tmp, "concepts.json");
    await writeFile(
      conceptsPath,
      pyDumps([{ conceptId: "C1", card: { core: "c", trap: "t" } }], 1),
    );

    const bank = await loadBank({
      qdir: pathToFileURL(qDir + path.sep),
      concepts: pathToFileURL(conceptsPath),
    });
    assert.equal(bank.byId.get("Q1").stem, "s");
    assert.equal(bank.cards.get("C1").card.core, "c");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("patchBank supports fixedQuestion vs heldTarget, dropKey, dropFlag, and optional concepts.json updates", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "recall-patch-"));
  try {
    const qDir = path.join(tmp, "questions");
    await mkdir(qDir);
    const qdirUrl = pathToFileURL(qDir + path.sep);
    const conceptsPath = path.join(tmp, "concepts.json");
    const conceptsUrl = pathToFileURL(conceptsPath);

    const writeFixture = async () => {
      const q1 = {
        id: "Q1",
        stem: "See image",
        options: opts(2),
        answerIndex: 0,
        flags: ["image_ref", "multi_key"],
      };
      const q2 = {
        id: "Q2",
        stem: "Drop me",
        options: opts(2),
        answerIndex: 1,
        flags: ["key_doubtful"],
      };
      const q3 = {
        id: "Q3",
        stem: "Bad fix",
        options: opts(2),
        answerIndex: 0,
        flags: [],
      };
      await writeFile(
        path.join(qDir, "MED.jsonl"),
        [q1, q2, q3].map((q) => pyDumps(q)).join("\n") + "\n",
      );
      await writeFile(
        conceptsPath,
        pyDumps([{ conceptId: "C1", card: { core: "old", trap: "t" } }], 1),
      );
      return loadBank({ qdir: qdirUrl, concepts: conceptsUrl });
    };

    const reviewRows = {
      question: [
        {
          id: "Q1",
          decision: "fix",
          answer: 0,
          fix: { stem: "Described in words" },
        },
        { id: "Q2", decision: "drop" },
        {
          id: "Q3",
          decision: "fix",
          answer: 1,
          fix: { stem: "Mismatch answer" },
        },
      ],
      card: [{ conceptId: "C1", decision: "fix", fix: { core: "new core" } }],
    };

    // Mode 1: apply-final-review style (fixedQuestion, questionsHeld, updateCards: true)
    const bank1 = await writeFixture();
    const res1 = await patchBank({
      rows: reviewRows,
      bank: bank1,
      transformQuestion: fixedQuestion,
      dropKey: "questionsHeld",
      updateCards: true,
      qdir: qdirUrl,
      concepts: conceptsUrl,
    });
    assert.deepEqual(res1, {
      questionsFixed: 1,
      questionsHeld: 1,
      cardsFixed: 1,
      skipped: 1,
    });
    const patchedQ1 = (await readFile(path.join(qDir, "MED.jsonl"), "utf8"))
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    assert.equal(patchedQ1[0].stem, "Described in words");
    assert.deepEqual(patchedQ1[0].flags, ["image_ref", "multi_key"]); // fixedQuestion keeps image_ref
    assert.deepEqual(patchedQ1[1].flags, ["key_doubtful", "held_editorial"]);
    const patchedConcepts1 = JSON.parse(await readFile(conceptsPath, "utf8"));
    assert.equal(patchedConcepts1[0].card.core, "new core");

    // Mode 2: apply-held-review style (heldTarget, questionsDropped, updateCards: false)
    const bank2 = await writeFixture();
    const res2 = await patchBank({
      rows: reviewRows,
      bank: bank2,
      transformQuestion: heldTarget,
      dropKey: "questionsDropped",
      updateCards: false,
      qdir: qdirUrl,
      concepts: conceptsUrl,
    });
    assert.deepEqual(res2, {
      questionsFixed: 1,
      questionsDropped: 1,
      skipped: 1,
    });
    const patchedQ2 = (await readFile(path.join(qDir, "MED.jsonl"), "utf8"))
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    assert.deepEqual(patchedQ2[0].flags, ["multi_key"]); // heldTarget strips image_ref on stem rewrite
    assert.deepEqual(patchedQ2[1].flags, ["key_doubtful", "held_editorial"]);
    const patchedConcepts2 = JSON.parse(await readFile(conceptsPath, "utf8"));
    assert.equal(patchedConcepts2[0].card.core, "old"); // concepts.json untouched when updateCards is false
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("runPool propagates all errors without onError, and catches only non-e.code errors with onError", async () => {
  // Without onError (import-external-review.mjs behavior): non-e.code error must reject
  await assert.rejects(
    () =>
      runPool([1, 2, 3], 2, async (n) => {
        if (n === 2) throw new Error("network dropped");
      }),
    /network dropped/,
  );

  // With onError (apply-* behavior): non-e.code error is passed to onError and other items complete
  const seen = [];
  const failed = [];
  await runPool(
    [1, 2, 3, 4],
    2,
    async (n) => {
      if (n === 2) throw new Error("transient");
      seen.push(n);
    },
    { onError: (e, item) => failed.push([item, e.message]) },
  );
  assert.deepEqual(
    seen.sort((a, b) => a - b),
    [1, 3, 4],
  );
  assert.deepEqual(failed, [[2, "transient"]]);

  // With onError: database error with e.code must still rethrow
  const dbErr = Object.assign(new Error("constraint"), { code: "23505" });
  await assert.rejects(
    () =>
      runPool(
        [1, 2],
        2,
        async () => {
          throw dbErr;
        },
        { onError: () => {} },
      ),
    (e) => e === dbErr,
  );
});

test("asLead commits on success and rolls back on error", async () => {
  const pool = makeMockPool(() => ({ rows: [{ ok: true }] }));
  const result = await asLead(pool, "admin-uuid", (c) => c.query("select 1"));
  assert.deepEqual(result, { rows: [{ ok: true }] });
  assert.deepEqual(
    pool.calls.map((c) => c.sql ?? c.via),
    [
      "begin",
      "set local role recall_lead",
      "select set_config('request.jwt.claims', json_build_object('sub', $1::text)::text, true)",
      "select 1",
      "commit",
      "release",
    ],
  );

  const errPool = makeMockPool(({ sql }) => {
    if (sql === "select boom") throw new Error("boom");
    return { rows: [] };
  });
  await assert.rejects(
    () => asLead(errPool, "admin-uuid", (c) => c.query("select boom")),
    /boom/,
  );
  assert.deepEqual(
    errPool.calls.map((c) => c.sql ?? c.via),
    [
      "begin",
      "set local role recall_lead",
      "select set_config('request.jwt.claims', json_build_object('sub', $1::text)::text, true)",
      "select boom",
      "rollback",
      "release",
    ],
  );
});

test("finishHold clears clearable flags, respects non-clearable blockers, and submits approval when in_review", async () => {
  const pool = makeMockPool(({ via }) => {
    if (via === "pool")
      return {
        rows: [
          {
            b: ["key_doubtful", "multi_key"],
            status: "in_review",
            reviewed: false,
          },
        ],
      };
    return { rows: [] };
  });
  const done = { cleared: 0, stillHeld: 0, approved: 0 };
  const submitted = [];
  await finishHold({
    pool,
    admin: "admin-1",
    reviewer: "rev-1",
    item: { row: { decision: "keep", note: "looks good" }, answer: 2 },
    versionId: "ver-1",
    done,
    holdNote: (r) => `${r.decision}: ${r.note}`,
    reviewSummary: (r) => `summary:${r.decision}`,
    submit: async (...args) => {
      submitted.push(args);
      return "ok";
    },
  });
  assert.deepEqual(done, { cleared: 2, stillHeld: 0, approved: 1 });
  assert.match(
    pool.calls[0].sql,
    /coalesce\(gate\.release_blockers\(v\.id, v\.body\), '\{\}'\)/,
  );
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0][4], "summary:keep");

  // Non-clearable blocker leaves item stillHeld and skips submit
  const heldPool = makeMockPool(({ via }) => {
    if (via === "pool")
      return {
        rows: [
          {
            b: ["key_doubtful", "image_ref"],
            status: "in_review",
            reviewed: false,
          },
        ],
      };
    return { rows: [] };
  });
  const doneHeld = { cleared: 0, stillHeld: 0, approved: 0 };
  let submitCalled = false;
  await finishHold({
    pool: heldPool,
    admin: "admin-1",
    reviewer: "rev-1",
    item: { row: { decision: "keep", note: "" }, answer: 1 },
    versionId: "ver-2",
    done: doneHeld,
    holdNote: () => "note",
    reviewSummary: () => "summary",
    submit: async () => {
      submitCalled = true;
    },
  });
  assert.deepEqual(doneHeld, { cleared: 1, stillHeld: 1, approved: 0 });
  assert.equal(submitCalled, false);
});

test("applyItem handles drop, reviseAction, and passthrough actions", async () => {
  const pool = makeMockPool(({ sql }) =>
    sql?.includes("revise_") ? { rows: [{ v: "ver-new" }] } : { rows: [] },
  );
  const done = { quarantined: 0, revised: 0 };
  const afterCalls = [];

  await applyItem({
    pool,
    admin: "admin-1",
    done,
    item: { action: "drop", cur: { item_id: "item-1", version_id: "ver-1" } },
    reviseAction: "revise_finish",
    reviseFn: "revise_rejected",
    reviseNote: () => "n",
    afterRevise: async (...a) => afterCalls.push(a),
  });
  assert.equal(done.quarantined, 1);
  assert.equal(afterCalls.length, 0);

  await applyItem({
    pool,
    admin: "admin-1",
    done,
    item: {
      action: "revise_finish",
      cur: { item_id: "item-2", version_id: "ver-2", status: "approved" },
      body: { stem: "s" },
      row: { note: "fix" },
    },
    reviseAction: "revise_finish",
    reviseFn: (w) =>
      w.cur.status === "approved" ? "revise_approved" : "revise_in_review",
    reviseNote: () => "held review fix: fix",
    afterRevise: async (item, versionId) =>
      afterCalls.push([item.cur.item_id, versionId]),
  });
  assert.equal(done.revised, 1);
  assert.deepEqual(afterCalls, [["item-2", "ver-new"]]);
  assert.ok(
    pool.calls.some((c) => c.sql?.includes("study_api.revise_approved")),
  );
});

test("formatReviewSummary formats model, label, decision, and truncated note", () => {
  assert.equal(
    formatReviewSummary({
      label: "final review",
      decision: "keep",
      note: "  looks good  ",
    }),
    "model: external-1\nfinal review: keep\nnote: looks good",
  );
  assert.equal(
    formatReviewSummary({
      model: "gpt-5",
      label: "rejected-items review",
      decision: "fix",
      note: "   ",
    }),
    "model: gpt-5\nrejected-items review: fix\nnote: (none)",
  );
  assert.equal(
    formatReviewSummary({ label: "held review", decision: "keep", note: null }),
    "model: external-1\nheld review: keep\nnote: (none)",
  );
  const long = "x".repeat(350);
  assert.equal(
    formatReviewSummary({ label: "final review", decision: "fix", note: long }),
    `model: external-1\nfinal review: fix\nnote: ${"x".repeat(300)}`,
  );
});

test("runReviewApply validates reviewer and admin UUIDs before reading files or opening pool", async () => {
  let touched = false;
  const base = {
    dir: "reviews/test",
    statuses: ["in_review"],
    done: { approved: 0, revised: 0, quarantined: 0, failed: 0 },
    plan: () => ({ skip: "invalid" }),
    readReviewRows: async () => {
      touched = true;
      return { question: [], card: [] };
    },
    loadBank: async () => {
      touched = true;
      return { byId: new Map(), cards: new Map() };
    },
    createPool: () => {
      touched = true;
      return makeMockPool(() => ({ rows: [] }));
    },
  };
  await assert.rejects(
    () =>
      runReviewApply({
        ...base,
        reviewer: "not-a-uuid",
        admin: "11111111-2222-3333-4444-555555555555",
      }),
    (e) =>
      e.usage === true &&
      /--reviewer and --admin must be member uuids/.test(e.message),
  );
  await assert.rejects(
    () =>
      runReviewApply({
        ...base,
        reviewer: "11111111-2222-3333-4444-555555555555",
        admin: "",
      }),
    (e) =>
      e.usage === true &&
      /--reviewer and --admin must be member uuids/.test(e.message),
  );
  assert.equal(touched, false);
});

test("runReviewApply supports dry-run short-circuit, counter prefixing, and bare counters", async () => {
  const reviewer = "11111111-2222-3333-4444-555555555555";
  const admin = "66666666-7777-8888-9999-aaaaaaaaaaaa";

  // Prefixed counters (question + card) in dryRun mode
  const pool1 = makeMockPool(() => ({
    rows: [
      {
        item_id: "item-q1",
        kind: "question",
        version_id: "ver-q1",
        status: "in_review",
        body: { itemId: "Q1" },
      },
      {
        item_id: "item-c1",
        kind: "note",
        version_id: "ver-c1",
        status: "in_review",
        body: { conceptId: "C1" },
      },
    ],
  }));
  let afterCalled = false;
  const res1 = await runReviewApply({
    reviewer,
    admin,
    dir: "reviews/final",
    dryRun: true,
    readReviewRows: async () => ({
      question: [
        { id: "Q1", decision: "keep" },
        { id: "Q2", decision: "keep" },
      ],
      card: [{ conceptId: "C1", decision: "fix" }],
    }),
    loadBank: async () => ({
      byId: new Map([
        ["Q1", { id: "Q1" }],
        ["Q2", { id: "Q2" }],
      ]),
      cards: new Map([["C1", { conceptId: "C1" }]]),
    }),
    createPool: () => pool1,
    getReviewerModel: async () => "external-1",
    statuses: ["in_review"],
    kinds: ["question", "card"],
    prefixCounters: true,
    done: { approved: 0, revised: 0, quarantined: 0, held: 0, failed: 0 },
    plan: (_kind, row, cur) =>
      !cur
        ? { skip: "not_in_review" }
        : { action: row.decision === "fix" ? "revise_approve" : "approve" },
    reviseAction: "revise_approve",
    reviseFn: "revise_in_review",
    reviseNote: () => "note",
    afterRevise: async () => {
      afterCalled = true;
    },
  });
  assert.deepEqual(res1, {
    planned: { "question:approve": 1, "card:revise_approve": 1 },
    skipped: { "question:not_in_review": 1 },
    done: { approved: 0, revised: 0, quarantined: 0, held: 0, failed: 0 },
  });
  assert.equal(afterCalled, false);
  assert.equal(pool1.ended, 1);
  assert.equal(
    pool1.events.some((e) => e.event === "error"),
    true,
  );
  assert.deepEqual(pool1.calls[0].params, [["in_review"]]);

  // Bare counters with kindFilter: 'question'
  const pool2 = makeMockPool(() => ({
    rows: [
      {
        item_id: "item-q1",
        kind: "question",
        version_id: "ver-q1",
        status: "approved",
        body: { itemId: "Q1" },
      },
    ],
  }));
  const res2 = await runReviewApply({
    reviewer,
    admin,
    dir: "reviews/held",
    dryRun: true,
    readReviewRows: async () => ({
      question: [
        { id: "Q1", decision: "keep" },
        { id: "Q2", decision: "keep" },
      ],
      card: [],
    }),
    loadBank: async () => ({
      byId: new Map([["Q1", { id: "Q1" }]]),
      cards: new Map(),
    }),
    createPool: () => pool2,
    getReviewerModel: async () => "external-1",
    statuses: ["in_review", "approved"],
    kindFilter: "question",
    kinds: ["question"],
    prefixCounters: false,
    done: {
      approved: 0,
      revised: 0,
      cleared: 0,
      quarantined: 0,
      stillHeld: 0,
      failed: 0,
    },
    plan: (_kind, _row, cur) =>
      cur ? { action: "finish" } : { skip: "not_current" },
    reviseAction: "revise_finish",
    reviseFn: "revise_approved",
    reviseNote: () => "note",
    afterRevise: async () => {},
  });
  assert.deepEqual(res2, {
    planned: { finish: 1 },
    skipped: { not_current: 1 },
    done: {
      approved: 0,
      revised: 0,
      cleared: 0,
      quarantined: 0,
      stillHeld: 0,
      failed: 0,
    },
  });
  assert.equal(pool2.ended, 1);
  assert.match(pool2.calls[0].sql, /i\.kind = \$2/);
  assert.deepEqual(pool2.calls[0].params, [
    ["in_review", "approved"],
    "question",
  ]);
});

test("runReviewApply executes live items, passes reviewer model, counts transient failures, and always closes pool", async () => {
  const reviewer = "11111111-2222-3333-4444-555555555555";
  const admin = "66666666-7777-8888-9999-aaaaaaaaaaaa";

  const pool = makeMockPool(({ via, sql }) => {
    if (via === "pool") {
      return {
        rows: [
          {
            item_id: "i-1",
            kind: "question",
            version_id: "v-1",
            status: "rejected",
            body: { itemId: "Q1" },
          },
          {
            item_id: "i-2",
            kind: "question",
            version_id: "v-2",
            status: "rejected",
            body: { itemId: "Q2" },
          },
          {
            item_id: "i-3",
            kind: "question",
            version_id: "v-3",
            status: "rejected",
            body: { itemId: "Q3" },
          },
        ],
      };
    }
    if (sql?.includes("revise_rejected")) return { rows: [{ v: "v-new" }] };
    return { rows: [] };
  });

  const seenModels = [];
  const res = await runReviewApply({
    reviewer,
    admin,
    dir: "reviews/rejected",
    dryRun: false,
    concurrency: 2,
    readReviewRows: async () => ({
      question: [
        { id: "Q1", decision: "fix", note: "fixed" },
        { id: "Q2", decision: "drop" },
        { id: "Q3", decision: "keep" },
      ],
      card: [],
    }),
    loadBank: async () => ({
      byId: new Map([
        ["Q1", {}],
        ["Q2", {}],
        ["Q3", {}],
      ]),
      cards: new Map(),
    }),
    createPool: () => pool,
    getReviewerModel: async () => "claude-opus-test",
    statuses: ["rejected", "in_review", "approved"],
    kinds: ["question", "card"],
    prefixCounters: true,
    done: {
      approved: 0,
      revised: 0,
      cleared: 0,
      quarantined: 0,
      stillHeld: 0,
      failed: 0,
    },
    plan: (_kind, row) => {
      if (row.decision === "drop") return { action: "drop" };
      if (row.decision === "fix")
        return { action: "revise_finish", body: { stem: "new" } };
      return { action: "finish" };
    },
    reviseAction: "revise_finish",
    reviseFn: "revise_rejected",
    reviseNote: (w) => `note:${w.row.id}`,
    afterRevise: async ({ model, item, versionId, done }) => {
      seenModels.push([item.row.id, model, versionId]);
      if (item.row.id === "Q3") throw new Error("transient network blip");
      done.approved += 1;
    },
  });

  assert.deepEqual(res, {
    planned: {
      "question:revise_finish": 1,
      "question:drop": 1,
      "question:finish": 1,
    },
    skipped: {},
    done: {
      approved: 1,
      revised: 1,
      cleared: 0,
      quarantined: 1,
      stillHeld: 0,
      failed: 1,
    },
  });
  assert.deepEqual(seenModels.sort(), [
    ["Q1", "claude-opus-test", "v-new"],
    ["Q3", "claude-opus-test", "v-3"],
  ]);
  assert.equal(pool.ended, 1);

  // Pool cleanup when an error occurs inside try (e.g. getReviewerModel failure)
  const errPool = makeMockPool(() => ({ rows: [] }));
  await assert.rejects(
    () =>
      runReviewApply({
        reviewer,
        admin,
        dir: "reviews/final",
        readReviewRows: async () => ({ question: [], card: [] }),
        loadBank: async () => ({ byId: new Map(), cards: new Map() }),
        createPool: () => errPool,
        getReviewerModel: async () => {
          throw new Error("reviewer not found");
        },
        statuses: ["in_review"],
        done: { approved: 0, revised: 0, quarantined: 0, held: 0, failed: 0 },
        plan: () => ({ skip: "invalid" }),
      }),
    /reviewer not found/,
  );
  assert.equal(errPool.ended, 1);

  // Pool cleanup when a database error with e.code aborts runPool
  const dbErr = Object.assign(new Error("constraint violation"), {
    code: "23505",
  });
  const dbErrPool = makeMockPool(({ via }) =>
    via === "pool"
      ? {
          rows: [
            {
              item_id: "i-1",
              kind: "question",
              version_id: "v-1",
              status: "in_review",
              body: { itemId: "Q1" },
            },
          ],
        }
      : { rows: [] },
  );
  await assert.rejects(
    () =>
      runReviewApply({
        reviewer,
        admin,
        dir: "reviews/final",
        readReviewRows: async () => ({
          question: [{ id: "Q1", decision: "keep" }],
          card: [],
        }),
        loadBank: async () => ({
          byId: new Map([["Q1", {}]]),
          cards: new Map(),
        }),
        createPool: () => dbErrPool,
        getReviewerModel: async () => "external-1",
        statuses: ["in_review"],
        done: { approved: 0, revised: 0, quarantined: 0, held: 0, failed: 0 },
        plan: () => ({ action: "approve" }),
        reviseAction: "revise_approve",
        reviseFn: "revise_in_review",
        reviseNote: () => "note",
        afterRevise: async () => {
          throw dbErr;
        },
      }),
    (e) => e === dbErr,
  );
  assert.equal(dbErrPool.ended, 1);
  assert.equal(typeof runReviewCli, "function");
});

test("no cross-script imports exist between the four review CLI scripts", async () => {
  const scripts = [
    "apply-final-review.mjs",
    "apply-held-review.mjs",
    "apply-rejected-review.mjs",
    "import-external-review.mjs",
  ];
  const opsDir = new URL("../ops/", import.meta.url);
  for (const name of scripts) {
    const src = await readFile(new URL(name, opsDir), "utf8");
    for (const other of scripts) {
      assert.doesNotMatch(
        src,
        new RegExp(`from\\s+['"]\\./${other.replace(".", "\\.")}['"]`),
        `${name} must not import ${other}`,
      );
    }
  }
});
