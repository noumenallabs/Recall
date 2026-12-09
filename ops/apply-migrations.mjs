// Applies postgres/bootstrap-roles.sql, then each migration not yet recorded in
// recall_ops.applied_migration, in filename order. Run as the database owner:
//   node --env-file-if-exists=.env.local ops/apply-migrations.mjs
// Reads STAGING_OWNER_DATABASE_URL. Each migration file manages its own transaction.
import pg from 'pg';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ownerUrl } from './staging-owner.mjs';

const dir = new URL('../postgres/', import.meta.url).pathname;
const client = new pg.Client({ connectionString: ownerUrl(process.env.STAGING_OWNER_DATABASE_URL) });
await client.connect();
try {
  await client.query(await readFile(join(dir, 'bootstrap-roles.sql'), 'utf8'));
  await client.query(`create schema if not exists recall_ops; revoke all on schema recall_ops from public;
    create table if not exists recall_ops.applied_migration(filename text primary key, applied_at timestamptz not null default now())`);
  const done = new Set((await client.query('select filename from recall_ops.applied_migration')).rows.map(r => r.filename));
  const files = (await readdir(join(dir, 'migrations'))).filter(f => f.endsWith('.sql')).sort();
  let applied = 0;
  for (const f of files) {
    if (done.has(f)) continue;
    await client.query(await readFile(join(dir, 'migrations', f), 'utf8'));
    await client.query('insert into recall_ops.applied_migration(filename) values ($1)', [f]);
    console.log('applied', f); applied++;
  }
  console.log(`${applied} applied, ${files.length - applied} already applied`);
} finally { await client.end(); }
