// The guide page frames the explainer player from public/help-tour (video/README.md).
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

test("help-tour page loads exactly the one player bundle that is committed", async () => {
  const html = await readFile("public/help-tour/index.html", "utf8");
  const files = await readdir("public/help-tour");
  const bundles = files.filter((f) => /^player\.[0-9a-f]{8}\.js$/.test(f));
  assert.equal(
    bundles.length,
    1,
    `expected one player bundle, found ${bundles.join(", ")}`,
  );
  const scripts = [...html.matchAll(/<script src="\.\/([^"]+)"/g)].map(
    (m) => m[1],
  );
  assert.deepEqual(scripts, bundles);
});

test("help-tour may be framed by Recall itself only, and its hashed bundle is cached", async () => {
  const config = await readFile("next.config.ts", "utf8");
  assert.match(
    config,
    /source:\s*['"]\/help-tour\/:path\*['"][\s\S]*?X-Frame-Options['"],\s*value:\s*['"]SAMEORIGIN['"][\s\S]*?frame-ancestors 'self'/,
  );
  assert.match(
    config,
    /source:\s*['"]\/help-tour\/:file\(player[\s\S]*?immutable/,
  );
});
