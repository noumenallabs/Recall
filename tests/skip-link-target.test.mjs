import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// StudentAppBar renders "Skip to main content" (href="#main-content") on every student page. Each
// page's <main> must carry that id, or the link goes nowhere and axe reports the link as content
// outside any landmark ("region"); it only passed when a cached Home page happened to supply the id.
function tsxFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory()
      ? tsxFiles(path)
      : path.endsWith(".tsx")
        ? [path]
        : [];
  });
}

test("every student-app <main> is the skip link target", () => {
  const appBar = readFileSync(
    new URL("../components/ui/StudentAppBar.tsx", import.meta.url),
    "utf8",
  );
  assert.match(appBar, /href="#main-content"/);
  const studentLayout = readFileSync(
    new URL("../app/(student)/layout.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(studentLayout, /id="main-content"/);
  const root = new URL("..", import.meta.url).pathname;
  const files = [
    ...tsxFiles(join(root, "app/(student)")),
    ...tsxFiles(join(root, "app/(preview)")),
    join(root, "app/page.tsx"),
    join(root, "app/not-found.tsx"),
    join(root, "components/student/OfflinePracticeShell.tsx"),
    join(root, "components/student/EmptyFocusScreen.tsx"),
    join(root, "components/errors/ErrorView.tsx"),
  ];
  const missing = [];
  for (const file of files) {
    // Ignore comments, which mention <main> in prose.
    const src = readFileSync(file, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    for (const tag of src.match(/<main(?=[\s>])[^>]*>/g) ?? []) {
      if (!/id="main-content"/.test(tag) || !/tabIndex=\{-1\}/.test(tag)) {
        missing.push(`${file.slice(root.length)}: ${tag}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});
