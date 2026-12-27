import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { records, concepts, checkedOn, evidence } from "./draft.mjs";

const out = process.argv[2];
if (!out) throw new Error("Supply an output directory");
await mkdir(out, { recursive: true });
const hash = (body) => createHash("sha256").update(body).digest("hex");
const receipt = {
  checkedOn,
  status: "web_checked_draft_only",
  concepts: concepts.length,
  draftNotes: concepts.length,
  draftQuestions: records.length - concepts.length,
  distinctReferencePages: Object.keys(evidence).length,
  medicallyApproved: 0,
  published: 0,
  pilotSubjects: 0,
  rights:
    "Original paraphrases, equations, invented numbers and questions. Reference links only; no copied textbook prose, coaching content, images, official or recall questions. Source reuse rights not granted by this packet.",
};
const packageBody = JSON.stringify({ receipt, records }, null, 2) + "\n";
const report = [
  "# Cardiovascular foundations: reviewer draft",
  "",
  "**Status: web-checked draft only. Not independently medically approved, published, or ready for students.**",
  "",
  `Checked ${checkedOn}. ${concepts.length} original notes and ${records.length - concepts.length} original questions. The outline is a proposed starter, not an approved syllabus, actual exam paper, or pilot holdout set. Every calculation uses invented values. No treatment instructions, drug dosing, diagnostic thresholds, clinical images, or personal advice are included.`,
  "",
  "Review priorities: check valve/event mapping and wording around pressure gradients; distinguish length-dependent output from intrinsic inotropy; use the resting MAP equation only as an approximation. The OpenStax baroreceptor subsection is used for response direction, not its aortic-sinus location wording. The baroreflex and Starling notes are foundational, not bedside advice.",
  "",
  ...concepts.flatMap(([id, title, refs, note, trap, questions]) => [
    `## ${id} · ${title}`,
    "",
    note,
    "",
    trap,
    "",
    ...refs.map(
      (key) =>
        `- [${evidence[key].label}](${evidence[key].url}) — ${evidence[key].locator}`,
    ),
    "",
    ...questions.flatMap((q, index) => [
      `### ${id}-Q${index + 1}`,
      "",
      q.stem,
      "",
      ...q.options.map((o, i) => `- ${"ABCD"[i]}. ${o.text}`),
      "",
      `**Proposed key: ${"ABCD"[q.answerIndex]}**`,
      "",
      ...q.options.map((o, i) => `- ${"ABCD"[i]}. ${o.rationale}`),
      "",
    ]),
  ]),
].join("\n");
await writeFile(
  join(out, "Cardiovascular-Foundations-Reviewer-Draft.md"),
  report,
);
await writeFile(join(out, "cardiovascular-draft-records.json"), packageBody);
await writeFile(
  join(out, "draft-manifest.json"),
  JSON.stringify(
    {
      ...receipt,
      recordsSHA256: hash(packageBody),
      markdownSHA256: hash(report),
    },
    null,
    2,
  ) + "\n",
);
console.log(JSON.stringify(receipt));
