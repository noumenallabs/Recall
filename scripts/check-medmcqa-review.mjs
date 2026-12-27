// Checks an external reviewer's MedMCQA review files before they are imported (docs/MEDMCQA-REVIEW.md).
// Needs no database: every bank item counts as in review, so the totals are what an import would submit
// on a database where nothing has been reviewed yet.
//
//   node scripts/check-medmcqa-review.mjs --dir reviews/medmcqa-g1 [--no-git | --git-since <rev>]
//
// Fails (exit 1) when a line is not valid JSON or not a valid review, an id is not a MedMCQA bank item,
// a question review file has no blind answers file or gives other answers, or (unless --no-git) the
// answers file was not committed in an earlier commit than its review file. With --git-since <rev>,
// commit-order checks apply only to review files added after <rev> (so earlier squash-merged subjects
// do not block new pull requests).
import { execFileSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  blindProblems,
  plan,
  readReviewFiles,
} from "../ops/import-external-review.mjs";
import { reviewBank } from "../ops/medmcqa-review-bank.mjs";

const git = (cwd, args) =>
  execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();

function isAncestor(dir, ancestor, descendant) {
  try {
    git(dir, ["merge-base", "--is-ancestor", ancestor, descendant]);
    return true;
  } catch {
    return false;
  }
}

// The commit that first added a file, or null when it is not committed.
function addedIn(dir, file) {
  try {
    const shas = git(dir, ["log", "--diff-filter=A", "--format=%H", "--", file])
      .split("\n")
      .filter(Boolean);
    return shas.at(-1) ?? null;
  } catch {
    return null;
  }
}

export function orderProblems(dir, files, { since } = {}) {
  let base = null;
  if (since) {
    try {
      base = git(dir, ["rev-parse", "--verify", `${since}^{commit}`]);
    } catch {
      throw new Error(`invalid --git-since commit: ${since}`);
    }
  }
  const out = [];
  for (const { file, answers } of files) {
    if (!answers) continue;
    const r = addedIn(dir, file);
    if (base && r && isAncestor(dir, r, base)) continue;
    const a = addedIn(dir, file.replace(/\.jsonl$/, ".answers.jsonl"));
    if (!a || !r) {
      out.push(`${file}: not committed`);
      continue;
    }
    if (a === r || !isAncestor(dir, a, r))
      out.push(`${file}: answers file not committed before the review file`);
  }
  return out;
}

export function summarise(files, bank) {
  const reviews = files.flatMap((f) => f.lines);
  const current = new Map(
    [...bank.values()].map((x) => [
      x.id,
      {
        versionId: x.id,
        kind: x.kind,
        body:
          x.kind === "note"
            ? x
            : {
                itemId: x.id,
                stem: x.stem,
                options: x.options,
                answerIndex: x.answerIndex,
              },
      },
    ]),
  );
  const p = plan(reviews, bank, current, { approveOnly: false });
  const questions = p.submit.filter((s) => s.kind === "question");
  const totals = { questions: 0, cards: 0 };
  for (const x of bank.values())
    totals[x.kind === "note" ? "cards" : "questions"] += 1;
  return {
    lines: reviews.length,
    approve: p.counts.approve,
    held: p.counts.reject,
    skipped: p.skipped,
    reviewed: {
      questions: questions.length,
      cards: p.submit.length - questions.length,
    },
    bank: totals,
    blindMatchesKey: questions.filter((s) => s.answer === s.body.answerIndex)
      .length,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  const argv = process.argv.slice(2);
  const dir = argv[argv.indexOf("--dir") + 1];
  const sinceIdx = argv.indexOf("--git-since");
  const since = sinceIdx === -1 ? null : argv[sinceIdx + 1];
  if (
    !argv.includes("--dir") ||
    !dir ||
    (sinceIdx !== -1 && (!since || since.startsWith("-")))
  ) {
    console.error(
      "usage: node scripts/check-medmcqa-review.mjs --dir <reviews folder> [--no-git | --git-since <rev>]",
    );
    process.exit(2);
  }
  try {
    const [files, bank] = await Promise.all([
      readReviewFiles(dir),
      reviewBank(),
    ]);
    const problems = [
      ...blindProblems(files),
      ...(argv.includes("--no-git")
        ? []
        : orderProblems(path.resolve(dir), files, { since })),
    ];
    const out = summarise(files, bank);
    for (const k of ["invalid", "not_in_bank", "duplicate"])
      if (out.skipped[k])
        problems.push(`${out.skipped[k]} lines ${k.replace(/_/g, " ")}`);
    if (
      out.reviewed.questions >= 200 &&
      out.blindMatchesKey === out.reviewed.questions
    ) {
      problems.push(
        "every blind answer equals the key, so the blind step looks copied, not answered",
      );
    }
    console.log(
      JSON.stringify(
        {
          ...out,
          problems: problems.slice(0, 50),
          problemCount: problems.length,
        },
        null,
        1,
      ),
    );
    process.exitCode = problems.length ? 1 : 0;
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
