import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const ACTION_PATH = path.join(REPO_ROOT, '.github', 'actions', 'setup-playwright', 'action.yml');
const CI_WORKFLOW_PATH = path.join(REPO_ROOT, '.github', 'workflows', 'ci.yml');

function extractStepRunBlock(yamlText, stepName) {
  const lines = yamlText.replace(/\r\n/g, '\n').split('\n');
  const nameLine = `- name: ${stepName}`;
  const startIndex = lines.findIndex((line) => line.trim() === nameLine);
  assert.notEqual(startIndex, -1, `Could not find step "${stepName}" in action.yml`);

  const stepIndent = lines[startIndex].match(/^(\s*)/)[1].length;
  for (let i = startIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === '') continue;
    const indent = line.match(/^(\s*)/)[1].length;
    if (indent <= stepIndent && line.trim().startsWith('- ')) {
      break;
    }
    if (line.trim() === 'run: |') {
      const runIndent = indent;
      const blockLines = [];
      let blockIndent = null;
      for (let j = i + 1; j < lines.length; j += 1) {
        const blockLine = lines[j];
        if (blockLine.trim() === '') {
          blockLines.push('');
          continue;
        }
        const lineIndent = blockLine.match(/^(\s*)/)[1].length;
        if (lineIndent <= runIndent) {
          break;
        }
        if (blockIndent === null) {
          blockIndent = lineIndent;
        }
        blockLines.push(blockLine.slice(blockIndent));
      }
      return blockLines.join('\n').trimEnd();
    }
  }

  assert.fail(`Could not find multiline run block for step "${stepName}"`);
}

function writeExecutableStub(dir, name, scriptBody) {
  const filePath = path.join(dir, name);
  fs.writeFileSync(filePath, `#!/usr/bin/env bash\n${scriptBody}\n`, {mode: 0o755});
  return filePath;
}

function runPreflightScript(script, {browserBin, lddBody, npxBody}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'setup-playwright-preflight-'));
  try {
    const stubDir = path.join(tmpDir, 'bin');
    fs.mkdirSync(stubDir, {recursive: true});
    const npxLog = path.join(tmpDir, 'npx.log');

    writeExecutableStub(
      stubDir,
      'node',
      browserBin === null ? 'exit 1' : `printf '%s\\n' ${JSON.stringify(browserBin)}`,
    );
    writeExecutableStub(stubDir, 'ldd', lddBody);
    writeExecutableStub(
      stubDir,
      'npx',
      npxBody ?? `printf '%s\\n' "$*" >> ${JSON.stringify(npxLog)}`,
    );

    const res = spawnSync('bash', ['-c', script], {
      cwd: tmpDir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${stubDir}:${process.env.PATH ?? '/usr/bin:/bin'}`,
      },
    });

    const npxCalls = fs.existsSync(npxLog)
      ? fs
          .readFileSync(npxLog, 'utf8')
          .trim()
          .split('\n')
          .filter(Boolean)
      : [];

    return {...res, npxCalls};
  } finally {
    fs.rmSync(tmpDir, {recursive: true, force: true});
  }
}

const actionYaml = fs.readFileSync(ACTION_PATH, 'utf8');
const ciYaml = fs.readFileSync(CI_WORKFLOW_PATH, 'utf8');
const preflightScript = extractStepRunBlock(actionYaml, 'Verify Playwright OS dependencies');

test('ci.yml uses ./.github/actions/setup-playwright in both e2e-fixture and e2e-pg', () => {
  const usesMatches = ciYaml.match(/uses:\s*\.\/\.github\/actions\/setup-playwright/g) ?? [];
  assert.equal(usesMatches.length, 2, 'Expected both e2e-fixture and e2e-pg to use setup-playwright');
  assert.doesNotMatch(ciYaml, /npx playwright install-deps chromium/);
  assert.doesNotMatch(ciYaml, /~\/\.cache\/ms-playwright/);
  assert.match(ciYaml, /^\s{2}e2e-fixture:/m);
  assert.match(ciYaml, /^\s{2}e2e-pg:/m);
  assert.match(ciYaml, /^\s{2}local-gate:/m);
  assert.match(ciYaml, /uses:\s*\.\/\.github\/actions\/setup-pg17/);
});

test('setup-playwright action preserves cache key and cache-miss install', () => {
  assert.match(actionYaml, /using:\s*composite/);
  assert.match(actionYaml, /path:\s*~\/\.cache\/ms-playwright/);
  assert.match(
    actionYaml,
    /key:\s*\$\{\{\s*runner\.os\s*\}\}-playwright-\$\{\{\s*steps\.playwright-version\.outputs\.version\s*\}\}/,
  );
  assert.match(actionYaml, /npx playwright install --with-deps chromium/);
});

test('preflight skips install-deps when cached Chromium exists and all shared libraries resolve', () => {
  const tmpBinDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-chromium-'));
  try {
    const fakeChrome = writeExecutableStub(tmpBinDir, 'chrome', 'exit 0');
    const res = runPreflightScript(preflightScript, {
      browserBin: fakeChrome,
      lddBody: [
        'echo "\tlinux-vdso.so.1 (0x00007fff00000000)"',
        'echo "\tlibnss3.so => /lib/x86_64-linux-gnu/libnss3.so (0x00007f0000000000)"',
        'echo "\tlibgbm.so.1 => /lib/x86_64-linux-gnu/libgbm.so.1 (0x00007f0000000000)"',
      ].join('\n'),
    });

    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(res.npxCalls, []);
    assert.match(res.stdout, /all shared libraries resolved.*skipping npx playwright install-deps chromium/i);
  } finally {
    fs.rmSync(tmpBinDir, {recursive: true, force: true});
  }
});

test('preflight runs install-deps when ldd reports missing shared libraries', () => {
  const tmpBinDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-chromium-missing-lib-'));
  try {
    const fakeChrome = writeExecutableStub(tmpBinDir, 'chrome', 'exit 0');
    const res = runPreflightScript(preflightScript, {
      browserBin: fakeChrome,
      lddBody: [
        'echo "\tlibnss3.so => /lib/x86_64-linux-gnu/libnss3.so (0x00007f0000000000)"',
        'echo "\tlibgbm.so.1 => not found"',
      ].join('\n'),
    });

    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(res.npxCalls, ['playwright install-deps chromium']);
    assert.match(res.stdout, /missing shared libraries/i);
    assert.match(res.stdout, /libgbm\.so\.1 => not found/);
  } finally {
    fs.rmSync(tmpBinDir, {recursive: true, force: true});
  }
});

test('preflight runs install-deps when ldd exits non-zero', () => {
  const tmpBinDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-chromium-ldd-fail-'));
  try {
    const fakeChrome = writeExecutableStub(tmpBinDir, 'chrome', 'exit 0');
    const res = runPreflightScript(preflightScript, {
      browserBin: fakeChrome,
      lddBody: 'echo "not a dynamic executable" >&2; exit 1',
    });

    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(res.npxCalls, ['playwright install-deps chromium']);
    assert.match(res.stdout, /ldd failed/i);
  } finally {
    fs.rmSync(tmpBinDir, {recursive: true, force: true});
  }
});

test('preflight reinstalls Chromium and OS deps when cached binary is missing', () => {
  const res = runPreflightScript(preflightScript, {
    browserBin: '/nonexistent/ms-playwright/chromium/chrome',
    lddBody: 'exit 99',
  });

  assert.equal(res.status, 0, res.stderr);
  assert.deepEqual(res.npxCalls, ['playwright install --with-deps chromium']);
  assert.match(res.stdout, /cached Chromium binary missing/i);
});

test('preflight propagates non-zero exit status from fallback npx install-deps', () => {
  const tmpBinDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-chromium-npx-fail-'));
  try {
    const fakeChrome = writeExecutableStub(tmpBinDir, 'chrome', 'exit 0');
    const res = runPreflightScript(preflightScript, {
      browserBin: fakeChrome,
      lddBody: 'echo "\tlibatk-1.0.so.0 => not found"',
      npxBody: 'echo "apt-get failed" >&2; exit 42',
    });

    assert.equal(res.status, 42);
    assert.match(res.stderr, /apt-get failed/);
  } finally {
    fs.rmSync(tmpBinDir, {recursive: true, force: true});
  }
});
