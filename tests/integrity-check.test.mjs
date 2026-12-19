import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {mkdtemp, readdir, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  formatSummary,
  integrityUrl,
  runIntegrityChecks,
  runReadOnlyQuery,
  writeStepSummary,
} from '../ops/check-integrity.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DISPOSITIONS_MIGRATION = '202612120400_release_dispositions.sql';
const readSql = rel => readFile(path.join(root, rel), 'utf8');

const SECRET_STEM = 'SENSITIVE_QUESTION_STEM_MUST_NOT_APPEAR_IN_SUMMARY';
const SECRET_RATIONALE = 'SENSITIVE_RATIONALE_TEXT_MUST_NOT_APPEAR_IN_SUMMARY';

const questionEntry = (itemId, conceptId, flags = []) => ({
  kind: 'question',
  tier: 'C',
  body: {
    itemId,
    conceptId,
    title: `Fixture ${itemId}`,
    stem: SECRET_STEM,
    options: [
      {text: 'Option A', rationale: SECRET_RATIONALE},
      {text: 'Option B', rationale: 'Fixture B'},
    ],
    answerIndex: 0,
    flags,
    anchors: [],
  },
});

async function setupMembers(db) {
  const as = (who, role, sql, params = []) =>
    db.transaction(async tx => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: who})]);
      return tx.query(sql, params);
    });
  const member = async role => {
    const id = crypto.randomUUID();
    await db.query('insert into recall_auth."user" (id, name, email) values ($1, $2, $3)', [
      id,
      role,
      `${id}@example.test`,
    ]);
    await db.query(
      'insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())',
      [id, role],
    );
    return id;
  };
  const agent = await member('agent_service');
  const rev1 = await member('reviewer');
  const rev2 = await member('reviewer');
  const lead = await member('lead_reviewer');
  return {as, agent, rev1, rev2, lead};
}

test('integrityUrl enforces PostgreSQL URL and sslmode=verify-full outside loopback', () => {
  assert.throws(() => integrityUrl(''), /INTEGRITY_DATABASE_URL/);
  assert.throws(() => integrityUrl('https://example.com'), /PostgreSQL/);
  assert.throws(() => integrityUrl('postgres://db.example.com/recall?sslmode=verify-full'), /username/);
  assert.throws(() => integrityUrl('postgres://reader:pw@db.example.com/recall'), /sslmode=verify-full/);
  assert.ok(integrityUrl('postgres://reader:pw@db.example.com/recall?sslmode=verify-full').startsWith('postgres://'));
  assert.ok(integrityUrl('postgres://reader:pw@127.0.0.1:5432/recall').startsWith('postgres://'));
});

test('runReadOnlyQuery enforces READ ONLY transactions', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec('create table t (id int)');
  const rows = await runReadOnlyQuery(db, 'select count(*)::int as n from t');
  assert.equal(rows[0].n, 0);
  await assert.rejects(
    runReadOnlyQuery(db, 'insert into t values (1)'),
    {code: '25006'},
  );
});

test('integrity runner passes on a clean release and fails on published integrity drift', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(await readSql('postgres/bootstrap-roles.sql'));
  const files = (await readdir(path.join(root, 'postgres/migrations'))).filter(f => f.endsWith('.sql')).sort();
  for (const f of files) await db.exec(await readSql(`postgres/migrations/${f}`));

  const {as, agent, rev1, rev2, lead} = await setupMembers(db);
  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [
    JSON.stringify([{conceptId: 'MED-int-clean', title: 'Clean concept', subject: 'Medicine', aliases: []}]),
  ]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', [
    'integrity-clean-packet',
    JSON.stringify([questionEntry('INT-1', 'MED-int-clean')]),
  ]);
  const {rows: versionRows} = await db.query(
    'select item_id, version_id from gate.draft_packet_entries where packet_key = $1',
    ['integrity-clean-packet'],
  );
  const {item_id: itemId, version_id: versionId} = versionRows[0];

  for (const doc of [rev1, rev2]) {
    await as(doc, 'recall_web', "select study_api.submit_review($1, 'approve', 'Fixture ok', array[true,true,true], 20)", [
      versionId,
    ]);
  }
  await as(lead, 'recall_lead', "select study_api.attest_rights($1, 'Fixture rights evidence')", [versionId]);
  const releaseId = (await as(lead, 'recall_lead', 'select study_api.release($1::uuid[]) as r', [[versionId]])).rows[0].r;

  const clean = await runIntegrityChecks(db);
  assert.equal(clean.ok, true);
  assert.equal(clean.totalViolations, 0);
  assert.deepEqual(
    clean.checks.map(c => ({file: c.file, ok: c.ok, rowCount: c.rowCount})),
    [
      {file: 'assert_published_integrity.sql', ok: true, rowCount: 0},
      {file: 'assert_release_dispositions.sql', ok: true, rowCount: 0},
    ],
  );
  const cleanSummary = formatSummary(clean);
  assert.match(cleanSummary, /returned 0 rows/);

  // Simulate post-release clinical gate drift by disabling one approving reviewer.
  await db.query('update recall_auth."user" set "disabledAt" = now() where id = $1', [rev1]);

  const drifted = await runIntegrityChecks(db);
  assert.equal(drifted.ok, false);
  assert.equal(drifted.totalViolations, 1);
  assert.equal(drifted.checks[0].file, 'assert_published_integrity.sql');
  assert.equal(drifted.checks[0].ok, false);
  assert.equal(drifted.checks[0].rowCount, 1);
  assert.deepEqual(drifted.checks[0].releaseIds, [releaseId]);
  assert.deepEqual(drifted.checks[0].itemIds, [itemId]);
  assert.equal(drifted.checks[1].ok, true);

  const driftSummary = formatSummary(drifted);
  assert.match(driftSummary, /STOP-THE-LINE ALERT/);
  assert.ok(driftSummary.includes(releaseId));
  assert.ok(driftSummary.includes(itemId));
  assert.ok(!driftSummary.includes(SECRET_STEM), 'summary must never include question stem');
  assert.ok(!driftSummary.includes(SECRET_RATIONALE), 'summary must never include rationale text');

  const tmpDir = await mkdtemp(path.join(tmpdir(), 'recall-integrity-'));
  t.after(() => rm(tmpDir, {recursive: true, force: true}));
  const summaryPath = path.join(tmpDir, 'summary.md');
  assert.equal(await writeStepSummary(driftSummary, summaryPath), true);
  const written = await readFile(summaryPath, 'utf8');
  assert.ok(written.includes('STOP-THE-LINE ALERT'));
  assert.ok(written.includes(itemId));
});

test('integrity runner fails when active release has an unresolved release blocker', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(await readSql('postgres/bootstrap-roles.sql'));
  const files = (await readdir(path.join(root, 'postgres/migrations'))).filter(f => f.endsWith('.sql')).sort();
  for (const f of files) {
    if (f < DISPOSITIONS_MIGRATION) await db.exec(await readSql(`postgres/migrations/${f}`));
  }

  const {as, agent, rev1, rev2, lead} = await setupMembers(db);
  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [
    JSON.stringify([{conceptId: 'MED-int-blocker', title: 'Blocker concept', subject: 'Medicine', aliases: []}]),
  ]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', [
    'integrity-blocker-packet',
    JSON.stringify([questionEntry('BLK-1', 'MED-int-blocker', ['image_ref'])]),
  ]);
  const {rows: versionRows} = await db.query(
    'select item_id, version_id from gate.draft_packet_entries where packet_key = $1',
    ['integrity-blocker-packet'],
  );
  const {item_id: itemId, version_id: versionId} = versionRows[0];

  for (const doc of [rev1, rev2]) {
    await as(doc, 'recall_web', "select study_api.submit_review($1, 'approve', 'Fixture ok', array[true,true,true], 20)", [
      versionId,
    ]);
  }
  await as(lead, 'recall_lead', "select study_api.attest_rights($1, 'Fixture rights evidence')", [versionId]);
  const releaseId = (await as(lead, 'recall_lead', 'select study_api.release($1::uuid[]) as r', [[versionId]])).rows[0].r;

  // Apply the release_dispositions migration and subsequent migrations, leaving the legacy flagged item active.
  for (const f of files) {
    if (f >= DISPOSITIONS_MIGRATION) await db.exec(await readSql(`postgres/migrations/${f}`));
  }

  const blocked = await runIntegrityChecks(db);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.checks[0].ok, true);
  assert.equal(blocked.checks[1].file, 'assert_release_dispositions.sql');
  assert.equal(blocked.checks[1].ok, false);
  assert.equal(blocked.checks[1].rowCount, 1);
  assert.deepEqual(blocked.checks[1].releaseIds, [releaseId]);
  assert.deepEqual(blocked.checks[1].itemIds, [itemId]);
});
