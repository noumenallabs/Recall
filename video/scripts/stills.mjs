// Renders checking stills from a bundle made by `npx remotion bundle`:
//   node scripts/stills.mjs <compositionId>:<frame>[,<frame>...] ...
import path from "node:path";
import { renderStill, selectComposition } from "@remotion/renderer";

const serveUrl = path.resolve("build");
const browserExecutable = process.env.REMOTION_BROWSER ?? null;
for (const arg of process.argv.slice(2)) {
  const [id, frames] = arg.split(":");
  const composition = await selectComposition({
    serveUrl,
    id,
    browserExecutable,
  });
  for (const f of (frames ?? "0").split(",")) {
    const output = `out/s-${id}-${f}.png`;
    await renderStill({
      serveUrl,
      composition,
      frame: Number(f),
      output,
      browserExecutable,
      overwrite: true,
    });
    console.log(output);
  }
}
