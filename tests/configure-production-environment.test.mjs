// Unit tests for ops/configure-production-environment.mjs against a local mock GitHub API server.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT_PATH = path.join(REPO_ROOT, 'ops', 'configure-production-environment.mjs');

function createMockGitHubServer(initialState) {
  const state = {
    environment: structuredClone(initialState.environment),
    branchPolicies: structuredClone(initialState.branchPolicies ?? []),
    requests: [],
    nextPolicyId: 500,
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const rawBody = Buffer.concat(chunks).toString('utf8');
      const parsedBody = rawBody ? JSON.parse(rawBody) : null;
      state.requests.push({
        method: req.method,
        pathname: url.pathname,
        search: url.search,
        authorization: req.headers.authorization || '',
        body: parsedBody,
      });

      const envPath = '/repos/noumenallabs/Recall/environments/production';
      const policiesPath = `${envPath}/deployment-branch-policies`;

      if (req.method === 'GET' && url.pathname === envPath) {
        res.writeHead(200, {'Content-Type': 'application/json'});
        res.end(JSON.stringify(state.environment));
        return;
      }

      if (req.method === 'PUT' && url.pathname === envPath) {
        const protectionRules = [];
        if (typeof parsedBody?.wait_timer === 'number') {
          protectionRules.push({
            id: 1,
            type: 'wait_timer',
            wait_timer: parsedBody.wait_timer,
          });
        }
        if (Array.isArray(parsedBody?.reviewers)) {
          protectionRules.push({
            id: 2,
            type: 'required_reviewers',
            reviewers: parsedBody.reviewers.map((r) => ({
              type: r.type,
              reviewer: {id: r.id},
            })),
          });
        }
        if (parsedBody?.deployment_branch_policy) {
          protectionRules.push({id: 3, type: 'branch_policy'});
        }

        state.environment = {
          ...state.environment,
          prevent_self_review:
            typeof parsedBody?.prevent_self_review === 'boolean'
              ? parsedBody.prevent_self_review
              : state.environment.prevent_self_review,
          protection_rules: protectionRules,
          deployment_branch_policy: parsedBody?.deployment_branch_policy ?? null,
        };

        res.writeHead(200, {'Content-Type': 'application/json'});
        res.end(JSON.stringify(state.environment));
        return;
      }

      if (req.method === 'GET' && url.pathname === policiesPath) {
        res.writeHead(200, {'Content-Type': 'application/json'});
        res.end(
          JSON.stringify({
            total_count: state.branchPolicies.length,
            branch_policies: state.branchPolicies,
          }),
        );
        return;
      }

      if (req.method === 'POST' && url.pathname === policiesPath) {
        const created = {
          id: state.nextPolicyId++,
          name: parsedBody.name,
          type: parsedBody.type || 'branch',
        };
        state.branchPolicies.push(created);
        res.writeHead(200, {'Content-Type': 'application/json'});
        res.end(JSON.stringify(created));
        return;
      }

      res.writeHead(404, {'Content-Type': 'application/json'});
      res.end(JSON.stringify({message: `Not found: ${req.method} ${url.pathname}`}));
    });
  });

  return {
    state,
    async start() {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const {port} = server.address();
      return `http://127.0.0.1:${port}`;
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function runScript(args, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SCRIPT_PATH, ...args], {
      cwd: REPO_ROOT,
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

test('--check exits non-zero when deployment_branch_policy is null', async () => {
  const mock = createMockGitHubServer({
    environment: {
      id: 30585746019,
      name: 'production',
      prevent_self_review: false,
      protection_rules: [
        {
          id: 10,
          type: 'required_reviewers',
          reviewers: [{type: 'User', reviewer: {id: 42, login: 'noumenallabs'}}],
        },
      ],
      deployment_branch_policy: null,
    },
    branchPolicies: [],
  });
  const baseUrl = await mock.start();

  try {
    const result = await runScript(['--check'], {
      GH_TOKEN: 'admin-token',
      GITHUB_API_URL: baseUrl,
    });

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /deployment_branch_policy is null/);
    assert.equal(mock.state.requests.length, 1);
    assert.equal(mock.state.requests[0].authorization, 'Bearer admin-token');
  } finally {
    await mock.close();
  }
});

test('--check exits non-zero when custom_branch_policies is true but main pattern is missing', async () => {
  const mock = createMockGitHubServer({
    environment: {
      id: 30585746019,
      name: 'production',
      protection_rules: [],
      deployment_branch_policy: {
        protected_branches: false,
        custom_branch_policies: true,
      },
    },
    branchPolicies: [{id: 100, name: 'release/*', type: 'branch'}],
  });
  const baseUrl = await mock.start();

  try {
    const result = await runScript(['--check'], {
      GITHUB_TOKEN: 'fallback-token',
      GITHUB_API_URL: baseUrl,
    });

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /do not include branch pattern "main"/);
  } finally {
    await mock.close();
  }
});

test('--apply preserves required_reviewers and wait_timer, enables custom_branch_policies, creates main policy, and is idempotent', async () => {
  const mock = createMockGitHubServer({
    environment: {
      id: 30585746019,
      name: 'production',
      prevent_self_review: true,
      protection_rules: [
        {
          id: 11,
          type: 'wait_timer',
          wait_timer: 15,
        },
        {
          id: 12,
          type: 'required_reviewers',
          reviewers: [
            {type: 'User', reviewer: {id: 42, login: 'noumenallabs'}},
            {type: 'Team', reviewer: {id: 99, slug: 'maintainers'}},
          ],
        },
      ],
      deployment_branch_policy: null,
    },
    branchPolicies: [],
  });
  const baseUrl = await mock.start();

  try {
    // First --apply updates environment and creates the `main` branch policy.
    const firstApply = await runScript(['--apply'], {
      GH_TOKEN: 'admin-token',
      GITHUB_API_URL: baseUrl,
    });

    assert.equal(firstApply.status, 0, firstApply.stderr);
    assert.match(firstApply.stdout, /custom_branch_policies=true, branch="main", required_reviewers=2/);

    const putReq = mock.state.requests.find((r) => r.method === 'PUT');
    assert.ok(putReq, 'Expected PUT request to update production environment');
    assert.deepEqual(putReq.body, {
      deployment_branch_policy: {
        protected_branches: false,
        custom_branch_policies: true,
      },
      wait_timer: 15,
      prevent_self_review: true,
      reviewers: [
        {type: 'User', id: 42},
        {type: 'Team', id: 99},
      ],
    });

    const postReqs = mock.state.requests.filter((r) => r.method === 'POST');
    assert.equal(postReqs.length, 1, 'Expected one POST request to create main branch policy');
    assert.deepEqual(postReqs[0].body, {name: 'main', type: 'branch'});

    // --check now passes.
    const checkAfterApply = await runScript(['--check'], {
      GH_TOKEN: 'admin-token',
      GITHUB_API_URL: baseUrl,
    });
    assert.equal(checkAfterApply.status, 0, checkAfterApply.stderr);

    // Second --apply is idempotent (no additional PUT or POST mutations).
    const requestCountBeforeSecondApply = mock.state.requests.length;
    const secondApply = await runScript(['--apply'], {
      GH_TOKEN: 'admin-token',
      GITHUB_API_URL: baseUrl,
    });
    assert.equal(secondApply.status, 0, secondApply.stderr);

    const secondApplyRequests = mock.state.requests.slice(requestCountBeforeSecondApply);
    assert.equal(
      secondApplyRequests.filter((r) => r.method === 'PUT' || r.method === 'POST').length,
      0,
      'Expected second --apply to perform no mutating requests',
    );
    assert.equal(mock.state.branchPolicies.length, 1);
  } finally {
    await mock.close();
  }
});

test('CLI exits non-zero when mode flag is missing or credentials are unavailable', async () => {
  const noMode = await runScript([], {GH_TOKEN: 'admin-token'});
  assert.notEqual(noMode.status, 0);
  assert.match(noMode.stderr, /Specify either --check or --apply/);

  const bothModes = await runScript(['--check', '--apply'], {GH_TOKEN: 'admin-token'});
  assert.notEqual(bothModes.status, 0);
  assert.match(bothModes.stderr, /Cannot combine --check and --apply/);

  const noToken = await runScript(['--check'], {PATH: ''});
  assert.notEqual(noToken.status, 0);
  assert.match(noToken.stderr, /No GitHub credentials found/);
});
