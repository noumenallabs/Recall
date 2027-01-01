#!/usr/bin/env node
// Audit or configure the GitHub `production` environment deployment branch policy
// so only `main` can request production secrets, while preserving existing
// `required_reviewers`, `wait_timer`, and `prevent_self_review` settings.
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const DEFAULT_REPO = 'noumenallabs/Recall';
const DEFAULT_ENVIRONMENT = 'production';
const DEFAULT_BRANCH = 'main';
const DEFAULT_API_BASE = 'https://api.github.com';
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function formatUsage() {
  return [
    'Usage: node ops/configure-production-environment.mjs (--check | --apply) [options]',
    '',
    'Options:',
    '  --check                Audit the environment policy and exit non-zero on drift.',
    '  --apply                Enable custom_branch_policies, ensure the branch policy exists,',
    '                         preserve existing reviewers/wait_timer, and verify compliance.',
    `  --repo <owner/repo>    Target GitHub repository (default: $GITHUB_REPOSITORY or ${DEFAULT_REPO}).`,
    `  --environment <name>   Target GitHub environment (default: ${DEFAULT_ENVIRONMENT}).`,
    `  --branch <pattern>     Allowed branch pattern (default: ${DEFAULT_BRANCH}).`,
    `  --api-base <url>       GitHub REST API base URL (default: $GITHUB_API_URL or ${DEFAULT_API_BASE}).`,
    '  -h, --help             Show this help text.',
    '',
    'Authentication:',
    '  Reads admin credentials at runtime from GH_TOKEN, GITHUB_TOKEN, or `gh auth token`.',
  ].join('\n');
}

export function parseArgs(argv, env = process.env) {
  const options = {
    mode: null,
    help: false,
    repo: env.GITHUB_REPOSITORY || DEFAULT_REPO,
    environment: DEFAULT_ENVIRONMENT,
    branch: DEFAULT_BRANCH,
    apiBase: env.GITHUB_API_URL || DEFAULT_API_BASE,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--check') {
      if (options.mode && options.mode !== 'check') {
        throw new Error('Cannot combine --check and --apply.');
      }
      options.mode = 'check';
    } else if (arg === '--apply') {
      if (options.mode && options.mode !== 'apply') {
        throw new Error('Cannot combine --check and --apply.');
      }
      options.mode = 'apply';
    } else if (arg === '--repo') {
      const value = argv[++i];
      if (!value) throw new Error('Missing value for --repo.');
      options.repo = value;
    } else if (arg === '--environment') {
      const value = argv[++i];
      if (!value) throw new Error('Missing value for --environment.');
      options.environment = value;
    } else if (arg === '--branch') {
      const value = argv[++i];
      if (!value) throw new Error('Missing value for --branch.');
      options.branch = value;
    } else if (arg === '--api-base') {
      const value = argv[++i];
      if (!value) throw new Error('Missing value for --api-base.');
      options.apiBase = value;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (options.help) {
    return options;
  }

  if (!options.mode) {
    throw new Error('Specify either --check or --apply.');
  }

  if (!REPO_RE.test(options.repo)) {
    throw new Error(`Invalid repository "${options.repo}" (expected owner/repo).`);
  }

  if (!options.environment.trim()) {
    throw new Error('Environment name must not be empty.');
  }

  if (!options.branch.trim()) {
    throw new Error('Branch pattern must not be empty.');
  }

  options.apiBase = options.apiBase.replace(/\/+$/, '');
  return options;
}

export function resolveToken(env = process.env) {
  const fromEnv = (env.GH_TOKEN || env.GITHUB_TOKEN || '').trim();
  if (fromEnv) {
    return fromEnv;
  }

  try {
    const token = execFileSync('gh', ['auth', 'token'], {
      encoding: 'utf8',
      env,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (token) {
      return token;
    }
  } catch {
    // Fall through to missing token error.
  }

  throw new Error(
    'No GitHub credentials found. Set GH_TOKEN or GITHUB_TOKEN, or authenticate with `gh auth login`.',
  );
}

export function extractPreservedProtectionRules(environmentData) {
  const protectionRules = Array.isArray(environmentData?.protection_rules)
    ? environmentData.protection_rules
    : [];

  const reviewersRule = protectionRules.find((rule) => rule && rule.type === 'required_reviewers');
  const reviewers = Array.isArray(reviewersRule?.reviewers)
    ? reviewersRule.reviewers
        .map((entry) => {
          const type = entry?.type;
          const id = entry?.reviewer?.id ?? entry?.id;
          if (!type || typeof id !== 'number') {
            return null;
          }
          return {type, id};
        })
        .filter(Boolean)
    : null;

  const waitTimerRule = protectionRules.find((rule) => rule && rule.type === 'wait_timer');
  const waitTimer = typeof waitTimerRule?.wait_timer === 'number' ? waitTimerRule.wait_timer : null;

  const preventSelfReview =
    typeof environmentData?.prevent_self_review === 'boolean'
      ? environmentData.prevent_self_review
      : null;

  return {
    reviewers,
    waitTimer,
    preventSelfReview,
  };
}

export function buildEnvironmentUpdatePayload(environmentData) {
  const {reviewers, waitTimer, preventSelfReview} = extractPreservedProtectionRules(environmentData);
  const payload = {
    deployment_branch_policy: {
      protected_branches: false,
      custom_branch_policies: true,
    },
  };

  if (waitTimer !== null) {
    payload.wait_timer = waitTimer;
  }
  if (preventSelfReview !== null) {
    payload.prevent_self_review = preventSelfReview;
  }
  if (reviewers !== null) {
    payload.reviewers = reviewers;
  }

  return payload;
}

export function isBranchPolicyMatch(policy, branch) {
  return Boolean(policy) && policy.name === branch && (!policy.type || policy.type === 'branch');
}

export function evaluateEnvironmentPolicy(environmentData, branchPolicies, branch) {
  const issues = [];
  const policy = environmentData?.deployment_branch_policy ?? null;

  if (!policy) {
    issues.push('deployment_branch_policy is null (expected custom_branch_policies: true).');
  } else {
    if (policy.custom_branch_policies !== true) {
      issues.push(
        `deployment_branch_policy.custom_branch_policies is ${JSON.stringify(policy.custom_branch_policies)} (expected true).`,
      );
    }
    if (policy.protected_branches !== false) {
      issues.push(
        `deployment_branch_policy.protected_branches is ${JSON.stringify(policy.protected_branches)} (expected false).`,
      );
    }
  }

  if (Array.isArray(branchPolicies)) {
    const hasExpectedBranch = branchPolicies.some((entry) => isBranchPolicyMatch(entry, branch));
    if (!hasExpectedBranch) {
      issues.push(`Deployment branch policies do not include branch pattern "${branch}".`);
    }

    const unexpectedPolicies = branchPolicies.filter((entry) => !isBranchPolicyMatch(entry, branch));
    if (unexpectedPolicies.length > 0) {
      const names = unexpectedPolicies
        .map((entry) => `${entry?.type || 'branch'}:${entry?.name || '<unknown>'}`)
        .join(', ');
      issues.push(`Unexpected deployment branch policies present: ${names}.`);
    }
  }

  return {
    compliant: issues.length === 0,
    issues,
  };
}

async function githubRequest({apiBase, token, method, pathname, body}) {
  const url = `${apiBase}${pathname}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'recall-production-environment-policy',
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }

  if (!response.ok) {
    const detail = json?.message || text.slice(0, 300) || response.statusText;
    throw new Error(`GitHub API ${method} ${pathname} failed (HTTP ${response.status}): ${detail}`);
  }

  return json;
}

export async function configureProductionEnvironment({
  mode,
  repo,
  environment,
  branch,
  apiBase,
  token,
  stdout = process.stdout,
  stderr = process.stderr,
}) {
  const encodedEnv = encodeURIComponent(environment);
  const envPath = `/repos/${repo}/environments/${encodedEnv}`;
  const policiesPath = `${envPath}/deployment-branch-policies`;

  let environmentData = await githubRequest({
    apiBase,
    token,
    method: 'GET',
    pathname: envPath,
  });

  if (mode === 'apply') {
    const policy = environmentData?.deployment_branch_policy ?? null;
    const needsEnvironmentUpdate =
      !policy || policy.custom_branch_policies !== true || policy.protected_branches !== false;

    if (needsEnvironmentUpdate) {
      const updatePayload = buildEnvironmentUpdatePayload(environmentData);
      environmentData = await githubRequest({
        apiBase,
        token,
        method: 'PUT',
        pathname: envPath,
        body: updatePayload,
      });
      stdout.write(
        `Updated ${repo} environment "${environment}" with custom_branch_policies: true (preserved existing protection rules).\n`,
      );
    }

    const policiesResponse = await githubRequest({
      apiBase,
      token,
      method: 'GET',
      pathname: `${policiesPath}?per_page=100`,
    });
    const existingPolicies = Array.isArray(policiesResponse?.branch_policies)
      ? policiesResponse.branch_policies
      : [];

    if (!existingPolicies.some((entry) => isBranchPolicyMatch(entry, branch))) {
      await githubRequest({
        apiBase,
        token,
        method: 'POST',
        pathname: policiesPath,
        body: {name: branch, type: 'branch'},
      });
      stdout.write(
        `Added deployment branch policy "${branch}" to ${repo} environment "${environment}".\n`,
      );
    }
  }

  const finalPolicy = environmentData?.deployment_branch_policy ?? null;
  let branchPolicies = null;
  if (finalPolicy?.custom_branch_policies === true) {
    const policiesResponse = await githubRequest({
      apiBase,
      token,
      method: 'GET',
      pathname: `${policiesPath}?per_page=100`,
    });
    branchPolicies = Array.isArray(policiesResponse?.branch_policies)
      ? policiesResponse.branch_policies
      : [];
  }

  const result = evaluateEnvironmentPolicy(environmentData, branchPolicies, branch);
  if (!result.compliant) {
    stderr.write(
      `Environment "${environment}" on ${repo} has deployment branch policy drift:\n${result.issues
        .map((issue) => `  - ${issue}`)
        .join('\n')}\n`,
    );
    return {compliant: false, issues: result.issues};
  }

  const preserved = extractPreservedProtectionRules(environmentData);
  const reviewerCount = preserved.reviewers ? preserved.reviewers.length : 0;
  stdout.write(
    `Verified ${repo} environment "${environment}": custom_branch_policies=true, branch="${branch}", required_reviewers=${reviewerCount}.\n`,
  );
  return {compliant: true, issues: []};
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  let options;
  try {
    options = parseArgs(argv, env);
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n\n${formatUsage()}\n`);
    return 1;
  }

  if (options.help) {
    process.stdout.write(`${formatUsage()}\n`);
    return 0;
  }

  let token;
  try {
    token = resolveToken(env);
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    return 1;
  }

  try {
    const outcome = await configureProductionEnvironment({
      ...options,
      token,
    });
    return outcome.compliant ? 0 : 1;
  } catch (err) {
    process.stderr.write(`Error: ${err?.message || err}\n`);
    return 1;
  }
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  const exitCode = await main();
  process.exit(exitCode);
}
