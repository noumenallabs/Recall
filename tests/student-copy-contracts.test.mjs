// Source-level copy contract guards ensuring student-facing screens use plain
// medical-study language instead of internal engineering/backend terminology.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const STUDENT_DIRS = ["components/student", "app/(student)"];
const SOURCE_EXTS = [".ts", ".tsx", ".js", ".jsx"];

/**
 * Glossary of banned backend/engineering phrases mapped to their approved
 * plain-language replacements for student-facing UI copy.
 */
const BANNED_STUDENT_COPY_GLOSSARY = [
  {
    pattern: /\bNamed queues\b/i,
    banned: "Named queues",
    replacement: "Focused review sets",
  },
  {
    pattern: /\bQueues are served\b/i,
    banned: "Queues are served",
    replacement: "Each set runs 10 questions at a time",
  },
  {
    pattern: /\bspaced-repetition stability\b/i,
    banned: "spaced-repetition stability",
    replacement: "recent recall history",
  },
  {
    pattern: /\bpublic list\b/i,
    banned: "public list",
    replacement: "main topic list",
  },
  {
    pattern: /\breleased concepts\b/i,
    banned: "released concepts",
    replacement: "available topics",
  },
  {
    pattern: /\bReleased-concept lookup\b/i,
    banned: "Released-concept lookup",
    replacement: "Extra topic lookup",
  },
  {
    pattern: /\bSame-version answers\b/i,
    banned: "Same-version answers",
    replacement: "7-day recall",
  },
  {
    pattern: /\bsame question version\b/i,
    banned: "same question version",
    replacement: "a question again after 7 days",
  },
  {
    pattern: /\bexact versions still available\b/i,
    banned: "exact versions still available",
    replacement: "matching active questions",
  },
  {
    pattern: /\bexact baseline versions\b/i,
    banned: "exact baseline versions",
    replacement: "matching active baseline questions",
  },
  {
    pattern: /\btheir versions were no longer available\b/i,
    banned: "their versions were no longer available",
    replacement: "they have since been retired",
  },
  {
    pattern: /\bJSON copy\b/i,
    banned: "JSON copy",
    replacement:
      "A backup file of your answers, logs, and settings (JSON format).",
  },
  {
    pattern: /<dt>\s*Question version\s*<\/dt>/i,
    banned: "<dt>Question version</dt>",
    replacement: "Support details disclosure with Reference ID",
  },
];

function walkFiles(relDir, out = []) {
  for (const name of readdirSync(join(ROOT, relDir))) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const rel = join(relDir, name);
    if (statSync(join(ROOT, rel)).isDirectory()) walkFiles(rel, out);
    else if (SOURCE_EXTS.some((ext) => name.endsWith(ext))) out.push(rel);
  }
  return out;
}

function findBannedCopy(text, fileLabel) {
  const hits = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const entry of BANNED_STUDENT_COPY_GLOSSARY) {
      if (entry.pattern.test(line)) {
        hits.push(
          `${fileLabel}:${i + 1} contains banned phrase "${entry.banned}" — use "${entry.replacement}" instead.`,
        );
      }
    }
  }
  return hits;
}

test("student-facing UI contains no banned internal engineering terms", () => {
  const files = STUDENT_DIRS.flatMap((dir) => walkFiles(dir));
  assert.ok(files.length > 0, "Expected student source files to scan");

  const violations = [];
  for (const rel of files) {
    const content = readFileSync(join(ROOT, rel), "utf8");
    violations.push(...findBannedCopy(content, rel));
  }

  assert.deepEqual(
    violations,
    [],
    `Banned engineering terms found in student-facing copy:\n${violations.join("\n")}`,
  );
});

test("QuestionView hides raw shownVersion behind a collapsed Support details disclosure", () => {
  const src = readFileSync(
    join(ROOT, "components/student/QuestionView.tsx"),
    "utf8",
  );
  assert.doesNotMatch(src, /<dt>\s*Question version\s*<\/dt>/);
  assert.match(src, /<details className="q2-support-details">/);
  assert.doesNotMatch(src, /<details[^>]*q2-support-details[^>]*\bopen\b/);
  assert.match(src, /<summary[^>]*>\s*Support details\s*<\/summary>/);
  assert.match(src, /Copy reference ID/);
});

test("QuestionView labels synced attempts Synced, keeps local copy, and fills active Bookmark icon", () => {
  const src = readFileSync(
    join(ROOT, "components/student/QuestionView.tsx"),
    "utf8",
  );
  const pillMatch = src.match(
    /<span className="mp-sync-pill" data-state=\{syncState\}>([\s\S]*?)<\/span>/,
  );
  assert.ok(
    pillMatch,
    "Expected .mp-sync-pill with data-state={syncState} in QuestionView.tsx",
  );
  assert.match(
    pillMatch[1],
    /syncState === ["']local["'] \? ["']On this phone["'] : ["']Synced["']/,
  );
  assert.doesNotMatch(pillMatch[1], /["']Saved["']/);
  assert.match(src, /<BookmarkButton\b[^>]*saved=\{/);
  assert.match(
    readFileSync(join(ROOT, "components/ui/BookmarkButton.tsx"), "utf8"),
    /<Bookmark[^>]*fill=\{saved \? ["']currentColor["'] : ["']none["']\}[^>]*\/>/,
  );
});

test("banned-copy scanner catches reintroduced jargon and suggests replacement", () => {
  const sample =
    "<h2>Named queues</h2>\n<p>Based on spaced-repetition stability.</p>";
  const hits = findBannedCopy(sample, "components/student/Example.tsx");
  assert.equal(hits.length, 2);
  assert.match(hits[0], /Named queues.*Focused review sets/);
  assert.match(hits[1], /spaced-repetition stability.*recent recall history/);
});
