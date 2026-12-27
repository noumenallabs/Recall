// Canonical registry of student routes for /preview/[screen], /kit, and tests/design-tokens.test.mjs.
// Every app/(student)/**/page.tsx route must have an entry here.
export type PreviewRouteEntry = {
  /** URL slug used in /preview/[screen]. */
  slug: string;
  /** Route pattern matching student page routes (or '/' for student Home). */
  routePattern: string;
  /** Concrete pathname passed to StudentAppBar / BottomNav during preview. */
  pathname: string;
  /** Human-readable screen title shown in /kit. */
  label: string;
  /** Logical section grouping for the /kit preview index. */
  group: "Core tabs" | "Question bank" | "Focus sessions" | "Review & settings";
  /** True when the route hides StudentAppBar and BottomNav (focus mode). */
  focus: boolean;
  /** Optional custom <main> className (defaults to 'student-main'). */
  mainClassName?: string;
};

export const PREVIEW_ROUTES: ReadonlyArray<PreviewRouteEntry> = [
  // Core tabs (including '/' student Home)
  {
    slug: "today",
    routePattern: "/",
    pathname: "/",
    label: "Home (Today)",
    group: "Core tabs",
    focus: false,
  },
  {
    slug: "bank",
    routePattern: "/bank",
    pathname: "/bank",
    label: "Questions",
    group: "Core tabs",
    focus: false,
    mainClassName: "student-main rd-bank-page",
  },
  {
    slug: "log",
    routePattern: "/log",
    pathname: "/log",
    label: "Log a miss",
    group: "Core tabs",
    focus: false,
    mainClassName: "student-main rd-log-page",
  },
  {
    slug: "progress",
    routePattern: "/progress",
    pathname: "/progress",
    label: "Mark sheet",
    group: "Core tabs",
    focus: false,
  },
  {
    slug: "traps",
    routePattern: "/traps",
    pathname: "/traps",
    label: "My tests",
    group: "Core tabs",
    focus: false,
  },

  // Question bank & comparisons
  {
    slug: "bank-subject",
    routePattern: "/bank/[subject]",
    pathname: "/bank/Anatomy",
    label: "Subject bank",
    group: "Question bank",
    focus: false,
    mainClassName: "student-main rd-bank-page",
  },
  {
    slug: "contrast",
    routePattern: "/contrast/[cardId]",
    pathname: "/contrast/fixture-card",
    label: "Look-alike contrast",
    group: "Question bank",
    focus: false,
  },
  {
    slug: "mock",
    routePattern: "/mock",
    pathname: "/mock",
    label: "Timed mock",
    group: "Question bank",
    focus: true,
    mainClassName: "student-main mp-mock-page",
  },
  {
    slug: "mock-review",
    routePattern: "/mock/review/[session]",
    pathname: "/mock/review/00000000-0000-4000-8000-000000000001",
    label: "Mock review",
    group: "Question bank",
    focus: true,
    mainClassName: "student-main mp-mock-page",
  },

  // Focus sessions (all 8 FOCUS_PATHS in BottomNav.tsx)
  {
    slug: "practice",
    routePattern: "/practice",
    pathname: "/practice",
    label: "Daily paper",
    group: "Focus sessions",
    focus: true,
  },
  {
    slug: "diagnostic",
    routePattern: "/diagnostic",
    pathname: "/diagnostic",
    label: "Baseline check",
    group: "Focus sessions",
    focus: true,
  },
  {
    slug: "recheck",
    routePattern: "/recheck",
    pathname: "/recheck",
    label: "Day-30 recheck",
    group: "Focus sessions",
    focus: true,
  },
  {
    slug: "study",
    routePattern: "/study",
    pathname: "/study",
    label: "Study card",
    group: "Focus sessions",
    focus: true,
  },
  {
    slug: "hunt",
    routePattern: "/hunt",
    pathname: "/hunt",
    label: "Trap hunt",
    group: "Focus sessions",
    focus: true,
  },
  {
    slug: "blind",
    routePattern: "/blind",
    pathname: "/blind",
    label: "Sure but wrong",
    group: "Focus sessions",
    focus: true,
  },
  {
    slug: "bank-practice",
    routePattern: "/bank/practice",
    pathname: "/bank/practice",
    label: "Subject practice",
    group: "Focus sessions",
    focus: true,
  },
  {
    slug: "onboarding",
    routePattern: "/onboarding",
    pathname: "/onboarding",
    label: "Onboarding",
    group: "Focus sessions",
    focus: true,
  },

  // Review, receipts & settings
  {
    slug: "receipt",
    routePattern: "/receipt/[gt]",
    pathname: "/receipt/00000000-0000-4000-8000-000000000001",
    label: "GT receipt",
    group: "Review & settings",
    focus: false,
  },
  {
    slug: "trap-concept",
    routePattern: "/traps/[concept]",
    pathname: "/traps/FIX-a",
    label: "Concept clearance",
    group: "Review & settings",
    focus: false,
  },
  {
    slug: "guide",
    routePattern: "/guide",
    pathname: "/guide",
    label: "How Recall works",
    group: "Review & settings",
    focus: false,
  },
  {
    slug: "settings",
    routePattern: "/settings",
    pathname: "/settings",
    label: "Settings",
    group: "Review & settings",
    focus: false,
  },
  {
    slug: "paused",
    routePattern: "/settings/paused",
    pathname: "/settings/paused",
    label: "Paused cards",
    group: "Review & settings",
    focus: false,
  },
  {
    slug: "reports",
    routePattern: "/settings/reports",
    pathname: "/settings/reports",
    label: "Your reports",
    group: "Review & settings",
    focus: false,
    mainClassName: "student-main rd-settings-page",
  },
  {
    slug: "support",
    routePattern: "/support",
    pathname: "/support",
    label: "Help and Support",
    group: "Review & settings",
    focus: false,
    mainClassName: "student-main support-page",
  },
];

export const PREVIEW_ROUTE_BY_SLUG: ReadonlyMap<string, PreviewRouteEntry> =
  new Map(PREVIEW_ROUTES.map((entry) => [entry.slug, entry]));
