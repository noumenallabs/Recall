import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bankPath = path.join(root, "data/content/normalized/concepts.json");
const policyPath = path.join(
  root,
  "data/content/normalized/policy/public-concept-labels.json",
);
const outDir = path.join(root, "public/concept-catalog");
const manifestPath = path.join(root, "lib/concept-catalog-current.json");
const hashPattern = /^[a-f0-9]{64}$/;
const conceptId = /^[A-Z]{3}-[a-z0-9-]{1,72}$/;
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const label = (v, max) =>
  typeof v === "string" &&
  v.trim().length > 0 &&
  v.length <= max &&
  !/[\p{Cc}\p{Cf}]/u.test(v) &&
  !/https?:\/\//i.test(v);

export function projectCatalog(concepts, policy) {
  if (
    !Array.isArray(concepts) ||
    policy?.version !== 1 ||
    !Array.isArray(policy.ids) ||
    policy.ids.length === 0 ||
    !hashPattern.test(policy.sha256)
  )
    throw Error("Invalid catalog source or publication policy.");
  const byId = new Map();
  for (const c of concepts) {
    if (!c || !conceptId.test(c.conceptId ?? "") || byId.has(c.conceptId)) {
      throw Error("Invalid or duplicate normalized concept ID.");
    }
    byId.set(c.conceptId, c);
  }
  const seen = new Set();
  const entries = policy.ids
    .map((id) => {
      if (!conceptId.test(id) || seen.has(id))
        throw Error("Invalid or duplicate publication policy ID.");
      seen.add(id);
      const c = byId.get(id);
      if (
        !c ||
        !label(c.title, 80) ||
        !label(c.subject, 80) ||
        !Array.isArray(c.aliases) ||
        c.aliases.length > 20 ||
        !c.aliases.every((a) => label(a, 80))
      ) {
        throw Error(`Missing or invalid name-only label for ${id}.`);
      }
      // This is the entire public payload. No question text, answer, cards, provenance or review flags.
      return { id, t: c.title, s: c.subject, a: c.aliases };
    })
    .sort((a, b) => compare(a.t, b.t) || compare(a.id, b.id));
  const json = JSON.stringify({ v: 1, concepts: entries });
  const hash = sha256(json);
  const href = `/concept-catalog/${hash}.json`;
  return { json, hash, href, entries };
}

export async function buildCatalog(mode = "write") {
  const readJson = async (file) => JSON.parse(await readFile(file, "utf8"));
  const policy = await readJson(policyPath);
  const catalog = projectCatalog(await readJson(bankPath), policy);
  if (mode === "candidate") {
    console.log(
      `Candidate (not approved or written): ${catalog.hash} (${catalog.entries.length} labels)`,
    );
    return catalog;
  }
  if (catalog.hash !== policy.sha256) {
    throw Error(
      "Public labels changed. Review the name-only projection and update the explicit policy digest before publishing.",
    );
  }
  const basename = `${catalog.hash}.json`;
  const manifest = JSON.stringify({ href: catalog.href }, null, 2) + "\n";
  const outputPath = path.join(outDir, basename);
  if (mode === "check") {
    const files = await readdir(outDir);
    if (
      files.length !== 1 ||
      files[0] !== basename ||
      (await readFile(outputPath, "utf8")) !== catalog.json ||
      (await readFile(manifestPath, "utf8")) !== manifest
    ) {
      throw Error(
        "Public concept labels are stale. Run npm run concepts:index and commit its artifacts.",
      );
    }
  } else {
    await mkdir(outDir, { recursive: true });
    await writeFile(outputPath, catalog.json);
    await writeFile(manifestPath, manifest);
    // Remove only obsolete generated artifacts.
    for (const f of await readdir(outDir)) {
      if (f !== basename && /^[a-f0-9]{64}\.json$/.test(f))
        await unlink(path.join(outDir, f));
    }
  }
  console.log(
    `${mode === "check" ? "Verified" : "Wrote"} ${catalog.entries.length} approved labels (${Buffer.byteLength(catalog.json)} bytes) at ${catalog.href}`,
  );
  return catalog;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  const args = process.argv.slice(2).join(" ");
  if (args && args !== "--check" && args !== "--candidate")
    throw Error("Usage: npm run concepts:index -- [--check|--candidate]");
  await buildCatalog(args ? args.slice(2) : "write");
}
