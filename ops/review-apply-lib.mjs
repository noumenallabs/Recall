// Shared non-CLI helpers for operational review scripts:
// ops/apply-final-review.mjs, ops/apply-held-review.mjs,
// ops/apply-rejected-review.mjs, and ops/import-external-review.mjs.
import pg from "pg";
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ownerUrl } from "./staging-owner.mjs";
import { submitReview, reviewerModel } from "./ai-review.mjs";

const ROOT = new URL("../", import.meta.url);
export const QDIR = new URL("data/content/normalized/questions/", ROOT);
export const CONCEPTS = new URL("data/content/normalized/concepts.json", ROOT);
export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CLEARABLE = ["key_doubtful", "multi_key", "chatgpt_clinical_gate"];
export const fail = (m) => Object.assign(new Error(m), { usage: true });
const str = (s) => typeof s === "string" && s.trim().length > 0;

// The stored body must say exactly what the reviewer read in the bank file.
export function sameQuestion(body, q) {
  if (!body || !q || body.stem !== q.stem || body.answerIndex !== q.answerIndex)
    return false;
  if (!Array.isArray(body.options) || body.options.length !== q.options.length)
    return false;
  return body.options.every(
    (o, i) =>
      o.text === q.options[i].text && o.rationale === q.options[i].rationale,
  );
}

export function fixedQuestion(body, fix) {
  if (!fix || typeof fix !== "object" || !Object.keys(fix).length) return null;
  if (
    Object.keys(fix).some(
      (k) => !["stem", "options", "answerIndex"].includes(k),
    )
  )
    return null;
  const next = { ...body };
  if ("stem" in fix) {
    if (!str(fix.stem)) return null;
    next.stem = fix.stem;
  }
  if ("options" in fix) {
    const o = fix.options;
    if (!Array.isArray(o) || o.length !== body.options.length) return null;
    if (
      o.some(
        (x) =>
          !x ||
          Object.keys(x).sort().join() !== "rationale,text" ||
          !str(x.text) ||
          !str(x.rationale),
      )
    )
      return null;
    next.options = o.map((x) => ({ text: x.text, rationale: x.rationale }));
  }
  if ("answerIndex" in fix) {
    if (
      !Number.isInteger(fix.answerIndex) ||
      fix.answerIndex < 0 ||
      fix.answerIndex >= next.options.length
    )
      return null;
    next.answerIndex = fix.answerIndex;
  }
  return next;
}

export function fixedCard(body, fix) {
  if (!fix || typeof fix !== "object" || !Object.keys(fix).length) return null;
  if (Object.keys(fix).some((k) => !["core", "trap"].includes(k))) return null;
  if (Object.values(fix).some((v) => !str(v))) return null;
  return { ...body, ...fix };
}

// The corrected body. A fix that rewrites the stem also answers image_ref (the stem must now stand alone).
export function heldTarget(body, fix) {
  const t = fixedQuestion(body, fix);
  if (!t) return null;
  if ("stem" in fix && Array.isArray(t.flags))
    t.flags = t.flags.filter((f) => f !== "image_ref");
  return t;
}

// The bank files are written by Python's json.dumps(ensure_ascii=False): ", " and ": " separators,
// non-ASCII kept as is. pyDumps reproduces that byte for byte, so rewriting a file changes only edited rows.
export function pyDumps(x, indent = null, level = 0) {
  if (x === null || typeof x !== "object") {
    if (typeof x === "number" && !Number.isInteger(x))
      throw new Error("non-integer numbers are not expected in the bank");
    return JSON.stringify(x);
  }
  const arr = Array.isArray(x);
  const items = arr
    ? x.map((v) => pyDumps(v, indent, level + 1))
    : Object.entries(x).map(
        ([k, v]) => `${JSON.stringify(k)}: ${pyDumps(v, indent, level + 1)}`,
      );
  const [o, c] = arr ? ["[", "]"] : ["{", "}"];
  if (!items.length) return o + c;
  if (indent === null) return o + items.join(", ") + c;
  const pad = " ".repeat(indent * (level + 1));
  return `${o}\n${pad}${items.join(`,\n${pad}`)}\n${" ".repeat(indent * level)}${c}`;
}

export function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") o.dryRun = true;
    else if (a === "--write-bank") o.writeBank = true;
    else if (
      ["--reviewer", "--admin", "--dir", "--db", "--concurrency"].includes(a)
    )
      o[a.slice(2)] = argv[++i];
    else throw fail(`unknown argument ${a}`);
  }
  if (o.concurrency) o.concurrency = Number(o.concurrency);
  return o;
}

export async function readRows(dir) {
  const out = { question: [], card: [] };
  for (const f of (await readdir(dir))
    .filter((f) => f.endsWith(".jsonl"))
    .sort()) {
    const kind = f.startsWith("CARDS-") ? "card" : "question";
    (await readFile(path.join(dir, f), "utf8")).split("\n").forEach((l, i) => {
      if (!l.trim()) return;
      try {
        out[kind].push(JSON.parse(l));
      } catch {
        throw fail(`${f} line ${i + 1} is not valid JSON`);
      }
    });
  }
  return out;
}

export async function loadBank({
  qdir = QDIR,
  concepts: conceptsUrl = CONCEPTS,
} = {}) {
  const files = new Map();
  const byId = new Map();
  for (const f of (await readdir(qdir))
    .filter((f) => f.endsWith(".jsonl"))
    .sort()) {
    const rows = (await readFile(new URL(f, qdir), "utf8"))
      .split("\n")
      .filter((l) => l.trim())
      .map((l) => JSON.parse(l));
    files.set(f, rows);
    for (const q of rows) byId.set(q.id, q);
  }
  const concepts = JSON.parse(await readFile(conceptsUrl, "utf8"));
  return {
    files,
    byId,
    concepts,
    cards: new Map(concepts.map((c) => [c.conceptId, c])),
  };
}

// Brings the bank files in line with review decisions (fixes applied, drops flagged, optional card fixes).
export async function patchBank({
  rows,
  bank,
  transformQuestion = fixedQuestion,
  dropFlag = "held_editorial",
  dropKey = "questionsDropped",
  updateCards = false,
  qdir = QDIR,
  concepts = CONCEPTS,
}) {
  const out = updateCards
    ? { questionsFixed: 0, [dropKey]: 0, cardsFixed: 0, skipped: 0 }
    : { questionsFixed: 0, [dropKey]: 0, skipped: 0 };
  const qd = new Map(rows.question.map((r) => [r.id, r]));
  for (const [f, list] of bank.files) {
    let changed = false;
    for (const qq of list) {
      const r = qd.get(qq.id);
      if (!r) continue;
      if (r.decision === "fix") {
        const base = {
          stem: qq.stem,
          options: qq.options.map((o) => ({
            text: o.text,
            rationale: o.rationale,
          })),
          answerIndex: qq.answerIndex,
        };
        const t = transformQuestion(
          "flags" in qq ? { ...base, flags: qq.flags ?? [] } : base,
          r.fix,
        );
        if (!t || r.answer !== t.answerIndex) {
          out.skipped += 1;
          continue;
        }
        qq.stem = t.stem;
        qq.options = qq.options.map((o, i) => ({
          ...o,
          text: t.options[i].text,
          rationale: t.options[i].rationale,
        }));
        qq.answerIndex = t.answerIndex;
        if ("flags" in qq && "flags" in t) qq.flags = t.flags;
        out.questionsFixed += 1;
        changed = true;
      } else if (r.decision === "drop") {
        qq.flags = [...new Set([...(qq.flags ?? []), dropFlag])];
        out[dropKey] += 1;
        changed = true;
      }
    }
    if (changed)
      await writeFile(
        new URL(f, qdir),
        list.map((x) => pyDumps(x)).join("\n") + "\n",
      );
  }
  if (updateCards) {
    let cardsChanged = false;
    for (const r of rows.card ?? []) {
      const c = bank.cards.get(r.conceptId);
      if (!c || r.decision !== "fix") continue;
      const t = fixedCard({ core: c.card.core, trap: c.card.trap }, r.fix);
      if (!t) {
        out.skipped += 1;
        continue;
      }
      c.card.core = t.core;
      c.card.trap = t.trap;
      out.cardsFixed += 1;
      cardsChanged = true;
    }
    if (cardsChanged) await writeFile(concepts, pyDumps(bank.concepts, 1));
  }
  return out;
}

export async function asLead(pool, admin, fn) {
  const c = await pool.connect();
  c.on("error", () => {}); // a dropped connection fails the query in hand, not the process
  try {
    await c.query("begin");
    await c.query("set local role recall_lead");
    await c.query(
      "select set_config('request.jwt.claims', json_build_object('sub', $1::text)::text, true)",
      [admin],
    );
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

export async function runPool(items, concurrency, fn, { onError } = {}) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++];
      if (!onError) {
        await fn(item);
      } else {
        // A dropped connection fails only this item; a rerun picks it up (each step is its own transaction).
        try {
          await fn(item);
        } catch (e) {
          if (e?.code) throw e;
          onError(e, item);
        }
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(concurrency, 16)) }, worker),
  );
}

// Clears what the AI verdict may clear on one version, then approves it if it is in review.
export async function finishHold({
  pool,
  admin,
  reviewer,
  item,
  versionId,
  done,
  holdNote,
  reviewSummary,
  submit = submitReview,
}) {
  const {
    rows: [v],
  } = await pool.query(
    `select coalesce(gate.release_blockers(v.id, v.body), '{}') b, s.status,
      exists(select 1 from gate.reviews r where r.version_id = v.id and r.reviewer_id = $2) reviewed
    from gate.versions v join gate.items i on i.current_version_id = v.id join gate.status s on s.id = i.id where v.id = $1`,
    [versionId, reviewer],
  );
  for (const flag of v.b.filter((f) => CLEARABLE.includes(f))) {
    await asLead(pool, admin, (c) =>
      c.query("select study_api.resolve_release_hold_ai($1::uuid, $2, $3)", [
        versionId,
        flag,
        holdNote(item.row),
      ]),
    );
    done.cleared += 1;
  }
  if (v.b.some((f) => !CLEARABLE.includes(f))) {
    done.stillHeld += 1;
    return;
  }
  if (v.status === "in_review" && !v.reviewed) {
    const r = await submit(
      pool,
      reviewer,
      versionId,
      "approve",
      reviewSummary(item.row),
      item.answer,
    );
    if (r === "stale") done.stillHeld += 1;
    else done.approved += 1;
  }
}

export async function applyItem({
  pool,
  admin,
  item,
  done,
  reviseAction,
  reviseFn,
  reviseNote,
  afterRevise,
}) {
  if (item.action === "drop") {
    await asLead(pool, admin, (c) =>
      c.query("select study_api.quarantine($1::uuid)", [item.cur.item_id]),
    );
    done.quarantined += 1;
    return;
  }
  let versionId = item.cur.version_id;
  if (item.action === reviseAction) {
    const fn = typeof reviseFn === "function" ? reviseFn(item) : reviseFn;
    versionId = await asLead(
      pool,
      admin,
      async (c) =>
        (
          await c.query(
            `select study_api.${fn}($1::uuid, $2::uuid, $3::jsonb, $4) as v`,
            [
              item.cur.item_id,
              item.cur.version_id,
              JSON.stringify(item.body),
              reviseNote(item),
            ],
          )
        ).rows[0].v,
    );
    done.revised += 1;
  }
  await afterRevise(item, versionId);
}

export function formatReviewSummary({
  model = "external-1",
  label,
  decision,
  note,
}) {
  return `model: ${model}\n${label}: ${decision}\nnote: ${
    String(note ?? "")
      .trim()
      .slice(0, 300) || "(none)"
  }`;
}

export async function runReviewApply({
  db = process.env.STAGING_OWNER_DATABASE_URL,
  reviewer,
  admin,
  dir,
  dryRun = false,
  concurrency = 6,
  readReviewRows = readRows,
  loadBank: loadBankFn = loadBank,
  createPool = ({ db: rawDb, concurrency: max }) =>
    new pg.Pool({ connectionString: ownerUrl(rawDb), max }),
  getReviewerModel = reviewerModel,
  statuses,
  kindFilter = null,
  kinds = ["question", "card"],
  prefixCounters = true,
  done,
  plan,
  reviseAction,
  reviseFn,
  reviseNote,
  afterRevise,
}) {
  if (!UUID_RE.test(reviewer ?? "") || !UUID_RE.test(admin ?? ""))
    throw fail("--reviewer and --admin must be member uuids");
  const [rows, bank] = await Promise.all([readReviewRows(dir), loadBankFn()]);
  const pool = createPool({ db, concurrency });
  // An idle connection that drops must not end the run; the next query opens a new one.
  pool.on?.("error", () => {});
  const out = { planned: {}, skipped: {}, done: { ...done } };
  const count = (o, k) => {
    o[k] = (o[k] ?? 0) + 1;
  };
  try {
    const model = await getReviewerModel(pool, reviewer);
    const where = [
      "i.purpose = 'normal'",
      "i.quarantined_at is null",
      "i.retired_at is null",
      "s.status = any($1::text[])",
    ];
    const params = [statuses];
    if (kindFilter) {
      where.push("i.kind = $2");
      params.push(kindFilter);
    }
    const { rows: cur } = await pool.query(
      `select i.id as item_id, i.kind, v.id as version_id, v.body, s.status
      from gate.items i join gate.versions v on v.id = i.current_version_id join gate.status s on s.id = i.id
      where ${where.join(" and ")}`,
      params,
    );
    const q = new Map(),
      n = new Map();
    for (const r of cur)
      r.kind === "question" || kindFilter === "question"
        ? q.set(r.body.itemId, r)
        : n.set(r.body.conceptId, r);
    const work = [];
    for (const kind of kinds) {
      for (const row of rows[kind] ?? []) {
        const key = kind === "question" ? row.id : row.conceptId;
        const c = (kind === "question" ? q : n).get(key);
        const bankEntry =
          kind === "question" ? bank.byId.get(key) : bank.cards.get(key);
        const p = plan(kind, row, c, bankEntry);
        const counterKey = (k) => (prefixCounters ? `${kind}:${k}` : k);
        if (p.skip) {
          count(out.skipped, counterKey(p.skip));
          continue;
        }
        count(out.planned, counterKey(p.action));
        work.push({ ...p, kind, row, cur: c });
      }
    }
    if (dryRun) return out;
    await runPool(
      work,
      concurrency,
      (item) =>
        applyItem({
          pool,
          admin,
          item,
          done: out.done,
          reviseAction,
          reviseFn,
          reviseNote,
          afterRevise: (w, versionId) =>
            afterRevise({
              pool,
              admin,
              reviewer,
              model,
              item: w,
              versionId,
              done: out.done,
            }),
        }),
      {
        onError: () => {
          out.done.failed += 1;
        },
      },
    );
    return out;
  } finally {
    await pool.end();
  }
}

export async function runCli(metaUrl, main, { includeMessage = true } = {}) {
  if (
    !process.argv[1] ||
    metaUrl !== pathToFileURL(path.resolve(process.argv[1])).href
  )
    return;
  try {
    console.log(JSON.stringify(await main(process.argv.slice(2))));
  } catch (e) {
    console.error(
      e.usage
        ? e.message
        : includeMessage
          ? `stopped: ${e.code ?? "error"} ${e.message ?? ""}`.slice(0, 300)
          : `stopped: ${e.code ?? "error"}`,
    );
    process.exitCode = 1;
  }
}

export function runReviewCli(metaUrl, { run, writeBank }) {
  return runCli(metaUrl, (argv) => {
    const o = parseArgs(argv);
    return o.writeBank ? writeBank(o) : run(o);
  });
}
