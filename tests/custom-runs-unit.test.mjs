import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  customRunAccuracyPct,
  customRunHref,
  formatCountdownClock,
  formatCustomRunTitle,
  formatRelativeTime,
  isTimedTutorRun,
  shouldFetchContrastAfterMisses,
  shouldPersistCustomRunAfterAnswer,
} from '../lib/custom-runs.ts';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('formatCustomRunTitle formats subjects, sources, and difficulty cleanly', () => {
  assert.equal(
    formatCustomRunTitle({subjects: ['Medicine', 'Pharmacology'], sources: ['unseen'], difficulty: 'any'}),
    'Medicine, Pharmacology · Unseen',
  );
  assert.equal(
    formatCustomRunTitle({subjects: ['Pathology'], sources: ['wrong'], difficulty: 'any'}),
    'Pathology · Wrong',
  );
  assert.equal(
    formatCustomRunTitle({subjects: null, sources: ['all'], difficulty: 'hard'}),
    'All subjects · Hard',
  );
  assert.equal(
    formatCustomRunTitle({subjects: null, sources: ['all'], difficulty: 'any'}),
    'All subjects · All questions',
  );
  assert.equal(
    formatCustomRunTitle({
      subjects: ['Anatomy', 'Medicine', 'Pathology', 'Surgery'],
      sources: ['unseen', 'wrong', 'saved'],
      difficulty: 'medium',
    }),
    'Anatomy, Medicine +2 more · Unseen +2 · Medium',
  );
});

test('formatCustomRunTitle formats preset, untagged, custom, multi-tag, and deleted-tag savedTags cleanly', () => {
  const customUuid = '00000000-0000-4000-8000-000000000101';
  const deletedUuid = '00000000-0000-4000-8000-000000000202';
  const deletedUuid2 = '00000000-0000-4000-8000-000000000203';
  const tags = [
    {key: 'preset:high_yield', label: 'High-yield'},
    {key: 'preset:confusing', label: 'Confusing'},
    {key: customUuid, label: 'Pharma pearls'},
  ];

  // Preset key resolves even when tags list is omitted
  assert.equal(
    formatCustomRunTitle({
      subjects: ['Medicine'],
      sources: ['saved'],
      difficulty: 'any',
      savedTags: ['preset:high_yield'],
    }),
    'Medicine · Saved (High-yield)',
  );
  // Untagged key
  assert.equal(
    formatCustomRunTitle(
      {
        subjects: null,
        sources: ['saved'],
        difficulty: 'hard',
        savedTags: ['untagged'],
      },
      tags,
    ),
    'All subjects · Saved (Untagged) · Hard',
  );
  // Custom tag resolved from tags list (case-insensitive UUID match)
  assert.equal(
    formatCustomRunTitle(
      {
        subjects: ['Pharmacology'],
        sources: ['wrong', 'saved'],
        difficulty: 'any',
        savedTags: [customUuid.toUpperCase()],
      },
      tags,
    ),
    'Pharmacology · Wrong, Saved (Pharma pearls)',
  );
  // Multi-tag truncation: up to two tag labels + "+N"
  assert.equal(
    formatCustomRunTitle(
      {
        subjects: ['Medicine'],
        sources: ['saved'],
        difficulty: 'any',
        savedTags: ['preset:high_yield', 'preset:confusing', customUuid],
      },
      tags,
    ),
    'Medicine · Saved (High-yield, Confusing +1)',
  );
  // Deleted custom tag UUID falls back to "Deleted tag" without leaking raw UUID
  const deletedTitle = formatCustomRunTitle(
    {
      subjects: ['Medicine'],
      sources: ['saved'],
      difficulty: 'any',
      savedTags: [deletedUuid],
    },
    tags,
  );
  assert.equal(deletedTitle, 'Medicine · Saved (Deleted tag)');
  assert.ok(!deletedTitle.includes(deletedUuid));
  // Multiple deleted UUIDs collapse cleanly
  assert.equal(
    formatCustomRunTitle(
      {
        subjects: ['Medicine'],
        sources: ['saved'],
        difficulty: 'any',
        savedTags: [deletedUuid, deletedUuid2],
      },
      tags,
    ),
    'Medicine · Saved (Deleted tag)',
  );
  // 3+ sources where saved is truncated still displays the tag filter
  assert.equal(
    formatCustomRunTitle(
      {
        subjects: ['Anatomy', 'Medicine', 'Pathology'],
        sources: ['unseen', 'wrong', 'saved'],
        difficulty: 'medium',
        savedTags: ['preset:high_yield'],
      },
      tags,
    ),
    'Anatomy, Medicine +1 more · Unseen +2 · Saved (High-yield) · Medium',
  );
});

test('formatRelativeTime renders minutes, hours, yesterday, and days accurately', () => {
  const now = Date.parse('2026-12-12T12:00:00Z');
  assert.equal(formatRelativeTime('2026-12-12T11:59:30Z', now), 'just now');
  assert.equal(formatRelativeTime('2026-12-12T11:48:00Z', now), '12 min ago');
  assert.equal(formatRelativeTime('2026-12-12T09:00:00Z', now), '3 hr ago');
  assert.equal(formatRelativeTime('2026-12-11T10:00:00Z', now), 'Yesterday');
  assert.equal(formatRelativeTime('2026-12-09T10:00:00Z', now), '3 days ago');
  assert.equal(formatRelativeTime('not-a-date', now), '');
});

test('customRunHref and customRunAccuracyPct handle normal and zero cases', () => {
  assert.equal(
    customRunHref('00000000-0000-4000-8000-0000000000d1'),
    '/bank/practice?custom=1&runId=00000000-0000-4000-8000-0000000000d1',
  );
  assert.equal(customRunAccuracyPct(0, 0), null);
  assert.equal(customRunAccuracyPct(20, 15), 75);
  assert.equal(customRunAccuracyPct(10, 8), 80);
});

test('isTimedTutorRun and formatCountdownClock handle timed and untimed custom runs', () => {
  assert.equal(isTimedTutorRun(null), false);
  assert.equal(isTimedTutorRun({blockSize: null, durationMinutes: null}), false);
  assert.equal(isTimedTutorRun({blockSize: 36, durationMinutes: null}), false);
  assert.equal(isTimedTutorRun({blockSize: 36, durationMinutes: 42}), true);

  assert.equal(formatCountdownClock(0), '00:00');
  assert.equal(formatCountdownClock(-1000), '00:00');
  assert.equal(formatCountdownClock(65_000), '01:05');
  assert.equal(formatCountdownClock(42 * 60_000), '42:00');
  assert.equal(formatCountdownClock(3661_000), '1:01:01');
});

test('BankPracticePage distinguishes custom runs and keys QuizFlow by runId or seed', () => {
  const page = src('app/(student)/bank/practice/page.tsx');
  assert.match(page, /<QuizFlow[\s\S]*key=\{savedRun\?\.runId \?\? seed\}/);
  assert.match(page, /pagedRun=\{\{[\s\S]*runId:\s*savedRun\?\.runId,[\s\S]*isCustom,/);
  // Preview fallback and standard subject/concept replay links remain intact
  assert.match(page, /againHref = `\/bank\/practice\?\$\{replayParams\.toString\(\)\}`;/);
  assert.match(page, /againHref = concept \|\| subject \? practiceHref\(\{subject, concept\}, 'all', checkpointSize(?:, [^)]+)?\) : null;/);
});

test('QuizFlow BankSummary creates tracked custom runs on replay, guards double-clicks, handles errors, and preserves preview/standard links', () => {
  const quizFlow = src('components/student/QuizFlow.tsx');
  const quizFlowSummaries = src('components/student/QuizFlowSummaries.tsx');
  assert.match(quizFlowSummaries, /import \{customRunHref, formatCountdownClock\} from '\.\.\/\.\.\/lib\/custom-runs';/);
  assert.match(quizFlow, /isCustom\?:\s*boolean;/);
  assert.match(
    quizFlow,
    /customReplay=\{\s*pagedRun\.isCustom && !preview\s*\?\s*\{\s*subjects:\s*pagedRun\.scope\.subjects,\s*concepts:\s*pagedRun\.scope\.concepts \?\? null,\s*sources:\s*pagedRun\.scope\.sources,\s*difficulty:\s*pagedRun\.scope\.difficulty,\s*savedTags:\s*pagedRun\.scope\.savedTags \?\? null,\s*checkpointSize:\s*pagedRun\.checkpointSize,\s*blockSize:\s*timedTutorBlockSize,\s*durationMinutes:\s*timedTutorDurationMin,\s*\}\s*:\s*undefined\s*\}/,
  );
  assert.match(quizFlowSummaries, /type CustomReplayConfig = \{[\s\S]*?savedTags:\s*string\[\] \| null;/);
  assert.match(
    quizFlowSummaries,
    /onCreateCustomRun\(\{\s*subjects:\s*customReplay\.subjects,\s*concepts:\s*customReplay\.concepts,\s*sources:\s*customReplay\.sources,\s*difficulty:\s*customReplay\.difficulty,\s*savedTags:\s*customReplay\.savedTags,\s*checkpointSize:\s*customReplay\.checkpointSize,[\s\S]*?\}\)/,
  );
  assert.match(quizFlow, /onCreateCustomRun=\{act\.createCustomRunAction\}/);
  assert.match(quizFlowSummaries, /if \(!customReplay \|\| !onCreateCustomRun \|\| replayingRef\.current \|\| replaying \|\| isReplayPending\) return;/);
  assert.match(quizFlowSummaries, /router\.push\(customRunHref\(res\.data\.runId\)\);/);
  assert.match(
    quizFlowSummaries,
    /\{left === 0 && customReplay \? \(\s*<Button[\s\S]*loading=\{replayBusy\}[\s\S]*disabled=\{replayBusy\}[\s\S]*onClick=\{\(\) => void handleCustomReplay\(\)\}[\s\S]*Practise \{scope\} again[\s\S]*<\/Button>\s*\) : left === 0 && again \? \(\s*<a href=\{again\}/,
  );
  // Both empty-answers and normal BankSummary branches render inline role="alert" error messages
  const alertMatches = quizFlowSummaries.match(/\{replayError \? \(\s*<p className="student-error" role="alert">\s*\{replayError\}\s*<\/p>\s*\) : null\}/g);
  assert.equal(alertMatches?.length, 2, 'BankSummary should render replayError alert in both summary branches');
});

test('RecentCustomSets forwards savedTags on Start again, synchronizes tag-aware titles, and recovers from async rejections', () => {
  const recent = src('components/student/RecentCustomSets.tsx');
  assert.match(
    recent,
    /act\.createCustomRunAction\(\{\s*subjects:\s*run\.subjects,\s*concepts:\s*run\.concepts \?\? null,\s*sources:\s*run\.sources,\s*difficulty:\s*run\.difficulty,\s*savedTags:\s*run\.savedTags \?\? null,\s*checkpointSize:\s*run\.checkpointSize,[\s\S]*?\}\)/,
  );
  assert.match(recent, /const title = formatCustomRunTitle\(run, tags\);/);
  assert.match(recent, /aria-label=\{dismissing \? undefined : `Dismiss \$\{title\}`\}/);
  // Both handleDismiss and handleStartAgain wrap awaited actions in try/catch/finally
  assert.match(
    recent,
    /async function handleDismiss[\s\S]*?try \{[\s\S]*?await act\.dismissCustomRunAction\(runId\)[\s\S]*?\} catch \{[\s\S]*?setError\([\s\S]*?\} finally \{[\s\S]*?setDismissingIds/,
  );
  assert.match(
    recent,
    /async function handleStartAgain[\s\S]*?try \{[\s\S]*?await act\.createCustomRunAction\([\s\S]*?\} catch \{[\s\S]*?setError\([\s\S]*?\} finally \{[\s\S]*?setRestartingId\(null\)/,
  );
});

test('QuizFlow auto-completes active paged custom runs that mount with an empty pool', () => {
  const quizFlow = src('components/student/QuizFlow.tsx');
  assert.match(
    quizFlow,
    /useEffect\(\(\) => \{\s*if \(pagedRun && !checkpointOpen && !hasMore && !fetchingMore && index >= items\.length\) \{\s*if \(pagedRun\.runId && !runCompletedRef\.current\) \{\s*void persistCustomRun\(\{[\s\S]*?status:\s*'completed',[\s\S]*?\}\);\s*\}\s*if \(!finished\) \{\s*setFinished\(true\);\s*\}\s*\}\s*\}/,
  );
});

test('shouldPersistCustomRunAfterAnswer skips follow-up updateCustomRunAction when answerAction persisted progress', () => {
  const runId = '00000000-0000-4000-8000-0000000000d1';
  assert.equal(shouldPersistCustomRunAfterAnswer(runId, true), false);
  assert.equal(shouldPersistCustomRunAfterAnswer(runId, false), true);
  assert.equal(shouldPersistCustomRunAfterAnswer(runId, undefined), true);
  assert.equal(shouldPersistCustomRunAfterAnswer(null, undefined), false);
  assert.equal(shouldPersistCustomRunAfterAnswer(undefined, false), false);
});

test('shouldFetchContrastAfterMisses skips contrastCardAfterMissesAction whenever reveal includes contrastCard', () => {
  assert.equal(shouldFetchContrastAfterMisses(null, 'MED-1'), false);
  assert.equal(shouldFetchContrastAfterMisses({cardId: 'c1'}, 'MED-1'), false);
  assert.equal(shouldFetchContrastAfterMisses(undefined, 'MED-1'), true);
  assert.equal(shouldFetchContrastAfterMisses(undefined, undefined), false);
  assert.equal(shouldFetchContrastAfterMisses(undefined, null), false);
});

test('QuizFlow and PracticeSessionShell wire consolidated answerAction without follow-up waterfalls', () => {
  const quizFlow = src('components/student/QuizFlow.tsx');
  assert.match(quizFlow, /customRun:\s*\{[\s\S]*?runId:\s*pagedRun\.runId/);
  assert.match(quizFlow, /shouldPersistCustomRunAfterAnswer\(pagedRun\.runId,\s*r\.data\.customRunUpdated\)/);
  // Non-answer transitions still invoke persistCustomRun (undo, unrevealed advance, completion)
  const persistCalls = quizFlow.match(/\bpersistCustomRun\(/g) ?? [];
  assert.ok(persistCalls.length >= 6, `expected non-answer persistCustomRun callers to remain intact, found ${persistCalls.length}`);

  const shell = src('components/student/PracticeSessionShell.tsx');
  const missPicker = src('components/student/MissPicker.tsx');
  assert.match(shell, /initialContrastCard=\{reveal\.contrastCard\}/);
  assert.match(missPicker, /shouldFetchContrastAfterMisses\(initialContrastCard,\s*conceptId\)/);
  // Mixed-up tag lookup remains intact
  assert.match(missPicker, /act\.contrastCardForConceptAction\(conceptId\)/);
});

test('50-question custom run (40% miss rate) drops from 120 baseline Server Actions to 50 post-fix', async () => {
  const TOTAL = 50;
  const WRONG_COUNT = 20;
  const runId = '00000000-0000-4000-8000-0000000000d1';

  const simulateRun = async (mode) => {
    const counts = {answer: 0, updateCustomRun: 0, contrastAfterMisses: 0};
    for (let i = 0; i < TOTAL; i++) {
      const correct = i >= WRONG_COUNT;
      counts.answer += 1;

      const reveal =
        mode === 'consolidated'
          ? {
              correct,
              conceptId: `MED-q-${i}`,
              contrastCard: !correct && i >= 1 ? {cardId: `card-${i}`} : null,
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
      if (!reveal.correct && shouldFetchContrastAfterMisses(reveal.contrastCard, reveal.conceptId)) {
        counts.contrastAfterMisses += 1;
      }
    }
    return {
      ...counts,
      total: counts.answer + counts.updateCustomRun + counts.contrastAfterMisses,
    };
  };

  const baseline = await simulateRun('legacy');
  assert.equal(baseline.answer, 50);
  assert.equal(baseline.updateCustomRun, 50);
  assert.equal(baseline.contrastAfterMisses, 20);
  assert.equal(baseline.total, 120);

  const postFix = await simulateRun('consolidated');
  assert.equal(postFix.answer, 50);
  assert.equal(postFix.updateCustomRun, 0);
  assert.equal(postFix.contrastAfterMisses, 0);
  assert.equal(postFix.total, 50);
});
