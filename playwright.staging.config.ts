import { defineRecallPlaywrightConfig } from "./playwright.base.ts";

const useDraft = process.env.RECALL_TEST_DRAFT_PACKET === "1";
export default defineRecallPlaywrightConfig({
  testMatch: useDraft ? "cardiovascular.spec.ts" : "staging.spec.ts",
  workers: 1,
  outputDir: useDraft ? "cardiovascular-test-results" : "staging-test-results",
  webServer: [
    {
      command: "node tests/browser/native-staging.mjs",
      url: "http://127.0.0.1:4181/health",
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
    },
    {
      command: "npm run start -- --hostname 127.0.0.1 --port 4182",
      url: "http://127.0.0.1:4182",
      env: {
        LOCAL_FIXTURE_PREVIEW: "0",
        DATABASE_AUTH_URL:
          "postgres://recall_auth_test@127.0.0.1:4183/postgres",
        DATABASE_REVIEW_URL:
          "postgres://recall_review_test@127.0.0.1:4183/postgres",
        BETTER_AUTH_URL: "http://127.0.0.1:4182",
        BETTER_AUTH_SECRET: "isolated-test-secret-never-use-in-live-81294",
        SMTP_URL: "smtp://127.0.0.1:4184",
        SMTP_FROM: "local@fixture.invalid",
      },
      reuseExistingServer: false,
    },
  ],
  use: {
    baseURL: "http://127.0.0.1:4182",
    viewport: { width: 390, height: 844 },
  },
});
