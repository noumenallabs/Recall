/**
 * Pure, zero-dependency FSRS-5 spaced-repetition scheduler and
 * subject-level exam-day memory projection engine for Recall.
 */

/** Standard 19 FSRS-5 default parameters (w0..w18). */
export const FSRS_DEFAULT_WEIGHTS = Object.freeze([
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575,
  0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655,
  0.6621,
]);

const DECAY = -0.5;
const FACTOR = 19 / 81;
const MIN_STABILITY = 0.01;
const MIN_DIFFICULTY = 1;
const MAX_DIFFICULTY = 10;

const BUCKET_MODELS = Object.freeze({
  solid: Object.freeze({ stability: 45, elapsedToday: 2 }),
  holding: Object.freeze({ stability: 12, elapsedToday: 4 }),
  slipping: Object.freeze({ stability: 3, elapsedToday: 12 }),
});

/**
 * Clamp a number to [min, max].
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Map Recall's (correct, confidence) attempt tuple to an FSRS-5 rating (1..4).
 *
 * - !correct -> 1 (Again)
 * - correct && confidence === 'guess' -> 2 (Hard)
 * - correct && confidence === 'unsure' -> 3 (Good)
 * - correct && (confidence === 'sure' || confidence === null) -> 4 (Easy)
 *
 * @param {boolean} correct
 * @param {'sure' | 'unsure' | 'guess' | null | undefined} [confidence=null]
 * @returns {1 | 2 | 3 | 4}
 */
export function ratingFromAttempt(correct, confidence = null) {
  if (!correct) return 1;
  if (confidence === "guess") return 2;
  if (confidence === "unsure") return 3;
  if (
    confidence === "sure" ||
    confidence === null ||
    confidence === undefined
  ) {
    return 4;
  }
  return 3;
}

/**
 * FSRS-5 power-law forgetting curve:
 *   R(t, S) = (1 + (19/81) * t / S)^(-0.5)
 *
 * Returns 0 when stability <= 0, 1 when elapsedDays <= 0 (with stability > 0),
 * and clamps output to [0, 1].
 *
 * @param {number} elapsedDays
 * @param {number} stability
 * @returns {number}
 */
export function retrievability(elapsedDays, stability) {
  if (!Number.isFinite(stability) || stability <= 0) return 0;
  if (!Number.isFinite(elapsedDays) || elapsedDays <= 0) return 1;
  const r = Math.pow(1 + (FACTOR * elapsedDays) / stability, DECAY);
  return clamp(r, 0, 1);
}

/**
 * Compute days until retrievability drops to targetRetention, rounded to integer >= 1.
 *
 * @param {number} stability
 * @param {number} [targetRetention=0.9]
 * @returns {number}
 */
export function nextInterval(stability, targetRetention = 0.9) {
  if (!Number.isFinite(stability) || stability <= 0) return 1;
  const retention = clamp(
    Number.isFinite(targetRetention) ? targetRetention : 0.9,
    0.01,
    0.999,
  );
  const rawDays = (stability / FACTOR) * (Math.pow(retention, 1 / DECAY) - 1);
  if (!Number.isFinite(rawDays)) return 1;
  return Math.max(1, Math.round(rawDays));
}

/**
 * Initial difficulty D0(G) in FSRS-5.
 * @param {1 | 2 | 3 | 4} rating
 * @param {readonly number[]} w
 * @returns {number}
 */
function initialDifficulty(rating, w) {
  return clamp(
    w[4] - Math.exp(w[5] * (rating - 1)) + 1,
    MIN_DIFFICULTY,
    MAX_DIFFICULTY,
  );
}

/**
 * Initial stability S0(G) in FSRS-5.
 * @param {1 | 2 | 3 | 4} rating
 * @param {readonly number[]} w
 * @returns {number}
 */
function initialStability(rating, w) {
  return Math.max(MIN_STABILITY, w[rating - 1]);
}

/**
 * Updated difficulty with linear damping and mean reversion toward D0(4).
 * @param {number} difficulty
 * @param {1 | 2 | 3 | 4} rating
 * @param {readonly number[]} w
 * @returns {number}
 */
function nextDifficulty(difficulty, rating, w) {
  const delta = -w[6] * (rating - 3);
  const damped = difficulty + delta * ((10 - difficulty) / 9);
  const d0Easy = initialDifficulty(4, w);
  const reverted = w[7] * d0Easy + (1 - w[7]) * damped;
  return clamp(reverted, MIN_DIFFICULTY, MAX_DIFFICULTY);
}

/**
 * Short-term (same-day) stability update in FSRS-5.
 * @param {number} stability
 * @param {1 | 2 | 3 | 4} rating
 * @param {readonly number[]} w
 * @returns {number}
 */
function shortTermStability(stability, rating, w) {
  return Math.max(
    MIN_STABILITY,
    stability * Math.exp(w[17] * (rating - 3 + w[18])),
  );
}

/**
 * Stability after a successful review (rating 2, 3, or 4).
 * @param {number} difficulty
 * @param {number} stability
 * @param {number} rNow
 * @param {2 | 3 | 4} rating
 * @param {readonly number[]} w
 * @returns {number}
 */
function recallStability(difficulty, stability, rNow, rating, w) {
  const hardPenalty = rating === 2 ? w[15] : 1;
  const easyBonus = rating === 4 ? w[16] : 1;
  const growth =
    Math.exp(w[8]) *
    (11 - difficulty) *
    Math.pow(stability, -w[9]) *
    (Math.exp(w[10] * (1 - rNow)) - 1) *
    hardPenalty *
    easyBonus;
  return Math.max(MIN_STABILITY, stability * (1 + growth));
}

/**
 * Stability after a lapse (rating 1).
 * @param {number} difficulty
 * @param {number} stability
 * @param {number} rNow
 * @param {readonly number[]} w
 * @returns {number}
 */
function forgetStability(difficulty, stability, rNow, w) {
  const postLapse =
    w[11] *
    Math.pow(difficulty, -w[12]) *
    (Math.pow(stability + 1, w[13]) - 1) *
    Math.exp(w[14] * (1 - rNow));
  return Math.max(MIN_STABILITY, Math.min(stability, postLapse));
}

/**
 * Schedule a new or existing card under FSRS-5.
 *
 * @param {{ stability: number; difficulty: number; reps: number; lapses: number } | null | undefined} state
 * @param {1 | 2 | 3 | 4} rating
 * @param {number} [elapsedDays=0]
 * @param {number} [targetRetention=0.9]
 * @param {readonly number[]} [weights=FSRS_DEFAULT_WEIGHTS]
 * @returns {{ stability: number; difficulty: number; reps: number; lapses: number; intervalDays: number; retrievabilityNow: number }}
 */
export function scheduleFsrs(
  state,
  rating,
  elapsedDays = 0,
  targetRetention = 0.9,
  weights = FSRS_DEFAULT_WEIGHTS,
) {
  const r = /** @type {1 | 2 | 3 | 4} */ (clamp(Math.round(rating), 1, 4));
  const w = weights && weights.length >= 19 ? weights : FSRS_DEFAULT_WEIGHTS;
  const elapsed = Number.isFinite(elapsedDays) ? Math.max(0, elapsedDays) : 0;

  if (state === null || state === undefined) {
    const stability = initialStability(r, w);
    const difficulty = initialDifficulty(r, w);
    const intervalDays = r === 1 ? 1 : nextInterval(stability, targetRetention);
    return {
      stability,
      difficulty,
      reps: 1,
      lapses: r === 1 ? 1 : 0,
      intervalDays,
      retrievabilityNow: 1,
    };
  }

  const prevStability = Math.max(MIN_STABILITY, state.stability);
  const prevDifficulty = clamp(
    state.difficulty,
    MIN_DIFFICULTY,
    MAX_DIFFICULTY,
  );
  const retrievabilityNow = retrievability(elapsed, prevStability);
  const difficulty = nextDifficulty(prevDifficulty, r, w);

  let stability;
  if (elapsed === 0) {
    stability = shortTermStability(prevStability, r, w);
  } else if (r === 1) {
    stability = forgetStability(
      prevDifficulty,
      prevStability,
      retrievabilityNow,
      w,
    );
  } else {
    stability = recallStability(
      prevDifficulty,
      prevStability,
      retrievabilityNow,
      r,
      w,
    );
  }

  const intervalDays = r === 1 ? 1 : nextInterval(stability, targetRetention);

  return {
    stability,
    difficulty,
    reps: (state.reps ?? 0) + 1,
    lapses: (state.lapses ?? 0) + (r === 1 ? 1 : 0),
    intervalDays,
    retrievabilityNow,
  };
}

/**
 * Classify a subject's recall percentage into a semantic memory status.
 *
 * @param {number} recallPct
 * @param {number} seenCount
 * @returns {'strong' | 'watch' | 'risk' | 'unstarted'}
 */
export function memoryStatus(recallPct, seenCount) {
  if (seenCount <= 0) return "unstarted";
  if (recallPct >= 75) return "strong";
  if (recallPct >= 45) return "watch";
  return "risk";
}

/**
 * Project per-subject predicted recall today and on exam day from RegisterRow counts.
 *
 * @param {readonly { subject: string; total: number; unseen: number; slipping: number; solid: number; holding: number }[]} rows
 * @param {number} [daysUntilExam=30]
 */
export function projectSubjectMemory(rows, daysUntilExam = 30) {
  const horizon = Number.isFinite(daysUntilExam)
    ? Math.max(0, daysUntilExam)
    : 30;

  const solidToday = retrievability(
    BUCKET_MODELS.solid.elapsedToday,
    BUCKET_MODELS.solid.stability,
  );
  const holdingToday = retrievability(
    BUCKET_MODELS.holding.elapsedToday,
    BUCKET_MODELS.holding.stability,
  );
  const slippingToday = retrievability(
    BUCKET_MODELS.slipping.elapsedToday,
    BUCKET_MODELS.slipping.stability,
  );

  const solidExam = retrievability(
    BUCKET_MODELS.solid.elapsedToday + horizon,
    BUCKET_MODELS.solid.stability,
  );
  const holdingExam = retrievability(
    BUCKET_MODELS.holding.elapsedToday + horizon,
    BUCKET_MODELS.holding.stability,
  );
  const slippingExam = retrievability(
    BUCKET_MODELS.slipping.elapsedToday + horizon,
    BUCKET_MODELS.slipping.stability,
  );

  return rows.map((row) => {
    const solid = Math.max(0, row.solid);
    const holding = Math.max(0, row.holding);
    const slipping = Math.max(0, row.slipping);
    const unseen = Math.max(0, row.unseen);
    const seen = solid + holding + slipping;
    const total = Math.max(0, row.total || seen + unseen);

    if (total === 0 || seen === 0) {
      return {
        subject: row.subject,
        total,
        unseen,
        slipping,
        solid,
        holding,
        recallTodayPct: 0,
        recallExamDayPct: 0,
        dueWithin7Days: 0,
        statusToday: "unstarted",
        status: "unstarted",
      };
    }

    const expectedToday =
      solid * solidToday + holding * holdingToday + slipping * slippingToday;
    const expectedExam =
      solid * solidExam + holding * holdingExam + slipping * slippingExam;

    const recallTodayPct = Math.round((expectedToday / total) * 100);
    const recallExamDayPct = Math.round((expectedExam / total) * 100);

    return {
      subject: row.subject,
      total,
      unseen,
      slipping,
      solid,
      holding,
      recallTodayPct,
      recallExamDayPct,
      dueWithin7Days: slipping,
      statusToday: memoryStatus(recallTodayPct, seen),
      status: memoryStatus(recallExamDayPct, seen),
    };
  });
}
