import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const LEFTHOOK_PATH = path.resolve(import.meta.dirname, '..', 'lefthook.yml');

/**
 * Extract a command block from `pre-commit.commands` in `lefthook.yml`
 * without external YAML dependencies.
 */
function parsePreCommitCommand(yamlText, commandName) {
  const lines = yamlText.replace(/\r\n/g, '\n').split('\n');
  const headerPattern = new RegExp(`^(\\s*)${commandName}:\\s*$`);
  let startIndex = -1;
  let baseIndent = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(headerPattern);
    if (match) {
      startIndex = i + 1;
      baseIndent = match[1].length;
      break;
    }
  }

  assert.notEqual(startIndex, -1, `Could not find ${commandName} in lefthook.yml`);

  const result = {root: undefined, glob: [], run: undefined};

  for (let i = startIndex; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === '' || line.trim().startsWith('#')) {
      continue;
    }
    const indent = line.match(/^(\s*)/)[1].length;
    if (indent <= baseIndent) {
      break;
    }

    const trimmed = line.trim();
    if (trimmed.startsWith('root:')) {
      result.root = trimmed.slice('root:'.length).trim().replace(/^["']|["']$/g, '');
      continue;
    }

    if (trimmed === 'glob:') {
      for (let j = i + 1; j < lines.length; j += 1) {
        const itemLine = lines[j];
        if (itemLine.trim() === '') {
          continue;
        }
        const itemIndent = itemLine.match(/^(\s*)/)[1].length;
        if (itemIndent <= indent) {
          i = j - 1;
          break;
        }
        const itemMatch = itemLine.trim().match(/^-\s+(.+)$/);
        if (itemMatch) {
          result.glob.push(itemMatch[1].trim().replace(/^["']|["']$/g, ''));
        }
        if (j === lines.length - 1) {
          i = j;
        }
      }
      continue;
    }

    if (trimmed.startsWith('run:')) {
      const value = trimmed.slice('run:'.length).trim();
      if (value === '|' || value === '|-') {
        const blockLines = [];
        let blockIndent = null;
        for (let j = i + 1; j < lines.length; j += 1) {
          const blockLine = lines[j];
          if (blockLine.trim() === '') {
            blockLines.push('');
            continue;
          }
          const lineIndent = blockLine.match(/^(\s*)/)[1].length;
          if (lineIndent <= indent) {
            i = j - 1;
            break;
          }
          if (blockIndent === null) {
            blockIndent = lineIndent;
          }
          blockLines.push(blockLine.slice(blockIndent));
          if (j === lines.length - 1) {
            i = j;
          }
        }
        result.run = blockLines.join('\n').trimEnd();
      } else {
        result.run = value;
      }
    }
  }

  return result;
}

function runVideoLintCommand(runTemplate, cwd, stagedFiles = 'src/index.ts') {
  const command = runTemplate.replaceAll('{staged_files}', stagedFiles);
  return spawnSync('sh', ['-c', command], {
    cwd,
    encoding: 'utf8',
  });
}

function writeExecutableStub(dir, binName, scriptBody) {
  const binDir = path.join(dir, 'node_modules', '.bin');
  fs.mkdirSync(binDir, {recursive: true});
  const binPath = path.join(binDir, binName);
  fs.writeFileSync(binPath, `#!/bin/sh\n${scriptBody}\n`, {mode: 0o755});
  return binPath;
}

const lefthookYaml = fs.readFileSync(LEFTHOOK_PATH, 'utf8');
const designTokens = parsePreCommitCommand(lefthookYaml, 'design-tokens');
const deployWorkflow = parsePreCommitCommand(lefthookYaml, 'deploy-workflow');
const setupPlaywrightAction = parsePreCommitCommand(lefthookYaml, 'setup-playwright-action');
const lefthookConfig = parsePreCommitCommand(lefthookYaml, 'lefthook-config');
const videoLint = parsePreCommitCommand(lefthookYaml, 'video-lint');

test('lefthook.yml configures design-tokens for all validated design-token inputs', () => {
  assert.deepEqual(designTokens.glob, [
    'app/**',
    'components/**',
    'DESIGN.md',
    'lib/preview-routes.ts',
    'public/help-tour/index.html',
    'video/src/**',
    'tests/design-tokens.test.mjs',
  ]);
  assert.equal(designTokens.run, 'node --test tests/design-tokens.test.mjs');
});

test('lefthook.yml configures deploy-workflow guardrail pre-commit hook', () => {
  assert.deepEqual(deployWorkflow.glob, [
    '.github/workflows/deploy.yml',
    'tests/deploy-workflow.test.mjs',
  ]);
  assert.equal(deployWorkflow.run, 'node --test tests/deploy-workflow.test.mjs');
});

test('lefthook.yml configures setup-playwright-action guardrail pre-commit hook', () => {
  assert.deepEqual(setupPlaywrightAction.glob, [
    '.github/actions/setup-playwright/action.yml',
    '.github/workflows/ci.yml',
    'tests/setup-playwright-action.test.mjs',
  ]);
  assert.equal(setupPlaywrightAction.run, 'node --test tests/setup-playwright-action.test.mjs');
});

test('lefthook.yml configures lefthook-config guardrail pre-commit hook', () => {
  assert.deepEqual(lefthookConfig.glob, [
    'lefthook.yml',
    'tests/lefthook-config.test.mjs',
  ]);
  assert.equal(lefthookConfig.run, 'node --test tests/lefthook-config.test.mjs');
});

test('lefthook.yml configures video-lint under video/ for video/src and video/player TypeScript files', () => {
  assert.equal(videoLint.root, 'video/');
  assert.deepEqual(videoLint.glob, [
    'video/src/*.{ts,tsx}',
    'video/src/**/*.{ts,tsx}',
    'video/player/*.{ts,tsx}',
    'video/player/**/*.{ts,tsx}',
  ]);
  assert.ok(videoLint.run, 'video-lint must define a run command');
});

test('video-lint fails closed with actionable error when node_modules is missing', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lefthook-video-lint-missing-'));
  try {
    const res = runVideoLintCommand(videoLint.run, tmpDir);
    assert.equal(res.status, 1);
    assert.equal(res.stdout, '');
    assert.match(res.stderr, /npm --prefix video ci/);
  } finally {
    fs.rmSync(tmpDir, {recursive: true, force: true});
  }
});

test('video-lint fails closed when node_modules is incomplete or missing eslint/prettier/tsc binaries', () => {
  const partialSets = [
    [],
    ['eslint'],
    ['prettier'],
    ['tsc'],
    ['eslint', 'prettier'],
    ['eslint', 'tsc'],
    ['prettier', 'tsc'],
  ];

  for (const presentBins of partialSets) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lefthook-video-lint-partial-'));
    try {
      fs.mkdirSync(path.join(tmpDir, 'node_modules', '.bin'), {recursive: true});
      for (const bin of presentBins) {
        writeExecutableStub(tmpDir, bin, 'exit 0');
      }
      const res = runVideoLintCommand(videoLint.run, tmpDir);
      assert.equal(res.status, 1, `expected failure when only [${presentBins.join(', ') || 'none'}] exist`);
      assert.match(res.stderr, /npm --prefix video ci/);
    } finally {
      fs.rmSync(tmpDir, {recursive: true, force: true});
    }
  }
});

test('video-lint runs eslint, prettier --check, and tsc when all binaries are executable', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lefthook-video-lint-ok-'));
  try {
    const logPath = path.join(tmpDir, 'invocations.log');
    writeExecutableStub(tmpDir, 'eslint', `printf 'eslint:%s\\n' "$*" >> "${logPath}"`);
    writeExecutableStub(tmpDir, 'prettier', `printf 'prettier:%s\\n' "$*" >> "${logPath}"`);
    writeExecutableStub(tmpDir, 'tsc', `printf 'tsc:%s\\n' "$*" >> "${logPath}"`);

    const res = runVideoLintCommand(videoLint.run, tmpDir, 'src/a.ts player/entry.tsx');
    assert.equal(res.status, 0, res.stderr);
    const log = fs.readFileSync(logPath, 'utf8').trim().split('\n');
    assert.deepEqual(log, [
      'eslint:src/a.ts player/entry.tsx',
      'prettier:--check src/a.ts player/entry.tsx',
      'tsc:-p tsconfig.typecheck.json',
    ]);
  } finally {
    fs.rmSync(tmpDir, {recursive: true, force: true});
  }
});

test('video-lint propagates non-zero exit status from eslint, prettier, or tsc', () => {
  const cases = [
    {failingBin: 'eslint', exitCode: 2, message: 'lint error', expectedCalls: ['eslint']},
    {failingBin: 'prettier', exitCode: 3, message: 'format error', expectedCalls: ['eslint', 'prettier']},
    {failingBin: 'tsc', exitCode: 4, message: 'type error', expectedCalls: ['eslint', 'prettier', 'tsc']},
  ];

  for (const {failingBin, exitCode, message, expectedCalls} of cases) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lefthook-video-lint-fail-'));
    try {
      const logPath = path.join(tmpDir, 'invocations.log');
      for (const bin of ['eslint', 'prettier', 'tsc']) {
        const script =
          bin === failingBin
            ? `printf '%s\\n' "${bin}" >> "${logPath}"; echo "${message}" >&2; exit ${exitCode}`
            : `printf '%s\\n' "${bin}" >> "${logPath}"; exit 0`;
        writeExecutableStub(tmpDir, bin, script);
      }

      const res = runVideoLintCommand(videoLint.run, tmpDir);
      assert.equal(res.status, exitCode, `expected exit ${exitCode} when ${failingBin} fails`);
      assert.match(res.stderr, new RegExp(message));
      const calls = fs.readFileSync(logPath, 'utf8').trim().split('\n');
      assert.deepEqual(calls, expectedCalls);
    } finally {
      fs.rmSync(tmpDir, {recursive: true, force: true});
    }
  }
});
