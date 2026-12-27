#!/usr/bin/env node
// AI content reviewer. One run reviews the review-gate queue as exactly one AI reviewer member,
// and that member's model (gate.members.model) is the only model the run uses.
//
// Per item (see the prompts below):
//   question: call 1 "blind" sees only the stem and options, and answers. Call 2 "verify" sees the
//             keyed answer and its rationale and checks them.
//   note:     one "verify" call checks the card's core and trap statements.
// Decision: question approve iff blind answer = keyed answer, well_formed, key_correct,
// rationale_correct and explanations_correct; note approve iff factually_correct and trap_correct.
// Anything else rejects. A response from a model other than the member's own is never used.
// The submission goes through study_api.submit_ai_review, which enforces the gate rules.
//
// Usage:
//   node ops/ai-review.mjs --db <owner-url> --reviewer <member-uuid> [--limit N] [--mode sync|batch]
//        [--concurrency 4] [--dry-run] [--resume <batch-id>]
//
// The Anthropic client reads its credentials from the environment (ANTHROPIC_API_KEY, or an
// `ant auth login` profile). No key is accepted on the command line or logged.
// Stdout carries the batch id (batch mode) and one final JSON summary line. Logs go to stderr and
// hold identifiers and reasons only, never question or note text.

import Anthropic from "@anthropic-ai/sdk";
import pg from "pg";
import { createHash } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ownerUrl } from "./staging-owner.mjs";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MODES = ["sync", "batch"];
const AGENT_ROLE = "recall_ai_reviewer"; // Constant. The reviewer RPCs are granted to this role only.
const MAX_TOKENS = 16000; // Adaptive thinking at effort high shares this budget with the answer.
const SUMMARY_MAX = 3500;
const ISSUES_MAX = 1000;
const LIMIT_MAX = 500;
const CONCURRENCY_MAX = 16;
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const SKIP_REASONS = [
  "refusal",
  "max_tokens",
  "error",
  "stale",
  "model_mismatch",
  "wrong_reviewer",
  "invalid_answer",
];
const SUFFIXES = ["blind", "verify"];
// Bump this whenever a prompt changes. It is part of the reviewer tag, so a batch made from older prompts
// is counted as wrong_reviewer on --resume and its results are never submitted.
export const PROMPT_VERSION = "v2";

// The Batches API accepts custom_id only from this set, 1 to 64 characters. The id is
// `${versionId}_${tag}_${suffix}`: a uuid (hex and '-'), an 8-hex reviewer tag, and blind or verify.
export const CUSTOM_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

// Ties a batch result to the reviewer, model and prompt version that made the request, so --resume cannot mix them.
export const reviewerTag = (reviewer, model) =>
  createHash("sha256")
    .update(`${reviewer}|${model}|${PROMPT_VERSION}`)
    .digest("hex")
    .slice(0, 8);

export function customIdFor(versionId, tag, suffix) {
  const id = `${versionId}_${tag}_${suffix}`;
  if (!CUSTOM_ID_RE.test(id) || !SUFFIXES.includes(suffix))
    throw fail(
      `internal: custom_id does not match the Batches API rule: ${id.slice(0, 12)}...`,
    );
  return id;
}

// Splits from the right: the suffix, then the tag, and the rest is the version id.
export function parseCustomId(id) {
  if (typeof id !== "string" || !CUSTOM_ID_RE.test(id)) return null;
  const parts = id.split("_");
  const suffix = parts.pop();
  const tag = parts.pop();
  const versionId = parts.join("_");
  if (
    !SUFFIXES.includes(suffix) ||
    !/^[0-9a-f]{8}$/.test(tag ?? "") ||
    !UUID_RE.test(versionId)
  )
    return null;
  return { versionId, tag, suffix };
}

export const SYSTEM_BLIND = [
  "You are an exam-question reviewer for NEET PG, the Indian postgraduate medical entrance exam.",
  "You will see one single-best-answer multiple-choice question. Answer it from your own medical knowledge.",
  "Then judge whether the question is well formed: one clearly best option, a clear and complete stem, and no",
  "contradiction or defect that would make it unanswerable. Briefly describe any problem in issues; leave issues",
  "empty if there is none. Reply only with the JSON object requested.",
].join(" ");

export const SYSTEM_VERIFY_QUESTION = [
  "You are an exam-question reviewer for NEET PG.",
  "You will see a multiple-choice question as the student sees it after answering: its title, stem, every option",
  "with the explanation shown for that option, and the keyed answer.",
  "Check that the keyed answer is the single best option, that the rationale for the key is medically correct and",
  "supports the key, that every option explanation is accurate for its own option, and that the title does not",
  "mislead. Briefly describe any problem in issues; leave issues empty if there is none.",
  "Reply only with the JSON object requested.",
].join(" ");

export const SYSTEM_VERIFY_NOTE = [
  "You are a medical content reviewer for NEET PG concept cards.",
  "You will see a card with a core statement and a trap statement (a common mistake the card warns about).",
  "Check that the core statement is factually correct and that the trap statement is accurate.",
  "Briefly describe any problem in issues; leave issues empty if there is none.",
  "Reply only with the JSON object requested.",
].join(" ");

const ISSUES = { type: "string" };
export const SCHEMAS = {
  blind: {
    type: "object",
    properties: {
      answer_index: { type: "integer" },
      well_formed: { type: "boolean" },
      issues: ISSUES,
    },
    required: ["answer_index", "well_formed", "issues"],
    additionalProperties: false,
  },
  questionVerify: {
    type: "object",
    properties: {
      key_correct: { type: "boolean" },
      rationale_correct: { type: "boolean" },
      explanations_correct: { type: "boolean" },
      issues: ISSUES,
    },
    required: [
      "key_correct",
      "rationale_correct",
      "explanations_correct",
      "issues",
    ],
    additionalProperties: false,
  },
  noteVerify: {
    type: "object",
    properties: {
      factually_correct: { type: "boolean" },
      trap_correct: { type: "boolean" },
      issues: ISSUES,
    },
    required: ["factually_correct", "trap_correct", "issues"],
    additionalProperties: false,
  },
};

function fail(message) {
  const err = new Error(message);
  err.userError = true;
  return err;
}

const letter = (i) => LETTERS[i] ?? `#${i}`;
const optionsOf = (body) => (Array.isArray(body?.options) ? body.options : []);
const renderOptions = (body) =>
  optionsOf(body)
    .map((o, i) => `${letter(i)}. ${String(o?.text ?? "")}`)
    .join("\n");
const isQuestion = (body) => Array.isArray(body?.options);

// The blind prompt carries the stem and option texts only: never answerIndex, never any rationale.
export function buildBlindPrompt(body) {
  return {
    system: SYSTEM_BLIND,
    text: [
      "Question stem:",
      String(body.stem ?? ""),
      "",
      "Options:",
      renderOptions(body),
      "",
      "Reply with answer_index (zero-based: A=0, B=1, C=2, ...) for the single best option, well_formed, and issues.",
    ].join("\n"),
  };
}

// Verify prompt. Covers every field the student sees after answering a question: the title (when the
// body has one), the stem, each option text with its own explanation, the keyed letter, and the overall
// rationale (when the body has one). A note shows its title, core and trap, the only text a card displays.
export function buildVerifyPrompt(
  body,
  kind = isQuestion(body) ? "question" : "note",
) {
  if (kind === "question") {
    const key = body.answerIndex;
    const overall =
      typeof body.rationale === "string" ? body.rationale.trim() : "";
    const lines = [];
    if (typeof body.title === "string" && body.title.trim())
      lines.push(`Title: ${body.title.trim()}`, "");
    lines.push(
      "Question stem:",
      String(body.stem ?? ""),
      "",
      "Options, each with the explanation shown for it:",
    );
    optionsOf(body).forEach((o, i) => {
      lines.push(
        `${letter(i)}. ${String(o?.text ?? "")}`,
        `   Explanation: ${String(o?.rationale ?? "").trim() || "(none supplied)"}`,
      );
    });
    lines.push("", `Keyed answer: ${letter(key)} (index ${key}).`);
    if (overall) lines.push("", "Overall rationale:", overall);
    if (typeof body.core === "string" && typeof body.trap === "string") {
      lines.push(
        "",
        "Concept card core:",
        body.core,
        "Concept card trap:",
        body.trap,
      );
    }
    lines.push(
      "",
      "Reply with key_correct, rationale_correct, explanations_correct, and issues.",
    );
    return { system: SYSTEM_VERIFY_QUESTION, text: lines.join("\n") };
  }
  return {
    system: SYSTEM_VERIFY_NOTE,
    text: [
      "Concept card:",
      `Title: ${String(body.title ?? "")}`,
      `Core: ${String(body.core ?? "")}`,
      `Trap: ${String(body.trap ?? "")}`,
      "",
      "Reply with factually_correct, trap_correct, and issues.",
    ].join("\n"),
  };
}

function buildParams(model, { system, text }, schema) {
  return {
    model,
    max_tokens: MAX_TOKENS,
    thinking: { type: "adaptive" },
    output_config: { effort: "high", format: { type: "json_schema", schema } },
    system,
    messages: [{ role: "user", content: text }],
  };
}

// The calls one item needs, in order. Questions get blind then verify; notes get verify only.
export function requestsFor(model, kind, body) {
  if (kind === "question") {
    return [
      {
        suffix: "blind",
        schema: SCHEMAS.blind,
        params: buildParams(model, buildBlindPrompt(body), SCHEMAS.blind),
      },
      {
        suffix: "verify",
        schema: SCHEMAS.questionVerify,
        params: buildParams(
          model,
          buildVerifyPrompt(body, "question"),
          SCHEMAS.questionVerify,
        ),
      },
    ];
  }
  return [
    {
      suffix: "verify",
      schema: SCHEMAS.noteVerify,
      params: buildParams(
        model,
        buildVerifyPrompt(body, "note"),
        SCHEMAS.noteVerify,
      ),
    },
  ];
}

function hasExactly(value, schema) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = Object.keys(value).sort();
  const wanted = [...schema.required].sort();
  if (keys.length !== wanted.length || keys.some((k, i) => k !== wanted[i]))
    return false;
  return wanted.every((k) => {
    const t = schema.properties[k].type;
    const v = value[k];
    if (t === "integer") return Number.isInteger(v);
    if (t === "boolean") return typeof v === "boolean";
    return typeof v === "string";
  });
}

// The response must come from the member's own model: exactly that id, or a dated snapshot of it
// (`${model}-...`). Without a member model nothing matches, so the response is not trusted.
export function modelMatches(responseModel, memberModel) {
  if (!memberModel || typeof responseModel !== "string") return false;
  // Exact id, or a dated snapshot of it (claude-opus-5-5-20261001). Nothing else counts as the same model.
  return (
    responseModel === memberModel ||
    new RegExp(
      `^${memberModel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-\\d{8}$`,
    ).test(responseModel)
  );
}

// Parses one response. Refusal and max_tokens are reported as skips, never as reviews.
export function parseMessage(message, schema, memberModel) {
  if (!message) return { ok: false, reason: "error" };
  if (!modelMatches(message.model, memberModel))
    return { ok: false, reason: "model_mismatch" };
  if (message.stop_reason === "refusal")
    return { ok: false, reason: "refusal" };
  if (message.stop_reason === "max_tokens")
    return { ok: false, reason: "max_tokens" };
  const block = (message.content ?? []).find((b) => b.type === "text");
  if (!block) return { ok: false, reason: "error" };
  let value;
  try {
    value = JSON.parse(block.text);
  } catch {
    return { ok: false, reason: "error" };
  }
  if (!hasExactly(value, schema)) return { ok: false, reason: "error" };
  return { ok: true, value };
}

export function decide(kind, body, blind, verify) {
  if (kind === "question") {
    const ok =
      !!blind &&
      blind.answer_index === body.answerIndex &&
      blind.well_formed === true &&
      verify.key_correct === true &&
      verify.rationale_correct === true &&
      verify.explanations_correct === true;
    return ok ? "approve" : "reject";
  }
  return verify.factually_correct === true && verify.trap_correct === true
    ? "approve"
    : "reject";
}

const clip = (s) => {
  const t = typeof s === "string" ? s.trim() : "";
  return (t || "(none)").slice(0, ISSUES_MAX);
};

// The compact rationale stored with the review. Model id, each answer, each boolean and the issues.
export function summarise({ model, kind, body, blind, verify, decision }) {
  const lines = [`model: ${model}`, `decision: ${decision}`];
  if (kind === "question") {
    lines.push(
      `blind answer: ${letter(blind.answer_index)} (index ${blind.answer_index}); keyed answer: ${letter(body.answerIndex)} (index ${body.answerIndex})`,
      `well_formed: ${blind.well_formed}; key_correct: ${verify.key_correct}; rationale_correct: ${verify.rationale_correct}; explanations_correct: ${verify.explanations_correct}`,
      `blind issues: ${clip(blind.issues)}`,
      `verify issues: ${clip(verify.issues)}`,
    );
  } else {
    lines.push(
      `factually_correct: ${verify.factually_correct}; trap_correct: ${verify.trap_correct}`,
      `issues: ${clip(verify.issues)}`,
    );
  }
  return lines.join("\n").slice(0, SUMMARY_MAX);
}

// Pure: turns parsed calls into a submission or a skip. Only the model's own blind answer is submitted.
export function evaluate({ model, kind, body, parsed }) {
  for (const r of Object.values(parsed)) {
    if (!r.ok) return { action: "skip", reason: r.reason };
  }
  const verify = parsed.verify.value;
  if (kind === "question") {
    const blind = parsed.blind.value;
    const n = optionsOf(body).length;
    if (
      !Number.isInteger(blind.answer_index) ||
      blind.answer_index < 0 ||
      blind.answer_index >= n
    ) {
      // The database requires an in-range answer, so this item cannot be submitted as either decision.
      return {
        action: "skip",
        reason: "invalid_answer",
        detail: `blind answer ${blind.answer_index} is not one of ${n} options`,
      };
    }
    const decision = decide(kind, body, blind, verify);
    return {
      action: "submit",
      decision,
      answer: blind.answer_index,
      rationale: summarise({ model, kind, body, blind, verify, decision }),
    };
  }
  const decision = decide(kind, body, null, verify);
  return {
    action: "submit",
    decision,
    answer: null,
    rationale: summarise({ model, kind, body, blind: null, verify, decision }),
  };
}

async function inTransaction(conn, fn) {
  await conn.query("begin");
  try {
    const out = await fn();
    await conn.query("commit");
    return out;
  } catch (err) {
    await conn.query("rollback").catch(() => {});
    throw err;
  }
}

// Runs fn inside one transaction as the reviewer. The role is a constant in this file, never input.
async function asReviewer(conn, reviewer, fn) {
  return inTransaction(conn, async () => {
    await conn.query(`set local role ${AGENT_ROLE}`);
    await conn.query(
      "select set_config('request.jwt.claims', json_build_object('sub', $1::text)::text, true)",
      [reviewer],
    );
    return fn();
  });
}

// A pg.Pool gives each operation its own connection; a single client (or PGlite) is used directly.
async function withConnection(db, fn) {
  if (db instanceof pg.Pool) {
    const c = await db.connect();
    c.on("error", () => {}); // a dropped connection fails the query in hand, not the process
    try {
      return await fn(c);
    } finally {
      c.release();
    }
  }
  return fn(db);
}

// Owner read of the reviewer's model. The model is never taken from the command line.
export async function reviewerModel(db, reviewer) {
  const { rows } = await db.query(
    "select role, model, credential_verified_at from gate.members where user_id = $1",
    [reviewer],
  );
  const r = rows[0];
  if (!r || r.role !== "ai_reviewer" || !r.credential_verified_at || !r.model) {
    throw fail(
      "The reviewer must be a verified ai_reviewer member with a model.",
    );
  }
  return r.model;
}

export async function fetchQueue(db, reviewer, limit) {
  return withConnection(db, (c) =>
    asReviewer(
      c,
      reviewer,
      async () =>
        (
          await c.query(
            "select item_id, version_id, kind, tier, body from study_api.ai_review_queue($1)",
            [limit],
          )
        ).rows,
    ),
  );
}

// 'ok' when recorded, 'stale' when the item is no longer in review (SQLSTATE 55000).
export async function submitReview(
  db,
  reviewer,
  versionId,
  decision,
  rationale,
  answer,
) {
  return withConnection(db, (c) =>
    asReviewer(c, reviewer, () =>
      c.query(
        "select study_api.submit_ai_review($1::uuid, $2, $3, $4::integer)",
        [versionId, decision, rationale, answer],
      ),
    ),
  ).then(
    () => "ok",
    (err) => {
      if (err.code === "55000") return "stale";
      throw err;
    },
  );
}

function errorReason(err) {
  if (err instanceof Anthropic.RateLimitError) return "rate limited";
  if (err instanceof Anthropic.APIError)
    return `api status ${err.status ?? "unknown"}`;
  return "unexpected error";
}

// Errors that affect every request in the run: a bad key, a key without access, or a bad model or batch id.
// They stop the run. Returns the message to show, or null for any other error.
export function fatalMessage(err) {
  if (err instanceof Anthropic.AuthenticationError)
    return "The Anthropic client is not authenticated: set ANTHROPIC_API_KEY or sign in with `ant auth login`.";
  if (err instanceof Anthropic.PermissionDeniedError)
    return "The Anthropic key is not permitted to make this request. Check the key and its access to the reviewer model.";
  if (err instanceof Anthropic.NotFoundError)
    return "Anthropic reported not found: check the reviewer model id in gate.members, or the batch id for --resume.";
  return null;
}

// state: {dispatched, stopped}. dispatched counts requests sent in this run. stopped is set by a fatal error.
async function syncOutcome(client, params, schema, state) {
  const isFirst = state.dispatched === 0;
  state.dispatched += 1;
  try {
    return parseMessage(
      await client.messages.create(params),
      schema,
      params.model,
    );
  } catch (err) {
    const fatal = fatalMessage(err);
    if (fatal) {
      state.stopped = true;
      throw fail(fatal);
    }
    // A 400 on the first request means the request shape is wrong, which every item would share.
    if (err instanceof Anthropic.BadRequestError && isFirst) {
      state.stopped = true;
      throw fail(
        `Anthropic rejected the first request as malformed (400). The request shape is wrong; the run stopped and submitted nothing further.`,
      );
    }
    return { ok: false, reason: "error", detail: errorReason(err) };
  }
}

// Batch endpoint calls: fatal errors and a malformed batch stop the run with a clear message.
async function batchCall(fn) {
  try {
    return await fn();
  } catch (err) {
    const fatal = fatalMessage(err);
    if (fatal) throw fail(fatal);
    if (err instanceof Anthropic.BadRequestError)
      throw fail(
        "Anthropic rejected the batch request (400). Nothing further was submitted.",
      );
    throw err;
  }
}

async function mapLimit(items, limit, state, fn) {
  let next = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (next < items.length && !state.stopped) {
        const i = next++;
        await fn(items[i], i);
      }
    },
  );
  await Promise.all(workers);
}

// True when the run fetched items and none of them was approved or rejected. The CLI exits non-zero then.
export function allItemsSkipped(summary) {
  return summary.fetched > 0 && summary.approved + summary.rejected === 0;
}

function validate({ reviewer, limit, mode, concurrency, resume }) {
  if (!UUID_RE.test(reviewer ?? ""))
    throw fail("--reviewer must be the AI reviewer member UUID.");
  if (!Number.isInteger(limit) || limit < 1 || limit > LIMIT_MAX)
    throw fail(`--limit must be an integer from 1 to ${LIMIT_MAX}.`);
  if (!MODES.includes(mode)) throw fail("--mode must be sync or batch.");
  if (
    !Number.isInteger(concurrency) ||
    concurrency < 1 ||
    concurrency > CONCURRENCY_MAX
  ) {
    throw fail(
      `--concurrency must be an integer from 1 to ${CONCURRENCY_MAX}.`,
    );
  }
  if (resume && mode !== "batch")
    throw fail("--resume applies to batch mode only.");
}

// Runs one review pass. db: pg.Pool, pg.Client or a PGlite-like object, connected as the owner.
// anthropic: an Anthropic client (not needed for dryRun). Returns the summary object.
export async function runReview({
  db,
  anthropic,
  reviewer,
  limit = 100,
  mode = "batch",
  concurrency = 4,
  dryRun = false,
  resume = null,
  pollIntervalMs = 60000,
  onBatch = () => {},
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
}) {
  validate({ reviewer, limit, mode, concurrency, resume });
  const model = await reviewerModel(db, reviewer);
  const rows = await fetchQueue(db, reviewer, limit);
  const summary = {
    reviewer,
    model,
    fetched: rows.length,
    approved: 0,
    rejected: 0,
    skipped: Object.fromEntries(SKIP_REASONS.map((r) => [r, 0])),
  };

  if (dryRun) {
    const calls = rows.reduce(
      (n, row) => n + requestsFor(model, row.kind, row.body).length,
      0,
    );
    const first = rows[0]
      ? requestsFor(model, rows[0].kind, rows[0].body)[0].params
      : null;
    return {
      ...summary,
      dryRun: true,
      calls,
      preview: first && {
        system: first.system,
        user: first.messages[0].content,
      },
    };
  }
  if (!anthropic)
    throw fail("An Anthropic client is required unless --dry-run is set.");

  // Submissions run one at a time: a single connection cannot hold two open transactions.
  let submitChain = Promise.resolve();
  const enqueueSubmit = (task) => {
    const p = submitChain.then(task);
    submitChain = p.catch(() => {});
    return p;
  };

  const finish = (row, parsed, state) => {
    const outcome = evaluate({ model, kind: row.kind, body: row.body, parsed });
    if (outcome.action === "skip") {
      summary.skipped[outcome.reason] += 1;
      console.error(
        `skip ${row.version_id}: ${outcome.reason}${outcome.detail ? ` (${outcome.detail})` : ""}`,
      );
      return undefined;
    }
    return enqueueSubmit(async () => {
      try {
        const result = await submitReview(
          db,
          reviewer,
          row.version_id,
          outcome.decision,
          outcome.rationale,
          outcome.answer,
        );
        if (result === "stale") {
          summary.skipped.stale += 1;
          console.error(`stale ${row.version_id}: no longer in review`);
        } else {
          summary[outcome.decision === "approve" ? "approved" : "rejected"] +=
            1;
        }
      } catch (err) {
        if (err.code === "42501") {
          // The reviewer is not permitted. Set the shared flag before throwing, so no other worker makes another call.
          state.stopped = true;
          throw err;
        }
        summary.skipped.error += 1;
        console.error(
          `skip ${row.version_id}: database rejected (${err.code ?? "error"})`,
        );
      }
    });
  };

  const state = { dispatched: 0, stopped: false };

  if (mode === "sync") {
    await mapLimit(rows, concurrency, state, async (row) => {
      const parsed = {};
      for (const req of requestsFor(model, row.kind, row.body)) {
        if (state.stopped) return; // A fatal error stopped the run: no further call for this item.
        parsed[req.suffix] = await syncOutcome(
          anthropic,
          req.params,
          req.schema,
          state,
        );
        if (!parsed[req.suffix].ok) break;
      }
      if (state.stopped) return;
      await finish(row, parsed, state);
    });
    return summary;
  }

  // Batch custom_ids carry this reviewer's tag, so a batch made by another reviewer or model is never submitted.
  const tag = reviewerTag(reviewer, model);
  let batchId = resume;
  const requests = rows.flatMap((row) =>
    requestsFor(model, row.kind, row.body).map((req) => ({
      custom_id: customIdFor(row.version_id, tag, req.suffix),
      params: req.params,
    })),
  );
  if (!batchId) {
    if (requests.length === 0) return summary;
    for (const r of requests)
      if (!CUSTOM_ID_RE.test(r.custom_id))
        throw fail("internal: a custom_id failed the Batches API rule.");
    const batch = await batchCall(() =>
      anthropic.messages.batches.create({ requests }),
    );
    batchId = batch.id;
  }
  onBatch(batchId);

  for (;;) {
    const batch = await batchCall(() =>
      anthropic.messages.batches.retrieve(batchId),
    );
    if (batch.processing_status === "ended") break;
    await sleep(pollIntervalMs);
  }

  // Only results carrying this reviewer's tag are kept. Anything else is counted and never submitted.
  const known = new Set(rows.map((r) => r.version_id));
  const results = new Map();
  const staleVersions = new Set();
  for await (const entry of await batchCall(() =>
    anthropic.messages.batches.results(batchId),
  )) {
    const id = parseCustomId(entry.custom_id);
    if (!id) {
      summary.skipped.error += 1;
      continue;
    }
    if (id.tag !== tag) {
      summary.skipped.wrong_reviewer += 1;
      continue;
    }
    // Results for versions that left the queue (e.g. reviewed in an earlier run) are stale.
    if (!known.has(id.versionId)) {
      staleVersions.add(id.versionId);
      continue;
    }
    results.set(entry.custom_id, entry.result);
  }
  summary.skipped.stale += staleVersions.size;

  for (const row of rows) {
    const parsed = {};
    for (const req of requestsFor(model, row.kind, row.body)) {
      const result = results.get(customIdFor(row.version_id, tag, req.suffix));
      parsed[req.suffix] = parseMessage(
        result?.type === "succeeded" ? result.message : null,
        req.schema,
        model,
      );
    }
    await finish(row, parsed, state);
  }
  return summary;
}

export function parseArgs(argv) {
  const opts = {
    db: null,
    reviewer: null,
    limit: 100,
    mode: "batch",
    concurrency: 4,
    dryRun: false,
    resume: null,
  };
  const takeValue = (i, flag) => {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--"))
      throw fail(`${flag} needs a value`);
    return v;
  };
  const int = (raw, flag) => {
    if (!/^\d+$/.test(raw)) throw fail(`${flag} must be a whole number`);
    return Number(raw);
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--db") opts.db = takeValue(i++, a);
    else if (a === "--reviewer") opts.reviewer = takeValue(i++, a);
    else if (a === "--limit") opts.limit = int(takeValue(i++, a), a);
    else if (a === "--mode") opts.mode = takeValue(i++, a);
    else if (a === "--concurrency")
      opts.concurrency = int(takeValue(i++, a), a);
    else if (a === "--resume") opts.resume = takeValue(i++, a);
    else if (a === "--dry-run") opts.dryRun = true;
    else throw fail(`unknown argument: ${a}`);
  }
  opts.db ??= process.env.STAGING_OWNER_DATABASE_URL;
  if (!opts.db)
    throw fail(
      "Set STAGING_OWNER_DATABASE_URL (owner connection URL), or pass --db.",
    );
  if (opts.resume !== null && !/^[A-Za-z0-9_-]{1,128}$/.test(opts.resume))
    throw fail("--resume must be a batch id.");
  validate({
    reviewer: opts.reviewer,
    limit: opts.limit,
    mode: opts.mode,
    concurrency: opts.concurrency,
    resume: opts.resume,
  });
  return opts;
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  let url;
  try {
    url = ownerUrl(opts.db);
  } catch (err) {
    throw fail(err.message);
  }
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    const summary = await runReview({
      db,
      anthropic: opts.dryRun ? null : new Anthropic(),
      reviewer: opts.reviewer,
      limit: opts.limit,
      mode: opts.mode,
      concurrency: opts.concurrency,
      dryRun: opts.dryRun,
      resume: opts.resume,
      onBatch: (id) => console.log(`batch ${id}`),
    });
    if (summary.dryRun && summary.preview) {
      console.log(
        `dry run: ${summary.fetched} items, ${summary.calls} calls would be sent; nothing sent or submitted`,
      );
      console.log(`first call system prompt:\n${summary.preview.system}`);
      console.log(`first call user content:\n${summary.preview.user}`);
    }
    console.log(JSON.stringify(summary));
    if (!summary.dryRun && allItemsSkipped(summary)) {
      console.error(
        `AI review: all ${summary.fetched} fetched items were skipped; see the skip lines above.`,
      );
      process.exitCode = 1;
    }
    return summary;
  } finally {
    await db.end();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main().catch((err) => {
    const sqlState = /^[0-9A-Z]{5}$/.test(err.code ?? "");
    console.error(
      err.userError
        ? err.message
        : sqlState
          ? `AI review stopped: database rejected operation (${err.code}).`
          : `AI review stopped: ${err.message}`,
    );
    process.exitCode = 1;
  });
}
