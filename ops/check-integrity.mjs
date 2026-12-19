#!/usr/bin/env node
// Read-only runner for live clinical gate integrity assertions.
// Runs ops/assert_published_integrity.sql and ops/assert_release_dispositions.sql
// inside READ ONLY transactions via pg. Exits non-zero if either query returns
// any row. Logs and writes only row counts and item/release IDs.

import pg from 'pg';
import {appendFile, readFile} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const OPS_DIR = dirname(fileURLToPath(import.meta.url));
export const ASSERTION_FILES = [
  'assert_published_integrity.sql',
  'assert_release_dispositions.sql',
];

function isLoopbackHost(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

export function integrityUrl(raw) {
  if (!raw || typeof raw !== 'string') {
    throw new Error('Integrity database connection is not configured (set INTEGRITY_DATABASE_URL).');
  }
  let uri;
  try {
    uri = new URL(raw.trim());
  } catch {
    throw new Error('INTEGRITY_DATABASE_URL is not a valid PostgreSQL connection URL.');
  }
  if (!['postgres:', 'postgresql:'].includes(uri.protocol) || !uri.username) {
    throw new Error('Require a PostgreSQL connection URL with a username.');
  }
  if (!isLoopbackHost(uri.hostname) && uri.searchParams.get('sslmode') !== 'verify-full') {
    throw new Error('Require sslmode=verify-full outside loopback.');
  }
  return uri.href;
}

export function parseArgs(argv) {
  const opts = {db: null};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--db') {
      const value = argv[++i];
      if (!value || value.startsWith('--')) {
        throw new Error('--db requires a PostgreSQL connection URL.');
      }
      opts.db = value;
    } else {
      throw new Error(`Unknown argument: ${arg}\nUsage: node ops/check-integrity.mjs [--db <postgres-url>]`);
    }
  }
  return opts;
}

function uniqueSortedIds(rows, field) {
  const seen = new Set();
  for (const row of rows) {
    const value = row?.[field];
    if (value !== null && value !== undefined && String(value).length > 0) {
      seen.add(String(value));
    }
  }
  return [...seen].sort();
}

export async function runReadOnlyQuery(client, sql) {
  await client.query('BEGIN TRANSACTION READ ONLY');
  try {
    const result = await client.query(sql);
    await client.query('COMMIT');
    return result.rows ?? [];
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  }
}

export async function runIntegrityChecks(client, {opsDir = OPS_DIR} = {}) {
  const checks = [];
  let totalViolations = 0;
  for (const file of ASSERTION_FILES) {
    const sql = await readFile(join(opsDir, file), 'utf8');
    const rows = await runReadOnlyQuery(client, sql);
    const rowCount = rows.length;
    totalViolations += rowCount;
    checks.push({
      file,
      ok: rowCount === 0,
      rowCount,
      releaseIds: uniqueSortedIds(rows, 'release_id'),
      itemIds: uniqueSortedIds(rows, 'item_id'),
    });
  }
  return {
    ok: totalViolations === 0,
    totalViolations,
    checks,
  };
}

function formatIdList(ids, maxIds) {
  if (ids.length === 0) return 'none';
  if (ids.length <= maxIds) return ids.map(id => `\`${id}\``).join(', ');
  const shown = ids.slice(0, maxIds).map(id => `\`${id}\``).join(', ');
  return `${shown} (+${ids.length - maxIds} more)`;
}

export function formatSummary(result, {maxIds = 50} = {}) {
  const lines = ['## Published Integrity Check', ''];
  if (!result.ok) {
    lines.push(
      `> **STOP-THE-LINE ALERT:** Live clinical gate integrity check failed with ${result.totalViolations} violating row(s).`,
      '',
    );
  } else {
    lines.push('All read-only clinical gate integrity assertions returned 0 rows.', '');
  }
  lines.push('| Assertion | Status | Rows | Release IDs | Item IDs |');
  lines.push('|---|---|---:|---|---|');
  for (const check of result.checks) {
    const status = check.ok ? 'PASS' : 'FAIL';
    lines.push(
      `| \`ops/${check.file}\` | ${status} | ${check.rowCount} | ${formatIdList(check.releaseIds, maxIds)} | ${formatIdList(check.itemIds, maxIds)} |`,
    );
  }
  return lines.join('\n');
}

export async function writeStepSummary(markdown, summaryPath = process.env.GITHUB_STEP_SUMMARY) {
  if (!summaryPath) return false;
  await appendFile(summaryPath, `${markdown}\n`, 'utf8');
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let client;
  try {
    const opts = parseArgs(process.argv.slice(2));
    const connectionString = integrityUrl(opts.db ?? process.env.INTEGRITY_DATABASE_URL);
    client = new pg.Client({connectionString});
    await client.connect();
    const result = await runIntegrityChecks(client);
    const summary = formatSummary(result);
    await writeStepSummary(summary);
    for (const check of result.checks) {
      const prefix = check.ok ? 'PASS' : 'FAIL';
      const ids = check.ok
        ? ''
        : ` release_ids=[${check.releaseIds.slice(0, 50).join(',')}] item_ids=[${check.itemIds.slice(0, 50).join(',')}]`;
      const line = `${prefix} ops/${check.file}: ${check.rowCount} row(s)${ids}`;
      if (check.ok) console.log(line);
      else console.error(line);
    }
    if (!result.ok) {
      console.error(
        `STOP-THE-LINE ALERT: ${result.totalViolations} integrity violation row(s) detected.`,
      );
      process.exitCode = 1;
    }
  } catch (err) {
    console.error('Integrity check failed:', err?.message ?? 'unexpected error');
    process.exitCode = 1;
  } finally {
    if (client) await client.end().catch(() => {});
  }
}
