// The MedMCQA items exactly as ops/import-medmcqa.mjs imports them, for an external AI review
// (docs/MEDMCQA-REVIEW.md). Everything here is derived from data/content/medmcqa/reworded through
// planMedmcqa, so a review is matched against the same question and card text the database holds.
//
// reviewBank(): Map itemId -> {kind: 'question', id, stem, options, answerIndex}
//                          or {kind: 'note', id, conceptId, title, core, trap}
// reviewCopies(): the files the reviewer reads, one per subject file in reworded/:
//   data/content/medmcqa/review/blind/<subject>.jsonl  {id, stem, options: [text]}   (no key, no rationales)
//   data/content/medmcqa/review/cards/<subject>.jsonl  {id, conceptId, title, core, trap}
// The reviewer's step 2 reads data/content/medmcqa/reworded/<subject>.jsonl by id; reviewCopies()
// refuses to build if any imported question differs from its reworded record in stem, options or key.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseBank, loadConcepts, planMedmcqa } from "./import-medmcqa.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
export const REWORDED_DIR = path.resolve(
  here,
  "../data/content/medmcqa/reworded",
);
export const REVIEW_DIR = path.resolve(here, "../data/content/medmcqa/review");

// Reads every reworded file and remembers which file each record came from.
export async function loadReworded(dir = REWORDED_DIR) {
  const records = [],
    fileOf = new Map();
  for (const name of (await readdir(dir))
    .filter((f) => f.endsWith(".jsonl"))
    .sort()) {
    for (const r of parseBank(await readFile(path.join(dir, name), "utf8"))) {
      records.push(r);
      if (r && typeof r.id === "string") fileOf.set(r.id, name);
    }
  }
  return { records, fileOf };
}

export function reviewBankFromPlan(plan) {
  const bank = new Map();
  for (const p of plan.packets) {
    for (const { kind, body: b } of p.entries) {
      if (kind === "question") {
        bank.set(b.itemId, {
          kind,
          id: b.itemId,
          conceptId: b.conceptId,
          stem: b.stem,
          options: b.options.map((o) => ({
            text: o.text,
            rationale: o.rationale,
          })),
          answerIndex: b.answerIndex,
        });
      } else {
        bank.set(b.itemId, {
          kind,
          id: b.itemId,
          conceptId: b.conceptId,
          title: b.title,
          core: b.core,
          trap: b.trap,
        });
      }
    }
  }
  return bank;
}

export async function reviewBank(dir = REWORDED_DIR) {
  const { records } = await loadReworded(dir);
  const { plan } = planMedmcqa(records, await loadConcepts());
  return reviewBankFromPlan(plan);
}

const sameAsRecord = (q, r) =>
  !!r &&
  q.stem === r.stem &&
  q.answerIndex === r.answerIndex &&
  Array.isArray(r.options) &&
  r.options.length === q.options.length &&
  q.options.every(
    (o, i) =>
      o.text === r.options[i].text && o.rationale === r.options[i].rationale,
  );

// Pure: the review copies as {blind: Map file -> lines, cards: Map file -> lines}, files in sorted order,
// lines in itemId order. Throws if a question would read differently in reworded/ than in the database.
export function reviewCopies(bank, records, fileOf) {
  const byId = new Map(records.map((r) => [r.id, r]));
  const blind = new Map(),
    cards = new Map(),
    fileOfConcept = new Map();
  const add = (m, f, line) => {
    if (!m.has(f)) m.set(f, []);
    m.get(f).push(line);
  };
  const items = [...bank.values()].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
  for (const q of items.filter((x) => x.kind === "question")) {
    if (!sameAsRecord(q, byId.get(q.id)))
      throw new Error(`${q.id} differs from its reworded record`);
    const f = fileOf.get(q.id);
    if (!fileOfConcept.has(q.conceptId)) fileOfConcept.set(q.conceptId, f);
    add(
      blind,
      f,
      JSON.stringify({
        id: q.id,
        stem: q.stem,
        options: q.options.map((o) => o.text),
      }),
    );
  }
  for (const n of items.filter((x) => x.kind === "note")) {
    const f = fileOfConcept.get(n.conceptId);
    if (!f) throw new Error(`card ${n.id} has no questions`);
    add(
      cards,
      f,
      JSON.stringify({
        id: n.id,
        conceptId: n.conceptId,
        title: n.title,
        core: n.core,
        trap: n.trap,
      }),
    );
  }
  const sorted = (m) =>
    new Map(
      [...m]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([f, l]) => [f, `${l.join("\n")}\n`]),
    );
  return { blind: sorted(blind), cards: sorted(cards) };
}
