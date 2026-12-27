// Scenes 7–12: traps, study, sure-but-wrong, logging a grand test, the bank and custom sets.
import { topOf, type AppSceneDef } from "../app/AppScene";
import { keyframes } from "../app/SceneFrame";
import { PenNote, PenRing, PenUnderline, Tap } from "../app/marks";
import { TrapsView } from "../../../components/student/TrapsView";
import { StudyFlow } from "../../../components/student/StudyFlow";
import { QuizFlow } from "../../../components/student/QuizFlow";
import { LogFlow } from "../../../components/student/LogFlow";
import { ReceiptView } from "../../../components/student/ReceiptView";
import { BLIND_ITEMS, STUDY_CARD } from "../data/backend";
import {
  ANATOMY_CONCEPTS,
  BANK_SUBJECTS,
  CLEARANCE,
  OVERVIEW,
  RECEIPT,
} from "../data/sample";
import { BankPage, BankSubjectPage, ClearancePage } from "../pages/recreated";

// Copied from lib/traps.ts, which can't load outside the server.
export const SUBJECTS = [
  "Anatomy",
  "Physiology",
  "Biochemistry",
  "Pathology",
  "Microbiology",
  "Pharmacology",
  "Forensic Medicine",
  "Community Medicine",
  "ENT",
  "Ophthalmology",
  "Medicine",
  "Surgery",
  "Obstetrics & Gynaecology",
  "Pediatrics",
  "Orthopaedics",
  "Dermatology",
  "Psychiatry",
  "Anaesthesia",
  "Radiology",
] as const;

const opt = (n: number) => ({
  click: '[aria-label="Options"] [role="radio"]',
  nth: n,
});
const conf = (n: number) => ({ click: ".q2-confidence__option", nth: n });

export const TRAPS: AppSceneDef = {
  id: "traps",
  duration: 360,
  path: (s) =>
    s < 2 ? "/traps" : "/traps/ANA-diaphragm-openings-and-thoracic-duct",
  caption: {
    head: "Every miss becomes a trap to clear.",
    line: "Two Sure-and-right answers, on different questions, 7 days apart.",
  },
  lineAt: 40,
  screen: (_d, s) =>
    s < 2 ? (
      <main className="student-main">
        <TrapsView overview={OVERVIEW} tab="open" />
      </main>
    ) : (
      <ClearancePage data={CLEARANCE} />
    ),
  states: () => [
    { at: 0, steps: [] },
    { at: 1, steps: [] },
    { at: 176, steps: [] },
  ],
  anchors: {
    how: ".mt2-how",
    twice: "text=Right twice, while sure",
    row: ".mt2-row--link@0",
    tag: "header .ui-tag",
    rule: "text=How this clears",
    attempts: "text=Recent attempts",
  },
  scroll: ({ frame, a, d }) =>
    frame < 176
      ? keyframes(frame, [
          [0, 0],
          [30, 0],
          [80, d.id === "phone" ? topOf(a, "how", 30) : 0],
          [120, d.id === "phone" ? topOf(a, "how", 30) : 0],
          [150, d.id === "phone" ? topOf(a, "row", 120) : 0],
        ])
      : keyframes(frame, [
          [176, 0],
          [280, 0],
          [330, d.id === "phone" ? topOf(a, "rule", 30) : 0],
        ]),
  marks: ({ a, scrollY, d, frame }) =>
    frame < 176 ? (
      <>
        <PenRing
          at={60}
          anchor={a.twice}
          scrollY={scrollY}
          color="var(--accent)"
          pad={8}
          out={140}
        />
        <Tap at={160} anchor={a.row} scrollY={scrollY} device={d.id} />
      </>
    ) : (
      <>
        <PenRing at={200} anchor={a.tag} scrollY={scrollY} pad={6} />
        <PenNote
          at={214}
          anchor={a.tag}
          scrollY={scrollY}
          text="one more to go"
          side="right"
        />
      </>
    ),
};

export const STUDY: AppSceneDef = {
  id: "study",
  duration: 300,
  path: "/study",
  caption: {
    head: "Read the note, then get tested.",
    line: "The second Sure-and-right answer clears it.",
  },
  lineAt: 40,
  screen: () => (
    <main className="student-main">
      <StudyFlow initial={STUDY_CARD} />
    </main>
  ),
  states: () => [
    { at: 0, steps: [] },
    {
      at: 96,
      steps: [
        { click: "text=I’ve read it. Test me" },
        { wait: '[aria-label="Options"]' },
      ],
    },
    { at: 150, steps: [opt(0)] },
    { at: 180, steps: [conf(0)] },
    {
      at: 210,
      steps: [{ click: "text=Check answer" }, { wait: "text=Next card" }],
    },
  ],
  anchors: {
    trap: "text=The trap",
    read: "text=I’ve read it. Test me",
    a: '[aria-label="Options"] [role="radio"]@0',
    sure: ".q2-confidence__option@0",
    check: "text=Check answer",
    cleared: "text=Cleared. Off your list.",
  },
  scroll: ({ frame, a, d }) =>
    d.id === "phone"
      ? keyframes(frame, [
          [0, 0],
          [40, 0],
          [80, topOf(a, "trap", 120)],
          [96, 0],
          [220, 0],
          [250, topOf(a, "cleared", 240)],
        ])
      : keyframes(frame, [
          [0, 0],
          [220, 0],
          [250, topOf(a, "cleared", 360)],
        ]),
  marks: ({ a, scrollY, d, frame }) => (
    <>
      {frame < 96 ? (
        <PenUnderline at={36} anchor={a.trap} scrollY={scrollY} />
      ) : null}
      <Tap at={90} anchor={a.read} scrollY={scrollY} device={d.id} />
      <Tap at={150} anchor={a.a} scrollY={scrollY} device={d.id} />
      <Tap at={180} anchor={a.sure} scrollY={scrollY} device={d.id} />
      <Tap at={206} anchor={a.check} scrollY={scrollY} device={d.id} />
      {frame >= 210 ? (
        <PenRing
          at={232}
          anchor={a.cleared}
          scrollY={scrollY}
          color="var(--accent)"
          pad={8}
        />
      ) : null}
    </>
  ),
};

export const BLIND: AppSceneDef = {
  id: "blind",
  duration: 180,
  path: "/blind",
  caption: {
    head: "Sure but wrong gets its own list.",
    line: "They come back until you get them right.",
  },
  lineAt: 30,
  screen: () => (
    <main className="student-main">
      <QuizFlow mode="blind" items={BLIND_ITEMS} />
    </main>
  ),
  states: () => [
    { at: 0, steps: [] },
    { at: 50, steps: [opt(0)] },
    { at: 80, steps: [conf(0)] },
    {
      at: 106,
      steps: [{ click: "text=Check answer" }, { wait: ".q2-reveal" }],
    },
  ],
  anchors: {
    a: '[aria-label="Options"] [role="radio"]@0',
    sure: ".q2-confidence__option@0",
    check: "text=Check answer",
    verdict: ".q2-verdict",
  },
  marks: ({ a, scrollY, d }) => (
    <>
      <Tap at={50} anchor={a.a} scrollY={scrollY} device={d.id} />
      <Tap at={80} anchor={a.sure} scrollY={scrollY} device={d.id} />
      <Tap at={106} anchor={a.check} fixed scrollY={scrollY} device={d.id} />
      <PenRing
        at={120}
        anchor={a.verdict}
        scrollY={scrollY}
        color="var(--accent)"
        pad={8}
      />
    </>
  ),
};

export const LOG: AppSceneDef = {
  id: "log",
  duration: 420,
  path: (s) => (s < 6 ? "/log" : "/receipt/gt4"),
  caption: {
    head: "Took a grand test? Log what you missed.",
    line: "Each miss joins your traps.",
  },
  lineAt: 40,
  screen: (_d, s) =>
    s < 6 ? (
      <main className="student-main">
        <LogFlow subjects={SUBJECTS} />
      </main>
    ) : (
      <main className="student-main">
        <ReceiptView receipt={RECEIPT} />
      </main>
    ),
  states: () => [
    { at: 0, steps: [] },
    {
      at: 40,
      steps: [
        { click: "text=Other" },
        { wait: 'input[name="platform"]' },
        { type: "Weekly test", into: 'input[name="platform"]' },
      ],
    },
    { at: 76, steps: [{ type: "GT 4", into: "#log-test-name" }] },
    {
      at: 120,
      steps: [
        { click: "text=Next: mark the questions you missed" },
        { wait: "#concept-search" },
      ],
    },
    {
      at: 160,
      steps: [
        { type: "thoracic duct", into: "#concept-search" },
        { wait: "#concept-results li" },
      ],
    },
    {
      at: 210,
      steps: [{ click: "text=Diaphragm: openings and thoracic duct" }],
    },
    { at: 290, steps: [], reset: true },
  ],
  anchors: {
    other: "text=Other",
    name: "#log-test-name",
    next: "text=Next: mark the questions you missed",
    search: "#concept-search",
    result: "text=Diaphragm: openings and thoracic duct",
    traps: "text=traps",
  },
  scroll: ({ frame, a, d }) =>
    frame < 120
      ? keyframes(frame, [
          [0, 0],
          [30, 0],
          [44, d.id === "phone" ? topOf(a, "other", 120) : 0],
          [100, d.id === "phone" ? topOf(a, "next", 400) : 0],
        ])
      : frame < 290
        ? keyframes(frame, [
            [120, 0],
            [150, d.id === "phone" ? topOf(a, "search", 80) : 0],
          ])
        : 0,
  marks: ({ a, scrollY, d, frame }) =>
    frame < 290 ? (
      <>
        <Tap at={40} anchor={a.other} scrollY={scrollY} device={d.id} />
        <Tap at={116} anchor={a.next} scrollY={scrollY} device={d.id} />
        <Tap at={206} anchor={a.result} scrollY={scrollY} device={d.id} />
      </>
    ) : null,
};

export const BANK: AppSceneDef = {
  id: "bank",
  duration: 360,
  path: (s) => (s < 2 ? "/bank" : "/bank/Anatomy"),
  caption: {
    head: "Every checked question, by subject.",
    line: "See what you’ve covered, then practise a subject.",
  },
  lineAt: 40,
  screen: (_d, s) =>
    s < 2 ? (
      <BankPage subjects={BANK_SUBJECTS} />
    ) : (
      <BankSubjectPage subject="Anatomy" found={ANATOMY_CONCEPTS} />
    ),
  states: () => [
    { at: 0, steps: [] },
    { at: 1, steps: [] },
    { at: 170, steps: [] },
  ],
  anchors: {
    chips: ".rd-bank-chips",
    anatomy: "text=Anatomy",
    list: ".rd-bank-chips",
  },
  scroll: ({ frame, a }) =>
    frame < 170
      ? keyframes(frame, [
          [0, 0],
          [40, 0],
          [100, topOf(a, "chips", 30)],
        ])
      : keyframes(frame, [
          [170, 0],
          [260, 0],
          [330, 260],
        ]),
  marks: ({ a, scrollY, d, frame }) =>
    frame < 170 ? (
      <Tap at={160} anchor={a.anatomy} scrollY={scrollY} device={d.id} />
    ) : null,
};

export const SET: AppSceneDef = {
  id: "set",
  duration: 300,
  path: "/bank",
  caption: {
    head: "Or build your own set.",
    line: "Pick the sources, the difficulty and the subjects.",
  },
  lineAt: 30,
  screen: () => <BankPage subjects={BANK_SUBJECTS} />,
  states: () => [
    { at: 0, steps: [] },
    { at: 30, steps: [{ click: "text=Build a custom set" }] },
    {
      at: 90,
      steps: [{ click: '[aria-label="Question sources"] .ui-chip', nth: 1 }],
    },
    {
      at: 130,
      steps: [{ click: '[aria-label="Difficulty"] [role="radio"]', nth: 3 }],
    },
    {
      at: 170,
      steps: [
        {
          click: '[aria-label="Questions before checkpoint"] [role="radio"]',
          nth: 0,
        },
      ],
    },
  ],
  anchors: {
    summary: "text=Build a custom set",
    src: '[aria-label="Question sources"] .ui-chip@1',
    diff: '[aria-label="Difficulty"] [role="radio"]@3',
    cp: '[aria-label="Questions before checkpoint"] [role="radio"]@0',
    sources: '[aria-label="Question sources"]',
  },
  scroll: ({ frame, a, d }) =>
    keyframes(frame, [
      [0, 0],
      [40, 0],
      [80, topOf(a, "sources", d.id === "phone" ? 80 : 60)],
      [180, topOf(a, "sources", d.id === "phone" ? 80 : 60)],
      [250, topOf(a, "sources", d.id === "phone" ? -120 : 60)],
    ]),
  marks: ({ a, scrollY, d }) => (
    <>
      <Tap at={30} anchor={a.summary} scrollY={scrollY} device={d.id} />
      <Tap at={90} anchor={a.src} scrollY={scrollY} device={d.id} />
      <Tap at={130} anchor={a.diff} scrollY={scrollY} device={d.id} />
      <Tap at={170} anchor={a.cp} scrollY={scrollY} device={d.id} />
    </>
  ),
};
