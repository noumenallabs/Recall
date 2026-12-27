import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addDaysIso,
  buildCountdownPlan,
  computeMissedDays,
  formatRestDaysSummary,
  normalizeWeeklySchedule,
  replanAfterMissedDays,
  WEEKLY_PRESET_LIGHT_WEEKDAYS,
} from "../lib/countdown-planner.mjs";

const SAMPLE_REGISTER = [
  {
    subject: "Anatomy",
    total: 200,
    unseen: 84,
    slipping: 12,
    solid: 64,
    holding: 40,
  },
  {
    subject: "Physiology",
    total: 180,
    unseen: 60,
    slipping: 8,
    solid: 72,
    holding: 40,
  },
  {
    subject: "Pathology",
    total: 220,
    unseen: 120,
    slipping: 15,
    solid: 50,
    holding: 35,
  },
  {
    subject: "Pharmacology",
    total: 160,
    unseen: 50,
    slipping: 6,
    solid: 70,
    holding: 34,
  },
  {
    subject: "Biochemistry",
    total: 140,
    unseen: 40,
    slipping: 3,
    solid: 77,
    holding: 20,
  },
  {
    subject: "Microbiology",
    total: 100,
    unseen: 20,
    slipping: 1,
    solid: 69,
    holding: 10,
  },
];

describe("countdown-planner", () => {
  it("builds a normal 90-day back-plan with 60% review cap and ranked priority subjects", () => {
    const today = "2027-03-01";
    const examDate = addDaysIso(today, 90);
    const plan = buildCountdownPlan({
      examDate,
      today,
      dailyMinutes: 60,
      register: SAMPLE_REGISTER,
    });

    assert.equal(plan.daysLeft, 90);
    assert.equal(plan.effectiveStudyDays, 83);
    assert.equal(plan.dailyQuestionBudget, 40);
    assert.equal(plan.totalUnseen, 374);
    assert.equal(plan.totalSlipping, 45);
    assert.equal(plan.totalHolding, 179);
    assert.equal(plan.totalSolid, 402);
    assert.equal(plan.totalBank, 1000);

    // Slipping (45) exceeds 60% of 40 (24), so review is capped at 24 to keep new coverage moving.
    assert.equal(plan.dailyReviewTarget, 24);
    // Required new = ceil(374 / 83) = 5, which fits inside remaining budget (16).
    assert.equal(plan.dailyNewTarget, 5);
    assert.equal(plan.dailyTotalTarget, 29);
    assert.equal(plan.onTrack, true);
    assert.equal(plan.neededMinutesPerDay, null);
    assert.equal(plan.replanNote, null);

    // Top 5 subjects ranked by (slipping * 2 + unseen) descending.
    assert.equal(plan.prioritySubjects.length, 5);
    assert.deepEqual(
      plan.prioritySubjects.map((s) => s.subject),
      ["Pathology", "Anatomy", "Physiology", "Pharmacology", "Biochemistry"],
    );
    assert.equal(plan.prioritySubjects[1].reason, "12 due soon, 84 unseen");
    const shareSum = plan.prioritySubjects.reduce(
      (sum, s) => sum + s.dailyShare,
      0,
    );
    assert.equal(shareSum, plan.dailyTotalTarget);
  });

  it("flags tight budgets with onTrack: false and computes achievable neededMinutesPerDay", () => {
    const today = "2027-03-01";
    const examDate = addDaysIso(today, 20);
    const heavyRegister = [
      {
        subject: "Medicine",
        total: 800,
        unseen: 600,
        slipping: 30,
        solid: 100,
        holding: 70,
      },
      {
        subject: "Surgery",
        total: 500,
        unseen: 350,
        slipping: 20,
        solid: 80,
        holding: 50,
      },
    ];

    const plan = buildCountdownPlan({
      examDate,
      today,
      dailyMinutes: 30,
      register: heavyRegister,
    });

    assert.equal(plan.daysLeft, 20);
    assert.equal(plan.effectiveStudyDays, 13);
    assert.equal(plan.dailyQuestionBudget, 20);
    assert.equal(plan.dailyReviewTarget, 12);
    assert.equal(plan.dailyNewTarget, 8);
    assert.equal(plan.onTrack, false);
    assert.ok(
      plan.neededMinutesPerDay !== null && plan.neededMinutesPerDay > 30,
    );

    // Plugging neededMinutesPerDay back in must bring the plan on track.
    const adjusted = buildCountdownPlan({
      examDate,
      today,
      dailyMinutes: plan.neededMinutesPerDay,
      register: heavyRegister,
    });
    assert.equal(adjusted.onTrack, true);
    assert.equal(adjusted.neededMinutesPerDay, null);
  });

  it("re-plans calmly after missed days without guilt-shaming", () => {
    const input = {
      examDate: "2027-06-01",
      today: "2027-03-03",
      dailyMinutes: 60,
      register: SAMPLE_REGISTER,
    };

    const baseline = buildCountdownPlan(input);
    const replanned = replanAfterMissedDays(input, 3);

    assert.equal(replanned.daysLeft, baseline.daysLeft);
    assert.equal(replanned.missedDays, 3);
    assert.equal(replanned.effectiveStudyDays, baseline.effectiveStudyDays - 3);
    assert.equal(replanned.onTrack, true);
    assert.ok(
      typeof replanned.replanNote === "string" &&
        replanned.replanNote.length > 0,
    );
    assert.doesNotMatch(
      replanned.replanNote,
      /fail|behind|guilt|penalty|shame|broken/i,
    );

    // Accumulating another missed day works smoothly.
    const replannedAgain = replanAfterMissedDays(
      { ...input, missedDays: replanned.missedDays },
      2,
    );
    assert.equal(replannedAgain.missedDays, 5);
    assert.equal(
      replannedAgain.effectiveStudyDays,
      baseline.effectiveStudyDays - 5,
    );
  });

  it("handles exam-today and past exam dates safely by lifting the review cap", () => {
    const register = [
      {
        subject: "Anatomy",
        total: 100,
        unseen: 10,
        slipping: 50,
        solid: 20,
        holding: 20,
      },
    ];

    const examToday = buildCountdownPlan({
      examDate: "2027-06-01",
      today: "2027-06-01",
      dailyMinutes: 60,
      register,
    });
    assert.equal(examToday.daysLeft, 0);
    assert.equal(examToday.effectiveStudyDays, 1);
    assert.equal(examToday.inBufferWindow, true);
    assert.equal(examToday.dailyReviewTarget, 40);

    const examPast = buildCountdownPlan({
      examDate: "2027-05-20",
      today: "2027-06-01",
      dailyMinutes: 60,
      register,
    });
    assert.equal(examPast.daysLeft, 0);
    assert.equal(examPast.effectiveStudyDays, 1);
    assert.equal(examPast.inBufferWindow, true);
  });

  it("enters maintenance mode when all questions have been seen", () => {
    const seenRegister = [
      {
        subject: "Anatomy",
        total: 100,
        unseen: 0,
        slipping: 8,
        solid: 70,
        holding: 22,
      },
      {
        subject: "Physiology",
        total: 100,
        unseen: 0,
        slipping: 0,
        solid: 80,
        holding: 20,
      },
    ];

    const plan = buildCountdownPlan({
      examDate: "2027-06-01",
      today: "2027-05-01",
      dailyMinutes: 60,
      register: seenRegister,
    });

    assert.equal(plan.isMaintenanceMode, true);
    assert.equal(plan.dailyNewTarget, 0);
    assert.ok(plan.dailyReviewTarget >= 8);
    assert.equal(plan.onTrack, true);
    assert.equal(plan.prioritySubjects[0].subject, "Anatomy");
  });
  it("plans today's reviews from what is due today, not the 7-day count (UX audit P:all20Right)", () => {
    const today = "2027-03-01";
    const plan = buildCountdownPlan({
      examDate: addDaysIso(today, 90),
      today,
      dailyMinutes: 60,
      register: SAMPLE_REGISTER,
      dueNow: 0,
    });
    assert.equal(plan.totalSlipping, 45);
    assert.equal(plan.dailyReviewTarget, 0);
    const some = buildCountdownPlan({
      examDate: addDaysIso(today, 90),
      today,
      dailyMinutes: 60,
      register: SAMPLE_REGISTER,
      dueNow: 7,
    });
    assert.equal(some.dailyReviewTarget, 7);
  });

  it("counts only scheduled study days before the buffer and handles rest days cleanly", () => {
    // 2027-03-01 is a Monday; exam 28 days later -> 21 calendar days before 7-day buffer (3 full weeks)
    const monday = "2027-03-01";
    const examDate = addDaysIso(monday, 28);
    // Rest on Wed (index 2) and Sun (index 6): 5 study days/week => 15 effective study days in 21 days
    const schedule = [60, 60, 0, 60, 60, 90, 0];

    const monPlan = buildCountdownPlan({
      examDate,
      today: monday,
      dailyMinutes: 60,
      weeklySchedule: schedule,
      register: SAMPLE_REGISTER,
    });
    assert.equal(monPlan.isRestDay, false);
    assert.equal(monPlan.todayMinutes, 60);
    assert.equal(monPlan.effectiveStudyDays, 15);
    assert.equal(monPlan.restDaysRemaining, 6);
    assert.equal(monPlan.weeklyMinutesCapacity, 330);
    assert.equal(monPlan.weeklyQuestionCapacity, 40 * 4 + 60); // 220 q/week

    // On Wednesday (scheduled rest day): zero mandatory targets, nextStudyDay is Thursday
    const wednesday = "2027-03-03";
    const wedPlan = buildCountdownPlan({
      examDate,
      today: wednesday,
      dailyMinutes: 60,
      weeklySchedule: schedule,
      register: SAMPLE_REGISTER,
    });
    assert.equal(wedPlan.isRestDay, true);
    assert.equal(wedPlan.todayMinutes, 0);
    assert.equal(wedPlan.dailyTotalTarget, 0);
    assert.equal(wedPlan.dailyReviewTarget, 0);
    assert.equal(wedPlan.dailyNewTarget, 0);
    assert.deepEqual(wedPlan.nextStudyDay, {
      weekdayIndex: 3,
      label: "Thu",
      minutes: 60,
      questionBudget: 40,
    });
  });

  it("uses total weekly capacity across light weekdays + heavy weekends to determine onTrack", () => {
    const monday = "2027-03-01";
    const examDate = addDaysIso(monday, 35); // 28 days before buffer = 4 full weeks
    const register = [
      {
        subject: "Anatomy",
        total: 600,
        unseen: 500,
        slipping: 0,
        solid: 100,
        holding: 0,
      },
    ];
    // Light weekdays (45*5 + 120*2 = 465 min/wk -> 30*5 + 80*2 = 310 q/wk -> 1240 in 4 wks) -> onTrack
    const plan = buildCountdownPlan({
      examDate,
      today: monday,
      dailyMinutes: 45,
      weeklySchedule: WEEKLY_PRESET_LIGHT_WEEKDAYS,
      register,
    });
    assert.equal(plan.todayMinutes, 45);
    assert.equal(plan.weeklyMinutesCapacity, 465);
    assert.equal(plan.weeklyQuestionCapacity, 310);
    assert.equal(plan.onTrack, true);
  });

  it("ignores scheduled rest days in computeMissedDays and formats rest-day summaries", () => {
    // 2027-03-08 is Monday. Student last studied Friday 2027-03-05.
    // Saturday (5) and Sunday (6) are scheduled rest days -> 0 missed study days.
    const weekendRest = [60, 60, 60, 60, 60, 0, 0];
    assert.equal(
      computeMissedDays(
        [{ day: "2027-03-05", answered: 12 }],
        "2027-03-08",
        weekendRest,
      ),
      0,
    );

    // Without rest days, Sat & Sun count as 2 missed days
    assert.equal(
      computeMissedDays(
        [{ day: "2027-03-05", answered: 12 }],
        "2027-03-08",
        null,
      ),
      2,
    );

    // If student also missed Friday (last studied Thu 2027-03-04), only Friday counts as 1 missed day
    assert.equal(
      computeMissedDays(
        [{ day: "2027-03-04", answered: 12 }],
        "2027-03-08",
        weekendRest,
      ),
      1,
    );

    // Normalization falls back to uniform active schedule when given all-zero schedule
    assert.deepEqual(
      normalizeWeeklySchedule([0, 0, 0, 0, 0, 0, 0], 60),
      [60, 60, 60, 60, 60, 60, 60],
    );
    assert.equal(formatRestDaysSummary(weekendRest), "Sat, Sun");
    assert.equal(formatRestDaysSummary(null), null);
  });
});
