// Scenes 1–6: the hook, getting started, Home, today's paper and spacing.
import { interpolate, useCurrentFrame } from "remotion";
import { topOf, type AppSceneDef } from "../app/AppScene";
import { keyframes, SceneFrame } from "../app/SceneFrame";
import { PenRing, PenUnderline, Tap } from "../app/marks";
import type { DeviceSpec } from "../app/devices";
import Landing from "../../../components/Landing";
import OnboardingFlow from "../../../components/student/OnboardingFlow";
import Today from "../../../components/student/Today";
import { QuizFlow } from "../../../components/student/QuizFlow";
import { examMeta, sittingMonthOptions } from "../../../lib/onboarding";
import { BASELINE_ITEMS, DAILY_ITEMS, HOOK_ITEMS } from "../data/backend";
import {
  FIRST_WEEK,
  HOME,
  PROGRESS,
  QUEUES,
  TRAP_SUMMARY,
} from "../data/sample";
import { serif, ui } from "../fonts";
import { color } from "../theme";

const option = (n: number) => ({ click: '.q2-options [role="radio"]', nth: n });
const sure = { click: ".q2-confidence__option", nth: 0 };
const unsure = { click: ".q2-confidence__option", nth: 1 };
const guess = { click: ".q2-confidence__option", nth: 2 };
const check = [{ click: "text=Check answer" }, { wait: ".q2-reveal" }];

export const HOOK: AppSceneDef = {
  id: "hook",
  duration: 180,
  path: "/practice",
  caption: { head: "You were sure.", line: "It was wrong." },
  lineAt: 92,
  screen: () => (
    <main className="student-main">
      <QuizFlow mode="daily" items={HOOK_ITEMS} answeredBefore={11} />
    </main>
  ),
  states: () => [
    { at: 0, steps: [] },
    { at: 26, steps: [option(0)] },
    { at: 52, steps: [sure] },
    { at: 80, steps: check },
  ],
  anchors: {
    a: '.q2-options [role="radio"]@0',
    sure: ".q2-confidence__option@0",
    check: "text=Check answer",
    verdict: ".q2-verdict",
    stem: ".q2-stem",
  },
  scroll: ({ frame, a }) =>
    frame >= 80
      ? 0
      : keyframes(frame, [
          [0, 0],
          [10, 0],
        ]) + (a.stem ? 0 : 0),
  marks: ({ a, scrollY, d }) => (
    <>
      <Tap at={26} anchor={a.a} scrollY={scrollY} device={d.id} />
      <Tap at={52} anchor={a.sure} scrollY={scrollY} device={d.id} />
      <Tap at={80} anchor={a.check} fixed scrollY={scrollY} device={d.id} />
      <PenRing at={96} anchor={a.verdict} scrollY={scrollY} pad={8} />
    </>
  ),
};

const setup = async () => {};
export const START: AppSceneDef = {
  id: "start",
  duration: 270,
  path: (s) => (s === 0 ? "/" : "/onboarding"),
  chrome: (s) => s !== 0,
  caption: {
    head: "Pick your exam and sitting month.",
    line: "No email needed. Your exam sets the marking.",
  },
  lineAt: 40,
  screen: (_d, s) =>
    s === 0 ? (
      <Landing failed={false} />
    ) : (
      <OnboardingFlow
        initialExam="neetpg"
        initialTargetSitting={null}
        sittingOptions={sittingMonthOptions()}
        examMarks={{
          neetpg: examMeta("neetpg").marksLine,
          inicet: examMeta("inicet").marksLine,
        }}
        baselineCount={20}
        setupAction={setup}
      />
    ),
  states: () => [
    { at: 0, steps: [] },
    { at: 84, steps: [] },
    { at: 130, steps: [{ click: ".onboard-card", nth: 1 }] },
    { at: 168, steps: [{ click: ".onboard-card", nth: 0 }] },
    {
      at: 200,
      steps: [
        {
          run: (root) => {
            const sel = root.querySelector("select") as HTMLSelectElement;
            const set = Object.getOwnPropertyDescriptor(
              HTMLSelectElement.prototype,
              "value",
            )?.set;
            set?.call(sel, sel.options[6]?.value ?? sel.options[1].value);
            sel.dispatchEvent(new Event("change", { bubbles: true }));
          },
        },
      ],
    },
  ],
  anchors: {
    start: "text=Start my baseline",
    note: "#guest-note",
    neet: ".onboard-card@0",
    ini: ".onboard-card@1",
    month: "select",
    hint: ".onboard__hint",
  },
  marks: ({ a, scrollY, d, frame }) =>
    frame < 84 ? (
      <>
        <PenUnderline
          at={30}
          anchor={a.note}
          scrollY={scrollY}
          color="var(--accent)"
        />
        <Tap at={70} anchor={a.start} scrollY={scrollY} device={d.id} />
      </>
    ) : (
      <>
        <Tap at={130} anchor={a.ini} scrollY={scrollY} device={d.id} />
        <Tap at={168} anchor={a.neet} scrollY={scrollY} device={d.id} />
        <Tap at={200} anchor={a.month} scrollY={scrollY} device={d.id} />
      </>
    ),
};

export const BASELINE: AppSceneDef = {
  id: "baseline",
  duration: 240,
  path: "/diagnostic",
  caption: {
    head: "Start with a short baseline.",
    line: "One question per subject.",
  },
  screen: () => (
    <main className="student-main">
      <QuizFlow mode="diagnostic" items={BASELINE_ITEMS} />
    </main>
  ),
  states: () => [
    { at: 0, steps: [] },
    { at: 24, steps: [option(3)] },
    { at: 42, steps: [unsure] },
    { at: 62, steps: check },
    { at: 92, steps: [{ click: ".q2-sticky__btn" }, { wait: ".q2-stem" }] },
    { at: 124, steps: [option(3)] },
    { at: 140, steps: [guess] },
    { at: 158, steps: check },
    { at: 190, steps: [{ click: ".q2-sticky__btn" }, { wait: ".q2-stem" }] },
  ],
  anchors: { meta: ".q2-meta-row", next: ".q2-sticky__btn" },
  marks: ({ a, scrollY, frame }) => (
    <>
      <PenRing
        key={frame >= 190 ? 3 : frame >= 92 ? 2 : 1}
        at={frame >= 190 ? 196 : frame >= 92 ? 98 : 6}
        anchor={a.meta}
        scrollY={scrollY}
        color="var(--accent)"
        pad={5}
      />
    </>
  ),
};

export const HOME_SCENE: AppSceneDef = {
  id: "home",
  duration: 300,
  path: "/",
  caption: {
    head: "Home shows what’s due today.",
    line: "Today’s paper first, then your lists.",
  },
  screen: () => (
    <main className="student-main">
      <Today
        trapSummary={TRAP_SUMMARY}
        progress={PROGRESS}
        home={HOME}
        firstWeek={FIRST_WEEK}
        queues={QUEUES}
      />
    </main>
  ),
  anchors: {
    paper: "text=Today’s paper",
    cta: "text=Revise the 13 now",
    week: "text=Your first week",
    queues: "text=Named queues",
    bank: "text=The bank, by subject",
    traps: "text=Traps to redo",
  },
  scroll: ({ frame, a, d }) =>
    d.id === "phone"
      ? keyframes(frame, [
          [0, 0],
          [120, 0],
          [175, topOf(a, "queues", 20)],
          [215, topOf(a, "queues", 20)],
          [270, topOf(a, "week", 30)],
        ])
      : keyframes(frame, [
          [0, 0],
          [150, 0],
          [210, Math.min(topOf(a, "queues", 40), 150)],
        ]),
  marks: ({ a, scrollY, d }) => (
    <>
      <PenRing
        at={34}
        anchor={a.paper}
        scrollY={scrollY}
        color="var(--accent)"
        out={120}
      />
      <Tap at={96} anchor={a.cta} scrollY={scrollY} device={d.id} />
    </>
  ),
};

export const PAPER: AppSceneDef = {
  id: "paper",
  duration: 360,
  path: "/practice",
  caption: {
    head: "Answer, then say how sure.",
    line: "Sure, Unsure or Guess.",
  },
  screen: () => (
    <main className="student-main">
      <QuizFlow mode="daily" items={DAILY_ITEMS} answeredBefore={7} />
    </main>
  ),
  states: () => [
    { at: 0, steps: [] },
    { at: 56, steps: [option(3)] },
    { at: 96, steps: [sure] },
    { at: 150, steps: check },
    { at: 236, steps: [{ click: ".q2-sticky__btn" }, { wait: ".q2-stem" }] },
    { at: 270, steps: [option(1)] },
    { at: 300, steps: [sure] },
    { at: 326, steps: check },
  ],
  anchors: {
    opt3: '.q2-options [role="radio"]@3',
    opt1: '.q2-options [role="radio"]@1',
    sure: ".q2-confidence__option@0",
    strip: ".q2-confidence",
    check: ".q2-sticky__btn",
    due: ".q2-sticky__due",
    verdict: ".q2-verdict",
    trapLine: "text=That makes it a trap",
  },
  marks: ({ a, scrollY, d, frame }) => (
    <>
      <Tap at={56} anchor={a.opt3} scrollY={scrollY} device={d.id} />
      <PenRing
        at={70}
        anchor={a.strip}
        scrollY={scrollY}
        color="var(--accent)"
        out={140}
        pad={2}
      />
      <Tap at={96} anchor={a.sure} scrollY={scrollY} device={d.id} />
      <Tap at={150} anchor={a.check} fixed scrollY={scrollY} device={d.id} />
      {frame < 236 ? (
        <PenRing
          at={172}
          anchor={a.due}
          fixed
          scrollY={scrollY}
          color="var(--accent)"
          pad={6}
          out={226}
        />
      ) : null}
      <Tap at={236} anchor={a.check} fixed scrollY={scrollY} device={d.id} />
      <Tap at={270} anchor={a.opt1} scrollY={scrollY} device={d.id} />
      <Tap at={300} anchor={a.sure} scrollY={scrollY} device={d.id} />
      <Tap at={326} anchor={a.check} fixed scrollY={scrollY} device={d.id} />
      {frame >= 326 ? (
        <PenUnderline at={336} anchor={a.trapLine} scrollY={scrollY} />
      ) : null}
    </>
  ),
};

/** Spacing: how far apart a question comes back. Drawn in Recall's type and colours. */
export const Spacing: React.FC<{ device: DeviceSpec }> = ({ device }) => {
  const frame = useCurrentFrame();
  const phone = device.id === "phone";
  const rows = [
    {
      label: "Missed, or a guess",
      days: 1,
      when: "tomorrow",
      tone: color.trap,
    },
    { label: "Sure and right", days: 3, when: "in 3 days", tone: color.accent },
    { label: "Right again", days: 8, when: "8 days later", tone: color.accent },
    {
      label: "Right again",
      days: 20,
      when: "20 days later",
      tone: color.accent,
    },
  ];
  const width = phone ? 880 : device.id === "ipad" ? 1080 : 1260;
  const unit = (width - (phone ? 340 : 520)) / 20;
  const s = phone ? 1.8 : 1;
  return (
    <SceneFrame
      device={device}
      duration={300}
      caption={{
        head: "Misses come back tomorrow.",
        line: "What you knew comes back further apart.",
      }}
    >
      <div
        style={{
          width,
          height: phone ? 1400 : device.id === "ipad" ? 760 : 800,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 40 * s,
        }}
      >
        {rows.map((r, i) => {
          const start = 20 + i * 34;
          const grow = interpolate(frame, [start, start + 30], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
          const label = interpolate(frame, [start + 18, start + 30], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
          return (
            <div
              key={i}
              style={{
                display: "flex",
                flexDirection: phone ? "column" : "row",
                alignItems: phone ? "flex-start" : "center",
                gap: phone ? 14 : 24,
              }}
            >
              <div
                style={{
                  width: phone ? "auto" : 276,
                  fontFamily: `'${ui}', sans-serif`,
                  fontSize: 26 * s,
                  color: color.ink2,
                }}
              >
                {r.label}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
                <div
                  style={{
                    width: Math.max(14, r.days * unit * grow),
                    height: 30 * s,
                    borderRadius: 6,
                    background: r.tone,
                    opacity:
                      r.tone === color.trap
                        ? 0.9
                        : 0.25 + 0.75 * ((i + 1) / rows.length),
                  }}
                />
                <div
                  style={{
                    fontFamily: `'${serif}', serif`,
                    fontWeight: 600,
                    fontSize: 30 * s,
                    color: r.tone === color.trap ? color.trap : color.ink,
                    opacity: label,
                    whiteSpace: "nowrap",
                  }}
                >
                  {r.when}
                </div>
              </div>
            </div>
          );
        })}
        <div
          style={{
            fontFamily: `'${ui}', sans-serif`,
            fontSize: 24 * s,
            lineHeight: 1.35,
            color: color.ink3,
            marginTop: 24 * s,
            maxWidth: phone ? 860 : undefined,
            opacity: interpolate(frame, [190, 210], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
          }}
        >
          Extra questions never move tomorrow’s reviews earlier.
        </div>
      </div>
    </SceneFrame>
  );
};
