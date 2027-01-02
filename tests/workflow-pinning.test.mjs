// Guardrail ensuring all third-party GitHub Actions in .github/workflows and
// .github/actions are pinned to full 40-character commit SHAs with version comments.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const USES_LINE_RE = /^\s*(?:-\s*)?uses:\s*(.+)$/;
const BLOCK_SCALAR_HEADER_RE = /^(\s*(?:-\s+)?)[A-Za-z0-9_.-]+:\s*[>|][+-]?\d*(?:\s+#.*)?$/;
const LOCAL_ACTION_RE = /^(['"]?)\.\/\.github\/actions\/[^\s'"]+\1(?:\s+#.*)?$/;
const PINNED_ACTION_RE =
  /^(['"]?)([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[^\s@'"]+)?)@([0-9a-f]{40})\1\s+#\s*v\d+(?:\.\d+)*(?:\s.*)?$/;

function collectWorkflowAndActionFiles(rootDir) {
  const files = [];

  const workflowsDir = path.join(rootDir, '.github', 'workflows');
  if (existsSync(workflowsDir)) {
    for (const entry of readdirSync(workflowsDir, {withFileTypes: true})) {
      if (entry.isFile() && /\.(?:ya?ml)$/.test(entry.name)) {
        files.push(path.join(workflowsDir, entry.name));
      }
    }
  }

  const actionsDir = path.join(rootDir, '.github', 'actions');
  if (existsSync(actionsDir)) {
    const stack = [actionsDir];
    while (stack.length > 0) {
      const current = stack.pop();
      for (const entry of readdirSync(current, {withFileTypes: true})) {
        const fullPath = path.join(current, entry.name);
        if (entry.isDirectory()) {
          stack.push(fullPath);
        } else if (entry.isFile() && /^action\.ya?ml$/.test(entry.name)) {
          files.push(fullPath);
        }
      }
    }
  }

  return files.sort();
}

export function findUnpinnedUses(content, filePath) {
  const violations = [];
  const lines = content.split(/\r?\n/);
  let blockScalarIndent = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (blockScalarIndent !== null) {
      if (trimmed === '') continue;
      const indent = line.length - line.trimStart().length;
      if (indent > blockScalarIndent) continue;
      blockScalarIndent = null;
    }

    if (trimmed === '' || trimmed.startsWith('#')) continue;

    const blockMatch = line.match(BLOCK_SCALAR_HEADER_RE);
    if (blockMatch) {
      blockScalarIndent = blockMatch[1].length;
      continue;
    }

    const usesMatch = line.match(USES_LINE_RE);
    if (!usesMatch) continue;

    const value = usesMatch[1].trim();
    if (LOCAL_ACTION_RE.test(value)) continue;
    if (PINNED_ACTION_RE.test(value)) continue;

    violations.push(
      `${filePath}:${i + 1}: unpinned or uncommented action "${value}" — pin third-party actions to a 40-character commit SHA with a trailing version comment (e.g. owner/repo@<40-char-sha> # vX.Y.Z)`,
    );
  }

  return violations;
}

test('all third-party GitHub Actions in .github/workflows and .github/actions are SHA-pinned with version comments', () => {
  const files = collectWorkflowAndActionFiles(REPO_ROOT);
  assert.ok(files.length > 0, 'Expected at least one GitHub workflow or action file under .github/');

  const violations = [];
  for (const absPath of files) {
    const relPath = path.relative(REPO_ROOT, absPath).split(path.sep).join('/');
    const content = readFileSync(absPath, 'utf8');
    violations.push(...findUnpinnedUses(content, relPath));
  }

  assert.deepEqual(
    violations,
    [],
    `Found unpinned GitHub Actions references:\n${violations.join('\n')}`,
  );
});

test('findUnpinnedUses allows pinned SHAs, local composite actions, and ignores block scalars', () => {
  const validYaml = [
    'steps:',
    '  - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1',
    '  - uses: ./.github/actions/setup-pg17',
    '  - name: Print example',
    '    run: |',
    '      echo "uses: actions/checkout@v4"',
    '  # - uses: actions/setup-node@v4',
  ].join('\n');

  assert.deepEqual(findUnpinnedUses(validYaml, '.github/workflows/example.yml'), []);
});

test('findUnpinnedUses flags mutable tags, short SHAs, and missing version comments', () => {
  const invalidYaml = [
    'steps:',
    '  - uses: actions/upload-artifact@v4',
    '  - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
    '  - uses: actions/cache@55cc8345 # v6.1.0',
  ].join('\n');

  const violations = findUnpinnedUses(invalidYaml, '.github/workflows/ci.yml');
  assert.equal(violations.length, 3);
  assert.match(violations[0], /^\.github\/workflows\/ci\.yml:2:/);
  assert.match(violations[1], /^\.github\/workflows\/ci\.yml:3:/);
  assert.match(violations[2], /^\.github\/workflows\/ci\.yml:4:/);
});

test('findUnpinnedUses flags unpinned actions after sequence-item block scalars', () => {
  const invalidYaml = [
    'steps:',
    '  - if: >-',
    "      github.event_name == 'push'",
    '    uses: actions/checkout@v4',
    '  - name: >-',
    '      Checkout repository',
    '    uses: actions/setup-node@v4',
    '  -   if: >-',
    '        always()',
    '      uses: actions/cache@v4',
  ].join('\n');

  const violations = findUnpinnedUses(invalidYaml, '.github/workflows/ci.yml');
  assert.equal(violations.length, 3);
  assert.match(violations[0], /^\.github\/workflows\/ci\.yml:4:/);
  assert.match(violations[1], /^\.github\/workflows\/ci\.yml:7:/);
  assert.match(violations[2], /^\.github\/workflows\/ci\.yml:10:/);
});

test('findUnpinnedUses ignores uses lines inside a sequence-item block scalar body', () => {
  const validYaml = [
    'steps:',
    '  - run: |',
    '      uses: actions/checkout@v4',
    '      echo "uses: actions/setup-node@v4"',
    '  - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1',
  ].join('\n');

  assert.deepEqual(findUnpinnedUses(validYaml, '.github/workflows/example.yml'), []);
});

test('jobs with a sparse checkout include every local action they use', () => {
  const ci = readFileSync(path.join(REPO_ROOT, '.github/workflows/ci.yml'), 'utf8');
  const jobs = ci.slice(ci.indexOf('\njobs:')).split(/\n(?=  [A-Za-z0-9_-]+:\n)/).slice(1);
  let checked = 0;
  for (const job of jobs) {
    const sparse = job.match(/\n( +)sparse-checkout: \|\n((?:\1 +\S.*\n)+)/);
    if (!sparse) continue;
    const dirs = sparse[2].split('\n').map((line) => line.trim().replace(/^\/|\/$/g, '')).filter(Boolean);
    for (const [, action] of job.matchAll(/uses: \.\/(\.github\/actions\/[^\s'"]+)/g)) {
      checked += 1;
      assert.ok(
        dirs.some((dir) => action === dir || action.startsWith(`${dir}/`)),
        `${job.split(':')[0].trim()} uses ./${action} but its sparse-checkout leaves it out.`,
      );
    }
  }
  assert.ok(checked >= 4, `Expected to check at least 4 local action uses, checked ${checked}.`);
});

const JS_COMMENT_OR_STRING_RE =
  /\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|'((?:\\.|[^'\\\r\n])*)'|"((?:\\.|[^"\\\r\n])*)"|`((?:\\.|[^`\\])*)`/g;
const VIDEO_SRC_PATH_LITERAL_RE =
  /^(?:(?:\.\.?\/)|(?:\$\{[^}]+\}\/))*video\/src(?:\/[^*\s?[\]{}]+)?$/;
const VIDEO_SRC_PATH_JOIN_RE =
  /\bpath\.(?:join|resolve)\([^)]*['"]video['"]\s*,\s*['"]src['"]/;

export function referencesVideoSrc(content) {
  let stripped = '';
  let lastIndex = 0;

  for (const match of content.matchAll(JS_COMMENT_OR_STRING_RE)) {
    stripped += content.slice(lastIndex, match.index);
    lastIndex = match.index + match[0].length;

    const literal = match[1] ?? match[2] ?? match[3];
    if (literal === undefined) {
      // Comment token: drop it from comment-stripped source and skip literal check.
      continue;
    }

    stripped += match[0];
    if (VIDEO_SRC_PATH_LITERAL_RE.test(literal)) {
      return true;
    }
  }

  stripped += content.slice(lastIndex);
  return VIDEO_SRC_PATH_JOIN_RE.test(stripped);
}

test('video-checks runs every root test that inspects video/src', () => {
  const ci = readFileSync(path.join(REPO_ROOT, '.github/workflows/ci.yml'), 'utf8');
  const jobs = ci.slice(ci.indexOf('\njobs:')).split(/\n(?=  [A-Za-z0-9_-]+:\n)/).slice(1);
  const videoChecksJob = jobs.find((job) => job.startsWith('  video-checks:\n'));
  assert.ok(videoChecksJob, 'Expected video-checks job in .github/workflows/ci.yml');

  const testCmdMatch = videoChecksJob.match(/run:\s*(?:\|\s*\n\s*)?node --test([\s\S]*?)(?:\n\s*(?:- |\w+:)|$)/);
  assert.ok(testCmdMatch, 'Expected video-checks job to run root contract tests with node --test');

  const configuredTests = new Set(testCmdMatch[1].match(/tests\/[A-Za-z0-9_.-]+\.test\.mjs/g) ?? []);
  const testsDir = path.join(REPO_ROOT, 'tests');
  const detectedTests = [];

  for (const entry of readdirSync(testsDir, {withFileTypes: true})) {
    if (!entry.isFile() || !entry.name.endsWith('.test.mjs')) continue;
    if (entry.name === 'workflow-pinning.test.mjs') continue;

    const content = readFileSync(path.join(testsDir, entry.name), 'utf8');
    if (referencesVideoSrc(content)) {
      detectedTests.push(`tests/${entry.name}`);
    }
  }

  detectedTests.sort();
  assert.ok(
    detectedTests.length >= 3,
    `Expected at least 3 root tests inspecting video/src, found: ${detectedTests.join(', ')}`,
  );

  const missing = detectedTests.filter((testFile) => !configuredTests.has(testFile));
  assert.deepEqual(
    missing,
    [],
    `video-checks in .github/workflows/ci.yml is missing root test(s) that inspect video/src: ${missing.join(', ')}`,
  );
});

test('referencesVideoSrc detects video/src path reads and scans while ignoring comments and config globs', () => {
  assert.equal(
    referencesVideoSrc("const b = readFileSync(new URL('../video/src/data/backend.ts', import.meta.url), 'utf8');"),
    true,
  );
  assert.equal(
    referencesVideoSrc("const DIRS = ['app', 'components', 'video/src'];"),
    true,
  );
  assert.equal(
    referencesVideoSrc("const p = path.join(REPO_ROOT, 'video', 'src', 'index.ts');"),
    true,
  );
  assert.equal(
    referencesVideoSrc('// See video/src/data/backend.ts\n/* video/src */\n'),
    false,
  );
  assert.equal(
    referencesVideoSrc("assert.deepEqual(glob, ['video/src/*.{ts,tsx}', 'video/src/**/*.{ts,tsx}']);"),
    false,
  );
  assert.equal(
    referencesVideoSrc("test('lefthook.yml configures video-lint for video/src and video/player files', () => {});"),
    false,
  );
});
