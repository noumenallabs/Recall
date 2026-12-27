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
  assert.match(css, /\.mp-mock-bar\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;[^}]*z-index:\s*var\(--z-sticky\);/);
  assert.match(css, /\.mp-mock-bar__title\s*\{[^}]*font-family:\s*var\(--font-ui\);[^}]*letter-spacing:\s*0;/);
  assert.match(css, /@media\s*\(min-width:\s*960px\)\s*\{[\s\S]*?\.mp-mock-shell__rail\s*\{[^}]*position:\s*sticky;/);
  assert.match(css, /\.focus-session\[data-mock-active="true"\][^{]*\{[^}]*scroll-margin-top:/);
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

test('ServerMockFlow passes visited into paletteItems and reports Not Visited and Answered & Marked counts', () => {
  const flow = src('components/student/ServerMockFlow.tsx');
  assert.match(flow, /visited:\s*it\.visited \|\| it\.itemIndex === currentIndex/);
  assert.match(flow, /const opening = itemsRef\.current\[currentIndex\];\s*if \(opening && !opening\.visited\)/);
  assert.match(flow, /notVisitedInSection/);
  assert.match(flow, /answeredMarkedInSection/);
  assert.match(flow, /notVisitedInPaper/);
  assert.match(flow, /answeredMarkedInPaper/);
  assert.match(flow, /not visited/);
  assert.match(flow, /answered & marked/);
});

test('Palette exposes 5 mutually exclusive CBT states, legend entries, filter chips, data-current, and CSS tokens', () => {
  const palette = src('components/ui/Palette.tsx');
  assert.match(palette, /visited\?:\s*boolean;/);
  for (const state of ['not-visited', 'not-answered', 'answered', 'marked', 'answered-marked']) {
    assert.match(palette, new RegExp(`'${state}'`), `PaletteItemState/PaletteFilter must include ${state}`);
    assert.match(palette, new RegExp(`data-state="${state}"`), `Legend must include ${state}`);
  }
  assert.match(palette, /Not visited/);
  assert.match(palette, /Not answered/);
  assert.match(palette, /Answered &amp; marked/);
  assert.match(palette, /data-state=\{state\}/);
  assert.match(palette, /data-current=\{isCurrent \? 'true' : undefined\}/);
  assert.match(palette, /aria-current=\{isCurrent \? 'true' : undefined\}/);
  assert.match(palette, /answered and marked for review/);

  const css = src('app/globals.css');
  for (const state of ['not-visited', 'not-answered', 'answered', 'marked', 'answered-marked']) {
    assert.match(css, new RegExp(`\\.mp-palette__dot\\[data-state="${state}"\\]`));
    assert.match(css, new RegExp(`\\.mp-palette__cell\\[data-state="${state}"\\]`));
  }
  assert.match(css, /\.mp-palette__cell\[data-current="true"\]\s*\{[^}]*outline:\s*2px solid var\(--focus\);/);

  const kit = src('app/kit/KitLab.tsx');
  assert.match(kit, /visited:\s*true/);
  assert.match(kit, /visited:\s*false/);
});


