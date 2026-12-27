import { defineRecallPlaywrightConfig } from "./playwright.base.ts";

export default defineRecallPlaywrightConfig({
  testMatch: [
    "review.spec.ts",
    "polish-regression.spec.ts",
    "reflow-320.spec.ts",
    "a11y-live-region.spec.ts",
    "reading-controls.spec.ts",
    "forced-colors.spec.ts",
    "exam-tools-a11y.spec.ts",
  ],
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1 --port 4179",
    url: "http://127.0.0.1:4179",
    env: { LOCAL_FIXTURE_PREVIEW: "1", LOCAL_KIT: "1" },
    reuseExistingServer: false,
    timeout: 60000,
  },
  use: { baseURL: "http://127.0.0.1:4179" },
  projects: [
    {
      name: "mobile",
      use: {
        viewport: { width: 360, height: 800 },
        isMobile: true,
        hasTouch: true,
      },
    },
    { name: "desktop", use: { viewport: { width: 1440, height: 1000 } } },
  ],
});
