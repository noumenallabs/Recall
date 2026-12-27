#!/usr/bin/env node
// Imports the filtered MedMCQA bank into the review gate as draft packets.
//
// The import input is data/content/medmcqa/reworded, one JSONL file per subject: the filtered bank's
// train questions rewritten in original words with every option explained, plus the validation split
// in source wording for the reserve. data/content/medmcqa/questions keeps the source wording. Every
// record is flagged ai_screened_not_doctor_verified. Pass a folder, or one JSONL file, with --file.
//
// Each question keeps its conceptId when that concept exists in concepts.json or in the MedMCQA
// new-concepts.json beside the bank. Every other question goes
// to a per-subject MedMCQA set (MED-medmcqa-001, ...), at most SET_SIZE questions each, so every packet
// stays under the importer's packet limit. All packets carry the source batch "medmcqa"
// (traps-<conceptId>-medmcqa), so the original bank's packets are never touched.
//
// Keyed validation rows (NEET PG) and keyed exam-labelled train rows go to the private reserve, each in
// its own collection; students never see the reserve. Test rows and held rows are skipped.
//
// Every question carries a credit to the MedMCQA paper in its sources, and every concept card made
// for MedMCQA is marked provenance.cardFor "medmcqa", so gate.medmcqa_switch can hide all of it.
//
// Usage:
//   node ops/import-medmcqa.mjs --file data/content/medmcqa/reworded --dry-run
//   node ops/import-medmcqa.mjs --file <path> --private-staging --db <postgres-url> --agent <agent-member-uuid>
//   node ops/import-medmcqa.mjs --file <path> --live --db "$AGENT_DATABASE_URL" --agent <agent-member-uuid> \
//     [--reserve-db "$OWNER_DATABASE_URL"] [--confirm "IMPORT <questions>"]
//
// --live without --confirm connects, checks the target database and writes nothing. With --confirm it
// imports draft packets as the agent; drafts still go through AI review and a lead's release before
// any student sees them (docs/MEDMCQA.md, Running it on the live database).
//
// Question text and answers are never printed.

import { readFile, readdir, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import pg from "pg";
import { buildEntries, importInto } from "./import-traps-bank.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const CONCEPTS_PATH = path.resolve(
  here,
  "../data/content/normalized/concepts.json",
);
// Concepts made for MedMCQA questions that fit none in concepts.json (data/content/medmcqa/build/concept-apply.py).
const NEW_CONCEPTS_PATH = path.resolve(
  here,
  "../data/content/medmcqa/concepts/new-concepts.json",
);

export const BATCH = "medmcqa";
export const SET_SIZE = 240;
export const RESERVE_COLLECTION = "medmcqa-neet-pg";
export const PAST_EXAM_COLLECTION = "medmcqa-past-exam";
// Shown with each question's sources after it is answered.
export const CREDIT = Object.freeze({
  label: "Adapted from MedMCQA (Pal, Umapathi & Sankarasubbu, 2022)",
  url: "https://proceedings.mlr.press/v174/pal22a.html",
});
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Recall's 19 subjects and the conceptId prefix each uses in concepts.json.
export const SUBJECT_CODES = {
  Anatomy: "ANA",
  Anaesthesia: "ANE",
  Biochemistry: "BIO",
  "Community Medicine": "COM",
  Dermatology: "DER",
  ENT: "ENT",
  "Forensic Medicine": "FMT",
  Medicine: "MED",
  Microbiology: "MIC",
  "Obstetrics & Gynaecology": "OBG",
  Ophthalmology: "OPH",
  Orthopaedics: "ORT",
  Pathology: "PAT",
  Pediatrics: "PED",
  Pharmacology: "PHA",
  Physiology: "PHY",
  Psychiatry: "PSY",
  Radiology: "RAD",
  Surgery: "SUR",
};

// concepts.json plus the MedMCQA new concepts, when that file exists. A conceptId in both is an error.
export async function loadConcepts(
  conceptsPath = CONCEPTS_PATH,
  newPath = NEW_CONCEPTS_PATH,
) {
  const existing = JSON.parse(await readFile(conceptsPath, "utf8"));
  let added = [];
  try {
    added = JSON.parse(await readFile(newPath, "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  const ids = new Set(existing.map((c) => c.conceptId));
  if (added.some((c) => ids.has(c.conceptId)))
    throw fail("new-concepts.json repeats a conceptId from concepts.json");
  return [...existing, ...added];
}

function fail(message) {
  const err = new Error(message);
  err.userError = true;
  return err;
}

// --file takes one JSONL file or a folder of them (data/content/medmcqa/reworded holds one file per subject).
export async function readBankText(file) {
  if (!(await stat(file)).isDirectory()) return readFile(file, "utf8");
  const names = (await readdir(file))
    .filter((f) => f.endsWith(".jsonl"))
    .sort();
  if (names.length === 0) throw fail("no .jsonl files in the --file folder");
  const parts = [];
  for (const name of names)
    parts.push(await readFile(path.join(file, name), "utf8"));
  return parts.map((t) => (t.endsWith("\n") ? t : `${t}\n`)).join("");
}

export function parseBank(text) {
  const rows = [];
  text.split("\n").forEach((line, i) => {
    if (!line.trim()) return;
    try {
      rows.push(JSON.parse(line));
    } catch {
      throw fail(`line ${i + 1} is not valid JSON`);
    }
  });
  return rows;
}

const SOURCE_ID = "S222";
const ITEM_ID_RE = /^S222-[A-Za-z0-9][A-Za-z0-9-]{0,74}$/;
const FLAG_RE = /^[a-z][a-z0-9_]{0,63}$/;
const SPLITS = new Set(["train", "validation", "test"]);
const EXAM = String.raw`(?:AIIMS|NEET\s*[-–]?\s*PG|INI\s*[-–]?\s*CET|AIPG(?:MEE)?|PGI(?:MER)?|JIPMER|DNB)`;
const MONTH =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const EXAM_LABEL = new RegExp(
  String.raw`\b${EXAM}\b|^${MONTH}\.?\s+(?:19\d{2}|20\d{2})$`,
  "i",
);
const SUFFIX_LABEL = new RegExp(
  String.raw`(?:^|\s|[-–—])(?:${EXAM}\s*[:-]?\s*\d{2,4}|${MONTH}\.?\s+(?:19\d{2}|20\d{2}))\s*[.?!]?\s*$`,
  "i",
);
const EXAM_FLAGS = new Set([
  "past_exam",
  "past_exam_label",
  "exam_recall",
  "recall_based",
  "memory_based",
  "pyq",
  "past_paper",
]);
const HOLD_FLAGS = new Set([
  "held_clinical",
  "held_editorial",
  "duplicate",
  "held_concept",
]);
const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const nonblank = (v) => typeof v === "string" && !!v.trim();
const compareIds = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const optionKey = (x) =>
  x.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
const normalizeOptions = (options) =>
  options.map((o) => ({
    text: o.text,
    rationale: typeof o.rationale === "string" ? o.rationale : "",
  }));
// Map MedMCQA's own key markers onto the gate's clearable holds. A key restored from MedMCQA's
// explanation is held as key_doubtful; a MedMCQA multi-answer item imports as single-answer with its
// restored key and is held as multi_key until the held review fixes or drops it.
const KEY_MARKERS = new Set(["key_restored_from_source", "key_unverified"]);
const MULTI_MARKERS = new Set(["multiple_choice_needs_complete_key"]);
function gateFlags(r) {
  const flags = r.flags.filter((f) => f !== "key_unverified");
  if (
    r.flags.some((f) => KEY_MARKERS.has(f)) &&
    !flags.includes("key_doubtful")
  )
    flags.push("key_doubtful");
  if (
    (r.format === "multiple" || r.flags.some((f) => MULTI_MARKERS.has(f))) &&
    !flags.includes("multi_key")
  )
    flags.push("multi_key");
  return flags;
}

export function hasPastExamMarker(r) {
  const labelled = (s) => {
    const tail = /[\[({]([^\]})]{1,80})[\]})]\s*[.?!]?\s*$/.exec(s)?.[1].trim();
    return (tail && EXAM_LABEL.test(tail)) || SUFFIX_LABEL.test(s);
  };
  return (
    r.flags.some((f) => EXAM_FLAGS.has(f)) ||
    labelled(r.stem) ||
    labelled(r.provenance.originalTitle ?? "")
  );
}

function hasProvenance(p) {
  return (
    object(p) &&
    p.sourceId === SOURCE_ID &&
    SPLITS.has(p.split) &&
    nonblank(p.recordId) &&
    nonblank(p.revision) &&
    (p.originalTitle === undefined || typeof p.originalTitle === "string")
  );
}

function questionProblem(r) {
  if (!object(r) || !nonblank(r.id) || !ITEM_ID_RE.test(r.id))
    return "invalid item ID";
  if (typeof r.subject !== "string" || !Object.hasOwn(SUBJECT_CODES, r.subject))
    return "unknown subject";
  if (!nonblank(r.stem)) return "empty stem";
  if (
    !Array.isArray(r.options) ||
    r.options.length !== 4 ||
    r.options.some((o) => !object(o) || !nonblank(o.text))
  )
    return "malformed options";
  if (
    new Set(r.options.map((o) => optionKey(o.text))).size !== r.options.length
  )
    return "repeated options";
  if (
    !Number.isInteger(r.answerIndex) ||
    r.answerIndex < 0 ||
    r.answerIndex >= r.options.length ||
    ["formatVersion", "selectionKind", "answerIndices"].some((key) =>
      Object.hasOwn(r, key),
    ) ||
    (r.format !== undefined && r.format !== "single" && r.format !== "multiple")
  )
    return "invalid answer key";
  if (r.flagNote !== undefined && typeof r.flagNote !== "string")
    return "malformed flag note";
  if (
    !Array.isArray(r.flags) ||
    r.flags.some((f) => typeof f !== "string" || !FLAG_RE.test(f)) ||
    !r.flags.includes("ai_screened_not_doctor_verified")
  )
    return "missing screening marker or malformed flags";
  return null;
}

function duplicates(records, value) {
  const seen = new Set();
  const repeated = new Set();
  for (const r of records) {
    const raw = value(r);
    if (!nonblank(raw)) continue;
    const key = raw.trim();
    if (seen.has(key)) repeated.add(key);
    seen.add(key);
  }
  return repeated;
}

export function prepareMedmcqa(
  records,
  existingConcepts,
  { includeNeetPg = false } = {},
) {
  if (includeNeetPg) throw fail("past-exam split override is not supported");
  const byId = new Map(existingConcepts.map((c) => [c.conceptId, c]));
  const skipped = [],
    candidates = [],
    reserve = [];
  const perConcept = new Map(),
    unmapped = new Map();
  const duplicateIds = duplicates(records, (r) => r?.id);
  const duplicateRecords = duplicates(records, (r) => r?.provenance?.recordId);
  let held = 0;
  const skip = (r, reason, hold = false) => {
    if (hold) held++;
    skipped.push({
      id: nonblank(r?.id) && ITEM_ID_RE.test(r.id) ? r.id : "(invalid)",
      reason,
    });
  };
  for (const r of records) {
    if (!hasProvenance(r?.provenance)) {
      skip(r, "invalid MedMCQA provenance");
      continue;
    }
    if (
      (nonblank(r.id) && duplicateIds.has(r.id.trim())) ||
      duplicateRecords.has(r.provenance.recordId.trim())
    ) {
      skip(r, "duplicate item or source record ID");
      continue;
    }
    if (r.provenance.split === "test") {
      skip(r, "test split not imported", true);
      continue;
    }
    const problem = questionProblem(r);
    if (problem) {
      skip(r, problem);
      continue;
    }
    if (r.flags.some((f) => HOLD_FLAGS.has(f))) {
      skip(r, "source record is already held", true);
      continue;
    }
    if (r.provenance.split === "validation") {
      reserve.push(r);
      continue;
    }
    if (hasPastExamMarker(r)) {
      reserve.push(r);
      continue;
    }
    candidates.push(r);
  }

  reserve.sort(compareIds);
  for (const r of candidates.sort(compareIds)) {
    const q = {
      ...r,
      options: normalizeOptions(r.options),
      anchors: [
        ...(Array.isArray(r.anchors) ? r.anchors : []).filter(
          (a) => a?.url !== CREDIT.url,
        ),
        { ...CREDIT },
      ],
      flags: gateFlags(r),
      provenance: {
        ...r.provenance,
        batch: BATCH,
        ...(r.format === "multiple" ? { sourceFormat: "multiple" } : {}),
      },
    };
    const known = byId.get(q.conceptId);
    if (
      known &&
      known.subject === q.subject &&
      (perConcept.get(q.conceptId)?.length ?? 0) < SET_SIZE
    ) {
      if (!perConcept.has(q.conceptId)) perConcept.set(q.conceptId, []);
      perConcept.get(q.conceptId).push(q);
      continue;
    }
    if (!unmapped.has(q.subject)) unmapped.set(q.subject, []);
    unmapped.get(q.subject).push(q);
  }

  const concepts = [...perConcept.keys()].sort().map((cid) => byId.get(cid));
  const questions = [...perConcept.values()].flat();
  let sets = 0;
  for (const subject of [...unmapped.keys()].sort()) {
    const list = unmapped
      .get(subject)
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (let i = 0; i < list.length; i += SET_SIZE) {
      const n = String(i / SET_SIZE + 1).padStart(3, "0");
      const conceptId = `${SUBJECT_CODES[subject]}-medmcqa-${n}`;
      concepts.push({
        conceptId,
        subject,
        title: `MedMCQA ${subject} set ${n}`,
        aliases: [],
        card: null,
        provenance: { batch: BATCH },
      });
      for (const q of list.slice(i, i + SET_SIZE))
        questions.push({ ...q, conceptId });
      sets++;
    }
  }
  return {
    concepts,
    questions,
    skipped,
    reserve,
    stats: {
      records: records.length,
      reserved: reserve.length,
      reservedNeetPg: reserve.filter((r) => r.provenance.split === "validation")
        .length,
      mappedToExistingConcepts: [...perConcept.values()].reduce(
        (n, l) => n + l.length,
        0,
      ),
      existingConcepts: perConcept.size,
      medmcqaSets: sets,
      questions: questions.length,
      skipped: skipped.length,
      held,
      invalid: skipped.length - held,
    },
  };
}

// Full plan: prepareMedmcqa, then the shared builder, limited to the medmcqa batch.
export function planMedmcqa(records, existingConcepts, options = {}) {
  const prep = prepareMedmcqa(records, existingConcepts, options);
  const built = buildEntries({
    concepts: prep.concepts,
    questions: prep.questions,
    batch: BATCH,
  });
  // Cards of concepts made for MedMCQA travel in its packets; mark them so the switch hides them too.
  const plan = {
    ...built,
    packets: built.packets.map((p) => ({
      ...p,
      entries: p.entries.map((e) =>
        e.kind === "note"
          ? {
              ...e,
              body: {
                ...e.body,
                provenance: { ...(e.body.provenance ?? {}), cardFor: BATCH },
              },
            }
          : e,
      ),
    })),
  };
  // Count source rows, not the builder's expected note messages for batching labels.
  const planned = new Set(
    plan.packets.flatMap((p) =>
      p.entries.filter((e) => e.kind === "question").map((e) => e.body.itemId),
    ),
  );
  const skipped = [
    ...prep.skipped,
    ...prep.questions
      .filter((q) => !planned.has(q.id))
      .map((q) => ({ id: q.id, reason: "rejected by draft builder" })),
  ];
  if (
    planned.size !== plan.stats.questions ||
    planned.size + prep.reserve.length + skipped.length !== records.length
  ) {
    throw fail("MedMCQA row accounting mismatch");
  }
  return {
    plan: {
      ...plan,
      skipped,
      stats: { ...plan.stats, skipped: skipped.length },
    },
    prep,
  };
}

export function reserveRows(records) {
  return records.map((r) => {
    if (
      !hasProvenance(r?.provenance) ||
      questionProblem(r) ||
      r.flags.some((f) => HOLD_FLAGS.has(f)) ||
      !(
        r.provenance.split === "validation" ||
        (r.provenance.split === "train" && hasPastExamMarker(r))
      )
    ) {
      throw fail(
        "reserve expects validated, keyed validation-split or past-exam records only",
      );
    }
    const collection =
      r.provenance.split === "validation"
        ? RESERVE_COLLECTION
        : PAST_EXAM_COLLECTION;
    return {
      item_id: r.id,
      collection,
      source_id: SOURCE_ID,
      subject: r.subject,
      stem: r.stem,
      options: normalizeOptions(r.options),
      answer_index: r.answerIndex,
      flags: gateFlags(r),
      provenance: r.provenance,
    };
  });
}

// Inserts reserved questions in one transaction; existing item_ids are left as they are. Rows go in
// batches (one statement each), so a slow link to a remote database costs a few round trips, not one per row.
const RESERVE_BATCH = 500;
export async function importReserve(client, rows) {
  let inserted = 0;
  await client.query("begin");
  try {
    for (let i = 0; i < rows.length; i += RESERVE_BATCH) {
      const batch = rows.slice(i, i + RESERVE_BATCH);
      const res = await client.query(
        `insert into question_reserve.past_exam_questions
           (item_id, collection, source_id, subject, stem, options, answer_index, flags, provenance)
         select r.item_id, r.collection, r.source_id, r.subject, r.stem, r.options, r.answer_index,
           array(select jsonb_array_elements_text(r.flags)), r.provenance
         from jsonb_to_recordset($1::jsonb) as r(item_id text, collection text, source_id text, subject text, stem text,
           options jsonb, answer_index int, flags jsonb, provenance jsonb)
         on conflict (item_id) do nothing`,
        [JSON.stringify(batch)],
      );
      inserted += res.rowCount ?? res.affectedRows ?? 0;
    }
    await client.query("commit");
  } catch {
    await client.query("rollback").catch(() => {});
    throw fail(
      "reserve insert failed; reserved rows from this transaction were rolled back",
    );
  }
  return { inserted, unchanged: rows.length - inserted };
}

function parseArgs(argv) {
  const opts = {
    file: null,
    db: null,
    reserveDb: null,
    agent: null,
    confirm: null,
    dryRun: false,
    privateStaging: false,
    live: false,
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
    else if (a === "--private-staging") opts.privateStaging = true;
    else if (a === "--live") opts.live = true;
    else if (a === "--reserve-db") opts.reserveDb = takeValue(i++, a);
    else if (a === "--confirm") opts.confirm = takeValue(i++, a);
    else if (a === "--include-neet-pg")
      throw fail("--include-neet-pg is not supported");
    else if (a === "--file") opts.file = takeValue(i++, a);
    else if (a === "--db") opts.db = takeValue(i++, a);
    else if (a === "--agent") opts.agent = takeValue(i++, a);
    else throw fail("unknown argument (see --help)");
  }
  return opts;
}

// Reject remote hosts, socket/query overrides and unrelated local databases before connecting.
export function privateStagingConfig(value) {
  const invalid = () =>
    fail(
      "--db must point to a local recall_medmcqa_staging database without URL overrides",
    );
  if (!nonblank(value)) throw invalid();
  let url;
  try {
    url = new URL(value);
  } catch {
    throw invalid();
  }
  const database = url.pathname.slice(1);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    url.search ||
    url.hash ||
    !/^recall_medmcqa_staging(?:_[a-z0-9]+)*$/.test(database) ||
    !url.username ||
    (url.port &&
      (!/^\d+$/.test(url.port) || +url.port < 1 || +url.port > 65535))
  )
    throw invalid();
  try {
    return {
      host: url.hostname === "[::1]" ? "::1" : "127.0.0.1",
      port: url.port ? Number(url.port) : 5432,
      database,
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      ssl: false,
    };
  } catch {
    throw invalid();
  }
}

// A live database URL: any host, but a remote one must verify the server's certificate.
export function liveConfig(value, flag = "--db") {
  const invalid = (why) => fail(`${flag} ${why}`);
  if (!nonblank(value)) throw invalid("is required with --live");
  let url;
  try {
    url = new URL(value);
  } catch {
    throw invalid("is not a valid postgres URL");
  }
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.hostname ||
    !url.username ||
    url.hash
  ) {
    throw invalid("is not a valid postgres URL");
  }
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  const allowed = new Set(["sslmode", "channel_binding"]);
  if ([...url.searchParams.keys()].some((k) => !allowed.has(k)))
    throw invalid("may only carry sslmode and channel_binding");
  if (!loopback && url.searchParams.get("sslmode") !== "verify-full")
    throw invalid("must set sslmode=verify-full for a remote host");
  return { connectionString: value };
}

// Read-only checks on the live database before anything is written. Returns the problems found.
export async function preflightLive(agentClient, reserveClient = null) {
  const problems = [];
  const one = async (client, sql, params = []) =>
    (await client.query(sql, params)).rows[0];
  const fn = `select exists(select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
    where n.nspname=$1 and p.proname=$2) as ok`;
  const rel = `select exists(select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where n.nspname=$1 and c.relname=$2) as ok`;
  if (
    !(
      await one(
        agentClient,
        "select pg_catalog.pg_has_role(current_user, 'recall_agent', 'MEMBER') as ok",
      )
    ).ok
  ) {
    problems.push("the --db login cannot act as recall_agent");
  }
  for (const [schema, name, migration] of [
    ["study_api", "import_draft_packet", "the review gate"],
    ["gate", "is_medmcqa_body", "202612170110_medmcqa_release_holds"],
    ["gate", "from_medmcqa", "202612180100_medmcqa_switch"],
  ]) {
    if (!(await one(agentClient, fn, [schema, name])).ok)
      problems.push(`migration ${migration} is not applied`);
  }
  if (
    reserveClient &&
    !(
      await one(reserveClient, rel, ["question_reserve", "past_exam_questions"])
    ).ok
  ) {
    problems.push(
      "migration 202612170100_past_exam_reserve is not applied on the --reserve-db database",
    );
  }
  return problems;
}

// Hash of the exact input, for the run record.
export function inputHash(text) {
  return createHash("sha256").update(text).digest("hex");
}

const USAGE = `Usage:
  node ops/import-medmcqa.mjs --file <file.jsonl | folder of .jsonl> --dry-run   (usually data/content/medmcqa/reworded)
  node ops/import-medmcqa.mjs --file <path> --private-staging --db <postgres-url> --agent <agent-member-uuid>
  node ops/import-medmcqa.mjs --file <path> --live --db <agent-url> --agent <agent-member-uuid> \\
    [--reserve-db <owner-url>] [--confirm "IMPORT <questions>"]

--live without --confirm checks the database and writes nothing.`;

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log(USAGE);
    return 0;
  }
  if (!opts.file) throw fail("--file is required");
  let db,
    reserveDb = null;
  if (
    [opts.dryRun, opts.privateStaging, opts.live].filter(Boolean).length > 1
  ) {
    throw fail("use one of --dry-run, --private-staging or --live");
  }
  if (!opts.live && (opts.reserveDb || opts.confirm))
    throw fail("--reserve-db and --confirm go with --live");
  if (!opts.dryRun) {
    if (!opts.privateStaging && !opts.live)
      throw fail(
        "writes require --private-staging or --live (or use --dry-run)",
      );
    db = opts.live ? liveConfig(opts.db) : privateStagingConfig(opts.db);
    if (opts.live && opts.reserveDb)
      reserveDb = liveConfig(opts.reserveDb, "--reserve-db");
    if (!UUID_RE.test(opts.agent ?? ""))
      throw fail("--agent must be a member UUID (or use --dry-run)");
  }
  const text = await readBankText(opts.file);
  const records = parseBank(text);
  const existing = await loadConcepts();
  const { plan, prep } = planMedmcqa(records, existing);
  console.log(`input sha256: ${inputHash(text)}`);
  console.log(`records: ${prep.stats.records}`);
  console.log(
    `kept apart in question_reserve.past_exam_questions: ${prep.stats.reserved} (NEET PG split ${prep.stats.reservedNeetPg}, exam-labelled ${prep.stats.reserved - prep.stats.reservedNeetPg})`,
  );
  console.log(
    `questions on named concepts: ${prep.stats.mappedToExistingConcepts} (${prep.stats.existingConcepts} concepts)`,
  );
  console.log(`MedMCQA sets: ${prep.stats.medmcqaSets}`);
  console.log(
    `questions in plan: ${plan.stats.questions} in ${plan.stats.packets} packets`,
  );
  console.log(`skipped: ${plan.skipped.length}`);
  console.log(
    `held: ${prep.stats.held}; invalid: ${plan.skipped.length - prep.stats.held}`,
  );
  const countByReason = new Map();
  for (const { reason } of plan.skipped)
    countByReason.set(reason, (countByReason.get(reason) ?? 0) + 1);
  for (const [reason, count] of [...countByReason].sort())
    console.log(`  ${reason}: ${count}`);
  if (opts.dryRun) {
    console.log("dry run: nothing written");
    return 0;
  }
  if (opts.live) return runLive(opts, db, reserveDb, plan, prep);
  const client = new pg.Client(db);
  try {
    await client.connect();
    const reserved = await importReserve(client, reserveRows(prep.reserve));
    console.log(
      `reserve: inserted ${reserved.inserted}, unchanged ${reserved.unchanged}`,
    );
    let result;
    try {
      result = await importInto(client, plan, { agent: opts.agent });
    } catch {
      throw fail(
        "draft import failed; rerun only the same input to resume committed packets",
      );
    }
    const inserted = result.packets.reduce((n, p) => n + p.inserted, 0);
    const unchanged = result.packets.reduce((n, p) => n + p.unchanged, 0);
    console.log(
      `concepts upserted: ${result.conceptsUpserted}; packets: ${result.packets.length}; inserted ${inserted}, unchanged ${unchanged}`,
    );
  } finally {
    await client.end().catch(() => {});
  }
  return 0;
}

async function runLive(opts, db, reserveDb, plan, prep) {
  const expected = `IMPORT ${plan.stats.questions}`;
  if (opts.confirm !== null && opts.confirm !== expected)
    throw fail(`--confirm must be exactly "${expected}"`);
  const client = new pg.Client(db);
  const reserveClient = reserveDb ? new pg.Client(reserveDb) : null;
  try {
    try {
      await client.connect();
      if (reserveClient) await reserveClient.connect();
    } catch {
      throw fail("could not connect to the live database");
    }
    const problems = await preflightLive(client, reserveClient);
    if (problems.length)
      throw fail(`live database not ready:\n  ${problems.join("\n  ")}`);
    console.log("live database: ready");
    if (!reserveClient) console.log("reserve: skipped (no --reserve-db)");
    if (opts.confirm === null) {
      console.log(
        `checked only: nothing written. To import, add --confirm "${expected}"`,
      );
      return 0;
    }
    if (reserveClient) {
      const reserved = await importReserve(
        reserveClient,
        reserveRows(prep.reserve),
      );
      console.log(
        `reserve: inserted ${reserved.inserted}, unchanged ${reserved.unchanged}`,
      );
    }
    let result;
    try {
      result = await importInto(client, plan, { agent: opts.agent });
    } catch {
      throw fail(
        "draft import failed; committed packets are kept, so re-run the same input to resume",
      );
    }
    const inserted = result.packets.reduce((n, p) => n + p.inserted, 0);
    const unchanged = result.packets.reduce((n, p) => n + p.unchanged, 0);
    console.log(
      `concepts upserted: ${result.conceptsUpserted}; packets: ${result.packets.length}; inserted ${inserted}, unchanged ${unchanged}`,
    );
  } finally {
    await client.end().catch(() => {});
    if (reserveClient) await reserveClient.end().catch(() => {});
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
      console.error(err.userError ? err.message : "import failed");
      process.exitCode = 1;
    },
  );
}
