import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { records, concepts, checkedOn, evidence } from "./expansion-01.mjs";

const out = process.argv[2];
if (!out)
  throw new Error("Supply an output directory outside the app public assets");
await mkdir(out, { recursive: true });
const hash = (body) => createHash("sha256").update(body).digest("hex");
const receipt = {
  checkedOn,
  status: "web_checked_draft_only",
  draftNotes: concepts.length,
  draftQuestions: records.length - concepts.length,
  distinctReferencePages: new Set(Object.values(evidence).map((x) => x.url))
    .size,
  medicallyApproved: 0,
  published: 0,
  pilotSubjects: 0,
  rights:
    "Original explanations and question text; citations only. No source figures, coaching assets, or exam questions reused.",
};
const packageBody = JSON.stringify({ receipt, records }, null, 2) + "\n";
const report = [
  "# Cardiovascular foundations, expansion 01: CV11–CV20",
  "",
  "**Private reviewer draft. Not medically approved or ready for student use.**",
  "",
  `Source anchors checked ${checkedOn}. ${receipt.draftNotes} new notes and ${receipt.draftQuestions} new proposed questions; ${receipt.distinctReferencePages} distinct reference pages. Includes one diagnostic proposal, three practice proposals and one transfer proposal per note. Transfer items are only proposals and not approved pilot holdouts.`,
  "",
  "Review priorities: specify the gross-anatomy convention for “base”; do not infer exact coronary territories from simplified dominance; distinguish fetal functional from structural closure; use the revised Starling principle for steady-state exchange; keep passive tilt distinct from active standing; limit model calculations to the assumptions given. Confirm source precedence, competency mapping, question challenge and medical review for every item. Do not mistake structural QA for a medical approval.",
  "",
  ...concepts.flatMap(([id, title, refs, note, trap]) => [
    `## ${id} · ${title}`,
    "",
    note,
    "",
    trap,
    "",
    ...refs.map(
      (key) =>
        `- [${evidence[key].label}](${evidence[key].url}): ${evidence[key].locator}`,
    ),
    "",
    ...records
      .filter((r) => r.kind === "question" && r.body.unitId === id)
      .flatMap(({ body: q }) => [
        `### ${q.itemId} · ${q.slot}`,
        "",
        q.stem,
        "",
        ...q.options.map((o, i) => `- ${"ABCD"[i]}. ${o.text}`),
        "",
        `**Proposed key: ${q.answer}**`,
        "",
        ...q.options.map((o, i) => `- ${"ABCD"[i]}. ${o.rationale}`),
        "",
      ]),
  ]),
].join("\n");
await writeFile(join(out, "CV11–CV20-Private-Reviewer-Draft.md"), report);
await writeFile(
  join(out, "cardiovascular-expansion-01-records.json"),
  packageBody,
);
await writeFile(
  join(out, "expansion-01-manifest.json"),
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
