import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('ProgressTabs, SubjectDrilldown, and CalibrationCoach keep hidden panels behind next/dynamic + LazyPanelBoundary', () => {
  const progressTabs = src('components/student/ProgressTabs.tsx');
  assert.match(progressTabs, /import dynamic from 'next\/dynamic'/);
  assert.match(progressTabs, /import\('\.\/ActivityCalendar'\)/);
  assert.match(progressTabs, /import\('\.\/ProgressTrendsPanel'\)/);
  assert.match(progressTabs, /ssr:\s*false/);
  assert.match(progressTabs, /<LazyPanelBoundary\b[\s\S]*onRetry=/);
  assert.doesNotMatch(
    progressTabs,
    /from '\.\/ActivityCalendar'|from '\.\/charts\/AccuracyTrend'|from '\.\/charts\/MockScoreTrend'|from '\.\/SubjectDrilldownDrawer'|from '\.\/ProgressTrendsPanel'/,
    'ProgressTabs must not statically import hidden tab or drawer modules',
  );

  const subjectDrilldown = src('components/student/SubjectDrilldown.tsx');
  assert.match(subjectDrilldown, /import dynamic from 'next\/dynamic'/);
  assert.match(subjectDrilldown, /import\('\.\/SubjectDrilldownDrawer'\)/);
  assert.match(subjectDrilldown, /ssr:\s*false/);
  assert.match(subjectDrilldown, /<LazyPanelBoundary\b[\s\S]*onRetry=/);
  assert.doesNotMatch(
    subjectDrilldown,
    /from '\.\/SubjectDrilldownDrawer'|from '\.\.\/\.\.\/lib\/bank-links'|from '\.\.\/ui\/Skeleton'/,
    'SubjectDrilldown default module must not statically import SubjectDrilldownDrawer or drawer-only dependencies',
  );

  const coach = src('components/student/CalibrationCoach.tsx');
  assert.doesNotMatch(
    coach,
    /from '\.\/SubjectDrilldownDrawer'|\bSubjectDrilldownDrawer\b(?![\w-])/,
    'CalibrationCoach must use LazySubjectDrilldownDrawer instead of statically importing SubjectDrilldownDrawer',
  );
  assert.match(coach, /LazySubjectDrilldownDrawer/);
});

test('ServerMockFlow keeps active exam runner and MockScoreTrend behind next/dynamic + LazyPanelBoundary with online prefetch', () => {
  const mockFlow = src('components/student/ServerMockFlow.tsx');
  assert.match(mockFlow, /import dynamic from 'next\/dynamic'/);
  assert.match(mockFlow, /import\('\.\/MockExamRunner'\)/);
  assert.match(mockFlow, /import\('\.\/charts\/MockScoreTrend'\)/);
  assert.match(mockFlow, /ssr:\s*false/);
  assert.match(mockFlow, /<LazyPanelBoundary\b[\s\S]*onRetry=/);
  assert.match(mockFlow, /preloadWhenOnline\(loadMockExamRunner\)/);
  assert.match(mockFlow, /onMouseEnter=\{prefetchRunner\}/);
  assert.match(mockFlow, /onFocus=\{prefetchRunner\}/);
  assert.doesNotMatch(
    mockFlow,
    /from '\.\/MockExamRunner'|from '\.\/charts\/MockScoreTrend'|from '\.\/HighlightableStem'|from '\.\/ExamTools'|from '\.\/ReadingControlsButton'|from '\.\.\/ui\/Palette'|from '\.\.\/ui\/ConfidenceStrip'|from '\.\.\/ui\/OptionButton'|from '\.\/useReviewShortcuts'/,
    'ServerMockFlow must not statically import active-exam runner modules or lobby-only MockScoreTrend',
  );

  const mockRunner = src('components/student/MockExamRunner.tsx');
  assert.doesNotMatch(
    mockRunner,
    /MockScoreTrend|charts\/MockScoreTrend/,
    'MockExamRunner must never import or bundle MockScoreTrend',
  );
});
