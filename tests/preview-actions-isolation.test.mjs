// Regression guard: preview fixtures must stay isolated to preview-actions.ts and PreviewActionsProvider.tsx
// so production student routes never bundle PREVIEW_INDEX / previewActions, and DeleteGtControl stays lazy.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;

function walk(dir, exts, out = []) {
  for (const name of readdirSync(join(ROOT, dir))) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const rel = join(dir, name);
    if (statSync(join(ROOT, rel)).isDirectory()) walk(rel, exts, out);
    else if (exts.some((e) => name.endsWith(e))) out.push(rel);
  }
  return out;
}

const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

const PREVIEW_ACTIONS_IMPORT =
  /(?:from\s+['"][^'"]*preview-actions(?:\.ts)?['"]|import\(\s*['"][^'"]*preview-actions(?:\.ts)?['"]\s*\))/;

test("actions.ts and actions-context.tsx do not import preview-actions or embed preview fixtures", () => {
  for (const rel of [
    "components/student/actions.ts",
    "components/student/actions-context.tsx",
  ]) {
    const text = read(rel);
    assert.doesNotMatch(
      text,
      PREVIEW_ACTIONS_IMPORT,
      `${rel} must not import preview-actions`,
    );
    assert.doesNotMatch(
      text,
      /Fixture concept A/,
      `${rel} must not embed preview fixtures`,
    );
    assert.doesNotMatch(
      text,
      /\bpreviewActions\b/,
      `${rel} must not reference previewActions`,
    );
    assert.doesNotMatch(
      text,
      /\bPREVIEW_INDEX\b/,
      `${rel} must not reference PREVIEW_INDEX`,
    );
  }
});

test("only PreviewActionsProvider imports preview-actions across app/ and components/", () => {
  const files = [
    ...walk("app", [".ts", ".tsx"]),
    ...walk("components", [".ts", ".tsx"]),
  ];
  const offenders = [];
  for (const rel of files) {
    if (
      rel === "components/student/PreviewActionsProvider.tsx" ||
      rel === "components/student/preview-actions.ts"
    ) {
      continue;
    }
    const text = read(rel);
    if (PREVIEW_ACTIONS_IMPORT.test(text)) {
      offenders.push(rel);
    }
  }
  assert.deepEqual(
    offenders,
    [],
    `Production files must not import preview-actions: ${offenders.join(", ")}`,
  );
});

test("production student routes under app/(student) never import PreviewActionsProvider or ship Fixture concept A", () => {
  const studentRouteFiles = walk("app/(student)", [".ts", ".tsx"]);
  for (const rel of studentRouteFiles) {
    const text = read(rel);
    assert.doesNotMatch(
      text,
      /PreviewActionsProvider/,
      `${rel} must not mount PreviewActionsProvider`,
    );
    assert.doesNotMatch(
      text,
      /Fixture concept A/,
      `${rel} must not embed preview fixtures`,
    );
  }
});

test("DeleteGtControl lazily loads DeleteGtDialog without static Sheet or actions imports", () => {
  const control = read("components/student/DeleteGtControl.tsx");
  assert.match(control, /import dynamic from ["']next\/dynamic["']/);
  assert.match(control, /import\(["']\.\/DeleteGtDialog["']\)/);
  assert.match(control, /ssr:\s*false/);
  assert.doesNotMatch(control, /from ["']\.\.\/ui\/Sheet["']/);
  assert.doesNotMatch(control, /from ["']\.\/actions["']/);
  assert.doesNotMatch(control, /from ["']\.\/actions-context["']/);
});
