// Guardrail tests for scripts/check-student-bundles.mjs ensuring fail-closed
// validation of route-bundle-stats.json schema, monitored routes, and chunk lists.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  EXTRA_EXAM_TOOL_ROUTES,
  STUDENT_ROUTES,
  measure,
} from '../scripts/check-student-bundles.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT_PATH = path.join(REPO_ROOT, 'scripts', 'check-student-bundles.mjs');
const ALL_MONITORED_ROUTES = [...STUDENT_ROUTES, ...EXTRA_EXAM_TOOL_ROUTES];

function withTempFixture(fn) {
  const dir = mkdtempSync(path.join(tmpdir(), 'recall-bundle-check-'));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
}

function writeFixture(rootDir, stats, chunks = {'clean.js': 'export const ok = true;\n'}) {
  const chunksDir = path.join(rootDir, '.next', 'static', 'chunks');
  const diagDir = path.join(rootDir, '.next', 'diagnostics');
  mkdirSync(chunksDir, {recursive: true});
  mkdirSync(diagDir, {recursive: true});

  for (const [name, content] of Object.entries(chunks)) {
    writeFileSync(path.join(chunksDir, name), content, 'utf8');
  }

  const statsPath = path.join(diagDir, 'route-bundle-stats.json');
  writeFileSync(statsPath, `${JSON.stringify(stats, null, 2)}\n`, 'utf8');
  return statsPath;
}

function buildValidStats(chunkRelPath = '.next/static/chunks/clean.js') {
  return ALL_MONITORED_ROUTES.map((route) => ({
    route,
    firstLoadChunkPaths: [chunkRelPath],
  }));
}

function runBundleCli(rootDir, extraArgs = []) {
  return spawnSync(process.execPath, [SCRIPT_PATH, ...extraArgs], {
    cwd: rootDir,
    encoding: 'utf8',
  });
}

test('valid stats with all 16 monitored routes pass measure() and CLI --strict', () => {
  withTempFixture((dir) => {
    const statsPath = writeFixture(dir, buildValidStats());
    const report = measure(statsPath, dir);

    assert.equal(ALL_MONITORED_ROUTES.length, 16);
    assert.equal(report.routes.length, STUDENT_ROUTES.length);
    assert.deepEqual(report.purityViolations, []);
    assert.deepEqual(report.validationErrors, []);

    const cli = runBundleCli(dir, ['--strict']);
    assert.equal(cli.status, 0, cli.stderr || cli.stdout);
    assert.match(cli.stdout, /Chunk purity checks: PASS \(0 violations\)/);

    const jsonCli = runBundleCli(dir, ['--json', '--strict']);
    assert.equal(jsonCli.status, 0, jsonCli.stderr || jsonCli.stdout);
    const parsed = JSON.parse(jsonCli.stdout);
    assert.equal(parsed.routes.length, STUDENT_ROUTES.length);
    assert.deepEqual(parsed.purityViolations, []);
    assert.deepEqual(parsed.validationErrors, []);
    assert.equal(parsed.baseline, null);
  });
});

test('forbidden pattern in a monitored route triggers purityViolations and fails --strict', () => {
  withTempFixture((dir) => {
    const stats = buildValidStats();
    const practiceEntry = stats.find((s) => s.route === '/practice');
    practiceEntry.firstLoadChunkPaths = ['.next/static/chunks/leaked.js'];

    const statsPath = writeFixture(dir, stats, {
      'clean.js': 'export const ok = true;\n',
      'leaked.js': 'export const leaked = "Calculator keypad";\n',
    });

    const report = measure(statsPath, dir);
    assert.deepEqual(report.validationErrors, []);
    assert.equal(report.purityViolations.length, 1);
    assert.deepEqual(report.purityViolations[0], {
      route: '/practice',
      chunk: 'leaked.js',
      label: 'BasicCalculator (Calculator keypad)',
    });

    const cli = runBundleCli(dir, ['--strict']);
    assert.equal(cli.status, 1);
    assert.match(cli.stdout, /Chunk purity checks: 1 violation\(s\)/);
    assert.doesNotMatch(cli.stdout, /PASS/);
  });
});

test('empty stats array reports 16 deduplicated validation errors and fails closed under --strict', () => {
  withTempFixture((dir) => {
    const statsPath = writeFixture(dir, []);
    const report = measure(statsPath, dir);

    assert.equal(report.routes.length, 0);
    assert.deepEqual(report.purityViolations, []);
    assert.equal(report.validationErrors.length, 16);
    assert.deepEqual(
      report.validationErrors.map((e) => e.route),
      ALL_MONITORED_ROUTES,
    );

    const strictCli = runBundleCli(dir, ['--strict']);
    assert.equal(strictCli.status, 1);
    assert.match(strictCli.stdout, /Bundle stats validation: FAIL \(16 error\(s\)\)/);
    assert.doesNotMatch(strictCli.stdout, /PASS/);

    const nonStrictCli = runBundleCli(dir);
    assert.equal(nonStrictCli.status, 0);
    assert.match(nonStrictCli.stdout, /Bundle stats validation: FAIL \(16 error\(s\)\)/);
    assert.doesNotMatch(nonStrictCli.stdout, /PASS/);
  });
});

test('non-array stats JSON throws in measure() and exits non-zero in CLI', () => {
  withTempFixture((dir) => {
    const statsPath = writeFixture(dir, {routes: []});
    assert.throws(() => measure(statsPath, dir), /expected a JSON array/i);

    const strictCli = runBundleCli(dir, ['--strict']);
    assert.notEqual(strictCli.status, 0);
    assert.match(strictCli.stderr, /expected a JSON array/i);

    const nonStrictCli = runBundleCli(dir);
    assert.notEqual(nonStrictCli.status, 0);
    assert.match(nonStrictCli.stderr, /expected a JSON array/i);
  });
});

test('missing student route or extra exam tool route fails closed with deduplicated error', () => {
  withTempFixture((dir) => {
    const stats = buildValidStats().filter((s) => s.route !== '/practice' && s.route !== '/study');
    const statsPath = writeFixture(dir, stats);
    const report = measure(statsPath, dir);

    assert.equal(report.validationErrors.length, 2);
    assert.deepEqual(
      report.validationErrors.map((e) => e.route),
      ['/practice', '/study'],
    );

    const cli = runBundleCli(dir, ['--strict', '--json']);
    assert.equal(cli.status, 1);
    const parsed = JSON.parse(cli.stdout);
    assert.equal(parsed.validationErrors.length, 2);
    assert.deepEqual(
      parsed.validationErrors.map((e) => e.route),
      ['/practice', '/study'],
    );
  });
});

test('empty firstLoadChunkPaths, renamed chunk key, and blank chunk strings fail closed under --strict', () => {
  withTempFixture((dir) => {
    const stats = buildValidStats();
    // Empty firstLoadChunkPaths
    stats.find((s) => s.route === '/').firstLoadChunkPaths = [];
    // Renamed chunk key (firstLoadChunkPaths absent)
    const bankEntry = stats.find((s) => s.route === '/bank');
    delete bankEntry.firstLoadChunkPaths;
    bankEntry.chunks = ['.next/static/chunks/clean.js'];
    // Blank string inside firstLoadChunkPaths
    stats.find((s) => s.route === '/diagnostic').firstLoadChunkPaths = ['  '];

    const statsPath = writeFixture(dir, stats);
    const report = measure(statsPath, dir);

    assert.equal(report.validationErrors.length, 3);
    assert.deepEqual(
      report.validationErrors.map((e) => e.route),
      ['/', '/bank', '/diagnostic'],
    );

    const cli = runBundleCli(dir, ['--strict']);
    assert.equal(cli.status, 1);
    assert.match(cli.stdout, /Bundle stats validation: FAIL \(3 error\(s\)\)/);
    assert.match(cli.stdout, /- \/: missing or empty firstLoadChunkPaths/);
    assert.match(cli.stdout, /- \/bank: missing or empty firstLoadChunkPaths/);
    assert.match(cli.stdout, /- \/diagnostic: firstLoadChunkPaths must contain only non-empty strings/);
    assert.doesNotMatch(cli.stdout, /PASS/);
  });
});
