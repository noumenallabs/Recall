// A scene that shows one real Recall screen, driven through its states.
import type { ReactNode } from "react";
import { useCurrentFrame } from "remotion";
import { Device, WHOLE, type Camera } from "./Device";
import { Drive, isLive, useDriven, type Anchors, type State } from "./drive";
import { SceneFrame, type Caption } from "./SceneFrame";
import type { DeviceSpec } from "./devices";

export type SceneCtx = {
  frame: number;
  a: Anchors;
  d: DeviceSpec;
  scrollY: number;
};

export type AppSceneDef = {
  id: string;
  duration: number;
  caption?: Caption;
  lineAt?: number;
  path: string | ((state: number) => string);
  chrome?: boolean | ((state: number) => boolean);
  /** The screen; `state` is the index of the current state, so a scene can move to another page. */
  screen: (d: DeviceSpec, state: number) => ReactNode;
  states?: (d: DeviceSpec) => State[];
  anchors?: Record<string, string>;
  scroll?: (c: Omit<SceneCtx, "scrollY">) => number;
  camera?: (c: SceneCtx) => Camera;
  marks?: (c: SceneCtx) => ReactNode;
};

const BUILDING: React.CSSProperties = {
  position: "absolute",
  top: 0,
  left: 0,
  width: "100%",
  visibility: "hidden",
  pointerEvents: "none",
};

/** The top of an anchor, less some room above it, never above the page top. */
export const topOf = (a: Anchors, name: string, room = 24) =>
  Math.max(0, (a[name]?.content.y ?? room) - room);

export const AppScene: React.FC<{ def: AppSceneDef; device: DeviceSpec }> = ({
  def,
  device,
}) => {
  const frame = useCurrentFrame();
  const states = def.states?.(device) ?? [{ at: 0, steps: [] }];
  const live = isLive();
  const { driven, props, propsFor, target } = useDriven(
    states,
    def.anchors ?? {},
  );
  const a = driven.anchors;
  const screenH = device.cssHeight - (device.id === "phone" ? 30 : 0);
  const maxScroll = Math.max(0, (a.__page?.content.h ?? 0) - screenH);
  const scrollY =
    driven.ready && def.scroll
      ? Math.min(maxScroll, Math.max(0, def.scroll({ frame, a, d: device })))
      : 0;
  const ctx: SceneCtx = { frame, a, d: device, scrollY };
  const camera = driven.ready && def.camera ? def.camera(ctx) : WHOLE;
  return (
    <SceneFrame
      device={device}
      caption={def.caption}
      duration={def.duration}
      lineAt={def.lineAt}
    >
      <Device
        key={
          live
            ? "live"
            : typeof def.path === "function"
              ? def.path(driven.idx)
              : def.path
        }
        device={device}
        path={typeof def.path === "function" ? def.path(driven.idx) : def.path}
        scrollY={scrollY}
        camera={camera}
        chrome={
          typeof def.chrome === "function"
            ? def.chrome(driven.idx)
            : (def.chrome ?? true)
        }
        overlay={driven.ready && def.marks ? def.marks(ctx) : null}
      >
        {live ? (
          // The finished state stays on screen while the next one is built underneath it.
          [...new Set(driven.ready ? [driven.idx, target] : [target])].map(
            (i) => (
              <div
                key={i}
                style={driven.ready && i === driven.idx ? undefined : BUILDING}
              >
                <Drive {...propsFor(i)}>{def.screen(device, i)}</Drive>
              </div>
            ),
          )
        ) : (
          <Drive key={driven.idx} {...props}>
            {def.screen(device, driven.idx)}
          </Drive>
        )}
      </Device>
    </SceneFrame>
  );
};
