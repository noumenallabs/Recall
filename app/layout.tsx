import localFont from "next/font/local";
import { cookies } from "next/headers";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Analytics } from "@vercel/analytics/next";
import { SvgDefs } from "../components/svg/ExamPrimitives";
import { PerfNavTimer } from "../components/PerfNavTimer";
import { FreshAfterChange } from "../components/FreshAfterChange";
import { LiveRegionProvider } from "../components/ui/LiveRegion";
import {
  parseTextSizePref,
  parseThemePref,
  TEXT_SIZE_COOKIE,
  THEME_COOKIE,
} from "../lib/reading-prefs";
import "./globals.css";
import "./styles/redesign-home.css";
import "./styles/redesign-question.css";
import "./styles/redesign-progress.css";
import "./styles/redesign-screens.css";
import "./styles/forced-colors.css";

// Unified typography (A3): Source Serif 4 for stems/headings, system UI face for interface chrome,
// and Caveat (non-preloaded) only for short examiner marks.
const serifFace = localFont({
  src: "../node_modules/@fontsource-variable/source-serif-4/files/source-serif-4-latin-standard-normal.woff2",
  variable: "--font-serif-face",
  weight: "200 900",
  style: "normal",
  display: "swap",
});
const serifItalicFace = localFont({
  src: "../node_modules/@fontsource-variable/source-serif-4/files/source-serif-4-latin-standard-italic.woff2",
  variable: "--font-serif-italic-face",
  weight: "200 900",
  style: "italic",
  preload: false,
  display: "swap",
});
const handFace = localFont({
  src: "../node_modules/@fontsource/caveat/files/caveat-latin-700-normal.woff2",
  weight: "700",
  preload: false,
  variable: "--font-hand-face",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Recall · NEET-PG practice", template: "%s · Recall" },
  description:
    "NEET-PG practice that marks each answer and helps schedule what to study next.",
  manifest: "/manifest.json",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
  applicationName: "Recall",
  creator: "Noumenal Labs",
  publisher: "Noumenal Labs",
  authors: [{ name: "Noumenal Labs" }],
  openGraph: { type: "website", siteName: "Recall" },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FFFFFF" },
    { media: "(prefers-color-scheme: dark)", color: "#111318" },
  ],
};

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  // Real-phone timing (lib/perf-client) is sent only when the server's perf logs are on.
  const perf = process.env.RECALL_PERF_LOGS === "1";
  const jar = await cookies();
  const theme = parseThemePref(jar.get(THEME_COOKIE)?.value);
  const textSize = parseTextSizePref(jar.get(TEXT_SIZE_COOKIE)?.value);
  return (
    <html
      lang="en-IN"
      className={`${serifFace.variable} ${serifItalicFace.variable} ${handFace.variable}`}
      data-theme={theme === "system" ? undefined : theme}
      data-text-size={textSize}
      data-perf={perf ? "1" : undefined}
    >
      <body>
        <SvgDefs />
        <LiveRegionProvider>{children}</LiveRegionProvider>
        <FreshAfterChange />
        {perf ? <PerfNavTimer /> : null}
        <Analytics />
      </body>
    </html>
  );
}
