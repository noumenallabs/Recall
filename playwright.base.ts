import { defineConfig, type PlaywrightTestConfig } from "@playwright/test";

export const basePlaywrightUse = {
  trace: "retain-on-failure",
  screenshot: "only-on-failure",
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
  },
} satisfies NonNullable<PlaywrightTestConfig["use"]>;

export function defineRecallPlaywrightConfig(
  config: PlaywrightTestConfig,
): PlaywrightTestConfig {
  const { use, ...rest } = config;
  return defineConfig({
    testDir: "./tests/browser",
    ...rest,
    use: {
      ...basePlaywrightUse,
      ...use,
      launchOptions: {
        ...basePlaywrightUse.launchOptions,
        executablePath: process.env.CHROMIUM_PATH,
        ...use?.launchOptions,
      },
    },
  });
}
