// Design-system guard (DESIGN.md, "Values come from tokens").
// 1. No raw colours in components or feature CSS: colours are CSS variables from the token block.
// 2. Raw border-radius and font-size values may not grow: the counts below only go down.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {join} from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const COLOUR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch)\(/;
// Places that cannot read CSS variables: the OG image renderer and the browser theme colour.
const COLOUR_ALLOW = new Set(['app/opengraph-image.tsx', 'app/layout.tsx']);
// The reviewer lab (/lab) is an internal tool with its own minified theme; it is not student-facing.
const CSS_COLOUR_ALLOW = new Set(['app/lab/lab.css']);

function walk(dir, exts, out = []) {
  for (const name of readdirSync(join(ROOT, dir))) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const rel = join(dir, name);
    if (statSync(join(ROOT, rel)).isDirectory()) walk(rel, exts, out);
    else if (exts.some((e) => name.endsWith(e))) out.push(rel);
  }
  return out;
}

function cssBody(rel) {
  const text = readFileSync(join(ROOT, rel), 'utf8');
  if (rel !== 'app/globals.css') return text;
  // The token block (everything before "Base") is where colours are defined.
  const at = text.indexOf('/* ---------- Base ---------- */');
  assert.ok(at > 0, 'globals.css keeps its Base marker after the token block');
  return text.slice(at);
}

const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const CSS = [...walk('app', ['.css']), ...walk('components', ['.css'])];
const TSX = [...walk('app', ['.tsx']), ...walk('components', ['.tsx'])];

test('no raw colours outside the token block', () => {
  const hits = [];
  for (const rel of CSS) {
    if (CSS_COLOUR_ALLOW.has(rel)) continue;
    stripComments(cssBody(rel)).split('\n').forEach((line, i) => {
      if (COLOUR.test(line) && !/^\s*--[\w-]+\s*:/.test(line)) hits.push(`${rel}: ${line.trim()}`);
    });
  }
  for (const rel of TSX) {
    if (COLOUR_ALLOW.has(rel)) continue;
    readFileSync(join(ROOT, rel), 'utf8').split('\n').forEach((line) => {
      const code = line.replace(/href=["'][^"']*["']/g, '');
      if (/['"`][^'"`]*#[0-9a-fA-F]{3,8}\b/.test(code) || /\b(?:rgba?|hsla?)\(\s*\d/.test(code)) hits.push(`${rel}: ${line.trim()}`);
    });
  }
  assert.deepEqual(hits, [], 'Use a colour token (var(--…)) instead:\n' + hits.join('\n'));
});

const RADIUS_OK = /^(?:0|50%|999px|9999px|var\(--radius-[sm]\)(?: var\(--radius-[sm]\) 0 0)?|inherit)$/;
const SIZE_OK = new Set(['39px', '25px', '24px', '20px', '18.5px', '16.5px', '16px', '14px', '13px', '28px', 'inherit', '1em', '100%']);
// Ratchet: today's counts of off-system values. Lower these when you clean up; never raise them.
const MAX_RAW_RADIUS = 18;
const MAX_RAW_FONT_SIZE = 40;

const Z_INDEX_OK = /^(?:0|auto|var\(--z-[a-z0-9-]+\))$/;
const SHADOW_OK = /^(?:none(?:\s*!important)?|var\(--(?:shadow|ring)-[a-z0-9-]+\))$/;
const MAX_INLINE_STYLES = 57;
const INLINE_STYLE_ALLOW = new Set(['app/opengraph-image.tsx']);
const ZERO_INLINE_STYLE_FILES = [
  'components/student/CountdownPlanner.tsx',
  'components/student/ReceiptView.tsx',
  'components/ui/PwaManager.tsx',
  'components/student/CalibrationCoach.tsx',
  'components/student/SettingsForm.tsx',
  'components/student/GuestUpgradeForm.tsx',
  'components/student/SignOutForm.tsx',
  'app/(student)/settings/page.tsx',
  'components/student/charts/ConceptExplorer.tsx',
  'components/student/LogFlow.tsx',
  'components/student/BulkImportReview.tsx',
  'components/Landing.tsx',
  'app/sign-in/page.tsx',
];

function tokenBlock() {
  const text = readFileSync(join(ROOT, 'app/globals.css'), 'utf8');
  const at = text.indexOf('/* ---------- Base ---------- */');
  assert.ok(at > 0, 'globals.css keeps its Base marker after the token block');
  return stripComments(text.slice(0, at));
}

function parseTopLevelBlocks(css) {
  const blocks = [];
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open === -1) break;
    const prelude = css.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < css.length && depth > 0) {
      if (css[j] === '{') depth++;
      else if (css[j] === '}') depth--;
      j++;
    }
    blocks.push({prelude, body: css.slice(open + 1, j - 1)});
    i = j;
  }
  return blocks;
}

function declaredCustomProps(blockBody) {
  return [...blockBody.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)].map((m) => m[1]);
}

function count(prop, ok) {
  let n = 0;
  const re = new RegExp(`${prop}\\s*:\\s*([^;}]+)`, 'g');
  for (const rel of CSS) for (const m of stripComments(cssBody(rel)).matchAll(re)) if (!ok(m[1].trim())) n++;
  return n;
}

test('raw border-radius values do not grow', () => {
  const n = count('border-radius', (v) => RADIUS_OK.test(v));
  assert.ok(n <= MAX_RAW_RADIUS, `${n} raw border-radius values (limit ${MAX_RAW_RADIUS}). Use var(--radius-s), var(--radius-m), 999px or 50%.`);
  assert.equal(
    n,
    MAX_RAW_RADIUS,
    `${n} raw border-radius values is below MAX_RAW_RADIUS (${MAX_RAW_RADIUS}). Lower MAX_RAW_RADIUS to ${n} in tests/design-tokens.test.mjs so ratchet slack never reopens.`,
  );
});

test('raw font-size values do not grow', () => {
  const n = count('font-size', (v) => SIZE_OK.has(v) || v.startsWith('var('));
  assert.ok(n <= MAX_RAW_FONT_SIZE, `${n} off-scale font sizes (limit ${MAX_RAW_FONT_SIZE}). Use a type style from DESIGN.md.`);
  assert.equal(
    n,
    MAX_RAW_FONT_SIZE,
    `${n} off-scale font sizes is below MAX_RAW_FONT_SIZE (${MAX_RAW_FONT_SIZE}). Lower MAX_RAW_FONT_SIZE to ${n} in tests/design-tokens.test.mjs so ratchet slack never reopens.`,
  );
});

// Parity checks: every UI primitive, student chart, and student route stays registered in /kit or /preview/[screen].
const UI_KIT_SOURCES = [
  'app/kit/page.tsx',
  'app/kit/KitLab.tsx',
  'components/ui/KitInteractive.tsx',
].map((rel) => readFileSync(join(ROOT, rel), 'utf8')).join('\n');

// Map module base names to the exported component symbol(s) expected in /kit when they differ from filename.
const UI_MODULE_SYMBOLS = {
  Field: 'TextField',
  Toast: 'ToastProvider',
  Chip: 'Tag',
};

test('every components/ui/* primitive module is covered in /kit', () => {
  const uiFiles = readdirSync(join(ROOT, 'components/ui'))
    .filter((f) => f.endsWith('.tsx') && f !== 'KitInteractive.tsx')
    .map((f) => f.replace(/\.tsx$/, ''))
    .sort();
  const missing = uiFiles.filter((mod) => {
    const symbol = UI_MODULE_SYMBOLS[mod] ?? mod;
    return !new RegExp(`\\b${symbol}\\b`).test(UI_KIT_SOURCES);
  });
  assert.deepEqual(
    missing,
    [],
    `Unregistered UI primitive module(s) missing from /kit: ${missing.join(', ')}. Add a live specimen in app/kit/KitLab.tsx.`,
  );
});

test('every components/student/charts/* module is covered in /kit', () => {
  const chartFiles = readdirSync(join(ROOT, 'components/student/charts'))
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => f.replace(/\.tsx$/, ''))
    .sort();
  const missing = chartFiles.filter((mod) => !new RegExp(`\\b${mod}\\b`).test(UI_KIT_SOURCES));
  assert.deepEqual(
    missing,
    [],
    `Unregistered chart module(s) missing from /kit: ${missing.join(', ')}. Add a live specimen in app/kit/KitLab.tsx.`,
  );
});

test('every app/(student)/**/page.tsx route is registered in /preview/[screen]', () => {
  const studentPages = walk('app/(student)', ['.tsx'])
    .filter((rel) => rel.endsWith('/page.tsx'))
    .map((rel) => '/' + rel.slice('app/(student)/'.length, -'/page.tsx'.length))
    .sort();

  const registrySrc = readFileSync(join(ROOT, 'lib/preview-routes.ts'), 'utf8');
  const previewSrc = readFileSync(join(ROOT, 'app/(preview)/preview/[screen]/page.tsx'), 'utf8');

  const registered = new Map();
  for (const m of registrySrc.matchAll(/slug:\s*'([^']+)'[^}]*routePattern:\s*'([^']+)'/g)) {
    registered.set(m[2], m[1]);
  }

  const missingFromRegistry = studentPages.filter((route) => !registered.has(route));
  assert.deepEqual(
    missingFromRegistry,
    [],
    `Unregistered student route(s) missing from lib/preview-routes.ts: ${missingFromRegistry.join(', ')}.`,
  );

  const missingFromSwitch = studentPages.filter((route) => {
    const slug = registered.get(route);
    return !new RegExp(`case\\s+'${slug}'\\s*:`).test(previewSrc);
  });
  assert.deepEqual(
    missingFromSwitch,
    [],
    `Registered student route(s) missing a render case in app/(preview)/preview/[screen]/page.tsx: ${missingFromSwitch.join(', ')}.`,
  );
});

test('DESIGN.md stays in-repo with no external Claude artifact links', () => {
  const doc = readFileSync(join(ROOT, 'DESIGN.md'), 'utf8');
  assert.equal(/claude\.ai\/artifact/i.test(doc), false, 'DESIGN.md must not delegate component reference to external Claude artifacts.');
});

function extractMarkdownSection(doc, headingLine) {
  const levelMatch = headingLine.match(/^(#+)\s+/);
  assert.ok(levelMatch, `Invalid markdown heading: ${headingLine}`);
  const level = levelMatch[1].length;
  const lines = doc.split('\n');
  const startIdx = lines.findIndex((line) => line.trim() === headingLine.trim());
  assert.ok(startIdx !== -1, `Expected heading "${headingLine}" in DESIGN.md`);
  let endIdx = lines.length;
  const nextHeadingRe = new RegExp(`^#{1,${level}}\\s+`);
  for (let i = startIdx + 1; i < lines.length; i++) {
    if (nextHeadingRe.test(lines[i])) {
      endIdx = i;
      break;
    }
  }
  return lines.slice(startIdx + 1, endIdx).join('\n');
}

function extractTableFirstColumnIds(section) {
  const ids = [];
  for (const line of section.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;
    const cells = trimmed.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length === 0) continue;
    const match = cells[0].match(/^`([^`]+)`$/);
    if (match) ids.push(match[1]);
  }
  return ids;
}

function extractTableRowByFirstColumnId(section, id) {
  for (const line of section.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;
    const cells = trimmed.split('|').slice(1, -1).map((c) => c.trim());
    if (cells[0] === `\`${id}\``) return trimmed;
  }
  return null;
}

test('DESIGN.md UI primitives table matches components/ui/*.tsx modules', () => {
  const doc = readFileSync(join(ROOT, 'DESIGN.md'), 'utf8');
  const section = extractMarkdownSection(doc, '### UI primitives (`components/ui/*`)');
  const documented = extractTableFirstColumnIds(section);
  const documentedSet = new Set(documented);

  const diskModules = readdirSync(join(ROOT, 'components/ui'))
    .filter((f) => f.endsWith('.tsx') && f !== 'KitInteractive.tsx')
    .map((f) => f.replace(/\.tsx$/, ''))
    .sort();
  const diskSet = new Set(diskModules);

  const missing = diskModules.filter((mod) => !documentedSet.has(mod));
  const stale = documented.filter((mod) => !diskSet.has(mod));

  assert.deepEqual(
    missing,
    [],
    `Undocumented components/ui/* module(s) missing from DESIGN.md UI primitives table: ${missing.join(', ')}.`,
  );
  assert.deepEqual(
    stale,
    [],
    `Stale or removed module(s) still listed in DESIGN.md UI primitives table: ${stale.join(', ')}.`,
  );
});

test('DESIGN.md student charts table matches components/student/charts/*.tsx modules', () => {
  const doc = readFileSync(join(ROOT, 'DESIGN.md'), 'utf8');
  const section = extractMarkdownSection(doc, '### Student charts (`components/student/charts/*`)');
  const documented = extractTableFirstColumnIds(section);
  const documentedSet = new Set(documented);

  const diskCharts = readdirSync(join(ROOT, 'components/student/charts'))
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => f.replace(/\.tsx$/, ''))
    .sort();
  const diskSet = new Set(diskCharts);

  const missing = diskCharts.filter((mod) => !documentedSet.has(mod));
  const stale = documented.filter((mod) => !diskSet.has(mod));

  assert.deepEqual(
    missing,
    [],
    `Undocumented components/student/charts/* module(s) missing from DESIGN.md student charts table: ${missing.join(', ')}.`,
  );
  assert.deepEqual(
    stale,
    [],
    `Stale or removed chart module(s) still listed in DESIGN.md student charts table: ${stale.join(', ')}.`,
  );
});

test('DESIGN.md documents every BottomNav NAV_ITEMS tab label and FOCUS_PATHS entry', () => {
  const doc = readFileSync(join(ROOT, 'DESIGN.md'), 'utf8');
  const bottomNavSrc = readFileSync(join(ROOT, 'components/ui/BottomNav.tsx'), 'utf8');

  const navItemsBlock = bottomNavSrc.match(/const NAV_ITEMS[\s\S]*?=\s*\[([\s\S]*?)\];/);
  assert.ok(navItemsBlock, 'Expected NAV_ITEMS declaration in components/ui/BottomNav.tsx');
  const navLabels = [...navItemsBlock[1].matchAll(/label:\s*'([^']+)'/g)].map((m) => m[1]);
  assert.ok(navLabels.length > 0, 'Expected at least one tab label in NAV_ITEMS');

  const focusPathsBlock = bottomNavSrc.match(/const FOCUS_PATHS\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(focusPathsBlock, 'Expected FOCUS_PATHS declaration in components/ui/BottomNav.tsx');
  const focusPaths = [...focusPathsBlock[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(focusPaths.length > 0, 'Expected at least one path in FOCUS_PATHS');

  const rulesSection = extractMarkdownSection(doc, '## The five rules');
  const uiSection = extractMarkdownSection(doc, '### UI primitives (`components/ui/*`)');
  const bottomNavRow = extractTableRowByFirstColumnId(uiSection, 'BottomNav');
  const studentAppBarRow = extractTableRowByFirstColumnId(uiSection, 'StudentAppBar');
  assert.ok(bottomNavRow, 'Expected `BottomNav` row in DESIGN.md UI primitives table');
  assert.ok(studentAppBarRow, 'Expected `StudentAppBar` row in DESIGN.md UI primitives table');

  const missingTabsInRules = navLabels.filter((label) => !rulesSection.includes(`\`${label}\``));
  const missingTabsInTable = navLabels.filter((label) => !bottomNavRow.includes(`\`${label}\``));
  assert.deepEqual(
    missingTabsInRules,
    [],
    `BottomNav NAV_ITEMS tab label(s) missing from DESIGN.md "The five rules": ${missingTabsInRules.join(', ')}.`,
  );
  assert.deepEqual(
    missingTabsInTable,
    [],
    `BottomNav NAV_ITEMS tab label(s) missing from DESIGN.md BottomNav row: ${missingTabsInTable.join(', ')}.`,
  );

  const missingFocusInRules = focusPaths.filter((path) => !rulesSection.includes(`\`${path}\``));
  const missingFocusInTable = focusPaths.filter((path) => !studentAppBarRow.includes(`\`${path}\``));
  assert.deepEqual(
    missingFocusInRules,
    [],
    `BottomNav FOCUS_PATHS entry/entries missing from DESIGN.md "The five rules": ${missingFocusInRules.join(', ')}.`,
  );
  assert.deepEqual(
    missingFocusInTable,
    [],
    `BottomNav FOCUS_PATHS entry/entries missing from DESIGN.md StudentAppBar row: ${missingFocusInTable.join(', ')}.`,
  );
});

test('DESIGN.md student route count matches app/(student)/**/page.tsx', () => {
  const doc = readFileSync(join(ROOT, 'DESIGN.md'), 'utf8');
  const section = extractMarkdownSection(doc, '## Component specs & states');
  const intro = section.split('\n### ')[0];
  const match = intro.match(/\b(\d+)\s+student\s+routes\b/i);
  assert.ok(match, 'Expected "<N> student routes" count in DESIGN.md "Component specs & states" section');

  const studentPages = walk('app/(student)', ['.tsx']).filter((rel) => rel.endsWith('/page.tsx'));
  assert.equal(
    Number(match[1]),
    studentPages.length,
    `DESIGN.md documents ${match[1]} student routes, but app/(student)/**/page.tsx has ${studentPages.length}. Update DESIGN.md to match.`,
  );
});

const COMPOSITED_PROPS = new Set(['transform', 'opacity', 'none']);
const SHEET_DISCRETE_PROPS = new Set(['display', 'overlay']);
const DETAILS_CONTENT_PROPS = new Set(['block-size', 'content-visibility']);
// Ratchet: remaining raw duration literals (infinite loading indicators ui-spin and ui-nav-pending).
// Never raise this; use var(--dur-fast), var(--dur-base), or var(--dur-slow) for UI motion.
const MAX_RAW_DURATION = 2;

function splitTopLevel(value) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      parts.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(value.slice(start).trim());
  return parts.filter(Boolean);
}

function allowedTransitionProps(selectorList, supportsStack) {
  const selectors = splitTopLevel(selectorList);
  if (selectors.length === 0) return COMPOSITED_PROPS;
  const allSheet = selectors.every((s) => /^\.ui-sheet(?:::backdrop)?$/.test(s));
  if (allSheet) return new Set([...COMPOSITED_PROPS, ...SHEET_DISCRETE_PROPS]);
  const hasDetailsSupports = supportsStack.some(
    (cond) => /interpolate-size\s*:\s*allow-keywords/.test(cond) && /selector\(\s*::details-content\s*\)/.test(cond),
  );
  const allDetailsContent = selectors.every((s) => /(?:^|[\s>+~])(?:[a-zA-Z0-9_.*#[\]="':-]+)?::details-content$/.test(s));
  if (hasDetailsSupports && allDetailsContent) {
    return new Set([...COMPOSITED_PROPS, ...DETAILS_CONTENT_PROPS]);
  }
  return COMPOSITED_PROPS;
}

function findDisallowedTransitions(css, rel = '<inline>', supportsStack = []) {
  const hits = [];
  const transRe = /(?:^|[;{\s])(transition(?:-property)?)\s*:\s*([^;}]+)/g;
  for (const {prelude, body} of parseTopLevelBlocks(css)) {
    const trimmed = prelude.replace(/^[\s;]+/, '').trim();
    if (trimmed.startsWith('@keyframes') || trimmed.startsWith('@-webkit-keyframes')) continue;
    if (trimmed.startsWith('@')) {
      const nextSupports = trimmed.startsWith('@supports') ? [...supportsStack, trimmed] : supportsStack;
      hits.push(...findDisallowedTransitions(body, rel, nextSupports));
      continue;
    }
    const allowed = allowedTransitionProps(trimmed, supportsStack);
    for (const m of body.matchAll(transRe)) {
      const prop = m[1];
      const val = m[2].trim();
      for (const item of splitTopLevel(val)) {
        const target = item.split(/\s+/)[0];
        if (!allowed.has(target)) {
          hits.push(`${rel} (${trimmed}): ${prop}: ${val}`);
          break;
        }
      }
    }
  }
  return hits;
}

test('motion duration and easing tokens are defined in globals.css', () => {
  const globals = readFileSync(join(ROOT, 'app/globals.css'), 'utf8');
  const at = globals.indexOf('/* ---------- Base ---------- */');
  const tokens = globals.slice(0, at);
  for (const name of ['--dur-fast', '--dur-base', '--dur-slow', '--ease-out']) {
    assert.match(tokens, new RegExp(`${name}\\s*:`), `Missing motion token ${name} in app/globals.css`);
  }
});

test('student transitions animate only composited properties (transform, opacity) with scoped top-layer and disclosure exceptions', () => {
  const hits = [];
  for (const rel of CSS) {
    if (CSS_COLOUR_ALLOW.has(rel)) continue;
    const body = stripComments(cssBody(rel));
    hits.push(...findDisallowedTransitions(body, rel));
  }
  assert.deepEqual(
    hits,
    [],
    'Student transitions must animate only transform or opacity (DESIGN.md), except discrete display/overlay on .ui-sheet(::backdrop) and feature-gated block-size/content-visibility on ::details-content:\n' +
      hits.join('\n'),
  );

  // Verify the narrowly scoped allowlist rejects arbitrary non-composited transitions.
  assert.equal(
    findDisallowedTransitions('.student-card { transition: display var(--dur-base) var(--ease-out); }').length,
    1,
    'Rejects display transition on arbitrary student selector',
  );
  assert.equal(
    findDisallowedTransitions('.student-card { transition: block-size var(--dur-base) var(--ease-out); }').length,
    1,
    'Rejects block-size transition on arbitrary student selector',
  );
  assert.equal(
    findDisallowedTransitions('details::details-content { transition: block-size var(--dur-base) var(--ease-out); }').length,
    1,
    'Rejects un-gated ::details-content block-size transition outside @supports',
  );
  assert.equal(
    findDisallowedTransitions('.ui-sheet { transition: width var(--dur-base) var(--ease-out); }').length,
    1,
    'Rejects arbitrary non-composited property on .ui-sheet',
  );
});

test('off-token duration values in student stylesheets do not grow', () => {
  const hits = [];
  const re = /(?:^|[;{\s])((?:transition|animation)(?:-duration)?)\s*:\s*([^;}]+)/g;
  const timeRe = /\b\d*\.?\d+(?:ms|s)\b/g;
  for (const rel of CSS) {
    if (CSS_COLOUR_ALLOW.has(rel)) continue;
    // Allowlist the existing .recall-pen-draw SVG stroke signature (app/globals.css).
    const body = stripComments(cssBody(rel)).replace(/\.recall-pen-draw(?:--s\d+)?\s*\{[^}]*\}/g, '');
    for (const m of body.matchAll(re)) {
      const prop = m[1];
      const val = m[2].trim();
      for (const t of val.match(timeRe) ?? []) {
        // Ignore zero durations and the 0.01ms prefers-reduced-motion kill switch.
        if (/^0(?:\.01)?m?s$/.test(t)) continue;
        hits.push(`${rel}: ${prop}: ${val}`);
      }
    }
  }
  assert.ok(
    hits.length <= MAX_RAW_DURATION,
    `${hits.length} off-token duration values (limit ${MAX_RAW_DURATION}). Use var(--dur-fast), var(--dur-base), or var(--dur-slow):\n` +
      hits.join('\n'),
  );
});

test('no duplicate custom properties in root light token blocks', () => {
  const blocks = parseTopLevelBlocks(tokenBlock());
  const seen = new Set();
  const duplicates = [];
  for (const {prelude, body} of blocks) {
    if (prelude.startsWith('@media')) continue;
    if (!/(^|,)\s*(:root|\[data-theme="light"\])\s*(,|$)/.test(prelude)) continue;
    for (const prop of declaredCustomProps(body)) {
      if (seen.has(prop)) duplicates.push(prop);
      seen.add(prop);
    }
  }
  assert.deepEqual(duplicates, [], `Duplicate root light token(s) in app/globals.css: ${duplicates.join(', ')}`);
});

test('dark-mode parity for every --shadow-* token', () => {
  const blocks = parseTopLevelBlocks(tokenBlock());
  const lightShadows = new Set();
  const darkAttrShadows = new Set();
  const darkMediaShadows = new Set();

  for (const {prelude, body} of blocks) {
    if (!prelude.startsWith('@media') && /(^|,)\s*(:root|\[data-theme="light"\])\s*(,|$)/.test(prelude)) {
      for (const prop of declaredCustomProps(body)) {
        if (prop.startsWith('--shadow-')) lightShadows.add(prop);
      }
    } else if (!prelude.startsWith('@media') && /\[data-theme="dark"\]/.test(prelude)) {
      for (const prop of declaredCustomProps(body)) {
        if (prop.startsWith('--shadow-')) darkAttrShadows.add(prop);
      }
    } else if (/^@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)/.test(prelude)) {
      for (const prop of declaredCustomProps(body)) {
        if (prop.startsWith('--shadow-')) darkMediaShadows.add(prop);
      }
    }
  }

  assert.ok(lightShadows.size > 0, 'Expected at least one --shadow-* token in light root block');
  const missingAttr = [...lightShadows].filter((p) => !darkAttrShadows.has(p));
  const missingMedia = [...lightShadows].filter((p) => !darkMediaShadows.has(p));
  assert.deepEqual(missingAttr, [], `Missing [data-theme="dark"] overrides for: ${missingAttr.join(', ')}`);
  assert.deepEqual(missingMedia, [], `Missing @media (prefers-color-scheme: dark) overrides for: ${missingMedia.join(', ')}`);
});

test('no untokenized z-index declarations in student CSS', () => {
  const hits = [];
  for (const rel of CSS) {
    if (CSS_COLOUR_ALLOW.has(rel)) continue;
    for (const m of stripComments(cssBody(rel)).matchAll(/z-index\s*:\s*([^;}]+)/g)) {
      const val = m[1].trim();
      if (!Z_INDEX_OK.test(val)) hits.push(`${rel}: z-index: ${val}`);
    }
  }
  assert.deepEqual(hits, [], 'Use a --z-* stacking token instead:\n' + hits.join('\n'));
});

test('box-shadow declarations use canonical shadow or hairline ring tokens', () => {
  const hits = [];
  for (const rel of CSS) {
    if (CSS_COLOUR_ALLOW.has(rel)) continue;
    for (const m of stripComments(cssBody(rel)).matchAll(/box-shadow\s*:\s*([^;}]+)/g)) {
      const val = m[1].trim();
      if (!SHADOW_OK.test(val)) hits.push(`${rel}: box-shadow: ${val}`);
    }
  }
  assert.deepEqual(hits, [], 'Use var(--shadow-*), var(--ring-*), or none instead:\n' + hits.join('\n'));
});

test('TSX inline style overrides do not grow and migrated views have zero', () => {
  let total = 0;
  for (const rel of TSX) {
    if (INLINE_STYLE_ALLOW.has(rel)) continue;
    const text = readFileSync(join(ROOT, rel), 'utf8');
    const n = [...text.matchAll(/style=\{\{/g)].length;
    total += n;
    if (ZERO_INLINE_STYLE_FILES.includes(rel)) {
      assert.equal(n, 0, `${rel} must have 0 inline style={{...}} overrides (found ${n})`);
    }
  }
  assert.ok(total <= MAX_INLINE_STYLES, `${total} TSX inline style={{...}} overrides (limit ${MAX_INLINE_STYLES}). Move static styles to CSS classes.`);
  assert.equal(
    total,
    MAX_INLINE_STYLES,
    `${total} TSX inline style={{...}} overrides is below MAX_INLINE_STYLES (${MAX_INLINE_STYLES}). Lower MAX_INLINE_STYLES to ${total} in tests/design-tokens.test.mjs so ratchet slack never reopens.`,
  );
});

test('no undefined var(--...) token references in CSS or TSX', () => {
  const defined = new Set();
  for (const rel of CSS) {
    const text = stripComments(readFileSync(join(ROOT, rel), 'utf8'));
    for (const m of text.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)) defined.add(m[1]);
  }
  for (const rel of TSX) {
    const text = readFileSync(join(ROOT, rel), 'utf8');
    for (const m of text.matchAll(/['"](--[a-zA-Z0-9_-]+)['"]\s*:/g)) defined.add(m[1]);
    for (const m of text.matchAll(/variable\s*:\s*['"](--[a-zA-Z0-9_-]+)['"]/g)) defined.add(m[1]);
  }

  const missing = [];
  for (const rel of CSS) {
    if (CSS_COLOUR_ALLOW.has(rel)) continue;
    const text = stripComments(readFileSync(join(ROOT, rel), 'utf8'));
    for (const m of text.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)/g)) {
      if (!defined.has(m[1])) missing.push(`${rel}: ${m[1]}`);
    }
  }
  for (const rel of TSX) {
    const text = readFileSync(join(ROOT, rel), 'utf8');
    for (const m of text.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)(?=\s*[,)])/g)) {
      if (!defined.has(m[1])) missing.push(`${rel}: ${m[1]}`);
    }
  }
  assert.deepEqual(missing, [], 'Undefined CSS custom property reference(s):\n' + missing.join('\n'));
});

function parseVars(block) {
  const vars = {};
  for (const m of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    vars[m[1]] = m[2].trim();
  }
  return vars;
}

function resolveVar(vars, name, seen = new Set()) {
  if (seen.has(name)) throw new Error(`Circular CSS variable reference: ${name}`);
  seen.add(name);
  const raw = vars[name];
  assert.ok(raw, `Missing token ${name}`);
  const ref = raw.match(/^var\((--[\w-]+)\)$/);
  return ref ? resolveVar(vars, ref[1], seen) : raw;
}

function relativeLuminance(hex) {
  const m = hex.match(/^#([0-9a-fA-F]{6})$/);
  assert.ok(m, `Expected 6-digit hex colour, got ${hex}`);
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test('control border and chart tokens meet WCAG 2.2 1.4.11 (3:1 non-text contrast)', () => {
  const globals = readFileSync(join(ROOT, 'app/globals.css'), 'utf8');
  const tokens = stripComments(globals.slice(0, globals.indexOf('/* ---------- Base ---------- */')));

  const lightMatch = tokens.match(/:root,\s*\[data-theme="light"\]\s*\{([^}]*)\}/);
  const darkMatch = tokens.match(/\n\[data-theme="dark"\]\s*\{([^}]*)\}/);
  const sysDarkMatch = tokens.match(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)\s*\{([^}]*)\}/);
  const hcMatch = tokens.match(/@media\s*\(prefers-contrast:\s*more\)\s*\{([\s\S]*?)\n\}/);

  assert.ok(lightMatch, 'Found light theme token block');
  assert.ok(darkMatch, 'Found explicit dark theme token block');
  assert.ok(sysDarkMatch, 'Found system dark theme token block');
  assert.ok(hcMatch, 'Found prefers-contrast: more token block');

  const hcLightMatch = hcMatch[1].match(/:root,\s*\[data-theme="light"\]\s*\{([^}]*)\}/);
  const hcDarkMatch = hcMatch[1].match(/\[data-theme="dark"\]\s*\{([^}]*)\}/);
  const hcSysDarkMatch = hcMatch[1].match(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)\s*\{([^}]*)\}/);
  assert.ok(hcLightMatch, 'Found high-contrast light overrides');
  assert.ok(hcDarkMatch, 'Found high-contrast dark overrides');
  assert.ok(hcSysDarkMatch, 'Found high-contrast system dark overrides');

  const hcDarkOverrides = parseVars(hcDarkMatch[1]);
  const hcSysDarkOverrides = parseVars(hcSysDarkMatch[1]);
  assert.deepEqual(
    hcSysDarkOverrides,
    hcDarkOverrides,
    'High-contrast OS dark (:root:not([data-theme="light"])) tokens must exactly match [data-theme="dark"] high-contrast tokens',
  );

  const light = parseVars(lightMatch[1]);
  const dark = parseVars(darkMatch[1]);
  const sysDark = parseVars(sysDarkMatch[1]);
  const hcLight = {...light, ...parseVars(hcLightMatch[1])};
  const hcDark = {...dark, ...hcDarkOverrides};
  const hcSysDark = {...sysDark, ...hcSysDarkOverrides};

  const themes = [
    ['light', light],
    ['dark', dark],
    ['system-dark', sysDark],
    ['high-contrast-light', hcLight],
    ['high-contrast-dark', hcDark],
    ['high-contrast-system-dark', hcSysDark],
  ];

  const fgTokens = ['--control-border', '--chart-hold', '--chart-unseen'];
  const bgTokens = ['--bg', '--surface', '--surface-2'];

  for (const [themeName, vars] of themes) {
    for (const fg of fgTokens) {
      const fgHex = resolveVar(vars, fg);
      for (const bg of bgTokens) {
        const bgHex = resolveVar(vars, bg);
        const ratio = contrastRatio(fgHex, bgHex);
        assert.ok(
          ratio >= 3.0,
          `${themeName}: ${fg} (${fgHex}) on ${bg} (${bgHex}) has contrast ${ratio.toFixed(2)}:1 (< 3.00:1)`,
        );
      }
    }
  }
  // Verify .rd-switch off-state track uses --control-border and thumb uses --surface.
  const screensCss = stripComments(readFileSync(join(ROOT, 'app/styles/redesign-screens.css'), 'utf8'));
  const switchBlock = screensCss.match(/\.rd-switch\s*\{([^}]*)\}/);
  const thumbBlock = screensCss.match(/\.rd-switch__thumb\s*\{([^}]*)\}/);
  assert.ok(switchBlock && /background\s*:\s*var\(--control-border\)/.test(switchBlock[1]), '.rd-switch uses var(--control-border) for off-state track');
  assert.ok(thumbBlock && /background\s*:\s*var\(--surface\)/.test(thumbBlock[1]), '.rd-switch__thumb uses var(--surface)');
});

// Recursively extract selector rules (descending into @media / @supports / @layer blocks).
function extractCssRules(css, out = []) {
  for (const {prelude, body} of parseTopLevelBlocks(css)) {
    if (/^@(?:media|supports|layer|container)\b/i.test(prelude)) {
      extractCssRules(body, out);
    } else if (!prelude.startsWith('@')) {
      const selectors = splitTopLevel(prelude.replace(/\s+/g, ' '));
      out.push({selectors, body});
    }
  }
  return out;
}

const FORM_CONTROL_SELECTOR =
  /(?:^|[\s>+~,(])(?:input|select|textarea|button)(?=$|[\s>+~,.#:\[])|(?:^|[._-])(?:input|select|textarea|search|btn|button|chip|key|cell|segmented|seg-btn|toggle|tab)(?=$|[\s>+~,.#:\[_-])/i;
const LOW_CONTRAST_BORDER =
  /border(?:-(?:color|top|right|bottom|left))?\s*:[^;]*\bvar\(\s*--line(?:-strong)?\s*\)/i;
const OUTLINE_NONE = /(?:^|[;\s])outline\s*:\s*(?:none|0(?:px)?)\b/i;
const VISIBLE_OUTLINE = /(?:^|[;\s])outline\s*:\s*(?!(?:none|0(?:px)?)\b)[^;]+/i;

// Non-interactive decorative chips/cells whose hairline borders are exempt from WCAG 2.2 SC 1.4.11.
const NON_INTERACTIVE_CONTROL_BORDER_ALLOW = new Set([
  '.kit-swatch__chip',
  '.register__cell[data-s="unseen"]',
  '.receipt-chip',
  '.mp-cal__cell',
]);

// Composite-wrapper inputs whose outer container renders :focus-within { outline: 2px solid var(--focus) }.
const OUTLINE_NONE_COMPOSITE_ALLOW = new Set(['.rd-bank-search__input']);

function findLowContrastControlBorders(css, rel) {
  const hits = [];
  for (const {selectors, body} of extractCssRules(stripComments(css))) {
    if (!LOW_CONTRAST_BORDER.test(body)) continue;
    for (const sel of selectors) {
      if (/:disabled\b/i.test(sel)) continue;
      if (NON_INTERACTIVE_CONTROL_BORDER_ALLOW.has(sel)) continue;
      if (FORM_CONTROL_SELECTOR.test(sel)) {
        const decl = body.match(LOW_CONTRAST_BORDER)?.[0]?.trim() ?? '';
        hits.push(`${rel}: ${sel} { ${decl} }`);
      }
    }
  }
  return hits;
}

function findUnguardedOutlineNone(css, rel) {
  const rules = extractCssRules(stripComments(css));
  // Collect base selectors that have an explicit :focus-visible rule restoring a visible outline.
  const restoredFocusVisible = new Set();
  for (const {selectors, body} of rules) {
    if (!VISIBLE_OUTLINE.test(body)) continue;
    for (const sel of selectors) {
      if (/:focus-visible\b/.test(sel)) {
        restoredFocusVisible.add(sel.replace(/:focus-visible\b/, ''));
      }
    }
  }

  const hits = [];
  for (const {selectors, body} of rules) {
    if (!OUTLINE_NONE.test(body)) continue;
    for (const sel of selectors) {
      if (/:focus-visible\b/.test(sel)) {
        hits.push(`${rel}: ${sel} suppresses :focus-visible outline`);
      } else if (/:focus\b/.test(sel)) {
        const base = sel.replace(/:focus\b/, '');
        if (!restoredFocusVisible.has(base) && !OUTLINE_NONE_COMPOSITE_ALLOW.has(base)) {
          hits.push(`${rel}: ${sel} sets outline: none/0 without a paired :focus-visible outline`);
        }
      } else if (!OUTLINE_NONE_COMPOSITE_ALLOW.has(sel)) {
        hits.push(`${rel}: ${sel} sets outline: none/0 outside composite-wrapper allowlist`);
      }
    }
  }
  return hits;
}

test('form controls use --control-border instead of low-contrast --line tokens', () => {
  const hits = [];
  for (const rel of CSS) {
    if (CSS_COLOUR_ALLOW.has(rel)) continue;
    hits.push(...findLowContrastControlBorders(cssBody(rel), rel));
  }
  assert.deepEqual(
    hits,
    [],
    'Form-control borders must use var(--control-border) (>= 3:1 contrast) instead of var(--line) or var(--line-strong):\n' +
      hits.join('\n'),
  );

  // Verify composite search container declares --control-border and preserves its :focus-within outline.
  const screensCss = stripComments(readFileSync(join(ROOT, 'app/styles/redesign-screens.css'), 'utf8'));
  const searchBlock = screensCss.match(/\.rd-bank-search\s*\{([^}]*)\}/);
  const searchFocusBlock = screensCss.match(/\.rd-bank-search:focus-within\s*\{([^}]*)\}/);
  assert.ok(
    searchBlock && /border\s*:\s*1px solid var\(--control-border\)/.test(searchBlock[1]),
    '.rd-bank-search declares border: 1px solid var(--control-border)',
  );
  assert.ok(
    searchFocusBlock && /outline\s*:\s*2px solid var\(--focus\)/.test(searchFocusBlock[1]),
    '.rd-bank-search:focus-within declares outline: 2px solid var(--focus)',
  );

  // Verify .mp-palette__cell[data-current="true"] does not duplicate global :focus-visible outline.
  const globalsCss = stripComments(readFileSync(join(ROOT, 'app/globals.css'), 'utf8'));
  const currentCellBlock = globalsCss.match(/\.mp-palette__cell\[data-current="true"\]\s*\{([^}]*)\}/);
  assert.ok(currentCellBlock, 'Found .mp-palette__cell[data-current="true"] rule');
  assert.doesNotMatch(
    currentCellBlock[1],
    /\boutline\s*:/i,
    '.mp-palette__cell[data-current="true"] must not declare outline (reserved for :focus-visible)',
  );
  assert.match(
    currentCellBlock[1],
    /box-shadow\s*:\s*var\(--ring-current\)/,
    '.mp-palette__cell[data-current="true"] declares an ink ring',
  );
});

test('focus rules do not suppress keyboard outlines with unguarded outline: none/0', () => {
  const hits = [];
  for (const rel of CSS) {
    if (CSS_COLOUR_ALLOW.has(rel)) continue;
    hits.push(...findUnguardedOutlineNone(cssBody(rel), rel));
  }
  assert.deepEqual(
    hits,
    [],
    'Do not use outline: none or outline: 0 on focus rules without a paired :focus-visible outline or composite-wrapper allowlist:\n' +
      hits.join('\n'),
  );
});

test('CSS contrast and focus-outline guards reject regression fixtures', () => {
  const lowContrastFixture = `
    .custom-input { border: 1px solid var(--line-strong); }
    .filter-box select { border: 1px solid var(--line); }
    .custom-btn { border: 1px solid var(--line); }
    .custom-chip { border: 1px solid var(--line-strong); }
    .calc-key { border: 1px solid var(--line); }
    .palette-cell { border: 1px solid var(--line-strong); }
    .mode-segmented { border: 1px solid var(--line); }
    .safe-input { border: 1px solid var(--control-border); }
    .safe-btn:disabled { border-color: var(--line); }
  `;
  const borderHits = findLowContrastControlBorders(lowContrastFixture, 'fixture.css');
  assert.equal(borderHits.length, 7, `Expected 7 border violations, got: ${borderHits.join(', ')}`);

  const outlineFixture = `
    .custom-input:focus { outline: none; border-color: var(--accent); }
    .custom-btn:focus-visible { outline: 0; }
    .paired-heading:focus { outline: none; }
    .paired-heading:focus-visible { outline: 2px solid var(--focus); }
    .rd-bank-search__input { outline: none; }
  `;
  const outlineHits = findUnguardedOutlineNone(outlineFixture, 'fixture.css');
  assert.equal(outlineHits.length, 2, `Expected 2 outline violations, got: ${outlineHits.join(', ')}`);
});
test('public/help-tour/index.html declares color-scheme and dark-mode background', () => {
  const html = readFileSync(join(ROOT, 'public/help-tour/index.html'), 'utf8');
  assert.match(html, /color-scheme\s*:\s*light\s+dark\s*;/, 'public/help-tour/index.html must declare color-scheme: light dark');
  assert.match(
    html,
    /@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)\s*\{[\s\S]*?background\s*:/,
    'public/help-tour/index.html must define a prefers-color-scheme: dark background rule',
  );
});

test('forced-colors stylesheet is imported last, scoped to @media (forced-colors: active), and covers interactive cues', () => {
  const layoutSrc = readFileSync(join(ROOT, 'app/layout.tsx'), 'utf8');
  const screensIdx = layoutSrc.indexOf("import './styles/redesign-screens.css';");
  const forcedIdx = layoutSrc.indexOf("import './styles/forced-colors.css';");
  assert.ok(screensIdx !== -1, 'app/layout.tsx imports ./styles/redesign-screens.css');
  assert.ok(forcedIdx !== -1, 'app/layout.tsx imports ./styles/forced-colors.css');
  assert.ok(forcedIdx > screensIdx, 'app/styles/forced-colors.css must be imported after app/styles/redesign-screens.css');

  const forcedCss = stripComments(readFileSync(join(ROOT, 'app/styles/forced-colors.css'), 'utf8')).trim();
  const topBlocks = parseTopLevelBlocks(forcedCss);
  assert.ok(topBlocks.length > 0, 'app/styles/forced-colors.css must define at least one @media (forced-colors: active) block');
  for (const {prelude} of topBlocks) {
    assert.match(
      prelude,
      /^@media\s*\(\s*forced-colors\s*:\s*active\s*\)$/,
      `All rules in app/styles/forced-colors.css must be wrapped in @media (forced-colors: active) (found: ${prelude})`,
    );
  }
  assert.equal(/!important\b/i.test(forcedCss), false, 'app/styles/forced-colors.css must not use !important');

  const forcedBody = topBlocks.map((b) => b.body).join('\n');
  const requiredSelectors = [
    // Switches
    '.rd-switch',
    '.rd-switch--on',
    '.rd-switch__thumb',
    '.student-switch input',
    '.student-switch input:checked',
    '.student-switch input::after',
    // Active navigation
    '.ui-topnav__link[aria-current="page"]',
    // Selection, graded, focus, and matrix states
    '.onboard-card[data-selected="true"]',
    '.ui-option[data-state="selected"]',
    '.ui-option[data-state="correct"]',
    '.ui-option[data-state="wrong"][data-ringed-wrong="true"]',
    '.mp-palette__cell[data-marked="true"]',
    '.student-result[data-active="true"]',
    '.rd-log-input:focus-visible',
    '.rd-bulk-textarea:focus-visible',
    '.key[data-s="wrong"]',
    '.key[data-s="unseen"]',
    '.concepts__sq[data-s="unseen"]',
    '.sk-bank-tab--active',
    '.h2-treemap__link:hover .h2-treemap__tile',
    // Progress indicators and due tiles
    '.ui-progress',
    '.ui-progress__bar',
    '.q2-header__bar',
    '.q2-header__bar-fill',
    '.q2-header__seg',
    '.h2-treemap__tile',
    '.h2-treemap__tile--due',
  ];
  const missingSelectors = requiredSelectors.filter((sel) => !forcedBody.includes(sel));
  assert.deepEqual(
    missingSelectors,
    [],
    `app/styles/forced-colors.css is missing @media (forced-colors: active) coverage for:\n${missingSelectors.join('\n')}`,
  );
});

const INTERACTIVE_CONTROL_SELECTOR =
  /(?:^|[\s>+~,(])(?:button|input|select|textarea)(?=$|[\s>+~,.#:\[])|(?:^|[._-])(?:btn|button|chip|seg-btn|segmented__item|dismiss|undo|select|input|textarea|action-banner__link)(?=$|[\s>+~,.#:\[_-])/i;
const NON_INTERACTIVE_SUBELEMENT =
  /(?:__)(?:label|hint|error|icon|count|sub|meta|head|row|grid|field|unit|controls|message)\b/i;

// Frozen legacy exceptions outside the four migrated surfaces; never add new entries, remove as migrated.
const LEGACY_SMALL_CONTROL_FONT_ALLOW = new Set([
  'app/globals.css::.ui-chip--compact',
  'app/globals.css::.signout button',
  'app/globals.css::.kit-theme-switch__btn',
  'app/globals.css::.kit-routes-chip',
  'app/styles/redesign-question.css::.q2-reading__segmented .ui-segmented__item',
  'app/styles/redesign-screens.css::.rd-bank-hub > .ui-segmented > .ui-segmented__item',
  'app/styles/redesign-screens.css::.rd-log-summary__btn',
]);

const LEGACY_SHORT_CONTROL_HEIGHT_ALLOW = new Set([
  'app/globals.css::.ui-segmented--compact .ui-segmented__item',
  'app/globals.css::.ui-chip--compact',
  'app/globals.css::.check input',
  'app/globals.css::.kit-swatch__chip',
  'app/globals.css::.student-switch input',
  'app/globals.css::.miss__chip',
  'app/styles/redesign-screens.css::.rd-log-summary__btn',
  'app/styles/redesign-screens.css::.rd-set-select',
  'app/styles/redesign-screens.css::.rd-reset-check input',
  'app/styles/redesign-screens.css::.rd-bulk-field--select .ui-input',
  'app/styles/redesign-screens.css::.rd-bulk-select',
]);

const ZERO_RAW_UI_BUTTON_FILES = [
  'components/student/HomeExamSetup.tsx',
  'components/student/SessionActionBanner.tsx',
  'components/student/SettingsForm.tsx',
  'components/student/SetBuilder.tsx',
];

// Frozen legacy counts for untouched files; never add new entries or raise counts.
const LEGACY_RAW_UI_BUTTON_MAX = new Map([
  ['components/student/BankHub.tsx', 1],
  ['components/student/CalibrationCoach.tsx', 2],
  ['components/student/MockExamFlow.tsx', 9],
]);

function isInteractiveControlSelector(sel) {
  return (
    INTERACTIVE_CONTROL_SELECTOR.test(sel) &&
    !sel.includes('::') &&
    !NON_INTERACTIVE_SUBELEMENT.test(sel)
  );
}

function findUndersizedControlFontSizes(css, rel, allowlist = new Set()) {
  const hits = [];
  for (const {selectors, body} of extractCssRules(stripComments(css))) {
    const fsMatch = body.match(/(?:^|[;\s])font-size\s*:\s*([^;}]+)/i);
    if (!fsMatch) continue;
    const val = fsMatch[1].trim();
    const px = val.match(/^(\d+(?:\.\d+)?)px$/);
    const isSmall = (px && parseFloat(px[1]) < 14) || /^var\(\s*--text-(?:xs|meta|caption|2xs)\s*\)$/.test(val);
    if (!isSmall) continue;
    for (const sel of selectors) {
      if (!isInteractiveControlSelector(sel)) continue;
      if (allowlist.has(`${rel}::${sel}`)) continue;
      hits.push(`${rel}: ${sel} { font-size: ${val} }`);
    }
  }
  return hits;
}

function findUndersizedControlHeights(css, rel, allowlist = new Set()) {
  const hits = [];
  for (const {selectors, body} of extractCssRules(stripComments(css))) {
    const heightMatches = [...body.matchAll(/(?:^|[;\s])((?:min-)?height)\s*:\s*(\d+(?:\.\d+)?)px/gi)];
    const shortMatch = heightMatches.find((m) => parseFloat(m[2]) < 44);
    if (!shortMatch) continue;
    for (const sel of selectors) {
      if (!isInteractiveControlSelector(sel)) continue;
      if (allowlist.has(`${rel}::${sel}`)) continue;
      hits.push(`${rel}: ${sel} { ${shortMatch[1]}: ${shortMatch[2]}px }`);
    }
  }
  return hits;
}

function findRawUiPrimitiveButtons(tsx, rel) {
  const hits = [];
  const re = /<button\b[^>]*className=(?:"[^"]*\bui-(?:btn|chip)\b[^"]*"|\{[^}]*\bui-(?:btn|chip)\b[^}]*\})/gs;
  for (const m of tsx.matchAll(re)) {
    const line = tsx.slice(0, m.index).split('\n').length;
    hits.push(`${rel}:${line}: ${m[0].replace(/\s+/g, ' ')}`);
  }
  return hits;
}

test('interactive controls keep >= 14px font-size floor (DESIGN.md)', () => {
  const hits = [];
  for (const rel of CSS) {
    if (CSS_COLOUR_ALLOW.has(rel)) continue;
    hits.push(...findUndersizedControlFontSizes(cssBody(rel), rel, LEGACY_SMALL_CONTROL_FONT_ALLOW));
  }
  assert.deepEqual(
    hits,
    [],
    'Interactive controls must use >= 14px font-size (DESIGN.md). Migrate to components/ui/ primitives instead:\n' +
      hits.join('\n'),
  );
});

test('interactive controls keep >= 44px target height floor (DESIGN.md)', () => {
  const hits = [];
  for (const rel of CSS) {
    if (CSS_COLOUR_ALLOW.has(rel)) continue;
    hits.push(...findUndersizedControlHeights(cssBody(rel), rel, LEGACY_SHORT_CONTROL_HEIGHT_ALLOW));
  }
  assert.deepEqual(
    hits,
    [],
    'Interactive controls must keep >= 44px height/min-height (DESIGN.md). Migrate to components/ui/ primitives instead:\n' +
      hits.join('\n'),
  );
});

test('no new raw .ui-btn or .ui-chip <button> elements outside components/ui/', () => {
  const violations = [];
  for (const rel of TSX) {
    if (rel.startsWith('components/ui/')) continue;
    const text = readFileSync(join(ROOT, rel), 'utf8');
    const hits = findRawUiPrimitiveButtons(text, rel);
    if (ZERO_RAW_UI_BUTTON_FILES.includes(rel)) {
      assert.equal(
        hits.length,
        0,
        `${rel} must have 0 raw .ui-btn/.ui-chip <button> elements (found ${hits.length}):\n${hits.join('\n')}`,
      );
      continue;
    }
    const max = LEGACY_RAW_UI_BUTTON_MAX.get(rel) ?? 0;
    if (hits.length > max) {
      violations.push(`${rel}: found ${hits.length} raw .ui-btn/.ui-chip <button> element(s) (limit ${max}):\n${hits.join('\n')}`);
    }
  }
  assert.deepEqual(
    violations,
    [],
    'Use Button or Chip from components/ui/ instead of raw <button className="ui-btn|ui-chip">:\n' +
      violations.join('\n'),
  );
});

test('interactive control floor and primitive-adoption guards pass valid fixtures and reject regressions', () => {
  const validCss = `
    .my-btn { font-size: 14px; min-height: 44px; }
    .my-input { font-size: 16px; min-height: 44px; }
    .my-field__label { font-size: 12px; }
    .my-meta { font-size: var(--text-meta); height: 20px; }
  `;
  assert.deepEqual(findUndersizedControlFontSizes(validCss, 'valid.css'), [], 'Accepts >= 14px controls and non-interactive labels');
  assert.deepEqual(findUndersizedControlHeights(validCss, 'valid.css'), [], 'Accepts >= 44px controls and non-interactive meta');

  const badFontCss = `
    .custom-btn { font-size: 13px; }
    .custom-chip { font-size: var(--text-xs); }
    .custom-select { font-size: var(--text-meta); }
  `;
  const fontHits = findUndersizedControlFontSizes(badFontCss, 'bad-font.css');
  assert.equal(fontHits.length, 3, `Expected 3 sub-14px font violations, got: ${fontHits.join(', ')}`);

  const badHeightCss = `
    .custom-dismiss { width: 24px; height: 24px; }
    .custom-input { height: 38px; }
    .custom-btn { min-height: 36px; }
  `;
  const heightHits = findUndersizedControlHeights(badHeightCss, 'bad-height.css');
  assert.equal(heightHits.length, 3, `Expected 3 sub-44px height violations, got: ${heightHits.join(', ')}`);

  const validTsx = `
    export function Good() {
      return (
        <div>
          <Button variant="primary">Save plan</Button>
          <Chip selected>60 min</Chip>
          <button type="button" className="custom-trigger">Toggle</button>
        </div>
      );
    }
  `;
  assert.deepEqual(findRawUiPrimitiveButtons(validTsx, 'Good.tsx'), [], 'Accepts Button/Chip primitives and non-primitive buttons');

  const badTsx = `
    export function Bad() {
      return (
        <div>
          <button type="button" className="ui-btn ui-btn--ghost">Clear all</button>
          <button
            type="button"
            className="ui-chip rd-builder-tile"
          >
            30 min
          </button>
        </div>
      );
    }
  `;
  const rawHits = findRawUiPrimitiveButtons(badTsx, 'Bad.tsx');
  assert.equal(rawHits.length, 2, `Expected 2 raw primitive button violations, got: ${rawHits.join(', ')}`);
});

const DYNAMIC_CLASS_PREFIXES = ['ui-btn--', 'ui-card--pad-', 'detail-shell--'];
const SELECTOR_SCAN_DIRS = ['app', 'components', 'lib', 'tests', 'scripts', 'video/src'];
const SELECTOR_SCAN_EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.html'];

function extractCssClassNames(css) {
  const classes = new Set();
  for (const {selectors} of extractCssRules(stripComments(css))) {
    for (const sel of selectors) {
      const cleaned = sel.replace(/\[[^\]]*\]/g, '');
      for (const m of cleaned.matchAll(/\.([a-zA-Z_-][a-zA-Z0-9_-]*)/g)) {
        classes.add(m[1]);
      }
    }
  }
  return [...classes].sort();
}

function findOrphanedCssClasses(css, corpus, allowPrefixes = DYNAMIC_CLASS_PREFIXES) {
  const orphaned = [];
  for (const cls of extractCssClassNames(css)) {
    if (allowPrefixes.some((prefix) => cls.startsWith(prefix))) continue;
    const escaped = cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![a-zA-Z0-9_-])${escaped}(?![a-zA-Z0-9_-])`);
    if (!re.test(corpus)) orphaned.push(cls);
  }
  return orphaned;
}

test('every CSS class selector in app/globals.css is referenced in active source or test files', () => {
  const globalsCss = readFileSync(join(ROOT, 'app/globals.css'), 'utf8');
  const files = SELECTOR_SCAN_DIRS.flatMap((dir) => walk(dir, SELECTOR_SCAN_EXTS));
  const corpus = files.map((rel) => readFileSync(join(ROOT, rel), 'utf8')).join('\n');
  const orphaned = findOrphanedCssClasses(globalsCss, corpus);
  assert.deepEqual(
    orphaned,
    [],
    `Unreferenced CSS class selector(s) in app/globals.css (${orphaned.length}). Remove dead rules or reference them in active code:\n` +
      orphaned.map((c) => `  .${c}`).join('\n'),
  );

  // Verify the guard catches dead selectors while honoring the explicit dynamic prefix allowlist.
  const fixtureCss = `
    .active-class { color: var(--ink); }
    .dead-fixture-class { color: var(--pen); }
    .ui-btn--dynamic-variant { color: var(--ink); }
    .ui-card--pad-custom { padding: 0; }
  `;
  const fixtureOrphans = findOrphanedCssClasses(fixtureCss, '<div className="active-class" />');
  assert.deepEqual(fixtureOrphans, ['dead-fixture-class']);
});


test('@media print consolidates ink-safe light-paper tokens and hides navigation chrome', () => {
  const globals = stripComments(readFileSync(join(ROOT, 'app/globals.css'), 'utf8'));
  const printBlocks = parseTopLevelBlocks(globals).filter((b) => /^@media\s+print\b/.test(b.prelude));
  assert.equal(printBlocks.length, 1, `Expected 1 consolidated @media print block in app/globals.css, found ${printBlocks.length}`);
  const printBody = printBlocks[0].body;

  // Resets dark-mode tokens for both explicit [data-theme="dark"] and OS prefers-color-scheme: dark.
  assert.match(printBody, /\[data-theme="dark"\]/, '@media print resets [data-theme="dark"] tokens');
  assert.match(printBody, /:root:not\(\[data-theme="light"\]\)/, '@media print resets OS dark-mode tokens');
  assert.match(printBody, /--bg\s*:\s*#FFFFFF\s*;/i, '@media print resets --bg to white');
  assert.match(printBody, /--surface\s*:\s*#FFFFFF\s*;/i, '@media print resets --surface to white');
  assert.match(printBody, /--ink\s*:\s*#15171C\s*;/i, '@media print resets --ink to dark ink');

  // Hides core navigation chrome, action bars, and guide-only selectors.
  for (const sel of [
    '.ui-appbar',
    '.ui-nav',
    '.pwa-banner',
    '.skip',
    '.home-actions',
    '.student-cta',
    '.detail-back',
    '.tip-slip',
    '.first-q-note',
    '.onboard__topbar',
    '.onboard__actions',
    '.guide__footer',
  ]) {
    assert.ok(printBody.includes(sel), `@media print must hide ${sel}`);
  }
  assert.match(printBody, /max-width\s*:\s*none\s*!important/, '@media print removes main max-width cap');
});

const AUDITED_FEATURE_CSS = [
  'app/styles/redesign-screens.css',
  'app/styles/redesign-progress.css',
  'app/styles/redesign-question.css',
];

function findFastChevronTransitions(css, rel = '<inline>') {
  const hits = [];
  const transRe = /(?:^|[;{\s])(transition(?:-duration)?)\s*:\s*([^;}]+)/g;
  for (const {selectors, body} of extractCssRules(stripComments(css))) {
    const chevSelectors = selectors.filter((sel) => /chev/i.test(sel));
    if (chevSelectors.length === 0) continue;
    for (const m of body.matchAll(transRe)) {
      if (/\bvar\(\s*--dur-fast\s*\)/.test(m[2])) {
        hits.push(`${rel} (${chevSelectors.join(', ')}): ${m[1]}: ${m[2].trim()}`);
      }
    }
  }
  return hits;
}

function findDeadTransitions(css, rel = '<inline>', props = ['transform']) {
  const rules = extractCssRules(stripComments(css));
  const transRe = /(?:^|[;{\s])(transition(?:-property)?)\s*:\s*([^;}]+)/g;
  const hits = [];

  for (const {selectors, body} of rules) {
    const baseClasses = selectors.filter((sel) => /^\.[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(sel));
    if (baseClasses.length === 0) continue;

    const transitionedProps = new Set();
    for (const m of body.matchAll(transRe)) {
      for (const item of splitTopLevel(m[2].trim())) {
        const target = item.split(/\s+/)[0];
        if (props.includes(target)) transitionedProps.add(target);
      }
    }
    if (transitionedProps.size === 0) continue;

    for (const baseClass of baseClasses) {
      const escaped = baseClass.slice(1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const refRe = new RegExp(`(?:^|[\\s>+~,(])\\.${escaped}(?:--[a-zA-Z0-9_-]+)?(?=$|[\\s>+~,.#:\\[])`);
      for (const prop of transitionedProps) {
        const propRe = new RegExp(`(?:^|[;\\s])${prop}\\s*:`, 'i');
        const mutated = rules.some(
          (r) =>
            propRe.test(r.body) &&
            r.selectors.some((s) => s !== baseClass && refRe.test(s)),
        );
        if (!mutated) {
          hits.push(`${rel}: ${baseClass} transitions ${prop} without any state rule mutating ${prop}`);
        }
      }
    }
  }

  return hits;
}

function findStylesheetsMissingActiveStates(entries) {
  const hits = [];
  for (const {rel, css} of entries) {
    const rules = extractCssRules(stripComments(css));
    const hasHover = rules.some((r) => r.selectors.some((s) => /:hover\b/.test(s)));
    const hasActive = rules.some((r) => r.selectors.some((s) => /:active\b/.test(s)));
    if (hasHover && !hasActive) {
      hits.push(`${rel}: defines :hover rules without any :active press feedback`);
    }
  }
  return hits;
}

test('chevron rotations use --dur-base (150ms) rather than --dur-fast', () => {
  const hits = [];
  for (const rel of CSS) {
    if (CSS_COLOUR_ALLOW.has(rel)) continue;
    hits.push(...findFastChevronTransitions(cssBody(rel), rel));
  }
  assert.deepEqual(
    hits,
    [],
    'Chevron rotations must use var(--dur-base) (150ms) instead of var(--dur-fast) (DESIGN.md):\n' + hits.join('\n'),
  );

  // Verify the guard catches --dur-fast chevron regressions and accepts --dur-base.
  assert.equal(
    findFastChevronTransitions('.demo-chev { transition: transform var(--dur-fast) var(--ease-out); }').length,
    1,
    'Rejects --dur-fast chevron rotation',
  );
  assert.equal(
    findFastChevronTransitions('.demo-chev { transition: transform var(--dur-base) var(--ease-out); }').length,
    0,
    'Accepts --dur-base chevron rotation',
  );
});

test('student feature stylesheets have no dead transform transitions and redesign-progress.css has no dead opacity transitions', () => {
  const hits = [];
  for (const rel of AUDITED_FEATURE_CSS) {
    const props = rel === 'app/styles/redesign-progress.css' ? ['transform', 'opacity'] : ['transform'];
    hits.push(...findDeadTransitions(cssBody(rel), rel, props));
  }
  assert.deepEqual(
    hits,
    [],
    'Remove unused transitions or pair them with a state mutation:\n' + hits.join('\n'),
  );

  // Verify the guard catches dead transform/opacity transitions and accepts paired :active mutations.
  assert.equal(
    findDeadTransitions('.dead-btn { transition: transform var(--dur-fast) var(--ease-out); }', 'fixture.css', ['transform']).length,
    1,
    'Rejects dead transform transition without state mutation',
  );
  assert.equal(
    findDeadTransitions(
      '.live-btn { transition: transform var(--dur-fast) var(--ease-out); } .live-btn:active:not(:disabled) { transform: scale(0.97); }',
      'fixture.css',
      ['transform', 'opacity'],
    ).length,
    0,
    'Accepts transform transition paired with :active:not(:disabled) mutation',
  );
  assert.equal(
    findDeadTransitions(
      '.dead-op { transition: transform var(--dur-fast) var(--ease-out), opacity var(--dur-fast) var(--ease-out); } .dead-op:active:not(:disabled) { transform: scale(0.98); }',
      'fixture.css',
      ['transform', 'opacity'],
    ).length,
    1,
    'Rejects unmutated opacity transition when checking transform and opacity',
  );
});

test('audited student feature stylesheets define disclosure motion, --dur-base transitions, and :active press feedback', () => {
  const missingActive = findStylesheetsMissingActiveStates(
    AUDITED_FEATURE_CSS.map((rel) => ({rel, css: cssBody(rel)})),
  );
  assert.deepEqual(missingActive, [], 'Student feature stylesheets with :hover rules must also define :active feedback');

  // Verify the stylesheet-level :active omission guard rejects hover-only fixtures.
  assert.equal(
    findStylesheetsMissingActiveStates([{rel: 'fixture.css', css: '.x:hover { color: var(--ink); }'}]).length,
    1,
    'Rejects hover-only stylesheet with zero :active rules',
  );

  const byFile = Object.fromEntries(AUDITED_FEATURE_CSS.map((rel) => [rel, extractCssRules(stripComments(cssBody(rel)))]));
  const findRule = (rel, selector) =>
    byFile[rel].find((r) => r.selectors.includes(selector));

  // 1. Five audited disclosures animate on mount with ui-rise at --dur-base.
  const disclosures = [
    ['app/styles/redesign-screens.css', '.support-faq-panel'],
    ['app/styles/redesign-screens.css', '.mp-tag-bar'],
    ['app/styles/redesign-screens.css', '.mp-tag-bar__form'],
    ['app/styles/redesign-progress.css', '.ms2-drill-drawer'],
    ['app/styles/redesign-question.css', '.q2-more-sheet__subview'],
  ];
  for (const [rel, selector] of disclosures) {
    const rule = findRule(rel, selector);
    assert.ok(rule, `Expected ${selector} in ${rel}`);
    assert.match(
      rule.body,
      /animation\s*:\s*ui-rise\s+var\(--dur-base\)\s+var\(--ease-out\)\s+both\b/,
      `${selector} in ${rel} must animate with ui-rise var(--dur-base) var(--ease-out) both`,
    );
  }

  // 2. Chevrons and contrast card transition over --dur-base with --ease-out.
  const baseDurationTargets = [
    ['app/styles/redesign-screens.css', '.support-faq-chevron'],
    ['app/styles/redesign-screens.css', '.rd-contrast-card'],
    ['app/styles/redesign-progress.css', '.ms2-drill-chev'],
  ];
  for (const [rel, selector] of baseDurationTargets) {
    const rule = findRule(rel, selector);
    assert.ok(rule, `Expected ${selector} in ${rel}`);
    assert.match(
      rule.body,
      /transition\s*:\s*transform\s+var\(--dur-base\)\s+var\(--ease-out\)/,
      `${selector} in ${rel} must transition transform with var(--dur-base) var(--ease-out)`,
    );
  }

  // 3. All 11 audited interactive controls define --dur-fast composited transitions + :active:not(:disabled) press states.
  const activeControls = [
    ['app/styles/redesign-screens.css', '.mp-tag-chip'],
    ['app/styles/redesign-screens.css', '.mp-tag-bar__close'],
    ['app/styles/redesign-screens.css', '.rd-saved-manage-btn'],
    ['app/styles/redesign-screens.css', '.rd-saved-tag-add'],
    ['app/styles/redesign-screens.css', '.support-faq-trigger'],
    ['app/styles/redesign-progress.css', '.ms2-subj-trigger'],
    ['app/styles/redesign-progress.css', '.ms2-pace-trigger'],
    ['app/styles/redesign-progress.css', '.ms2-coach-subj-trigger'],
    ['app/styles/redesign-progress.css', '.ms2-recall-trigger'],
    ['app/styles/redesign-progress.css', '.ms2-planner__preset-btn'],
    ['app/styles/redesign-progress.css', '.ms2-planner__day-cell'],
  ];
  for (const [rel, selector] of activeControls) {
    const baseRule = findRule(rel, selector);
    assert.ok(baseRule, `Expected base rule ${selector} in ${rel}`);
    assert.match(baseRule.body, /touch-action\s*:\s*manipulation\b/, `${selector} in ${rel} must set touch-action: manipulation`);
    assert.match(baseRule.body, /-webkit-tap-highlight-color\s*:\s*transparent\b/, `${selector} in ${rel} must set -webkit-tap-highlight-color: transparent`);
    assert.match(baseRule.body, /transition\s*:[^;]*\bvar\(--dur-fast\)/, `${selector} in ${rel} must declare a var(--dur-fast) transition`);

    const activeRule = findRule(rel, `${selector}:active:not(:disabled)`);
    assert.ok(activeRule, `Expected ${selector}:active:not(:disabled) in ${rel}`);
    assert.match(
      activeRule.body,
      /(?:^|[;\s])(?:transform|opacity)\s*:/,
      `${selector}:active:not(:disabled) in ${rel} must mutate transform or opacity`,
    );
  }
});

