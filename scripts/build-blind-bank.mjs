// Writes data/content/blind/<CODE>.jsonl: each bank question with its stem and option texts only
// (no key, no rationales), for the blind step of an external review. Rerun after the bank changes.
import { readdir, readFile, writeFile, mkdir, rm } from "node:fs/promises";
const src = new URL("../data/content/normalized/questions/", import.meta.url);
const out = new URL("../data/content/blind/", import.meta.url);
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const f of (await readdir(src))
  .filter((f) => f.endsWith(".jsonl"))
  .sort()) {
  const lines = (await readFile(new URL(f, src), "utf8"))
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => {
      const q = JSON.parse(l);
      return JSON.stringify({
        id: q.id,
        stem: q.stem,
        options: q.options.map((o) => o.text),
      });
    });
  await writeFile(new URL(f, out), lines.join("\n") + "\n");
}
