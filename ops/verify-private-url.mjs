#!/usr/bin/env node
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const SHA40_RE = /^[0-9a-f]{40}$/i;
const VALID_MODES = new Set(['auto', 'guest', 'private']);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_JSON_BYTES = 65536;
const MAX_HTML_BYTES = 524288;
const FORBIDDEN_HTML_STRINGS = [
  'Recall isn\u2019t available here',
  "Recall isn't available here",
  'Recall couldn\u2019t load',
  "Recall couldn't load",
  'Local fixture preview',
  'Selected review item',
];

const USAGE = `Usage:
  node ops/verify-private-url.mjs <https-url> [--expect-commit <40-hex-sha>] [--mode auto|guest|private] [--attempts <n>] [--retry-delay-ms <ms>] [--timeout-ms <ms>]
  Set VERCEL_AUTOMATION_BYPASS_SECRET in the environment to send the x-vercel-protection-bypass header.`;

function isLoopbackHost(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

export function validateTargetUrl(raw, {allowHttp = false} = {}) {
  if (!raw || typeof raw !== 'string') {
    throw new Error('Supply the target deployment HTTPS URL.');
  }
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error('Target URL is not a valid URL.');
  }
  const httpAllowed = allowHttp || isLoopbackHost(url.hostname);
  if (url.protocol !== 'https:' && !(httpAllowed && url.protocol === 'http:')) {
    throw new Error('Use a clean HTTPS URL, no credentials or token.');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('Use a clean HTTPS URL, no credentials or token.');
  }
  if (url.pathname !== '/') {
    throw new Error('Supply the deployment root URL without a sub-path.');
  }
  return url;
}

function parseBoundedInt(raw, flag, min, max) {
  if (!/^\d+$/.test(raw)) {
    throw new Error(`${flag} must be an integer between ${min} and ${max}.`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${flag} must be an integer between ${min} and ${max}.`);
  }
  return value;
}

export function parseArgs(argv) {
  const opts = {
    url: null,
    expectCommit: null,
    mode: 'auto',
    attempts: 6,
    retryDelayMs: 3000,
    timeoutMs: 10000,
  };
  const takeValue = (i, flag) => {
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new Error(`${flag} requires a value.`);
    }
    return value;
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--expect-commit') {
      const sha = takeValue(i++, arg);
      if (!SHA40_RE.test(sha)) {
        throw new Error('--expect-commit must be a 40-character hexadecimal commit SHA.');
      }
      opts.expectCommit = sha.toLowerCase();
    } else if (arg === '--mode') {
      const mode = takeValue(i++, arg);
      if (!VALID_MODES.has(mode)) {
        throw new Error('--mode must be one of: auto, guest, private.');
      }
      opts.mode = mode;
    } else if (arg === '--attempts') {
      opts.attempts = parseBoundedInt(takeValue(i++, arg), '--attempts', 1, 20);
    } else if (arg === '--retry-delay-ms') {
      opts.retryDelayMs = parseBoundedInt(takeValue(i++, arg), '--retry-delay-ms', 0, 30000);
    } else if (arg === '--timeout-ms') {
      opts.timeoutMs = parseBoundedInt(takeValue(i++, arg), '--timeout-ms', 100, 30000);
    } else if (arg.startsWith('--')) {
      throw new Error(`Unknown option: ${arg}\n${USAGE}`);
    } else if (opts.url === null) {
      opts.url = arg;
    } else {
      throw new Error(`Unexpected extra argument: ${arg}\n${USAGE}`);
    }
  }
  if (!opts.url) {
    throw new Error(`Supply the target deployment HTTPS URL.\n${USAGE}`);
  }
  return opts;
}

async function readTextWithLimit(response, maxBytes, label) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > maxBytes) {
      await reader.cancel();
      throw new Error(`${label} response exceeded ${maxBytes} bytes.`);
    }
    text += decoder.decode(value, {stream: true});
  }
  text += decoder.decode();
  return text;
}

function buildHeaders(base, vercelBypassSecret) {
  const headers = {...base};
  const secret = typeof vercelBypassSecret === 'string' ? vercelBypassSecret.trim() : '';
  if (secret) {
    headers['x-vercel-protection-bypass'] = secret;
  }
  return headers;
}

function isVercelSsoRedirect(response, origin) {
  if (!REDIRECT_STATUSES.has(response.status)) return false;
  const location = response.headers.get('location');
  if (!location) return false;
  try {
    const resolved = new URL(location, origin);
    return (
      (resolved.hostname === 'vercel.com' || resolved.hostname.endsWith('.vercel.com')) &&
      resolved.pathname.startsWith('/sso-api')
    );
  } catch {
    return false;
  }
}

function vercelSsoError(path) {
  const err = new Error(
    `${path} redirected to Vercel SSO (vercel.com/sso-api); configure VERCEL_AUTOMATION_BYPASS_SECRET to bypass Deployment Protection.`,
  );
  err.nonRetryable = true;
  return err;
}

export async function probeBuildInfo(
  origin,
  {expectCommit = null, mode = 'auto', timeoutMs = 10000, vercelBypassSecret = null, fetchImpl = fetch} = {},
) {
  const endpoint = new URL('/build-info', origin);
  const response = await fetchImpl(endpoint, {
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutMs),
    headers: buildHeaders({Accept: 'application/json'}, vercelBypassSecret),
  });
  if (isVercelSsoRedirect(response, origin)) {
    throw vercelSsoError('/build-info');
  }
  if (mode === 'private' && !expectCommit && (response.status === 401 || response.status === 403)) {
    return {edgeGated: true, commit: null};
  }
  if (response.status !== 200) {
    throw new Error(`/build-info returned HTTP ${response.status} (expected 200).`);
  }
  const cacheControl = response.headers.get('cache-control') ?? '';
  if (!/\bno-store\b/i.test(cacheControl)) {
    throw new Error('/build-info must return Cache-Control: no-store.');
  }
  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new Error(`/build-info returned unexpected content-type "${contentType || 'missing'}".`);
  }
  const body = await readTextWithLimit(response, MAX_JSON_BYTES, '/build-info');
  let payload;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new Error('/build-info returned invalid JSON.');
  }
  if (!payload || typeof payload !== 'object' || !Object.hasOwn(payload, 'commit')) {
    throw new Error('/build-info JSON is missing the commit field.');
  }
  const commit = payload.commit;
  if (commit !== null && (typeof commit !== 'string' || !SHA40_RE.test(commit))) {
    throw new Error(`/build-info returned invalid commit value "${String(commit)}".`);
  }
  const normalized = commit ? commit.toLowerCase() : null;
  if (expectCommit && normalized !== expectCommit.toLowerCase()) {
    throw new Error(
      `/build-info commit mismatch: expected ${expectCommit.toLowerCase()}, got ${normalized ?? 'null'}.`,
    );
  }
  return {edgeGated: false, commit: normalized};
}

export async function probeHome(
  origin,
  {mode = 'auto', timeoutMs = 10000, vercelBypassSecret = null, fetchImpl = fetch} = {},
) {
  const endpoint = new URL('/', origin);
  const response = await fetchImpl(endpoint, {
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutMs),
    headers: buildHeaders({Accept: 'text/html'}, vercelBypassSecret),
  });

  if (isVercelSsoRedirect(response, origin)) {
    throw vercelSsoError('/');
  }

  if (response.status >= 500) {
    throw new Error(`/ returned server error HTTP ${response.status}.`);
  }

  if (response.status === 401 || response.status === 403) {
    if (mode === 'private') {
      return {kind: 'edge-gated', status: response.status};
    }
    throw new Error(`/ returned HTTP ${response.status} (use --mode private for edge-gated deployments).`);
  }

  if (REDIRECT_STATUSES.has(response.status)) {
    const location = response.headers.get('location');
    if (!location) {
      throw new Error(`/ returned HTTP ${response.status} redirect without a Location header.`);
    }
    let resolved;
    try {
      resolved = new URL(location, origin);
    } catch {
      throw new Error(`/ returned invalid redirect Location "${location}".`);
    }
    if (resolved.origin !== new URL(origin).origin || resolved.pathname !== '/sign-in') {
      throw new Error(`/ redirected to unexpected target "${resolved.pathname}".`);
    }
    if (mode === 'guest') {
      throw new Error('/ redirected to /sign-in, but --mode guest requires the guest landing page.');
    }
    return {kind: 'sign-in-redirect', status: response.status, location: resolved.pathname};
  }

  if (response.status !== 200) {
    throw new Error(`/ returned unexpected HTTP ${response.status}.`);
  }

  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
  if (!contentType.includes('text/html')) {
    throw new Error(`/ returned unexpected content-type "${contentType || 'missing'}" (expected text/html).`);
  }

  const html = await readTextWithLimit(response, MAX_HTML_BYTES, '/');
  for (const forbidden of FORBIDDEN_HTML_STRINGS) {
    if (html.includes(forbidden)) {
      throw new Error(`/ returned forbidden content: "${forbidden}".`);
    }
  }

  if (mode === 'private') {
    const cacheControl = response.headers.get('cache-control') ?? '';
    if (!/\bno-store\b/i.test(cacheControl)) {
      throw new Error('Private page must return Cache-Control: no-store.');
    }
    if (!html.includes('Sign in to Recall')) {
      throw new Error('/ did not render the private sign-in page ("Sign in to Recall").');
    }
    return {kind: 'private-sign-in', status: 200};
  }

  if (!html.includes('Start my baseline')) {
    throw new Error('/ did not render the guest landing page ("Start my baseline").');
  }
  return {kind: 'guest-landing', status: 200};
}

function describeError(err) {
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
    return 'request timed out';
  }
  if (err instanceof TypeError) {
    return `network error: ${err.message}`;
  }
  return err?.message ?? String(err);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function verifyDeployment({
  url,
  expectCommit = null,
  mode = 'auto',
  attempts = 6,
  retryDelayMs = 3000,
  timeoutMs = 10000,
  vercelBypassSecret = null,
  allowHttp = false,
  fetchImpl = fetch,
  sleepImpl = sleep,
}) {
  if (!VALID_MODES.has(mode)) {
    throw new Error('mode must be one of: auto, guest, private.');
  }
  if (expectCommit !== null && !SHA40_RE.test(expectCommit)) {
    throw new Error('expectCommit must be a 40-character hexadecimal commit SHA.');
  }
  const target = validateTargetUrl(url, {allowHttp});
  let lastError = null;
  let completedAttempts = 0;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    completedAttempts = attempt;
    try {
      const buildInfo = await probeBuildInfo(target.origin, {
        expectCommit,
        mode,
        timeoutMs,
        vercelBypassSecret,
        fetchImpl,
      });
      const home = await probeHome(target.origin, {
        mode,
        timeoutMs,
        vercelBypassSecret,
        fetchImpl,
      });
      return {
        url: target.origin,
        mode,
        commit: buildInfo.commit,
        edgeGated: buildInfo.edgeGated || home.kind === 'edge-gated',
        home: home.kind,
        attempts: attempt,
      };
    } catch (err) {
      lastError = err;
      if (err?.nonRetryable) {
        break;
      }
      if (attempt < attempts && retryDelayMs > 0) {
        await sleepImpl(retryDelayMs);
      }
    }
  }
  throw new Error(
    `Smoke check failed after ${completedAttempts} attempt(s): ${describeError(lastError)}`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    const result = await verifyDeployment({
      ...opts,
      vercelBypassSecret: process.env.VERCEL_AUTOMATION_BYPASS_SECRET ?? null,
    });
    const commitLabel = result.commit ?? (result.edgeGated ? 'edge-gated' : 'null');
    console.log(
      `Smoke check passed (${result.url}): home=${result.home}, commit=${commitLabel}, mode=${result.mode}, attempts=${result.attempts}`,
    );
  } catch (err) {
    console.error('Deployment smoke check failed:', describeError(err));
    process.exitCode = 1;
  }
}
