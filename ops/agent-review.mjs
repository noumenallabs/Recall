#!/usr/bin/env node
// File-based AI review: the same prompts, rules and gate path as ops/ai-review.mjs, but the model
// calls are made by an agent that reads and writes files (for example a Claude Code subagent running
// the reviewer member's model). No API key is needed here.
//
//   export  [--db URL] --reviewer UUID --dir DIR [--limit 500, up to 20000] [--per-file 25]
//           Writes the reviewer's queue: DIR/blind/NNN.json (questions, stem and options only),
//           DIR/notes/NNN.json (cards). Keys and full bodies go to DIR/.keys/, which agents never read.
//   reveal  --dir DIR --file NNN
//           Only after DIR/answers/NNN.json answers every question in blind/NNN.json: locks those
//           answers (hash) and writes DIR/verify/NNN.json with the key and every explanation.
//   submit  --db URL --reviewer UUID --dir DIR [--dry-run] [--exclude ref,ref]
//           (--exclude: refs left in review, e.g. an agent reported a slip in its locked answer)
//           Checks every answer and verdict, decides with the same rule as ai-review.mjs, and submits
//           through study_api.submit_ai_review as the reviewer. Items without a complete, valid
//           result (an agent skipped it, or the lock does not match) are left in review.
//
// Answer files:   [{"ref": "q0001", "answer_index": 2, "well_formed": true, "issues": ""}, ...]
// Verdict files:  verdicts/NNN.json    [{"ref": "q0001", "key_correct": true, "rationale_correct": true, "explanations_correct": true, "issues": ""}]
//                 verdicts/nNNN.json   [{"ref": "n0001", "factually_correct": true, "trap_correct": true, "issues": ""}]
// Any entry may instead be {"ref": "...", "skip": "reason"}; it is not submitted.
// Logs hold refs, counts and reasons only, never question text.
import pg from "pg";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ownerUrl } from "./staging-owner.mjs";
import {
  SYSTEM_BLIND,
  SYSTEM_VERIFY_QUESTION,
  SYSTEM_VERIFY_NOTE,
  SCHEMAS,
  buildBlindPrompt,
  buildVerifyPrompt,
  decide,
  summarise,
  fetchQueue,
  submitReview,
  reviewerModel,
} from "./ai-review.mjs";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILE_RE = /^\d{3}$/;
const sha = (s) => createHash("sha256").update(s).digest("hex");
const exists = (p) =>
  access(p).then(
    () => true,
    () => false,
  );
const readJson = async (p) => JSON.parse(await readFile(p, "utf8"));

function fail(message) {
  const err = new Error(message);
  err.userError = true;
  return err;
}

// Same shape rule as ai-review.mjs: exactly the schema's keys (plus ref), with the right types.
export function validResult(value, schema) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = Object.keys(value)
    .filter((k) => k !== "ref")
    .sort();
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

const byRef = (list) =>
  new Map(
    (Array.isArray(list) ? list : [])
      .filter((x) => x && typeof x.ref === "string")
      .map((x) => [x.ref, x]),
  );
const pad = (n) => String(n).padStart(3, "0");

// More than the queue function's 500 at once: the same conditions as study_api.ai_review_queue
// (202612090400), read on the owner connection. Read-only; every submission still goes through the gate.
async function fetchQueueWide(pool, reviewer, limit) {
  const { rows } = await pool.query(
    `select i.id as item_id, v.id as version_id, i.kind, i.tier, v.body
    from gate.items i join gate.versions v on v.id = i.current_version_id join gate.status s on s.id = i.id
    where s.status = 'in_review' and i.purpose = 'normal' and i.quarantined_at is null and i.retired_at is null
      and not exists (select 1 from gate.reviews r where r.version_id = v.id and r.reviewer_id = $1)
    order by i.id limit $2`,
    [reviewer, limit],
  );
  return rows;
}

export async function exportQueue({
  db,
  reviewer,
  dir,
  limit = 500,
  perFile = 25,
}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 20000)
    throw fail("--limit must be 1 to 20000");
  const pool = new pg.Pool({ connectionString: ownerUrl(db), max: 2 });
  try {
    const model = await reviewerModel(pool, reviewer);
    const queue =
      limit <= 500
        ? await fetchQueue(pool, reviewer, limit)
        : await fetchQueueWide(pool, reviewer, limit);
    for (const d of [
      "blind",
      "notes",
      "answers",
      "verify",
      "verdicts",
      ".keys",
    ])
      await mkdir(path.join(dir, d), { recursive: true });
    const questions = queue.filter((r) => r.kind === "question");
    const notes = queue.filter((r) => r.kind !== "question");
    const keys = { reviewer, model, items: {} };
    const files = [];
    for (let i = 0; i < questions.length; i += perFile) {
      const name = pad(i / perFile + 1);
      const rows = questions.slice(i, i + perFile).map((r, j) => {
        const ref = `q${name}${pad(j + 1)}`;
        keys.items[ref] = {
          versionId: r.version_id,
          kind: "question",
          file: name,
          body: r.body,
        };
        return { ref, prompt: buildBlindPrompt(r.body).text };
      });
      await writeFile(
        path.join(dir, "blind", `${name}.json`),
        JSON.stringify(
          {
            instructions: SYSTEM_BLIND,
            schema: SCHEMAS.blind,
            questions: rows,
          },
          null,
          1,
        ),
      );
      files.push(name);
    }
    const noteFiles = [];
    for (let i = 0; i < notes.length; i += perFile) {
      const name = pad(i / perFile + 1);
      const rows = notes.slice(i, i + perFile).map((r, j) => {
        const ref = `n${name}${pad(j + 1)}`;
        keys.items[ref] = {
          versionId: r.version_id,
          kind: "note",
          file: `n${name}`,
          body: r.body,
        };
        return { ref, prompt: buildVerifyPrompt(r.body, "note").text };
      });
      await writeFile(
        path.join(dir, "notes", `${name}.json`),
        JSON.stringify(
          {
            instructions: SYSTEM_VERIFY_NOTE,
            schema: SCHEMAS.noteVerify,
            cards: rows,
          },
          null,
          1,
        ),
      );
      noteFiles.push(name);
    }
    await writeFile(path.join(dir, ".keys", "keys.json"), JSON.stringify(keys));
    await writeFile(path.join(dir, ".keys", "locks.json"), "{}");
    return {
      model,
      questions: questions.length,
      notes: notes.length,
      questionFiles: files,
      noteFiles,
    };
  } finally {
    await pool.end();
  }
}

export async function reveal({ dir, file }) {
  if (!FILE_RE.test(file ?? ""))
    throw fail("file must be three digits, e.g. 007");
  const keys = await readJson(path.join(dir, ".keys", "keys.json"));
  const blind = await readJson(path.join(dir, "blind", `${file}.json`));
  const answersPath = path.join(dir, "answers", `${file}.json`);
  if (!(await exists(answersPath)))
    throw fail(`write answers/${file}.json first`);
  const raw = await readFile(answersPath, "utf8");
  let answers;
  try {
    answers = byRef(JSON.parse(raw));
  } catch {
    throw fail(`answers/${file}.json is not valid JSON`);
  }
  const missing = blind.questions.filter((q) => {
    const a = answers.get(q.ref);
    return !a || (!a.skip && !validResult(a, SCHEMAS.blind));
  });
  if (missing.length)
    throw fail(
      `answers/${file}.json lacks a valid answer for ${missing.map((q) => q.ref).join(", ")}`,
    );
  const locksPath = path.join(dir, ".keys", "locks.json");
  const locks = await readJson(locksPath);
  if (locks[file] && locks[file] !== sha(raw))
    throw fail(
      `answers/${file}.json changed after it was revealed; it will not be used`,
    );
  locks[file] = sha(raw);
  await writeFile(locksPath, JSON.stringify(locks));
  const rows = blind.questions
    .filter((q) => !answers.get(q.ref).skip)
    .map((q) => ({
      ref: q.ref,
      prompt: buildVerifyPrompt(keys.items[q.ref].body, "question").text,
    }));
  await writeFile(
    path.join(dir, "verify", `${file}.json`),
    JSON.stringify(
      {
        instructions: SYSTEM_VERIFY_QUESTION,
        schema: SCHEMAS.questionVerify,
        questions: rows,
      },
      null,
      1,
    ),
  );
  return { file, revealed: rows.length };
}

export async function submit({
  db,
  reviewer,
  dir,
  dryRun = false,
  exclude = "",
}) {
  const held = new Set(String(exclude).split(",").filter(Boolean));
  const keys = await readJson(path.join(dir, ".keys", "keys.json"));
  if (keys.reviewer !== reviewer)
    throw fail("this directory was exported for another reviewer");
  const locks = await readJson(path.join(dir, ".keys", "locks.json"));
  const load = async (sub, name) => {
    const p = path.join(dir, sub, `${name}.json`);
    if (!(await exists(p))) return { map: new Map(), raw: null };
    const raw = await readFile(p, "utf8");
    try {
      return { map: byRef(JSON.parse(raw)), raw };
    } catch {
      return { map: new Map(), raw };
    }
  };
  const pool = dryRun
    ? null
    : new pg.Pool({ connectionString: ownerUrl(db), max: 2 });
  const out = { approve: 0, reject: 0, stale: 0, skipped: {} };
  const skip = (reason) => {
    out.skipped[reason] = (out.skipped[reason] ?? 0) + 1;
  };
  const cache = new Map();
  const get = async (sub, name) => {
    const k = `${sub}/${name}`;
    if (!cache.has(k)) cache.set(k, await load(sub, name));
    return cache.get(k);
  };
  try {
    if (pool && (await reviewerModel(pool, reviewer)) !== keys.model)
      throw fail("the reviewer model changed since export");
    for (const [ref, item] of Object.entries(keys.items)) {
      if (held.has(ref)) {
        skip("excluded");
        continue;
      }
      let decision,
        rationale,
        answer = null;
      if (item.kind === "question") {
        const a = await get("answers", item.file);
        const v = await get("verdicts", item.file);
        const blind = a.map.get(ref);
        const verify = v.map.get(ref);
        if (!a.raw || locks[item.file] !== sha(a.raw)) {
          skip("not_revealed_or_changed");
          continue;
        }
        if (!blind || blind.skip || !verify || verify.skip) {
          skip(blind?.skip || verify?.skip ? "agent_skipped" : "missing");
          continue;
        }
        if (
          !validResult(blind, SCHEMAS.blind) ||
          !validResult(verify, SCHEMAS.questionVerify)
        ) {
          skip("invalid");
          continue;
        }
        const n = Array.isArray(item.body.options)
          ? item.body.options.length
          : 0;
        if (blind.answer_index < 0 || blind.answer_index >= n) {
          skip("invalid_answer");
          continue;
        }
        decision = decide("question", item.body, blind, verify);
        answer = blind.answer_index;
        rationale = summarise({
          model: keys.model,
          kind: "question",
          body: item.body,
          blind,
          verify,
          decision,
        });
      } else {
        const v = await get("verdicts", item.file);
        const verify = v.map.get(ref);
        if (!verify || verify.skip) {
          skip(verify?.skip ? "agent_skipped" : "missing");
          continue;
        }
        if (!validResult(verify, SCHEMAS.noteVerify)) {
          skip("invalid");
          continue;
        }
        decision = decide("note", item.body, null, verify);
        rationale = summarise({
          model: keys.model,
          kind: "note",
          body: item.body,
          blind: null,
          verify,
          decision,
        });
      }
      if (dryRun) {
        out[decision] += 1;
        continue;
      }
      const r = await submitReview(
        pool,
        reviewer,
        item.versionId,
        decision,
        rationale,
        answer,
      );
      if (r === "stale") out.stale += 1;
      else out[decision] += 1;
    }
  } finally {
    await pool?.end();
  }
  return out;
}

export function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  const opts = { cmd };
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === "--dry-run") {
      opts.dryRun = true;
      continue;
    }
    const k = {
      "--db": "db",
      "--reviewer": "reviewer",
      "--dir": "dir",
      "--limit": "limit",
      "--per-file": "perFile",
      "--file": "file",
      "--exclude": "exclude",
    }[a];
    if (!k || rest[i + 1] === undefined)
      throw fail(`unknown or incomplete option ${a}`);
    opts[k] = ["limit", "perFile"].includes(k) ? Number(rest[++i]) : rest[++i];
  }
  if (!["export", "reveal", "submit"].includes(cmd))
    throw fail("command must be export, reveal or submit");
  opts.db ??= process.env.STAGING_OWNER_DATABASE_URL; // like apply-migrations.mjs; never printed
  if (!opts.dir) throw fail("--dir is required");
  if (cmd !== "reveal" && !UUID_RE.test(opts.reviewer ?? ""))
    throw fail("--reviewer must be a member uuid");
  if (cmd !== "reveal" && !opts.dryRun && !opts.db)
    throw fail("--db is required");
  return opts;
}

export async function main(argv = process.argv.slice(2)) {
  try {
    const o = parseArgs(argv);
    const r =
      o.cmd === "export"
        ? await exportQueue(o)
        : o.cmd === "reveal"
          ? await reveal(o)
          : await submit(o);
    console.log(JSON.stringify(r));
  } catch (err) {
    console.error(
      err.userError ? err.message : `failed: ${err.code ?? ""} ${err.message}`,
    );
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
)
  await main();
