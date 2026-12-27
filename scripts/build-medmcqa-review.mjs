// Writes the MedMCQA review copies (see ops/medmcqa-review-bank.mjs and docs/MEDMCQA-REVIEW.md).
//   node scripts/build-medmcqa-review.mjs           rewrite data/content/medmcqa/review/
//   node scripts/build-medmcqa-review.mjs --check   exit 1 if the committed copies are out of date
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadConcepts, planMedmcqa } from "../ops/import-medmcqa.mjs";
import {
  loadReworded,
  reviewBankFromPlan,
  reviewCopies,
  REVIEW_DIR,
  REWORDED_DIR,
} from "../ops/medmcqa-review-bank.mjs";

export async function buildCopies(dir = REWORDED_DIR) {
  const { records, fileOf } = await loadReworded(dir);
  const { plan } = planMedmcqa(records, await loadConcepts());
  return reviewCopies(reviewBankFromPlan(plan), records, fileOf);
}

async function readDir(dir) {
  const out = new Map();
  try {
    for (const f of (await readdir(dir))
      .filter((f) => f.endsWith(".jsonl"))
      .sort())
      out.set(f, await readFile(path.join(dir, f), "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  return out;
}

const same = (a, b) =>
  a.size === b.size && [...a].every(([f, t]) => b.get(f) === t);

export async function checkCopies(copies, root = REVIEW_DIR) {
  return (
    same(copies.blind, await readDir(path.join(root, "blind"))) &&
    same(copies.cards, await readDir(path.join(root, "cards")))
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  const copies = await buildCopies();
  if (process.argv.includes("--check")) {
    const ok = await checkCopies(copies);
    console.log(
      ok
        ? "review copies are up to date"
        : "review copies are out of date: run node scripts/build-medmcqa-review.mjs",
    );
    process.exitCode = ok ? 0 : 1;
  } else {
    for (const [sub, files] of [
      ["blind", copies.blind],
      ["cards", copies.cards],
    ]) {
      const dir = path.join(REVIEW_DIR, sub);
      await rm(dir, { recursive: true, force: true });
      await mkdir(dir, { recursive: true });
      for (const [f, text] of files) await writeFile(path.join(dir, f), text);
    }
    const count = (m) =>
      [...m.values()].reduce(
        (n, t) => n + t.split("\n").filter(Boolean).length,
        0,
      );
    console.log(
      `questions: ${count(copies.blind)} in ${copies.blind.size} files; cards: ${count(copies.cards)} in ${copies.cards.size} files`,
    );
  }
}
