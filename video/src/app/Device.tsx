import type { CSSProperties, ReactNode } from "react";
import { PathContext } from "../shims/next-navigation";
import { StudentAppBar } from "../../../components/ui/StudentAppBar";
import { BottomNav } from "../../../components/ui";
import { SvgDefs } from "../../../components/svg/ExamPrimitives";
import type { DeviceSpec } from "./devices";
import "./styles";
import "../fonts";

export type Camera = {
  // 1 shows the whole screen; 1.6 zooms in on the point (x, y), given in app CSS pixels.
  zoom: number;
  x: number;
  y: number;
};

export const WHOLE: Camera = { zoom: 1, x: 0, y: 0 };

/**
 * One device screen showing Recall at the path given, with the app's own bar and navigation.
 * scrollY moves the page under the fixed bars, the way a student scrolls.
 */
export const Device: React.FC<{
  device: DeviceSpec;
  path: string;
  scrollY?: number;
  camera?: Camera;
  chrome?: boolean;
  style?: CSSProperties;
  overlay?: ReactNode;
  children: ReactNode;
}> = ({
  device,
  path,
  scrollY = 0,
  camera = WHOLE,
  chrome = true,
  style,
  overlay,
  children,
}) => {
  const { cssWidth, cssHeight, scale } = device;
  // A phone has a status bar above the page.
  const bar = device.id === "phone" ? 30 : 0;
  // Keep the zoomed point inside the screen so the edges never show.
  const z = Math.max(1, camera.zoom);
  const tx = Math.min(
    0,
    Math.max(cssWidth - cssWidth * z, cssWidth / 2 - camera.x * z),
  );
  const ty = Math.min(
    0,
    Math.max(cssHeight - cssHeight * z, cssHeight / 2 - camera.y * z),
  );
  return (
    <div
      style={{
        width: cssWidth * scale,
        height: cssHeight * scale,
        borderRadius: device.id === "phone" ? 44 : 20,
        overflow: "hidden",
        boxShadow:
          "0 0 0 1px var(--line, #DDE3EE), 0 24px 60px rgba(21, 23, 28, 0.10)",
        background: "var(--bg, #FFFFFF)",
        position: "relative",
        ...style,
      }}
    >
      <div
        style={{
          width: cssWidth,
          height: cssHeight,
          transform: `scale(${scale}) translate(${tx}px, ${ty}px) scale(${z})`,
          transformOrigin: "0 0",
        }}
      >
        <PathContext.Provider value={path}>
          {bar ? <StatusBar height={bar} /> : null}
          <div
            className="device-screen"
            style={{ width: cssWidth, height: cssHeight - bar }}
          >
            <SvgDefs />
            <div
              data-scroll
              style={{ marginTop: -scrollY, position: "relative" }}
            >
              {chrome ? <StudentAppBar /> : null}
              {children}
            </div>
            {chrome ? <BottomNav /> : null}
            {overlay ? (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  pointerEvents: "none",
                  zIndex: 1000,
                }}
              >
                {overlay}
              </div>
            ) : null}
          </div>
        </PathContext.Provider>
      </div>
    </div>
  );
};

const StatusBar: React.FC<{ height: number }> = ({ height }) => (
  <div
    style={{
      height,
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      padding: "2px 26px 0",
      background: "var(--bg, #FFFFFF)",
      color: "var(--ink, #15171C)",
      fontFamily: "Roboto, sans-serif",
      fontSize: 13,
      fontWeight: 500,
    }}
  >
    <span>9:30</span>
    <svg width="46" height="12" viewBox="0 0 46 12" aria-hidden="true">
      <path d="M1 11 L11 1 L11 11 Z" fill="currentColor" />
      <path
        d="M16 4.5 C19.5 1.5 24.5 1.5 28 4.5 L22 11 Z"
        fill="currentColor"
      />
      <rect
        x="32"
        y="2"
        width="12"
        height="9"
        rx="2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <rect
        x="33.6"
        y="3.6"
        width="7.6"
        height="5.8"
        rx="1"
        fill="currentColor"
      />
    </svg>
  </div>
);
