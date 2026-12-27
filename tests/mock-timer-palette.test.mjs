import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('ServerMockFlow isolates 1 Hz countdown state in MockCountdownTimer', () => {
  const file = src('components/student/ServerMockFlow.tsx');
  const timerStart = file.indexOf('export function MockCountdownTimer');
  const flowStart = file.indexOf('export function ServerMockFlow');
  assert.ok(timerStart !== -1, 'MockCountdownTimer must be defined');
  assert.ok(flowStart !== -1 && flowStart > timerStart, 'ServerMockFlow must follow MockCountdownTimer');

  const timerSrc = file.slice(timerStart, flowStart);
  const flowSrc = file.slice(flowStart);

  // Countdown state, interval, urgent threshold, and timer markup live in MockCountdownTimer.
  assert.match(timerSrc, /const \[remainingMs, setRemainingMs\] = useState\(/);
  assert.match(timerSrc, /window\.setInterval/);
  assert.match(timerSrc, /onExpireRef/);
  assert.match(timerSrc, /remainingMs < 5 \* 60 \* 1000/);
  assert.match(timerSrc, /className="mp-mock-timer ui-num"/);
  assert.match(timerSrc, /data-urgent=\{urgent \? 'true' : undefined\}/);

  // ServerMockFlow must not hold remainingMs state or run setInterval directly.
  assert.doesNotMatch(flowSrc, /\bsetRemainingMs\b/);
  assert.doesNotMatch(flowSrc, /\bsetInterval\b/);
  assert.match(flowSrc, /<MockCountdownTimer[\s\S]*key=\{session\.sessionId\}/);
});

test('ServerMockFlow passes a stable onSelect callback to a memoized Palette', () => {
  const flowFile = src('components/student/ServerMockFlow.tsx');
  assert.match(flowFile, /import \{[^}]*\bPalette\b[^}]*\} from '\.\.\/ui\/Palette'/);
  assert.doesNotMatch(flowFile, /<Palette[\s\S]*onSelect=\{\([^)]*\)\s*=>/);
  assert.match(flowFile, /<Palette[\s\S]*items=\{paletteItems\}[\s\S]*onSelect=\{setCurrentIndex\}/);

  const paletteFile = src('components/ui/Palette.tsx');
  assert.match(paletteFile, /export const Palette = memo\(function Palette\(/);

  const uiIndex = src('components/ui/index.ts');
  assert.match(uiIndex, /export \{Palette\} from '\.\/Palette'/);
});

test('ServerMockFlow uses sticky telemetry bar, .q2-stem, sticky desktop palette rail, and .msheet-table results', () => {
  const flow = src('components/student/ServerMockFlow.tsx');
  assert.match(flow, /<h2 className="q2-stem">\s*<HighlightableStem\s+stem=\{item\.stem\}/);
  assert.doesNotMatch(flow, /className="student-stem"/);
  assert.match(flow, /className="mp-mock-shell"/);
  assert.match(flow, /className="mp-mock-shell__main"/);
  assert.match(flow, /className="ui-card student-section mp-mock-shell__rail"/);
  assert.doesNotMatch(flow, /className="student-table"/);
  assert.equal((flow.match(/className="msheet-table-wrap"/g) ?? []).length, 3);
  assert.equal((flow.match(/className="msheet-table"/g) ?? []).length, 3);
  assert.match(flow, /className="msheet-num"/);

  const css = src('app/globals.css');
  const strippedCss = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const mockBarBlocks = [...strippedCss.matchAll(/(?:^|[}\s])\.mp-mock-bar\s*\{([^}]*)\}/g)].map((m) => m[1]);
  assert.ok(mockBarBlocks.length > 0, '.mp-mock-bar rule must exist in app/globals.css');
  const positionDecls = mockBarBlocks.flatMap((block) =>
    [...block.matchAll(/(?:^|;)\s*position\s*:\s*([^;]+)/g)].map((m) => m[1].trim()),
  );
  assert.deepEqual(
    positionDecls,
    ['sticky'],
    `.mp-mock-bar must declare position: sticky exactly once with no duplicate/overriding position declaration (found: ${JSON.stringify(positionDecls)})`,
  );
  assert.match(css, /\.mp-mock-bar\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;[^}]*z-index:\s*var\(--z-sticky\);/);
  assert.match(css, /\.mp-mock-bar__title\s*\{[^}]*font-family:\s*var\(--font-ui\);[^}]*letter-spacing:\s*0;/);
  assert.match(css, /main\.mp-mock-page\s*\{[^}]*max-width:\s*var\(--container-narrow\);/);
  assert.match(css, /@media\s*\(min-width:\s*960px\)\s*\{[\s\S]*?main:has\(\.mp-mock-shell\)\s*\{[^}]*--container-wide/);
  assert.match(css, /@media\s*\(min-width:\s*960px\)\s*\{[\s\S]*?\.mp-mock-shell__rail\s*\{[^}]*position:\s*sticky;/);
  assert.match(css, /\.focus-session\[data-mock-active="true"\][^{]*\{[^}]*scroll-margin-top:/);
});

test('timed mock routes use focus mode, FocusHeader exit links, and unified width scale', () => {
  const bottomNav = src('components/ui/BottomNav.tsx');
  assert.match(bottomNav, /const FOCUS_PATHS = \[[^\]]*'\/mock'[^\]]*\]/);

  const serverMock = src('components/student/ServerMockFlow.tsx');
  assert.equal((serverMock.match(/<FocusHeader\b/g) ?? []).length, 2, 'ServerMockFlow renders FocusHeader on pre-start and results');

  const clientMock = src('components/student/MockExamFlow.tsx');
  assert.equal((clientMock.match(/<FocusHeader\b/g) ?? []).length, 2, 'MockExamFlow renders FocusHeader on pre-start and results');
  assert.match(clientMock, /className="student-stack focus-session"\s+data-mock-active="true"/);
  assert.match(clientMock, /<header className="mp-mock-bar">/);

  assert.match(src('app/(student)/mock/page.tsx'), /className="student-main mp-mock-page"/);
  assert.match(src('app/(student)/mock/review/[session]/page.tsx'), /className="student-main mp-mock-page"/);
});

test('MockReviewClient pins filter bar, separates cards with content-visibility, and uses compact 6px option gaps', () => {
  const review = src('components/student/MockReviewClient.tsx');
  assert.match(review, /<ol className="mp-review-list" aria-label="Mock review questions">/);
  assert.match(review, /className="ui-card student-section mp-review-card"/);
  assert.match(review, /<div className="q2-options q2-options--compact" role="list">/);
  assert.doesNotMatch(review, /<div className="student-stack" role="list">/);

  const css = src('app/globals.css');
  assert.match(css, /\.mp-review-filters\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;[^}]*z-index:\s*var\(--z-sticky\);[^}]*background:\s*var\(--bg\);[^}]*border-bottom:\s*1px solid var\(--line\);/);
  assert.match(css, /\.mp-review-list\s*\{[^}]*display:\s*grid;[^}]*gap:\s*var\(--space-4\);/);
  assert.match(css, /\.mp-review-card\s*\{[^}]*content-visibility:\s*auto;[^}]*contain-intrinsic-size:/);
});

