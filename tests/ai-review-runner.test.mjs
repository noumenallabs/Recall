import Anthropic from "@anthropic-ai/sdk";
import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SYSTEM_BLIND,
  SYSTEM_VERIFY_QUESTION,
  SYSTEM_VERIFY_NOTE,
  buildBlindPrompt,
  buildVerifyPrompt,
  decide,
  summarise,
  parseMessage,
  evaluate,
  parseArgs,
  runReview,
  SCHEMAS,
  customIdFor,
  parseCustomId,
  reviewerTag,
  modelMatches,
  allItemsSkipped,
  requestsFor,
  PROMPT_VERSION,
} from "../ops/ai-review.mjs";

const CHECK = { code: "23514" };
// The Batches API rule for custom_id, written out here so the runner's copy is tested against an independent one.
const BATCH_CUSTOM_ID = /^[a-zA-Z0-9_-]{1,64}$/;
const MODEL = "claude-opus-5-5";

// ---- fixtures -------------------------------------------------------------

const QUESTION_A = {
  kind: "question",
  tier: "C",
  body: {
    itemId: "Q-A",
    conceptId: "MED-run",
    title: "Question Q-A",
    stem: "Stem for Q-A?",
    options: [0, 1, 2, 3].map((i) => ({
      text: `Option ${i} of Q-A`,
      rationale: `SECRET RATIONALE ${i} of Q-A`,
    })),
    answerIndex: 1,
    anchors: [],
  },
};
const QUESTION_B = {
  kind: "question",
  tier: "C",
  body: {
    itemId: "Q-B",
    conceptId: "MED-run",
    title: "Question Q-B",
    stem: "Stem for Q-B?",
    options: [0, 1, 2, 3].map((i) => ({
      text: `Option ${i} of Q-B`,
      rationale: `SECRET RATIONALE ${i} of Q-B`,
    })),
    answerIndex: 2,
    anchors: [],
  },
};
const NOTE_1 = {
  kind: "note",
  tier: "C",
  body: {
    itemId: "N-1",
    conceptId: "MED-run",
    title: "Card N-1",
    core: "Core statement of N-1.",
    trap: "Trap statement of N-1.",
    anchors: [],
  },
};
const ENTRIES = [NOTE_1, QUESTION_A, QUESTION_B];

// Answers per item key. The fake client matches the key by the stem or card title in the prompt.
// Fields: blind (answer index), keyOk, rationaleOk, explanationsOk, well, factual, trap, refuse ('blind' | 'verify'),
// throws ('blind' | 'verify': a plain transport error for that call).
const judge = (spec) => (kind, text) => {
  const key = Object.keys(spec).find(
    (k) =>
      text.includes(`Stem for ${k}?`) || text.includes(`Title: Card ${k}\n`),
  );
  const s = spec[key];
  if (!s) throw new Error(`no spec for prompt (${kind})`);
  if (s.throws === kind) throw new Error("simulated transport failure");
  const stop =
    (s.refuse === "blind" && kind === "blind") ||
    (s.refuse === "verify" && kind !== "blind")
      ? "refusal"
      : "end_turn";
  if (kind === "blind")
    return {
      stop,
      obj: { answer_index: s.blind, well_formed: s.well ?? true, issues: "" },
    };
  if (kind === "verify-q")
    return {
      stop,
      obj: {
        key_correct: s.keyOk ?? true,
        rationale_correct: s.rationaleOk ?? true,
        explanations_correct: s.explanationsOk ?? true,
        issues: "",
      },
    };
  return {
    stop,
    obj: {
      factually_correct: s.factual ?? true,
      trap_correct: s.trap ?? true,
      issues: "",
    },
  };
};

const message = ({ stop, obj, model }) => ({
  id: "msg_fake",
  type: "message",
  role: "assistant",
  model,
  stop_reason: stop,
  content: [
    { type: "thinking", thinking: "", signature: "" },
    { type: "text", text: JSON.stringify(obj) },
  ],
});

const kindOf = (params) =>
  params.system === SYSTEM_BLIND
    ? "blind"
    : params.system === SYSTEM_VERIFY_QUESTION
      ? "verify-q"
      : "verify-n";

// A fake Anthropic client. Sync calls go to messages.create; batch calls go to messages.batches.
// reportModel: the model id every response claims (default: the request's own model).
// The batches API rejects a custom_id outside the Batches rule with a 400, as the real one does, so a
// regression in the runner's custom_id format fails here. Batch results come back in reverse order,
// so pairing must rely on custom_id.
function fakeClient(answer, { reportModel = null } = {}) {
  const client = { calls: [], batchesCreated: [], batches: new Map() };
  const respond = (params) => {
    client.calls.push(params);
    const kind = kindOf(params);
    const r = answer(
      kind === "verify-n" ? "verify-n" : kind,
      params.messages[0].content,
    );
    return message({ ...r, model: reportModel ?? params.model });
  };
  client.respond = respond;
  client.messages = {
    create: async (params) => respond(params),
    batches: {
      create: async ({ requests }) => {
        for (const r of requests) {
          if (!BATCH_CUSTOM_ID.test(r.custom_id)) {
            throw new Anthropic.BadRequestError(
              400,
              undefined,
              "custom_id must match ^[a-zA-Z0-9_-]{1,64}$",
              undefined,
            );
          }
        }
        const id = `msgbatch_${client.batchesCreated.length + 1}`;
        client.batchesCreated.push(requests);
        client.batches.set(id, requests);
        return { id, processing_status: "in_progress" };
      },
      retrieve: async (id) => {
        if (!client.batches.has(id))
          throw new Anthropic.NotFoundError(
            404,
            undefined,
            "no such batch",
            undefined,
          );
        return { id, processing_status: "ended" };
      },
      results: async (id) => {
        const requests = client.batches.get(id);
        if (!requests)
          throw new Anthropic.NotFoundError(
            404,
            undefined,
            "no such batch",
            undefined,
          );
        const out = requests.map((r) => ({
          custom_id: r.custom_id,
          result: { type: "succeeded", message: respond(r.params) },
        }));
        return (async function* () {
          for (const x of out.reverse()) yield x;
        })();
      },
    },
  };
  return client;
}

// ---- database helpers -----------------------------------------------------

async function freshDb() {
  const db = new PGlite();
  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  for (const file of (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, "utf8"));
  }
  return db;
}

const asRole = (db, who, role, sql, args = []) =>
  db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: who }),
    ]);
    return tx.query(sql, args);
  });

async function addMember(db, { role, model = null, verified = true }) {
  const id = crypto.randomUUID();
  await db.query(
    'insert into recall_auth."user" (id, name, email) values ($1, $2, $3)',
    [id, role, `${id}@example.test`],
  );
  await db.query(
    "insert into gate.members (user_id, role, model, credential_verified_at) values ($1, $2, $3, $4::timestamptz)",
    [id, role, model, verified ? new Date().toISOString() : null],
  );
  return id;
}

// Imports the fixtures as an agent. Returns item and version ids keyed by record key.
async function seedItems(db, entries = ENTRIES) {
  const agent = await addMember(db, { role: "agent_service" });
  await asRole(
    db,
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    ["runner-fixture", JSON.stringify(entries)],
  );
  const rows = (
    await db.query(
      "select record_key, item_id, version_id from gate.draft_packet_entries",
    )
  ).rows;
  return {
    itemIds: Object.fromEntries(rows.map((r) => [r.record_key, r.item_id])),
    versionIds: Object.fromEntries(
      rows.map((r) => [r.record_key, r.version_id]),
    ),
  };
}

const statusOf = async (db, itemId) =>
  (
    await db.query("select status, basis from gate.status where id = $1", [
      itemId,
    ])
  ).rows[0];
const reviewsOf = async (db, versionId) =>
  (
    await db.query(
      "select model, decision, ai_answer from gate.reviews where version_id = $1 order by model",
      [versionId],
    )
  ).rows;

// ---- pure functions -------------------------------------------------------

test("blind prompt: stem and option texts only; never the key, answerIndex, any explanation, or the title", () => {
  const { system, text } = buildBlindPrompt(QUESTION_A.body);
  assert.equal(system, SYSTEM_BLIND);
  assert.ok(text.includes("Stem for Q-A?"));
  assert.ok(text.includes("A. Option 0 of Q-A"));
  assert.equal(text.includes("SECRET RATIONALE"), false);
  for (const o of QUESTION_A.body.options)
    assert.equal(
      text.includes(o.rationale),
      false,
      "no per-option explanation",
    );
  assert.equal(text.includes(QUESTION_A.body.title), false, "no title");
  assert.equal(/answerIndex/.test(text), false);
  assert.equal(/keyed/i.test(text), false);
});

test("verify prompt: title, stem, every option with its explanation, the keyed letter; a note shows its card", () => {
  const q = buildVerifyPrompt(QUESTION_A.body);
  assert.equal(q.system, SYSTEM_VERIFY_QUESTION);
  assert.ok(q.text.includes("Title: Question Q-A"));
  assert.ok(q.text.includes("Stem for Q-A?"));
  for (let i = 0; i < 4; i++) {
    assert.ok(q.text.includes(`Option ${i} of Q-A`), `option text ${i}`);
    assert.ok(
      q.text.includes(`SECRET RATIONALE ${i} of Q-A`),
      `explanation ${i}`,
    );
  }
  assert.ok(q.text.includes("Keyed answer: B (index 1)."));
  assert.ok(
    q.text.includes(
      "Reply with key_correct, rationale_correct, explanations_correct, and issues.",
    ),
  );
  const n = buildVerifyPrompt(NOTE_1.body);
  assert.equal(n.system, SYSTEM_VERIFY_NOTE);
  assert.ok(n.text.includes("Title: Card N-1"));
  assert.ok(n.text.includes("Core: Core statement of N-1."));
  assert.ok(n.text.includes("Trap: Trap statement of N-1."));
});

test("verify prompt: an overall rationale, when the body has one, is shown too", () => {
  const body = { ...QUESTION_A.body, rationale: "OVERALL RATIONALE for Q-A" };
  assert.ok(buildVerifyPrompt(body).text.includes("OVERALL RATIONALE for Q-A"));
  assert.equal(
    buildVerifyPrompt(QUESTION_A.body).text.includes("Overall rationale"),
    false,
  );
});

test("decide: question approves only when every check holds, including every option explanation", () => {
  const ok = { answer_index: 1, well_formed: true, issues: "" };
  const pass = {
    key_correct: true,
    rationale_correct: true,
    explanations_correct: true,
    issues: "",
  };
  assert.equal(decide("question", QUESTION_A.body, ok, pass), "approve");
  assert.equal(
    decide("question", QUESTION_A.body, { ...ok, answer_index: 0 }, pass),
    "reject",
  );
  assert.equal(
    decide("question", QUESTION_A.body, { ...ok, well_formed: false }, pass),
    "reject",
  );
  assert.equal(
    decide("question", QUESTION_A.body, ok, { ...pass, key_correct: false }),
    "reject",
  );
  assert.equal(
    decide("question", QUESTION_A.body, ok, {
      ...pass,
      rationale_correct: false,
    }),
    "reject",
  );
  assert.equal(
    decide("question", QUESTION_A.body, ok, {
      ...pass,
      explanations_correct: false,
    }),
    "reject",
  );
});

test("decide: note approves only when the card and the trap are both correct", () => {
  const v = (factually_correct, trap_correct) => ({
    factually_correct,
    trap_correct,
    issues: "",
  });
  assert.equal(decide("note", NOTE_1.body, null, v(true, true)), "approve");
  assert.equal(decide("note", NOTE_1.body, null, v(false, true)), "reject");
  assert.equal(decide("note", NOTE_1.body, null, v(true, false)), "reject");
  assert.equal(decide("note", NOTE_1.body, null, v(false, false)), "reject");
});

test("parseMessage: refusal and max_tokens are reported, not parsed; malformed output is an error", () => {
  const good = { answer_index: 1, well_formed: true, issues: "" };
  assert.deepEqual(
    parseMessage(
      message({ stop: "refusal", obj: good, model: MODEL }),
      SCHEMAS.blind,
      MODEL,
    ),
    { ok: false, reason: "refusal" },
  );
  assert.deepEqual(
    parseMessage(
      message({ stop: "max_tokens", obj: good, model: MODEL }),
      SCHEMAS.blind,
      MODEL,
    ),
    { ok: false, reason: "max_tokens" },
  );
  assert.equal(
    parseMessage(
      message({ stop: "end_turn", obj: good, model: MODEL }),
      SCHEMAS.blind,
      MODEL,
    ).ok,
    true,
  );
  assert.deepEqual(
    parseMessage(
      message({ stop: "end_turn", obj: { ...good, extra: 1 }, model: MODEL }),
      SCHEMAS.blind,
      MODEL,
    ),
    { ok: false, reason: "error" },
  );
  assert.deepEqual(
    parseMessage(
      message({
        stop: "end_turn",
        obj: { answer_index: "1", well_formed: true, issues: "" },
        model: MODEL,
      }),
      SCHEMAS.blind,
      MODEL,
    ),
    { ok: false, reason: "error" },
  );
  assert.deepEqual(parseMessage(null, SCHEMAS.blind, MODEL), {
    ok: false,
    reason: "error",
  });
});

test("model provenance: only the member model or a dated snapshot of it is accepted", () => {
  const good = { answer_index: 1, well_formed: true, issues: "" };
  const accepted = (model) =>
    parseMessage(
      message({ stop: "end_turn", obj: good, model }),
      SCHEMAS.blind,
      MODEL,
    ).ok;
  assert.equal(accepted("claude-opus-5-5"), true);
  assert.equal(accepted("claude-opus-5-5-20261201"), true);
  assert.equal(accepted("claude-sonnet-5-5"), false);
  assert.equal(accepted("claude-opus-5-50"), false);
  assert.equal(accepted(undefined), false);
  assert.equal(
    modelMatches("claude-opus-5-5", undefined),
    false,
    "no member model: nothing matches",
  );
  assert.equal(
    modelMatches("claude-opus-5-5-alt", "claude-opus-5-5"),
    false,
    "only dated snapshots match",
  );
  assert.equal(
    modelMatches("claude-opus-5-5-20261001", "claude-opus-5-5"),
    true,
  );
  assert.deepEqual(
    parseMessage(
      message({ stop: "refusal", obj: good, model: "claude-haiku-5-5" }),
      SCHEMAS.blind,
      MODEL,
    ),
    { ok: false, reason: "model_mismatch" },
  );
});

test("custom_id: made ids match the Batches API rule and parse back; the colon form is refused", () => {
  const versionId = crypto.randomUUID();
  const tag = reviewerTag(crypto.randomUUID(), MODEL);
  for (const suffix of ["blind", "verify"]) {
    const id = customIdFor(versionId, tag, suffix);
    assert.match(id, BATCH_CUSTOM_ID);
    assert.deepEqual(parseCustomId(id), { versionId, tag, suffix });
  }
  assert.throws(() => customIdFor(versionId, tag, "other"), /custom_id/);
  assert.equal(parseCustomId(`${versionId}:blind`), null, "colon form");
  assert.equal(parseCustomId(`${versionId}_${tag}_extra`), null);
  assert.equal(parseCustomId(`not-a-uuid_${tag}_blind`), null);
  assert.equal(parseCustomId(`${versionId}_${"z".repeat(8)}_blind`), null);
});

test("reviewerTag: 8 hex characters that change with the reviewer or the model", () => {
  const reviewer = crypto.randomUUID();
  const tag = reviewerTag(reviewer, MODEL);
  assert.match(tag, /^[0-9a-f]{8}$/);
  assert.equal(reviewerTag(reviewer, MODEL), tag);
  assert.notEqual(reviewerTag(reviewer, "claude-sonnet-5-5"), tag);
  assert.notEqual(reviewerTag(crypto.randomUUID(), MODEL), tag);
});

test("every request carries max_tokens 16000 and the reviewer model", () => {
  for (const item of [QUESTION_A, NOTE_1]) {
    for (const req of requestsFor(MODEL, item.kind, item.body)) {
      assert.equal(req.params.max_tokens, 16000);
      assert.equal(req.params.model, MODEL);
    }
  }
});

test("summarise: stays within 3500 characters even with long issues, and names every check", () => {
  const long = "x".repeat(5000);
  const text = summarise({
    model: "claude-opus-5-5",
    kind: "question",
    body: QUESTION_A.body,
    blind: { answer_index: 1, well_formed: true, issues: long },
    verify: {
      key_correct: true,
      rationale_correct: true,
      explanations_correct: true,
      issues: long,
    },
    decision: "approve",
  });
  assert.ok(text.length <= 3500);
  assert.ok(text.includes("model: claude-opus-5-5"));
  assert.ok(text.includes("keyed answer: B"));
  assert.ok(text.includes("explanations_correct: true"));
});

test("allItemsSkipped: true only when items were fetched and none was approved or rejected", () => {
  assert.equal(allItemsSkipped({ fetched: 3, approved: 0, rejected: 0 }), true);
  assert.equal(
    allItemsSkipped({ fetched: 0, approved: 0, rejected: 0 }),
    false,
  );
  assert.equal(
    allItemsSkipped({ fetched: 3, approved: 1, rejected: 0 }),
    false,
  );
  assert.equal(
    allItemsSkipped({ fetched: 3, approved: 0, rejected: 2 }),
    false,
  );
});

test("argument parsing: the database and reviewer are required; an API key flag is refused", () => {
  const reviewer = crypto.randomUUID();
  const saved = process.env.STAGING_OWNER_DATABASE_URL;
  delete process.env.STAGING_OWNER_DATABASE_URL;
  try {
    assert.throws(
      () => parseArgs(["--reviewer", reviewer]),
      /Set STAGING_OWNER_DATABASE_URL/,
    );
  } finally {
    if (saved !== undefined) process.env.STAGING_OWNER_DATABASE_URL = saved;
  }
  assert.throws(
    () => parseArgs(["--db", "postgres://o@localhost/x", "--reviewer", "nope"]),
    /--reviewer/,
  );
  assert.throws(
    () =>
      parseArgs([
        "--db",
        "postgres://o@localhost/x",
        "--reviewer",
        reviewer,
        "--api-key",
        "k",
      ]),
    /unknown argument/,
  );
  assert.throws(
    () =>
      parseArgs([
        "--db",
        "postgres://o@localhost/x",
        "--reviewer",
        reviewer,
        "--resume",
        "b1",
        "--mode",
        "sync",
      ]),
    /batch mode/,
  );
  const ok = parseArgs([
    "--db",
    "postgres://o@localhost/x",
    "--reviewer",
    reviewer,
    "--limit",
    "20",
  ]);
  assert.equal(ok.limit, 20);
  assert.equal(ok.mode, "batch");
});

// ---- end to end against PGlite ----------------------------------------------

test("sync run: two models that agree approve an item with basis ai; a disagreement rejects it", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  const { itemIds, versionIds } = await seedItems(db);
  const aiA = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const aiB = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-sonnet-5-5",
  });
  const agreeing = judge({
    "Q-A": { blind: 1 },
    "Q-B": { blind: 2 },
    "N-1": {},
  });

  const runA = await runReview({
    db,
    anthropic: fakeClient(agreeing),
    reviewer: aiA,
    mode: "sync",
    concurrency: 2,
  });
  assert.equal(runA.fetched, 3);
  assert.equal(runA.approved, 3);
  assert.deepEqual(await statusOf(db, itemIds["Q-A"]), {
    status: "in_review",
    basis: null,
  });

  const fakeB = fakeClient(agreeing);
  const runB = await runReview({
    db,
    anthropic: fakeB,
    reviewer: aiB,
    mode: "sync",
    concurrency: 2,
  });
  assert.equal(runB.approved, 3);
  assert.deepEqual(await statusOf(db, itemIds["Q-A"]), {
    status: "approved",
    basis: "ai",
  });
  assert.deepEqual(await statusOf(db, itemIds["N-1"]), {
    status: "approved",
    basis: "ai",
  });
  // A second run by the same reviewer finds nothing left to do.
  assert.equal(
    (
      await runReview({
        db,
        anthropic: fakeClient(agreeing),
        reviewer: aiB,
        mode: "sync",
      })
    ).fetched,
    0,
  );
  assert.deepEqual(await reviewsOf(db, versionIds["Q-A"]), [
    { model: "claude-opus-5-5", decision: "approve", ai_answer: 1 },
    { model: "claude-sonnet-5-5", decision: "approve", ai_answer: 1 },
  ]);
  // Each run is one model: the reviewer's model, read from gate.members, is what every call carries.
  assert.ok(fakeB.calls.every((p) => p.model === "claude-sonnet-5-5"));
  assert.equal(fakeB.calls.length, 5); // two calls for each question and one for the note
});

test("sync run: a disagreeing model rejects the item, whatever the other model approved", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  const { itemIds, versionIds } = await seedItems(db);
  const aiA = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const aiB = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-sonnet-5-5",
  });
  await runReview({
    db,
    anthropic: fakeClient(
      judge({ "Q-A": { blind: 1 }, "Q-B": { blind: 2 }, "N-1": {} }),
    ),
    reviewer: aiA,
    mode: "sync",
  });
  // Model B's blind answer differs from the key: the question is rejected and the rejection is recorded.
  await runReview({
    db,
    anthropic: fakeClient(
      judge({ "Q-A": { blind: 0 }, "Q-B": { blind: 2 }, "N-1": {} }),
    ),
    reviewer: aiB,
    mode: "sync",
  });
  assert.deepEqual(await statusOf(db, itemIds["Q-A"]), {
    status: "rejected",
    basis: null,
  });
  assert.equal(
    (await reviewsOf(db, versionIds["Q-A"])).find(
      (r) => r.model === "claude-sonnet-5-5",
    ).decision,
    "reject",
  );
  assert.deepEqual(await statusOf(db, itemIds["N-1"]), {
    status: "approved",
    basis: "ai",
  });
});

test("a question whose explanations are wrong is rejected even when the key is right", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  const { itemIds } = await seedItems(db);
  const ai = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const summary = await runReview({
    db,
    anthropic: fakeClient(
      judge({
        "Q-A": { blind: 1, explanationsOk: false },
        "Q-B": { blind: 2 },
        "N-1": {},
      }),
    ),
    reviewer: ai,
    mode: "sync",
    concurrency: 1,
  });
  assert.equal(summary.rejected, 1);
  assert.deepEqual(await statusOf(db, itemIds["Q-A"]), {
    status: "rejected",
    basis: null,
  });
});

test("refusal: no review row is written and the item is counted as skipped; one item error does not stop the run", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  const { itemIds, versionIds } = await seedItems(db);
  const ai = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const client = fakeClient(
    judge({
      "Q-A": { blind: 1, refuse: "blind" },
      "Q-B": { blind: 2, throws: "blind" },
      "N-1": {},
    }),
  );
  const summary = await runReview({
    db,
    anthropic: client,
    reviewer: ai,
    mode: "sync",
    concurrency: 1,
  });
  assert.equal(summary.skipped.refusal, 1);
  assert.equal(summary.skipped.error, 1);
  assert.equal(summary.approved, 1);
  assert.equal((await reviewsOf(db, versionIds["Q-A"])).length, 0);
  assert.equal((await reviewsOf(db, versionIds["Q-B"])).length, 0);
  assert.equal((await reviewsOf(db, versionIds["N-1"])).length, 1);
  assert.equal((await statusOf(db, itemIds["Q-A"])).status, "in_review");
});

test("batch run: results returned out of order are paired by custom_id", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  const { itemIds, versionIds } = await seedItems(db);
  const ai = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  // Q-B's verify call disagrees with its key. The reverse ordering would swap items if pairing were by position.
  const client = fakeClient(
    judge({
      "Q-A": { blind: 1 },
      "Q-B": { blind: 2, keyOk: false },
      "N-1": {},
    }),
  );
  const batchIds = [];
  const summary = await runReview({
    db,
    anthropic: client,
    reviewer: ai,
    mode: "batch",
    pollIntervalMs: 0,
    sleep: async () => {},
    onBatch: (id) => batchIds.push(id),
  });
  assert.equal(client.batchesCreated.length, 1);
  assert.deepEqual(batchIds, ["msgbatch_1"]);
  const tag = reviewerTag(ai, MODEL);
  const ids = client.batchesCreated[0].map((r) => r.custom_id);
  for (const id of ids) assert.match(id, BATCH_CUSTOM_ID);
  assert.ok(ids.includes(customIdFor(versionIds["Q-A"], tag, "blind")));
  assert.ok(ids.includes(customIdFor(versionIds["N-1"], tag, "verify")));
  assert.equal(summary.approved, 2);
  assert.equal(summary.rejected, 1);
  assert.equal((await reviewsOf(db, versionIds["Q-A"]))[0].decision, "approve");
  assert.equal((await reviewsOf(db, versionIds["Q-B"]))[0].decision, "reject");
  assert.equal((await reviewsOf(db, versionIds["N-1"]))[0].decision, "approve");
  assert.equal((await statusOf(db, itemIds["Q-B"])).status, "rejected");
});

test("the fake batches API enforces the custom_id rule: a colon id is refused with a 400", async () => {
  const client = fakeClient(judge({}));
  await assert.rejects(
    client.messages.batches.create({
      requests: [{ custom_id: "abc:blind", params: {} }],
    }),
    Anthropic.BadRequestError,
  );
});

test("resume: a batch made by another reviewer submits nothing", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  const { versionIds } = await seedItems(db);
  const aiA = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const aiB = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-sonnet-5-5",
  });
  const client = fakeClient(
    judge({ "Q-A": { blind: 1 }, "Q-B": { blind: 2 }, "N-1": {} }),
  );
  const batchIds = [];
  await runReview({
    db,
    anthropic: client,
    reviewer: aiA,
    mode: "batch",
    pollIntervalMs: 0,
    sleep: async () => {},
    onBatch: (id) => batchIds.push(id),
  });

  const summary = await runReview({
    db,
    anthropic: client,
    reviewer: aiB,
    mode: "batch",
    resume: batchIds[0],
    pollIntervalMs: 0,
    sleep: async () => {},
  });
  assert.equal(summary.fetched, 3);
  assert.equal(summary.approved, 0);
  assert.equal(summary.rejected, 0);
  assert.equal(summary.skipped.wrong_reviewer, 5); // five results, all made for reviewer A
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from gate.reviews where reviewer_id = $1",
        [aiB],
      )
    ).rows[0].n,
    0,
  );
  assert.deepEqual(
    (await reviewsOf(db, versionIds["Q-A"])).map((r) => r.model),
    ["claude-opus-5-5"],
  );
});

test("a response from a model other than the reviewer model submits nothing (sync)", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  await seedItems(db);
  const ai = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const client = fakeClient(
    judge({ "Q-A": { blind: 1 }, "Q-B": { blind: 2 }, "N-1": {} }),
    { reportModel: "claude-haiku-5-5" },
  );
  const summary = await runReview({
    db,
    anthropic: client,
    reviewer: ai,
    mode: "sync",
    concurrency: 1,
  });
  assert.equal(summary.approved + summary.rejected, 0);
  assert.equal(summary.skipped.model_mismatch, 3);
  assert.equal(allItemsSkipped(summary), true);
  assert.equal(
    (await db.query("select count(*)::int n from gate.reviews")).rows[0].n,
    0,
  );
});

test("a response from a model other than the reviewer model submits nothing (batch)", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  await seedItems(db);
  const ai = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const client = fakeClient(
    judge({ "Q-A": { blind: 1 }, "Q-B": { blind: 2 }, "N-1": {} }),
    { reportModel: "claude-haiku-5-5" },
  );
  const summary = await runReview({
    db,
    anthropic: client,
    reviewer: ai,
    mode: "batch",
    pollIntervalMs: 0,
    sleep: async () => {},
  });
  assert.equal(summary.approved + summary.rejected, 0);
  assert.equal(summary.skipped.model_mismatch, 3);
  assert.equal(
    (await db.query("select count(*)::int n from gate.reviews")).rows[0].n,
    0,
  );
});

test("dry run makes zero client calls and submits nothing", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  const { itemIds, versionIds } = await seedItems(db);
  const ai = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const client = fakeClient(
    judge({ "Q-A": { blind: 1 }, "Q-B": { blind: 2 }, "N-1": {} }),
  );
  const summary = await runReview({
    db,
    reviewer: ai,
    dryRun: true,
    mode: "batch",
    anthropic: client,
  });
  assert.equal(client.calls.length, 0);
  assert.equal(client.batchesCreated.length, 0);
  assert.equal(summary.dryRun, true);
  assert.equal(summary.fetched, 3);
  assert.equal(summary.calls, 5); // two calls for each question, one for the note
  // The first queued item may be a note or a question; either preview carries no rationale.
  assert.ok(
    [SYSTEM_BLIND, SYSTEM_VERIFY_QUESTION, SYSTEM_VERIFY_NOTE].includes(
      summary.preview.system,
    ),
  );
  assert.ok(summary.preview.user.length > 0);
  assert.equal(summary.preview.user.includes("SECRET RATIONALE"), false);
  assert.equal((await reviewsOf(db, versionIds["Q-A"])).length, 0);
  assert.equal((await statusOf(db, itemIds["Q-A"])).status, "in_review");
});

test("the reviewer must be a verified ai_reviewer with a model", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  await seedItems(db);
  const human = await addMember(db, { role: "reviewer" });
  const unverified = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-haiku-5-5",
    verified: false,
  });
  for (const who of [human, unverified]) {
    await assert.rejects(
      runReview({
        db,
        anthropic: fakeClient(judge({})),
        reviewer: who,
        dryRun: true,
      }),
      /verified ai_reviewer/,
    );
  }
  await assert.rejects(
    db.query("insert into gate.members (user_id, role) values ($1, $2)", [
      crypto.randomUUID(),
      "ai_reviewer",
    ]),
    CHECK,
  );
});

// ---- errors: which stop the run and which skip one item ------------------------

// Counts the calls a client receives, then throws the given error for each.
const throwingClient = (make) => {
  const client = {
    calls: 0,
    messages: {
      create: async () => {
        client.calls += 1;
        throw make();
      },
    },
  };
  return client;
};

test("an authentication failure stops the run instead of skipping every item", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  await seedItems(db);
  const ai = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const client = throwingClient(
    () =>
      new Anthropic.AuthenticationError(
        401,
        undefined,
        "unauthorized",
        undefined,
      ),
  );
  await assert.rejects(
    runReview({
      db,
      anthropic: client,
      reviewer: ai,
      mode: "sync",
      concurrency: 1,
    }),
    /not authenticated/,
  );
  assert.equal(client.calls, 1);
  assert.equal(
    (await db.query("select count(*)::int n from gate.reviews")).rows[0].n,
    0,
  );
});

test("a permission failure stops the run", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  await seedItems(db);
  const ai = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const client = throwingClient(
    () =>
      new Anthropic.PermissionDeniedError(
        403,
        undefined,
        "forbidden",
        undefined,
      ),
  );
  await assert.rejects(
    runReview({
      db,
      anthropic: client,
      reviewer: ai,
      mode: "sync",
      concurrency: 1,
    }),
    /not permitted/,
  );
  assert.equal(client.calls, 1);
});

test("a not-found error (a bad model id) stops the run", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  await seedItems(db);
  const ai = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const client = throwingClient(
    () =>
      new Anthropic.NotFoundError(404, undefined, "model not found", undefined),
  );
  await assert.rejects(
    runReview({
      db,
      anthropic: client,
      reviewer: ai,
      mode: "sync",
      concurrency: 1,
    }),
    /not found/,
  );
  assert.equal(client.calls, 1);
});

test("a bad request on the first request stops the run: the request shape is wrong", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  await seedItems(db);
  const ai = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const client = throwingClient(
    () => new Anthropic.BadRequestError(400, undefined, "bad shape", undefined),
  );
  await assert.rejects(
    runReview({
      db,
      anthropic: client,
      reviewer: ai,
      mode: "sync",
      concurrency: 1,
    }),
    /malformed/,
  );
  assert.equal(client.calls, 1);
});

test("a bad request after the first request skips that item and the run goes on", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  await seedItems(db);
  const ai = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const base = fakeClient(
    judge({ "Q-A": { blind: 1 }, "Q-B": { blind: 2 }, "N-1": {} }),
  );
  let n = 0;
  const client = {
    messages: {
      create: async (params) => {
        n += 1;
        if (n === 2)
          throw new Anthropic.BadRequestError(
            400,
            undefined,
            "bad item",
            undefined,
          );
        return base.respond(params);
      },
    },
  };
  const summary = await runReview({
    db,
    anthropic: client,
    reviewer: ai,
    mode: "sync",
    concurrency: 1,
  });
  assert.equal(summary.skipped.error, 1);
  assert.equal(summary.approved, 2);
  assert.equal(allItemsSkipped(summary), false);
});

test("rate limits and server errors skip items; when every item is skipped the summary says so", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  await seedItems(db);
  const ai = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const limited = throwingClient(
    () => new Anthropic.RateLimitError(429, undefined, "slow down", undefined),
  );
  const summary = await runReview({
    db,
    anthropic: limited,
    reviewer: ai,
    mode: "sync",
    concurrency: 1,
  });
  assert.equal(summary.fetched, 3);
  assert.equal(summary.skipped.error, 3);
  assert.equal(allItemsSkipped(summary), true);
  const down = throwingClient(
    () => new Anthropic.InternalServerError(500, undefined, "down", undefined),
  );
  const again = await runReview({
    db,
    anthropic: down,
    reviewer: ai,
    mode: "sync",
    concurrency: 1,
  });
  assert.equal(again.skipped.error, 3);
});

test("a batch request rejected as malformed stops the run before anything is submitted", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  await seedItems(db);
  const ai = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const client = {
    messages: {
      batches: {
        create: async () => {
          throw new Anthropic.BadRequestError(
            400,
            undefined,
            "bad batch",
            undefined,
          );
        },
      },
    },
  };
  await assert.rejects(
    runReview({ db, anthropic: client, reviewer: ai, mode: "batch" }),
    /rejected the batch request/,
  );
});

test("reviewerTag also depends on the prompt version: a tag made without it is not this reviewer's", () => {
  const reviewer = crypto.randomUUID();
  const oldTag = createHash("sha256")
    .update(`${reviewer}|${MODEL}`)
    .digest("hex")
    .slice(0, 8);
  assert.equal(PROMPT_VERSION, "v2");
  assert.notEqual(reviewerTag(reviewer, MODEL), oldTag);
});

test("resume: a batch made from an older prompt version submits nothing; its results count as wrong_reviewer", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  const { versionIds } = await seedItems(db);
  const ai = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const client = fakeClient(
    judge({ "Q-A": { blind: 1 }, "Q-B": { blind: 2 }, "N-1": {} }),
  );
  const oldTag = createHash("sha256")
    .update(`${ai}|${MODEL}`)
    .digest("hex")
    .slice(0, 8);
  const requests = [
    ["Q-A", QUESTION_A],
    ["Q-B", QUESTION_B],
    ["N-1", NOTE_1],
  ].flatMap(([key, item]) =>
    requestsFor(MODEL, item.kind, item.body).map((req) => ({
      custom_id: customIdFor(versionIds[key], oldTag, req.suffix),
      params: req.params,
    })),
  );
  client.batches.set("msgbatch_old", requests);
  const summary = await runReview({
    db,
    anthropic: client,
    reviewer: ai,
    mode: "batch",
    resume: "msgbatch_old",
    pollIntervalMs: 0,
    sleep: async () => {},
  });
  assert.equal(summary.skipped.wrong_reviewer, 5);
  assert.equal(summary.approved + summary.rejected, 0);
  assert.equal(
    (await db.query("select count(*)::int n from gate.reviews")).rows[0].n,
    0,
  );
});

test("an out-of-range blind answer is skipped as invalid_answer, and the log names the version", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  const { versionIds } = await seedItems(db);
  const ai = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const logs = [];
  const saved = console.error;
  console.error = (...args) => logs.push(args.join(" "));
  let summary;
  try {
    summary = await runReview({
      db,
      anthropic: fakeClient(
        judge({ "Q-A": { blind: 9 }, "Q-B": { blind: 2 }, "N-1": {} }),
      ),
      reviewer: ai,
      mode: "sync",
      concurrency: 1,
    });
  } finally {
    console.error = saved;
  }
  assert.equal(summary.skipped.invalid_answer, 1);
  assert.equal(summary.approved, 2);
  assert.ok(
    logs.some(
      (line) =>
        line.includes(versionIds["Q-A"]) && line.includes("invalid_answer"),
    ),
    "log names the version and reason",
  );
  assert.equal((await reviewsOf(db, versionIds["Q-A"])).length, 0);
});

test("a fatal authentication error stops the run: a call already in flight is not followed by another", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  await seedItems(db, [QUESTION_A, QUESTION_B]);
  const ai = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const base = fakeClient(judge({ "Q-A": { blind: 1 }, "Q-B": { blind: 2 } }));
  let n = 0;
  let release;
  const gate = new Promise((r) => {
    release = r;
  });
  const client = {
    messages: {
      create: async (params) => {
        n += 1;
        if (n === 1)
          throw new Anthropic.AuthenticationError(
            401,
            undefined,
            "unauthorized",
            undefined,
          );
        if (n === 2) await gate; // the second worker's blind call is still in flight when the first fails
        return base.respond(params);
      },
    },
  };
  await assert.rejects(
    runReview({
      db,
      anthropic: client,
      reviewer: ai,
      mode: "sync",
      concurrency: 2,
    }),
    /not authenticated/,
  );
  const atFailure = n;
  release();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(
    n,
    atFailure,
    "the in-flight worker makes no further call after the stop",
  );
  assert.equal(
    (await db.query("select count(*)::int n from gate.reviews")).rows[0].n,
    0,
  );
});

test("a database permission failure during submit stops the other worker before its next call", async (t) => {
  const db = await freshDb();
  t.after(() => db.close());
  const { versionIds } = await seedItems(db, [QUESTION_A, QUESTION_B]);
  const ai = await addMember(db, {
    role: "ai_reviewer",
    model: "claude-opus-5-5",
  });
  const base = fakeClient(judge({ "Q-A": { blind: 1 }, "Q-B": { blind: 2 } }));
  let n = 0;
  let release;
  const gate = new Promise((r) => {
    release = r;
  });
  const client = {
    messages: {
      create: async (params) => {
        n += 1;
        const k = n;
        if (k === 2) await gate; // the second worker's blind call stays in flight until the first has failed
        if (k === 3)
          await db.query(
            "update gate.members set credential_verified_at = null where user_id = $1",
            [ai],
          ); // cut off mid-run
        return base.respond(params);
      },
    },
  };
  await assert.rejects(
    runReview({
      db,
      anthropic: client,
      reviewer: ai,
      mode: "sync",
      concurrency: 2,
    }),
    { code: "42501" },
  );
  const atFailure = n;
  release();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(
    n,
    atFailure,
    "no call is made after the database refused the reviewer",
  );
  assert.equal((await reviewsOf(db, versionIds["Q-A"])).length, 0);
  assert.equal((await reviewsOf(db, versionIds["Q-B"])).length, 0);
});
