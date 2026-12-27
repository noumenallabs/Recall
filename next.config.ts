import type { NextConfig } from "next";
import conceptCatalog from "./lib/concept-catalog-current.json";
const settings: NextConfig = {
  poweredByHeader: false,
  outputFileTracingIncludes: {
    "/api/anki/parse": ["./lib/anki-apkg-worker.mjs"],
    "/api/anki/export": ["./lib/anki-apkg-worker.mjs"],
    "/settings/export/anki": ["./lib/anki-apkg-worker.mjs"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
      // The guide page shows the explainer player from /help-tour in a frame on the same site.
      {
        source: "/help-tour/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        ],
      },
      // The player script (~1 MB) is named by its content hash, so it can be cached for good.
      {
        source: "/help-tour/:file(player\\.[0-9a-f]{8}\\.js)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      // Restore immutable caching for Next's reserved compiled, versioned assets.
      ...(process.env.NODE_ENV === "production"
        ? [
            {
              source: "/_next/static/:path*",
              headers: [
                {
                  key: "Cache-Control",
                  value: "public, max-age=31536000, immutable",
                },
              ],
            },
          ]
        : []),
      // The other cache override is this exact names-only content hash.
      {
        source: conceptCatalog.href,
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
};
export default settings;
