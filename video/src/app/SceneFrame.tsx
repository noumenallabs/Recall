// One scene: the device screen on Recall's grey, with the caption above (phone) or below.
import type { ReactNode } from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import { serif, ui } from "../fonts";
import { color } from "../theme";
import type { DeviceSpec } from "./devices";

export type Caption = { head: string; line?: string };

const fadeIn = (frame: number, start: number, length = 12) =>
  interpolate(frame, [start, start + length], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

export const CaptionBlock: React.FC<{
  device: DeviceSpec;
  caption: Caption;
  duration: number;
  lineAt?: number;
}> = ({ device, caption, duration, lineAt = 24 }) => {
  const frame = useCurrentFrame();
  const out = interpolate(frame, [duration - 10, duration], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const a = fadeIn(frame, 2);
  const b = fadeIn(frame, lineAt);
  const phone = device.id === "phone";
  const size = phone
    ? { head: 68, line: 40, gap: 14 }
    : device.id === "ipad"
      ? { head: 46, line: 28, gap: 8 }
      : { head: 44, line: 27, gap: 6 };
  const top = phone ? 0 : device.screenTop + device.cssHeight * device.scale;
  const height = phone ? device.screenTop : device.height - top;
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top,
        height,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        textAlign: "center",
        padding: phone ? "0 72px" : "0 120px",
        opacity: out,
      }}
    >
      <div
        style={{
          fontFamily: `'${serif}', serif`,
          fontWeight: 650,
          fontSize: size.head,
          lineHeight: 1.12,
          letterSpacing: "-0.012em",
          color: color.ink,
          opacity: a,
          transform: `translateY(${(1 - a) * 10}px)`,
        }}
      >
        {caption.head}
      </div>
      {caption.line ? (
        <div
          style={{
            fontFamily: `'${ui}', sans-serif`,
            fontSize: size.line,
            lineHeight: 1.3,
            color: color.ink2,
            marginTop: size.gap,
            opacity: b,
            transform: `translateY(${(1 - b) * 8}px)`,
          }}
        >
          {caption.line}
        </div>
      ) : null}
    </div>
  );
};

export const SceneFrame: React.FC<{
  device: DeviceSpec;
  caption?: Caption;
  duration: number;
  lineAt?: number;
  enter?: boolean;
  children: ReactNode;
}> = ({ device, caption, duration, lineAt, enter = true, children }) => {
  const frame = useCurrentFrame();
  const inA = enter ? fadeIn(frame, 0, 10) : 1;
  return (
    <AbsoluteFill style={{ background: color.surface2 }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: device.screenTop,
          display: "flex",
          justifyContent: "center",
          opacity: inA,
          transform: `translateY(${(1 - inA) * 14}px)`,
        }}
      >
        {children}
      </div>
      {caption ? (
        <CaptionBlock
          device={device}
          caption={caption}
          duration={duration}
          lineAt={lineAt}
        />
      ) : null}
    </AbsoluteFill>
  );
};

/** Smoothly moves between values at the given frames. */
export const keyframes = (frame: number, points: [number, number][]) => {
  if (points.length === 1) return points[0][1];
  return interpolate(
    frame,
    points.map((p) => p[0]),
    points.map((p) => p[1]),
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.45, 0, 0.2, 1),
    },
  );
};
