import { MOCK_PROFILES } from "./mock-exam.mjs";

export type ExamKey = "neetpg" | "inicet";
export type TipId = "traps" | "progress" | "log";

export interface FirstWeekProgress {
  baselineDone: boolean;
  dailyDone: boolean;
  blindSpotRedone: boolean;
  gtLogged: boolean;
}

export interface OnboardingState {
  exam: ExamKey;
  targetSitting: string | null;
  dailyMinutes?: number;
  step: 1 | 2;
  version: number;
  startedAt: string | null;
  completedAt: string | null;
  skippedAt: string | null;
  seenTips: TipId[];
  tipsMuted: boolean;
  firstWeekDismissedAt: string | null;
  hasActivity: boolean;
  firstWeek: FirstWeekProgress;
}

export interface ExamMeta {
  label: string;
  marksLine: string;
  sections: number;
  questionsPerSection: number;
  totalQuestions: number;
  sectionDurationMinutes: number;
  profileId: "neet-pg" | "ini-cet";
}

/** @deprecated Use `ExamDateField` and `sittingDateBounds` for exact YYYY-MM-DD exam date inputs. */
export interface SittingMonthOption {
  value: string;
  label: string;
}

const ALLOWED_STUDENT_ROUTES = [
  "/",
  "/diagnostic",
  "/log",
  "/practice",
  "/bank",
  "/mock",
  "/traps",
  "/hunt",
  "/progress",
  "/recheck",
  "/blind",
  "/study",
  "/settings",
  "/guide",
] as const;

const ALLOWED_BASE_SET = new Set<string>([
  ...ALLOWED_STUDENT_ROUTES,
  "/receipt",
]);

export const REVIEW_INTERVALS = {
  wrongOrGuess: [1],
  sure: [3, 8, 20, 50],
  unsure: [2, 3, 5, 8],
} as const;

export function onboardingEnabled(): boolean {
  return (
    typeof process !== "undefined" && process.env?.RECALL_ONBOARDING === "1"
  );
}

export function sanitizeNextPath(
  raw: string | null | undefined,
  fallback = "/",
): string {
  if (typeof raw !== "string") return fallback;

  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  if (
    /[\u0000-\u001f\u007f]/.test(trimmed) ||
    trimmed.includes("\\") ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//")
  ) {
    return fallback;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed, "https://recall.local");
  } catch {
    return fallback;
  }

  if (parsed.origin !== "https://recall.local") {
    return fallback;
  }

  const pathname = parsed.pathname;
  if (!pathname.startsWith("/") || pathname.startsWith("//")) {
    return fallback;
  }

  const baseRoute = pathname === "/" ? "/" : `/${pathname.split("/")[1] ?? ""}`;

  if (!ALLOWED_BASE_SET.has(baseRoute)) {
    return fallback;
  }

  return `${pathname}${parsed.search}`;
}

function formatMarkValue(value: number): string {
  const abs = Math.abs(value);
  if (Math.abs(abs - 1 / 3) < 0.01) {
    return "⅓";
  }
  if (Number.isInteger(abs)) {
    return String(abs);
  }
  return String(Number(abs.toFixed(2)));
}

export function examMeta(exam: ExamKey): ExamMeta {
  const profileId = exam === "neetpg" ? "neet-pg" : "ini-cet";
  const profile = MOCK_PROFILES[profileId];

  const marksLine = `+${formatMarkValue(profile.marksCorrect)} right / \u2212${formatMarkValue(profile.marksWrong)} wrong`;

  return {
    label: profile.label,
    marksLine,
    sections: profile.sectionCount,
    questionsPerSection: profile.questionsPerSection,
    totalQuestions: profile.totalQuestions,
    sectionDurationMinutes: profile.sectionDurationMinutes,
    profileId,
  };
}

const MONTH_LABEL_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const SITTING_DATE_RANGE_ERROR =
  "Pick a date from this month to two years ahead.";

function resolveAnchorDate(anchor?: Date | string): Date {
  if (anchor instanceof Date) return anchor;
  if (typeof anchor === "string" && ISO_DATE_RE.test(anchor)) {
    return new Date(`${anchor}T00:00:00Z`);
  }
  return new Date();
}

function formatUtcIsoDate(date: Date): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/** Shared min/max YYYY-MM-DD bounds matching `isValidSittingDate` (1st of current month through 2 years ahead). */
export function sittingDateBounds(anchor?: Date | string): {
  min: string;
  max: string;
} {
  const now = resolveAnchorDate(anchor);
  const minDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
  );
  const maxDate = new Date(
    Date.UTC(now.getUTCFullYear() + 2, now.getUTCMonth(), 1),
  );
  return {
    min: formatUtcIsoDate(minDate),
    max: formatUtcIsoDate(maxDate),
  };
}

/** @deprecated Use `ExamDateField` and `sittingDateBounds` for exact YYYY-MM-DD student exam date inputs. */
export function sittingMonthOptions(
  now: Date = new Date(),
): SittingMonthOption[] {
  const startYear = now.getUTCFullYear();
  const startMonth = now.getUTCMonth();
  const options: SittingMonthOption[] = [];

  for (let offset = 0; offset <= 24; offset += 1) {
    const d = new Date(Date.UTC(startYear, startMonth + offset, 1));
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    options.push({
      value: `${yyyy}-${mm}-01`,
      label: MONTH_LABEL_FORMATTER.format(d),
    });
  }

  return options;
}

export function isValidSittingDate(
  iso: string,
  now: Date | string = new Date(),
): boolean {
  if (!ISO_DATE_RE.test(iso)) return false;
  const [yStr, mStr, dStr] = iso.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (
    parsed.getUTCFullYear() !== y ||
    parsed.getUTCMonth() !== m - 1 ||
    parsed.getUTCDate() !== d
  ) {
    return false;
  }

  const anchor = resolveAnchorDate(now);
  const minDate = new Date(
    Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1),
  );
  const maxDate = new Date(
    Date.UTC(anchor.getUTCFullYear() + 2, anchor.getUTCMonth(), 1),
  );
  return (
    parsed.getTime() >= minDate.getTime() &&
    parsed.getTime() <= maxDate.getTime()
  );
}

/** Whole UTC calendar days from `anchor` (default today) to an exact YYYY-MM-DD exam date. */
export function daysUntilSittingDate(
  iso: string | null | undefined,
  anchor?: Date | string,
): number | null {
  if (!iso || !ISO_DATE_RE.test(iso)) return null;
  const [yStr, mStr, dStr] = iso.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const target = new Date(Date.UTC(y, m - 1, d));
  if (
    target.getUTCFullYear() !== y ||
    target.getUTCMonth() !== m - 1 ||
    target.getUTCDate() !== d
  ) {
    return null;
  }
  const now = resolveAnchorDate(anchor);
  const todayUtc = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  return Math.round((target.getTime() - todayUtc) / 86_400_000);
}

/** Short human-readable countdown summary for an exam date (or `'Not set'`). */
export function formatExamDateCountdown(
  iso: string | null | undefined,
  anchor?: Date | string,
): string {
  const days = daysUntilSittingDate(iso, anchor);
  if (days === null) return "Not set";
  if (days > 1) return `${days.toLocaleString("en-IN")} days left`;
  if (days === 1) return "1 day left";
  if (days === 0) return "Exam day";
  return "Date passed";
}

/** Most questions a day the planner sets for this much study time (same rule as traps.adaptive_plan_core). */
export function dailyQuestionBudget(dailyMinutes: number): number {
  return Math.max(5, Math.min(100, Math.floor(dailyMinutes / 1.5)));
}
