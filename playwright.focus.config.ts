import {defineConfig} from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser',
  testMatch: 'transition-focus.spec.ts',
  webServer: {
    command: 'npm run start -- --hostname 127.0.0.1 --port 4195',
    url: 'http://127.0.0.1:4195/preview/practice',
    env: {LOCAL_KIT: '1'},
    reuseExistingServer: false,
    timeout: 60000,
  },
  use: {
    baseURL: 'http://127.0.0.1:4195',
    launchOptions: {executablePath: process.env.CHROMIUM_PATH},
    viewport: {width: 1280, height: 900},
  },
});
