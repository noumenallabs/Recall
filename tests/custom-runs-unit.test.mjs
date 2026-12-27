import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  customRunAccuracyPct,
  customRunHref,
  formatCustomRunTitle,
  formatRelativeTime,
} from "../lib/custom-runs.ts";

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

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

test("BankPracticePage distinguishes custom runs and keys QuizFlow by runId or seed", () => {
  const page = src("app/(student)/bank/practice/page.tsx");
  assert.match(page, /<QuizFlow[\s\S]*key=\{savedRun\?\.runId \?\? seed\}/);
  assert.match(
    page,
    /pagedRun=\{\{[\s\S]*runId:\s*savedRun\?\.runId,[\s\S]*isCustom,/,
  );
  // Preview fallback and standard subject/concept replay links remain intact
  assert.match(
    page,
    /againHref = `\/bank\/practice\?\$\{replayParams\.toString\(\)\}`;/,
  );
  assert.match(
    page,
    /againHref =[\s\S]*?concept \|\| subject[\s\S]*?\? practiceHref\(\{\s*subject,\s*concept\s*\},\s*["']all["'],\s*checkpointSize\)[\s\S]*?: null;/,
  );
});

test("QuizFlow BankSummary creates tracked custom runs on replay, guards double-clicks, handles errors, and preserves preview/standard links", () => {
  const quizFlow = src("components/student/QuizFlow.tsx");
  assert.match(
    quizFlow,
    /import \{\s*customRunHref\s*\} from ["']\.\.\/\.\.\/lib\/custom-runs["'];/,
  );
  assert.match(quizFlow, /isCustom\?:\s*boolean;/);
  assert.match(
    quizFlow,
    /customReplay=\{\s*pagedRun\.isCustom && !preview\s*\?\s*\{\s*subjects:\s*pagedRun\.scope\.subjects,\s*sources:\s*pagedRun\.scope\.sources,\s*difficulty:\s*pagedRun\.scope\.difficulty,\s*checkpointSize:\s*pagedRun\.checkpointSize,?\s*\}\s*:\s*undefined\s*\}/,
  );
  assert.match(quizFlow, /onCreateCustomRun=\{act\.createCustomRunAction\}/);
  assert.match(
    quizFlow,
    /if \(\s*!customReplay \|\|\s*!onCreateCustomRun \|\|\s*replayingRef\.current \|\|\s*replaying \|\|\s*isReplayPending\s*\)\s*return;/,
  );
  assert.match(quizFlow, /router\.push\(customRunHref\(res\.data\.runId\)\);/);
  assert.match(
    quizFlow,
    /\{left === 0 && customReplay \? \(\s*<Button[\s\S]*loading=\{replayBusy\}[\s\S]*disabled=\{replayBusy\}[\s\S]*onClick=\{\(\) => void handleCustomReplay\(\)\}[\s\S]*Practise \{scope\} again[\s\S]*<\/Button>\s*\) : left === 0 && again \? \(\s*<a\s+href=\{again\}/,
  );
  // Both empty-answers and normal BankSummary branches render inline role="alert" error messages
  const alertMatches = quizFlow.match(
    /\{replayError \? \(\s*<p className="student-error" role="alert">\s*\{replayError\}\s*<\/p>\s*\) : null\}/g,
  );
  assert.equal(
    alertMatches?.length,
    2,
    "BankSummary should render replayError alert in both summary branches",
  );
});
