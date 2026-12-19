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
const MAX_RAW_RADIUS = 67;
const MAX_RAW_FONT_SIZE = 108;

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

const COMPOSITED_PROPS = new Set(['transform', 'opacity', 'none']);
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

test('motion duration and easing tokens are defined in globals.css', () => {
  const globals = readFileSync(join(ROOT, 'app/globals.css'), 'utf8');
  const at = globals.indexOf('/* ---------- Base ---------- */');
  const tokens = globals.slice(0, at);
  for (const name of ['--dur-fast', '--dur-base', '--dur-slow', '--ease-out']) {
    assert.match(tokens, new RegExp(`${name}\\s*:`), `Missing motion token ${name} in app/globals.css`);
  }
});

test('student transitions animate only composited properties (transform, opacity)', () => {
  const hits = [];
  const re = /(?:^|[;{\s])(transition(?:-property)?)\s*:\s*([^;}]+)/g;
  for (const rel of CSS) {
    if (CSS_COLOUR_ALLOW.has(rel)) continue;
    const body = stripComments(cssBody(rel));
    for (const m of body.matchAll(re)) {
      const prop = m[1];
      const val = m[2].trim();
      for (const item of splitTopLevel(val)) {
        const target = item.split(/\s+/)[0];
        if (!COMPOSITED_PROPS.has(target)) {
          hits.push(`${rel}: ${prop}: ${val}`);
          break;
        }
      }
    }
  }
  assert.deepEqual(
    hits,
    [],
    'Student transitions must animate only transform or opacity (DESIGN.md):\n' + hits.join('\n'),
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
