// Tests for the stitch/pr-assets orphan-branch cutover script and AGENTS.md guardrail.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  DEFAULT_BACKUP_REF,
  DEFAULT_BRANCH,
  inspectCommit,
  ORPHAN_README_CONTENT,
  runCutover,
  runRollback,
} from '../ops/orphan-pr-assets-branch.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function git(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test Runner',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test Runner',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  }).trimEnd();
}

function createFixtureRemote() {
  const baseDir = mkdtempSync(path.join(os.tmpdir(), 'recall-pr-assets-test-'));
  const bareDir = path.join(baseDir, 'remote.git');
  const workDir = path.join(baseDir, 'work');

  git(['init', '--bare', bareDir], baseDir);
  git(['init', workDir], baseDir);
  git(['checkout', '-b', DEFAULT_BRANCH], workDir);

  // Stale repository files including .github/workflows/ci.yml and deploy.yml
  mkdirSync(path.join(workDir, '.github', 'workflows'), {recursive: true});
  writeFileSync(
    path.join(workDir, '.github', 'workflows', 'ci.yml'),
    'name: Recall checks\non: [push, pull_request]\n',
  );
  writeFileSync(
    path.join(workDir, '.github', 'workflows', 'deploy.yml'),
    'name: Deploy to production\n',
  );
  writeFileSync(path.join(workDir, 'package.json'), '{"name":"stale-copy"}\n');

  // Asset directories mirroring PR #402, #404, #405
  const assetFiles = [
    'pr-assets/0e7a40dc-b592-4c95-9a64-f3c790c22c83/trends-desktop-light.png',
    'pr-assets/3f47c2be-74d1-4440-9097-74f8ae025661/mobile-calculator-sheet-marker.png',
    'pr-assets/c61197f2-7d80-40c3-85b0-a9437b10f595/fc-practice-tools.png',
  ];
  for (const relPath of assetFiles) {
    const absPath = path.join(workDir, relPath);
    mkdirSync(path.dirname(absPath), {recursive: true});
    writeFileSync(absPath, `png-bytes:${relPath}\n`);
  }

  git(['add', '.'], workDir);
  git(['commit', '-m', 'Initial stale repo + PR assets'], workDir);

  // Second commit simulating an automated screenshot upload
  const extraPath = path.join(
    workDir,
    'pr-assets/c61197f2-7d80-40c3-85b0-a9437b10f595/fc-bookmark-tags.png',
  );
  writeFileSync(extraPath, 'png-bytes:fc-bookmark-tags.png\n');
  git(['add', '.'], workDir);
  git(['commit', '-m', 'Upload PR asset fc-bookmark-tags.png'], workDir);

  git(['remote', 'add', 'origin', bareDir], workDir);
  git(['push', 'origin', DEFAULT_BRANCH], workDir);

  const originalTipSha = git(['rev-parse', 'HEAD'], workDir);
  return {baseDir, bareDir, workDir, originalTipSha};
}

test('AGENTS.md documents stitch/pr-assets orphan-branch rules and .github/workflows prohibition', () => {
  const agentsMd = readFileSync(path.join(REPO_ROOT, 'AGENTS.md'), 'utf8');
  assert.match(agentsMd, /stitch\/pr-assets/, 'AGENTS.md must mention stitch/pr-assets');
  assert.match(agentsMd, /orphan/i, 'AGENTS.md must document that stitch/pr-assets is an orphan branch');
  assert.match(
    agentsMd,
    /\.github\/workflows\//,
    'AGENTS.md must explicitly warn that .github/workflows/ must not exist on stitch/pr-assets',
  );
  assert.match(
    agentsMd,
    /ops\/orphan-pr-assets-branch\.mjs/,
    'AGENTS.md must reference ops/orphan-pr-assets-branch.mjs',
  );
});

test('dry-run builds and verifies a clean orphan commit without modifying the remote', () => {
  const fixture = createFixtureRemote();
  try {
    const result = runCutover({
      remote: fixture.bareDir,
      branch: DEFAULT_BRANCH,
      backupRef: DEFAULT_BACKUP_REF,
      execute: false,
    });

    assert.equal(result.pushed, false);
    assert.equal(result.expectedTipSha, fixture.originalTipSha);
    assert.equal(result.parentCount, 0);
    assert.deepEqual(result.topLevelNames, ['README.md', 'pr-assets']);
    assert.equal(result.subdirCount, 3);
    assert.equal(result.fileCount, 4);

    // Remote must be completely untouched in dry-run mode
    const remoteTip = git(['rev-parse', `refs/heads/${DEFAULT_BRANCH}`], fixture.bareDir);
    assert.equal(remoteTip, fixture.originalTipSha);
    const backupCheck = git(['branch', '--list', DEFAULT_BACKUP_REF], fixture.bareDir);
    assert.equal(backupCheck, '');
  } finally {
    rmSync(fixture.baseDir, {recursive: true, force: true});
  }
});

test('execute creates backup ref, force-pushes clean orphan root with --force-with-lease, and rollback restores original tip', () => {
  const fixture = createFixtureRemote();
  try {
    const beforeInfo = inspectCommit(fixture.bareDir, fixture.originalTipSha);
    assert.ok(beforeInfo.topLevelNames.includes('.github'), 'fixture should start with .github/');
    assert.ok(beforeInfo.parentCount >= 1, 'fixture should start with parent history');

    const result = runCutover({
      remote: fixture.bareDir,
      branch: DEFAULT_BRANCH,
      backupRef: DEFAULT_BACKUP_REF,
      execute: true,
    });

    assert.equal(result.pushed, true);
    assert.equal(result.parentCount, 0);
    assert.deepEqual(result.topLevelNames, ['README.md', 'pr-assets']);

    // Verify remote backup ref points to the pre-cutover tip
    const remoteBackupSha = git(['rev-parse', `refs/heads/${DEFAULT_BACKUP_REF}`], fixture.bareDir);
    assert.equal(remoteBackupSha, fixture.originalTipSha);

    // Verify remote stitch/pr-assets is now the clean orphan root commit
    const remoteTipSha = git(['rev-parse', `refs/heads/${DEFAULT_BRANCH}`], fixture.bareDir);
    assert.equal(remoteTipSha, result.orphanSha);

    const afterInfo = inspectCommit(fixture.bareDir, remoteTipSha);
    assert.equal(afterInfo.parentCount, 0);
    assert.deepEqual(afterInfo.topLevelNames, ['README.md', 'pr-assets']);
    assert.equal(afterInfo.prAssetsTreeSha, beforeInfo.prAssetsTreeSha);
    assert.equal(afterInfo.subdirCount, beforeInfo.subdirCount);
    assert.equal(afterInfo.fileCount, beforeInfo.fileCount);

    // Verify README.md content on the orphan branch
    const readmeText = git(['show', `${remoteTipSha}:README.md`], fixture.bareDir);
    assert.equal(readmeText + '\n', ORPHAN_README_CONTENT);

    // Verify rollback restores the pre-cutover tip
    const rollback = runRollback({
      remote: fixture.bareDir,
      branch: DEFAULT_BRANCH,
      backupRef: DEFAULT_BACKUP_REF,
      execute: true,
    });
    assert.equal(rollback.pushed, true);
    assert.equal(rollback.restoredTipSha, fixture.originalTipSha);
    const restoredTipSha = git(['rev-parse', `refs/heads/${DEFAULT_BRANCH}`], fixture.bareDir);
    assert.equal(restoredTipSha, fixture.originalTipSha);
  } finally {
    rmSync(fixture.baseDir, {recursive: true, force: true});
  }
});

test('lease-checked force push aborts safely if a concurrent upload advances stitch/pr-assets', () => {
  const fixture = createFixtureRemote();
  try {
    let concurrentTipSha = '';
    assert.throws(
      () =>
        runCutover({
          remote: fixture.bareDir,
          branch: DEFAULT_BRANCH,
          backupRef: DEFAULT_BACKUP_REF,
          execute: true,
          beforePushHook: () => {
            // Simulate a concurrent screenshot upload pushing to stitch/pr-assets
            const concurrentFile = path.join(
              fixture.workDir,
              'pr-assets/concurrent-upload/new-shot.png',
            );
            mkdirSync(path.dirname(concurrentFile), {recursive: true});
            writeFileSync(concurrentFile, 'png-bytes:concurrent\n');
            git(['add', '.'], fixture.workDir);
            git(['commit', '-m', 'Concurrent screenshot upload'], fixture.workDir);
            git(['push', 'origin', DEFAULT_BRANCH], fixture.workDir);
            concurrentTipSha = git(['rev-parse', 'HEAD'], fixture.workDir);
          },
        }),
      /failed|rejected|stale info|Command failed/i,
    );

    // Confirm the concurrent upload was NOT overwritten
    const remoteTipSha = git(['rev-parse', `refs/heads/${DEFAULT_BRANCH}`], fixture.bareDir);
    assert.equal(remoteTipSha, concurrentTipSha);
  } finally {
    rmSync(fixture.baseDir, {recursive: true, force: true});
  }
});
