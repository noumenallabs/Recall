import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const ACTION_PATH = path.join(REPO_ROOT, '.github', 'actions', 'setup-pg17', 'action.yml');
const CI_WORKFLOW_PATH = path.join(REPO_ROOT, '.github', 'workflows', 'ci.yml');
const EXPECTED_FINGERPRINT = 'B97B0AFCAA1A47F044F244A07FCC7D46ACCC4CF8';
const REQUIRED_PG_BINS = ['postgres', 'initdb', 'pg_ctl', 'pg_dump', 'pg_restore'];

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

function createFakePgBinariesScript(pgBinDir, bins = REQUIRED_PG_BINS) {
  const lines = [`mkdir -p ${JSON.stringify(pgBinDir)}`];
  for (const bin of bins) {
    const target = path.join(pgBinDir, bin);
    const body =
      bin === 'postgres'
        ? '#!/usr/bin/env bash\\necho "postgres (PostgreSQL) 17.5"\\n'
        : '#!/usr/bin/env bash\\nexit 0\\n';
    lines.push(`printf '${body}' > ${JSON.stringify(target)}`);
    lines.push(`chmod 0755 ${JSON.stringify(target)}`);
  }
  return lines.join('\n');
}

function readLinesIfExists(filePath) {
  if (!fs.existsSync(filePath)) return [];
  return fs
    .readFileSync(filePath, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean);
}

function runInstallScript(
  script,
  {
    cacheHit = 'false',
    cachedDebs = [],
    osCodename = 'noble',
    fingerprint = EXPECTED_FINGERPRINT,
    dpkgExitCode = 0,
    dpkgBins = REQUIRED_PG_BINS,
    aptBins = REQUIRED_PG_BINS,
  } = {},
) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'setup-pg17-action-'));
  try {
    const stubDir = path.join(tmpDir, 'bin');
    const cacheDir = path.join(tmpDir, 'cache-debs');
    const pgBinDir = path.join(tmpDir, 'pg17-bin');
    const runnerTemp = path.join(tmpDir, 'runner-temp');
    const githubEnv = path.join(tmpDir, 'github.env');
    const callsLog = path.join(tmpDir, 'calls.log');
    const sourcesFile = path.join(tmpDir, 'recall-pgdg.list');

    fs.mkdirSync(stubDir, {recursive: true});
    fs.mkdirSync(cacheDir, {recursive: true});
    fs.mkdirSync(runnerTemp, {recursive: true});
    fs.writeFileSync(githubEnv, '');

    for (const debName of cachedDebs) {
      fs.writeFileSync(path.join(cacheDir, debName), `fake-deb:${debName}\n`);
    }

    writeExecutableStub(stubDir, 'sudo', 'exec env "$@"');
    writeExecutableStub(
      stubDir,
      'curl',
      [
        `printf 'curl %s\\n' "$*" >> ${JSON.stringify(callsLog)}`,
        'out=""',
        'while [ "$#" -gt 0 ]; do',
        '  if [ "$1" = "-o" ]; then out="$2"; shift 2; else shift; fi',
        'done',
        'printf "FAKE GPG KEY\\n" > "$out"',
      ].join('\n'),
    );
    writeExecutableStub(
      stubDir,
      'gpg',
      [
        `printf 'gpg %s\\n' "$*" >> ${JSON.stringify(callsLog)}`,
        'echo "pub:-:4096:1:7FCC7D46ACCC4CF8:1318508190:::-:::"',
        `echo "fpr:::::::::${fingerprint}:"`,
      ].join('\n'),
    );
    writeExecutableStub(
      stubDir,
      'install',
      `printf 'install %s\\n' "$*" >> ${JSON.stringify(callsLog)}`,
    );
    writeExecutableStub(
      stubDir,
      'tee',
      [
        `printf 'tee %s\\n' "$*" >> ${JSON.stringify(callsLog)}`,
        `cat > ${JSON.stringify(sourcesFile)}`,
      ].join('\n'),
    );
    writeExecutableStub(
      stubDir,
      'dpkg',
      [
        `printf 'dpkg %s\\n' "$*" >> ${JSON.stringify(callsLog)}`,
        `if [ "${dpkgExitCode}" -ne 0 ]; then`,
        '  echo "dpkg: dependency problems prevent configuration of postgresql-17" >&2',
        `  exit ${dpkgExitCode}`,
        'fi',
        createFakePgBinariesScript(pgBinDir, dpkgBins),
      ].join('\n'),
    );
    writeExecutableStub(
      stubDir,
      'apt-get',
      [
        `printf 'apt-get %s\\n' "$*" >> ${JSON.stringify(callsLog)}`,
        'if [[ "$*" == *"install"* ]]; then',
        `  mkdir -p ${JSON.stringify(path.join(cacheDir, 'partial'))}`,
        `  touch ${JSON.stringify(path.join(cacheDir, 'partial', 'postgresql-17.deb.partial'))}`,
        `  touch ${JSON.stringify(path.join(cacheDir, 'lock'))}`,
        `  printf 'fresh-pg17\\n' > ${JSON.stringify(path.join(cacheDir, 'postgresql-17_17.5_amd64.deb'))}`,
        `  printf 'fresh-client17\\n' > ${JSON.stringify(path.join(cacheDir, 'postgresql-client-17_17.5_amd64.deb'))}`,
        createFakePgBinariesScript(pgBinDir, aptBins),
        'fi',
      ].join('\n'),
    );

    const res = spawnSync('bash', ['-c', script], {
      cwd: tmpDir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${stubDir}:${process.env.PATH ?? '/usr/bin:/bin'}`,
        RUNNER_TEMP: runnerTemp,
        GITHUB_ENV: githubEnv,
        PG17_CACHE_HIT: cacheHit,
        PG17_CACHE_DIR: cacheDir,
        PG17_BINDIR: pgBinDir,
        PG17_OS_CODENAME: osCodename,
      },
    });

    const calls = readLinesIfExists(callsLog);
    const envLines = readLinesIfExists(githubEnv);
    const cacheEntries = fs.existsSync(cacheDir) ? fs.readdirSync(cacheDir).sort() : [];
    const sourcesContent = fs.existsSync(sourcesFile)
      ? fs.readFileSync(sourcesFile, 'utf8').trim()
      : '';

    return {
      ...res,
      calls,
      envLines,
      cacheEntries,
      pgBinDir,
      sourcesContent,
    };
  } finally {
    fs.rmSync(tmpDir, {recursive: true, force: true});
  }
}

const actionYaml = fs.readFileSync(ACTION_PATH, 'utf8');
const ciYaml = fs.readFileSync(CI_WORKFLOW_PATH, 'utf8');
const osReleaseScript = extractStepRunBlock(actionYaml, 'Detect Ubuntu release');
const installScript = extractStepRunBlock(
  actionYaml,
  'Install native PostgreSQL 17 for disposable tests',
);

test('ci.yml uses ./.github/actions/setup-pg17 in native-pg and e2e-pg', () => {
  const usesMatches = ciYaml.match(/uses:\s*\.\/\.github\/actions\/setup-pg17/g) ?? [];
  assert.equal(usesMatches.length, 2, 'Expected both native-pg and e2e-pg to use setup-pg17');
  assert.match(ciYaml, /^\s{2}native-pg:/m);
  assert.match(ciYaml, /^\s{2}e2e-pg:/m);
  assert.match(ciYaml, /^\s{2}local-gate:/m);
});

test('setup-pg17 action pins actions/cache v6.1.0 with OS, arch, release, and action hash key', () => {
  assert.match(actionYaml, /using:\s*composite/);
  assert.match(
    actionYaml,
    /uses:\s*actions\/cache@55cc8345863c7cc4c66a329aec7e433d2d1c52a9\s+#\s*v6\.1\.0/,
  );
  assert.match(actionYaml, /path:\s*~\/\.cache\/recall-pg17-debs/);
  assert.match(
    actionYaml,
    /key:\s*\$\{\{\s*runner\.os\s*\}\}-\$\{\{\s*runner\.arch\s*\}\}-pg17-\$\{\{\s*steps\.os-release\.outputs\.codename\s*\}\}-\$\{\{\s*steps\.os-release\.outputs\.version_id\s*\}\}-\$\{\{\s*hashFiles\('\.github\/actions\/setup-pg17\/action\.yml'\)\s*\}\}/,
  );
  assert.match(actionYaml, /pg_bindir="\$\{PG17_BINDIR:-\/usr\/lib\/postgresql\/17\/bin\}"/);
  assert.match(actionYaml, new RegExp(EXPECTED_FINGERPRINT));
});

test('os-release detection exports Ubuntu codename and version_id', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'setup-pg17-os-release-'));
  try {
    const osReleasePath = path.join(tmpDir, 'os-release');
    const githubOutput = path.join(tmpDir, 'github.out');
    fs.writeFileSync(
      osReleasePath,
      ['NAME="Ubuntu"', 'VERSION_ID="24.04"', 'VERSION_CODENAME=noble'].join('\n'),
    );
    fs.writeFileSync(githubOutput, '');

    const res = spawnSync('bash', ['-c', osReleaseScript], {
      cwd: tmpDir,
      encoding: 'utf8',
      env: {
        ...process.env,
        OS_RELEASE_PATH: osReleasePath,
        GITHUB_OUTPUT: githubOutput,
      },
    });

    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(readLinesIfExists(githubOutput), ['codename=noble', 'version_id=24.04']);
  } finally {
    fs.rmSync(tmpDir, {recursive: true, force: true});
  }
});

test('cache hit installs cached .deb files offline without curl or apt-get', () => {
  const res = runInstallScript(installScript, {
    cacheHit: 'true',
    cachedDebs: ['postgresql-17_17.5_amd64.deb', 'postgresql-client-17_17.5_amd64.deb'],
  });

  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.calls.length, 1, `Expected only dpkg call, got: ${res.calls.join('; ')}`);
  assert.match(res.calls[0], /^dpkg -i .*postgresql-17_17\.5_amd64\.deb.*postgresql-client-17_17\.5_amd64\.deb$/);
  assert.ok(!res.calls.some((call) => call.startsWith('curl ')), 'curl should not run on cache hit');
  assert.ok(!res.calls.some((call) => call.startsWith('apt-get ')), 'apt-get should not run on cache hit');
  assert.deepEqual(res.envLines, [`PG_BINDIR=${res.pgBinDir}`]);
  assert.match(res.stdout, /postgres \(PostgreSQL\) 17\.5/);
});

test('cache miss verifies GPG fingerprint, installs via PGDG, caches .debs, and cleans partial/lock files', () => {
  const res = runInstallScript(installScript, {
    cacheHit: 'false',
    cachedDebs: [],
  });

  assert.equal(res.status, 0, res.stderr);
  assert.ok(!res.calls.some((call) => call.startsWith('dpkg ')), 'dpkg should not run on cache miss');
  assert.ok(
    res.calls.some((call) => call.startsWith('curl ') && call.includes('https://www.postgresql.org/media/keys/ACCC4CF8.asc')),
    'Expected curl to fetch PGDG signing key',
  );
  assert.ok(res.calls.some((call) => call.startsWith('gpg ')), 'Expected gpg fingerprint verification');
  assert.ok(res.calls.includes('apt-get update'), 'Expected apt-get update on cache miss');
  assert.ok(
    res.calls.some(
      (call) =>
        call.startsWith('apt-get ') &&
        call.includes('Dir::Cache::Archives=') &&
        call.includes('APT::Keep-Downloaded-Packages=true') &&
        call.includes('postgresql-17 postgresql-client-17'),
    ),
    `Expected apt-get install with archive cache options, got: ${res.calls.join('; ')}`,
  );
  assert.equal(
    res.sourcesContent,
    'deb [signed-by=/usr/share/keyrings/recall-pgdg.asc] https://apt.postgresql.org/pub/repos/apt noble-pgdg main',
  );
  assert.deepEqual(res.cacheEntries, [
    'postgresql-17_17.5_amd64.deb',
    'postgresql-client-17_17.5_amd64.deb',
  ]);
  assert.deepEqual(res.envLines, [`PG_BINDIR=${res.pgBinDir}`]);
});

test('cache hit with empty cache directory falls back cleanly to verified PGDG install', () => {
  const res = runInstallScript(installScript, {
    cacheHit: 'true',
    cachedDebs: [],
  });

  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /no \.deb files found.*falling back/i);
  assert.ok(!res.calls.some((call) => call.startsWith('dpkg ')));
  assert.ok(res.calls.some((call) => call.startsWith('curl ')));
  assert.ok(res.calls.includes('apt-get update'));
  assert.deepEqual(res.cacheEntries, [
    'postgresql-17_17.5_amd64.deb',
    'postgresql-client-17_17.5_amd64.deb',
  ]);
  assert.deepEqual(res.envLines, [`PG_BINDIR=${res.pgBinDir}`]);
});

test('offline dpkg failure falls back cleanly to verified PGDG install and refreshes cached .debs', () => {
  const res = runInstallScript(installScript, {
    cacheHit: 'true',
    cachedDebs: ['stale-postgresql-17.deb'],
    dpkgExitCode: 1,
  });

  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /offline dpkg install failed; falling back to GPG-verified PGDG install/i);
  assert.ok(res.calls[0].startsWith('dpkg -i '));
  assert.ok(res.calls.some((call) => call.startsWith('curl ')));
  assert.ok(res.calls.some((call) => call.startsWith('gpg ')));
  assert.ok(res.calls.includes('apt-get update'));
  assert.ok(
    res.calls.some((call) => call.startsWith('apt-get ') && call.includes('install -y -f')),
    'Expected fallback apt-get install to pass -f to recover broken packages',
  );
  assert.deepEqual(res.cacheEntries, [
    'postgresql-17_17.5_amd64.deb',
    'postgresql-client-17_17.5_amd64.deb',
  ]);
  assert.deepEqual(res.envLines, [`PG_BINDIR=${res.pgBinDir}`]);
});

test('online fallback aborts before installing keyring or running apt-get when GPG fingerprint mismatches', () => {
  const res = runInstallScript(installScript, {
    cacheHit: 'false',
    fingerprint: '0000000000000000000000000000000000000000',
  });

  assert.notEqual(res.status, 0);
  assert.ok(res.calls.some((call) => call.startsWith('curl ')));
  assert.ok(res.calls.some((call) => call.startsWith('gpg ')));
  assert.ok(!res.calls.some((call) => call.startsWith('install ')));
  assert.ok(!res.calls.some((call) => call.startsWith('apt-get ')));
  assert.deepEqual(res.envLines, []);
});

test('fails when any required PostgreSQL binary is missing after install', () => {
  const res = runInstallScript(installScript, {
    cacheHit: 'true',
    cachedDebs: ['postgresql-17_17.5_amd64.deb'],
    dpkgBins: ['postgres', 'initdb', 'pg_ctl', 'pg_dump'],
  });

  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /pg_restore/);
  assert.deepEqual(res.envLines, []);
});
