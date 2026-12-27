import {
  AbsoluteFill,
  Easing,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Circle } from "@remotion/rough-notation";
import { color } from "../theme";
import { hand, serif, ui } from "../fonts";

// Placeholder end card used to check fonts, colours and the render pipeline.
export const EndCard: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill
      style={{
        backgroundColor: color.bg,
        padding: "0 96px",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          fontFamily: `'${serif}', serif`,
          fontWeight: 700,
          fontSize: 132,
          letterSpacing: "-0.015em",
          color: color.ink,
          opacity: interpolate(frame, [0, 0.6 * fps], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      >
        Recall
      </div>
      <div
        style={{
          fontFamily: `'${ui}', sans-serif`,
          fontSize: 52,
          lineHeight: 1.3,
          color: color.ink2,
          marginTop: 24,
        }}
      >
        NEET-PG and INI-CET practice that{" "}
        <Circle
          color={color.accent}
          strokeWidth={4}
          progress={interpolate(frame, [0.8 * fps, 1.6 * fps], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: Easing.bezier(0.16, 1, 0.3, 1),
          })}
        >
          remembers
        </Circle>{" "}
        what you miss
      </div>
      <div
        style={{
          fontFamily: `'${hand}', cursive`,
          fontWeight: 700,
          fontSize: 72,
          color: color.trap,
          marginTop: 64,
        }}
      >
        Sure, but wrong
      </div>
      <div
        style={{
          marginTop: 96,
          alignSelf: "flex-start",
          backgroundColor: color.accent,
          color: color.accentInk,
          fontFamily: `'${ui}', sans-serif`,
          fontWeight: 600,
          fontSize: 48,
          padding: "28px 48px",
          borderRadius: 8,
        }}
      >
        Start my baseline
      </div>
    </AbsoluteFill>
  );
};
