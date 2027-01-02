#!/usr/bin/env node
// Single source of truth for partitioning tests/*.test.mjs between the slim
// 4-shard `test-and-typecheck` CI matrix and the dedicated `content-bank-tests`
// CI job (which checks out the 306 MiB static content datasets once).
//
// Usage:
//   node scripts/test-groups.mjs unit [--shard=<index>/<total>]
//   node scripts/test-groups.mjs content-bank
//   node scripts/test-groups.mjs list <unit|content-bank|all>
import {spawnSync} from 'node:child_process';
import {readdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const CONTENT_BANK_TESTS = Object.freeze([
  'tests/import-medmcqa.test.mjs',
  'tests/import-traps.test.mjs',
  'tests/medmcqa-external-review.test.mjs',
]);

const SHARD_RE = /^([1-9]\d*)\/([1-9]\d*)$/;

export function listTestFiles(rootDir = REPO_ROOT) {
  const testsDir = path.join(rootDir, 'tests');
  return readdirSync(testsDir, {withFileTypes: true})
    .filter((entry) => entry.isFile() && entry.name.endsWith('.test.mjs'))
    .map((entry) => `tests/${entry.name}`)
    .sort();
}

export function partitionTestFiles(rootDir = REPO_ROOT) {
  const all = listTestFiles(rootDir);
  const allSet = new Set(all);

  const missing = CONTENT_BANK_TESTS.filter((file) => !allSet.has(file));
  if (missing.length > 0) {
    throw new Error(`CONTENT_BANK_TESTS references missing test file(s): ${missing.join(', ')}`);
  }

  const contentBankSet = new Set(CONTENT_BANK_TESTS);
  const contentBank = all.filter((file) => contentBankSet.has(file));
  const unit = all.filter((file) => !contentBankSet.has(file));

  return {all, contentBank, unit};
}

export function parseShard(shard) {
  const match = SHARD_RE.exec(shard);
  if (!match) {
    throw new Error(`Invalid --shard value "${shard}". Expected "<index>/<total>" (e.g. 1/4).`);
  }
  const index = Number(match[1]);
  const total = Number(match[2]);
  if (index > total) {
    throw new Error(`Invalid --shard value "${shard}": shard index ${index} exceeds total ${total}.`);
  }
  return {index, total, raw: `${index}/${total}`};
}

export function buildNodeTestArgs(group, {shard = null, rootDir = REPO_ROOT} = {}) {
  const partition = partitionTestFiles(rootDir);
  let files;
  if (group === 'unit') {
    files = partition.unit;
  } else if (group === 'content-bank') {
    files = partition.contentBank;
  } else if (group === 'all') {
    files = partition.all;
  } else {
    throw new Error(`Unknown test group "${group}". Expected "unit", "content-bank", or "all".`);
  }

  const args = ['--test'];
  if (shard !== null) {
    args.push(`--test-shard=${parseShard(shard).raw}`);
  }
  args.push(...files);
  return args;
}

function parseCli(argv) {
  const positional = [];
  let shard = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--shard') {
      const next = argv[i + 1];
      if (!next) throw new Error('Missing value for --shard.');
      shard = next;
      i += 1;
    } else if (arg.startsWith('--shard=')) {
      shard = arg.slice('--shard='.length);
    } else if (arg === '-h' || arg === '--help') {
      return {help: true};
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option "${arg}".`);
    } else {
      positional.push(arg);
    }
  }

  return {help: false, positional, shard};
}

const USAGE = `Usage:
  node scripts/test-groups.mjs unit [--shard=<index>/<total>]
  node scripts/test-groups.mjs content-bank
  node scripts/test-groups.mjs list <unit|content-bank|all>`;

function main(argv) {
  const parsed = parseCli(argv);
  if (parsed.help || parsed.positional.length === 0) {
    console.log(USAGE);
    process.exit(parsed.help ? 0 : 1);
  }

  const [command, subarg] = parsed.positional;
  if (command === 'list') {
    const group = subarg ?? 'all';
    const partition = partitionTestFiles(REPO_ROOT);
    const files =
      group === 'unit'
        ? partition.unit
        : group === 'content-bank'
          ? partition.contentBank
          : group === 'all'
            ? partition.all
            : null;
    if (!files) {
      throw new Error(`Unknown test group "${group}". Expected "unit", "content-bank", or "all".`);
    }
    process.stdout.write(`${files.join('\n')}\n`);
    return;
  }

  if (parsed.positional.length > 1) {
    throw new Error(`Unexpected extra argument "${parsed.positional[1]}".`);
  }

  const nodeArgs = buildNodeTestArgs(command, {shard: parsed.shard, rootDir: REPO_ROOT});
  const result = spawnSync(process.execPath, nodeArgs, {
    cwd: REPO_ROOT,
    stdio: 'inherit',
  });

  if (result.error) {
    throw result.error;
  }
  if (result.signal) {
    process.kill(process.pid, result.signal);
  }
  process.exit(result.status ?? 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
