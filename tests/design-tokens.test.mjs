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
const MAX_RAW_FONT_SIZE = 27;

const Z_INDEX_OK = /^(?:0|auto|var\(--z-[a-z0-9-]+\))$/;
const SHADOW_OK = /^(?:none(?:\s*!important)?|var\(--(?:shadow|ring)-[a-z0-9-]+\))$/;
const MAX_INLINE_STYLES = 20;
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
  'components/student/BankHub.tsx',
  'components/student/HuntFlow.tsx',
  'components/student/StudyFlow.tsx',
  'components/student/charts/CoverageBar.tsx',
  'components/ui/KitInteractive.tsx',
  'components/svg/EditorialArt.tsx',
  'components/svg/ExamPrimitives.tsx',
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

// Parity checks: every UI primitive, student chart, shared student composite, and student route stays registered in /kit or /preview/[screen].
const UI_KIT_SOURCES = [
  'app/kit/page.tsx',
  'app/kit/KitLab.tsx',
  'components/ui/KitInteractive.tsx',
].map((rel) => readFileSync(join(ROOT, rel), 'utf8')).join('\n');

const KIT_SPECIMEN_MANIFEST = JSON.parse(
  readFileSync(join(ROOT, 'app/kit/specimen-manifest.json'), 'utf8'),
);

const REQUIRED_STUDENT_COMPOSITES = [
  'ActivityCalendar',
  'AnkiExportPanel',
  'BookmarkTagBar',
  'CalibrationCoach',
  'CountdownPlanner',
  'ExamTools',
  'FocusHeader',
  'HighlightableStem',
  'ManageTagsSheet',
  'OfflinePackControl',
  'QuestionNoteEditor',
  'QuestionNotePreview',
  'ReadingControlsButton',
  'SetBuilder',
];

function validateKitManifest(manifest, kitSources, disk) {
  const errors = [];

  const checkCategory = (categoryName, entries, expectedModules) => {
    const byModule = new Map();
    for (const entry of entries ?? []) {
      if (byModule.has(entry.module)) {
        errors.push(`${categoryName}: duplicate manifest entry for ${entry.module}`);
      }
      byModule.set(entry.module, entry);
    }

    for (const mod of expectedModules) {
      if (!byModule.has(mod)) {
        errors.push(`${categoryName}: missing manifest entry for ${mod}`);
      }
    }
    for (const mod of byModule.keys()) {
      if (!expectedModules.includes(mod)) {
        errors.push(`${categoryName}: stale or unregistered manifest entry ${mod}`);
      }
    }

    for (const entry of entries ?? []) {
      const symbol = entry.symbol ?? entry.module;
      const renderedRe = symbol.startsWith('use')
        ? new RegExp(`\\b${symbol}\\s*\\(`)
        : new RegExp(`<${symbol}\\b`);
      if (!renderedRe.test(kitSources)) {
        errors.push(`${categoryName}: ${entry.module} (${symbol}) is not rendered in /kit`);
      }
      for (const stateToken of entry.requiredStates ?? []) {
        if (!kitSources.includes(stateToken)) {
          errors.push(`${categoryName}: ${entry.module} missing required state coverage "${stateToken}" in /kit`);
        }
      }
    }
  };

  checkCategory('primitives', manifest.primitives, disk.primitives);
  checkCategory('charts', manifest.charts, disk.charts);

  const compositeModules = (manifest.composites ?? []).map((e) => e.module);
  for (const mod of REQUIRED_STUDENT_COMPOSITES) {
    if (!compositeModules.includes(mod)) {
      errors.push(`composites: missing required Batch 14 composite ${mod} in specimen-manifest.json`);
    }
  }
  for (const entry of manifest.composites ?? []) {
    if (!disk.studentModules.includes(entry.module)) {
      errors.push(`composites: ${entry.module} does not exist under components/student/${entry.module}.tsx`);
    }
    const symbol = entry.symbol ?? entry.module;
    if (!new RegExp(`<${symbol}\\b`).test(kitSources)) {
      errors.push(`composites: ${entry.module} (${symbol}) is not rendered in /kit`);
    }
    for (const stateToken of entry.requiredStates ?? []) {
      if (!kitSources.includes(stateToken)) {
        errors.push(`composites: ${entry.module} missing required state coverage "${stateToken}" in /kit`);
      }
    }
  }

  return errors;
}

test('structured /kit specimen manifest covers every UI primitive, student chart, and Batch 14 composite with required states', () => {
  const disk = {
    primitives: readdirSync(join(ROOT, 'components/ui'))
      .filter((f) => f.endsWith('.tsx') && f !== 'KitInteractive.tsx')
      .map((f) => f.replace(/\.tsx$/, ''))
      .sort(),
    charts: readdirSync(join(ROOT, 'components/student/charts'))
      .filter((f) => f.endsWith('.tsx'))
      .map((f) => f.replace(/\.tsx$/, ''))
      .sort(),
    studentModules: readdirSync(join(ROOT, 'components/student'))
      .filter((f) => f.endsWith('.tsx'))
      .map((f) => f.replace(/\.tsx$/, ''))
      .sort(),
  };

  const errors = validateKitManifest(KIT_SPECIMEN_MANIFEST, UI_KIT_SOURCES, disk);
  assert.deepEqual(
    errors,
    [],
    `Structured /kit specimen manifest parity check failed:\n${errors.join('\n')}`,
  );

  // Negative checks: removing a manifest entry, rendered specimen, or required state must fail validation.
  const withoutPrimitive = {
    ...KIT_SPECIMEN_MANIFEST,
    primitives: KIT_SPECIMEN_MANIFEST.primitives.filter((e) => e.module !== 'Button'),
  };
  assert.ok(
    validateKitManifest(withoutPrimitive, UI_KIT_SOURCES, disk).some((e) => e.includes('missing manifest entry for Button')),
    'Removing a primitive entry from the manifest must fail parity validation',
  );

  const withoutComposite = {
    ...KIT_SPECIMEN_MANIFEST,
    composites: KIT_SPECIMEN_MANIFEST.composites.filter((e) => e.module !== 'OfflinePackControl'),
  };
  assert.ok(
    validateKitManifest(withoutComposite, UI_KIT_SOURCES, disk).some((e) => e.includes('OfflinePackControl')),
    'Removing a composite entry from the manifest must fail parity validation',
  );

  const withoutRendered = UI_KIT_SOURCES.replaceAll('<OfflinePackControl', '<RemovedSpecimen');
  assert.ok(
    validateKitManifest(KIT_SPECIMEN_MANIFEST, withoutRendered, disk).some((e) => e.includes('OfflinePackControl (OfflinePackControl) is not rendered')),
    'Removing a rendered composite specimen from KitLab.tsx must fail parity validation',
  );
});

test('lib/preview-routes.ts groups all 11 BottomNav FOCUS_PATHS under Focus sessions', () => {
  const bottomNavSrc = readFileSync(join(ROOT, 'components/ui/BottomNav.tsx'), 'utf8');
  const focusPathsBlock = bottomNavSrc.match(/const FOCUS_PATHS\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(focusPathsBlock, 'Expected FOCUS_PATHS declaration in components/ui/BottomNav.tsx');
  const focusPaths = [...focusPathsBlock[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.equal(focusPaths.length, 11, 'Expected 11 canonical FOCUS_PATHS entries in BottomNav.tsx');

  const registrySrc = readFileSync(join(ROOT, 'lib/preview-routes.ts'), 'utf8');
  const entries = [
    ...registrySrc.matchAll(
      /\{\s*slug:\s*'([^']+)'[^}]*routePattern:\s*'([^']+)'[^}]*pathname:\s*'([^']+)'[^}]*group:\s*'([^']+)'[^}]*focus:\s*(true|false)/g,
    ),
  ].map((m) => ({
    slug: m[1],
    routePattern: m[2],
    pathname: m[3],
    group: m[4],
    focus: m[5] === 'true',
  }));

  const focusEntries = entries.filter((e) => e.focus);
  const nonFocusEntries = entries.filter((e) => !e.focus);

  assert.equal(
    focusEntries.length,
    focusPaths.length,
    `Expected ${focusPaths.length} focus: true routes in lib/preview-routes.ts, found ${focusEntries.length}`,
  );

  const misgrouped = focusEntries.filter((e) => e.group !== 'Focus sessions').map((e) => `${e.slug} (${e.group})`);
  assert.deepEqual(
    misgrouped,
    [],
    `All focus: true routes in lib/preview-routes.ts must belong to group "Focus sessions": ${misgrouped.join(', ')}`,
  );

  const matchesFocusPath = (pathname, focusPath) =>
    pathname === focusPath || pathname.startsWith(`${focusPath}/`);

  const uncoveredFocusPaths = focusPaths.filter(
    (fp) => !focusEntries.some((e) => matchesFocusPath(e.pathname, fp)),
  );
  assert.deepEqual(
    uncoveredFocusPaths,
    [],
    `FOCUS_PATHS missing a matching focus: true route in lib/preview-routes.ts: ${uncoveredFocusPaths.join(', ')}`,
  );

  const unexpectedFocusRoutes = focusEntries
    .filter((e) => !focusPaths.some((fp) => matchesFocusPath(e.pathname, fp)))
    .map((e) => e.pathname);
  assert.deepEqual(
    unexpectedFocusRoutes,
    [],
    `focus: true route(s) in lib/preview-routes.ts do not match any FOCUS_PATHS entry: ${unexpectedFocusRoutes.join(', ')}`,
  );

  const misflaggedNonFocus = nonFocusEntries
    .filter((e) => focusPaths.some((fp) => matchesFocusPath(e.pathname, fp)))
    .map((e) => e.pathname);
  assert.deepEqual(
    misflaggedNonFocus,
    [],
    `Non-focus route(s) in lib/preview-routes.ts match FOCUS_PATHS: ${misflaggedNonFocus.join(', ')}`,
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

test('DESIGN.md documents every Palette state, filter chip, and Sheet prop', () => {
  const doc = readFileSync(join(ROOT, 'DESIGN.md'), 'utf8');
  const uiSection = extractMarkdownSection(doc, '### UI primitives (`components/ui/*`)');

  const paletteSrc = readFileSync(join(ROOT, 'components/ui/Palette.tsx'), 'utf8');
  const paletteRow = extractTableRowByFirstColumnId(uiSection, 'Palette');
  assert.ok(paletteRow, 'Expected `Palette` row in DESIGN.md UI primitives table');

  const stateUnionMatch = paletteSrc.match(/export type PaletteItemState\s*=([\s\S]*?);/);
  assert.ok(stateUnionMatch, 'Expected PaletteItemState union in components/ui/Palette.tsx');
  const paletteStates = [...stateUnionMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.equal(paletteStates.length, 5, 'Expected 5 PaletteItemState members');

  const filterUnionMatch = paletteSrc.match(/export type PaletteFilter\s*=([\s\S]*?);/);
  assert.ok(filterUnionMatch, 'Expected PaletteFilter union in components/ui/Palette.tsx');
  const paletteFilters = [...filterUnionMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.equal(paletteFilters.length, 5, 'Expected 5 PaletteFilter members');

  const missingStates = paletteStates.filter((s) => !paletteRow.includes(`\`${s}\``));
  const missingFilters = paletteFilters.filter((f) => !paletteRow.includes(`\`${f}\``));
  assert.deepEqual(
    missingStates,
    [],
    `PaletteItemState value(s) missing from DESIGN.md Palette row: ${missingStates.join(', ')}.`,
  );
  assert.deepEqual(
    missingFilters,
    [],
    `PaletteFilter value(s) missing from DESIGN.md Palette row: ${missingFilters.join(', ')}.`,
  );

  const sheetSrc = readFileSync(join(ROOT, 'components/ui/Sheet.tsx'), 'utf8');
  const sheetRow = extractTableRowByFirstColumnId(uiSection, 'Sheet');
  assert.ok(sheetRow, 'Expected `Sheet` row in DESIGN.md UI primitives table');

  const sheetPropsMatch = sheetSrc.match(/export type SheetProps\s*=\s*\{([\s\S]*?)\};/);
  assert.ok(sheetPropsMatch, 'Expected SheetProps type in components/ui/Sheet.tsx');
  const sheetProps = [...sheetPropsMatch[1].matchAll(/^\s*([a-zA-Z0-9_]+)\??\s*:/gm)].map((m) => m[1]);
  assert.ok(sheetProps.length >= 7, 'Expected SheetProps to declare at least 7 props');

  const missingSheetProps = sheetProps.filter((p) => !sheetRow.includes(`\`${p}\``));
  assert.deepEqual(
    missingSheetProps,
    [],
    `SheetProps key(s) missing from DESIGN.md Sheet row: ${missingSheetProps.join(', ')}.`,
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

// Aliases documented alongside their canonical colour token in DESIGN.md (e.g. `--trap` / `--pen` / `--chart-wrong`).
const COLOUR_TOKEN_ALIASES = new Set(['--pen', '--ink-blue', '--chart-right', '--chart-wrong']);
const INTERNAL_COLOUR_PREFIXES = ['--subject-', '--skeleton-'];
const INTERNAL_MOTION_TOKENS = new Set(['--dur-shimmer']);

function extractDesignSystemTokens(tokenCss) {
  const blocks = parseTopLevelBlocks(tokenCss);
  const rootVars = {};
  for (const {prelude, body} of blocks) {
    if (prelude.startsWith('@media')) continue;
    if (!/(^|,)\s*(:root|\[data-theme="light"\])\s*(,|$)/.test(prelude)) continue;
    Object.assign(rootVars, parseVars(body));
  }

  const isColourValue = (val, seen = new Set()) => {
    if (COLOUR.test(val)) return true;
    const m = val.match(/^var\(\s*(--[\w-]+)\s*\)$/);
    if (!m || seen.has(m[1])) return false;
    seen.add(m[1]);
    return rootVars[m[1]] ? isColourValue(rootVars[m[1]], seen) : false;
  };

  const semanticColours = [];
  const elevations = [];
  const motion = [];

  for (const [name, value] of Object.entries(rootVars)) {
    if (name.startsWith('--shadow-')) {
      elevations.push(name);
    } else if ((name.startsWith('--dur-') && !INTERNAL_MOTION_TOKENS.has(name)) || name === '--ease-out') {
      motion.push(name);
    } else if (
      !INTERNAL_COLOUR_PREFIXES.some((prefix) => name.startsWith(prefix)) &&
      !name.startsWith('--ring-') &&
      isColourValue(value)
    ) {
      semanticColours.push(name);
    }
  }

  return {
    semanticColours: semanticColours.sort(),
    elevations: elevations.sort(),
    motion: motion.sort(),
  };
}

function checkTokenParity(tokenCss, kitSrc, designDoc) {
  const {semanticColours, elevations, motion} = extractDesignSystemTokens(tokenCss);
  const colourSection = extractMarkdownSection(designDoc, '## Colour tokens');
  const shapeSection = extractMarkdownSection(designDoc, '## Shape, spacing, elevation');

  const colourArrayMatch = kitSrc.match(/const COLOUR_TOKENS[\s\S]*?=\s*\[([\s\S]*?)\];/);
  const kitColourEntries = colourArrayMatch
    ? [...colourArrayMatch[1].matchAll(/\{\s*token:\s*'(--[\w-]+)'\s*,\s*role:\s*'([^']+)'\s*\}/g)].map((m) => ({
        token: m[1],
        role: m[2],
      }))
    : [];
  const kitColourSet = new Set(kitColourEntries.map((e) => e.token));

  const missingColourInDesign = semanticColours.filter((t) => !colourSection.includes(`\`${t}\``));
  const missingColourInKit = semanticColours.filter((t) => !COLOUR_TOKEN_ALIASES.has(t) && !kitColourSet.has(t));
  const missingElevationInDesign = elevations.filter((t) => !shapeSection.includes(`\`${t}\``));
  const missingElevationInKit = elevations.filter((t) => !kitSrc.includes(t));
  const missingMotionInDesign = motion.filter((t) => !shapeSection.includes(`\`${t}\``));
  const missingMotionInKit = motion.filter((t) => !kitSrc.includes(t));

  const lineStrongEntry = kitColourEntries.find((e) => e.token === '--line-strong');
  const lineStrongMislabeled = !lineStrongEntry || /control/i.test(lineStrongEntry.role);

  return {
    missingColourInDesign,
    missingColourInKit,
    missingElevationInDesign,
    missingElevationInKit,
    missingMotionInDesign,
    missingMotionInKit,
    lineStrongMislabeled,
    lineStrongRole: lineStrongEntry?.role ?? null,
  };
}

test('semantic colour, elevation, and motion tokens stay in parity across globals.css, KitLab.tsx, and DESIGN.md', () => {
  const kitSrc = readFileSync(join(ROOT, 'app/kit/KitLab.tsx'), 'utf8');
  const designDoc = readFileSync(join(ROOT, 'DESIGN.md'), 'utf8');
  const result = checkTokenParity(tokenBlock(), kitSrc, designDoc);

  assert.deepEqual(
    result.missingColourInDesign,
    [],
    `Semantic colour token(s) in app/globals.css missing from DESIGN.md ## Colour tokens: ${result.missingColourInDesign.join(', ')}.`,
  );
  assert.deepEqual(
    result.missingColourInKit,
    [],
    `Semantic colour token(s) in app/globals.css missing from COLOUR_TOKENS in app/kit/KitLab.tsx: ${result.missingColourInKit.join(', ')}.`,
  );
  assert.deepEqual(
    result.missingElevationInDesign,
    [],
    `Elevation token(s) in app/globals.css missing from DESIGN.md ## Shape, spacing, elevation: ${result.missingElevationInDesign.join(', ')}.`,
  );
  assert.deepEqual(
    result.missingElevationInKit,
    [],
    `Elevation token(s) in app/globals.css missing from app/kit/KitLab.tsx: ${result.missingElevationInKit.join(', ')}.`,
  );
  assert.deepEqual(
    result.missingMotionInDesign,
    [],
    `Motion token(s) in app/globals.css missing from DESIGN.md ## Shape, spacing, elevation: ${result.missingMotionInDesign.join(', ')}.`,
  );
  assert.deepEqual(
    result.missingMotionInKit,
    [],
    `Motion token(s) in app/globals.css missing from app/kit/KitLab.tsx: ${result.missingMotionInKit.join(', ')}.`,
  );
  assert.equal(
    result.lineStrongMislabeled,
    false,
    `--line-strong in app/kit/KitLab.tsx must describe decorative dividers, not controls (got: ${JSON.stringify(result.lineStrongRole)}). Use --control-border for interactive controls.`,
  );

  // Verify the parity guard catches an undocumented new token and a mislabeled --line-strong.
  const regressionCss = `${tokenBlock()}\n:root { --warning-surface: #FFFBEB; --shadow-toast: 0 2px 6px rgb(0 0 0 / .2); --dur-extra: 300ms; }`;
  const regressionKit = kitSrc.replace("{token: '--line-strong', role: 'Decorative dividers'}", "{token: '--line-strong', role: 'Control outlines'}");
  const regression = checkTokenParity(regressionCss, regressionKit, designDoc);
  assert.deepEqual(regression.missingColourInDesign, ['--warning-surface']);
  assert.deepEqual(regression.missingColourInKit, ['--warning-surface']);
  assert.deepEqual(regression.missingElevationInDesign, ['--shadow-toast']);
  assert.deepEqual(regression.missingElevationInKit, ['--shadow-toast']);
  assert.deepEqual(regression.missingMotionInDesign, ['--dur-extra']);
  assert.deepEqual(regression.missingMotionInKit, ['--dur-extra']);
  assert.equal(regression.lineStrongMislabeled, true);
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
  assert.equal(
    hits.length,
    MAX_RAW_DURATION,
    `${hits.length} off-token duration values (expected exact ratchet ${MAX_RAW_DURATION}). Use var(--dur-fast), var(--dur-base), or var(--dur-slow), or lower MAX_RAW_DURATION when cleaning one up:\n` +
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

  // Verify [data-contrast="more"] light and dark attribute selectors mirror @media (prefers-contrast: more).
  const attrHcLightMatch = tokens.match(/\[data-contrast="more"\],\s*\[data-theme="light"\]\[data-contrast="more"\]\s*\{([^}]*)\}/);
  const attrHcDarkMatch = tokens.match(/\[data-theme="dark"\]\[data-contrast="more"\]\s*\{([^}]*)\}/);
  assert.ok(attrHcLightMatch, 'Found [data-contrast="more"] light high-contrast token block');
  assert.ok(attrHcDarkMatch, 'Found [data-theme="dark"][data-contrast="more"] dark high-contrast token block');
  assert.deepEqual(
    parseVars(attrHcLightMatch[1]),
    parseVars(hcLightMatch[1]),
    '[data-contrast="more"] light tokens must exactly match @media (prefers-contrast: more) light tokens',
  );
  assert.deepEqual(
    parseVars(attrHcDarkMatch[1]),
    hcDarkOverrides,
    '[data-theme="dark"][data-contrast="more"] dark tokens must exactly match @media (prefers-contrast: more) dark tokens',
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

  // High-contrast --rule dividers/tracks (>= 3:1 on --bg, --surface, --surface-2),
  // semantic status & chart pairs (>= 7:1 AAA), and --ink-blue-soft legibility.
  const hcThemes = [
    ['high-contrast-light', hcLight],
    ['high-contrast-dark', hcDark],
    ['high-contrast-system-dark', hcSysDark],
  ];

  const hcSemanticAaaPairs = [
    ['--ok', '--ok-soft'],
    ['--ok', '--surface'],
    ['--trap', '--trap-soft'],
    ['--trap', '--surface'],
    ['--accent', '--accent-soft'],
    ['--accent', '--surface'],
    ['--accent', '--accent-ink'],
    ['--pen', '--surface'],
    ['--pen', '--pen-ink'],
    ['--ink-blue', '--surface'],
    ['--ink-blue', '--accent-soft'],
    ['--chart-right', '--surface'],
    ['--chart-wrong', '--surface'],
  ];

  for (const [themeName, vars] of hcThemes) {
    const ruleHex = resolveVar(vars, '--rule');
    for (const bg of bgTokens) {
      const bgHex = resolveVar(vars, bg);
      const ratio = contrastRatio(ruleHex, bgHex);
      assert.ok(
        ratio >= 3.0,
        `${themeName}: --rule (${ruleHex}) on ${bg} (${bgHex}) has contrast ${ratio.toFixed(2)}:1 (< 3.00:1)`,
      );
    }

    for (const [fg, bg] of hcSemanticAaaPairs) {
      const fgHex = resolveVar(vars, fg);
      const bgHex = resolveVar(vars, bg);
      const ratio = contrastRatio(fgHex, bgHex);
      assert.ok(
        ratio >= 7.0,
        `${themeName}: ${fg} (${fgHex}) on ${bg} (${bgHex}) has contrast ${ratio.toFixed(2)}:1 (< 7.00:1)`,
      );
    }

    const inkBlueSoftHex = resolveVar(vars, '--ink-blue-soft');
    const surfaceHex = resolveVar(vars, '--surface');
    const inkHex = resolveVar(vars, '--ink');
    assert.ok(
      contrastRatio(inkBlueSoftHex, surfaceHex) >= 3.0,
      `${themeName}: --ink-blue-soft (${inkBlueSoftHex}) on --surface (${surfaceHex}) must be >= 3.00:1`,
    );
    assert.ok(
      contrastRatio(inkHex, inkBlueSoftHex) >= 4.5,
      `${themeName}: --ink (${inkHex}) on --ink-blue-soft (${inkBlueSoftHex}) must be >= 4.50:1`,
    );

    for (const shadowToken of ['--shadow-1', '--shadow-sheet', '--shadow-pop']) {
      assert.match(
        vars[shadowToken] ?? '',
        /0\s+0\s+0\s+1px\s+var\(--line(?:-strong)?\)/,
        `${themeName}: ${shadowToken} must include a 1px hairline ring using var(--line) or var(--line-strong)`,
      );
    }
  }

  // Dark high-contrast surface elevation steps separate clearly from --bg.
  const defaultDarkSurfaceRatio = contrastRatio(resolveVar(dark, '--surface'), resolveVar(dark, '--bg'));
  for (const [themeName, vars] of [
    ['high-contrast-dark', hcDark],
    ['high-contrast-system-dark', hcSysDark],
  ]) {
    const surfaceOnBg = contrastRatio(resolveVar(vars, '--surface'), resolveVar(vars, '--bg'));
    const surface2OnSurface = contrastRatio(resolveVar(vars, '--surface-2'), resolveVar(vars, '--surface'));
    assert.ok(
      surfaceOnBg > defaultDarkSurfaceRatio && surfaceOnBg >= 1.15,
      `${themeName}: --surface on --bg contrast (${surfaceOnBg.toFixed(2)}:1) must exceed default dark (${defaultDarkSurfaceRatio.toFixed(2)}:1) and be >= 1.15:1`,
    );
    assert.ok(
      surface2OnSurface >= 1.15,
      `${themeName}: --surface-2 on --surface contrast (${surface2OnSurface.toFixed(2)}:1) must be >= 1.15:1`,
    );
  }

  // Ensure no duplicate dark --shadow-sheet declarations remain after @media (prefers-contrast: more).
  // The [data-contrast="more"] mirror (parity-checked above) carries the same high-contrast rings, so it is not a duplicate.
  const afterHc = tokens
    .slice(hcMatch.index + hcMatch[0].length)
    .replace(/(?:\[data-contrast="more"\],\s*)?\[data-theme="(?:light|dark)"\]\[data-contrast="more"\]\s*\{[^}]*\}/g, '');
  assert.equal(
    /--shadow-sheet\s*:/.test(afterHc),
    false,
    'Duplicate --shadow-sheet declarations after @media (prefers-contrast: more) would override high-contrast elevation rings',
  );

  // Verify .rd-switch off-state track uses --control-border and thumb uses --surface.
  const screensCss = stripComments(readFileSync(join(ROOT, 'app/styles/redesign-screens.css'), 'utf8'));
  const trackBlock = screensCss.match(/\.rd-switch__track\s*\{([^}]*)\}/);
  const thumbBlock = screensCss.match(/\.rd-switch__thumb\s*\{([^}]*)\}/);
  assert.ok(trackBlock && /background\s*:\s*var\(--control-border\)/.test(trackBlock[1]), '.rd-switch__track uses var(--control-border) for off-state track');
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
  /(?:^|[\s>+~,(])(?:button|input|select|textarea|summary)(?=$|[\s>+~,.#:\[])|(?:^|[._-])(?:btn|button|chip|seg-btn|segmented__item|dismiss|undo|select|input|textarea|action-banner__link|switch|toggle|footer-link|tile|trigger|cell|more|copy)(?=$|[\s>+~,.#:\[]|--)/i;
const INPUT_SELECT_SELECTOR =
  /(?:^|[\s>+~,(])(?:input|select)(?=$|[\s>+~,.#:\[])|(?:^|[._-])(?:input|select)(?=$|[\s>+~,.#:\[_-])/i;
const NON_INTERACTIVE_SUBELEMENT =
  /(?:__)(?:label|hint|error|icon|count|sub|meta|head|row|grid|field|unit|controls|message|track|thumb)(?=$|[\s>+~,.#:\[])|^\.mp-cal__cell(?=$|[\s>+~,.#:\[])/i;

// Frozen legacy exceptions for untouched <input>/<select> controls below 16px; never add new entries, remove as migrated.
const LEGACY_SUB16_INPUT_SELECT_ALLOW = new Set([
  'app/styles/redesign-question.css::.et-search-input',
  'app/styles/redesign-screens.css::.rd-bulk-field--select .ui-input',
]);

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
  'app/styles/redesign-question.css::.q2-others__toggle',
  'app/styles/redesign-screens.css::.rd-log-summary__btn',
  'app/styles/redesign-screens.css::.rd-set-select',
  'app/styles/redesign-screens.css::.rd-switch',
  'app/styles/redesign-screens.css::.rd-reset-check input',
  'app/styles/redesign-screens.css::.rd-bulk-field--select .ui-input',
]);

// Compact desktop controls in LEGACY_SHORT_CONTROL_HEIGHT_ALLOW that MUST have a matching
// @media (pointer: coarse), (max-width: 639px) >= 44px height/min-height override.
const COMPACT_DESKTOP_COARSE_44PX_REQUIRED = new Set([
  'app/globals.css::.ui-segmented--compact .ui-segmented__item',
  'app/globals.css::.ui-chip--compact',
  'app/styles/redesign-question.css::.q2-others__toggle',
  'app/styles/redesign-screens.css::.rd-set-select',
  'app/styles/redesign-screens.css::.rd-switch',
]);

const ZERO_RAW_UI_BUTTON_FILES = [
  'components/student/BankHub.tsx',
  'components/student/BookmarkTagBar.tsx',
  'components/student/CountdownPlanner.tsx',
  'components/student/HomeExamSetup.tsx',
  'components/student/ManageTagsSheet.tsx',
  'components/student/OfflinePackControl.tsx',
  'components/student/SessionActionBanner.tsx',
  'components/student/SettingsForm.tsx',
  'components/student/SetBuilder.tsx',
  'components/student/SubjectDrilldown.tsx',
];

// Frozen legacy counts for untouched files; never add new entries or raise counts.
const LEGACY_RAW_UI_BUTTON_MAX = new Map([
  ['components/student/CalibrationCoach.tsx', 2],
]);

const ZERO_RAW_UI_LINK_FILES = [
  'components/student/SubjectDrilldown.tsx',
];

// Frozen legacy counts for untouched files; never add new entries or raise counts.
const LEGACY_RAW_UI_LINK_MAX = new Map([
  ['components/student/CalibrationCoach.tsx', 1],
]);

function isInteractiveControlSelector(sel) {
  return (
    INTERACTIVE_CONTROL_SELECTOR.test(sel) &&
    !sel.includes('::') &&
    !NON_INTERACTIVE_SUBELEMENT.test(sel)
  );
}

function findUndersizedControlFontSizes(css, rel, allowlist = new Set(), usedAllowlist = null) {
  const hits = [];
  for (const {selectors, body} of extractCssRules(stripComments(css))) {
    const fsMatch = body.match(/(?:^|[;\s])font-size\s*:\s*([^;}]+)/i);
    if (!fsMatch) continue;
    const val = fsMatch[1].trim();
    const px = val.match(/^(\d+(?:\.\d+)?)px$/);
    const isSmall = (px && parseFloat(px[1]) < 14) || /^var\(\s*--text-(?:xs|meta|caption|2xs)\s*\)$/.test(val);
    if (!isSmall) continue;
    const hasPointer = /(?:^|[;\s])cursor\s*:\s*pointer\b/i.test(body);
    for (const sel of selectors) {
      if (!isInteractiveControlSelector(sel) && !(hasPointer && !sel.includes('::'))) continue;
      const key = `${rel}::${sel}`;
      if (allowlist.has(key)) {
        usedAllowlist?.add(key);
        continue;
      }
      hits.push(`${rel}: ${sel} { font-size: ${val} }`);
    }
  }
  return hits;
}

function findCoarsePointer44pxSelectors(css) {
  const covered = new Set();
  for (const {prelude, body} of parseTopLevelBlocks(stripComments(css))) {
    if (!/^@media\b/i.test(prelude)) continue;
    if (!/\bpointer\s*:\s*coarse\b/i.test(prelude) || !/\bmax-width\s*:\s*639px\b/i.test(prelude)) continue;
    for (const {selectors, body: ruleBody} of extractCssRules(body)) {
      const heightMatches = [...ruleBody.matchAll(/(?:^|[;\s])(?:min-)?height\s*:\s*(\d+(?:\.\d+)?)px/gi)];
      if (heightMatches.some((m) => parseFloat(m[1]) >= 44)) {
        for (const sel of selectors) covered.add(sel);
      }
    }
  }
  return covered;
}

function findMissingCoarsePointer44pxOverrides(css, rel, requiredSet) {
  const covered = findCoarsePointer44pxSelectors(css);
  const missing = [];
  const prefix = `${rel}::`;
  for (const entry of requiredSet) {
    if (!entry.startsWith(prefix)) continue;
    const sel = entry.slice(prefix.length);
    if (!covered.has(sel)) {
      missing.push(`${rel}: ${sel} is missing a @media (pointer: coarse), (max-width: 639px) >= 44px height/min-height override`);
    }
  }
  return missing;
}

function findUndersizedControlHeights(css, rel, allowlist = new Set(), usedAllowlist = null) {
  const hits = [];
  for (const {selectors, body} of extractCssRules(stripComments(css))) {
    const heightMatches = [...body.matchAll(/(?:^|[;\s])((?:min-)?height)\s*:\s*(\d+(?:\.\d+)?)px/gi)];
    const shortMatch = heightMatches.find((m) => parseFloat(m[2]) < 44);
    if (!shortMatch) continue;
    for (const sel of selectors) {
      if (!isInteractiveControlSelector(sel)) continue;
      const key = `${rel}::${sel}`;
      if (allowlist.has(key)) {
        usedAllowlist?.add(key);
        continue;
      }
      hits.push(`${rel}: ${sel} { ${shortMatch[1]}: ${shortMatch[2]}px }`);
    }
  }
  return hits;
}

function isInputSelectSelector(sel) {
  return (
    INPUT_SELECT_SELECTOR.test(sel) &&
    !sel.includes('::') &&
    !NON_INTERACTIVE_SUBELEMENT.test(sel)
  );
}

function findUndersizedInputSelectFontSizes(css, rel, allowlist = new Set()) {
  const hits = [];
  for (const {selectors, body} of extractCssRules(stripComments(css))) {
    const fsMatch = body.match(/(?:^|[;\s])font-size\s*:\s*([^;}]+)/i);
    if (!fsMatch) continue;
    const val = fsMatch[1].trim();
    const px = val.match(/^(\d+(?:\.\d+)?)px$/);
    const isSub16 = (px && parseFloat(px[1]) < 16) || /^var\(\s*--text-(?:xs|meta|caption|2xs|sm|base)\s*\)$/.test(val);
    if (!isSub16) continue;
    for (const sel of selectors) {
      if (!isInputSelectSelector(sel)) continue;
      if (allowlist.has(`${rel}::${sel}`)) continue;
      hits.push(`${rel}: ${sel} { font-size: ${val} }`);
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

function findRawUiPrimitiveLinks(tsx, rel) {
  const hits = [];
  const re = /<Link\b[^>]*className=(?:"[^"]*\bui-btn\b[^"]*"|\{[^}]*\bui-btn\b[^}]*\})/gs;
  for (const m of tsx.matchAll(re)) {
    const line = tsx.slice(0, m.index).split('\n').length;
    hits.push(`${rel}:${line}: ${m[0].replace(/\s+/g, ' ')}`);
  }
  return hits;
}

test('interactive controls keep >= 14px font-size floor (DESIGN.md)', () => {
  const hits = [];
  const usedAllow = new Set();
  for (const rel of CSS) {
    if (CSS_COLOUR_ALLOW.has(rel)) continue;
    hits.push(...findUndersizedControlFontSizes(cssBody(rel), rel, LEGACY_SMALL_CONTROL_FONT_ALLOW, usedAllow));
  }
  assert.deepEqual(
    hits,
    [],
    'Interactive controls must use >= 14px font-size (DESIGN.md). Migrate to components/ui/ primitives instead:\n' +
      hits.join('\n'),
  );
  const staleAllow = [...LEGACY_SMALL_CONTROL_FONT_ALLOW].filter((entry) => !usedAllow.has(entry));
  assert.deepEqual(
    staleAllow,
    [],
    'Remove stale LEGACY_SMALL_CONTROL_FONT_ALLOW entries that no longer match a sub-14px control:\n' +
      staleAllow.join('\n'),
  );
});

test('interactive controls keep >= 44px target height floor (DESIGN.md)', () => {
  const hits = [];
  const usedAllow = new Set();
  const missingCoarseOverrides = [];
  for (const rel of CSS) {
    if (CSS_COLOUR_ALLOW.has(rel)) continue;
    const body = cssBody(rel);
    hits.push(...findUndersizedControlHeights(body, rel, LEGACY_SHORT_CONTROL_HEIGHT_ALLOW, usedAllow));
    missingCoarseOverrides.push(
      ...findMissingCoarsePointer44pxOverrides(body, rel, COMPACT_DESKTOP_COARSE_44PX_REQUIRED),
    );
  }
  assert.deepEqual(
    hits,
    [],
    'Interactive controls must keep >= 44px height/min-height (DESIGN.md). Migrate to components/ui/ primitives instead:\n' +
      hits.join('\n'),
  );
  const staleAllow = [...LEGACY_SHORT_CONTROL_HEIGHT_ALLOW].filter((entry) => !usedAllow.has(entry));
  assert.deepEqual(
    staleAllow,
    [],
    'Remove stale LEGACY_SHORT_CONTROL_HEIGHT_ALLOW entries that no longer match a sub-44px control:\n' +
      staleAllow.join('\n'),
  );
  assert.deepEqual(
    missingCoarseOverrides,
    [],
    'Compact desktop controls must define a @media (pointer: coarse), (max-width: 639px) >= 44px override:\n' +
      missingCoarseOverrides.join('\n'),
  );
});

test('no new raw .ui-btn or .ui-chip <button> elements outside components/ui/', () => {
  const violations = [];
  const seenLegacy = new Set();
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
    if (LEGACY_RAW_UI_BUTTON_MAX.has(rel)) {
      seenLegacy.add(rel);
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
  const staleLegacy = [...LEGACY_RAW_UI_BUTTON_MAX.keys()].filter((rel) => !seenLegacy.has(rel));
  assert.deepEqual(
    staleLegacy,
    [],
    'Remove stale LEGACY_RAW_UI_BUTTON_MAX entries for files that no longer exist:\n' + staleLegacy.join('\n'),
  );
});

test('text inputs and selects keep >= 16px font-size to prevent iOS Safari auto-zoom', () => {
  const hits = [];
  for (const rel of CSS) {
    if (CSS_COLOUR_ALLOW.has(rel)) continue;
    hits.push(...findUndersizedInputSelectFontSizes(cssBody(rel), rel, LEGACY_SUB16_INPUT_SELECT_ALLOW));
  }
  assert.deepEqual(
    hits,
    [],
    'Text inputs and selects must use >= 16px font-size (.ui-input / TextField / SelectField) to prevent iOS Safari auto-zoom:\n' +
      hits.join('\n'),
  );
});

test('no new raw .ui-btn <Link> elements outside components/ui/', () => {
  const violations = [];
  for (const rel of TSX) {
    if (rel.startsWith('components/ui/')) continue;
    const text = readFileSync(join(ROOT, rel), 'utf8');
    const hits = findRawUiPrimitiveLinks(text, rel);
    if (ZERO_RAW_UI_LINK_FILES.includes(rel)) {
      assert.equal(
        hits.length,
        0,
        `${rel} must have 0 raw .ui-btn <Link> elements (found ${hits.length}):\n${hits.join('\n')}`,
      );
      continue;
    }
    const max = LEGACY_RAW_UI_LINK_MAX.get(rel) ?? 0;
    if (hits.length > max) {
      violations.push(`${rel}: found ${hits.length} raw .ui-btn <Link> element(s) (limit ${max}):\n${hits.join('\n')}`);
    }
  }
  assert.deepEqual(
    violations,
    [],
    'Use LinkButton from components/ui/Button instead of raw <Link className="ui-btn...">:\n' +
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
    .custom-table summary { font-size: 13px; }
    .custom-grid__tile { font-size: 13px; }
    .custom-header__count-trigger { font-size: 13px; }
    .custom-nav__cell { font-size: 13px; }
    .custom-sticky__more { font-size: 13px; }
    .custom-details__copy { font-size: 13px; }
    .custom-clickable { cursor: pointer; font-size: 13px; }
  `;
  const fontHits = findUndersizedControlFontSizes(badFontCss, 'bad-font.css');
  assert.equal(fontHits.length, 10, `Expected 10 sub-14px font violations, got: ${fontHits.join(', ')}`);

  const staleFontUsed = new Set();
  const staleFontAllow = new Set(['bad-font.css::.custom-btn', 'bad-font.css::.deleted-selector']);
  findUndersizedControlFontSizes(badFontCss, 'bad-font.css', staleFontAllow, staleFontUsed);
  assert.deepEqual(
    [...staleFontAllow].filter((entry) => !staleFontUsed.has(entry)),
    ['bad-font.css::.deleted-selector'],
    'Detects stale allowlist entries that no longer match any rule',
  );

  const badHeightCss = `
    .custom-dismiss { width: 24px; height: 24px; }
    .custom-input { height: 38px; }
    .custom-btn { min-height: 36px; }
    .custom-switch { height: 28px; }
    .custom-toggle { min-height: 36px; }
    .custom-footer-link { height: 24px; }
    .custom-switch__track { height: 28px; }
    .custom-switch__thumb { height: 22px; }
  `;
  const heightHits = findUndersizedControlHeights(badHeightCss, 'bad-height.css');
  assert.equal(heightHits.length, 6, `Expected 6 sub-44px height violations, got: ${heightHits.join(', ')}`);

  const coarsePassCss = `
    .compact-ctrl { min-height: 36px; }
    @media (pointer: coarse), (max-width: 639px) {
      .compact-ctrl { min-height: 44px; }
    }
  `;
  const coarseFailCss = `
    .compact-ctrl { min-height: 36px; }
  `;
  const requiredFixture = new Set(['fixture.css::.compact-ctrl']);
  assert.deepEqual(
    findMissingCoarsePointer44pxOverrides(coarsePassCss, 'fixture.css', requiredFixture),
    [],
    'Accepts compact control with @media (pointer: coarse), (max-width: 639px) 44px override',
  );
  assert.equal(
    findMissingCoarsePointer44pxOverrides(coarseFailCss, 'fixture.css', requiredFixture).length,
    1,
    'Rejects compact control missing coarse-pointer 44px override',
  );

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

  const badInputCss = `
    .my-tag-input { font-size: 14px; }
    .my-filter-select { font-size: var(--text-sm); }
    .my-good-input { font-size: 16px; }
  `;
  const sub16Hits = findUndersizedInputSelectFontSizes(badInputCss, 'bad-input.css');
  assert.equal(sub16Hits.length, 2, `Expected 2 sub-16px input/select violations, got: ${sub16Hits.join(', ')}`);

  const badLinkTsx = `
    export function BadLink() {
      return (
        <div>
          <LinkButton href="/practice" variant="primary">Good</LinkButton>
          <Link href="/practice" className="ui-btn ui-btn--primary">Bad</Link>
        </div>
      );
    }
  `;
  const rawLinkHits = findRawUiPrimitiveLinks(badLinkTsx, 'BadLink.tsx');
  assert.equal(rawLinkHits.length, 1, `Expected 1 raw primitive Link violation, got: ${rawLinkHits.join(', ')}`);
});

const DYNAMIC_CLASS_PREFIXES = ['ui-btn--', 'ui-card--pad-', 'detail-shell--', 'rd-bulk-badge--'];
const SELECTOR_SCAN_DIRS = ['app', 'components', 'lib', 'tests', 'scripts', 'video/src'];
const SELECTOR_SCAN_EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.html'];
const STUDENT_ORPHAN_STYLESHEETS = [
  'app/globals.css',
  ...walk('app/styles', ['.css']).sort(),
];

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

test('every CSS class selector in app/globals.css and app/styles/*.css is referenced in active source or test files', () => {
  const files = SELECTOR_SCAN_DIRS.flatMap((dir) => walk(dir, SELECTOR_SCAN_EXTS));
  const corpus = files.map((rel) => readFileSync(join(ROOT, rel), 'utf8')).join('\n');
  const orphaned = [];
  for (const rel of STUDENT_ORPHAN_STYLESHEETS) {
    if (CSS_COLOUR_ALLOW.has(rel)) continue;
    const css = readFileSync(join(ROOT, rel), 'utf8');
    for (const cls of findOrphanedCssClasses(css, corpus)) {
      orphaned.push(`${rel}: .${cls}`);
    }
  }
  assert.deepEqual(
    orphaned,
    [],
    `Unreferenced CSS class selector(s) in student stylesheets (${orphaned.length}). Remove dead rules or reference them in active code:\n` +
      orphaned.map((c) => `  ${c}`).join('\n'),
  );

  // Verify the guard catches dead selectors while honoring the explicit dynamic prefix allowlist.
  const fixtureCss = `
    .active-class { color: var(--ink); }
    .dead-fixture-class { color: var(--pen); }
    .ui-btn--dynamic-variant { color: var(--ink); }
    .ui-card--pad-custom { padding: 0; }
    .rd-bulk-badge--high { color: var(--ok); }
  `;
  const fixtureOrphans = findOrphanedCssClasses(fixtureCss, '<div className="active-class" />');
  assert.deepEqual(fixtureOrphans, ['dead-fixture-class']);
});


// Non-printable internal dark-mode tokens that do not need @media print light-paper resets.
const PRINT_TOKEN_ALLOWLIST = new Set([
  '--scrim',
  '--skeleton-base',
  '--skeleton-shine',
  '--skeleton-inner',
]);

// Sticky/fixed/absolute selectors intentionally excluded from @media print display: none !important.
const PRINT_STICKY_FIXED_ALLOWLIST = new Set([
  // Zero-size holder for shared SVG gradients; display: none would break the charts that use them.
  '.svg-defs',
  // Visually hidden screen-reader utility (never visibly printed).
  '.sr-only',
  // Desktop split-view question stem column (intentionally printable study content).
  '.mp-quiz-split__left',
  // Desktop mock question-palette side rail inside @media (min-width: 960px); review rail is hidden via .mp-review-rail.
  '.mp-mock-shell__rail',
  // Internal reviewer-desk / readiness top bar and mode badge (non-student routes; student pages use .ui-appbar).
  '.top',
  '.review-top .workspace-mode',
  // Descendants of .tour, which is already hidden via .tour { display: none !important }.
  '.tour__spot',
  '.tour__card',
  '.tour__scrim',
  // Descendant of .ui-nav, which is already hidden via .ui-nav { display: none !important }.
  '.ui-nav__pending[data-pending="true"]',
  // Descendants of palette rails/sheets (hidden via .mp-review-rail / .ui-sheet).
  '.mp-palette__dot-flag',
  '.mp-palette__dot-saved',
  '.mp-palette__flag',
  '.mp-palette__saved-flag',
  '.mp-palette__draft-dot',
  '.mp-review-palette__dot-flag',
  '.mp-review-palette__flag',
  // Inline decorative/layout positioning inside printable content and controls.
  '.ui-option__strike',
  '.rd-bulk-search__icon',
  '.omr-hero__note',
  '.examiner-score-mark__ring',
  '.step-circle__ring',
  '.h2-ring__center',
  '.h2-treemap__slot',
  '.h2-treemap__dot',
  '.ms2-tile__svg',
  '.ms2-subj-row__fill',
  '.mt2-step__line',
  '.et-search-icon',
  '.rd-contrast-card__link::after',
  '.rd-switch__track::before',
  '.rd-switch__thumb',
  '.rd-set-sr-field--compact .ui-field__label',
]);

function splitSelectorList(prelude) {
  const selectors = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < prelude.length; i++) {
    const ch = prelude[i];
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      const sel = prelude.slice(start, i).trim().replace(/\s+/g, ' ');
      if (sel) selectors.push(sel);
      start = i + 1;
    }
  }
  const tail = prelude.slice(start).trim().replace(/\s+/g, ' ');
  if (tail) selectors.push(tail);
  return selectors;
}

function collectDarkModeTokens(tokenCss) {
  const darkTokens = new Set();
  function walkBlocks(css) {
    for (const block of parseTopLevelBlocks(css)) {
      if (block.prelude.startsWith('@media')) {
        walkBlocks(block.body);
      } else if (/\[data-theme="dark"\]|:root:not\(\[data-theme="light"\]\)/.test(block.prelude)) {
        for (const prop of declaredCustomProps(block.body)) darkTokens.add(prop);
      }
    }
  }
  walkBlocks(tokenCss);
  return darkTokens;
}

function findPrintTokenResetBlock(printBody) {
  return parseTopLevelBlocks(printBody).find(
    (b) =>
      /:root\b/.test(b.prelude) &&
      /\[data-theme="dark"\]/.test(b.prelude) &&
      /:root:not\(\[data-theme="light"\]\)/.test(b.prelude),
  );
}

function findMissingPrintTokens(tokenCss, printBody, allowlist = PRINT_TOKEN_ALLOWLIST) {
  const darkTokens = collectDarkModeTokens(tokenCss);
  const resetBlock = findPrintTokenResetBlock(printBody);
  const printTokens = new Set(resetBlock ? declaredCustomProps(resetBlock.body) : []);
  return [...darkTokens].filter((prop) => !allowlist.has(prop) && !printTokens.has(prop));
}

function extractPrintHiddenSelectors(printBody) {
  const hidden = new Set();
  for (const block of parseTopLevelBlocks(printBody)) {
    if (/(?:^|;)\s*display\s*:\s*none\s*!important\b/i.test(block.body)) {
      for (const sel of splitSelectorList(block.prelude)) hidden.add(sel);
    }
  }
  return hidden;
}

function collectStickyFixedSelectors(css) {
  const found = new Set();
  function walkBlocks(source) {
    for (const block of parseTopLevelBlocks(source)) {
      if (/^@media\s+print\b/i.test(block.prelude) || /^@keyframes\b/i.test(block.prelude)) continue;
      if (block.prelude.startsWith('@media') || block.prelude.startsWith('@supports')) {
        walkBlocks(block.body);
      } else if (/(?:^|;)\s*position\s*:\s*(?:sticky|fixed|absolute)\b/i.test(block.body)) {
        for (const sel of splitSelectorList(block.prelude)) found.add(sel);
      }
    }
  }
  walkBlocks(css);
  return found;
}

function findMissingPrintStickyFixedSelectors(cssByFile, printBody, allowlist = PRINT_STICKY_FIXED_ALLOWLIST) {
  const hidden = extractPrintHiddenSelectors(printBody);
  const missing = [];
  for (const [rel, css] of Object.entries(cssByFile)) {
    for (const sel of collectStickyFixedSelectors(css)) {
      if (!allowlist.has(sel) && !hidden.has(sel)) {
        missing.push(`${rel}: ${sel}`);
      }
    }
  }
  return missing;
}

test('@media print consolidates ink-safe light-paper tokens and hides navigation chrome', () => {
  const globals = stripComments(readFileSync(join(ROOT, 'app/globals.css'), 'utf8'));
  const printBlocks = parseTopLevelBlocks(globals).filter((b) => /^@media\s+print\b/.test(b.prelude));
  assert.equal(printBlocks.length, 1, `Expected 1 consolidated @media print block in app/globals.css, found ${printBlocks.length}`);
  const printBody = printBlocks[0].body;

  // Resets dark-mode tokens for both explicit [data-theme="dark"] and OS prefers-color-scheme: dark.
  const resetBlock = findPrintTokenResetBlock(printBody);
  assert.ok(resetBlock, '@media print defines a token reset block for :root, [data-theme="dark"], and :root:not([data-theme="light"])');
  const printVars = parseVars(resetBlock.body);
  assert.equal(printVars['--bg']?.toUpperCase(), '#FFFFFF', '@media print resets --bg to white');
  assert.equal(printVars['--surface']?.toUpperCase(), '#FFFFFF', '@media print resets --surface to white');
  assert.equal(printVars['--ink']?.toUpperCase(), '#15171C', '@media print resets --ink to dark ink');
  assert.equal(printVars['--stem-highlight']?.toUpperCase(), '#FEF3C7', '@media print resets --stem-highlight to pale amber');
  assert.ok(
    contrastRatio(printVars['--ink'], printVars['--stem-highlight']) >= 16,
    'Printed --ink on --stem-highlight must meet >= 16:1 contrast',
  );
  assert.match(printBody, /print-color-adjust\s*:\s*exact/, '@media print preserves print-color-adjust: exact');

  // Dynamic dark-token parity: every non-exempt custom property overridden in dark or high-contrast dark blocks is reset in @media print.
  const missingTokens = findMissingPrintTokens(tokenBlock(), printBody);
  assert.deepEqual(
    missingTokens,
    [],
    `Dark-mode token(s) missing from @media print reset block (reset them or document in PRINT_TOKEN_ALLOWLIST):\n${missingTokens.join('\n')}`,
  );

  // Structural sticky/fixed selector parity across app/globals.css and app/styles/*.css.
  const printScanFiles = [
    'app/globals.css',
    ...readdirSync(join(ROOT, 'app/styles'))
      .filter((name) => name.endsWith('.css'))
      .sort()
      .map((name) => join('app/styles', name)),
  ];
  const cssByFile = Object.fromEntries(
    printScanFiles.map((rel) => [rel, stripComments(readFileSync(join(ROOT, rel), 'utf8'))]),
  );
  const missingStickyFixed = findMissingPrintStickyFixedSelectors(cssByFile, printBody);
  assert.deepEqual(
    missingStickyFixed,
    [],
    `Sticky/fixed selector(s) missing from @media print display: none !important (hide them or document in PRINT_STICKY_FIXED_ALLOWLIST):\n${missingStickyFixed.join('\n')}`,
  );

  // Hides all 14 legacy selectors and all 16 newly audited chrome/overlay/toolbar selectors.
  const hiddenSelectors = extractPrintHiddenSelectors(printBody);
  for (const sel of [
    // Legacy 14 selectors
    '.ui-appbar',
    '.ui-nav',
    '.pwa-banner',
    '.skip',
    '.home-actions',
    '.student-cta',
    '.detail-back',
    '.detail-actions',
    '.detail-header__action',
    '.tip-slip',
    '.first-q-note',
    '.onboard__topbar',
    '.onboard__actions',
    '.guide__footer',
    // Focus question chrome
    '.q2-header',
    '.q2-sticky',
    '.et-drawer',
    '.et-calc-popover',
    // Shared overlays, utility, and sticky bars
    '.ui-print-hide',
    '.ui-sheet',
    '.ui-toast-region',
    '.ui-segmented',
    '.student-sticky',
    '.h2-guest-save',
    '.h2-rest-card__actions',
    '.mp-mock-bar',
    '.mp-report-actions',
    '.mp-changes-card__links',
    '.mp-review-filters',
    '.mp-review-cta',
    '.mp-review-mobile-bar',
    '.mp-review-rail',
    '.mp-stem-toolbar',
    '.mp-stem-toolbar--rationale',
    '.mp-sel-bar',
    '.mp-tag-bar',
    // Bank, saved, notes, and log toolbars
    '.rd-bank-search',
    '.rd-saved-toolbar',
    '.rd-notes-toolbar',
    '.rd-log-sticky',
    // Mark sheet, traps, and onboarding chrome
    '.ms2-drill-actions',
    '.ms2-drill-chev',
    '.ms2-trend__chips',
    '.mt2-row-delete',
    '.tour',
  ]) {
    assert.ok(hiddenSelectors.has(sel), `@media print must hide ${sel} with display: none !important`);
  }
  assert.match(printBody, /max-width\s*:\s*none\s*!important/, '@media print removes main max-width cap');
});

test('@media print parity guards catch missing dark tokens and unhidden sticky/fixed selectors in negative fixtures', () => {
  const fixtureTokenCss = `
    [data-theme="dark"] {
      --bg: #111318;
      --stem-highlight: #423718;
      --scrim: rgb(0 0 0 / .6);
    }
    @media (prefers-contrast: more) {
      [data-theme="dark"] {
        --stem-highlight: #5C4B16;
      }
    }
  `;
  const incompletePrintBody = `
    :root,
    [data-theme="dark"],
    :root:not([data-theme="light"]) {
      --bg: #FFFFFF;
    }
    .ui-nav {
      display: none !important;
    }
  `;
  assert.deepEqual(
    findMissingPrintTokens(fixtureTokenCss, incompletePrintBody),
    ['--stem-highlight'],
    'Token parity guard must flag dark-mode --stem-highlight when omitted from @media print',
  );

  const fixtureCssByFile = {
    'app/globals.css': `
      .ui-nav { position: fixed; bottom: 0; }
      .mp-quiz-split__left { position: sticky; top: 0; }
      .mp-sel-bar { position: absolute; top: 0; }
      .sr-only { position: absolute; width: 1px; height: 1px; }
    `,
    'app/styles/redesign-screens.css': `
      .rd-log-sticky { position: sticky; bottom: 0; }
    `,
  };
  assert.deepEqual(
    findMissingPrintStickyFixedSelectors(fixtureCssByFile, incompletePrintBody),
    ['app/globals.css: .mp-sel-bar', 'app/styles/redesign-screens.css: .rd-log-sticky'],
    'Sticky/fixed/absolute selector guard must flag unhidden sticky, fixed, and absolute overlay chrome while respecting the allowlist',
  );
});

test('.ui-sheet hardens mobile viewport sizing, safe-area padding, scroll containment, and close-button feedback', () => {
  const globals = stripComments(readFileSync(join(ROOT, 'app/globals.css'), 'utf8'));
  const sheetBlock = globals.match(/\.ui-sheet\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.ok(sheetBlock, 'Expected .ui-sheet rule in app/globals.css');
  assert.match(
    sheetBlock,
    /max-height\s*:\s*85vh\s*;\s*max-height\s*:\s*85dvh\s*;/,
    '.ui-sheet must declare max-height: 85vh followed by max-height: 85dvh',
  );
  assert.match(
    sheetBlock,
    /overscroll-behavior\s*:\s*contain\s*;/,
    '.ui-sheet must declare overscroll-behavior: contain',
  );

  const bodyBlock = globals.match(/\.ui-sheet__body\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.ok(bodyBlock, 'Expected .ui-sheet__body rule in app/globals.css');
  assert.match(
    bodyBlock,
    /padding\s*:\s*0\s+var\(--space-5\)\s+calc\(var\(--space-5\)\s*\+\s*env\(safe-area-inset-bottom,\s*0px\)\)\s*;/,
    '.ui-sheet__body must include env(safe-area-inset-bottom, 0px) in bottom padding',
  );
  assert.match(
    bodyBlock,
    /overscroll-behavior\s*:\s*contain\s*;/,
    '.ui-sheet__body must declare overscroll-behavior: contain',
  );

  const closeHoverBlock = globals.match(/\.ui-sheet__close:hover\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.ok(closeHoverBlock, 'Expected .ui-sheet__close:hover rule in app/globals.css');
  assert.match(closeHoverBlock, /background\s*:\s*var\(--surface-2\)\s*;/);
  assert.match(closeHoverBlock, /color\s*:\s*var\(--ink\)\s*;/);

  const closeActiveBlock = globals.match(/\.ui-sheet__close:active\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.ok(closeActiveBlock, 'Expected .ui-sheet__close:active rule in app/globals.css');
  assert.match(closeActiveBlock, /transform\s*:\s*translateY\(1px\)\s*;/);
});

const AUDITED_FEATURE_CSS = [
  'app/styles/redesign-home.css',

  'app/globals.css',
  'app/styles/redesign-home.css',
  'app/styles/redesign-screens.css',
  'app/styles/redesign-progress.css',
  'app/styles/redesign-question.css',
];

function isHoverMediaPrelude(prelude) {
  return (
    /^@media\b/i.test(prelude) &&
    !/\bnot\s*\(\s*hover\s*:\s*hover\s*\)/i.test(prelude) &&
    /\(\s*hover\s*:\s*hover\s*\)/i.test(prelude)
  );
}

function findUnguardedHoverRules(css, rel = '<inline>') {
  const hits = [];
  function walkBlocks(blockCss, insideHoverMedia) {
    for (const {prelude, body} of parseTopLevelBlocks(blockCss)) {
      if (/^@(?:media|supports|layer|container)\b/i.test(prelude)) {
        walkBlocks(body, insideHoverMedia || isHoverMediaPrelude(prelude));
      } else if (!prelude.startsWith('@') && !insideHoverMedia) {
        for (const sel of splitTopLevel(prelude.replace(/\s+/g, ' '))) {
          if (/:hover\b/i.test(sel)) {
            hits.push(`${rel}: ${sel}`);
          }
        }
      }
    }
  }
  walkBlocks(stripComments(css), false);
  return hits;
}

function extractUnguardedSelectors(css) {
  const selectors = new Set();
  function walkBlocks(blockCss, insideHoverMedia) {
    for (const {prelude, body} of parseTopLevelBlocks(blockCss)) {
      if (/^@(?:media|supports|layer|container)\b/i.test(prelude)) {
        walkBlocks(body, insideHoverMedia || isHoverMediaPrelude(prelude));
      } else if (!prelude.startsWith('@') && !insideHoverMedia) {
        for (const sel of splitTopLevel(prelude.replace(/\s+/g, ' '))) {
          selectors.add(sel);
        }
      }
    }
  }
  walkBlocks(stripComments(css), false);
  return selectors;
}

// Selectors whose `transform` is mutated dynamically via inline styles at runtime rather than a CSS state rule.
const DEAD_TRANSITION_ALLOW = new Set([
  'app/globals.css:.ui-progress__bar',
  'app/globals.css:.q2-header__bar-fill',
  'app/styles/redesign-home.css:.tour__spot',
]);

// Legacy home stylesheet whose static links/controls predate the per-stylesheet :active audit.
const STYLESHEET_ACTIVE_ALLOW = new Set([
  'app/styles/redesign-home.css',
]);

// Legacy z-index: var(--z-popover) rules that are intentionally exempt from --shadow-pop / ui-rise:
// - .ui-toast-region: pointer-events:none positioning wrapper (inner .ui-toast carries ui-rise).
// - .chart-tip: pointer-anchored chart hover tooltip with coordinate transform and --shadow-1.
const POPOVER_MOTION_SHADOW_ALLOW = new Set([
  'app/globals.css:.ui-toast-region',
  'app/globals.css:.chart-tip',
]);

// Legacy cursor:pointer selectors outside Batch 14 that are intentionally static or use custom active styling.
// Lower this set as legacy controls adopt .ui-tactile; never add new controls here.
const LEGACY_STATIC_CONTROL_ALLOW = new Set([
  'app/globals.css:.ui-segmented__item',
  'app/globals.css:.exam-date-field__clear',
  'app/globals.css:.kit-theme-switch__btn',
  'app/globals.css:.student-tab',
  'app/globals.css:.student-result',
  'app/globals.css:.concepts__cell',
  'app/globals.css:.trust-strip__summary',
  'app/globals.css:.access-alt__summary',
  'app/globals.css:.pwa-banner__btn',
  'app/globals.css:.pwa-banner__dismiss',
  'app/globals.css:.onboard-card',
  'app/globals.css:.first-week__btn',
  'app/globals.css:.mp-stem-tool-btn',
  'app/globals.css:.mp-stem-clear-btn',
  'app/globals.css:.mp-stem-word',
  'app/globals.css:.mp-stem-highlight',
  'app/globals.css:.mp-stem-note-btn',
  'app/globals.css:.mp-review-select',
  'app/globals.css:.mp-note-btn',
  'app/globals.css:.mp-note-panel__guard-btn',
  'app/globals.css:.mp-note-preview__edit',
  'app/styles/redesign-screens.css:.rd-bank-search__clear',
  'app/styles/redesign-screens.css:.rd-saved-note-toggle',
  'app/styles/redesign-screens.css:.rd-saved-unsave',
  'app/styles/redesign-screens.css:.rd-log-platform',
  'app/styles/redesign-screens.css:.rd-log-row',
  'app/styles/redesign-screens.css:.rd-set-row',
  'app/styles/redesign-screens.css:.rd-set-select',
  'app/styles/redesign-screens.css:.rd-switch',
  'app/styles/redesign-screens.css:.rd-reset-check',
  'app/styles/redesign-screens.css:.rd-bulk-check',
  'app/styles/redesign-screens.css:.rd-set-anki-pool',
  'app/styles/redesign-screens.css:.rd-set-anki-checkbox',
  'app/styles/redesign-screens.css:.rd-set-anki-select',
  'app/styles/redesign-progress.css:.ms2-trend__range',
  'app/styles/redesign-question.css:.q2-header__count-trigger',
  'app/styles/redesign-question.css:.q2-header__seg-btn',
  'app/styles/redesign-question.css:.q2-nav__cell',
  'app/styles/redesign-question.css:.q2-reading__trigger',
  'app/styles/redesign-question.css:.q2-reading__close',
  'app/styles/redesign-question.css:.q2-support-details__summary',
  'app/styles/redesign-question.css:.q2-support-details__copy',
  'app/styles/redesign-question.css:.q2-sticky__link',
  'app/styles/redesign-question.css:.q2-sticky__more',
  'app/styles/redesign-question.css:.et-trigger',
  'app/styles/redesign-question.css:.et-panel-close',
  'app/styles/redesign-question.css:.et-calc-key',
  'app/styles/redesign-question.css:.et-tool-fallback__retry',
  'app/styles/redesign-question.css:.q2-more-sheet__row',
  'app/styles/redesign-question.css:.q2-more-sheet__back',
]);

function extractTsxClassNameExprs(source) {
  const exprs = [];
  for (let i = 0; i < source.length; i++) {
    const idx = source.indexOf('className=', i);
    if (idx === -1) break;
    const after = idx + 'className='.length;
    const ch = source[after];
    if (ch === '"' || ch === "'") {
      const end = source.indexOf(ch, after + 1);
      if (end !== -1) {
        exprs.push(source.slice(after + 1, end));
        i = end;
      }
    } else if (ch === '{') {
      let depth = 1;
      let j = after + 1;
      while (j < source.length && depth > 0) {
        if (source[j] === '{') depth++;
        else if (source[j] === '}') depth--;
        j++;
      }
      exprs.push(source.slice(after + 1, j - 1));
      i = j - 1;
    }
  }
  return exprs;
}

function classNameHasToken(expr, token) {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[\\s'"\`])${escaped}(?=$|[\\s'"\`$])`).test(expr);
}

function allTsxUsagesPairUtility(className, utilities, tsxExprs) {
  let matches = 0;
  for (const expr of tsxExprs) {
    if (!classNameHasToken(expr, className)) continue;
    matches++;
    if (!utilities.some((util) => classNameHasToken(expr, util))) {
      return {found: true, allPaired: false, matches};
    }
  }
  return {found: matches > 0, allPaired: matches > 0, matches};
}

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

// Elements whose transform is mutated via inline JS styles (e.g. HomeTour spotlight positioning) rather than a CSS state rule.
const JS_DRIVEN_TRANSFORM_ALLOW = new Set(['app/styles/redesign-home.css::.tour__spot']);

function findDeadTransitions(css, rel = '<inline>', props = ['transform'], allow = new Set()) {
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
      if (allow.has(`${rel}:${baseClass}`)) continue;
      const escaped = baseClass.slice(1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const refRe = new RegExp(`(?:^|[\\s>+~,(])\\.${escaped}(?:--[a-zA-Z0-9_-]+)?(?=$|[\\s>+~,.#:\\[])`);
      for (const prop of transitionedProps) {
        if (prop === 'transform' && JS_DRIVEN_TRANSFORM_ALLOW.has(`${rel}::${baseClass}`)) continue;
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

function findStylesheetsMissingActiveStates(entries, allow = new Set()) {
  const hits = [];
  for (const {rel, css} of entries) {
    if (allow.has(rel)) continue;
    const rules = extractCssRules(stripComments(css));
    const hasHover = rules.some((r) => r.selectors.some((s) => /:hover\b/.test(s)));
    const hasActive = rules.some((r) => r.selectors.some((s) => /:active\b/.test(s)));
    if (hasHover && !hasActive) {
      hits.push(`${rel}: defines :hover rules without any :active press feedback`);
    }
  }
  return hits;
}

function findPopoverMotionAndShadowGaps(entries, tsxExprs, allow = new Set()) {
  const hits = [];
  for (const {rel, css} of entries) {
    const rules = extractCssRules(stripComments(css));
    const bodyBySelector = new Map();
    for (const r of rules) {
      for (const sel of r.selectors) {
        bodyBySelector.set(sel, (bodyBySelector.get(sel) ?? '') + '\n' + r.body);
      }
    }
    for (const [sel, body] of bodyBySelector) {
      if (!/^\.[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(sel)) continue;
      if (!/(?:^|[;\s])z-index\s*:\s*var\(\s*--z-popover\s*\)/.test(body)) continue;
      if (allow.has(`${rel}:${sel}`)) continue;

      if (!/(?:^|[;\s])box-shadow\s*:\s*var\(\s*--shadow-pop\s*\)/.test(body)) {
        hits.push(`${rel}: ${sel} declares z-index: var(--z-popover) without box-shadow: var(--shadow-pop)`);
      }

      const hasCssMotion = /animation\s*:[^;]*\bui-rise\b[^;]*\bvar\(\s*--dur-base\s*\)[^;]*\bvar\(\s*--ease-out\s*\)/.test(body);
      const tsxUtility = allTsxUsagesPairUtility(sel.slice(1), ['ui-popover-enter'], tsxExprs);
      if (!hasCssMotion && !tsxUtility.allPaired) {
        hits.push(`${rel}: ${sel} declares z-index: var(--z-popover) without ui-rise entrance motion or .ui-popover-enter`);
      }
    }
  }
  return hits;
}

function findUntactileInteractiveControls(entries, tsxExprs, allow = new Set()) {
  const hits = [];
  for (const {rel, css} of entries) {
    const rules = extractCssRules(stripComments(css));
    const bodyBySelector = new Map();
    for (const r of rules) {
      for (const sel of r.selectors) {
        bodyBySelector.set(sel, (bodyBySelector.get(sel) ?? '') + '\n' + r.body);
      }
    }
    for (const [sel, body] of bodyBySelector) {
      if (!/^\.[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(sel)) continue;
      if (!/(?:^|[;\s])cursor\s*:\s*pointer\b/.test(body)) continue;
      if (allow.has(`${rel}:${sel}`)) continue;

      const activeBody = bodyBySelector.get(`${sel}:active:not(:disabled)`) ?? '';
      const hasCssTactile =
        /touch-action\s*:\s*manipulation\b/.test(body) &&
        /-webkit-tap-highlight-color\s*:\s*transparent\b/.test(body) &&
        /transition\s*:[^;]*\bvar\(\s*--dur-fast\s*\)/.test(body) &&
        /(?:^|[;\s])(?:transform|opacity)\s*:/.test(activeBody);

      if (hasCssTactile) continue;

      const tsxUtility = allTsxUsagesPairUtility(sel.slice(1), ['ui-tactile', 'ui-chip', 'ui-btn'], tsxExprs);
      if (!tsxUtility.allPaired) {
        hits.push(
          `${rel}: ${sel} declares cursor: pointer without full tactile CSS rules (:active:not(:disabled) + --dur-fast + touch-action + tap-highlight) or .ui-tactile`,
        );
      }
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

test('student stylesheets have no dead transform transitions and redesign-progress.css has no dead opacity transitions', () => {
  const hits = [];
  for (const rel of AUDITED_FEATURE_CSS) {
    const props = rel === 'app/styles/redesign-progress.css' ? ['transform', 'opacity'] : ['transform'];
    hits.push(...findDeadTransitions(cssBody(rel), rel, props, DEAD_TRANSITION_ALLOW));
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

test('audited student stylesheets define shared motion/tactile utilities, popover elevation, disclosure motion, and :active press feedback', () => {
  const entries = AUDITED_FEATURE_CSS.map((rel) => ({rel, css: cssBody(rel)}));
  const missingActive = findStylesheetsMissingActiveStates(entries, STYLESHEET_ACTIVE_ALLOW);
  assert.deepEqual(missingActive, [], 'Student feature stylesheets with :hover rules must also define :active feedback');

  // Verify the stylesheet-level :active omission guard rejects hover-only fixtures.
  assert.equal(
    findStylesheetsMissingActiveStates([{rel: 'fixture.css', css: '.x:hover { color: var(--ink); }'}]).length,
    1,
    'Rejects hover-only stylesheet with zero :active rules',
  );

  const byFile = Object.fromEntries(entries.map(({rel, css}) => [rel, extractCssRules(stripComments(css))]));
  const findRule = (rel, selector) =>
    byFile[rel].find((r) => r.selectors.includes(selector));

  // 0. Shared motion and tactile utilities in app/globals.css + .mp-sel-bar elevation & translate composition.
  const popoverEnterRule = findRule('app/globals.css', '.ui-popover-enter');
  assert.ok(popoverEnterRule, 'Expected .ui-popover-enter in app/globals.css');
  assert.match(
    popoverEnterRule.body,
    /animation\s*:\s*ui-rise\s+var\(--dur-base\)\s+var\(--ease-out\)\s+both\b/,
    '.ui-popover-enter must animate with ui-rise var(--dur-base) var(--ease-out) both',
  );

  const tactileRule = findRule('app/globals.css', '.ui-tactile');
  assert.ok(tactileRule, 'Expected .ui-tactile in app/globals.css');
  assert.match(tactileRule.body, /touch-action\s*:\s*manipulation\b/);
  assert.match(tactileRule.body, /-webkit-tap-highlight-color\s*:\s*transparent\b/);
  assert.match(tactileRule.body, /transition\s*:\s*transform\s+var\(--dur-fast\)\s+var\(--ease-out\)/);
  const tactileActiveRule = findRule('app/globals.css', '.ui-tactile:active:not(:disabled)');
  assert.ok(tactileActiveRule, 'Expected .ui-tactile:active:not(:disabled) in app/globals.css');
  assert.match(tactileActiveRule.body, /transform\s*:\s*scale\(0\.97\)/);

  const selBarRule = findRule('app/globals.css', '.mp-sel-bar');
  assert.ok(selBarRule, 'Expected .mp-sel-bar in app/globals.css');
  assert.match(selBarRule.body, /box-shadow\s*:\s*var\(--shadow-pop\)/, '.mp-sel-bar must use --shadow-pop');
  assert.match(selBarRule.body, /(?:^|[;\s])translate\s*:/, '.mp-sel-bar must position via CSS translate');
  assert.doesNotMatch(selBarRule.body, /(?:^|[;\s])transform\s*:/, '.mp-sel-bar must not collide with ui-rise transform');

  const selBarBelowRule = findRule('app/globals.css', '.mp-sel-bar--below');
  assert.ok(selBarBelowRule, 'Expected .mp-sel-bar--below in app/globals.css');
  assert.match(selBarBelowRule.body, /(?:^|[;\s])translate\s*:/, '.mp-sel-bar--below must position via CSS translate');
  assert.doesNotMatch(selBarBelowRule.body, /(?:^|[;\s])transform\s*:/, '.mp-sel-bar--below must not collide with ui-rise transform');

  // 1. Five CSS-animated disclosures animate on mount with ui-rise at --dur-base.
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

  // 3. Audited interactive controls define --dur-fast composited transitions + :active press states.
  // Tag, manage-tag and planner preset controls are Chips, so .ui-chip carries their feedback.
  const activeControls = [
    ['app/globals.css', '.ui-chip', ':active:not(:disabled)'],
    ['app/globals.css', '.ui-appbar__mobile-icon', ':active'],
    ['app/globals.css', '.detail-back', ':active'],
    ['app/globals.css', '.onboard-card', ':active:not(:disabled)'],
    ['app/globals.css', '.onboard__cta', ':active:not(:disabled)'],
    ['app/globals.css', '.mp-queue-card', ':active'],
    ['app/styles/redesign-home.css', '.h2-link', ':active'],
    ['app/styles/redesign-home.css', '.h2-treemap__link', ':active'],
    ['app/styles/redesign-home.css', '.h2-treemap__overflow', ':active'],
    ['app/styles/redesign-home.css', '.tour__skip', ':active:not(:disabled)'],
    ['app/globals.css', '.ui-tactile', ':active:not(:disabled)'],
    ['app/styles/redesign-screens.css', '.mp-tag-bar__close', ':active:not(:disabled)'],
    ['app/styles/redesign-screens.css', '.support-faq-trigger', ':active:not(:disabled)'],
    ['app/styles/redesign-screens.css', '.rd-recent-runs__row', ':active'],
    ['app/styles/redesign-screens.css', '.rd-bank-concept-row', ':active'],
    ['app/styles/redesign-screens.css', '.rd-contrast-card', ':active'],
    ['app/styles/redesign-screens.css', '.rd-set-anki-pool', ':active'],
    ['app/styles/redesign-progress.css', '.ms2-subj-trigger', ':active:not(:disabled)'],
    ['app/styles/redesign-progress.css', '.ms2-pace-trigger', ':active:not(:disabled)'],
    ['app/styles/redesign-progress.css', '.ms2-coach-subj-trigger', ':active:not(:disabled)'],
    ['app/styles/redesign-progress.css', '.ms2-recall-trigger', ':active:not(:disabled)'],
    ['app/styles/redesign-progress.css', '.ms2-planner__day-cell', ':active:not(:disabled)'],
  ];
  for (const [rel, selector, activeSuffix] of activeControls) {
    const baseRule = findRule(rel, selector);
    assert.ok(baseRule, `Expected base rule ${selector} in ${rel}`);
    assert.match(baseRule.body, /touch-action\s*:\s*manipulation\b/, `${selector} in ${rel} must set touch-action: manipulation`);
    assert.match(baseRule.body, /-webkit-tap-highlight-color\s*:\s*transparent\b/, `${selector} in ${rel} must set -webkit-tap-highlight-color: transparent`);
    assert.match(baseRule.body, /transition\s*:[^;]*\bvar\(--dur-fast\)/, `${selector} in ${rel} must declare a var(--dur-fast) transition`);

    const activeSelector = `${selector}${activeSuffix}`;
    const activeRule = findRule(rel, activeSelector);
    assert.ok(activeRule, `Expected ${activeSelector} in ${rel}`);
    assert.match(
      activeRule.body,
      /(?:^|[;\s])(?:transform|opacity)\s*:/,
      `${activeSelector} in ${rel} must mutate transform or opacity`,
    );
  }

  // 4. All 6 Batch 14 popovers/disclosures pair with .ui-popover-enter and all 5 controls pair with .ui-tactile in TSX.
  const tsxExprs = TSX.flatMap((rel) => extractTsxClassNameExprs(readFileSync(join(ROOT, rel), 'utf8')));
  const batch14EnterClasses = [
    'mp-sel-bar',
    'q2-nav__popover',
    'q2-reading__popover',
    'q2-sticky__draft-guard',
    'q2-more-sheet__guard',
    'rd-set-anki-panel',
  ];
  for (const cls of batch14EnterClasses) {
    const usage = allTsxUsagesPairUtility(cls, ['ui-popover-enter'], tsxExprs);
    assert.ok(usage.found, `Expected .${cls} to be rendered in TSX`);
    assert.ok(usage.allPaired, `Every TSX usage of .${cls} must include .ui-popover-enter`);
  }

  const batch14TactileClasses = [
    'mp-sel-bar__btn',
    'mp-review-palette__tile',
  ];
  for (const cls of batch14TactileClasses) {
    const usage = allTsxUsagesPairUtility(cls, ['ui-tactile'], tsxExprs);
    assert.ok(usage.found, `Expected .${cls} to be rendered in TSX`);
    assert.ok(usage.allPaired, `Every TSX usage of .${cls} must include .ui-tactile`);
  }

  // 5. Pattern-based repo-wide guard: every z-index: var(--z-popover) rule requires --shadow-pop and entrance motion.
  const popoverGaps = findPopoverMotionAndShadowGaps(entries, tsxExprs, POPOVER_MOTION_SHADOW_ALLOW);
  assert.deepEqual(
    popoverGaps,
    [],
    'Every popover declaring z-index: var(--z-popover) must use box-shadow: var(--shadow-pop) and ui-rise motion:\n' +
      popoverGaps.join('\n'),
  );

  // 6. Pattern-based repo-wide guard: every interactive cursor:pointer control pairs tactile CSS rules or .ui-tactile.
  const untactileControls = findUntactileInteractiveControls(entries, tsxExprs, LEGACY_STATIC_CONTROL_ALLOW);
  assert.deepEqual(
    untactileControls,
    [],
    'Every interactive cursor:pointer control must declare tactile press rules or pair .ui-tactile:\n' +
      untactileControls.join('\n'),
  );

  // 7. Synthetic fixture tests verifying generalized guards catch regressions and accept compliant patterns.
  assert.equal(
    findPopoverMotionAndShadowGaps(
      [{rel: 'fixture.css', css: '.demo-pop { z-index: var(--z-popover); box-shadow: var(--shadow-1); animation: ui-rise var(--dur-base) var(--ease-out) both; }'}],
      [],
    ).length,
    1,
    'Rejects popover using --shadow-1 instead of --shadow-pop',
  );
  assert.equal(
    findPopoverMotionAndShadowGaps(
      [{rel: 'fixture.css', css: '.demo-pop { z-index: var(--z-popover); box-shadow: var(--shadow-pop); }'}],
      [],
    ).length,
    1,
    'Rejects popover missing entrance motion',
  );
  assert.equal(
    findPopoverMotionAndShadowGaps(
      [{rel: 'fixture.css', css: '.demo-pop { z-index: var(--z-popover); box-shadow: var(--shadow-pop); animation: ui-rise var(--dur-base) var(--ease-out) both; }'}],
      [],
    ).length,
    0,
    'Accepts popover with --shadow-pop and CSS ui-rise animation',
  );
  assert.equal(
    findPopoverMotionAndShadowGaps(
      [{rel: 'fixture.css', css: '.demo-pop { z-index: var(--z-popover); box-shadow: var(--shadow-pop); }'}],
      ['demo-pop ui-popover-enter'],
    ).length,
    0,
    'Accepts popover with --shadow-pop and TSX .ui-popover-enter utility',
  );

  assert.equal(
    findUntactileInteractiveControls(
      [{rel: 'fixture.css', css: '.demo-btn { cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; transition: transform var(--dur-fast) var(--ease-out); }'}],
      ['demo-btn'],
    ).length,
    1,
    'Rejects interactive control missing :active:not(:disabled) press feedback',
  );
  assert.equal(
    findUntactileInteractiveControls(
      [{rel: 'fixture.css', css: '.demo-btn { cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; transition: transform var(--dur-fast) var(--ease-out); } .demo-btn:active:not(:disabled) { transform: scale(0.97); }'}],
      ['demo-btn'],
    ).length,
    0,
    'Accepts interactive control with full tactile CSS rules',
  );
  assert.equal(
    findUntactileInteractiveControls(
      [{rel: 'fixture.css', css: '.demo-btn { cursor: pointer; }'}],
      ['demo-btn ui-tactile'],
    ).length,
    0,
    'Accepts interactive control paired with shared .ui-tactile utility in TSX',
  );
});

test('all student :hover rules are scoped inside @media (hover: hover) while non-hover states remain unguarded', () => {
  const hits = [];
  for (const rel of CSS) {
    if (CSS_COLOUR_ALLOW.has(rel)) continue;
    hits.push(...findUnguardedHoverRules(cssBody(rel), rel));
  }
  assert.deepEqual(
    hits,
    [],
    'Wrap student :hover rules in @media (hover: hover) to prevent sticky touch hover states:\n' + hits.join('\n'),
  );

  // Split combined selectors must keep keyboard focus, current-page, and expanded states outside @media (hover: hover).
  const unguardedGlobals = extractUnguardedSelectors(cssBody('app/globals.css'));
  for (const sel of [
    '.ui-appbar__mobile-icon[aria-current="page"]',
    '.mp-stem-word--removable:focus-visible',
    '.mp-stem-word--removable:focus',
  ]) {
    assert.ok(
      unguardedGlobals.has(sel),
      `Expected ${sel} in app/globals.css to remain unguarded outside @media (hover: hover)`,
    );
  }

  const unguardedScreens = extractUnguardedSelectors(cssBody('app/styles/redesign-screens.css'));
  for (const sel of [
    '.rd-saved-note-toggle[aria-expanded="true"]',
    '.rd-saved-tag-add[aria-expanded="true"]',
    '.rd-contrast-card:focus-within',
  ]) {
    assert.ok(
      unguardedScreens.has(sel),
      `Expected ${sel} in app/styles/redesign-screens.css to remain unguarded outside @media (hover: hover)`,
    );
  }

  // Unit assertions: reject unscoped :hover fixtures and accept @media (hover: hover) fixtures.
  assert.equal(
    findUnguardedHoverRules('.demo:hover { color: var(--ink); }', 'fixture.css').length,
    1,
    'Rejects unscoped :hover fixture',
  );
  assert.equal(
    findUnguardedHoverRules('.demo:hover, .demo:focus-visible { color: var(--ink); }', 'fixture.css').length,
    1,
    'Rejects unscoped combined :hover selector list',
  );
  assert.equal(
    findUnguardedHoverRules('@media not (hover: hover) { .demo:hover { color: var(--ink); } }', 'fixture.css').length,
    1,
    'Rejects negated @media not (hover: hover) fixture',
  );
  assert.equal(
    findUnguardedHoverRules('@media (hover: hover) { .demo:hover { color: var(--ink); } }', 'fixture.css').length,
    0,
    'Accepts @media (hover: hover) fixture',
  );
  assert.equal(
    findUnguardedHoverRules(
      '@media (forced-colors: active) { @media (hover: hover) { .demo:hover { outline: 2px solid LinkText; } } }',
      'fixture.css',
    ).length,
    0,
    'Accepts nested @media (hover: hover) inside @media (forced-colors: active)',
  );
});

test('scorecard typography, blank recheck contrast, optical sizing, tabular numerals, and flush ghost buttons meet DESIGN.md', () => {
  const globalsRules = extractCssRules(stripComments(cssBody('app/globals.css')));
  const screensRules = extractCssRules(stripComments(cssBody('app/styles/redesign-screens.css')));
  const progressRules = extractCssRules(stripComments(cssBody('app/styles/redesign-progress.css')));

  const findRule = (rules, selector) => rules.find((r) => r.selectors.includes(selector));

  // 1. Blank recheck dash uses --ink-3 for >= 4.5:1 AA contrast in light and dark themes.
  const blankScore = findRule(globalsRules, '.msheet-score__value--blank');
  assert.ok(blankScore, 'Expected .msheet-score__value--blank rule in app/globals.css');
  assert.match(blankScore.body, /\bcolor\s*:\s*var\(--ink-3\)/, '.msheet-score__value--blank must use var(--ink-3)');
  assert.doesNotMatch(blankScore.body, /var\(--line-strong\)/, '.msheet-score__value--blank must not use decorative --line-strong');

  // 2. Source Serif 4 display and numeral rules declare font-optical-sizing: auto.
  const opticalTargets = [
    [globalsRules, 'app/globals.css', '.msheet-score__value'],
    [globalsRules, 'app/globals.css', '.examiner-score-mark__value'],
    [globalsRules, 'app/globals.css', '.step-circle__num'],
    [screensRules, 'app/styles/redesign-screens.css', '.rd-log-summary__title'],
  ];
  for (const [rules, rel, selector] of opticalTargets) {
    const rule = findRule(rules, selector);
    assert.ok(rule, `Expected ${selector} in ${rel}`);
    assert.match(rule.body, /font-optical-sizing\s*:\s*auto\b/, `${selector} in ${rel} must declare font-optical-sizing: auto`);
  }

  // 3. Mark sheet and cost numerals declare font-variant-numeric: tabular-nums.
  const tabularTargets = [
    [globalsRules, 'app/globals.css', '.msheet-score__value'],
    [progressRules, 'app/styles/redesign-progress.css', '.ms2-cost__num'],
  ];
  for (const [rules, rel, selector] of tabularTargets) {
    const rule = findRule(rules, selector);
    assert.ok(rule, `Expected ${selector} in ${rel}`);
    assert.match(rule.body, /font-variant-numeric\s*:\s*tabular-nums\b/, `${selector} in ${rel} must declare font-variant-numeric: tabular-nums`);
  }

  // 4. Ghost buttons preserve 44px touch targets and padding while flush variants align optically left.
  const baseBtn = findRule(globalsRules, '.ui-btn');
  assert.ok(baseBtn, 'Expected .ui-btn in app/globals.css');
  assert.match(baseBtn.body, /min-height\s*:\s*44px\b/, '.ui-btn must keep min-height: 44px');
  assert.match(baseBtn.body, /padding\s*:\s*0\s+var\(--space-4\)/, '.ui-btn must keep padding: 0 var(--space-4)');

  const flushBtn = findRule(globalsRules, '.ui-btn--ghost.ui-btn--flush');
  assert.ok(flushBtn, 'Expected .ui-btn--ghost.ui-btn--flush in app/globals.css');
  assert.match(
    flushBtn.body,
    /margin-inline-start\s*:\s*calc\(\(var\(--space-4\)\s*\+\s*1px\)\s*\*\s*-1\)/,
    'Flush ghost buttons must offset horizontal padding + 1px border via negative margin-inline-start',
  );
  assert.equal(
    findRule(globalsRules, '.mp-note-panel__footer .ui-btn--ghost'),
    undefined,
    'Ad-hoc .mp-note-panel__footer .ui-btn--ghost padding override should stay removed',
  );

  // 5. MockScoreReport promotes the headline score to .msheet-score__value with <small> denominator,
  //    and Button exposes an optional flush prop.
  const mockReportSrc = readFileSync(join(ROOT, 'components/student/MockScoreReport.tsx'), 'utf8');
  assert.match(mockReportSrc, /className="msheet-score__value\b/, 'MockScoreReport must render headline score with .msheet-score__value');
  assert.match(mockReportSrc, /<small>\/\{fmtMarks\(result\.maxScore\)\}<\/small>/, 'MockScoreReport must render denominator inside <small>');

  const buttonSrc = readFileSync(join(ROOT, 'components/ui/Button.tsx'), 'utf8');
  assert.match(buttonSrc, /\bflush\?:\s*boolean\b/, 'Button/LinkButton must expose optional flush?: boolean prop');
  assert.match(buttonSrc, /'ui-btn--flush'/, 'buttonClassName must emit ui-btn--flush when flush is true');
});


