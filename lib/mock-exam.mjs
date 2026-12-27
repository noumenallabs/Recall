/**
 * Timed mock exam profile metadata for NEET-PG and INI-CET simulations.
 */

export const MOCK_PROFILES = Object.freeze({
  "neet-pg": Object.freeze({
    id: "neet-pg",
    label: "NEET-PG",
    shortLabel: "NEET-PG (5×36, +4/-1)",
    sectionCount: 5,
    questionsPerSection: 36,
    totalQuestions: 180,
    sectionDurationMinutes: 42,
    sectionDurationMs: 42 * 60 * 1000,
    marksCorrect: 4,
    marksWrong: -1,
    marksUnanswered: 0,
    canReopenClosedSection: false,
  }),
  "ini-cet": Object.freeze({
    id: "ini-cet",
    label: "INI-CET",
    shortLabel: "INI-CET (4×50, +1/-⅓)",
    sectionCount: 4,
    questionsPerSection: 50,
    totalQuestions: 200,
    sectionDurationMinutes: 45,
    sectionDurationMs: 45 * 60 * 1000,
    marksCorrect: 1,
    marksWrong: -1 / 3,
    marksUnanswered: 0,
    canReopenClosedSection: false,
  }),
});
