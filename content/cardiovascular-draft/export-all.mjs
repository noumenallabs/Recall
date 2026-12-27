import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { collectPackets } from "./inventory.mjs";

const dest = process.argv[2];
if (!dest)
  throw Error(
    "Supply a private output folder, never a public asset directory.",
  );
if (/(^|[\\/])(public|dist|out)([\\/]|$)/.test(dest))
  throw Error("Do not write draft content to a public/build directory.");
const { packets, inventory } = await collectPackets();
await mkdir(dest, { recursive: true });
const groups = new Map();
const json =
  JSON.stringify(
    { state: "UNAPPROVED PRIVATE REVIEW MATERIAL", inventory, packets },
    null,
    2,
  ) + "\n";
for (const packet of packets) {
  for (const row of packet.records) {
    const group = groups.get(row.body.unitId) ?? [];
    group.push(row);
    groups.set(row.body.unitId, group);
  }
}
const index = [
  "# Recall · Cardiovascular review drafts",
  "",
  "**Private. Not medically reviewed. Do not distribute to students or use as clinical guidance.**",
  "",
  `${inventory.notes} notes, ${inventory.questions} original questions, ${inventory.uniqueConcepts} concepts, ${inventory.exactReferenceUrls} cited URLs. Draft slot mixes correct for ${inventory.validatedSlotMix} concepts. ${inventory.notesInProposedLength} notes in the proposed 150–300-word band; review-only replacement proposals for CV01–CV10 are provided separately. Original immutable draft versions have not been overwritten.`,
  "",
  "Review exact versions. Validate correctness, terminology, question independence, reference provenance, and reuse rights. Transfer proposals are not approved holdouts and do not enter the regular practice release. Draft quantities are not a milestone exit.",
  "",
];
for (const [unit, group] of [...groups].sort(([a], [b]) =>
  a.localeCompare(b),
)) {
  const notes = group.find((r) => r.kind === "note");
  if (!notes) continue;
  index.push(
    `## ${unit} · ${notes.body.title}`,
    "",
    notes.body.note,
    "",
    notes.body.reviewTrap,
    "",
  );
  const cited = new Map(
    group.flatMap((r) => r.body.anchors.map((a) => [a.url, a])),
  );
  index.push(
    ...[...cited.values()].map(
      (a) => `- [${a.label}](${a.url}): ${a.locator} (checked ${a.checkedOn})`,
    ),
    "",
  );
  for (const { body: q, tier } of group
    .filter((r) => r.kind === "question")
    .sort((a, b) => a.body.itemId.localeCompare(b.body.itemId))) {
    index.push(
      `### ${q.itemId} · ${q.slot} · Tier ${tier}`,
      "",
      q.stem,
      "",
      ...q.options.map((a, i) => `- ${"ABCD"[i]}. ${a.text}`),
      "",
      `Proposed answer: **${q.answer}**`,
      "",
      ...q.options.map((a, i) => `- ${"ABCD"[i]}: ${a.rationale}`),
      "",
    );
  }
}
await writeFile(join(dest, "CV-01-to-50-Reviewer-Drafts.md"), index.join("\n"));
await writeFile(join(dest, "private-draft-packets.json"), json);
await writeFile(
  join(dest, "inventory.json"),
  JSON.stringify(inventory, null, 2) + "\n",
);
await writeFile(
  join(dest, "BASE-NOTE-REPLACEMENT-PROPOSALS.md"),
  await readFile(
    new URL("base-note-replacement-proposals.md", import.meta.url),
  ),
);
console.log(
  JSON.stringify({
    notes: inventory.notes,
    questions: inventory.questions,
    packets: packets.length,
    referenceUrls: inventory.exactReferenceUrls,
  }),
);
