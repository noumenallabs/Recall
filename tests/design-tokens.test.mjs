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
const Z_INDEX_OK = /^(?:0|auto|var\(--z-[a-z0-9-]+\))$/;
const SHADOW_OK = /^(?:none(?:\s*!important)?|var\(--(?:shadow|ring)-[a-z0-9-]+\))$/;
// Ratchet: today's counts of off-system values. Lower these when you clean up; never raise them.
const MAX_RAW_RADIUS = 29;
const MAX_RAW_FONT_SIZE = 76;
const MAX_INLINE_STYLES = 81;
const INLINE_STYLE_ALLOW = new Set(['app/opengraph-image.tsx']);
const ZERO_INLINE_STYLE_FILES = [
  'components/student/MockExamFlow.tsx',
  'components/student/CountdownPlanner.tsx',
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
});

test('raw font-size values do not grow', () => {
  const n = count('font-size', (v) => SIZE_OK.has(v) || v.startsWith('var('));
  assert.ok(n <= MAX_RAW_FONT_SIZE, `${n} off-scale font sizes (limit ${MAX_RAW_FONT_SIZE}). Use a type style from DESIGN.md.`);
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
