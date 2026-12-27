import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  customRunAccuracyPct,
  customRunHref,
  formatCustomRunTitle,
  formatRelativeTime,
  shouldFetchContrastAfterMisses,
  shouldPersistCustomRunAfterAnswer,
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
    /againHref\s*=\s*concept\s*\|\|\s*subject\s*\?\s*practiceHref\(\{\s*subject,\s*concept\s*\},\s*['"]all['"],\s*checkpointSize\)\s*:\s*null;/,
  );
});

test("QuizFlow BankSummary creates tracked custom runs on replay, guards double-clicks, handles errors, and preserves preview/standard links", () => {
  const quizFlow = src("components/student/QuizFlow.tsx");
  assert.match(
    quizFlow,
    /import\s*\{\s*customRunHref\s*\}\s*from\s*['"]\.\.\/\.\.\/lib\/custom-runs['"];/,
  );
  assert.match(quizFlow, /isCustom\?:\s*boolean;/);
  assert.match(
    quizFlow,
    /customReplay=\{\s*pagedRun\.isCustom && !preview\s*\?\s*\{\s*subjects:\s*pagedRun\.scope\.subjects,\s*sources:\s*pagedRun\.scope\.sources,\s*difficulty:\s*pagedRun\.scope\.difficulty,\s*checkpointSize:\s*pagedRun\.checkpointSize,\s*\}\s*:\s*undefined\s*\}/,
  );
  assert.match(quizFlow, /onCreateCustomRun=\{act\.createCustomRunAction\}/);
  assert.match(
    quizFlow,
    /if\s*\(\s*!customReplay\s*\|\|\s*!onCreateCustomRun\s*\|\|\s*replayingRef\.current\s*\|\|\s*replaying\s*\|\|\s*isReplayPending\s*\)\s*return;/,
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

test("shouldPersistCustomRunAfterAnswer skips follow-up updateCustomRunAction when answerAction persisted progress", () => {
  const runId = "00000000-0000-4000-8000-0000000000d1";
  assert.equal(shouldPersistCustomRunAfterAnswer(runId, true), false);
  assert.equal(shouldPersistCustomRunAfterAnswer(runId, false), true);
  assert.equal(shouldPersistCustomRunAfterAnswer(runId, undefined), true);
  assert.equal(shouldPersistCustomRunAfterAnswer(null, undefined), false);
  assert.equal(shouldPersistCustomRunAfterAnswer(undefined, false), false);
});

test("shouldFetchContrastAfterMisses skips contrastCardAfterMissesAction whenever reveal includes contrastCard", () => {
  assert.equal(shouldFetchContrastAfterMisses(null, "MED-1"), false);
  assert.equal(
    shouldFetchContrastAfterMisses({ cardId: "c1" }, "MED-1"),
    false,
  );
  assert.equal(shouldFetchContrastAfterMisses(undefined, "MED-1"), true);
  assert.equal(shouldFetchContrastAfterMisses(undefined, undefined), false);
  assert.equal(shouldFetchContrastAfterMisses(undefined, null), false);
});

test("QuizFlow and PracticeSessionShell wire consolidated answerAction without follow-up waterfalls", () => {
  const quizFlow = src("components/student/QuizFlow.tsx");
  assert.match(quizFlow, /customRun:\s*\{[\s\S]*?runId:\s*pagedRun\.runId/);
  assert.match(
    quizFlow,
    /shouldPersistCustomRunAfterAnswer\(\s*pagedRun\.runId,\s*r\.data\.customRunUpdated,?\s*\)/,
  );
  // Non-answer transitions still invoke persistCustomRun (undo, unrevealed advance, completion)
  const persistCalls = quizFlow.match(/\bpersistCustomRun\(/g) ?? [];
  assert.ok(
    persistCalls.length >= 6,
    `expected non-answer persistCustomRun callers to remain intact, found ${persistCalls.length}`,
  );

  const shell = src("components/student/PracticeSessionShell.tsx");
  assert.match(shell, /initialContrastCard=\{reveal\.contrastCard\}/);
  assert.match(
    shell,
    /shouldFetchContrastAfterMisses\(\s*initialContrastCard,\s*conceptId,?\s*\)/,
  );
  // Mixed-up tag lookup remains intact
  assert.match(shell, /act\.contrastCardForConceptAction\(conceptId\)/);
});

test("50-question custom run (40% miss rate) drops from 120 baseline Server Actions to 50 post-fix", async () => {
  const TOTAL = 50;
  const WRONG_COUNT = 20;
  const runId = "00000000-0000-4000-8000-0000000000d1";

  const simulateRun = async (mode) => {
    const counts = { answer: 0, updateCustomRun: 0, contrastAfterMisses: 0 };
    for (let i = 0; i < TOTAL; i++) {
      const correct = i >= WRONG_COUNT;
      counts.answer += 1;

      const reveal =
        mode === "consolidated"
          ? {
              correct,
              conceptId: `MED-q-${i}`,
              contrastCard: !correct && i >= 1 ? { cardId: `card-${i}` } : null,
              customRunUpdated: true,
            }
          : {
              correct,
              conceptId: `MED-q-${i}`,
              // Baseline / rolling-deploy legacy response omits both consolidated fields
              contrastCard: undefined,
              customRunUpdated: undefined,
            };

      if (shouldPersistCustomRunAfterAnswer(runId, reveal.customRunUpdated)) {
        counts.updateCustomRun += 1;
      }
      if (
        !reveal.correct &&
        shouldFetchContrastAfterMisses(reveal.contrastCard, reveal.conceptId)
      ) {
        counts.contrastAfterMisses += 1;
      }
    }
    return {
      ...counts,
      total:
        counts.answer + counts.updateCustomRun + counts.contrastAfterMisses,
    };
  };

  const baseline = await simulateRun("legacy");
  assert.equal(baseline.answer, 50);
  assert.equal(baseline.updateCustomRun, 50);
  assert.equal(baseline.contrastAfterMisses, 20);
  assert.equal(baseline.total, 120);

  const postFix = await simulateRun("consolidated");
  assert.equal(postFix.answer, 50);
  assert.equal(postFix.updateCustomRun, 0);
  assert.equal(postFix.contrastAfterMisses, 0);
  assert.equal(postFix.total, 50);
});
