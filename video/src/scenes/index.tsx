// The 18 scenes in order, each with its length in frames (30 fps).
import type { ReactNode } from "react";
import { AppScene, type AppSceneDef } from "../app/AppScene";
import type { DeviceSpec } from "../app/devices";
import { BASELINE, HOME_SCENE, HOOK, PAPER, START, Spacing } from "./part1";
import { BANK, BLIND, LOG, SET, STUDY, TRAPS } from "./part2";
import { EndScene, HUNT, MARKS, MOCK, REPORTS, SETTINGS } from "./part3";

export type SceneEntry = {
  id: string;
  duration: number;
  render: (d: DeviceSpec) => ReactNode;
};

const app = (def: AppSceneDef): SceneEntry => ({
  id: def.id,
  duration: def.duration,
  render: (d) => <AppScene def={def} device={d} />,
});

export const SCENES: SceneEntry[] = [
  app(HOOK),
  app(START),
  app(BASELINE),
  app(HOME_SCENE),
  app(PAPER),
  { id: "spacing", duration: 300, render: (d) => <Spacing device={d} /> },
  app(TRAPS),
  app(STUDY),
  app(BLIND),
  app(LOG),
  app(BANK),
  app(SET),
  app(HUNT),
  app(MOCK),
  app(MARKS),
  app(REPORTS),
  app(SETTINGS),
  { id: "end", duration: 180, render: (d) => <EndScene device={d} /> },
];
