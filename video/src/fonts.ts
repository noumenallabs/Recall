import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

// Recall uses Source Serif 4 (headings, stems), Caveat 700 (examiner pen) and the
// system UI stack. Inter stands in for the system UI so renders match on every machine.
// Files live in public/fonts (SIL Open Font License, from Google Fonts), so renders
// need no network access.
export const serif = "Source Serif 4";
export const hand = "Caveat";
export const ui = "Inter";

loadFont({
  family: serif,
  url: staticFile("fonts/source-serif-4.woff2"),
  weight: "400 700",
});
loadFont({
  family: hand,
  url: staticFile("fonts/caveat.woff2"),
  weight: "700",
});
loadFont({
  family: ui,
  url: staticFile("fonts/inter.woff2"),
  weight: "400 700",
});
// Recall's interface face is the phone's own system font. Most students are on Android, so the video uses Roboto.
export const appUi = "Roboto";
loadFont({
  family: appUi,
  url: staticFile("fonts/roboto.woff2"),
  weight: "400 700",
});
