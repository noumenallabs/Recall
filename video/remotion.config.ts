/**
 * All configuration options: https://remotion.dev/docs/config
 * The video imports Recall's own components and stylesheets from the repo root (../components, ../app).
 */

import path from 'node:path';
import { Config } from "@remotion/cli/config";
import { NormalModuleReplacementPlugin } from '@rspack/core';

Config.setRspack(true);
Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
Config.setDefaultPremountInSeconds(2);

// Render browser: set REMOTION_BROWSER to a Chrome Headless Shell path when the
// default download host is unreachable (e.g. a sandbox). Leave unset on a laptop.
if (process.env.REMOTION_BROWSER) {
  Config.setBrowserExecutable(process.env.REMOTION_BROWSER);
}

const here = process.cwd();
const shim = (file: string) => path.join(here, 'src/shims', file);
const appStyles = path.resolve(here, '../app');

Config.overrideBundlerConfig((config) => ({
  ...config,
  resolve: {
    ...config.resolve,
    // Recall's components live outside this folder; resolve their packages from here.
    modules: [path.join(here, 'node_modules'), 'node_modules'],
    alias: {
      ...(config.resolve?.alias ?? {}),
      'next/link': shim('next-link.tsx'),
      'next/navigation': shim('next-navigation.ts'),
      'lucide-react': shim('lucide-react.tsx'),
      'server-only': shim('empty.ts'),
    },
  },
  plugins: [
    ...(config.plugins ?? []),
    // Recall's server actions reach the database; the video swaps in ones that do nothing.
    new NormalModuleReplacementPlugin(/[\\/]app[\\/](student|question-issue)-actions$/, shim('server-actions.ts')),
  ],
  module: {
    ...config.module,
    rules: [
      {
        test: /\.css$/,
        include: [appStyles],
        enforce: 'pre' as const,
        use: [path.join(here, 'scripts/container-queries-loader.cjs')],
      },
      ...(config.module?.rules ?? []),
    ],
  },
}));
