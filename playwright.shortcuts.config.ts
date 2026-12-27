import { defineRecallPlaywrightConfig } from "./playwright.base.ts";

export default defineRecallPlaywrightConfig({
  testMatch: "shortcuts.spec.ts",
  outputDir: "shortcuts-test-results",
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1 --port 4192",
    url: "http://127.0.0.1:4192/preview/settings",
    env: { LOCAL_KIT: "1" },
    reuseExistingServer: false,
    timeout: 60000,
  },
  use: {
    baseURL: "http://127.0.0.1:4192",
  },
  projects: [
    {
      name: "mobile",
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
    { name: "desktop", use: { viewport: { width: 1440, height: 960 } } },
  ],
});
