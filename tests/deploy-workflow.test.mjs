import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';

test('production deploy pins Vercel CLI and attests prebuilt CI artifacts', async () => {
  const pkg = JSON.parse(await readFile('package.json', 'utf8'));
  const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
  const gitignore = await readFile('.gitignore', 'utf8');
  const deployYml = await readFile('.github/workflows/deploy.yml', 'utf8');
  const vercelJson = JSON.parse(await readFile('vercel.json', 'utf8'));

  // Requirement 1: Exact vercel devDependency with sha512 integrity in lockfile
  const vercelSpec = pkg.devDependencies?.vercel;
  assert.match(vercelSpec ?? '', /^\d+\.\d+\.\d+$/, 'vercel must be pinned to an exact version in devDependencies');
  const lockEntry = lock.packages?.['node_modules/vercel'];
  assert.ok(lockEntry, 'package-lock.json must contain node_modules/vercel');
  assert.equal(lockEntry.version, vercelSpec, 'package-lock.json vercel version must match package.json');
  assert.match(lockEntry.integrity ?? '', /^sha512-/, 'node_modules/vercel must have a sha512 integrity hash');

  // Requirement 8 & guardrails: .vercel/ ignored and main Git deploys disabled
  assert.match(gitignore, /(^|\n)\.vercel\/(\n|$)/, '.gitignore must ignore .vercel/');
  assert.equal(vercelJson.git?.deploymentEnabled?.main, false, 'vercel.json must keep main Git deploys disabled');

  // Guardrails: top-level permissions: contents: read, job-level id-token/attestations write
  assert.match(deployYml, /\npermissions:\n  contents: read\nconcurrency:\n  group: production-deploy\n/);
  assert.match(deployYml, /\n    permissions:\n      contents: read\n      id-token: write\n      attestations: write\n/);
  assert.match(deployYml, /persist-credentials: false/);
  assert.match(deployYml, /environment:\n      name: production\n/);

  // Requirement 2 & guardrail: setup-node cache: npm, npm ci without VERCEL_TOKEN, no npx --yes
  assert.doesNotMatch(deployYml, /npx\s+--yes/, 'deploy.yml must never run npx --yes');
  assert.match(deployYml, /uses: actions\/setup-node@\S+(?: # [^\n]+)?\n\s+with:\n\s+node-version: 24\n\s+cache: npm\n/);
  assert.match(deployYml, /- name: Install locked dependencies\n\s+run: npm ci\n/);

  // Job-level env must not expose Vercel secrets
  const jobEnvBlock = deployYml.match(/\n    env:\n([\s\S]*?)\n    steps:/)?.[1] ?? '';
  assert.doesNotMatch(jobEnvBlock, /VERCEL_TOKEN|VERCEL_ORG_ID|VERCEL_PROJECT_ID/, 'Vercel secrets must not be in job-level env');

  // Requirement 3 & 4: local vercel binary pull, build with RECALL_BUILD_SHA, and prebuilt deploy
  assert.match(
    deployYml,
    /- name: Pull Vercel production project settings\n\s+env:\n\s+VERCEL_TOKEN: \$\{\{ secrets\.VERCEL_TOKEN \}\}\n\s+VERCEL_ORG_ID: \$\{\{ secrets\.VERCEL_ORG_ID \}\}\n\s+VERCEL_PROJECT_ID: \$\{\{ secrets\.VERCEL_PROJECT_ID \}\}\n/,
  );
  assert.match(deployYml, /\.\/node_modules\/\.bin\/vercel pull --yes --environment=production --token="\$VERCEL_TOKEN"/);
  assert.match(deployYml, /commit_sha=\$\(git rev-parse HEAD\)/);
  assert.match(deployYml, /RECALL_BUILD_SHA="\$commit_sha" \.\/node_modules\/\.bin\/vercel build --prod/);
  assert.match(deployYml, /\.\/node_modules\/\.bin\/vercel deploy --prebuilt --prod --yes --token="\$VERCEL_TOKEN"/);

  // Requirement 5 & 6: deterministic SHA-256 manifest, run-scoped artifact upload, and build provenance attestation
  assert.match(deployYml, /recall-release-manifest-\$\{GITHUB_RUN_ID\}-\$\{GITHUB_RUN_ATTEMPT\}/);
  assert.match(deployYml, /sha256sum package-lock\.json/);
  assert.match(deployYml, /find \.vercel\/output -type f -print0 \| LC_ALL=C sort -z \| xargs -0 -r sha256sum/);
  assert.match(deployYml, /uses: actions\/upload-artifact@v4/);
  assert.match(deployYml, /uses: actions\/attest-build-provenance@v2/);

  // Requirement 7: step summary includes full commit SHA, URL, manifest digest, and verification command
  assert.match(deployYml, /\$GITHUB_STEP_SUMMARY/);
  assert.match(deployYml, /gh attestation verify \$manifest_filename --repo \$GITHUB_REPOSITORY/);
  assert.match(deployYml, /\$manifest_sha256/);
  assert.match(deployYml, /\$commit_sha/);
  assert.match(deployYml, /\$url/);
});
