/**
 * All configuration options: https://remotion.dev/docs/config
 * The video imports Recall's own components and stylesheets from the repo root (../components, ../app).
 */

import { Config } from "@remotion/cli/config";
import makeOverride from './scripts/bundler-override.cjs';

Config.setRspack(true);
Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
Config.setDefaultPremountInSeconds(2);

// Render browser: set REMOTION_BROWSER to a Chrome Headless Shell path when the
// default download host is unreachable (e.g. a sandbox). Leave unset on a laptop.
if (process.env.REMOTION_BROWSER) {
  Config.setBrowserExecutable(process.env.REMOTION_BROWSER);
}

// Shared with the live player build (scripts/build-player.mjs).
Config.overrideBundlerConfig(makeOverride(process.cwd()));
