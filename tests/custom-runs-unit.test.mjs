import test from "node:test";
import assert from "node:assert/strict";
import {
  customRunAccuracyPct,
  customRunHref,
  formatCustomRunTitle,
  formatRelativeTime,
} from "../lib/custom-runs.ts";

test("formatCustomRunTitle formats subjects, sources, and difficulty cleanly", () => {
  assert.equal(
    formatCustomRunTitle({
      subjects: ["Medicine", "Pharmacology"],
      sources: ["unseen"],
      difficulty: "any",
    }),
    "Medicine, Pharmacology · Unseen",
  );
  assert.equal(
    formatCustomRunTitle({
      subjects: ["Pathology"],
      sources: ["wrong"],
      difficulty: "any",
    }),
    "Pathology · Wrong",
  );
  assert.equal(
    formatCustomRunTitle({
      subjects: null,
      sources: ["all"],
      difficulty: "hard",
    }),
    "All subjects · Hard",
  );
  assert.equal(
    formatCustomRunTitle({
      subjects: null,
      sources: ["all"],
      difficulty: "any",
    }),
    "All subjects · All questions",
  );
  assert.equal(
    formatCustomRunTitle({
      subjects: ["Anatomy", "Medicine", "Pathology", "Surgery"],
      sources: ["unseen", "wrong", "saved"],
      difficulty: "medium",
    }),
    "Anatomy, Medicine +2 more · Unseen +2 · Medium",
  );
});

test("formatRelativeTime renders minutes, hours, yesterday, and days accurately", () => {
  const now = Date.parse("2026-12-12T12:00:00Z");
  assert.equal(formatRelativeTime("2026-12-12T11:59:30Z", now), "just now");
  assert.equal(formatRelativeTime("2026-12-12T11:48:00Z", now), "12 min ago");
  assert.equal(formatRelativeTime("2026-12-12T09:00:00Z", now), "3 hr ago");
  assert.equal(formatRelativeTime("2026-12-11T10:00:00Z", now), "Yesterday");
  assert.equal(formatRelativeTime("2026-12-09T10:00:00Z", now), "3 days ago");
  assert.equal(formatRelativeTime("not-a-date", now), "");
});

test("customRunHref and customRunAccuracyPct handle normal and zero cases", () => {
  assert.equal(
    customRunHref("00000000-0000-4000-8000-0000000000d1"),
    "/bank/practice?custom=1&runId=00000000-0000-4000-8000-0000000000d1",
  );
  assert.equal(customRunAccuracyPct(0, 0), null);
  assert.equal(customRunAccuracyPct(20, 15), 75);
  assert.equal(customRunAccuracyPct(10, 8), 80);
});
