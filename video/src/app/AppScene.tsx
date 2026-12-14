// A scene that shows one real Recall screen, driven through its states.
import type {ReactNode} from 'react';
import {useCurrentFrame} from 'remotion';
import {Device, WHOLE, type Camera} from './Device';
import {Drive, useDriven, type Anchors, type State} from './drive';
import {SceneFrame, type Caption} from './SceneFrame';
import type {DeviceSpec} from './devices';

export type SceneCtx = {frame: number; a: Anchors; d: DeviceSpec; scrollY: number};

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
  scroll?: (c: Omit<SceneCtx, 'scrollY'>) => number;
  camera?: (c: SceneCtx) => Camera;
  marks?: (c: SceneCtx) => ReactNode;
};

/** The top of an anchor, less some room above it, never above the page top. */
export const topOf = (a: Anchors, name: string, room = 24) => Math.max(0, (a[name]?.content.y ?? room) - room);

export const AppScene: React.FC<{def: AppSceneDef; device: DeviceSpec}> = ({def, device}) => {
  const frame = useCurrentFrame();
  const states = def.states?.(device) ?? [{at: 0, steps: []}];
  const {driven, props} = useDriven(states, def.anchors ?? {});
  const a = driven.anchors;
  const screenH = device.cssHeight - (device.id === 'phone' ? 30 : 0);
  const maxScroll = Math.max(0, (a.__page?.content.h ?? 0) - screenH);
  const scrollY = driven.ready && def.scroll ? Math.min(maxScroll, Math.max(0, def.scroll({frame, a, d: device}))) : 0;
  const ctx: SceneCtx = {frame, a, d: device, scrollY};
  const camera = driven.ready && def.camera ? def.camera(ctx) : WHOLE;
  return (
    <SceneFrame device={device} caption={def.caption} duration={def.duration} lineAt={def.lineAt}>
      <Device
        key={typeof def.path === 'function' ? def.path(driven.idx) : def.path}
        device={device}
        path={typeof def.path === 'function' ? def.path(driven.idx) : def.path}
        scrollY={scrollY}
        camera={camera}
        chrome={typeof def.chrome === 'function' ? def.chrome(driven.idx) : def.chrome ?? true}
        overlay={driven.ready && def.marks ? def.marks(ctx) : null}
      >
        <Drive key={driven.idx} {...props}>
          {def.screen(device, driven.idx)}
        </Drive>
      </Device>
    </SceneFrame>
  );
};
