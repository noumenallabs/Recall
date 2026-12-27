// Marks drawn over the screen in Recall's own pen: red where marks are lost, blue for wins.
import { Easing, interpolate, useCurrentFrame } from "remotion";
import type { Anchor } from "./drive";

const ease = Easing.bezier(0.16, 1, 0.3, 1);
const progress = (frame: number, start: number, length: number) =>
  interpolate(frame, [start, start + length], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ease,
  });

type Where = { anchor?: Anchor; fixed?: boolean; scrollY: number };
const box = ({ anchor, fixed, scrollY }: Where) => {
  if (!anchor) return null;
  const r = fixed ? anchor.screen : anchor.content;
  return { ...r, y: fixed ? r.y : r.y - scrollY };
};

export const PEN = {
  red: "var(--pen, #C81E33)",
  blue: "var(--accent, #2340C8)",
};

/** A hand-drawn loop around an element. */
export const PenRing: React.FC<
  Where & { at: number; color?: string; pad?: number; out?: number }
> = ({ at, color = PEN.red, pad = 8, out, ...where }) => {
  const frame = useCurrentFrame();
  const b = box(where);
  if (!b || frame < at) return null;
  const p = progress(frame, at, 16);
  const fade =
    out === undefined
      ? 1
      : interpolate(frame, [out, out + 8], [1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const rx = b.w / 2 + pad;
  const ry = b.h / 2 + pad;
  // A loop that overshoots its start a little, like a pen stroke.
  const d = `M ${cx - rx * 0.92} ${cy - ry * 0.35}
    C ${cx - rx * 0.9} ${cy - ry * 1.12}, ${cx + rx * 0.98} ${cy - ry * 1.18}, ${cx + rx * 1.02} ${cy - ry * 0.05}
    C ${cx + rx * 1.04} ${cy + ry * 1.1}, ${cx - rx * 1.02} ${cy + ry * 1.14}, ${cx - rx * 1.03} ${cy + ry * 0.1}
    C ${cx - rx * 1.02} ${cy - ry * 0.55}, ${cx - rx * 0.6} ${cy - ry * 0.98}, ${cx - rx * 0.2} ${cy - ry * 1.04}`;
  return (
    <svg
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        overflow: "visible",
        opacity: fade,
      }}
      width={1}
      height={1}
    >
      <path
        d={d}
        pathLength={1}
        fill="none"
        stroke={color}
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeDasharray={1}
        strokeDashoffset={1 - p}
      />
    </svg>
  );
};

/** A pen underline below an element. */
export const PenUnderline: React.FC<
  Where & { at: number; color?: string; out?: number }
> = ({ at, color = PEN.red, out, ...where }) => {
  const frame = useCurrentFrame();
  const b = box(where);
  if (!b || frame < at) return null;
  const p = progress(frame, at, 12);
  const fade =
    out === undefined
      ? 1
      : interpolate(frame, [out, out + 8], [1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
  const y = b.y + b.h + 3;
  const d = `M ${b.x - 2} ${y + 1} C ${b.x + b.w * 0.3} ${y - 2}, ${b.x + b.w * 0.7} ${y + 3}, ${b.x + b.w + 3} ${y - 1}`;
  return (
    <svg
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        overflow: "visible",
        opacity: fade,
      }}
      width={1}
      height={1}
    >
      <path
        d={d}
        pathLength={1}
        fill="none"
        stroke={color}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeDasharray={1}
        strokeDashoffset={1 - p}
      />
    </svg>
  );
};

/** A note in Recall's hand face, written beside an element. */
export const PenNote: React.FC<
  Where & {
    at: number;
    text: string;
    color?: string;
    side?: "right" | "left" | "above" | "below";
    size?: number;
    dx?: number;
    dy?: number;
  }
> = ({
  at,
  text,
  color = PEN.red,
  side = "right",
  size = 22,
  dx = 0,
  dy = 0,
  ...where
}) => {
  const frame = useCurrentFrame();
  const b = box(where);
  if (!b || frame < at) return null;
  const p = progress(frame, at, 14);
  const pos =
    side === "right"
      ? { left: b.x + b.w + 12, top: b.y + b.h / 2 - size * 0.7 }
      : side === "left"
        ? {
            left: b.x - 12,
            top: b.y + b.h / 2 - size * 0.7,
            transform: "translateX(-100%)",
          }
        : side === "above"
          ? { left: b.x, top: b.y - size * 1.5 }
          : { left: b.x, top: b.y + b.h + 6 };
  return (
    <div
      style={{
        position: "absolute",
        ...pos,
        marginLeft: dx,
        marginTop: dy,
        whiteSpace: "nowrap",
        fontFamily: "var(--font-hand-face), Caveat",
        fontWeight: 700,
        fontSize: size,
        lineHeight: 1.1,
        color,
        clipPath: `inset(-20% ${(1 - p) * 100}% -20% 0)`,
      }}
    >
      {text}
    </div>
  );
};

/** A tap: a soft ring that grows and fades where the finger or pointer lands. */
export const Tap: React.FC<
  Where & { at: number; device: "phone" | "ipad" | "laptop" }
> = ({ at, device, ...where }) => {
  const frame = useCurrentFrame();
  const b = box(where);
  if (!b || frame < at - 6 || frame > at + 16) return null;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const t = frame - at;
  if (device !== "phone") {
    // A pointer that arrives and clicks.
    const arrive = interpolate(t, [-6, 0], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: ease,
    });
    const press = interpolate(t, [0, 3, 7], [1, 0.86, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const ring = interpolate(t, [0, 14], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    return (
      <>
        {t >= 0 ? (
          <div
            style={{
              position: "absolute",
              left: cx - 22,
              top: cy - 22,
              width: 44,
              height: 44,
              borderRadius: 22,
              border: "2px solid var(--accent)",
              opacity: 0.5 * (1 - ring),
              transform: `scale(${0.5 + ring})`,
            }}
          />
        ) : null}
        <svg
          style={{
            position: "absolute",
            left: cx - 3,
            top: cy - 2,
            opacity: arrive,
            transform: `scale(${press})`,
            transformOrigin: "3px 2px",
          }}
          width={22}
          height={28}
          viewBox="0 0 22 28"
        >
          <path
            d="M2 2 L2 22 L7.5 17 L11 25.5 L14.5 24 L11 15.8 L18.5 15.8 Z"
            fill="#15171C"
            stroke="#FFFFFF"
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
        </svg>
      </>
    );
  }
  const grow = interpolate(t, [-6, 0, 14], [0.4, 1, 1.9], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const alpha = interpolate(t, [-6, 0, 14], [0, 0.32, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <div
      style={{
        position: "absolute",
        left: cx - 22,
        top: cy - 22,
        width: 44,
        height: 44,
        borderRadius: 22,
        background: "#15171C",
        opacity: alpha,
        transform: `scale(${grow})`,
      }}
    />
  );
};
