import { defineRecallPlaywrightConfig } from "./playwright.base.ts";

// Guest mode: no sign-in, no SMTP. Same seeded native PostgreSQL as the traps suite.
export default defineRecallPlaywrightConfig({
  testMatch: "guest.spec.ts",
  workers: 1,
  outputDir: "guest-test-results",
  webServer: [
    {
      command: "node tests/browser/native-staging.mjs",
      env: { RECALL_TEST_TRAPS: "1" },
      url: "http://127.0.0.1:4181/health",
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
    },
    {
      command: "npm run start -- --hostname 127.0.0.1 --port 4182",
      url: "http://127.0.0.1:4182",
      env: {
        LOCAL_FIXTURE_PREVIEW: "0",
        RECALL_GUEST_MODE: "1",
        RECALL_ONBOARDING: "1",
        DATABASE_AUTH_URL:
          "postgres://recall_auth_test@127.0.0.1:4183/postgres",
        DATABASE_REVIEW_URL:
          "postgres://recall_review_test@127.0.0.1:4183/postgres",
        BETTER_AUTH_URL: "http://127.0.0.1:4182",
        BETTER_AUTH_SECRET: "isolated-test-secret-never-use-in-live-81294",
      },
      reuseExistingServer: false,
    },
  ],
  use: {
    baseURL: "http://127.0.0.1:4182",
    viewport: { width: 360, height: 780 },
    reducedMotion: "reduce",
  },
});
