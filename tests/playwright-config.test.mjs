import assert from "node:assert/strict";
import test from "node:test";
import {
  basePlaywrightUse,
  defineRecallPlaywrightConfig,
} from "../playwright.base.ts";

const CONFIG_EXPECTATIONS = [
  {
    file: "../playwright.config.ts",
    testMatch: [
      "review.spec.ts",
      "polish-regression.spec.ts",
      "reflow-320.spec.ts",
      "a11y-live-region.spec.ts",
      "reading-controls.spec.ts",
      "forced-colors.spec.ts",
      "exam-tools-a11y.spec.ts",
    ],
    outputDir: undefined,
    workers: undefined,
    baseURL: "http://127.0.0.1:4179",
    viewport: undefined,
    reducedMotion: undefined,
    projectNames: ["mobile", "desktop"],
  },
  {
    file: "../playwright.guest.config.ts",
    testMatch: "guest.spec.ts",
    outputDir: "guest-test-results",
    workers: 1,
    baseURL: "http://127.0.0.1:4182",
    viewport: { width: 360, height: 780 },
    reducedMotion: "reduce",
    projectNames: undefined,
  },
  {
    file: "../playwright.lab.config.ts",
    testMatch: ["lab.spec.ts", "lab-learner.spec.ts"],
    outputDir: "lab-test-results",
    workers: undefined,
    baseURL: "http://127.0.0.1:4191",
    viewport: undefined,
    reducedMotion: undefined,
    projectNames: ["mobile", "desktop"],
  },
  {
    file: "../playwright.paging.config.ts",
    testMatch: "question-sets-paging.spec.ts",
    outputDir: "paging-test-results",
    workers: 1,
    baseURL: "http://127.0.0.1:4182",
    viewport: { width: 360, height: 780 },
    reducedMotion: "reduce",
    projectNames: undefined,
  },
  {
    file: "../playwright.shortcuts.config.ts",
    testMatch: "shortcuts.spec.ts",
    outputDir: "shortcuts-test-results",
    workers: undefined,
    baseURL: "http://127.0.0.1:4192",
    viewport: undefined,
    reducedMotion: undefined,
    projectNames: ["mobile", "desktop"],
  },
  {
    file: "../playwright.staging.config.ts",
    testMatch: "staging.spec.ts",
    outputDir: "staging-test-results",
    workers: 1,
    baseURL: "http://127.0.0.1:4182",
    viewport: { width: 390, height: 844 },
    reducedMotion: undefined,
    projectNames: undefined,
  },
  {
    file: "../playwright.traps.config.ts",
    testMatch: "traps.spec.ts",
    outputDir: "traps-test-results",
    workers: 1,
    baseURL: "http://127.0.0.1:4182",
    viewport: { width: 360, height: 780 },
    reducedMotion: "reduce",
    projectNames: undefined,
  },
];

test("playwright.base.ts defines failure trace and screenshot defaults without video", () => {
  assert.equal(basePlaywrightUse.trace, "retain-on-failure");
  assert.equal(basePlaywrightUse.screenshot, "only-on-failure");
  assert.equal("video" in basePlaywrightUse, false);
});

test("defineRecallPlaywrightConfig merges suite use and launchOptions overrides cleanly", () => {
  const prevChromium = process.env.CHROMIUM_PATH;
  process.env.CHROMIUM_PATH = "/usr/bin/test-chromium";
  try {
    const merged = defineRecallPlaywrightConfig({
      testMatch: "example.spec.ts",
      use: {
        baseURL: "http://127.0.0.1:4999",
        viewport: { width: 375, height: 812 },
        reducedMotion: "reduce",
        launchOptions: { args: ["--disable-gpu"] },
      },
    });
    assert.equal(merged.testDir, "./tests/browser");
    assert.equal(merged.use?.trace, "retain-on-failure");
    assert.equal(merged.use?.screenshot, "only-on-failure");
    assert.equal(merged.use?.video, undefined);
    assert.equal(merged.use?.baseURL, "http://127.0.0.1:4999");
    assert.deepEqual(merged.use?.viewport, { width: 375, height: 812 });
    assert.equal(merged.use?.reducedMotion, "reduce");
    assert.deepEqual(merged.use?.launchOptions, {
      executablePath: "/usr/bin/test-chromium",
      args: ["--disable-gpu"],
    });
  } finally {
    if (prevChromium === undefined) {
      delete process.env.CHROMIUM_PATH;
    } else {
      process.env.CHROMIUM_PATH = prevChromium;
    }
  }
});

test("all 7 Playwright configs inherit failure diagnostics and preserve suite settings", async () => {
  const prevDraft = process.env.RECALL_TEST_DRAFT_PACKET;
  delete process.env.RECALL_TEST_DRAFT_PACKET;
  try {
    for (const expected of CONFIG_EXPECTATIONS) {
      const mod = await import(`${expected.file}?default-check`);
      const cfg = mod.default;
      assert.equal(cfg.testDir, "./tests/browser", expected.file);
      assert.deepEqual(cfg.testMatch, expected.testMatch, expected.file);
      assert.equal(cfg.outputDir, expected.outputDir, expected.file);
      assert.equal(cfg.workers, expected.workers, expected.file);
      assert.equal(cfg.use?.trace, "retain-on-failure", expected.file);
      assert.equal(cfg.use?.screenshot, "only-on-failure", expected.file);
      assert.equal(cfg.use?.video, undefined, expected.file);
      assert.equal(cfg.use?.baseURL, expected.baseURL, expected.file);
      assert.deepEqual(cfg.use?.viewport, expected.viewport, expected.file);
      assert.equal(
        cfg.use?.reducedMotion,
        expected.reducedMotion,
        expected.file,
      );
      assert.equal(
        cfg.use?.launchOptions?.executablePath,
        process.env.CHROMIUM_PATH,
        expected.file,
      );
      assert.deepEqual(
        cfg.projects?.map((p) => p.name),
        expected.projectNames,
        expected.file,
      );
      assert.ok(cfg.webServer, `${expected.file} should preserve webServer`);
    }
  } finally {
    if (prevDraft === undefined) {
      delete process.env.RECALL_TEST_DRAFT_PACKET;
    } else {
      process.env.RECALL_TEST_DRAFT_PACKET = prevDraft;
    }
  }
});

test("playwright.staging.config.ts preserves RECALL_TEST_DRAFT_PACKET toggle", async () => {
  const prevDraft = process.env.RECALL_TEST_DRAFT_PACKET;
  process.env.RECALL_TEST_DRAFT_PACKET = "1";
  try {
    const mod = await import("../playwright.staging.config.ts?draft-check");
    const cfg = mod.default;
    assert.equal(cfg.testMatch, "cardiovascular.spec.ts");
    assert.equal(cfg.outputDir, "cardiovascular-test-results");
    assert.equal(cfg.use?.trace, "retain-on-failure");
    assert.equal(cfg.use?.screenshot, "only-on-failure");
  } finally {
    if (prevDraft === undefined) {
      delete process.env.RECALL_TEST_DRAFT_PACKET;
    } else {
      process.env.RECALL_TEST_DRAFT_PACKET = prevDraft;
    }
  }
});
