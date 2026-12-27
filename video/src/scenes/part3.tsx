// Scenes 13–18: subject practice, the timed mock, the mark sheet, question reports, settings and the end card.
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import { topOf, type AppSceneDef } from "../app/AppScene";
import { keyframes } from "../app/SceneFrame";
import { PenRing, PenUnderline, Tap } from "../app/marks";
import type { DeviceSpec } from "../app/devices";
import { HuntFlow } from "../../../components/student/HuntFlow";
import { ServerMockFlow } from "../../../components/student/ServerMockFlow";
import { ProgressView } from "../../../components/student/ProgressView";
import { HOME, ISSUES, PROGRESS_RECHECK } from "../data/sample";
import { ReportsPage, SettingsPage } from "../pages/recreated";
import { SUBJECTS } from "./part2";
import { hand, serif, ui } from "../fonts";
import { color } from "../theme";

const opt = (n: number) => ({
  click: '[aria-label="Options"] [role="radio"]',
  nth: n,
});
const conf = (n: number) => ({ click: ".q2-confidence__option", nth: n });

export const HUNT: AppSceneDef = {
  id: "hunt",
  duration: 210,
  path: "/hunt",
  caption: {
    head: "Practise one subject, five at a time.",
    line: "Good for a weak subject. It doesn’t clear traps.",
  },
  lineAt: 34,
  screen: () => (
    <main className="student-main">
      <HuntFlow subjects={SUBJECTS} defaultSubject="Pharmacology" />
    </main>
  ),
  states: () => [
    { at: 0, steps: [] },
    {
      at: 44,
      steps: [
        { click: "text=Start 5 questions" },
        { wait: '[aria-label="Options"]' },
      ],
    },
    { at: 96, steps: [opt(0)] },
    { at: 124, steps: [conf(1)] },
    {
      at: 152,
      steps: [{ click: "text=Check answer" }, { wait: "text=Next question" }],
    },
  ],
  anchors: {
    start: "text=Start 5 questions",
    a: '[aria-label="Options"] [role="radio"]@0',
    unsure: ".q2-confidence__option@1",
    check: "text=Check answer",
  },
  marks: ({ a, scrollY, d }) => (
    <>
      <Tap at={40} anchor={a.start} scrollY={scrollY} device={d.id} />
      <Tap at={96} anchor={a.a} scrollY={scrollY} device={d.id} />
      <Tap at={124} anchor={a.unsure} scrollY={scrollY} device={d.id} />
      <Tap at={150} anchor={a.check} scrollY={scrollY} device={d.id} />
    </>
  ),
};

export const MOCK: AppSceneDef = {
  id: "mock",
  duration: 540,
  path: "/mock",
  caption: {
    head: "Sit a timed mock, then see where the marks went.",
    line: "180 questions on the clock, graded when you submit.",
  },
  lineAt: 40,
  screen: () => (
    <main className="student-main">
      <ServerMockFlow defaultProfile="neet-pg" />
    </main>
  ),
  states: () => [
    { at: 0, steps: [] },
    {
      at: 64,
      steps: [{ click: "text=Start timed mock" }, { wait: ".mp-mock-bar" }],
    },
    { at: 110, steps: [opt(2)] },
    { at: 136, steps: [conf(0)] },
    { at: 170, steps: [{ click: "text=Next" }] },
    { at: 206, steps: [opt(3)] },
    { at: 228, steps: [conf(1)] },
    { at: 276, steps: [{ click: "text=Submit mock" }] },
    {
      at: 306,
      steps: [
        { click: "text=Yes, grade my paper" },
        { wait: "text=Where the marks went" },
      ],
    },
  ],
  anchors: {
    start: "text=Start timed mock",
    timer: ".mp-mock-timer",
    o2: '[aria-label="Options"] [role="radio"]@2',
    o3: '[aria-label="Options"] [role="radio"]@3',
    sure: ".q2-confidence__option@0",
    unsure: ".q2-confidence__option@1",
    next: "text=Next",
    submit: "text=Submit mock",
    nav: '[aria-label="Paper navigation"] .student-actions-row',
    yes: "text=Yes, grade my paper",
    conf: "text=By confidence",
    sureWrong: "text=Sure, but wrong",
    guess: "text=Guessing vs break-even",
  },
  scroll: ({ frame, a, d }) => {
    const phone = d.id === "phone";
    if (frame < 306) {
      return keyframes(frame, [
        [64, 0],
        [240, 0],
        [270, topOf(a, "nav", phone ? 420 : 560)],
      ]);
    }
    return keyframes(frame, [
      [306, 0],
      [360, 0],
      [410, topOf(a, "conf", 30)],
      [450, topOf(a, "conf", 30)],
      [500, topOf(a, "sureWrong", phone ? 140 : 80)],
    ]);
  },
  marks: ({ a, scrollY, d, frame }) =>
    frame < 306 ? (
      <>
        <Tap at={60} anchor={a.start} scrollY={scrollY} device={d.id} />
        {frame >= 64 ? (
          <PenRing
            at={80}
            anchor={a.timer}
            scrollY={scrollY}
            pad={6}
            out={200}
          />
        ) : null}
        <Tap at={110} anchor={a.o2} scrollY={scrollY} device={d.id} />
        <Tap at={136} anchor={a.sure} scrollY={scrollY} device={d.id} />
        <Tap at={170} anchor={a.next} scrollY={scrollY} device={d.id} />
        <Tap at={206} anchor={a.o3} scrollY={scrollY} device={d.id} />
        <Tap at={228} anchor={a.unsure} scrollY={scrollY} device={d.id} />
        <Tap at={274} anchor={a.submit} scrollY={scrollY} device={d.id} />
        <Tap at={304} anchor={a.yes} scrollY={scrollY} device={d.id} />
      </>
    ) : (
      <PenUnderline at={505} anchor={a.sureWrong} scrollY={scrollY} />
    ),
};

export const MARKS: AppSceneDef = {
  id: "marks",
  duration: 360,
  path: "/progress",
  caption: {
    head: "Your mark sheet shows what’s sticking.",
    line: "After 30 days, a recheck asks your baseline questions again.",
  },
  lineAt: 60,
  screen: () => (
    <main className="student-main">
      <ProgressView progress={PROGRESS_RECHECK} home={HOME} exam="neetpg" />
    </main>
  ),
  anchors: {
    blind: ".ms2-tile__num--trap",
    scores: "text=Baseline and day-30 recheck",
    pair: ".msheet-pair",
  },
  scroll: ({ frame, a }) =>
    keyframes(frame, [
      [0, 0],
      [130, 0],
      [200, topOf(a, "scores", 40)],
    ]),
  marks: ({ a, scrollY, frame }) => (
    <>
      {frame < 130 ? (
        <PenRing
          at={40}
          anchor={a.blind}
          scrollY={scrollY}
          pad={10}
          out={120}
        />
      ) : null}
      <PenRing
        at={220}
        anchor={a.pair}
        scrollY={scrollY}
        color="var(--accent)"
        pad={8}
      />
    </>
  ),
};

export const REPORTS: AppSceneDef = {
  id: "reports",
  duration: 300,
  path: "/settings/reports",
  caption: {
    head: "Doubt an answer key? Report it.",
    line: "Follow the report until a reviewer settles it.",
  },
  lineAt: 34,
  screen: () => <ReportsPage issues={ISSUES} />,
  anchors: {
    review: "text=With a reviewer",
    fixed: "text=Updated version released.",
    second: "article@1",
  },
  scroll: ({ frame, a, d }) =>
    d.id === "phone"
      ? keyframes(frame, [
          [0, 0],
          [150, 0],
          [210, topOf(a, "second", 30)],
        ])
      : 0,
  marks: ({ a, scrollY, frame, d }) => (
    <>
      {d.id !== "phone" || frame < 150 ? (
        <PenRing
          at={50}
          anchor={a.review}
          scrollY={scrollY}
          color="var(--accent)"
          pad={6}
        />
      ) : null}
      <PenUnderline
        at={d.id === "phone" ? 220 : 160}
        anchor={a.fixed}
        scrollY={scrollY}
        color="var(--accent)"
      />
    </>
  ),
};

export const SETTINGS: AppSceneDef = {
  id: "settings",
  duration: 240,
  path: "/settings",
  caption: {
    head: "Switch exams whenever you like.",
    line: "Your marking follows the exam. Changes save as you make them.",
  },
  lineAt: 40,
  screen: () => <SettingsPage resolved={1} />,
  states: () => [
    { at: 0, steps: [] },
    { at: 90, steps: [{ click: ".ui-segmented__item", nth: 1 }] },
    { at: 160, steps: [{ click: ".ui-segmented__item", nth: 0 }] },
  ],
  anchors: {
    ini: ".ui-segmented__item@1",
    neet: ".ui-segmented__item@0",
    seg: ".ui-segmented",
    reports: "text=Your question reports",
  },
  marks: ({ a, scrollY, d }) => (
    <>
      <Tap at={90} anchor={a.ini} scrollY={scrollY} device={d.id} />
      <Tap at={160} anchor={a.neet} scrollY={scrollY} device={d.id} />
    </>
  ),
};

/** The close: what Recall is, and where to start. Laid out for each device. */
export const EndScene: React.FC<{ device: DeviceSpec }> = ({ device }) => {
  const frame = useCurrentFrame();
  const phone = device.id === "phone";
  const k = phone ? 1.2 : device.id === "ipad" ? 0.82 : 0.86;
  const fade = (start: number, len = 14) =>
    interpolate(frame, [start, start + len], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.16, 1, 0.3, 1),
    });
  const ring = interpolate(frame, [34, 58], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  return (
    <AbsoluteFill
      style={{
        backgroundColor: color.bg,
        alignItems: phone ? "flex-start" : "center",
        justifyContent: "center",
        padding: phone ? "0 96px" : 0,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: phone ? "flex-start" : "center",
          textAlign: phone ? "left" : "center",
        }}
      >
        <div
          style={{
            fontFamily: `'${serif}', serif`,
            fontWeight: 700,
            fontSize: 132 * k,
            lineHeight: 1.05,
            letterSpacing: "-0.015em",
            color: color.ink,
            opacity: fade(0, 18),
          }}
        >
          Recall
        </div>
        <div
          style={{
            fontFamily: `'${ui}', sans-serif`,
            fontSize: 52 * k,
            lineHeight: 1.3,
            color: color.ink2,
            marginTop: 20 * k,
            maxWidth: phone ? 900 : 1100,
            opacity: fade(12),
          }}
        >
          NEET-PG and INI-CET practice that{" "}
          <span style={{ position: "relative", display: "inline-block" }}>
            remembers
            <svg
              viewBox="0 0 100 40"
              preserveAspectRatio="none"
              style={{
                position: "absolute",
                left: "-8%",
                top: "-22%",
                width: "116%",
                height: "144%",
                overflow: "visible",
              }}
            >
              <path
                d="M62 4C38 1 6 7 3 20c-3 13 26 18 52 17 26-1 42-8 40-18C93 9 74 3 50 4"
                fill="none"
                stroke={color.accent}
                strokeWidth={2.2}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                pathLength={1}
                strokeDasharray={1}
                strokeDashoffset={1 - ring}
              />
            </svg>
          </span>{" "}
          what you miss.
        </div>
        <div
          style={{
            fontFamily: `'${hand}', cursive`,
            fontWeight: 700,
            fontSize: 64 * k,
            lineHeight: 1.2,
            color: color.trap,
            marginTop: 44 * k,
            opacity: fade(64),
          }}
        >
          No email needed. Start with the baseline.
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: phone ? "column" : "row",
            alignItems: phone ? "flex-start" : "center",
            gap: 28 * k,
            marginTop: 56 * k,
            opacity: fade(84),
          }}
        >
          <div
            style={{
              backgroundColor: color.accent,
              color: color.accentInk,
              fontFamily: `'${ui}', sans-serif`,
              fontWeight: 600,
              fontSize: 44 * k,
              padding: `${26 * k}px ${44 * k}px`,
              borderRadius: 8,
            }}
          >
            Start my baseline
          </div>
          <div
            style={{
              fontFamily: `'${ui}', sans-serif`,
              fontSize: 40 * k,
              color: color.ink2,
            }}
          >
            recall-neetpg.vercel.app
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
