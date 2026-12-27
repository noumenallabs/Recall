import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  daysUntilSittingDate,
  formatExamDateCountdown,
  isValidSittingDate,
  sittingDateBounds,
  SITTING_DATE_RANGE_ERROR,
} from "../lib/onboarding.ts";

const ROOT = new URL("..", import.meta.url).pathname;
const src = (rel) => readFileSync(join(ROOT, rel), "utf8");

describe("shared exam date bounds, validation, and countdown formatting", () => {
  it("computes UTC sittingDateBounds matching isValidSittingDate exactly", () => {
    const anchor = "2026-08-15";
    const bounds = sittingDateBounds(anchor);
    assert.deepEqual(bounds, { min: "2026-08-01", max: "2028-08-01" });

    assert.equal(isValidSittingDate("2026-08-01", anchor), true);
    assert.equal(isValidSittingDate("2026-08-15", anchor), true);
    assert.equal(isValidSittingDate("2028-08-01", anchor), true);
    assert.equal(isValidSittingDate("2026-07-31", anchor), false);
    assert.equal(isValidSittingDate("2028-08-02", anchor), false);
    assert.equal(isValidSittingDate("2027-02-29", anchor), false);
    assert.equal(isValidSittingDate("2028-02-29", anchor), true);
    assert.equal(isValidSittingDate("not-a-date", anchor), false);
  });

  it("computes exact remaining days and human-readable countdown summaries", () => {
    const today = "2026-03-16";
    assert.equal(daysUntilSittingDate("2026-08-15", today), 152);
    assert.equal(formatExamDateCountdown("2026-08-15", today), "152 days left");
    assert.equal(formatExamDateCountdown("2026-03-17", today), "1 day left");
    assert.equal(formatExamDateCountdown("2026-03-16", today), "Exam day");
    assert.equal(formatExamDateCountdown("2026-03-15", today), "Date passed");
    assert.equal(formatExamDateCountdown(null, today), "Not set");
    assert.equal(formatExamDateCountdown("", today), "Not set");
    assert.equal(
      SITTING_DATE_RANGE_ERROR,
      "Pick a date from this month to two years ahead.",
    );
  });
});

describe("standardized ExamDateField across all four student views", () => {
  it("ExamDateField builds on DateField with shared sittingDateBounds and optional Clear action", () => {
    const field = src("components/student/ExamDateField.tsx");
    assert.match(
      field,
      /import \{\s*DateField,\s*type DateFieldProps\s*\} from ["']\.\.\/ui\/Field["'];/,
    );
    assert.match(field, /sittingDateBounds\(today\)/);
    assert.match(field, /label = ["']Exam date["']/);
    assert.match(field, /<DateField/);
    assert.match(field, /exam-date-field__clear/);
  });

  it("HomeExamSetup, OnboardingFlow, CountdownPlanner, and SettingsForm all render ExamDateField labeled Exam date", () => {
    const views = [
      "components/student/HomeExamSetup.tsx",
      "components/student/OnboardingFlow.tsx",
      "components/student/CountdownPlanner.tsx",
      "components/student/SettingsForm.tsx",
    ];
    for (const rel of views) {
      const code = src(rel);
      assert.match(
        code,
        /<ExamDateField[\s\S]*label="Exam date"/,
        `${rel} renders ExamDateField labeled Exam date`,
      );
      assert.match(
        code,
        /isValidSittingDate/,
        `${rel} validates with shared isValidSittingDate`,
      );
      assert.match(
        code,
        /SITTING_DATE_RANGE_ERROR/,
        `${rel} uses shared range error copy`,
      );
    }
  });

  it("removes month-only selects and formatSittingFallback from SettingsForm and HomeExamSetup", () => {
    const settings = src("components/student/SettingsForm.tsx");
    assert.doesNotMatch(settings, /formatSittingFallback/);
    assert.doesNotMatch(settings, /sittingMonthOptions/);
    assert.doesNotMatch(settings, /Target sitting/);
    assert.match(settings, /formatExamDateCountdown/);
    assert.match(settings, /Not set/);
    assert.match(settings, /showClear/);

    const home = src("components/student/HomeExamSetup.tsx");
    assert.doesNotMatch(home, /Sitting month/);
    assert.doesNotMatch(home, /sittingMonthOptions/);

    const onboarding = src("components/student/OnboardingFlow.tsx");
    assert.doesNotMatch(onboarding, /Target exam date \(optional\)/);

    const lib = src("lib/onboarding.ts");
    assert.match(lib, /@deprecated[\s\S]*export function sittingMonthOptions/);
  });
});
