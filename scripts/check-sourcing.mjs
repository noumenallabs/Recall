#!/usr/bin/env node
// Checks ChatGPT sourcing files (content/sourcing) before they enter the question pipeline.
// Usage: node scripts/check-sourcing.mjs <file.jsonl> [...]
// The file name or each line's "file" field names the work-list row, e.g. RAD-R001.
// This checks shape and rules only. Links, claims and originality are verified later in the pipeline.
import { readFile, readdir } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "content",
  "sourcing",
);
const BANNED =
  /(marrow\.com|prepladder|damsdelhi|dams\.|cerebellum|egurukul|medicalmcq|mcqs?\.|quiz|telegram|t\.me\/|scribd|slideshare|coursehero|radiopaedia|dermnet|eyerounds|pinterest|google\.[a-z.]+\/(imgres|search))/i;
const IMAGE_LICENCE =
  /^(cc0|cc0 1\.0|public domain|pd|cc[ -]by(-sa)?[ -]?[1-4]\.[05](\s+\w+)?|cc[ -]by(-sa)?)$/i;
const RULES = {
  R: {
    fields: [
      "file",
      "subject",
      "topic",
      "concept",
      "why_tested",
      "facts",
      "clinical_angle",
      "numbers",
      "traps",
    ],
    facts: [5, 8],
  },
  D: {
    fields: [
      "file",
      "subject",
      "concept",
      "facts",
      "scenarios",
      "comparisons",
      "numbers",
      "traps",
    ],
    facts: [6, 10],
    scenarios: [2, 4],
  },
  I: {
    fields: [
      "file",
      "subject",
      "topic",
      "concept",
      "source_page",
      "image_url",
      "license",
      "author",
      "what_it_shows",
      "key_findings",
      "diagnosis",
    ],
  },
};
const norm = (s) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function parseCsv(text) {
  const rows = [];
  let row = [],
    cell = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const [head, ...body] = rows;
  return body
    .filter((r) => r.length > 1)
    .map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

function url(v) {
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
}

// A file holds one work-list job (RAD-R001.jsonl) or a long-run batch of several jobs
// (B001-RAD-R.jsonl), told apart by each line's "file" field.
export async function checkFile(
  path,
  { worklist, existingFor, receivedFor = async () => [] },
) {
  const errors = [],
    warnings = [];
  const text = await readFile(path, "utf8");
  // Tolerate code fences and blank lines that ChatGPT sometimes adds.
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("```"));
  const items = [];
  lines.forEach((line, i) => {
    try {
      items.push({ n: i + 1, v: JSON.parse(line) });
    } catch {
      errors.push(`line ${i + 1}: not valid JSON`);
    }
  });
  const fallback = basename(path)
    .replace(/\.[^.]+$/, "")
    .toUpperCase();
  const groups = new Map();
  for (const it of items) {
    const gid = String(it.v?.file || fallback).toUpperCase();
    if (!groups.has(gid)) groups.set(gid, []);
    groups.get(gid).push(it);
  }
  if (!groups.size) groups.set(fallback, []);
  const batch = groups.size > 1;
  const id = batch ? fallback : [...groups.keys()][0];
  const seen = new Set();
  for (const [gid, group] of groups) {
    const tag = batch ? `${gid} ` : "";
    const row = worklist.find((r) => r.file === gid);
    if (!row) {
      errors.push(
        `${tag}unknown work-list file "${gid}" (name the file after its work-list row, e.g. RAD-R001.jsonl)`,
      );
      continue;
    }
    const kind = gid.split("-")[1][0];
    const rule = RULES[kind];
    const existing = new Set((await existingFor(row.subject)).map(norm));
    for (const r of await receivedFor(row.subject))
      if (!groups.has(r.file)) existing.add(norm(r.concept));
    const asked = new Set(row.concepts.split("|").map(norm).filter(Boolean));
    for (const { n, v } of group) {
      const at = `${tag}line ${n}`;
      for (const f of rule.fields)
        if (v[f] === undefined || v[f] === null || v[f] === "")
          errors.push(`${at}: missing "${f}"`);
      if (v.subject && v.subject !== row.subject)
        errors.push(
          `${at}: subject is "${v.subject}", expected "${row.subject}"`,
        );
      if (
        kind !== "D" &&
        row.topic &&
        v.topic &&
        norm(v.topic) !== norm(row.topic)
      )
        warnings.push(`${at}: topic is "${v.topic}", expected "${row.topic}"`);
      const key = norm(kind === "I" ? v.source_page : v.concept);
      if (seen.has(key))
        errors.push(
          `${at}: duplicate ${kind === "I" ? "image" : "concept"} "${v.concept}"`,
        );
      seen.add(key);
      if (kind === "R" && existing.has(norm(v.concept)))
        errors.push(
          `${at}: "${v.concept}" is already in the bank or an earlier file (use prompt 2 to deepen it)`,
        );
      if (kind === "D" && asked.size && !asked.has(norm(v.concept)))
        errors.push(`${at}: "${v.concept}" is not one of this file's concepts`);
      if (rule.facts) {
        const facts = Array.isArray(v.facts) ? v.facts : [];
        if (facts.length < rule.facts[0] || facts.length > rule.facts[1])
          errors.push(
            `${at}: ${facts.length} facts, expected ${rule.facts[0]}-${rule.facts[1]}`,
          );
        facts.forEach((f, j) => {
          if (!f?.claim || String(f.claim).length < 15)
            errors.push(`${at}: fact ${j + 1} has no clear claim`);
          const u = url(f?.source_url);
          if (!u) errors.push(`${at}: fact ${j + 1} has no valid source_url`);
          else if (BANNED.test(u.href))
            errors.push(
              `${at}: fact ${j + 1} cites a source that is not allowed (${u.hostname})`,
            );
          else if (/[.,;)]$/.test(u.href))
            warnings.push(
              `${at}: fact ${j + 1} link ends in "${u.href.slice(-1)}", probably a typo`,
            );
          if (
            f?.quote !== undefined &&
            String(f.quote).split(/\s+/).filter(Boolean).length > 30
          )
            warnings.push(`${at}: fact ${j + 1} quote is over 25 words`);
        });
        const hosts = new Set(
          facts.map((f) => url(f?.source_url)?.hostname).filter(Boolean),
        );
        if (
          facts.length &&
          hosts.size === 1 &&
          /wikipedia\.org$/.test([...hosts][0])
        )
          warnings.push(
            `${at}: every fact cites Wikipedia; prefer guidelines or journals`,
          );
        const books = facts.filter((f) =>
          /ncbi\.nlm\.nih\.gov\/(sites\/)?books/.test(String(f?.source_url)),
        ).length;
        if (books)
          warnings.push(
            `${at}: ${books} fact(s) cite NCBI Bookshelf, which the link check cannot open`,
          );
      }
      if (rule.scenarios) {
        const s = Array.isArray(v.scenarios) ? v.scenarios.length : 0;
        if (s < rule.scenarios[0] || s > rule.scenarios[1])
          errors.push(
            `${at}: ${s} scenarios, expected ${rule.scenarios[0]}-${rule.scenarios[1]}`,
          );
      }
      if (v.confused_with !== undefined && !Array.isArray(v.confused_with))
        errors.push(`${at}: confused_with must be a list`);
      if (kind === "I") {
        for (const f of ["source_page", "image_url"]) {
          const u = url(v[f]);
          if (!u) errors.push(`${at}: ${f} is not a valid link`);
          else if (BANNED.test(u.href))
            errors.push(
              `${at}: ${f} is from a source that is not allowed (${u.hostname})`,
            );
        }
        if (v.license && !IMAGE_LICENCE.test(String(v.license).trim()))
          errors.push(
            `${at}: licence "${v.license}" is not allowed (only CC0, public domain, CC BY, CC BY-SA)`,
          );
        const host = url(v.source_page)?.hostname ?? "";
        if (
          host &&
          !/(wikimedia\.org|wikipedia\.org|ncbi\.nlm\.nih\.gov|europepmc\.org|biomedcentral\.com|plos\.org|frontiersin\.org|mdpi\.com|hindawi\.com|nature\.com|bmj\.com|cureus\.com|elifesciences\.org)$/.test(
            host,
          )
        )
          warnings.push(`${at}: check the licence on ${host} by hand`);
      }
    }
    if (group.length && group.length < Number(row.count))
      warnings.push(`${tag}${group.length} of ${row.count} asked for`.trim());
  }
  if (batch) {
    const name = /^B\d{3}-/.test(fallback) ? fallback : null;
    if (!name)
      warnings.push(
        `this file holds ${groups.size} jobs; name batch files after the batch, e.g. B001-RAD-R.jsonl`,
      );
  }
  return {
    id,
    errors,
    warnings,
    items: items.length,
    jobs: [...groups.keys()],
  };
}

export async function loadContext(root = ROOT) {
  const worklist = parseCsv(await readFile(join(root, "worklist.csv"), "utf8"));
  const cache = new Map();
  const existingFor = async (subject) => {
    if (!cache.has(subject)) {
      let lines = [];
      try {
        lines = (
          await readFile(join(root, "existing", `${slug(subject)}.txt`), "utf8")
        )
          .split("\n")
          .filter((l) => l && !l.startsWith("#"));
      } catch {}
      cache.set(subject, lines);
    }
    return cache.get(subject);
  };
  const received = new Map();
  const receivedFor = async (subject) => {
    if (!received.size) {
      received.set("", []);
      let names = [];
      try {
        names = (await readdir(join(root, "received"))).filter((n) =>
          /\.(jsonl|txt)$/.test(n),
        );
      } catch {}
      for (const n of names) {
        for (const line of (
          await readFile(join(root, "received", n), "utf8")
        ).split("\n")) {
          try {
            const v = JSON.parse(line);
            if (v?.concept && v?.subject) {
              if (!received.has(v.subject)) received.set(v.subject, []);
              received.get(v.subject).push({
                file: String(v.file || "").toUpperCase(),
                concept: v.concept,
              });
            }
          } catch {}
        }
      }
    }
    return received.get(subject) ?? [];
  };
  return { worklist, existingFor, receivedFor };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const files = process.argv.slice(2);
  if (!files.length) {
    console.error("Usage: node scripts/check-sourcing.mjs <file.jsonl> [...]");
    process.exit(2);
  }
  const ctx = await loadContext();
  let bad = 0;
  for (const f of files) {
    const r = await checkFile(f, ctx);
    const jobs = r.jobs.length > 1 ? ` (${r.jobs.length} jobs)` : "";
    console.log(
      `${r.errors.length ? "FAIL" : "OK  "} ${r.id}${jobs}: ${r.items} items, ${r.errors.length} errors, ${r.warnings.length} warnings`,
    );
    for (const e of r.errors) console.log(`  error: ${e}`);
    for (const w of r.warnings) console.log(`  note:  ${w}`);
    if (r.errors.length) bad++;
  }
  process.exit(bad ? 1 : 0);
}
