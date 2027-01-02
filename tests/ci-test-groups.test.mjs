// Contract test ensuring the CI test-group partition (content-bank-tests vs
// 4-shard test-and-typecheck) stays disjoint, complete, and wired into ci.yml.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {
  CONTENT_BANK_TESTS,
  REPO_ROOT,
  buildNodeTestArgs,
  listTestFiles,
  partitionTestFiles,
} from '../scripts/test-groups.mjs';

const LARGE_CONTENT_BANK_DIRS = [
  'data/content/normalized/questions',
  'data/content/medmcqa/questions',
  'data/content/medmcqa/reworded',
  'data/content/medmcqa/concepts',
  'data/content/medmcqa/review',
];

function extractJobBlock(ciYaml, jobName) {
  const jobsSection = ciYaml.slice(ciYaml.indexOf('\njobs:'));
  const jobs = jobsSection.split(/\n(?=  [A-Za-z0-9_-]+:\n)/).slice(1);
  const block = jobs.find((job) => job.startsWith(`  ${jobName}:\n`));
  assert.ok(block, `Expected job "${jobName}" in .github/workflows/ci.yml`);
  return block;
}

function extractSparseCheckoutDirs(jobBlock) {
  const match = jobBlock.match(/\n( +)sparse-checkout: \|\n((?:\1 +\S.*\n)+)/);
  assert.ok(match, 'Expected a sparse-checkout block in job');
  return match[2]
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

test('CONTENT_BANK_TESTS and test-and-typecheck unit tests are disjoint and cover all tests/*.test.mjs', () => {
  assert.ok(CONTENT_BANK_TESTS.length > 0, 'CONTENT_BANK_TESTS must not be empty');
  assert.deepEqual(
    [...CONTENT_BANK_TESTS].sort(),
    [...CONTENT_BANK_TESTS],
    'CONTENT_BANK_TESTS should stay sorted',
  );
  assert.equal(
    new Set(CONTENT_BANK_TESTS).size,
    CONTENT_BANK_TESTS.length,
    'CONTENT_BANK_TESTS must not contain duplicates',
  );

  const all = listTestFiles(REPO_ROOT);
  const {all: partAll, contentBank, unit} = partitionTestFiles(REPO_ROOT);

  assert.deepEqual(partAll, all);
  assert.deepEqual(contentBank, [...CONTENT_BANK_TESTS]);

  const contentBankSet = new Set(contentBank);
  const overlap = unit.filter((file) => contentBankSet.has(file));
  assert.deepEqual(overlap, [], `Found overlapping test files: ${overlap.join(', ')}`);

  assert.equal(contentBank.length + unit.length, all.length);
  assert.deepEqual([...contentBank, ...unit].sort(), all);
  assert.ok(
    unit.includes('tests/ci-test-groups.test.mjs'),
    'New contract test itself should run in test-and-typecheck',
  );
});

test('4-way sharding of unit tests plus content-bank tests runs every tests/*.test.mjs file exactly once', () => {
  const {all, contentBank, unit} = partitionTestFiles(REPO_ROOT);
  const seen = new Map();

  for (let shard = 1; shard <= 4; shard += 1) {
    const args = buildNodeTestArgs('unit', {shard: `${shard}/4`, rootDir: REPO_ROOT});
    assert.equal(args[0], '--test');
    assert.equal(args[1], `--test-shard=${shard}/4`);
    const shardFiles = args.slice(2).filter((_, idx) => idx % 4 === shard - 1);
    for (const file of shardFiles) {
      seen.set(file, (seen.get(file) ?? 0) + 1);
    }
  }

  const contentArgs = buildNodeTestArgs('content-bank', {rootDir: REPO_ROOT});
  assert.deepEqual(contentArgs, ['--test', ...contentBank]);
  for (const file of contentArgs.slice(1)) {
    seen.set(file, (seen.get(file) ?? 0) + 1);
  }

  assert.deepEqual([...seen.keys()].sort(), all);
  const duplicates = [...seen.entries()].filter(([, count]) => count !== 1);
  assert.deepEqual(duplicates, [], 'Every test file must execute exactly once across CI jobs');
  assert.equal(unit.length + contentBank.length, all.length);
});

test('ci.yml isolates the 306 MiB content-bank directories into content-bank-tests and gates it in local-gate', () => {
  const ciYaml = readFileSync(path.join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');

  const testAndTypecheck = extractJobBlock(ciYaml, 'test-and-typecheck');
  const unitSparseDirs = extractSparseCheckoutDirs(testAndTypecheck);
  assert.ok(
    unitSparseDirs.includes('data/content/normalized/policy'),
    'test-and-typecheck must keep data/content/normalized/policy (retaining concepts.json in cone mode)',
  );
  for (const dir of LARGE_CONTENT_BANK_DIRS) {
    assert.ok(
      !unitSparseDirs.includes(dir),
      `test-and-typecheck must not check out large content-bank directory ${dir}`,
    );
  }
  assert.match(
    testAndTypecheck,
    /run:\s*node scripts\/test-groups\.mjs unit --shard="\$\{\{\s*matrix\.shard\s*\}\}\/4"/,
  );
  assert.match(testAndTypecheck, /run:\s*npm run typecheck/);

  const contentBankJob = extractJobBlock(ciYaml, 'content-bank-tests');
  assert.match(contentBankJob, /if:\s*needs\.changes\.outputs\.app == 'true'/);
  assert.match(contentBankJob, /persist-credentials:\s*false/);
  const contentSparseDirs = extractSparseCheckoutDirs(contentBankJob);
  for (const dir of [
    ...LARGE_CONTENT_BANK_DIRS,
    'data/content/normalized/policy',
    'lib',
    'ops',
    'postgres',
    'scripts',
    'tests',
  ]) {
    assert.ok(
      contentSparseDirs.includes(dir),
      `content-bank-tests sparse-checkout must include ${dir}`,
    );
  }
  assert.match(contentBankJob, /run:\s*npm run test:content-bank/);

  const localGate = extractJobBlock(ciYaml, 'local-gate');
  assert.match(localGate, /needs:\s*\[[^\]]*\bcontent-bank-tests\b[^\]]*\]/);
  assert.match(localGate, /CONTENT_BANK_TESTS:\s*\$\{\{\s*needs\.content-bank-tests\.result\s*\}\}/);
  assert.match(
    localGate,
    /check_gated_job\s+"content-bank-tests"\s+"\$APP_GATE"\s+"\$CONTENT_BANK_TESTS"/,
  );
});
