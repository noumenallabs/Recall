// Sample data for the screens in the video. It follows the shapes Recall's screens take.
// Concept titles and subjects are Recall's own; every count here is made up for the picture
// and never appears in a caption.
import type {
  Home,
  Overview,
  Progress,
  TodayTrapSummary,
} from "../../../lib/traps";

export const TODAY = "2026-12-10";

export const OVERVIEW: Overview = {
  concepts: [
    {
      conceptId: "ANA-diaphragm-openings-and-thoracic-duct",
      title: "Diaphragm: openings and thoracic duct",
      subject: "Anatomy",
      timesLogged: 2,
      firstLoggedAt: "2026-12-01T00:00:00Z",
      clearedAt: null,
      studyable: true,
      sureCorrect: 1,
    },
    {
      conceptId: "PH-ace",
      title: "ACE inhibitors",
      subject: "Pharmacology",
      timesLogged: 1,
      firstLoggedAt: "2026-12-02T00:00:00Z",
      clearedAt: null,
      studyable: true,
      sureCorrect: 0,
    },
    {
      conceptId: "PY-acid-base",
      title: "Acid-base disorders",
      subject: "Physiology",
      timesLogged: 1,
      firstLoggedAt: "2026-12-04T00:00:00Z",
      clearedAt: null,
      studyable: false,
      sureCorrect: 0,
    },
    {
      conceptId: "PA-aoc",
      title: "Anaemia of chronic disease",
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
      gtId: "00000000-0000-4000-8000-000000000003",
      name: "GT 3",
      takenOn: "2026-12-07",
      traps: 6,
      rate: 14,
    },
    {
      gtId: "00000000-0000-4000-8000-000000000002",
      name: "GT 2",
      takenOn: "2026-11-23",
      traps: 8,
      rate: 19,
    },
  ],
  prefs: { exam: "neetpg", showMarks: false, reminder: null },
};

export const TRAP_SUMMARY: TodayTrapSummary = {
  studyableTraps: OVERVIEW.concepts.filter(
    (c) => c.studyable && c.clearedAt === null,
  ).length,
  latestGt: OVERVIEW.gts[0]
    ? {
        gtId: OVERVIEW.gts[0].gtId,
        name: OVERVIEW.gts[0].name,
        traps: OVERVIEW.gts[0].traps,
      }
    : null,
};

export const PROGRESS: Progress = {
  streak: 4,
  answered: 186,
  answeredToday: 7,
  dailyDoneToday: 7,
  dueToday: 13,
  dailySize: 20,
  subjects: [
    { subject: "Anatomy", answered: 40, correct: 27 },
    { subject: "Physiology", answered: 32, correct: 15 },
    { subject: "Pathology", answered: 38, correct: 26 },
    { subject: "Pharmacology", answered: 41, correct: 22 },
    { subject: "Medicine", answered: 35, correct: 24 },
  ],
  retention: { answered: 24, correct: 17 },
  baseline: {
    startedAt: "2026-11-20T00:00:00Z",
    finishedAt: "2026-11-20T00:00:00Z",
    total: 20,
    answered: 20,
    correct: 9,
    bySubject: [
      { subject: "Anatomy", answered: 2, correct: 1 },
      { subject: "Physiology", answered: 1, correct: 0 },
    ],
  },
  recheck: null,
  comparison: null,
  recheckOpensOn: "2026-12-20",
  recheckOpensAt: "2026-12-20T10:12:00+05:30",
  recheckOpen: false,
};

const REGISTER: [string, number][] = [
  ["Anatomy", 223],
  ["Medicine", 1171],
  ["Pathology", 593],
  ["Pharmacology", 568],
  ["Physiology", 394],
  ["Radiology", 211],
];

export const HOME: Home = {
  today: TODAY,
  dueNow: 13,
  forecast: [13, 6, 9, 11, 7, 8, 10].map((count, i) => ({
    day: `2026-12-${String(10 + i).padStart(2, "0")}`,
    count,
  })),
  register: REGISTER.map(([subject, total], i) => {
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
    count: 5,
    subjects: [
      { subject: "Pharmacology", count: 3 },
      { subject: "Anatomy", count: 2 },
    ],
  },
  missReasons: { mixed_up: 9, didnt_know: 6, misread: 2 },
} as Home;

// Home lists for the first week.
export const FIRST_WEEK = {
  items: {
    baselineDone: true,
    dailyDone: true,
    blindSpotRedone: false,
    gtLogged: false,
  },
  dismissed: false,
};
export const QUEUES = { slipping: 13, recentMistakes: 8, confidentMisses: 5 };

// One trap's clearance page: missed twice, one Sure-and-right answer since.
export const CLEARANCE = {
  conceptId: "ANA-diaphragm-openings-and-thoracic-duct",
  title: "Diaphragm: openings and thoracic duct",
  subject: "Anatomy",
  episodeStart: "2026-11-24",
  sureCorrect: [
    {
      itemId: "6963137e-f208-4d92-84f9-8706a7e4eca1",
      at: "2026-12-02T04:10:00Z",
    },
  ],
  clearedAt: null as string | null,
  nextEligibleOn: "2026-12-09",
  attempts: [
    {
      itemId: "6963137e-f208-4d92-84f9-8706a7e4eca1",
      answeredAt: "2026-12-02T04:10:00Z",
      confidence: "sure" as const,
      correct: true,
      mode: "retest" as const,
      missReason: null,
    },
    {
      itemId: "b81de89c-54fc-4e2b-8da3-5774782bdcf8",
      answeredAt: "2026-11-27T05:02:00Z",
      confidence: "unsure" as const,
      correct: false,
      mode: "daily" as const,
      missReason: "mixed_up" as const,
    },
    {
      itemId: "6963137e-f208-4d92-84f9-8706a7e4eca1",
      answeredAt: "2026-11-24T06:31:00Z",
      confidence: "sure" as const,
      correct: false,
      mode: "daily" as const,
      missReason: "trap" as const,
    },
  ],
  missReasons: { trap: 1, mixed_up: 1 },
  answeredToday: false,
};

// The receipt after logging GT 4.
export const RECEIPT = {
  gtId: "7c1e2a90-3b4d-4f6e-8a1b-9c0d2e3f4a5b",
  name: "GT 4",
  platform: "Weekly test",
  takenOn: "2026-12-09",
  traps: 7,
  notListed: 1,
  disputed: 1,
  bySubject: [
    { subject: "Medicine", count: 3 },
    { subject: "Anatomy", count: 2 },
    { subject: "Pharmacology", count: 2 },
  ],
  repeats: [
    {
      conceptId: "ANA-diaphragm-openings-and-thoracic-duct",
      title: "Diaphragm: openings and thoracic duct",
      timesLogged: 3,
    },
  ],
  rate: 12,
  previousRate: 14,
  tomorrow: 3,
  readyNow: 4,
  later: 0,
  waiting: 2,
  cleared: 1,
  disputedOnly: 0,
};

// The bank: every released question, weakest subjects first.
export const BANK_SUBJECTS = [
  ["Physiology", 394, 32, 15, 17, 41],
  ["Pharmacology", 568, 41, 22, 19, 63],
  ["Medicine", 1171, 35, 24, 11, 118],
  ["Anatomy", 223, 40, 27, 13, 29],
  ["Pathology", 593, 38, 26, 12, 72],
  ["Radiology", 211, 0, 0, 0, 24],
].map(([subject, total, answered, correct, wrong, concepts]) => ({
  subject: subject as string,
  total: total as number,
  answered: answered as number,
  correct: correct as number,
  wrong: wrong as number,
  concepts: concepts as number,
}));
export const BANK_TOTAL = BANK_SUBJECTS.reduce((s, b) => s + b.total, 0);

export const ANATOMY_CONCEPTS = [
  [
    "ANA-adductor-canal-and-obturator-nerve",
    "Adductor canal and obturator nerve",
    8,
    0,
    0,
    0,
  ],
  ["ANA-adrenal-gland-embryology", "Adrenal gland embryology", 8, 0, 0, 0],
  ["ANA-benedikt-syndrome", "Benedikt syndrome", 7, 0, 0, 0],
  ["ANA-brachial-plexus-branches", "Brachial plexus branches", 8, 6, 4, 2],
  ["ANA-calots-triangle", "Calot's triangle", 8, 4, 3, 1],
  ["ANA-cavernous-sinus", "Cavernous sinus", 7, 6, 4, 2],
  ["ANA-coronary-artery-dominance", "Coronary artery dominance", 8, 0, 0, 0],
  ["ANA-couinaud-segments", "Couinaud segments", 8, 0, 0, 0],
  [
    "ANA-diaphragm-openings-and-thoracic-duct",
    "Diaphragm: openings and thoracic duct",
    7,
    7,
    3,
    4,
  ],
  ["ANA-dorsalis-pedis-artery", "Dorsalis pedis artery", 8, 0, 0, 0],
  ["ANA-erbs-palsy-upper-trunk", "Erb's palsy (upper trunk)", 8, 0, 0, 0],
  ["ANA-femoral-triangle", "Femoral triangle", 7, 0, 0, 0],
  ["ANA-fetal-circulation-remnants", "Fetal circulation remnants", 8, 0, 0, 0],
  ["ANA-hypoglossal-nerve-palsy", "Hypoglossal nerve palsy", 8, 0, 0, 0],
  ["ANA-infrahyoid-muscles", "Infrahyoid muscles", 7, 0, 0, 0],
  ["ANA-inguinal-canal-and-hernia", "Inguinal canal and hernia", 8, 5, 4, 1],
  ["ANA-lateral-medullary-syndrome", "Lateral medullary syndrome", 8, 3, 2, 1],
  ["ANA-layers-of-the-sole", "Layers of the sole", 7, 0, 0, 0],
  [
    "ANA-lower-limb-lymphatic-drainage",
    "Lower limb lymphatic drainage",
    8,
    0,
    0,
    0,
  ],
  ["ANA-mediastinum", "Mediastinum", 8, 0, 0, 0],
  ["ANA-microglia-origin", "Microglia origin", 7, 0, 0, 0],
  ["ANA-pelvic-floor-and-perineum", "Pelvic floor and perineum", 8, 3, 3, 0],
  [
    "ANA-pleura-and-intercostal-space",
    "Pleura and intercostal space",
    8,
    2,
    1,
    1,
  ],
  ["ANA-rectus-sheath", "Rectus sheath", 7, 0, 0, 0],
  ["ANA-recurrent-laryngeal-nerve", "Recurrent laryngeal nerve", 8, 2, 2, 0],
  ["ANA-salivary-glands", "Salivary glands", 8, 0, 0, 0],
  [
    "ANA-thalamus-and-optic-radiation",
    "Thalamus and optic radiation",
    7,
    2,
    1,
    1,
  ],
  [
    "ANA-thumb-snuffbox-and-cmc-joint",
    "Thumb: snuffbox and CMC joint",
    8,
    0,
    0,
    0,
  ],
  ["ANA-urogenital-embryology", "Urogenital embryology", 8, 0, 0, 0],
].map(([conceptId, title, total, answered, correct, wrong]) => ({
  conceptId: conceptId as string,
  title: title as string,
  total: total as number,
  answered: answered as number,
  correct: correct as number,
  wrong: wrong as number,
}));

// Your question reports, one in each state.
export const ISSUES = [
  {
    id: "a1",
    itemId: "6963137e-f208-4d92-84f9-8706a7e4eca1",
    versionId: "86814443-404f-46b3-bcfa-7ec7927e9a13",
    kind: "answer_key",
    status: "in_review" as const,
    note: null,
    createdAt: "2026-12-08T05:00:00Z",
    resolvedAt: null,
    resolutionNote: null,
    fixedVersionId: null,
    reviewerRole: "An anatomy reviewer",
    stemPreview:
      "Following an esophagectomy with inadvertent thoracic duct laceration at the T8 vertebral level…",
    conceptTitle: "Thoracic duct injury level and chylothorax side",
    subject: "Anatomy",
  },
  {
    id: "a2",
    itemId: "f915fdba-6e30-4284-880d-552fe72f8c81",
    versionId: "e78c1c08-6b02-4c2e-af19-af379bc61147",
    kind: "wording",
    status: "fixed" as const,
    note: null,
    createdAt: "2026-11-29T05:00:00Z",
    resolvedAt: "2026-12-03T05:00:00Z",
    resolutionNote: null,
    fixedVersionId: null,
    reviewerRole: "A biochemistry reviewer",
    stemPreview:
      "Which tissues rely on insulin-dependent GLUT4 for glucose uptake…",
    conceptTitle:
      "Insulin-Independent vs Insulin-Dependent Glucose Uptake (GLUT1–GLUT4)",
    subject: "Biochemistry",
  },
];

// The mark sheet once the day-30 recheck is done: the same baseline questions, asked again.
export const PROGRESS_RECHECK: Progress = {
  ...PROGRESS,
  baseline: {
    startedAt: "2026-11-08T04:00:00Z",
    finishedAt: "2026-11-08T04:24:00Z",
    total: 20,
    answered: 20,
    correct: 9,
    bySubject: [],
  },
  recheck: {
    startedAt: "2026-12-08T04:00:00Z",
    finishedAt: "2026-12-08T04:19:00Z",
    total: 20,
    answered: 18,
    correct: 14,
    bySubject: [],
  },
  comparison: {
    matched: 18,
    baselineCorrect: 8,
    recheckCorrect: 14,
    excluded: 2,
    byConfidence: {
      sure: { total: 7, baselineRight: 4, recheckRight: 6 },
      unsure: { total: 6, baselineRight: 2, recheckRight: 5 },
      guess: { total: 5, baselineRight: 2, recheckRight: 3 },
    },
    sureDropped: [],
  },
  recheckOpensOn: null,
  recheckOpensAt: null,
  recheckOpen: false,
};
