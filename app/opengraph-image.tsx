import { ImageResponse } from "next/og";
import { MAKER_NAME } from "../lib/brand";

// Link preview for the whole site. Static: built once at build time, no request-time data.
export const alt = "Recall: NEET-PG practice, spaced around what you miss.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const accent = "#2340C8";

export default function Image() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: "#FFFFFF",
        borderTop: `14px solid ${accent}`,
        padding: "72px 88px 56px",
        color: "#14161C",
      }}
    >
      <div
        style={{
          display: "flex",
          fontSize: 44,
          fontWeight: 700,
          color: accent,
          letterSpacing: "-0.01em",
        }}
      >
        Recall
      </div>
      <div
        style={{
          display: "flex",
          marginTop: 56,
          fontSize: 68,
          fontWeight: 700,
          lineHeight: 1.08,
          letterSpacing: "-0.02em",
          maxWidth: 980,
        }}
      >
        NEET-PG practice, spaced around what you miss.
      </div>
      <div
        style={{
          display: "flex",
          marginTop: 28,
          fontSize: 30,
          lineHeight: 1.4,
          color: "#4A5060",
          maxWidth: 940,
        }}
      >
        Reviewed questions every day, a baseline on day one and a recheck on day
        thirty.
      </div>
      <div style={{ display: "flex", flexGrow: 1 }} />
      <div
        style={{
          display: "flex",
          justifyContent: "flex-end",
          fontSize: 22,
          color: "#6B7282",
        }}
      >
        {MAKER_NAME}
      </div>
    </div>,
    { ...size },
  );
}
