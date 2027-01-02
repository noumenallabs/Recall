import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('ActivityCalendar uses a semantic HTML table instead of role="grid"', () => {
  const cal = src('components/student/ActivityCalendar.tsx');
  assert.doesNotMatch(cal, /role="grid"/);
  assert.doesNotMatch(cal, /role="columnheader"/);
  assert.doesNotMatch(cal, /role="gridcell"/);
  assert.match(cal, /<table className="mp-cal__grid">/);
  assert.match(cal, /<caption className="sr-only">/);
  assert.match(cal, /<thead>/);
  assert.match(cal, /<th key=\{label\} scope="col"/);
  assert.match(cal, /<tbody>/);
  assert.match(cal, /<tr key=/);
  assert.match(cal, /<td/);
  // Trailing empty cells pad every week row to 7 columns without hiding empty tds from AT
  assert.match(cal, /cells\.length % 7 !== 0/);
  assert.doesNotMatch(cal, /data-empty="true"\s+aria-hidden="true"/);

  const css = src('app/globals.css');
  assert.match(css, /\.mp-cal__grid\s*\{[\s\S]*?table-layout:\s*fixed;[\s\S]*?border-collapse:\s*separate;/);
});

test('shared Tabs primitive is exported and used by ProgressTabs with proper ARIA and keyboard support', () => {
  const uiIndex = src('components/ui/index.ts');
  assert.match(uiIndex, /export \{Tabs\} from '\.\/Tabs'/);

  const tabs = src('components/ui/Tabs.tsx');
  assert.match(tabs, /useId\(/);
  assert.match(tabs, /role="tablist"/);
  assert.match(tabs, /role="tab"/);
  assert.match(tabs, /aria-controls=\{panelId\}/);
  assert.match(tabs, /role="tabpanel"/);
  assert.match(tabs, /aria-labelledby=\{tabId\}/);
  assert.match(tabs, /tabIndex=\{isSelected \? 0 : -1\}/);
  assert.match(tabs, /ArrowRight/);
  assert.match(tabs, /ArrowLeft/);
  assert.match(tabs, /Home/);
  assert.match(tabs, /End/);
  assert.doesNotMatch(tabs, /aria-current/);

  const progressTabs = src('components/student/ProgressTabs.tsx');
  assert.match(progressTabs, /import \{Tabs/);
  assert.match(progressTabs, /<Tabs/);
  assert.doesNotMatch(progressTabs, /aria-current/);

  const css = src('app/globals.css');
  assert.match(css, /\.student-tab\[aria-selected="true"\]/);
  assert.doesNotMatch(css, /\.student-tab\[aria-current="page"\]/);
});

test('ConceptExplorer encodes states with non-color patterns/glyphs and provides a keyboard-navigable button matrix', () => {
  const ce = src('components/student/charts/ConceptExplorer.tsx');
  assert.match(ce, /url\(#recall-hatch-ink\)/);
  assert.match(ce, /url\(#recall-hatch-pen\)/);
  assert.doesNotMatch(ce, /<svg[\s\S]*?role="img"[\s\S]*?onClick=/);
  assert.match(ce, /<button[\s\S]*?type="button"[\s\S]*?className="concepts__cell"/);
  assert.match(ce, /aria-pressed=\{isSelected\}/);
  assert.match(ce, /tabIndex=\{idx === safeActiveIdx \? 0 : -1\}/);
  assert.match(ce, /ArrowRight/);
  assert.match(ce, /ArrowLeft/);
  assert.match(ce, /ArrowDown/);
  assert.match(ce, /ArrowUp/);
  assert.match(ce, /Home/);
  assert.match(ce, /End/);
  assert.match(ce, /const trimmedTitle = inspected \? inspected\.title\.trim\(\) : '';/);
  assert.match(
    ce,
    /<Link[\s\S]*?className="concept-inspector__open"[\s\S]*?aria-label=\{trimmedTitle \? `Open \$\{trimmedTitle\}` : undefined\}[\s\S]*?>\s*Open\s*<\/Link>/,
  );

  const css = src('app/globals.css');
  assert.match(css, /\.concepts__cell\s*\{[\s\S]*?min-width:\s*44px;[\s\S]*?min-height:\s*44px;/);
  assert.doesNotMatch(css, /\.cov__seg\b/);
  assert.doesNotMatch(css, /\.concepts__map\s*\{/);
  assert.doesNotMatch(css, /\.concepts__sq\b/);

  const cov = src('components/student/charts/CoverageBar.tsx');
  assert.match(cov, /fill="var\(--chart-right\)"/);
  assert.doesNotMatch(cov, /fill="var\(--ink-blue\)"/);
});

test('TwoWeeks exposes a collapsible chart-table with all past and upcoming days without .slice(0, 4)', () => {
  const tw = src('components/student/charts/TwoWeeks.tsx');
  assert.doesNotMatch(tw, /\.slice\(0,\s*4\)/);
  assert.match(tw, /aria-describedby=\{tableSummaryId\}/);
  assert.match(tw, /<details className="chart-table/);
  assert.match(tw, /<summary id=\{tableSummaryId\}>Show as table<\/summary>/);
  assert.match(
    tw,
    /<div[\s\S]*?className="msheet-table-wrap"[\s\S]*?role="group"[\s\S]*?tabIndex=\{0\}[\s\S]*?aria-label="Last 7 days answered, scrollable table"/,
  );
  assert.match(
    tw,
    /<div[\s\S]*?className="msheet-table-wrap"[\s\S]*?role="group"[\s\S]*?tabIndex=\{0\}[\s\S]*?aria-label="Next 7 days due for review, scrollable table"/,
  );
  assert.match(tw, /<th scope="col">Answered<\/th>/);
  assert.match(tw, /<th scope="col">Right<\/th>/);
  assert.match(tw, /<th scope="col">Wrong<\/th>/);
  assert.match(tw, /<th scope="col">Due for review<\/th>/);

  const homeCss = src('app/styles/redesign-home.css');
  assert.match(homeCss, /\.h2-tw__table\s+\.msheet-table-wrap\s*\+\s*\.msheet-table-wrap\s*\{[\s\S]*?margin-top:\s*var\(--space-3\);/);

  const css = src('app/globals.css');
  assert.match(css, /\.chart-table summary\b/);
  assert.match(css, /\.chart-table table\b/);
  assert.match(css, /\.chart-table th,\s*\.chart-table td\s*\{[\s\S]*?white-space:\s*nowrap;/);
  assert.match(
    css,
    /\.msheet-table-wrap\s*\{[\s\S]*?overflow-x:\s*auto;[\s\S]*?background-attachment:\s*local,\s*local,\s*scroll,\s*scroll;/,
  );
  assert.match(css, /\.msheet-table-wrap:focus-visible\s*\{[\s\S]*?outline:\s*2px solid var\(--focus\);/);
});

test('QuizFlow diagnostic confidence table is wrapped in a focusable scroll container', () => {
  const quiz = src('components/student/QuizFlowSummaries.tsx');
  assert.match(
    quiz,
    /<div[\s\S]*?className="msheet-table-wrap"[\s\S]*?role="group"[\s\S]*?tabIndex=\{0\}[\s\S]*?aria-label="Answers by how sure you were, scrollable table"[\s\S]*?>\s*<table className="student-table">/,
  );
});
