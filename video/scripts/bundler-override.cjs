// Bundler changes shared by the video (remotion.config.ts) and the live player build.
// The video imports Recall's own components and stylesheets from the repo root (../components, ../app).
const path = require("node:path");
const { NormalModuleReplacementPlugin } = require("@rspack/core");

module.exports = function makeOverride(here) {
  const shim = (file) => path.join(here, "src/shims", file);
  const appStyles = path.resolve(here, "../app");
  return (config) => ({
    ...config,
    resolve: {
      ...config.resolve,
      // Recall's components live outside this folder; resolve their packages from here.
      modules: [path.join(here, "node_modules"), "node_modules"],
      alias: {
        ...(config.resolve?.alias ?? {}),
        "next/link": shim("next-link.tsx"),
        "next/navigation": shim("next-navigation.ts"),
        "lucide-react": shim("lucide-react.tsx"),
        "server-only": shim("empty.ts"),
      },
    },
    plugins: [
      ...(config.plugins ?? []),
      // Recall's server actions reach the database; the video swaps in ones that do nothing.
      new NormalModuleReplacementPlugin(
        /[\\/]app[\\/]((?:student|question-issue)-)?actions$/,
        shim("server-actions.ts"),
      ),
    ],
    module: {
      ...config.module,
      rules: [
        {
          test: /\.css$/,
          include: [appStyles],
          enforce: "pre",
          use: [path.join(here, "scripts/container-queries-loader.cjs")],
        },
        ...(config.module?.rules ?? []),
      ],
    },
  });
};
