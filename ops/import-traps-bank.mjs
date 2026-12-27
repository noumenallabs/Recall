#!/usr/bin/env node
// Imports the normalised Traps question bank into the review gate.
//
// Step 1 upserts the selected concepts (traps.upsert_concepts, chunks of 1,000).
// Step 2 sends one draft packet per concept (study_api.import_draft_packet):
// its card note, then its questions. Packet keys come from the conceptId, so
// re-running any selection is idempotent (the RPC reports unchanged entries).
//
// Usage:
//   node ops/import-traps-bank.mjs --db <postgres-url> --agent <agent-member-uuid> \
//     [--subjects Medicine,Pathology] [--concepts MED-x,MED-y] [--dry-run]
//
// Notes:
// - Question text and answers are never printed.

import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import pg from "pg";
import { authoredAnswer } from "../lib/exam-format.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const NORMALISED_DIR = path.resolve(here, "../data/content/normalized");
const CONCEPTS_PATH = path.join(NORMALISED_DIR, "concepts.json");
// One JSONL file per subject (questions/ANA.jsonl, ...), so no file nears GitHub's size limit.
const QUESTIONS_DIR = path.join(NORMALISED_DIR, "questions");

const PACKET_SIZE = 250;
// Questions carrying one of these flags stay out of the review gate until the flag is cleared
// (ChatGPT's own holds, and repeats of a question already in the bank).
const HOLD_FLAGS = new Set(["held_clinical", "held_editorial", "duplicate"]);
const REVIEW_ONLY_FLAGS = [
  "key_doubtful",
  "multi_key",
  "image_ref",
  "chatgpt_clinical_gate",
];
const FLAG_RE = /^[a-z][a-z0-9_]{0,63}$/;
const UPSERT_CHUNK = 1000;

const ITEM_ID_RE = /^[A-Za-z0-9][A-Za-z0-9-]{1,79}$/;
const PACKET_KEY_RE = /^[a-z0-9][a-z0-9-]{2,79}$/;
const CONCEPT_ID_RE = /^[A-Z]{3}-[a-z0-9-]{1,72}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HTTPS_RE = /^https:\/\/\S+$/;

const USAGE = `Usage:
  node ops/import-traps-bank.mjs --db <postgres-url> --agent <agent-member-uuid> \\
    [--subjects Medicine,Pathology] [--concepts MED-x,MED-y] [--dry-run]

Options:
  --db <url>         Postgres connection URL (not needed with --dry-run)
  --agent <uuid>     Agent member UUID that the import runs as (not needed with --dry-run)
  --subjects <list>  Comma-separated subject names to import (default: all)
  --concepts <list>  Comma-separated conceptIds to import (default: all)
  --batch <code>     Only one source batch's packets: W01, W02, ... or base (the original bank)
  --dry-run          Validate the bank and print counts; do not connect
  --help             Show this message

Each concept is its own packet, so re-running any selection is safe.`;

function fail(message) {
  const err = new Error(message);
  err.userError = true;
  return err;
}

export async function loadBank({
  concepts = CONCEPTS_PATH,
  questionsDir = QUESTIONS_DIR,
} = {}) {
  const conceptRows = JSON.parse(await readFile(concepts, "utf8"));
  const files = (await readdir(questionsDir))
    .filter((f) => f.endsWith(".jsonl"))
    .sort();
  if (files.length === 0) throw fail(`no question files in ${questionsDir}`);
  const questionRows = [];
  for (const file of files) {
    const lines = (await readFile(path.join(questionsDir, file), "utf8")).split(
      "\n",
    );
    lines.forEach((line, i) => {
      if (line.trim() === "") return;
      try {
        questionRows.push(JSON.parse(line));
      } catch {
        throw fail(`questions/${file} line ${i + 1} is not valid JSON`);
      }
    });
  }
  return { concepts: conceptRows, questions: questionRows };
}

// Subject code used in packet keys: the conceptId prefix, lowercase (e.g. MED -> med).
function subjectCode(conceptId) {
  return conceptId.split("-")[0].toLowerCase();
}

function validConcept(c) {
  if (!c || typeof c !== "object") return "not an object";
  if (!CONCEPT_ID_RE.test(c.conceptId ?? ""))
    return "conceptId does not match the traps constraint";
  if (typeof c.subject !== "string" || !c.subject.trim())
    return "missing subject";
  if (
    typeof c.title !== "string" ||
    c.title.trim().length < 1 ||
    c.title.length > 80
  )
    return "title must be 1 to 80 characters";
  if (!Array.isArray(c.aliases) || c.aliases.some((a) => typeof a !== "string"))
    return "aliases must be strings";
  return null;
}

function conceptNote(c) {
  return {
    kind: "note",
    tier: "C",
    body: {
      itemId: `C-${c.conceptId}`,
      conceptId: c.conceptId,
      title: c.title,
      core: c.card.core,
      trap: c.card.trap,
      sourceIds: c.card.sourceIds ?? [],
      anchors: [],
    },
  };
}

function questionEntry(q) {
  const title =
    (q.provenance?.originalTitle ?? "").trim() || q.stem.trim().slice(0, 80);
  const tier =
    q.tier === "A" || q.tier === "B" || q.tier === "C" ? q.tier : "B";
  const anchors = (q.anchors ?? [])
    .filter((a) => a && typeof a.url === "string" && HTTPS_RE.test(a.url))
    .map((a) =>
      typeof a.locator === "string"
        ? { label: a.label, url: a.url, locator: a.locator }
        : { label: a.label, url: a.url },
    );
  return {
    kind: "question",
    tier,
    body: {
      itemId: q.id,
      conceptId: q.conceptId,
      title,
      stem: q.stem,
      options: q.options.map((o) => ({ text: o.text, rationale: o.rationale })),
      ...authoredAnswer(q).fields,
      anchors,
      flags: q.flags ?? [],
      flagNote: q.flagNote ?? "",
      provenance: q.provenance ?? {},
    },
  };
}

function validQuestion(q) {
  if (!q || typeof q !== "object") return "not an object";
  if (!ITEM_ID_RE.test(q.id ?? ""))
    return "id does not match the item id constraint";
  if (typeof q.stem !== "string" || !q.stem.trim()) return "empty stem";
  if (!Array.isArray(q.options) || q.options.length < 2)
    return "needs at least two options";
  if (
    q.options.some(
      (o) =>
        !o || typeof o.text !== "string" || typeof o.rationale !== "string",
    )
  )
    return "malformed option";
  if (!authoredAnswer(q))
    return "legacy answerIndex or versioned answerIndices is malformed";
  if (!Array.isArray(q.anchors)) return "anchors must be an array";
  return null;
}

// Builds the import plan from the bank. Pure: no database access.
// Returns {concepts, packets, skipped, stats}. Throws on unknown subjects or conceptIds.
export function buildEntries({
  concepts,
  questions,
  subjects = null,
  conceptIds = null,
  batch = null,
}) {
  const knownSubjects = new Set(concepts.map((c) => c.subject));
  if (subjects) {
    const byLower = new Set([...knownSubjects].map((s) => s.toLowerCase()));
    const unknown = subjects.filter((s) => !byLower.has(s.toLowerCase()));
    if (unknown.length)
      throw fail(
        `unknown subject(s): ${unknown.join(", ")}. Known: ${[...knownSubjects].sort().join(", ")}`,
      );
  }
  const knownIds = new Set(concepts.map((c) => c.conceptId));
  if (conceptIds) {
    const unknown = conceptIds.filter((id) => !knownIds.has(id));
    if (unknown.length)
      throw fail(`unknown conceptId(s): ${unknown.join(", ")}`);
  }

  const subjectSet = subjects
    ? new Set(subjects.map((s) => s.toLowerCase()))
    : null;
  const idSet = conceptIds ? new Set(conceptIds) : null;
  const skipped = [];
  const selected = [];
  for (const c of concepts) {
    if (subjectSet && !subjectSet.has(c.subject.toLowerCase())) continue;
    if (idSet && !idSet.has(c.conceptId)) continue;
    const problem = validConcept(c);
    if (problem) {
      skipped.push({
        id: c.conceptId ?? "(missing)",
        reason: `concept: ${problem}`,
      });
      continue;
    }
    selected.push(c);
  }
  const selectedIds = new Set(selected.map((c) => c.conceptId));

  const questionsByConcept = new Map();
  for (const q of questions) {
    if (!selectedIds.has(q.conceptId)) continue;
    const flags = q.flags === undefined ? [] : q.flags;
    if (
      !Array.isArray(flags) ||
      flags.some((f) => typeof f !== "string" || !FLAG_RE.test(f))
    ) {
      skipped.push({
        id: q.id ?? "(missing)",
        reason: "question: malformed flag list",
      });
      continue;
    }
    const held = flags.find((f) => HOLD_FLAGS.has(f));
    if (held) {
      skipped.push({
        id: q.id ?? "(missing)",
        reason: `question: held (${held})`,
      });
      continue;
    }
    const problem = validQuestion(q);
    if (problem) {
      skipped.push({ id: q.id ?? "(missing)", reason: `question: ${problem}` });
      continue;
    }
    if (!questionsByConcept.has(q.conceptId))
      questionsByConcept.set(q.conceptId, []);
    questionsByConcept.get(q.conceptId).push(q);
  }

  // Per subject code: notes then questions, in conceptId order, packed in batches.
  const orderedConcepts = [...selected].sort((x, y) =>
    x.conceptId < y.conceptId ? -1 : x.conceptId > y.conceptId ? 1 : 0,
  );
  const bySubjectCode = new Map();
  for (const c of orderedConcepts) {
    const code = subjectCode(c.conceptId);
    if (!bySubjectCode.has(code)) bySubjectCode.set(code, []);
    bySubjectCode.get(code).push(c);
  }

  const packets = [];
  const noteEntries = new Map();
  for (const c of orderedConcepts) {
    if (
      c.card === undefined ||
      c.card === null ||
      typeof c.card.core !== "string" ||
      !c.card.core.trim() ||
      typeof c.card.trap !== "string"
    ) {
      skipped.push({
        id: c.conceptId,
        reason: "concept: card missing core or trap; note skipped",
      });
      continue;
    }
    if (!ITEM_ID_RE.test(`C-${c.conceptId}`)) {
      skipped.push({
        id: c.conceptId,
        reason: "card note itemId too long; note skipped",
      });
      continue;
    }
    noteEntries.set(c.conceptId, conceptNote(c));
  }

  let droppedAnchors = 0;
  for (const q of [...questionsByConcept.values()].flat()) {
    droppedAnchors += (q.anchors ?? []).filter(
      (a) => !(a && typeof a.url === "string" && HTTPS_RE.test(a.url)),
    ).length;
  }

  for (const [code, list] of bySubjectCode) {
    const entries = []; // {conceptId, kind, tier, body}
    for (const c of list) {
      const note = noteEntries.get(c.conceptId);
      if (note) entries.push({ conceptId: c.conceptId, ...note });
      for (const q of questionsByConcept.get(c.conceptId) ?? []) {
        entries.push({ conceptId: c.conceptId, ...questionEntry(q) });
      }
    }
    // One packet per concept and source batch. The original bank keeps its keys
    // (traps-<conceptId>); questions from a later batch (provenance.batch, e.g. W01) get
    // their own packet (traps-<conceptId>-w01), because an imported packet can never grow.
    // A concept's note travels with the batch that created the concept. Any selection
    // re-imports idempotently.
    const conceptBatch = new Map(
      list.map((c) => [c.conceptId, (c.provenance?.batch ?? "").toLowerCase()]),
    );
    const byPacket = new Map();
    for (const e of entries) {
      const batch =
        e.kind === "note"
          ? (conceptBatch.get(e.conceptId) ?? "")
          : (e.body.provenance?.batch ?? "").toLowerCase();
      const id = `${e.conceptId}\u0000${batch}`;
      if (!byPacket.has(id))
        byPacket.set(id, { conceptId: e.conceptId, batch, items: [] });
      byPacket.get(id).items.push(e);
    }
    for (const {
      conceptId,
      batch: source,
      items: batch,
    } of byPacket.values()) {
      if (batch.length > PACKET_SIZE)
        throw fail(`concept ${conceptId} has more than ${PACKET_SIZE} entries`);
      const base = `traps-${conceptId.toLowerCase()}`;
      let key = source ? `${base}-${source}` : base;
      if (!PACKET_KEY_RE.test(key))
        key = `traps-${createHash("sha256")
          .update(conceptId + (source ? `/${source}` : ""))
          .digest("hex")
          .slice(0, 24)}`;
      packets.push({
        key,
        subjectCode: code,
        conceptIds: [conceptId],
        source,
        entries: batch.map((e) => ({
          kind: e.kind,
          tier: e.tier,
          body: e.body,
        })),
        questionCount: batch.filter((e) => e.kind === "question").length,
        noteCount: batch.filter((e) => e.kind === "note").length,
      });
    }
  }

  // --batch W01: only that batch's packets (and the concepts they touch); --batch base: only the original bank's.
  if (batch) {
    const want = batch.toLowerCase() === "base" ? "" : batch.toLowerCase();
    const kept = packets.filter((p) => p.source === want);
    packets.length = 0;
    packets.push(...kept);
  }
  const touched = new Set(packets.flatMap((p) => p.conceptIds));
  const upserts = selected
    .filter((c) => !batch || touched.has(c.conceptId))
    .map((c) => ({
      conceptId: c.conceptId,
      subject: c.subject,
      title: c.title,
      aliases: c.aliases,
    }));
  const reviewOnly = packets
    .flatMap(({ entries }) => entries)
    .filter(
      (e) =>
        e.kind === "question" &&
        REVIEW_ONLY_FLAGS.some((flag) => e.body.flags.includes(flag)),
    );
  const stats = {
    provisionalQuestionHolds: reviewOnly.length,
    provisionalHoldReasons: Object.fromEntries(
      REVIEW_ONLY_FLAGS.map((flag) => [
        flag,
        reviewOnly.filter((e) => e.body.flags.includes(flag)).length,
      ]),
    ),
    concepts: upserts.length,
    notes: packets.reduce((n, p) => n + p.noteCount, 0),
    questions: packets.reduce((n, p) => n + p.questionCount, 0),
    packets: packets.length,
    droppedAnchors,
    skipped: skipped.length,
  };
  return { concepts: upserts, packets, skipped, stats };
}

// Runs the import against a pg-compatible client (pg.Client, or PGlite in tests).
// Each packet, and the concept upsert step, commit in their own transaction.
export async function importInto(client, plan, { agent } = {}) {
  if (!UUID_RE.test(agent ?? "")) throw fail("agent must be a member UUID");

  const asAgent = async () => {
    await client.query("set local role recall_agent");
    await client.query(
      "select set_config('request.jwt.claims', json_build_object('sub', $1::text)::text, true)",
      [agent],
    );
  };

  const upsertResults = { requested: 0, upserted: 0 };
  await client.query("begin");
  try {
    await asAgent();
    for (let i = 0; i < plan.concepts.length; i += UPSERT_CHUNK) {
      const chunk = plan.concepts.slice(i, i + UPSERT_CHUNK);
      upsertResults.requested += chunk.length;
      const { rows } = await client.query(
        "select traps.upsert_concepts($1::jsonb) as n",
        [JSON.stringify(chunk)],
      );
      upsertResults.upserted += Number(rows?.[0]?.n ?? chunk.length);
    }
    await client.query("commit");
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw fail(
      `concept upsert failed: ${err.code ?? ""} ${err.message}`.trim(),
    );
  }

  // Packets are all-or-nothing, so a key already in draft_packet_entries is a committed packet.
  // Look them up once so a resumed run doesn't spend a round trip on each one.
  let committed = new Set();
  try {
    const { rows } = await client.query(
      "select distinct packet_key from gate.draft_packet_entries where packet_key = any($1::text[])",
      [plan.packets.map((p) => p.key)],
    );
    committed = new Set(rows.map((r) => r.packet_key));
  } catch {
    // Without read access to the gate, fall back to asking the RPC about every packet.
  }

  const packets = [];
  for (const packet of plan.packets) {
    if (committed.has(packet.key)) {
      packets.push({
        key: packet.key,
        concepts: packet.conceptIds.length,
        notes: packet.noteCount,
        questions: packet.questionCount,
        inserted: 0,
        unchanged: packet.entries.length,
      });
      continue;
    }
    await client.query("begin");
    try {
      await asAgent();
      const { rows } = await client.query(
        "select * from study_api.import_draft_packet($1,$2::jsonb)",
        [packet.key, JSON.stringify(packet.entries)],
      );
      await client.query("commit");
      packets.push({
        key: packet.key,
        concepts: packet.conceptIds.length,
        notes: packet.noteCount,
        questions: packet.questionCount,
        inserted: Number(rows[0].inserted),
        unchanged: Number(rows[0].unchanged),
      });
    } catch (err) {
      await client.query("rollback").catch(() => {});
      // Stop at the first failure; committed packets are kept and re-running is safe.
      throw fail(
        `packet ${packet.key} failed: ${err.code ?? ""} ${err.message}`.trim(),
      );
    }
  }
  return {
    conceptsRequested: upsertResults.requested,
    conceptsUpserted: upsertResults.upserted,
    packets,
  };
}

function parseArgs(argv) {
  const opts = {
    db: null,
    agent: null,
    subjects: null,
    concepts: null,
    batch: null,
    dryRun: false,
    help: false,
  };
  const takeValue = (i, flag) => {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--"))
      throw fail(`${flag} needs a value`);
    return v;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") opts.help = true;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--db") opts.db = takeValue(i++, a);
    else if (a === "--agent") opts.agent = takeValue(i++, a);
    else if (a === "--subjects")
      opts.subjects = takeValue(i++, a)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    else if (a === "--batch") opts.batch = takeValue(i++, a);
    else if (a === "--concepts")
      opts.concepts = takeValue(i++, a)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    else throw fail(`unknown argument: ${a}`);
  }
  return opts;
}

function printPlan(plan) {
  const bySubject = new Map();
  for (const p of plan.packets)
    bySubject.set(p.subjectCode, (bySubject.get(p.subjectCode) ?? 0) + 1);
  console.log(`concepts: ${plan.stats.concepts}`);
  console.log(`notes: ${plan.stats.notes}`);
  console.log(
    `questions (draft import, not release eligibility): ${plan.stats.questions}`,
  );
  console.log(
    `draft questions with release holds: ${plan.stats.provisionalQuestionHolds} (${Object.entries(
      plan.stats.provisionalHoldReasons,
    )
      .map(([f, n]) => f + ": " + n)
      .join(", ")})`,
  );
  console.log(
    `packets: ${plan.stats.packets} (${[...bySubject].map(([k, v]) => `${k}: ${v}`).join(", ")})`,
  );
  console.log(`dropped non-https anchors: ${plan.stats.droppedAnchors}`);
  console.log(`skipped: ${plan.stats.skipped}`);
  for (const s of plan.skipped.slice(0, 20))
    console.log(`  skipped ${s.id}: ${s.reason}`);
  if (plan.skipped.length > 20)
    console.log(`  ... ${plan.skipped.length - 20} more`);
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log(USAGE);
    return 0;
  }
  if (!opts.dryRun) {
    if (!opts.db) throw fail("--db is required (or use --dry-run)");
    if (!UUID_RE.test(opts.agent ?? ""))
      throw fail("--agent must be a member UUID (or use --dry-run)");
  }

  const bank = await loadBank();
  const plan = buildEntries({
    concepts: bank.concepts,
    questions: bank.questions,
    subjects: opts.subjects,
    conceptIds: opts.concepts,
    batch: opts.batch,
  });
  printPlan(plan);
  if (opts.dryRun) {
    console.log("dry run: nothing written");
    return 0;
  }

  const client = new pg.Client({ connectionString: opts.db });
  await client.connect();
  try {
    const result = await importInto(client, plan, { agent: opts.agent });
    console.log(
      `concepts upserted: ${result.conceptsUpserted} of ${result.conceptsRequested} requested`,
    );
    for (const p of result.packets) {
      console.log(
        `packet ${p.key}: ${p.concepts} concepts, ${p.notes} notes, ${p.questions} questions; inserted ${p.inserted}, unchanged ${p.unchanged}`,
      );
    }
  } finally {
    await client.end();
  }
  return 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      console.error(
        err.userError ? err.message : `import failed: ${err.code ?? "error"}`,
      );
      if (!err.userError)
        console.error("Re-run to continue; committed packets are kept.");
      process.exitCode = 1;
    },
  );
}
