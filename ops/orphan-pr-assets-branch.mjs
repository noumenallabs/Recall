#!/usr/bin/env node
// Operational script to replace `stitch/pr-assets` with a clean orphan root commit
// containing only `pr-assets/` and `README.md` (zero `.github/workflows/` or stale
// repository files), while creating a backup ref and updating the remote using
// `--force-with-lease` so concurrent asset uploads are never overwritten.
import {execFileSync} from 'node:child_process';
import {mkdtempSync, rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const DEFAULT_REMOTE = 'origin';
export const DEFAULT_BRANCH = 'stitch/pr-assets';
export const DEFAULT_BACKUP_REF = 'backup/stitch-pr-assets-pre-orphan';

export const DEFAULT_SAMPLE_IMAGE_URLS = [
  'https://github.com/noumenallabs/Recall/blob/stitch/pr-assets/pr-assets/0e7a40dc-b592-4c95-9a64-f3c790c22c83/trends-desktop-light.png?raw=true',
  'https://github.com/noumenallabs/Recall/blob/stitch/pr-assets/pr-assets/3f47c2be-74d1-4440-9097-74f8ae025661/modal-shortcut-guard-more-sheet-desktop.png?raw=true',
  'https://github.com/noumenallabs/Recall/blob/stitch/pr-assets/pr-assets/c61197f2-7d80-40c3-85b0-a9437b10f595/fc-practice-tools.png?raw=true',
];

export const ORPHAN_README_CONTENT = `# stitch/pr-assets

This orphan branch stores pull request screenshot assets under \`pr-assets/\` only.

## Branch rules

- Keep only \`pr-assets/\` and this \`README.md\` on this branch.
- Do **not** add \`.github/workflows/\` or application source files here. GitHub Actions evaluates workflow files from the pushed branch, so adding workflows causes every screenshot upload to trigger CI runs.
- Do **not** recreate this branch from \`main\`.
- Preserve all existing file paths under \`pr-assets/\` so historical PR image URLs continue to resolve.
`;

function git(args, {cwd, input} = {}) {
  return execFileSync('git', args, {
    cwd,
    input,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  }).trimEnd();
}

function resolveRemoteUrl(remote, cwd) {
  if (
    remote.includes('://') ||
    remote.startsWith('git@') ||
    remote.startsWith('/') ||
    remote.startsWith('./') ||
    remote.startsWith('../')
  ) {
    return remote;
  }
  try {
    return git(['remote', 'get-url', remote], {cwd});
  } catch {
    return remote;
  }
}

function resolveGitIdentity(cwd) {
  let name = '';
  let email = '';
  try {
    name = git(['config', '--get', 'user.name'], {cwd});
  } catch {
    name = '';
  }
  try {
    email = git(['config', '--get', 'user.email'], {cwd});
  } catch {
    email = '';
  }
  return {
    name: name || 'Recall Maintainer',
    email: email || 'maintainers@noumenallabs.local',
  };
}

/**
 * Inspects a commit's top-level entries, parent count, and `pr-assets/` tree SHA.
 */
export function inspectCommit(repoDir, commitSha) {
  const parentsLine = git(['rev-list', '--parents', '-n', '1', commitSha], {cwd: repoDir});
  const tokens = parentsLine.split(/\s+/).filter(Boolean);
  const parentCount = Math.max(0, tokens.length - 1);

  const lsTreeOut = git(['ls-tree', commitSha], {cwd: repoDir});
  const topLevelEntries = lsTreeOut
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [meta, entryName] = line.split('\t');
      const [mode, type, sha] = meta.split(' ');
      return {mode, type, sha, name: entryName};
    });

  const prAssetsEntry = topLevelEntries.find((entry) => entry.name === 'pr-assets');
  let subdirCount = 0;
  let fileCount = 0;
  if (prAssetsEntry && prAssetsEntry.type === 'tree') {
    const subdirsOut = git(['ls-tree', '--name-only', prAssetsEntry.sha], {cwd: repoDir});
    subdirCount = subdirsOut.split('\n').filter(Boolean).length;
    const filesOut = git(['ls-tree', '-r', '--name-only', prAssetsEntry.sha], {cwd: repoDir});
    fileCount = filesOut.split('\n').filter(Boolean).length;
  }

  return {
    commitSha,
    parentCount,
    topLevelNames: topLevelEntries.map((entry) => entry.name).sort(),
    prAssetsTreeSha: prAssetsEntry?.sha ?? null,
    subdirCount,
    fileCount,
  };
}

/**
 * Builds a single orphan root commit in `repoDir` reusing the exact `pr-assets`
 * tree object from `sourceCommitSha` alongside `ORPHAN_README_CONTENT`.
 */
export function buildOrphanCommit(
  repoDir,
  sourceCommitSha,
  {
    readmeContent = ORPHAN_README_CONTENT,
    commitMessage = 'Replace stitch/pr-assets with clean orphan asset-only root commit',
    authorName,
    authorEmail,
  } = {},
) {
  const sourceInfo = inspectCommit(repoDir, sourceCommitSha);
  if (!sourceInfo.prAssetsTreeSha) {
    throw new Error(`Source commit ${sourceCommitSha} does not contain a top-level pr-assets/ tree.`);
  }

  const readmeBlobSha = git(['hash-object', '-w', '--stdin'], {
    cwd: repoDir,
    input: readmeContent,
  });

  const mktreeInput = [
    `100644 blob ${readmeBlobSha}\tREADME.md`,
    `040000 tree ${sourceInfo.prAssetsTreeSha}\tpr-assets`,
  ].join('\n') + '\n';

  const rootTreeSha = git(['mktree'], {cwd: repoDir, input: mktreeInput});

  const identity = resolveGitIdentity(repoDir);
  const envName = authorName || identity.name;
  const envEmail = authorEmail || identity.email;

  const orphanSha = execFileSync(
    'git',
    ['commit-tree', rootTreeSha, '-m', commitMessage],
    {
      cwd: repoDir,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: envName,
        GIT_AUTHOR_EMAIL: envEmail,
        GIT_COMMITTER_NAME: envName,
        GIT_COMMITTER_EMAIL: envEmail,
      },
    },
  ).trim();

  const verification = verifyOrphanCommit(repoDir, sourceCommitSha, orphanSha);
  return {
    sourceInfo,
    orphanSha,
    rootTreeSha,
    readmeBlobSha,
    verification,
  };
}

/**
 * Verifies that `orphanSha` is a 0-parent root commit whose tree contains only
 * `README.md` and `pr-assets/` with the exact same `pr-assets` tree SHA as
 * `sourceCommitSha`.
 */
export function verifyOrphanCommit(repoDir, sourceCommitSha, orphanSha) {
  const sourceInfo = inspectCommit(repoDir, sourceCommitSha);
  const orphanInfo = inspectCommit(repoDir, orphanSha);

  if (orphanInfo.parentCount !== 0) {
    throw new Error(`Expected 0 parents on orphan commit ${orphanSha}, found ${orphanInfo.parentCount}.`);
  }
  const expectedNames = ['README.md', 'pr-assets'];
  if (
    orphanInfo.topLevelNames.length !== expectedNames.length ||
    orphanInfo.topLevelNames.some((name, idx) => name !== expectedNames[idx])
  ) {
    throw new Error(
      `Expected top-level entries [${expectedNames.join(', ')}], found [${orphanInfo.topLevelNames.join(', ')}].`,
    );
  }
  if (!sourceInfo.prAssetsTreeSha || orphanInfo.prAssetsTreeSha !== sourceInfo.prAssetsTreeSha) {
    throw new Error(
      `pr-assets tree SHA mismatch: source=${sourceInfo.prAssetsTreeSha} orphan=${orphanInfo.prAssetsTreeSha}.`,
    );
  }
  if (orphanInfo.subdirCount !== sourceInfo.subdirCount || orphanInfo.fileCount !== sourceInfo.fileCount) {
    throw new Error(
      `pr-assets count mismatch: source=(${sourceInfo.subdirCount} dirs, ${sourceInfo.fileCount} files) orphan=(${orphanInfo.subdirCount} dirs, ${orphanInfo.fileCount} files).`,
    );
  }

  return orphanInfo;
}

/**
 * Runs the orphan cutover against `remote` (dry-run unless `execute: true`).
 * Uses an isolated temporary bare repo so the caller's working tree is never modified.
 */
export function runCutover({
  remote = DEFAULT_REMOTE,
  branch = DEFAULT_BRANCH,
  backupRef = DEFAULT_BACKUP_REF,
  execute = false,
  cwd = process.cwd(),
  beforePushHook = null,
} = {}) {
  const remoteUrl = resolveRemoteUrl(remote, cwd);
  const identity = resolveGitIdentity(cwd);
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'orphan-pr-assets-'));

  try {
    git(['init', '--bare', tmpDir]);
    git(['remote', 'add', 'origin', remoteUrl], {cwd: tmpDir});
    git(['fetch', '--no-tags', 'origin', `refs/heads/${branch}:refs/remotes/origin/${branch}`], {
      cwd: tmpDir,
    });

    const expectedTipSha = git(['rev-parse', `refs/remotes/origin/${branch}`], {cwd: tmpDir});
    const built = buildOrphanCommit(tmpDir, expectedTipSha, {
      authorName: identity.name,
      authorEmail: identity.email,
    });

    // Check whether the backup ref already exists on the remote.
    let existingBackupSha = null;
    const lsRemoteBackup = git(['ls-remote', 'origin', `refs/heads/${backupRef}`], {cwd: tmpDir});
    if (lsRemoteBackup) {
      existingBackupSha = lsRemoteBackup.split(/\s+/)[0] || null;
    }

    if (existingBackupSha && existingBackupSha !== expectedTipSha) {
      throw new Error(
        `Backup ref refs/heads/${backupRef} already exists on remote at ${existingBackupSha} (expected ${expectedTipSha}). Choose a new --backup-ref or remove the stale backup ref first.`,
      );
    }

    if (typeof beforePushHook === 'function') {
      beforePushHook({remoteUrl, branch, backupRef, expectedTipSha, orphanSha: built.orphanSha});
    }

    let pushed = false;
    if (execute) {
      // 1. Create backup ref pointing to the pre-cutover tip (non-force push).
      if (!existingBackupSha) {
        git(['push', 'origin', `${expectedTipSha}:refs/heads/${backupRef}`], {cwd: tmpDir});
      }
      // 2. Lease-checked force push so any concurrent asset upload aborts safely.
      git(
        [
          'push',
          `--force-with-lease=refs/heads/${branch}:${expectedTipSha}`,
          'origin',
          `${built.orphanSha}:refs/heads/${branch}`,
        ],
        {cwd: tmpDir},
      );
      pushed = true;
    }

    return {
      remoteUrl,
      branch,
      backupRef,
      expectedTipSha,
      orphanSha: built.orphanSha,
      prAssetsTreeSha: built.verification.prAssetsTreeSha,
      subdirCount: built.verification.subdirCount,
      fileCount: built.verification.fileCount,
      topLevelNames: built.verification.topLevelNames,
      parentCount: built.verification.parentCount,
      pushed,
    };
  } finally {
    rmSync(tmpDir, {recursive: true, force: true});
  }
}

/**
 * Restores `branch` to the commit recorded in `backupRef` using `--force-with-lease`.
 */
export function runRollback({
  remote = DEFAULT_REMOTE,
  branch = DEFAULT_BRANCH,
  backupRef = DEFAULT_BACKUP_REF,
  execute = false,
  cwd = process.cwd(),
} = {}) {
  const remoteUrl = resolveRemoteUrl(remote, cwd);
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'rollback-pr-assets-'));

  try {
    git(['init', '--bare', tmpDir]);
    git(['remote', 'add', 'origin', remoteUrl], {cwd: tmpDir});
    git(
      [
        'fetch',
        '--no-tags',
        'origin',
        `refs/heads/${branch}:refs/remotes/origin/${branch}`,
        `refs/heads/${backupRef}:refs/remotes/origin/${backupRef}`,
      ],
      {cwd: tmpDir},
    );

    const currentTipSha = git(['rev-parse', `refs/remotes/origin/${branch}`], {cwd: tmpDir});
    const backupTipSha = git(['rev-parse', `refs/remotes/origin/${backupRef}`], {cwd: tmpDir});

    let pushed = false;
    if (execute) {
      git(
        [
          'push',
          `--force-with-lease=refs/heads/${branch}:${currentTipSha}`,
          'origin',
          `${backupTipSha}:refs/heads/${branch}`,
        ],
        {cwd: tmpDir},
      );
      pushed = true;
    }

    return {
      remoteUrl,
      branch,
      backupRef,
      currentTipSha,
      restoredTipSha: backupTipSha,
      pushed,
    };
  } finally {
    rmSync(tmpDir, {recursive: true, force: true});
  }
}

/**
 * Verifies that sampled PR screenshot URLs return HTTP 200.
 */
export async function verifyImageUrls(urls) {
  const results = [];
  for (const url of urls) {
    const response = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
    });
    const contentType = response.headers.get('content-type') ?? '';
    const ok = response.status === 200;
    results.push({url, status: response.status, contentType, ok});
    if (!ok) {
      throw new Error(`Image URL verification failed (${response.status}): ${url}`);
    }
  }
  return results;
}

function parseArgs(argv) {
  const opts = {
    remote: DEFAULT_REMOTE,
    branch: DEFAULT_BRANCH,
    backupRef: DEFAULT_BACKUP_REF,
    execute: false,
    rollback: false,
    verifyUrls: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--execute') {
      opts.execute = true;
    } else if (arg === '--rollback') {
      opts.rollback = true;
    } else if (arg === '--remote' && argv[i + 1]) {
      opts.remote = argv[++i];
    } else if (arg === '--branch' && argv[i + 1]) {
      opts.branch = argv[++i];
    } else if (arg === '--backup-ref' && argv[i + 1]) {
      opts.backupRef = argv[++i];
    } else if (arg === '--verify-urls' && argv[i + 1]) {
      const value = argv[++i];
      opts.verifyUrls =
        value === 'default'
          ? DEFAULT_SAMPLE_IMAGE_URLS
          : value
              .split(',')
              .map((u) => u.trim())
              .filter(Boolean);
    } else {
      throw new Error(`Unknown or incomplete argument: ${arg}`);
    }
  }
  return opts;
}

function printUsage() {
  console.log(`Usage: node ops/orphan-pr-assets-branch.mjs [options]

Replaces ${DEFAULT_BRANCH} with a clean orphan root commit containing only
pr-assets/ and README.md (no .github/workflows/ or stale repository files).

Options:
  --remote <name|url>     Git remote name or URL (default: ${DEFAULT_REMOTE})
  --branch <name>         Target asset branch (default: ${DEFAULT_BRANCH})
  --backup-ref <name>     Backup branch ref (default: ${DEFAULT_BACKUP_REF})
  --execute               Push backup ref and update target branch via --force-with-lease
                          (default: dry-run only)
  --rollback              Restore target branch from --backup-ref via --force-with-lease
  --verify-urls <list>    Verify comma-separated image URLs return HTTP 200
                          (pass "default" to check sampled PR #402/#404/#405 URLs)
  -h, --help              Show this help message
`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printUsage();
    return;
  }

  if (opts.rollback) {
    const result = runRollback({
      remote: opts.remote,
      branch: opts.branch,
      backupRef: opts.backupRef,
      execute: opts.execute,
    });
    console.log(JSON.stringify({mode: 'rollback', ...result}, null, 2));
  } else {
    const result = runCutover({
      remote: opts.remote,
      branch: opts.branch,
      backupRef: opts.backupRef,
      execute: opts.execute,
    });
    console.log(JSON.stringify({mode: 'cutover', ...result}, null, 2));
  }

  if (opts.verifyUrls && opts.verifyUrls.length > 0) {
    const urlResults = await verifyImageUrls(opts.verifyUrls);
    console.log(JSON.stringify({mode: 'verify-urls', results: urlResults}, null, 2));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`orphan-pr-assets-branch failed: ${err.message}`);
    process.exitCode = 1;
  });
}
