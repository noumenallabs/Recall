const MS_PER_DAY = 86_400_000;
const DEFAULT_MINUTES_PER_QUESTION = 1.5;
const DEFAULT_BUFFER_DAYS = 7;
const MIN_DAILY_QUESTION_BUDGET = 5;
const NORMAL_REVIEW_CAP_RATIO = 0.6;
const MAX_PRIORITY_SUBJECTS = 5;

/**
 * Parse a YYYY-MM-DD string (or Date/ISO string) to a UTC midnight timestamp.
 * @param {string | Date} value
 * @returns {number | null}
 */
function parseUtcDayMs(value) {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return Date.UTC(
      value.getUTCFullYear(),
      value.getUTCMonth(),
      value.getUTCDate(),
    );
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const ms = Date.UTC(year, month - 1, day);
    const check = new Date(ms);
    if (
      check.getUTCFullYear() === year &&
      check.getUTCMonth() === month - 1 &&
      check.getUTCDate() === day
    ) {
      return ms;
    }
    return null;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return Date.UTC(
    parsed.getUTCFullYear(),
    parsed.getUTCMonth(),
    parsed.getUTCDate(),
  );
}

/**
 * Format a UTC midnight timestamp as YYYY-MM-DD.
 * @param {number} utcMs
 * @returns {string}
 */
function formatUtcDayIso(utcMs) {
  const d = new Date(utcMs);
  const year = String(d.getUTCFullYear()).padStart(4, "0");
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Add calendar days to an ISO date string (YYYY-MM-DD) safely in UTC.
 * @param {string} isoDate
 * @param {number} days
 * @returns {string}
 */
export function addDaysIso(isoDate, days) {
  const baseMs = parseUtcDayMs(isoDate);
  const fallbackMs = parseUtcDayMs(new Date());
  const startMs = baseMs ?? fallbackMs ?? 0;
  const offset = Math.trunc(Number(days) || 0);
  return formatUtcDayIso(startMs + offset * MS_PER_DAY);
}

/**
 * Coerce a non-negative integer count.
 * @param {unknown} value
 * @returns {number}
 */
function toNonNegativeInt(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}

/**
 * Format a concise priority reason string for a subject.
 * @param {{ slipping: number, unseen: number, holding: number }} row
 * @returns {string}
 */
function formatSubjectReason(row) {
  if (row.slipping > 0 && row.unseen > 0) {
    return `${row.slipping} due soon, ${row.unseen} unseen`;
  }
  if (row.slipping > 0) {
    return `${row.slipping} due soon`;
  }
  if (row.unseen > 0) {
    return `${row.unseen} unseen`;
  }
  if (row.holding > 0) {
    return `${row.holding} holding`;
  }
  return "all seen — light refresh";
}

/**
 * Distribute an integer total proportionally across weighted items using
 * largest-remainder allocation so shares sum cleanly to total.
 * @param {number[]} weights
 * @param {number} total
 * @returns {number[]}
 */
function allocateShares(weights, total) {
  if (weights.length === 0 || total <= 0) {
    return weights.map(() => 0);
  }
  const weightSum = weights.reduce((acc, w) => acc + w, 0);
  if (weightSum <= 0) {
    const base = Math.floor(total / weights.length);
    const rem = total - base * weights.length;
    return weights.map((_, idx) => base + (idx < rem ? 1 : 0));
  }

  const raw = weights.map((w, idx) => {
    const exact = (w / weightSum) * total;
    const floor = Math.floor(exact);
    return { idx, floor, remainder: exact - floor };
  });

  let allocated = raw.reduce((acc, item) => acc + item.floor, 0);
  const byRemainder = [...raw].sort(
    (a, b) => b.remainder - a.remainder || a.idx - b.idx,
  );

  const shares = raw.map((item) => item.floor);
  let cursor = 0;
  while (allocated < total && cursor < byRemainder.length) {
    shares[byRemainder[cursor].idx] += 1;
    allocated += 1;
    cursor += 1;
  }

  return shares;
}

/**
 * Build a calm, adaptive back-planned countdown study plan.
 * @param {{
 *   examDate: string,
 *   today: string,
 *   dailyMinutes: number,
 *   register: Array<{
 *     subject: string,
 *     total: number,
 *     unseen: number,
 *     slipping: number,
 *     solid: number,
 *     holding: number
 *   }>,
 *   minutesPerQuestion?: number,
 *   bufferDays?: number,
 *   missedDays?: number,
 *   dueNow?: number | null,
 *   dailyNewCap?: number | null,
 *   dailyReviewCap?: number | null
 * }} input
 */
export function buildCountdownPlan({
  examDate,
  today,
  dailyMinutes,
  register = [],
  minutesPerQuestion = DEFAULT_MINUTES_PER_QUESTION,
  bufferDays = DEFAULT_BUFFER_DAYS,
  missedDays = 0,
  dueNow = null,
  dailyNewCap = null,
  dailyReviewCap = null,
}) {
  const safeMinutesPerQuestion =
    Number.isFinite(Number(minutesPerQuestion)) &&
    Number(minutesPerQuestion) > 0
      ? Number(minutesPerQuestion)
      : DEFAULT_MINUTES_PER_QUESTION;

  const safeBufferDays = toNonNegativeInt(bufferDays);
  const safeMissedDays = toNonNegativeInt(missedDays);
  const safeDailyMinutes =
    Number.isFinite(Number(dailyMinutes)) && Number(dailyMinutes) > 0
      ? Math.round(Number(dailyMinutes))
      : 0;
  const safeNewCap =
    dailyNewCap !== null &&
    dailyNewCap !== undefined &&
    Number.isFinite(Number(dailyNewCap))
      ? Math.min(200, Math.max(0, Math.floor(Number(dailyNewCap))))
      : null;
  const safeReviewCap =
    dailyReviewCap !== null &&
    dailyReviewCap !== undefined &&
    Number.isFinite(Number(dailyReviewCap))
      ? Math.min(500, Math.max(1, Math.floor(Number(dailyReviewCap))))
      : null;
  const hasCustomCaps = safeNewCap !== null || safeReviewCap !== null;

  const todayMs = parseUtcDayMs(today) ?? parseUtcDayMs(new Date()) ?? 0;
  const examMs = parseUtcDayMs(examDate) ?? todayMs;

  const rawDaysLeft = Math.round((examMs - todayMs) / MS_PER_DAY);
  const daysLeft = Math.max(0, rawDaysLeft);
  const inBufferWindow = daysLeft <= safeBufferDays;

  const baseStudyDays =
    daysLeft > safeBufferDays
      ? Math.max(1, daysLeft - safeBufferDays)
      : Math.max(1, daysLeft);
  const effectiveStudyDays = Math.max(1, baseStudyDays - safeMissedDays);

  const dailyQuestionBudget = Math.max(
    MIN_DAILY_QUESTION_BUDGET,
    Math.floor(safeDailyMinutes / safeMinutesPerQuestion),
  );

  const normalizedRegister = Array.isArray(register)
    ? register.map((row) => {
        const unseen = toNonNegativeInt(row?.unseen);
        const slipping = toNonNegativeInt(row?.slipping);
        const holding = toNonNegativeInt(row?.holding);
        const solid = toNonNegativeInt(row?.solid);
        const rawTotal = toNonNegativeInt(row?.total);
        const total =
          rawTotal > 0 ? rawTotal : unseen + slipping + holding + solid;
        return {
          subject: String(row?.subject ?? "General"),
          total,
          unseen,
          slipping,
          holding,
          solid,
        };
      })
    : [];

  let totalUnseen = 0;
  let totalSlipping = 0;
  let totalHolding = 0;
  let totalSolid = 0;
  let totalBank = 0;

  for (const row of normalizedRegister) {
    totalUnseen += row.unseen;
    totalSlipping += row.slipping;
    totalHolding += row.holding;
    totalSolid += row.solid;
    totalBank += row.total;
  }

  // Reviews for today are the questions actually due today when the server says so; "slipping"
  // (due within 7 days) is a week's workload, not today's.
  const reviewsToday =
    Number.isFinite(Number(dueNow)) && dueNow !== null
      ? toNonNegativeInt(dueNow)
      : totalSlipping;
  const isMaintenanceMode = totalUnseen === 0;
  const reviewCap =
    safeReviewCap !== null
      ? safeReviewCap
      : inBufferWindow || isMaintenanceMode
        ? dailyQuestionBudget
        : Math.floor(dailyQuestionBudget * NORMAL_REVIEW_CAP_RATIO);

  let dailyReviewTarget = 0;
  if (isMaintenanceMode) {
    const maintenanceNeed =
      reviewsToday + Math.ceil(totalHolding / effectiveStudyDays);
    const fallbackSolidRefresh =
      maintenanceNeed === 0 && totalSolid > 0
        ? Math.ceil(totalSolid / effectiveStudyDays)
        : 0;
    const maintenanceCap =
      safeReviewCap !== null ? safeReviewCap : dailyQuestionBudget;
    dailyReviewTarget = Math.min(
      maintenanceCap,
      maintenanceNeed > 0 ? maintenanceNeed : fallbackSolidRefresh,
    );
  } else {
    dailyReviewTarget = Math.min(reviewsToday, reviewCap);
  }

  const remainingBudget = Math.max(0, dailyQuestionBudget - dailyReviewTarget);
  const requiredDailyNew =
    totalUnseen > 0 ? Math.ceil(totalUnseen / effectiveStudyDays) : 0;
  const dailyNewTarget =
    safeNewCap !== null
      ? safeReviewCap !== null
        ? Math.min(requiredDailyNew, safeNewCap)
        : Math.min(requiredDailyNew, remainingBudget, safeNewCap)
      : Math.min(requiredDailyNew, remainingBudget);
  const dailyTotalTarget = dailyReviewTarget + dailyNewTarget;

  let onTrack = true;
  let neededMinutesPerDay = null;

  if (isMaintenanceMode) {
    const requiredSlippingPerDay = Math.ceil(
      totalSlipping / effectiveStudyDays,
    );
    if (dailyQuestionBudget < requiredSlippingPerDay) {
      onTrack = false;
      neededMinutesPerDay = Math.ceil(
        requiredSlippingPerDay * safeMinutesPerQuestion,
      );
    }
  } else if (requiredDailyNew > remainingBudget) {
    onTrack = false;
    const minBudgetForNew = inBufferWindow
      ? requiredDailyNew + totalSlipping
      : Math.min(
          requiredDailyNew + totalSlipping,
          Math.ceil(requiredDailyNew / (1 - NORMAL_REVIEW_CAP_RATIO)),
        );
    neededMinutesPerDay = Math.ceil(minBudgetForNew * safeMinutesPerQuestion);
  }

  const scoredSubjects = normalizedRegister
    .map((row) => ({
      ...row,
      score: row.slipping * 2 + row.unseen,
    }))
    .filter((row) => row.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.slipping - a.slipping ||
        b.unseen - a.unseen ||
        a.subject.localeCompare(b.subject),
    )
    .slice(0, MAX_PRIORITY_SUBJECTS);

  const fallbackMaintenanceSubjects =
    scoredSubjects.length === 0 && isMaintenanceMode && dailyTotalTarget > 0
      ? normalizedRegister
          .filter((row) => row.holding > 0 || row.solid > 0)
          .sort(
            (a, b) =>
              b.holding - a.holding ||
              b.solid - a.solid ||
              a.subject.localeCompare(b.subject),
          )
          .slice(0, MAX_PRIORITY_SUBJECTS)
          .map((row) => ({ ...row, score: 0 }))
      : [];

  const selectedSubjects =
    scoredSubjects.length > 0 ? scoredSubjects : fallbackMaintenanceSubjects;

  const subjectWeights = selectedSubjects.map((row) =>
    row.score > 0 ? row.score : row.holding > 0 ? row.holding : row.solid,
  );
  const shares = allocateShares(subjectWeights, dailyTotalTarget);

  const prioritySubjects = selectedSubjects.map((row, idx) => ({
    subject: row.subject,
    score: row.score,
    slipping: row.slipping,
    unseen: row.unseen,
    dailyShare: shares[idx] ?? 0,
    reason: formatSubjectReason(row),
  }));

  let replanNote = null;
  if (safeMissedDays > 0) {
    const dayWord = safeMissedDays === 1 ? "day" : "days";
    const studyDayWord = effectiveStudyDays === 1 ? "study day" : "study days";
    if (onTrack) {
      replanNote = `Pacing adjusted smoothly for ${safeMissedDays} off ${dayWord} across your remaining ${effectiveStudyDays} ${studyDayWord} — ${dailyTotalTarget} questions/day keeps everything steady within your current routine.`;
    } else {
      replanNote = `Pacing adjusted smoothly for ${safeMissedDays} off ${dayWord} across your remaining ${effectiveStudyDays} ${studyDayWord}. Staying steady at ${dailyTotalTarget} questions/day still builds coverage, or ${neededMinutesPerDay} min/day fits every unseen question.`;
    }
  }

  return {
    examDate: formatUtcDayIso(examMs),
    today: formatUtcDayIso(todayMs),
    dailyMinutes: safeDailyMinutes,
    minutesPerQuestion: safeMinutesPerQuestion,
    bufferDays: safeBufferDays,
    missedDays: safeMissedDays,
    daysLeft,
    effectiveStudyDays,
    dailyQuestionBudget,
    dailyNewCap: safeNewCap,
    dailyReviewCap: safeReviewCap,
    hasCustomCaps,
    totalUnseen,
    totalSlipping,
    totalHolding,
    totalSolid,
    totalBank,
    dailyReviewTarget,
    dailyNewTarget,
    dailyTotalTarget,
    onTrack,
    neededMinutesPerDay,
    inBufferWindow,
    isMaintenanceMode,
    prioritySubjects,
    replanNote,
  };
}

/**
 * Count consecutive missed days strictly before `today` since the learner's most recent
 * prior active day (capped at 14). Returns 0 if there is no prior activity or if active yesterday.
 * @param {Array<{ day: string, answered: number }> | null | undefined} activityDays
 * @param {string} today
 * @returns {number}
 */
export function computeMissedDays(activityDays, today) {
  if (!Array.isArray(activityDays) || activityDays.length === 0) return 0;
  const todayMs = parseUtcDayMs(today);
  if (todayMs === null) return 0;

  let lastActiveMs = null;
  for (const row of activityDays) {
    if (!row || !(Number(row.answered) > 0)) continue;
    const dayMs = parseUtcDayMs(row.day);
    if (dayMs === null || dayMs >= todayMs) continue;
    if (lastActiveMs === null || dayMs > lastActiveMs) {
      lastActiveMs = dayMs;
    }
  }

  if (lastActiveMs === null) return 0;
  const gapDays = Math.round((todayMs - lastActiveMs) / MS_PER_DAY) - 1;
  if (!Number.isFinite(gapDays) || gapDays <= 0) return 0;
  return Math.min(gapDays, 14);
}

/**
 * Re-plan calmly after one or more missed days without backlog guilt.
 * @param {Parameters<typeof buildCountdownPlan>[0]} planInput
 * @param {number} [missedDays=1]
 */
export function replanAfterMissedDays(planInput, missedDays = 1) {
  const added = toNonNegativeInt(missedDays);
  const previous = toNonNegativeInt(planInput?.missedDays);
  return buildCountdownPlan({
    ...planInput,
    missedDays: previous + added,
  });
}
