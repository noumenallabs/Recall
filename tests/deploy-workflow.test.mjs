// Guardrail ensuring .github/workflows/deploy.yml verifies `main` and a passing
// `Recall checks` run before requesting `production` environment approval or secrets,
// while preserving read-only permissions and safe env-var handling.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEPLOY_WORKFLOW_PATH = path.join(REPO_ROOT, '.github', 'workflows', 'deploy.yml');
const VERCELIGNORE_PATH = path.join(REPO_ROOT, '.vercelignore');

function extractTopLevelBlock(yamlText, key) {
  const lines = yamlText.replace(/\r\n/g, '\n').split('\n');
  const startIndex = lines.findIndex((line) => new RegExp(`^${key}:\\s*$`).test(line));
  assert.notEqual(startIndex, -1, `Expected top-level "${key}:" section in deploy.yml`);

  const block = [];
  for (let i = startIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() !== '' && !line.startsWith(' ') && !line.startsWith('#')) {
      break;
    }
    block.push(line);
  }
  return block.join('\n');
}

function extractJobBlock(yamlText, jobName) {
  const jobsBlock = extractTopLevelBlock(yamlText, 'jobs');
  const lines = jobsBlock.split('\n');
  const startIndex = lines.findIndex((line) => new RegExp(`^  ${jobName}:\\s*$`).test(line));
  assert.notEqual(startIndex, -1, `Expected job "${jobName}" in deploy.yml`);

  const block = [];
  for (let i = startIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^  [A-Za-z0-9_-]+:\s*$/.test(line)) {
      break;
    }
    block.push(line);
  }
  return block.join('\n');
}

function extractRunBlocks(jobBlock) {
  const lines = jobBlock.split('\n');
  const runs = [];

  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^(\s*)run:\s*\|-?\s*$/);
    if (!match) continue;
    const keyIndent = match[1].length;
    const scriptLines = [];
    let bodyIndent = null;

    for (let j = i + 1; j < lines.length; j += 1) {
      const line = lines[j];
      if (line.trim() === '') {
        scriptLines.push('');
        continue;
      }
      const indent = line.length - line.trimStart().length;
      if (indent <= keyIndent) {
        i = j - 1;
        break;
      }
      if (bodyIndent === null) {
        bodyIndent = indent;
      }
      scriptLines.push(line.slice(bodyIndent));
      if (j === lines.length - 1) {
        i = j;
      }
    }

    runs.push(scriptLines.join('\n').trimEnd());
  }

  return runs;
}

function parseTopLevelPermissions(yamlText) {
  const lines = yamlText.replace(/\r\n/g, '\n').split('\n');
  const startIndex = lines.findIndex((line) => /^permissions:(?:\s*\{\}\s*)?$/.test(line));
  assert.notEqual(startIndex, -1, 'Expected top-level "permissions:" section in deploy.yml');

  if (/^permissions:\s*\{\}\s*$/.test(lines[startIndex])) {
    for (let i = startIndex + 1; i < lines.length; i += 1) {
      const line = lines[i];
      if (line.trim() !== '' && !line.startsWith(' ') && !line.startsWith('#')) {
        break;
      }
      if (line.trim() !== '' && !line.trim().startsWith('#')) {
        assert.fail(`Unexpected indented entry under "permissions: {}": "${line.trim()}"`);
      }
    }
    return {};
  }

  const permsBlock = extractTopLevelBlock(yamlText, 'permissions');
  const entries = {};
  for (const line of permsBlock.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = trimmed.match(/^([a-z-]+):\s*([a-z-]+)$/);
    assert.ok(match, `Unexpected permission entry in deploy.yml: "${trimmed}"`);
    entries[match[1]] = match[2];
  }
  return entries;
}

function parseJobPermissions(jobBlock, jobName) {
  const lines = jobBlock.replace(/\r\n/g, '\n').split('\n');
  const startIndex = lines.findIndex((line) => /^    permissions:(?:\s*\{\}\s*)?$/.test(line));
  assert.notEqual(startIndex, -1, `Expected job-level "permissions:" section in "${jobName}" job`);

  if (/^    permissions:\s*\{\}\s*$/.test(lines[startIndex])) {
    return {};
  }

  const entries = {};
  for (let i = startIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indent = line.length - line.trimStart().length;
    if (indent <= 4) break;
    const match = trimmed.match(/^([a-z-]+):\s*([a-z-]+)$/);
    assert.ok(match, `Unexpected permission entry in "${jobName}" job: "${trimmed}"`);
    entries[match[1]] = match[2];
  }
  return entries;
}

async function startMockApiServer(handler) {
  const server = http.createServer((req, res) => {
    handler(req, res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const {port} = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function runVerifyDispatchScript(script, env) {
  return new Promise((resolve, reject) => {
    const child = spawn('bash', ['-c', script], {
      cwd: os.tmpdir(),
      env: {
        PATH: process.env.PATH,
        ...env,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (status) => {
      resolve({status, stdout, stderr});
    });
  });
}

const deployYaml = readFileSync(DEPLOY_WORKFLOW_PATH, 'utf8');
const verifyJob = extractJobBlock(deployYaml, 'verify');
const deployJob = extractJobBlock(deployYaml, 'deploy');

test('deploy.yml sets top-level permissions: {} and scopes minimal read permissions per job', () => {
  assert.deepEqual(parseTopLevelPermissions(deployYaml), {});
  assert.deepEqual(parseJobPermissions(verifyJob, 'verify'), {
    actions: 'read',
  });
  assert.deepEqual(parseJobPermissions(deployJob, 'deploy'), {
    contents: 'read',
  });
});

test('deploy.yml gates deploy behind a pre-deploy verify job without the production environment', () => {
  assert.doesNotMatch(verifyJob, /^\s+environment:/m, 'verify job must not target the production environment');
  assert.doesNotMatch(verifyJob, /VERCEL_TOKEN|VERCEL_ORG_ID|VERCEL_PROJECT_ID/, 'verify job must not access Vercel secrets');

  assert.match(deployJob, /^\s+needs:\s*verify\s*$/m, 'deploy job must depend on verify');
  assert.match(deployJob, /^\s+environment:\s*$/m, 'deploy job must target an environment');
  assert.match(deployJob, /^\s+name:\s*production\s*$/m, 'deploy job must target the production environment');

  // Preserve existing workflow_run checks
  assert.match(verifyJob, /github\.event\.workflow_run\.conclusion == 'success'/);
  assert.match(verifyJob, /github\.event\.workflow_run\.event == 'push'/);
  assert.match(verifyJob, /github\.event\.workflow_run\.head_repository\.full_name == github\.repository/);
});

test('verify job passes GitHub context via env vars without interpolating expressions in run scripts', () => {
  assert.match(verifyJob, /TARGET_REF:\s*\$\{\{\s*github\.ref\s*\}\}/);
  assert.match(verifyJob, /TARGET_SHA:\s*\$\{\{\s*github\.sha\s*\}\}/);
  assert.match(verifyJob, /TARGET_REPOSITORY:\s*\$\{\{\s*github\.repository\s*\}\}/);

  const runBlocks = extractRunBlocks(verifyJob);
  assert.ok(runBlocks.length >= 1, 'Expected at least one run block in verify job');
  for (const script of runBlocks) {
    assert.doesNotMatch(script, /\$\{\{/, 'verify run scripts must not interpolate GitHub Actions expressions directly');
  }
});

test('verify dispatch script rejects non-main refs before calling the GitHub API', async () => {
  const [dispatchScript] = extractRunBlocks(verifyJob);
  let apiCalled = false;
  const server = await startMockApiServer((_req, res) => {
    apiCalled = true;
    res.writeHead(200, {'Content-Type': 'application/json'});
    res.end(JSON.stringify({workflow_runs: []}));
  });

  try {
    const result = await runVerifyDispatchScript(dispatchScript, {
      TARGET_REF: 'refs/heads/feature/unmerged',
      TARGET_SHA: '1234567890abcdef1234567890abcdef12345678',
      TARGET_REPOSITORY: 'noumenallabs/Recall',
      GH_TOKEN: 'test-token',
      GITHUB_API_URL: server.baseUrl,
    });

    assert.notEqual(result.status, 0, 'Expected non-main ref to fail verification');
    assert.equal(apiCalled, false, 'Expected non-main ref to fail before querying GitHub API');
    assert.match(result.stderr, /refs\/heads\/main/);
  } finally {
    await server.close();
  }
});

test('verify dispatch script rejects main commits without a passing Recall checks run and fails closed on API errors', async () => {
  const [dispatchScript] = extractRunBlocks(verifyJob);
  const sha = '1234567890abcdef1234567890abcdef12345678';

  const scenarios = [
    {
      name: 'no completed runs',
      statusCode: 200,
      payload: {workflow_runs: []},
    },
    {
      name: 'failed Recall checks run',
      statusCode: 200,
      payload: {
        workflow_runs: [
          {
            id: 101,
            name: 'Recall checks',
            event: 'push',
            head_branch: 'main',
            head_sha: sha,
            status: 'completed',
            conclusion: 'failure',
            head_repository: {full_name: 'noumenallabs/Recall'},
          },
        ],
      },
    },
    {
      name: 'passing run on different branch',
      statusCode: 200,
      payload: {
        workflow_runs: [
          {
            id: 102,
            name: 'Recall checks',
            event: 'push',
            head_branch: 'feature/other',
            head_sha: sha,
            status: 'completed',
            conclusion: 'success',
            head_repository: {full_name: 'noumenallabs/Recall'},
          },
        ],
      },
    },
    {
      name: 'passing run for different SHA',
      statusCode: 200,
      payload: {
        workflow_runs: [
          {
            id: 103,
            name: 'Recall checks',
            event: 'push',
            head_branch: 'main',
            head_sha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
            status: 'completed',
            conclusion: 'success',
            head_repository: {full_name: 'noumenallabs/Recall'},
          },
        ],
      },
    },
    {
      name: 'passing run with null head_repository',
      statusCode: 200,
      payload: {
        workflow_runs: [
          {
            id: 104,
            name: 'Recall checks',
            event: 'push',
            head_branch: 'main',
            head_sha: sha,
            status: 'completed',
            conclusion: 'success',
            head_repository: null,
          },
        ],
      },
    },
    {
      name: 'passing run with foreign head_repository',
      statusCode: 200,
      payload: {
        workflow_runs: [
          {
            id: 105,
            name: 'Recall checks',
            event: 'push',
            head_branch: 'main',
            head_sha: sha,
            status: 'completed',
            conclusion: 'success',
            head_repository: {full_name: 'attacker/Recall'},
          },
        ],
      },
    },
    {
      name: 'passing run with non-push event (pull_request)',
      statusCode: 200,
      payload: {
        workflow_runs: [
          {
            id: 106,
            name: 'Recall checks',
            event: 'pull_request',
            head_branch: 'main',
            head_sha: sha,
            status: 'completed',
            conclusion: 'success',
            head_repository: {full_name: 'noumenallabs/Recall'},
          },
        ],
      },
    },
    {
      name: 'passing run with non-push event (workflow_dispatch)',
      statusCode: 200,
      payload: {
        workflow_runs: [
          {
            id: 107,
            name: 'Recall checks',
            event: 'workflow_dispatch',
            head_branch: 'main',
            head_sha: sha,
            status: 'completed',
            conclusion: 'success',
            head_repository: {full_name: 'noumenallabs/Recall'},
          },
        ],
      },
    },
    {
      name: 'GitHub API HTTP error',
      statusCode: 500,
      payload: {message: 'Internal Server Error'},
    },
  ];

  for (const scenario of scenarios) {
    const server = await startMockApiServer((_req, res) => {
      res.writeHead(scenario.statusCode, {'Content-Type': 'application/json'});
      res.end(JSON.stringify(scenario.payload));
    });

    try {
      const result = await runVerifyDispatchScript(dispatchScript, {
        TARGET_REF: 'refs/heads/main',
        TARGET_SHA: sha,
        TARGET_REPOSITORY: 'noumenallabs/Recall',
        GH_TOKEN: 'test-token',
        GITHUB_API_URL: server.baseUrl,
      });

      assert.notEqual(result.status, 0, `Expected failure for scenario: ${scenario.name}`);
    } finally {
      await server.close();
    }
  }
});

test('verify dispatch script succeeds for a main commit with a completed successful Recall checks run', async () => {
  const [dispatchScript] = extractRunBlocks(verifyJob);
  const sha = '123bc97a1234567890abcdef1234567890abcdef';
  let requestedUrl = '';
  let authHeader = '';

  const server = await startMockApiServer((req, res) => {
    requestedUrl = req.url || '';
    authHeader = req.headers.authorization || '';
    res.writeHead(200, {'Content-Type': 'application/json'});
    res.end(
      JSON.stringify({
        workflow_runs: [
          {
            id: 202,
            name: 'Recall checks',
            event: 'push',
            head_branch: 'main',
            head_sha: sha,
            status: 'completed',
            conclusion: 'success',
            head_repository: {full_name: 'noumenallabs/Recall'},
          },
        ],
      }),
    );
  });

  try {
    const result = await runVerifyDispatchScript(dispatchScript, {
      TARGET_REF: 'refs/heads/main',
      TARGET_SHA: sha,
      TARGET_REPOSITORY: 'noumenallabs/Recall',
      GH_TOKEN: 'test-token',
      GITHUB_API_URL: server.baseUrl,
    });

    assert.equal(result.status, 0, result.stderr);
    assert.equal(authHeader, 'Bearer test-token');
    assert.match(requestedUrl, /\/repos\/noumenallabs\/Recall\/actions\/workflows\/ci\.yml\/runs\?/);
    assert.match(requestedUrl, new RegExp(`head_sha=${sha}`));
    assert.match(requestedUrl, /branch=main/);
    assert.match(requestedUrl, /status=completed/);
    assert.match(result.stdout, /Verified passing Recall checks run #202/);
  } finally {
    await server.close();
  }
});

function parseIgnoreEntries(content) {
  return content
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

function extractSparseCheckoutDirs(jobBlock) {
  const match = jobBlock.match(/\n( +)sparse-checkout:\s*\|\n((?:\1 +\S.*\n?)+)/);
  assert.ok(match, 'Expected multiline sparse-checkout block in deploy job');
  return match[2]
    .split('\n')
    .map((line) => line.trim().replace(/^\/|\/$/g, ''))
    .filter(Boolean);
}

test('.vercelignore excludes all non-app directories and non-app root files while keeping Next.js build inputs', () => {
  assert.ok(existsSync(VERCELIGNORE_PATH), 'Expected root .vercelignore file to exist');
  const entries = parseIgnoreEntries(readFileSync(VERCELIGNORE_PATH, 'utf8'));
  const normalizedEntries = new Set(entries.map((entry) => entry.replace(/^\/+/, '')));

  const requiredExcludedDirs = [
    'data',
    'reviews',
    'docs',
    'tests',
    'postgres',
    'video',
    'ops',
    'scripts',
    'analysis',
    '.github',
    '.claude',
  ];

  for (const dir of requiredExcludedDirs) {
    assert.ok(
      normalizedEntries.has(`${dir}/`) || normalizedEntries.has(dir),
      `Expected .vercelignore to exclude non-app directory "${dir}/"`,
    );
  }

  const requiredExcludedRootFiles = [
    '*.md',
    'lefthook.yml',
    'playwright.base.ts',
    'playwright*.config.ts',
  ];

  for (const pattern of requiredExcludedRootFiles) {
    assert.ok(
      normalizedEntries.has(pattern),
      `Expected .vercelignore to exclude non-app root file pattern "${pattern}"`,
    );
  }

  // Root markdown exclusion should be anchored so markdown files inside content/ and public/ remain included.
  assert.ok(
    entries.includes('/*.md'),
    'Expected .vercelignore to anchor root markdown exclusion as "/*.md" so nested content/ and public/ files are not excluded',
  );
  assert.ok(
    !entries.includes('*.md'),
    'Expected .vercelignore not to use unanchored "*.md" which would exclude markdown files inside content/ and public/',
  );

  const requiredBuildInputs = [
    'app',
    'components',
    'lib',
    'content',
    'public',
    'package.json',
    'package-lock.json',
    'next.config.ts',
    'tsconfig.json',
    'instrumentation-client.ts',
    'neon.ts',
    'vercel.json',
  ];

  for (const input of requiredBuildInputs) {
    assert.ok(
      !normalizedEntries.has(input) && !normalizedEntries.has(`${input}/`),
      `Expected .vercelignore not to exclude Next.js build input "${input}"`,
    );
  }
});

test('deploy job uses blobless sparse checkout restricted to Next.js app directories', () => {
  assert.match(
    deployJob,
    /^\s+ref:\s*\$\{\{\s*github\.event\.workflow_run\.head_sha \|\| github\.sha\s*\}\}\s*$/m,
    'deploy job must preserve checkout ref for workflow_run and workflow_dispatch',
  );
  assert.match(
    deployJob,
    /^\s+persist-credentials:\s*false\s*$/m,
    'deploy job must preserve persist-credentials: false',
  );
  assert.match(
    deployJob,
    /^\s+filter:\s*blob:none\s*$/m,
    'deploy job must configure filter: blob:none for checkout',
  );
  assert.doesNotMatch(
    deployJob,
    /^\s+sparse-checkout-cone-mode:\s*false\s*$/m,
    'deploy job should use cone-mode sparse checkout so root config files remain checked out',
  );

  const sparseDirs = extractSparseCheckoutDirs(deployJob);
  assert.deepEqual(
    sparseDirs,
    ['app', 'components', 'lib', 'content', 'public'],
    'deploy job sparse-checkout must contain only the Next.js app directories',
  );

  const disallowedDirs = [
    'data',
    'reviews',
    'docs',
    'tests',
    'postgres',
    'video',
    'ops',
    'scripts',
    'analysis',
    '.github',
    '.claude',
  ];
  for (const dir of disallowedDirs) {
    assert.ok(
      !sparseDirs.includes(dir),
      `deploy job sparse-checkout must not include non-app directory "${dir}"`,
    );
  }

  assert.match(
    deployJob,
    /git rev-parse --short HEAD/,
    'deploy job must preserve git rev-parse --short HEAD in step summary',
  );
});
