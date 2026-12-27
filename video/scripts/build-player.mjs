// Builds the live player into out/player: a page, its scripts and the files from public/.
// Copy that folder to Recall's public/help-tour to serve it on the guide page.
//   node scripts/build-player.mjs [outDir]
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { BundlerInternals } = require("@remotion/bundler");
const { rspack } = require("@rspack/core");
const makeOverride = require("./bundler-override.cjs");

const here = process.cwd();
const outDir = path.resolve(process.argv[2] ?? "out/player");
const entry = path.join(here, "player/entry.tsx");

const [, base] = await BundlerInternals.rspackConfig({
  entry,
  userDefinedComponent: entry,
  outDir,
  environment: "production",
  bundlerOverride: makeOverride(here),
  rspackOverride: (c) => c,
  enableCaching: false,
  remotionRoot: here,
  poll: null,
  extraPlugins: [],
});

const config = {
  ...base,
  entry: { player: entry },
  devtool: false,
  output: {
    path: outDir,
    filename: "[name].[contenthash:8].js",
    chunkFilename: "[contenthash:8].js",
    assetModuleFilename: "[contenthash:8][ext]",
    publicPath: "auto",
    clean: true,
  },
  optimization: {
    ...base.optimization,
    minimize: true,
    splitChunks: false,
    runtimeChunk: false,
  },
};

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });
const stats = await new Promise((resolve, reject) =>
  rspack(config).run((err, s) =>
    err
      ? reject(err)
      : s.hasErrors()
        ? reject(new Error(s.toString({ all: false, errors: true })))
        : resolve(s),
  ),
);
const js = Object.keys(stats.compilation.assets).filter(
  (f) => f.startsWith("player.") && f.endsWith(".js"),
);
const html = (
  await readFile(path.join(here, "player/index.html"), "utf8")
).replace(
  "<!--SCRIPTS-->",
  js.map((f) => `<script src="./${f}"></script>`).join("\n    "),
);
await writeFile(path.join(outDir, "index.html"), html);
// The fonts and the concept catalog the screens fetch.
for (const dir of await readdir(path.join(here, "public"))) {
  await cp(path.join(here, "public", dir), path.join(outDir, dir), {
    recursive: true,
  });
}
console.log("Built", outDir, js);
