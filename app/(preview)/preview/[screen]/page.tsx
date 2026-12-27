import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AppBar,
  BottomNav,
  Card,
  EmptyState,
  LinkButton,
  OptionButton,
  StudentAppBar,
  SubjectMark,
  Tag,
  Timeline,
} from "../../../../components/ui";
import type { TimelineStep } from "../../../../components/ui";
import Today from "../../../../components/student/Today";
import { HuntFlow } from "../../../../components/student/HuntFlow";
import { LogFlow } from "../../../../components/student/LogFlow";
import { ReceiptView } from "../../../../components/student/ReceiptView";
import { SettingsForm } from "../../../../components/student/SettingsForm";
import { SuspendedItemsList } from "../../../../components/student/SuspendedItemsList";
import { StudyFlow } from "../../../../components/student/StudyFlow";
import { TrapsView, parseTab } from "../../../../components/student/TrapsView";
import { BankHub } from "../../../../components/student/BankHub";
import { parseBankTab } from "../../../../lib/bank-tabs";
import { QuizFlow } from "../../../../components/student/QuizFlow";
import { MockExamFlow } from "../../../../components/student/MockExamFlow";
import { MockReviewClient } from "../../../../components/student/MockReviewClient";
import Landing from "../../../../components/Landing";
import { ProgressView } from "../../../../components/student/ProgressView";
import OnboardingFlow from "../../../../components/student/OnboardingFlow";
import { GuideView } from "../../../../components/student/GuideView";
import {
  BankSkeleton,
  HomeSkeleton,
  PracticeSkeleton,
  ProgressSkeleton,
  StudentFallbackSkeleton,
} from "../../../../components/student/LoadingSkeletons";
import { SubjectPracticeShell } from "../../../../components/student/SubjectPracticeShell";
import { FocusHeader } from "../../../../components/student/FocusHeader";
import { ReviewProvenance } from "../../../../components/student/ReviewProvenance";
import { ChartTip } from "../../../../components/student/charts/ChartTip";
import {
  CoverageBar,
  CoverageLegend,
} from "../../../../components/student/charts/CoverageBar";
import { formatDay } from "../../../../components/student/format";
import { examMeta, sittingMonthOptions } from "../../../../lib/onboarding";
import { PREVIEW_ROUTE_BY_SLUG } from "../../../../lib/preview-routes";
import type {
  BankConcept,
  BankSourceCounts,
  BankSubject,
  ConceptClearance,
  ContrastCard,
  CustomRun,
  Home,
  MockReviewItem,
  Overview,
  Progress,
  QuestionIssueRow,
  QuizItem,
  Receipt,
  RecentMockRow,
  StudyCard,
  SuspendedItemRow,
  TodayTrapSummary,
} from "../../../../lib/traps";
import { SUBJECTS } from "../../../../lib/traps";

// Visual QA only. Every screen renders fixture data with obviously fake text, and only when LOCAL_KIT=1.
export const dynamic = "force-dynamic";

const UUID = "00000000-0000-4000-8000-000000000001";
const n = (x: number) => x.toLocaleString("en-IN");
const letter = (i: number) => String.fromCharCode(65 + i);

const OVERVIEW: Overview = {
  concepts: [
    {
      conceptId: "FIX-a",
      title: "Fixture concept A",
      subject: "Anatomy",
      timesLogged: 2,
      firstLoggedAt: "2026-12-01T00:00:00Z",
      clearedAt: null,
      studyable: true,
      sureCorrect: 0,
    },
    {
      conceptId: "FIX-b",
      title: "Fixture concept B",
      subject: "Physiology",
      timesLogged: 1,
      firstLoggedAt: "2026-12-02T00:00:00Z",
      clearedAt: null,
      studyable: false,
      sureCorrect: 0,
    },
    {
      conceptId: "FIX-c",
      title: "Fixture concept C",
      subject: "Pathology",
      timesLogged: 1,
      firstLoggedAt: "2026-11-20T00:00:00Z",
      clearedAt: "2026-12-05T00:00:00Z",
      studyable: false,
      sureCorrect: 2,
    },
  ],
  gts: [
    {
      gtId: UUID,
      name: "Fixture GT 3",
      takenOn: "2026-12-07",
      traps: 3,
      rate: 14,
    },
    {
      gtId: "00000000-0000-4000-8000-000000000002",
      name: "Fixture GT 2",
      takenOn: "2026-11-23",
      traps: 5,
      rate: 19,
    },
    {
      gtId: "00000000-0000-4000-8000-000000000003",
      name: "Fixture GT 1",
      takenOn: "2026-11-09",
      traps: 4,
      rate: 22,
    },
  ],
  prefs: { exam: "neetpg", showMarks: false, reminder: null },
};

const TRAP_SUMMARY: TodayTrapSummary = {
  studyableTraps: 1,
  latestGt: { gtId: UUID, name: "Fixture GT 3", traps: 3 },
};

const EMPTY_TRAP_SUMMARY: TodayTrapSummary = {
  studyableTraps: 0,
  latestGt: null,
};

const RECENT_MOCKS: RecentMockRow[] = [
  {
    sessionId: "00000000-0000-4000-8000-000000000011",
    profileId: "neet-pg",
    startedAt: "2026-12-12T06:00:00Z",
    submittedAt: "2026-12-12T09:00:00Z",
    score: 480,
    maxScore: 720,
    correct: 128,
    wrong: 32,
    skipped: 20,
    totalItems: 180,
  },
  {
    sessionId: "00000000-0000-4000-8000-000000000012",
    profileId: "ini-cet",
    startedAt: "2026-12-04T06:00:00Z",
    submittedAt: "2026-12-04T09:00:00Z",
    score: 129.33,
    maxScore: 200,
    correct: 142,
    wrong: 38,
    skipped: 20,
    totalItems: 200,
  },
];

const PROGRESS: Progress = {
  streak: 4,
  answered: 1240,
  answeredToday: 7,
  dailyDoneToday: 7,
  dueToday: 5,
  dailySize: 20,
  subjects: [
    { subject: "Anatomy", answered: 30, correct: 21 },
    { subject: "Physiology", answered: 28, correct: 13 },
    { subject: "Pathology", answered: 28, correct: 19 },
  ],
  retention: { answered: 24, correct: 17 },
  pacing: {
    targetSec: 63,
    measuredCount: 1240,
    avgSecPerQuestion: 58,
    buckets: {
      rushed: { count: 19, correct: 6, wrong: 13 },
      onPace: { count: 892, correct: 678, wrong: 214 },
      overtime: { count: 329, correct: 178, wrong: 151 },
    },
    bySubject: [
      {
        subject: "Pharmacology",
        measuredCount: 180,
        avgSec: 79,
        overtimeCount: 18,
        rushedWrongCount: 2,
      },
      {
        subject: "Medicine",
        measuredCount: 240,
        avgSec: 72,
        overtimeCount: 14,
        rushedWrongCount: 3,
      },
      {
        subject: "Pathology",
        measuredCount: 210,
        avgSec: 65,
        overtimeCount: 9,
        rushedWrongCount: 1,
      },
      {
        subject: "Surgery",
        measuredCount: 200,
        avgSec: 61,
        overtimeCount: 5,
        rushedWrongCount: 4,
      },
      {
        subject: "Microbiology",
        measuredCount: 210,
        avgSec: 52,
        overtimeCount: 2,
        rushedWrongCount: 2,
      },
      {
        subject: "Anatomy",
        measuredCount: 200,
        avgSec: 46,
        overtimeCount: 1,
        rushedWrongCount: 1,
      },
    ],
  },
  baseline: {
    startedAt: "2026-11-20T00:00:00Z",
    finishedAt: "2026-11-20T00:00:00Z",
    total: 20,
    answered: 20,
    correct: 9,
    bySubject: [{ subject: "Anatomy", answered: 7, correct: 3 }],
  },
  recheck: null,
  comparison: null,
  recheckOpensOn: "2026-12-20",
  recheckOpensAt: "2026-12-20T10:12:00+05:30",
  recheckOpen: false,
};
const FIRST_PROGRESS: Progress = {
  ...PROGRESS,
  streak: 0,
  answered: 0,
  answeredToday: 0,
  dailyDoneToday: 0,
  dueToday: 0,
  subjects: [],
  retention: { answered: 0, correct: 0 },
  pacing: null,
  baseline: null,
  recheckOpensOn: null,
  recheckOpensAt: null,
  recheckOpen: false,
};

const REGISTER_SIZES: [string, number][] = [
  ["Anatomy", 223],
  ["Medicine", 1171],
  ["Pathology", 593],
  ["Pharmacology", 568],
  ["Physiology", 394],
  ["Radiology", 11],
];
const HOME: Home = {
  today: "2026-12-10",
  dueNow: 5,
  forecast: [3, 5, 4, 11, 6, 8, 9].map((count, i) => ({
    day: `2026-12-${String(11 + i).padStart(2, "0")}`,
    count,
  })),
  register: REGISTER_SIZES.map(([subject, total], i) => {
    const seen = Math.round(total * (0.2 + 0.1 * i));
    const slipping = [4, 6, 2, 9, 1, 3][i];
    const solid = Math.round(seen * 0.45);
    return {
      subject,
      total,
      unseen: total - seen,
      slipping,
      solid,
      holding: Math.max(0, seen - solid - slipping),
    };
  }),
  paper: [
    [1, 1, 0],
    [2, 0, 0],
    [3, 3, 0],
    [1, 2, 1],
    [0, 0, 0],
    [2, 2, 0],
    [3, 1, 1],
  ].map(([chosen, key, sure]) => ({
    correct: chosen === key,
    sure: Boolean(sure) || chosen === key,
    missReason: chosen === key ? null : "mixed_up",
    chosen,
    key,
    options: 4,
  })),
  blindSpots: {
    count: 14,
    subjects: [
      { subject: "Pharmacology", count: 6 },
      { subject: "Radiology", count: 3 },
    ],
  },
  missReasons: { mixed_up: 9, didnt_know: 6, misread: 2 },
};
const FIRST_HOME: Home = {
  ...HOME,
  dueNow: 0,
  forecast: HOME.forecast.map((f) => ({ ...f, count: 0 })),
  register: HOME.register.map((r) => ({
    ...r,
    unseen: r.total,
    slipping: 0,
    solid: 0,
    holding: 0,
  })),
  paper: [],
  blindSpots: { count: 0, subjects: [] },
  missReasons: {},
};

const QUIZ: QuizItem[] = [1, 2, 3].map((nIdx) => ({
  itemId: `00000000-0000-4000-8000-00000000000${nIdx}`,
  versionId: `11111111-0000-4000-8000-00000000000${nIdx}`,
  selectionKind: "single",
  reviewedAt: null,
  conceptId: `FIX-${nIdx}`,
  title: `Fixture concept ${nIdx}`,
  subject: "Fixture subject",
  stem: `Fixture question ${nIdx}: which option is the placeholder answer?`,
  options: [
    "Fixture option one",
    "Fixture option two",
    "Fixture option three",
    "Fixture option four",
  ],
  reviewBasis: "ai",
}));

const CARD: StudyCard = {
  conceptId: "FIX-a",
  title: "Fixture concept A",
  subject: "Anatomy",
  card: {
    core: "Fixture core text. Placeholder only, not medical content.",
    trap: "Fixture trap text. Placeholder only, not medical content.",
  },
  mode: "practice",
  itemId: "00000000-0000-4000-8000-0000000000c1",
  versionId: "11111111-0000-4000-8000-0000000000c1",
  selectionKind: "single",
  reviewedAt: null,
  stem: "Fixture question stem. Which option is the placeholder answer?",
  options: [
    "Fixture option one",
    "Fixture option two",
    "Fixture option three",
    "Fixture option four",
  ],
  askConfidence: true,
  queueRemaining: 4,
  reviewBasis: "ai",
};

const RECEIPT: Receipt = {
  gtId: UUID,
  name: "Fixture GT 3",
  platform: "Fixture platform",
  takenOn: "2026-12-07",
  traps: 3,
  notListed: 1,
  disputed: 1,
  bySubject: [
    { subject: "Anatomy", count: 2 },
    { subject: "Physiology", count: 1 },
  ],
  repeats: [{ conceptId: "FIX-a", title: "Fixture concept A", timesLogged: 2 }],
  rate: 14,
  previousRate: 19,
  tomorrow: 2,
  readyNow: 2,
  later: 0,
  waiting: 1,
  cleared: 0,
  disputedOnly: 0,
};

const BANK_SUBJECTS: BankSubject[] = [
  {
    subject: "Anatomy",
    total: 223,
    answered: 74,
    correct: 52,
    wrong: 22,
    concepts: 28,
  },
  {
    subject: "Physiology",
    total: 394,
    answered: 112,
    correct: 71,
    wrong: 41,
    concepts: 34,
  },
  {
    subject: "Pathology",
    total: 593,
    answered: 184,
    correct: 138,
    wrong: 46,
    concepts: 51,
  },
  {
    subject: "Pharmacology",
    total: 568,
    answered: 95,
    correct: 59,
    wrong: 36,
    concepts: 44,
  },
  {
    subject: "Medicine",
    total: 1171,
    answered: 240,
    correct: 162,
    wrong: 78,
    concepts: 86,
  },
  {
    subject: "Radiology",
    total: 110,
    answered: 0,
    correct: 0,
    wrong: 0,
    concepts: 14,
  },
];

const BANK_POOL_COUNTS: BankSourceCounts = {
  unseen: 2354,
  wrong: 223,
  guessed_right: 48,
  confident_miss: 14,
  due_week: 32,
  saved: 9,
  all: 3059,
};

const BANK_CONCEPTS: BankConcept[] = [
  {
    conceptId: "FIX-a",
    title: "Fixture concept alpha",
    total: 12,
    answered: 12,
    correct: 11,
    wrong: 0,
  },
  {
    conceptId: "FIX-b",
    title: "Fixture concept beta",
    total: 10,
    answered: 7,
    correct: 5,
    wrong: 2,
  },
  {
    conceptId: "FIX-c",
    title: "Fixture concept gamma",
    total: 8,
    answered: 6,
    correct: 3,
    wrong: 3,
  },
  {
    conceptId: "FIX-d",
    title: "Fixture concept delta",
    total: 9,
    answered: 0,
    correct: 0,
    wrong: 0,
  },
];

const CONTRAST_CARD: ContrastCard = {
  cardId: "fixture-card",
  versionId: "11111111-0000-4000-8000-0000000000f1",
  conceptA: "FIX-a",
  conceptB: "FIX-b",
  titleA: "Fixture Entity A",
  titleB: "Fixture Entity B",
  subject: "Pathology",
  tell: "Fixture tell: use the primary distinguishing feature shown in row 1 to separate these two look-alikes.",
  rows: [
    {
      feature: "Primary cue",
      a: "Fixture feature A1",
      b: "Fixture feature B1",
    },
    { feature: "Timing", a: "Fixture early phase", b: "Fixture late phase" },
    {
      feature: "Classic trap",
      a: "Placeholder distractor A",
      b: "Placeholder distractor B",
    },
  ],
  sources: [
    {
      label: "Fixture reference guide",
      url: "https://example.com/fixture-reference",
    },
  ],
  reviewBasis: "clinician",
};

const MOCK_REVIEW_ITEMS: MockReviewItem[] = [
  {
    itemIndex: 3,
    itemId: "00000000-0000-4000-8000-000000000004",
    versionId: "11111111-0000-4000-8000-000000000004",
    sectionIndex: 0,
    title: "Fixture concept A",
    subject: "Anatomy",
    stem: "Fixture mock question 4: which placeholder option matches the verified key?",
    options: [
      {
        text: "Fixture option one",
        rationale: "Placeholder rationale explaining why option A is the key.",
      },
      {
        text: "Fixture option two",
        rationale: "Placeholder rationale explaining why option B is a trap.",
      },
      { text: "Fixture option three", rationale: null },
      { text: "Fixture option four", rationale: null },
    ],
    selectedIndices: [1],
    answerIndices: [0],
    confidence: "sure",
    marked: true,
    outcome: "wrong",
    saved: true,
    note: "Remember: option A is the primary branch; do not confuse with option B's proximal course.",
  },
];

const PAUSED_ITEMS: SuspendedItemRow[] = [
  {
    itemId: "00000000-0000-4000-8000-0000000000p1",
    conceptId: "FIX-a",
    title: "Fixture concept A",
    subject: "Pharmacology",
    stemPreview: "Fixture question 1: which option is the placeholder answer?",
    suspendedAt: "2026-12-09T09:00:00Z",
    suspendReason: "leech",
    lapses: 8,
  },
  {
    itemId: "00000000-0000-4000-8000-0000000000p2",
    conceptId: "FIX-b",
    title: "Fixture concept B",
    subject: "Pathology",
    stemPreview: "Fixture question 2: which option is the placeholder answer?",
    suspendedAt: "2026-12-07T14:30:00Z",
    suspendReason: "manual",
    lapses: 2,
  },
];

const REPORT_ISSUES: QuestionIssueRow[] = [
  {
    id: "00000000-0000-4000-8000-0000000000r1",
    itemId: "00000000-0000-4000-8000-000000000001",
    versionId: "11111111-0000-4000-8000-000000000001",
    kind: "answer_key",
    status: "in_review",
    note: "Placeholder student note about the key.",
    createdAt: "2026-12-08T09:00:00Z",
    resolvedAt: null,
    resolutionNote: null,
    fixedVersionId: null,
    reviewerRole: "Subject reviewer",
    stemPreview: "Fixture question 1: which option is the placeholder answer?",
    conceptTitle: "Fixture concept A",
    subject: "Anatomy",
  },
  {
    id: "00000000-0000-4000-8000-0000000000r2",
    itemId: "00000000-0000-4000-8000-000000000002",
    versionId: "11111111-0000-4000-8000-000000000002",
    kind: "wording",
    status: "fixed",
    note: "Placeholder wording clarification.",
    createdAt: "2026-12-02T09:00:00Z",
    resolvedAt: "2026-12-06T12:00:00Z",
    resolutionNote: "Updated wording in the released fixture version.",
    fixedVersionId: "11111111-0000-4000-8000-000000000009",
    reviewerRole: "Lead reviewer",
    stemPreview: "Fixture question 2: which option is the placeholder answer?",
    conceptTitle: "Fixture concept B",
    subject: "Pathology",
  },
];

const CONCEPT_CLEARANCE: ConceptClearance = {
  conceptId: "FIX-a",
  title: "Fixture concept A",
  subject: "Anatomy",
  episodeStart: "2026-12-01T00:00:00Z",
  sureCorrect: [
    {
      itemId: "00000000-0000-4000-8000-000000000001",
      at: "2026-12-04T09:00:00Z",
    },
  ],
  clearedAt: null,
  nextEligibleOn: "2026-12-11",
  attempts: [
    {
      itemId: "00000000-0000-4000-8000-000000000001",
      answeredAt: "2026-12-04T09:00:00Z",
      confidence: "sure",
      correct: true,
      mode: "daily",
      missReason: null,
    },
    {
      itemId: "00000000-0000-4000-8000-000000000002",
      answeredAt: "2026-12-01T09:00:00Z",
      confidence: "sure",
      correct: false,
      mode: "practice",
      missReason: "mixed_up",
    },
  ],
  missReasons: { mixed_up: 2, misread: 1 },
  answeredToday: false,
};

const KIND_LABEL: Record<string, string> = {
  answer_key: "Answer key",
  wording: "Question wording",
  media: "Missing or unclear image",
  explanation: "Source or explanation",
};

const REASON_LABEL: Record<string, string> = {
  didnt_know: "Didn’t know",
  mixed_up: "Mixed it up",
  misread: "Misread",
  trap: "Fell for a trap",
};

const MODE_LABEL: Record<string, string> = {
  daily: "Today’s paper",
  practice: "Practice",
  retest: "Retest",
  hunt: "Hunt (doesn’t count to clear)",
  diagnostic: "Baseline",
  recheck: "Recheck",
};

const CONFIDENCE_LABEL: Record<"sure" | "unsure" | "guess", string> = {
  sure: "Sure",
  unsure: "Unsure",
  guess: "Guess",
};

function buildReportSteps(issue: QuestionIssueRow): TimelineStep[] {
  const receivedTime = formatDay(issue.createdAt.slice(0, 10));
  const resolvedTime = issue.resolvedAt
    ? formatDay(issue.resolvedAt.slice(0, 10))
    : null;
  const reviewerText = issue.reviewerRole ?? "A subject reviewer";
  if (issue.status === "in_review") {
    return [
      {
        id: "received",
        label: "Received",
        timestamp: receivedTime,
        state: "done",
      },
      {
        id: "in_review",
        label: "With a reviewer",
        detail: `${reviewerText} is checking this version.`,
        state: "current",
      },
      { id: "outcome", label: "Fixed or no change", state: "pending" },
    ];
  }
  return [
    {
      id: "received",
      label: "Received",
      timestamp: receivedTime,
      state: "done",
    },
    {
      id: "in_review",
      label: "Checked by reviewer",
      detail: reviewerText,
      state: "done",
    },
    {
      id: "outcome",
      label: issue.status === "fixed" ? "Fixed" : "No change",
      timestamp: resolvedTime,
      detail: issue.resolutionNote ?? "Updated version released.",
      state: "done",
    },
  ];
}

type Search = Promise<Record<string, string | string[] | undefined>>;

function screen(
  name: string,
  query: Record<string, string | string[] | undefined>,
) {
  const q = (key: string) =>
    typeof query[key] === "string" ? (query[key] as string) : undefined;
  switch (name) {
    case "today":
      return q("state") === "first" ? (
        <Today
          trapSummary={EMPTY_TRAP_SUMMARY}
          progress={FIRST_PROGRESS}
          home={FIRST_HOME}
          setupDismissed={false}
          preview
        />
      ) : (
        <Today
          trapSummary={TRAP_SUMMARY}
          progress={PROGRESS}
          home={HOME}
          queues={{ slipping: 5, recentMistakes: 8, confidentMisses: 14 }}
          setupDismissed={false}
          preview
        />
      );
    case "bank": {
      const emptySaved = q("state") === "empty";
      const total = BANK_SUBJECTS.reduce((s, x) => s + x.total, 0);
      const bankContrasts = [
        {
          cardId: "00000000-0000-4000-8000-0000000000c1",
          versionId: "11111111-0000-4000-8000-0000000000c1",
          conceptA: "FIX-a",
          conceptB: "FIX-b",
          titleA: "Fixture condition A",
          titleB: "Fixture condition B",
          subject: "Medicine",
          rows: [{ feature: "Key finding", a: "Finding A", b: "Finding B" }],
          tell: "Placeholder distinguishing feature separating condition A from condition B.",
          sources: [],
          reviewBasis: "clinician" as const,
        },
        {
          cardId: "00000000-0000-4000-8000-0000000000c2",
          versionId: "11111111-0000-4000-8000-0000000000c2",
          conceptA: "FIX-c",
          conceptB: "FIX-d",
          titleA: "Fixture syndrome C",
          titleB: "Fixture syndrome D",
          subject: "Pathology",
          rows: [{ feature: "Biopsy", a: "Pattern C", b: "Pattern D" }],
          tell: "Placeholder biopsy hallmark that separates syndrome C from syndrome D.",
          sources: [],
          reviewBasis: "clinician" as const,
        },
      ];
      const previewNowMs = Date.parse("2026-12-12T12:00:00Z");
      const bankRecentRuns: CustomRun[] = [
        {
          runId: "00000000-0000-4000-8000-0000000000d1",
          seed: "000000000000000000000000000000a1",
          subjects: ["Medicine", "Pharmacology"],
          sources: ["unseen"],
          difficulty: "any",
          checkpointSize: 20,
          resumeHash: "000000000000000000000000000000b1",
          resumeItemId: "00000000-0000-4000-8000-0000000000e1",
          answeredCount: 7,
          correctCount: 5,
          status: "active",
          createdAt: "2026-12-12T11:30:00Z",
          updatedAt: "2026-12-12T11:48:00Z",
          completedAt: null,
        },
        {
          runId: "00000000-0000-4000-8000-0000000000d2",
          seed: "000000000000000000000000000000a2",
          subjects: ["Pathology"],
          sources: ["wrong"],
          difficulty: "any",
          checkpointSize: 20,
          resumeHash: "000000000000000000000000000000b2",
          resumeItemId: "00000000-0000-4000-8000-0000000000e2",
          answeredCount: 20,
          correctCount: 15,
          status: "completed",
          createdAt: "2026-12-11T09:00:00Z",
          updatedAt: "2026-12-11T10:00:00Z",
          completedAt: "2026-12-11T10:00:00Z",
        },
        {
          runId: "00000000-0000-4000-8000-0000000000d3",
          seed: "000000000000000000000000000000a3",
          subjects: null,
          sources: ["all"],
          difficulty: "hard",
          checkpointSize: 10,
          resumeHash: "000000000000000000000000000000b3",
          resumeItemId: "00000000-0000-4000-8000-0000000000e3",
          answeredCount: 10,
          correctCount: 8,
          status: "completed",
          createdAt: "2026-12-09T09:00:00Z",
          updatedAt: "2026-12-09T10:00:00Z",
          completedAt: "2026-12-09T10:00:00Z",
        },
      ];
      return (
        <div className="rd-bank-page">
          <div className="rd-bank-head">
            <h1 className="rd-h1">Questions</h1>
          </div>
          <BankHub
            subjects={BANK_SUBJECTS}
            total={total}
            poolCounts={{ ...BANK_POOL_COUNTS, saved: emptySaved ? 0 : 3 }}
            savedSize={20}
            contrasts={bankContrasts}
            recentRuns={bankRecentRuns}
            nowMs={previewNowMs}
            initialTab={parseBankTab(q("tab"))}
            savedSeed="00000000000000000000000000000001"
            preview
          />
        </div>
      );
    }
    case "bank-subject": {
      const subject = "Anatomy";
      const isDone = q("state") === "done";
      const displayConcepts = isDone
        ? BANK_CONCEPTS.map((c) => ({
            ...c,
            answered: c.total,
            correct: c.total - c.wrong,
          }))
        : BANK_CONCEPTS;
      const total = displayConcepts.reduce((s, c) => s + c.total, 0);
      const answered = displayConcepts.reduce((s, c) => s + c.answered, 0);
      const correct = displayConcepts.reduce((s, c) => s + c.correct, 0);
      const wrong = displayConcepts.reduce((s, c) => s + c.wrong, 0);
      return (
        <div className="student-stack">
          <p className="ui-caption">
            <Link className="student-back" href="/bank">
              All questions
            </Link>
          </p>
          <div className="subject-head">
            <SubjectMark subject={subject} size={56} />
            <h1 className="student-h1">{subject}</h1>
          </div>
          <p className="student-muted">
            {n(total)} questions in {n(displayConcepts.length)} concepts.{" "}
            {n(answered)} answered, {n(wrong)} to fix.
          </p>
          <ChartTip>
            <CoverageBar
              right={correct}
              wrong={wrong}
              total={total}
              label={subject}
            />
          </ChartTip>
          <CoverageLegend />
          <SubjectPracticeShell
            subject={subject}
            concepts={displayConcepts}
            poolCounts={{
              unseen: isDone ? 0 : 14,
              wrong: 5,
              guessed_right: 3,
              confident_miss: 2,
              due_week: 4,
              saved: 1,
              all: total,
            }}
            initialSetSize={20}
            preview
          />
        </div>
      );
    }
    case "bank-practice":
      return (
        <QuizFlow
          mode="bank"
          items={QUIZ}
          title="Anatomy · New questions"
          backHref="/bank/Anatomy"
          preview
        />
      );
    case "blind":
      return <QuizFlow mode="blind" items={QUIZ} preview />;
    case "contrast":
      return (
        <div className="student-stack">
          <p className="ui-small">
            <Link className="student-back" href="/bank">
              Back to Questions
            </Link>
          </p>
          <header className="student-section">
            <div className="student-card-tags">
              {CONTRAST_CARD.subject ? (
                <Tag>{CONTRAST_CARD.subject}</Tag>
              ) : null}
              <ReviewProvenance basis={CONTRAST_CARD.reviewBasis} />
            </div>
            <h1 className="student-h1">
              {CONTRAST_CARD.titleA} vs {CONTRAST_CARD.titleB}
            </h1>
          </header>
          <div className="mp-contrast-tell">
            <p className="ui-caption student-muted">The tell</p>
            <p>{CONTRAST_CARD.tell}</p>
          </div>
          <section className="student-section" aria-label="Feature comparison">
            <div className="msheet-table-wrap">
              <table className="mp-contrast-table">
                <thead>
                  <tr>
                    <th scope="col">Feature</th>
                    <th scope="col">{CONTRAST_CARD.titleA}</th>
                    <th scope="col">{CONTRAST_CARD.titleB}</th>
                  </tr>
                </thead>
                <tbody>
                  {CONTRAST_CARD.rows.map((row, idx) => (
                    <tr key={idx}>
                      <th scope="row">{row.feature}</th>
                      <td>{row.a}</td>
                      <td>{row.b}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <LinkButton
            href="/preview/bank-practice"
            size="lg"
            className="student-cta"
          >
            Test just this difference
          </LinkButton>
        </div>
      );
    case "practice":
      return <QuizFlow mode="daily" items={QUIZ} answeredBefore={7} preview />;
    case "diagnostic":
      return <QuizFlow mode="diagnostic" items={QUIZ} preview />;
    case "recheck":
      return (
        <QuizFlow mode="recheck" items={QUIZ} answeredBefore={4} preview />
      );
    case "progress": {
      const previewExam = q("exam") === "inicet" ? "inicet" : "neetpg";
      const previewShowMarks =
        q("showMarks") !== "0" && q("showMarks") !== "false";
      const previewTargetSitting = q("targetSitting") ?? null;
      return (
        <ProgressView
          progress={q("state") === "first" ? FIRST_PROGRESS : PROGRESS}
          home={q("state") === "first" ? FIRST_HOME : HOME}
          exam={previewExam}
          showMarks={previewShowMarks}
          examDate={
            previewTargetSitting ??
            (q("state") === "first" ? null : "2027-03-10")
          }
          dailyMinutes={60}
          missedDays={q("state") === "first" ? 0 : 2}
          concepts={q("state") === "first" ? [] : OVERVIEW.concepts}
          preview
        />
      );
    }
    case "log":
      return <LogFlow subjects={SUBJECTS} preview />;
    case "study":
      return <StudyFlow initial={CARD} preview />;
    case "receipt":
      return <ReceiptView receipt={RECEIPT} preview />;
    case "traps":
      return (
        <TrapsView
          overview={OVERVIEW}
          recentMocks={RECENT_MOCKS}
          tab={parseTab(q("tab"))}
          preview
        />
      );
    case "trap-concept": {
      const doneCount = Math.min(1, CONCEPT_CLEARANCE.sureCorrect.length);
      return (
        <div className="student-stack">
          <p className="ui-small">
            <Link className="student-back" href="/traps">
              Back to My tests
            </Link>
          </p>
          <header className="student-section">
            <p className="ui-small student-muted">
              {CONCEPT_CLEARANCE.subject}
            </p>
            <h1 className="student-h1">{CONCEPT_CLEARANCE.title}</h1>
            <div className="student-actions-row">
              <Tag>{doneCount} of 2 to clear</Tag>
            </div>
          </header>
          <section
            className="ui-card student-section"
            aria-label="Clearance rule"
          >
            <h2 className="ui-heading">How this clears</h2>
            <p className="ui-num">
              <strong>{doneCount} of 2</strong> Sure-and-right answers, on
              different questions, 7 days apart.
            </p>
            {CONCEPT_CLEARANCE.nextEligibleOn ? (
              <p className="ui-small student-muted">
                Next clearing answer counts from{" "}
                <time dateTime={CONCEPT_CLEARANCE.nextEligibleOn}>
                  {formatDay(CONCEPT_CLEARANCE.nextEligibleOn)}
                </time>
                .
              </p>
            ) : null}
            <LinkButton
              href="/preview/bank-practice"
              size="lg"
              className="student-cta"
            >
              Retry now
            </LinkButton>
          </section>
          <section className="student-section" aria-label="Why you missed it">
            <h2 className="ui-heading">Why you missed it</h2>
            <div className="student-chips">
              {Object.entries(CONCEPT_CLEARANCE.missReasons).map(
                ([key, count]) => (
                  <Tag key={key}>
                    {REASON_LABEL[key] ?? key}: {count}
                  </Tag>
                ),
              )}
            </div>
          </section>
          <section className="student-section" aria-label="Attempt history">
            <h2 className="ui-heading">Recent attempts</h2>
            <ul className="student-list">
              {CONCEPT_CLEARANCE.attempts.map((a, idx) => (
                <li key={`${a.itemId}-${idx}`} className="student-row">
                  <div className="student-row__main">
                    <span className="student-row__title">
                      {a.correct ? "Right" : "Wrong"}
                      {a.confidence ? ` · ${a.confidence}` : ""}
                    </span>
                    <span className="ui-small student-muted">
                      {formatDay(a.answeredAt.slice(0, 10))} ·{" "}
                      {MODE_LABEL[a.mode] ?? a.mode}
                      {a.missReason
                        ? ` · ${REASON_LABEL[a.missReason] ?? a.missReason}`
                        : ""}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      );
    }
    case "hunt":
      return <HuntFlow subjects={SUBJECTS} defaultSubject="Anatomy" preview />;
    case "mock":
      return (
        <MockExamFlow
          items={QUIZ.map((item, idx) => ({
            ...item,
            subject: ["Anatomy", "Pathology", "Medicine"][idx % 3],
            answerIndices: [idx % 4],
          }))}
        />
      );
    case "mock-review":
      return (
        <div className="student-stack focus-session">
          <FocusHeader label="Mock review" exitHref="/mock" />
          <h1 className="student-h1">Mock review</h1>
          <MockReviewClient
            sessionId="00000000-0000-4000-8000-000000000001"
            items={MOCK_REVIEW_ITEMS}
            preview
          />
        </div>
      );
    case "onboarding": {
      const noopSetup = async () => {
        "use server";
      };
      return (
        <OnboardingFlow
          initialExam="neetpg"
          initialTargetSitting="2027-05-01"
          initialDailyMinutes={60}
          sittingOptions={sittingMonthOptions()}
          examMarks={{
            neetpg: examMeta("neetpg").marksLine,
            inicet: examMeta("inicet").marksLine,
          }}
          preview
          setupAction={noopSetup}
        />
      );
    }
    case "guide":
      return (
        <GuideView
          exam="neetpg"
          targetSitting="2027-05-01"
          from={q("from") ?? null}
        />
      );
    case "settings": {
      const isGuest = q("guest") === "1";
      const hasPush = q("push") === "1";
      return (
        <div className="rd-settings-page">
          <h1 className="rd-h1">Settings</h1>
          <p className="rd-set-meta rd-settings-sub">
            Changes save as you make them.
          </p>
          <SettingsForm
            initial={{
              exam: "neetpg",
              showMarks: false,
              reminder: "08:30",
              reminderTz: "Asia/Kolkata",
              reminderEnabled: !isGuest || hasPush,
              reminderChannel: hasPush ? "push" : "email",
              dailyNewCap: 15,
              dailyReviewCap: 60,
              desiredRetention: 90,
              leechThreshold: 8,
              leechAction: "suspend",
            }}
            hasPushSubscription={hasPush}
            initialTargetSitting="2027-05-01"
            sittingOptions={sittingMonthOptions()}
            pausedCount={3}
            resolvedReportsCount={1}
            bankSubjects={[
              {
                subject: "Pharmacology",
                total: 420,
                answered: 420,
                correct: 360,
                wrong: 60,
                concepts: 42,
              },
              {
                subject: "Pathology",
                total: 510,
                answered: 510,
                correct: 430,
                wrong: 80,
                concepts: 51,
              },
              {
                subject: "Anatomy",
                total: 480,
                answered: 310,
                correct: 250,
                wrong: 60,
                concepts: 48,
              },
              {
                subject: "Medicine",
                total: 620,
                answered: 290,
                correct: 210,
                wrong: 80,
                concepts: 62,
              },
            ]}
            concepts={OVERVIEW.concepts}
            guest={isGuest}
            canUpgradeEmail={isGuest && q("upgrade") !== "0"}
            showOnboarding
            preview
          />
        </div>
      );
    }
    case "paused":
      return (
        <div className="student-stack rd-settings-page">
          <AppBar
            as="p"
            title=""
            backHref="/settings"
            backLabel="Settings"
            className="rd-settings-subbar"
          />
          <header className="student-section">
            <h1 className="rd-h1">Paused cards</h1>
            <p className="ui-small student-muted">
              Paused cards stay out of your daily practice, review queues, and
              study cards until you resume them.
            </p>
          </header>
          <SuspendedItemsList
            initialItems={q("state") === "empty" ? [] : PAUSED_ITEMS}
            preview
          />
        </div>
      );
    case "reports":
      return (
        <div className="student-stack rd-settings-page">
          <AppBar
            as="p"
            title=""
            backHref="/settings"
            backLabel="Settings"
            className="rd-settings-subbar"
          />
          <header className="student-section">
            <h1 className="rd-h1">Your question reports</h1>
            <p className="ui-small student-muted">
              Your earlier answer stays as recorded. When a question is fixed,
              the corrected version comes back in your queue.
            </p>
          </header>
          {REPORT_ISSUES.length === 0 ? (
            <EmptyState
              title="No reports yet."
              body="If an answer key, wording, or source looks wrong after you check an answer, tap Report and you can follow it here."
              action={
                <LinkButton href="/practice" variant="secondary">
                  Back to practice
                </LinkButton>
              }
            />
          ) : (
            <div className="student-section">
              {REPORT_ISSUES.map((issue) => (
                <Card as="article" key={issue.id} className="student-section">
                  <div className="student-card-head">
                    <div className="student-card-tags">
                      <Tag>{KIND_LABEL[issue.kind] ?? issue.kind}</Tag>
                      {issue.subject ? <Tag>{issue.subject}</Tag> : null}
                    </div>
                    <span className="ui-small student-muted">
                      {formatDay(issue.createdAt.slice(0, 10))}
                    </span>
                  </div>
                  {issue.conceptTitle ? (
                    <p className="student-row__title">{issue.conceptTitle}</p>
                  ) : null}
                  <p className="ui-small student-muted">{issue.stemPreview}</p>
                  {issue.note ? (
                    <p className="ui-small">Your note: {issue.note}</p>
                  ) : null}
                  <Timeline
                    steps={buildReportSteps(issue)}
                    label="Report status"
                  />
                </Card>
              ))}
            </div>
          )}
        </div>
      );
    default:
      return null;
  }
}

export default async function PreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ screen: string }>;
  searchParams: Search;
}) {
  if (process.env.LOCAL_KIT !== "1") notFound();
  const { screen: name } = await params;
  if (name === "landing") return <Landing failed={false} />;
  if (name === "loading-home") {
    return (
      <>
        <StudentAppBar pathnameOverride="/" showGuide />
        <main id="main-content" tabIndex={-1} className="student-main">
          <HomeSkeleton />
        </main>
        <BottomNav activePath="/" />
      </>
    );
  }
  if (name === "loading-progress") {
    return (
      <>
        <StudentAppBar pathnameOverride="/progress" showGuide />
        <main id="main-content" tabIndex={-1} className="student-main">
          <ProgressSkeleton />
        </main>
        <BottomNav activePath="/progress" />
      </>
    );
  }
  if (name === "loading-bank") {
    return (
      <>
        <StudentAppBar pathnameOverride="/bank" showGuide />
        <main
          id="main-content"
          tabIndex={-1}
          className="student-main rd-bank-page"
        >
          <BankSkeleton />
        </main>
        <BottomNav activePath="/bank" />
      </>
    );
  }
  if (name === "loading-practice") {
    return (
      <main id="main-content" tabIndex={-1} className="student-main">
        <PracticeSkeleton />
      </main>
    );
  }
  if (name === "loading-student") {
    return (
      <>
        <StudentAppBar pathnameOverride="/traps" showGuide />
        <main id="main-content" tabIndex={-1} className="student-main">
          <StudentFallbackSkeleton />
        </main>
        <BottomNav activePath="/traps" />
      </>
    );
  }
  const route = PREVIEW_ROUTE_BY_SLUG.get(name);
  const content = screen(name, await searchParams);
  if (!route || !content) notFound();
  return (
    <>
      <StudentAppBar pathnameOverride={route.pathname} showGuide />
      <main
        id="main-content"
        tabIndex={-1}
        className={route.mainClassName ?? "student-main"}
      >
        {content}
      </main>
      {route.focus ? null : <BottomNav activePath={route.pathname} />}
    </>
  );
}
