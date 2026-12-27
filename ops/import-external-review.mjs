// Imports review files written by an external AI reviewer (see docs/EXTERNAL-REVIEW.md) and submits
// them through study_api.submit_ai_review as one external reviewer account.
//
// Usage:
//   node ops/import-external-review.mjs --reviewer UUID --dir reviews/r1 [--bank medmcqa] [--approve-only]
//        [--dry-run] [--concurrency 6] [--db URL]
//
// Review lines: {"id", "answer", "well_formed", "key_correct", "rationale_correct", "explanations_correct", "issues"}
// or {"id", "skip"}. The id is the bank question id (body.itemId).
// --bank medmcqa reads the MedMCQA items as ops/import-medmcqa.mjs imports them (docs/MEDMCQA-REVIEW.md) and
// also takes card reviews {"id", "factually_correct", "trap_correct", "issues"}. There every question review
// file needs its blind answers file (<name>.answers.jsonl) with the same answers, or nothing is submitted.
// Files ending in .answers.jsonl are never read as reviews. A review is used only when the item is
// still in review, this reviewer has not reviewed it yet, and the stored version still matches the bank
// file (stem, options, rationales and key), so a question edited after review is never judged by it.
// --approve-only leaves every item that would be rejected in review (a reject is final).
// Output: one JSON summary of counts. Logs hold ids and counts only, never question text.
import pg from "pg";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { ownerUrl } from "./staging-owner.mjs";
import {
  decide,
  summarise,
  submitReview,
  reviewerModel,
} from "./ai-review.mjs";
import { reviewBank as medmcqaBank } from "./medmcqa-review-bank.mjs";
import {
  QDIR,
  UUID_RE,
  fail,
  sameQuestion,
  runPool,
  runCli,
} from "./review-apply-lib.mjs";

export { sameQuestion };

const FLAGS = [
  "well_formed",
  "key_correct",
  "rationale_correct",
  "explanations_correct",
];
const NOTE_FLAGS = ["factually_correct", "trap_correct"];
const ANSWERS = ".answers.jsonl";

export function validReview(r) {
  if (!r || typeof r !== "object" || typeof r.id !== "string") return false;
  const keys = Object.keys(r).sort().join(",");
  if (keys !== ["answer", "id", "issues", ...FLAGS].sort().join(","))
    return false;
  return (
    Number.isInteger(r.answer) &&
    r.answer >= 0 &&
    typeof r.issues === "string" &&
    FLAGS.every((k) => typeof r[k] === "boolean")
  );
}

export function validNoteReview(r) {
  if (!r || typeof r !== "object" || typeof r.id !== "string") return false;
  if (
    Object.keys(r).sort().join(",") !==
    ["id", "issues", ...NOTE_FLAGS].sort().join(",")
  )
    return false;
  return (
    typeof r.issues === "string" &&
    NOTE_FLAGS.every((k) => typeof r[k] === "boolean")
  );
}

export function sameNote(body, n) {
  return (
    !!body &&
    !!n &&
    body.conceptId === n.conceptId &&
    body.title === n.title &&
    body.core === n.core &&
    body.trap === n.trap
  );
}

function parseLines(text, f) {
  const out = [];
  text.split("\n").forEach((l, i) => {
    if (!l.trim()) return;
    try {
      out.push(JSON.parse(l));
    } catch {
      throw fail(`${f} line ${i + 1} is not valid JSON`);
    }
  });
  return out;
}

// Review files under dir (subfolders included), as [{file, lines, answers}]; answers is the parsed
// <name>.answers.jsonl beside a review file, or null when there is none.
export async function readReviewFiles(dir) {
  const names = (await readdir(dir, { recursive: true }))
    .filter((f) => f.endsWith(".jsonl"))
    .sort();
  const files = [];
  for (const f of names.filter((f) => !f.endsWith(ANSWERS))) {
    const answersName = f.replace(/\.jsonl$/, ANSWERS);
    files.push({
      file: f,
      lines: parseLines(await readFile(path.join(dir, f), "utf8"), f),
      answers: names.includes(answersName)
        ? parseLines(
            await readFile(path.join(dir, answersName), "utf8"),
            answersName,
          )
        : null,
    });
  }
  return files;
}

// Question review files whose blind answers file is missing or gives other answers. A file with no
// answer lines (cards, or only skips) needs none.
export function blindProblems(files) {
  const out = [];
  for (const { file, lines, answers } of files) {
    const questions = lines.filter(
      (r) => r && typeof r === "object" && Object.hasOwn(r, "answer"),
    );
    if (questions.length === 0) continue;
    if (!answers) {
      out.push(
        `${file}: no ${path.basename(file).replace(/\.jsonl$/, ANSWERS)}`,
      );
      continue;
    }
    const given = new Map(
      answers
        .filter((a) => a && typeof a.id === "string")
        .map((a) => [a.id, a.answer]),
    );
    const bad = questions.filter((r) => given.get(r.id) !== r.answer).length;
    if (bad)
      out.push(`${file}: ${bad} answers differ from the blind answers file`);
  }
  return out;
}

async function loadNormalizedBank() {
  const bank = new Map();
  for (const f of (await readdir(QDIR)).filter((f) => f.endsWith(".jsonl"))) {
    for (const l of (await readFile(new URL(f, QDIR), "utf8")).split("\n"))
      if (l.trim()) {
        const q = JSON.parse(l);
        bank.set(q.id, q);
      }
  }
  return bank;
}

export function plan(reviews, bank, current, { approveOnly }) {
  const out = { submit: [], counts: { approve: 0, reject: 0 }, skipped: {} };
  const skip = (k) => {
    out.skipped[k] = (out.skipped[k] ?? 0) + 1;
  };
  const seen = new Set();
  for (const r of reviews) {
    if (r && typeof r.id === "string" && seen.has(r.id)) {
      skip("duplicate");
      continue;
    }
    if (r && typeof r.id === "string") seen.add(r.id);
    if (r && typeof r.skip === "string") {
      skip("reviewer_skipped");
      continue;
    }
    if (validNoteReview(r)) {
      const n = bank.get(r.id);
      if (!n || n.kind !== "note") {
        skip(n ? "invalid" : "not_in_bank");
        continue;
      }
      const cur = current.get(r.id);
      if (!cur || cur.kind !== "note") {
        skip("not_in_review_or_already_reviewed");
        continue;
      }
      if (!sameNote(cur.body, n)) {
        skip("changed_since_review");
        continue;
      }
      const verify = {
        factually_correct: r.factually_correct,
        trap_correct: r.trap_correct,
        issues: r.issues,
      };
      const decision = decide("note", cur.body, null, verify);
      if (decision === "reject" && approveOnly) {
        skip("held_flagged");
        continue;
      }
      out.counts[decision] += 1;
      out.submit.push({
        versionId: cur.versionId,
        kind: "note",
        decision,
        answer: null,
        body: cur.body,
        blind: null,
        verify,
      });
      continue;
    }
    if (!validReview(r)) {
      skip("invalid");
      continue;
    }
    const q = bank.get(r.id);
    if (!q || q.kind === "note") {
      skip(q ? "invalid" : "not_in_bank");
      continue;
    }
    const cur = current.get(r.id);
    if (!cur || (cur.kind ?? "question") !== "question") {
      skip("not_in_review_or_already_reviewed");
      continue;
    }
    if (!sameQuestion(cur.body, q)) {
      skip("changed_since_review");
      continue;
    }
    if (r.answer >= q.options.length) {
      skip("invalid");
      continue;
    }
    const blind = {
      answer_index: r.answer,
      well_formed: r.well_formed,
      issues: "",
    };
    const verify = {
      key_correct: r.key_correct,
      rationale_correct: r.rationale_correct,
      explanations_correct: r.explanations_correct,
      issues: r.issues,
    };
    const decision = decide("question", cur.body, blind, verify);
    if (decision === "reject" && approveOnly) {
      skip("held_flagged");
      continue;
    }
    out.counts[decision] += 1;
    out.submit.push({
      versionId: cur.versionId,
      kind: "question",
      decision,
      answer: r.answer,
      body: cur.body,
      blind,
      verify,
    });
  }
  return out;
}

export async function run({
  db = process.env.STAGING_OWNER_DATABASE_URL,
  reviewer,
  dir,
  bank: bankName = "normalized",
  approveOnly = false,
  dryRun = false,
  concurrency = 6,
}) {
  if (!UUID_RE.test(reviewer ?? ""))
    throw fail("--reviewer must be a member uuid");
  if (!dir) throw fail("--dir is required");
  if (bankName !== "normalized" && bankName !== "medmcqa")
    throw fail("--bank must be medmcqa (or left out)");
  const [files, bank] = await Promise.all([
    readReviewFiles(dir),
    bankName === "medmcqa" ? medmcqaBank() : loadNormalizedBank(),
  ]);
  if (bankName === "medmcqa") {
    const problems = blindProblems(files);
    if (problems.length)
      throw fail(
        `blind answers check failed, nothing submitted:\n${problems.slice(0, 20).join("\n")}`,
      );
  }
  const reviews = files.flatMap((f) => f.lines);
  const pool = new pg.Pool({
    connectionString: ownerUrl(db),
    max: concurrency,
  });
  try {
    const model = await reviewerModel(pool, reviewer);
    const ids = [
      ...new Set(
        reviews.map((r) => r?.id).filter((x) => typeof x === "string"),
      ),
    ];
    const { rows } = await pool.query(
      `select v.body->>'itemId' as item_key, v.id as version_id, v.body, i.kind
      from gate.items i join gate.versions v on v.id = i.current_version_id join gate.status s on s.id = i.id
      where s.status = 'in_review' and i.kind in ('question', 'note') and v.body->>'itemId' = any($1::text[])
        and not exists (select 1 from gate.reviews r where r.version_id = v.id and r.reviewer_id = $2)`,
      [ids, reviewer],
    );
    const current = new Map(
      rows.map((r) => [
        r.item_key,
        { versionId: r.version_id, body: r.body, kind: r.kind },
      ]),
    );
    const p = plan(reviews, bank, current, { approveOnly });
    const out = {
      model,
      reviews: reviews.length,
      planned: p.counts,
      skipped: p.skipped,
      submitted: { approve: 0, reject: 0, stale: 0 },
    };
    if (dryRun) return out;
    await runPool(p.submit, concurrency, async (s) => {
      const rationale = summarise({
        model,
        kind: s.kind,
        body: s.body,
        blind: s.blind,
        verify: s.verify,
        decision: s.decision,
      });
      const r = await submitReview(
        pool,
        reviewer,
        s.versionId,
        s.decision,
        rationale,
        s.answer,
      );
      if (r === "stale") out.submitted.stale += 1;
      else out.submitted[s.decision] += 1;
    });
    return out;
  } finally {
    await pool.end();
  }
}

export function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--approve-only") o.approveOnly = true;
    else if (a === "--dry-run") o.dryRun = true;
    else if (
      ["--reviewer", "--dir", "--db", "--concurrency", "--bank"].includes(a)
    )
      o[a.slice(2)] = argv[++i];
    else throw fail(`unknown argument ${a}`);
  }
  if (o.concurrency) o.concurrency = Number(o.concurrency);
  return o;
}

await runCli(import.meta.url, (argv) => run(parseArgs(argv)), {
  includeMessage: false,
});
