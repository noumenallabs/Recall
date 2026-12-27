// Renders each screen in screens/ to png/ with a local stand-in for the canvas runtime (screens/support.js).
// Usage: node docs/design/missing-pieces/render.cjs   (needs Playwright with Chromium)
// The pictures are close to the canvas but are not the canvas viewer itself: interactions show their first state only.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const src = path.join(__dirname, "screens");
const out = path.join(__dirname, "png");
(async () => {
  // Set CHROMIUM_PATH if the project's Playwright version has no matching browser installed.
  const browser = await chromium.launch(
    process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH }
      : {},
  );
  const page = await browser.newPage({
    deviceScaleFactor: 2,
    viewport: { width: 1100, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const f of fs
    .readdirSync(src)
    .filter((n) => n.endsWith(".dc.html"))
    .sort()) {
    await page.goto("file://" + path.join(src, f));
    await page
      .waitForSelector("body[data-rendered]", { timeout: 5000 })
      .catch(() => errors.push(f + ": not rendered"));
    await page.waitForTimeout(400);
    await page
      .locator("x-dc > *")
      .first()
      .screenshot({ path: path.join(out, f.replace(".dc.html", ".png")) });
  }
  await browser.close();
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exit(1);
  }
})();
