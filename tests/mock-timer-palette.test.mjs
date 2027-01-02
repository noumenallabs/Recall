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

  // Countdown state, interval, urgent threshold, alert resets, and timer markup live in MockCountdownTimer.
  assert.match(timerSrc, /const \[remainingMs, setRemainingMs\] = useState\(/);
  assert.match(timerSrc, /window\.setInterval/);
  assert.match(timerSrc, /onExpireRef/);
  assert.match(timerSrc, /remainingMs < 5 \* 60 \* 1000/);
  assert.match(timerSrc, /className="mp-mock-timer ui-num"/);
  assert.match(timerSrc, /data-urgent=\{urgent \? 'true' : undefined\}/);

  // Deadline updates must reset milestone and low-time alert state so later sections still announce warnings.
  const deadlineEffectMatch = timerSrc.match(
    /useEffect\(\(\) => \{[\s\S]*?\}, \[deadlineEpoch, initialRemainingMs, announceAssertive\]\);/,
  );
  assert.ok(deadlineEffectMatch, 'MockCountdownTimer must define a deadlineEpoch effect');
  const deadlineEffect = deadlineEffectMatch[0];
  assert.match(deadlineEffect, /announcedMilestonesRef\.current\.clear\(\);/);
  assert.match(deadlineEffect, /prevRemainingMsRef\.current = initialLeft;/);
  assert.match(deadlineEffect, /setLowTimeAnnounced\(false\);/);

  // ServerMockFlow must not hold remainingMs state or run setInterval directly.
  assert.doesNotMatch(flowSrc, /\bsetRemainingMs\b/);
  assert.doesNotMatch(flowSrc, /\bsetInterval\b/);
  assert.match(flowSrc, /<MockCountdownTimer[\s\S]*key=\{`\$\{session\.sessionId\}-\$\{activeSection\.index\}`\}/);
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

test('ServerMockFlow defines palette answered state strictly by selected options and marks confidence optional', () => {
  const flowFile = src('components/student/ServerMockFlow.tsx');
  const paletteItemsMatch = flowFile.match(/const paletteItems = useMemo\(\(\) => \{[\s\S]*?\}, \[activeSection, currentIndex, items\]\);/);
  assert.ok(paletteItemsMatch, 'paletteItems memo must exist in ServerMockFlow');
  const paletteItemsBlock = paletteItemsMatch[0];

  assert.match(paletteItemsBlock, /answered:\s*it\.selectedIndices\.length > 0,/);
  assert.doesNotMatch(paletteItemsBlock, /confidence\s*!==\s*null/);

  // Section lock and paper submit warnings share the same selected-option rule.
  assert.match(flowFile, /const unansweredInSection = paletteItems\.filter\(\(p\) => !p\.answered\)\.length;/);
  assert.match(flowFile, /const unansweredInPaper = items\.filter\(\(it\) => it\.selectedIndices\.length === 0\)\.length;/);

  // Timed mock confidence heading and strip label communicate that confidence is optional.
  assert.match(flowFile, /<strong>How sure are you\? \(optional\)<\/strong>/);
  assert.match(
    flowFile,
    /<ConfidenceStrip[\s\S]*?label="How sure are you\? \(optional\)"[\s\S]*?disabled=\{item\.selectedIndices\.length === 0\}/,
  );
});

test('ServerMockFlow uses sticky telemetry bar, .q2-stem, sticky desktop palette rail, and .msheet-table results', () => {
  const flow = src('components/student/ServerMockFlow.tsx');
  assert.match(flow, /<HighlightableStem[\s\S]*?stem=\{item\.stem\}[\s\S]*?headingClassName="q2-stem"/);
  assert.doesNotMatch(flow, /<h2[^>]*>\s*<HighlightableStem/);
  assert.doesNotMatch(flow, /className="student-stem"/);
  assert.match(flow, /className="mp-mock-shell"/);
  assert.match(flow, /className="mp-mock-shell__main"/);
  assert.match(flow, /className="ui-card student-section mp-mock-shell__rail"/);
  assert.doesNotMatch(flow, /className="student-table"/);

  const report = src('components/student/MockScoreReport.tsx');
  assert.doesNotMatch(report, /className="student-table"/);
  assert.equal((report.match(/className="msheet-table-wrap"/g) ?? []).length, 4);
  assert.equal((report.match(/className="msheet-table"/g) ?? []).length, 4);
  assert.match(report, /className="msheet-num"/);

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
  assert.match(bottomNav, /const FOCUS_PATHS = \[[^\]]*'\/mock\/result'[^\]]*\]/);

  const serverMock = src('components/student/ServerMockFlow.tsx');
  assert.equal((serverMock.match(/<FocusHeader\b/g) ?? []).length, 1, 'ServerMockFlow renders FocusHeader on pre-start');
  const scoreReport = src('components/student/MockScoreReport.tsx');
  assert.equal((scoreReport.match(/<FocusHeader\b/g) ?? []).length, 1, 'MockScoreReport renders FocusHeader on results');

  assert.match(src('app/(student)/mock/page.tsx'), /className="student-main mp-mock-page"/);
  assert.match(src('app/(student)/mock/result/[session]/page.tsx'), /className="student-main mp-mock-page"/);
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
  assert.match(css, /\.mp-palette__cell\[data-current="true"\]\s*\{[^}]*box-shadow:\s*var\(--ring-current\);/);

  const kit = src('app/kit/KitLab.tsx');
  assert.match(kit, /visited:\s*true/);
  assert.match(kit, /visited:\s*false/);
});

test('Palette uses mini-tile legend swatches, dashed not-answered borders, preserved active borders, and inset badges', () => {
  const palette = src('components/ui/Palette.tsx');
  assert.match(palette, /className="mp-palette__dot-flag"/);
  assert.match(palette, /className="mp-palette__dot-saved"/);
  assert.match(palette, /className="mp-palette__dot-saved-dot"/);

  const css = src('app/globals.css');
  assert.match(css, /\.mp-palette__dot\[data-state="not-answered"\]\s*\{[^}]*border-style:\s*dashed;/);
  assert.match(css, /\.mp-palette__cell\[data-state="not-answered"\]\s*\{[^}]*border-style:\s*dashed;/);

  const currentCell = css.match(/\.mp-palette__cell\[data-current="true"\]\s*\{([^}]*)\}/);
  assert.ok(currentCell, '.mp-palette__cell[data-current="true"] must exist');
  assert.doesNotMatch(currentCell[1], /\bborder\s*:/, 'active cell must preserve its state border');
  assert.match(currentCell[1], /box-shadow:\s*var\(--ring-current\);/);

  const savedFlag = css.match(/\.mp-palette__saved-flag\s*\{([^}]*)\}/);
  assert.ok(savedFlag, '.mp-palette__saved-flag must exist');
  assert.doesNotMatch(savedFlag[1], /\b(?:top|right)\s*:\s*-/, '.mp-palette__saved-flag must stay inset inside the tile');
});

test('FocusHeader desktop popover and mobile sheet unify on shared Palette without bespoke grid/legend CSS', () => {
  const palette = src('components/ui/Palette.tsx');
  assert.match(palette, /showMarked\?:\s*boolean;/);
  assert.match(palette, /compact\?:\s*boolean;/);

  const header = src('components/student/FocusHeader.tsx');
  assert.equal((header.match(/<Palette\b/g) ?? []).length, 2, 'FocusHeader must render shared Palette in both popover and Sheet');
  assert.match(header, /showMarked=\{false\}/);
  assert.doesNotMatch(header, /q2-nav__grid|q2-nav__cell|q2-nav__legend|q2-nav__dot/);

  const questionCss = src('app/styles/redesign-question.css');
  assert.doesNotMatch(questionCss, /\.q2-nav__(?:grid|cell|legend|dot)\b/);
});

test('ReviewPalette and MockReviewClient compose Field and Button primitives with 20px mini-tile legend swatches', () => {
  const reviewPalette = src('components/student/ReviewPalette.tsx');
  assert.match(reviewPalette, /import \{Button\} from '\.\.\/ui\/Button'/);
  assert.match(reviewPalette, /import \{NumberField\} from '\.\.\/ui\/Field'/);
  assert.match(reviewPalette, /<NumberField[\s\S]*ref=\{jumpInputRef\}[\s\S]*hideLabel/);
  assert.match(reviewPalette, /<Button[\s\S]*variant="secondary"/);
  assert.match(reviewPalette, /data-outcome="marked"/);
  assert.match(reviewPalette, /className="mp-review-palette__dot-flag"/);
  assert.match(reviewPalette, /className="mp-review-palette__flag"/);
  assert.doesNotMatch(reviewPalette, /mp-review-palette__(?:input|go|star)\b/);

  const reviewClient = src('components/student/MockReviewClient.tsx');
  assert.match(reviewClient, /import \{SelectField\} from '\.\.\/ui\/Field'/);
  assert.equal((reviewClient.match(/<SelectField\b/g) ?? []).length, 2, 'MockReviewClient must render SelectField for section and subject filters');
  assert.doesNotMatch(reviewClient, /mp-review-(?:select|clear|mobile-trigger)\b/);

  const css = src('app/globals.css');
  assert.doesNotMatch(css, /\.mp-review-palette__(?:input|go|star)\b/);
  assert.doesNotMatch(css, /\.mp-review-(?:select|clear|mobile-trigger)\b/);
  assert.match(
    css,
    /\.mp-review-palette__legend\s*\{[^}]*background:\s*var\(--surface-2\);/,
    '.mp-review-palette__legend must use --surface-2 tray',
  );
  assert.match(
    css,
    /\.mp-review-palette__dot\s*\{[^}]*width:\s*20px;[^}]*height:\s*20px;[^}]*border-radius:\s*var\(--radius-s\);/,
    '.mp-review-palette__dot must be a 20px rounded-square mini-tile',
  );
  assert.match(css, /\.mp-review-palette__dot\[data-outcome="wrong"\]\s*\{[^}]*background:\s*var\(--trap-soft\);[^}]*border-color:\s*var\(--pen\);/);
  assert.match(css, /\.mp-review-palette__dot\[data-outcome="skipped"\]\s*\{[^}]*background:\s*var\(--surface-2\);[^}]*border-color:\s*var\(--control-border\);/);
  assert.match(css, /\.mp-review-palette__dot\[data-outcome="correct"\]\s*\{[^}]*background:\s*var\(--ok-soft\);[^}]*border-color:\s*var\(--ok\);/);
  assert.match(css, /\.mp-review-palette__dot\[data-outcome="marked"\]\s*\{/);
});


