import {defineConfig} from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  testMatch: 'question-sets-paging.spec.ts',
  workers: 1,
  outputDir: 'paging-test-results',
  webServer: [
    {
      command: 'node tests/browser/native-staging.mjs',
      env: {RECALL_TEST_PAGING: '1'},
      url: 'http://127.0.0.1:4181/health',
      reuseExistingServer: false,
      gracefulShutdown: {signal: 'SIGTERM', timeout: 5000},
    },
    {
      command: 'npm run start -- --hostname 127.0.0.1 --port 4182',
      url: 'http://127.0.0.1:4182',
      env: {
        LOCAL_FIXTURE_PREVIEW: '0',
        DATABASE_AUTH_URL: 'postgres://recall_auth_test@127.0.0.1:4183/postgres',
        DATABASE_REVIEW_URL: 'postgres://recall_review_test@127.0.0.1:4183/postgres',
        BETTER_AUTH_URL: 'http://127.0.0.1:4182',
        BETTER_AUTH_SECRET: 'isolated-test-secret-never-use-in-live-81294',
        SMTP_URL: 'smtp://127.0.0.1:4184',
        SMTP_FROM: 'local@fixture.invalid',
      },
      reuseExistingServer: false,
    },
  ],
  use: {
    baseURL: 'http://127.0.0.1:4182',
    viewport: {width: 360, height: 780},
    reducedMotion: 'reduce',
    launchOptions: {executablePath: process.env.CHROMIUM_PATH},
  },
});
