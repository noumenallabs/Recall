import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  buildMockTrendPoints,
  computeStandingDelta,
  displayPercentile,
  formatOrdinalPercentile,
  formatRankBand,
  hasLiveCohort,
} from '../lib/mock-standing.ts';

test('mock standing formatting and trend helpers', () => {
  assert.equal(formatOrdinalPercentile(89.4), '89.4th');
  assert.equal(formatOrdinalPercentile(88), '88th');
  assert.equal(formatOrdinalPercentile(91), '91st');
  assert.equal(formatOrdinalPercentile(82), '82nd');
  assert.equal(formatOrdinalPercentile(73), '73rd');
  assert.equal(formatOrdinalPercentile(11), '11th');
  assert.equal(formatOrdinalPercentile(12), '12th');
  assert.equal(formatOrdinalPercentile(13), '13th');

  assert.equal(formatRankBand(16500, 21000), 'Est. rank 16,500 – 21,000');
  // Never collapses to a single integer
  assert.equal(formatRankBand(100, 100), 'Est. rank 100 – 101');

  const calibratedOnly = {
    isFullLength: true,
    normalizedPct: 76.1,
    calibratedPercentile: 89.4,
    estimatedRankLow: 16500,
    estimatedRankHigh: 21000,
    calibrationLabel: 'Estimated from NEET-PG 2025 score curve',
    cohortSize: null,
    cohortPercentile: null,
    cohortMedianScore: null,
    cohortTop10Score: null,
  };
  assert.equal(hasLiveCohort(calibratedOnly), false);
  assert.equal(displayPercentile(calibratedOnly), 89.4);

  const withCohort = {
    ...calibratedOnly,
    cohortSize: 64,
    cohortPercentile: 92.3,
    cohortMedianScore: 460,
    cohortTop10Score: 540,
  };
  assert.equal(hasLiveCohort(withCohort), true);
  assert.equal(displayPercentile(withCohort), 92.3);

  const partial = {
    isFullLength: false,
    normalizedPct: 70,
    calibratedPercentile: null,
    estimatedRankLow: null,
    estimatedRankHigh: null,
    calibrationLabel: null,
    cohortSize: null,
    cohortPercentile: null,
    cohortMedianScore: null,
    cohortTop10Score: null,
  };
  assert.equal(displayPercentile(partial), null);

  const rows = [
    {
      sessionId: 'b',
      profileId: 'neet-pg',
      startedAt: '2026-12-10T06:00:00Z',
      submittedAt: '2026-12-10T09:00:00Z',
      score: 548,
      maxScore: 720,
      correct: 146,
      wrong: 36,
      skipped: 18,
      totalItems: 180,
      standing: calibratedOnly,
    },
    {
      sessionId: 'a',
      profileId: 'neet-pg',
      startedAt: '2026-12-01T06:00:00Z',
      submittedAt: '2026-12-01T09:00:00Z',
      score: 514,
      maxScore: 720,
      correct: 138,
      wrong: 38,
      skipped: 4,
      totalItems: 180,
      standing: {...calibratedOnly, calibratedPercentile: 87.1},
    },
  ];
  const points = buildMockTrendPoints(rows, 5);
  assert.deepEqual(points.map((p) => p.sessionId), ['a', 'b']);
  const delta = computeStandingDelta(points[1], points[0]);
  assert.deepEqual(delta, {label: '+34 vs previous', positive: true, neutral: false});
});

test('SQL calibrated rank standing, partial-length guard, and 50-submission live cohort', async (t) => {
  const db = new PGlite();
  t.after(async () => {
    await db.close();
  });

  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  for (const file of (await readdir('postgres/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }

  const as = (who, role, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: who})]);
      return tx.query(sql, args);
    });
  const call = async (who, expr, args = [], role = 'recall_web') => (await as(who, role, `select ${expr} as r`, args)).rows[0].r;
  const newId = async (role) => {
    const id = crypto.randomUUID();
    await db.query('insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())', [id, role]);
    return id;
  };

  const agent = await newId('agent_service');
  const rev1 = await newId('reviewer');
  const rev2 = await newId('reviewer');
  const lead = await newId('lead_reviewer');
  const student = await newId('student');

  // Seed 2 concepts and 1 question version to reuse in mock sessions.
  const concepts = [{conceptId: 'MED-rk-1', subject: 'Medicine', title: 'Rank Concept 1', aliases: []}];
  const entries = [
    {
      kind: 'question',
      tier: 'C',
      body: {
        itemId: 'MED-rk-1-q1',
        conceptId: 'MED-rk-1',
        title: 'Rank Q1',
        stem: 'A 45-year-old patient presents with chest pain. Most likely diagnosis?',
        options: [0, 1, 2, 3].map((i) => ({text: `Option ${i}`, rationale: `Rationale ${i}`})),
        answerIndex: 1,
        anchors: [],
      },
    },
  ];
  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify(concepts)]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['rk-fixture', JSON.stringify(entries)]);
  const entry = (await db.query('select item_id, version_id from gate.draft_packet_entries limit 1')).rows[0];
  for (const r of [rev1, rev2]) {
    await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 12)', [entry.version_id, 'approve', 'OK']);
  }
  await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [entry.version_id, 'Rights ok']);
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [[entry.version_id]]);

  // 1. Calibration table is read-only / not directly accessible to recall_web.
  await assert.rejects(
    as(student, 'recall_web', 'select count(*) from traps.mock_rank_calibration'),
    {code: '42501'},
  );

  // Helper to insert a mock session of arbitrary length and grade it via traps.submit_mock.
  async function createAndSubmitMock(who, profileId, itemCount, rightCount, wrongCount) {
    const itemIds = Array.from({length: itemCount}, () => entry.item_id);
    const versionIds = Array.from({length: itemCount}, () => entry.version_id);
    const {rows} = await db.query(
      `insert into traps.mock_sessions (student_id, profile_id, started_at, deadline_at, item_ids, version_ids, sections)
       values ($1, $2, clock_timestamp() - interval '1 hour', clock_timestamp() + interval '2 hours', $3::uuid[], $4::uuid[], '[]'::jsonb)
       returning id`,
      [who, profileId, itemIds, versionIds],
    );
    const sid = rows[0].id;
    for (let i = 0; i < rightCount; i++) {
      await db.query(
        `insert into traps.mock_answers (session_id, item_index, item_id, version_id, selected_indices, confidence, visited)
         values ($1, $2, $3, $4, array[1], 'sure', true)`,
        [sid, i, entry.item_id, entry.version_id],
      );
    }
    for (let i = rightCount; i < rightCount + wrongCount; i++) {
      await db.query(
        `insert into traps.mock_answers (session_id, item_index, item_id, version_id, selected_indices, confidence, visited)
         values ($1, $2, $3, $4, array[0], 'unsure', true)`,
        [sid, i, entry.item_id, entry.version_id],
      );
    }
    return call(who, 'traps.submit_mock($1::uuid)', [sid]);
  }

  // 2. Partial-length mock (< 90 for neet-pg) omits national rank-band estimates.
  const partialRes = await createAndSubmitMock(student, 'neet-pg', 20, 15, 3);
  assert.ok(partialRes.standing);
  assert.equal(partialRes.standing.isFullLength, false);
  assert.equal(partialRes.standing.calibratedPercentile, null);
  assert.equal(partialRes.standing.estimatedRankLow, null);
  assert.equal(partialRes.standing.estimatedRankHigh, null);
  assert.equal(partialRes.standing.calibrationLabel, null);
  assert.equal(partialRes.standing.cohortSize, null);

  // 3. Full-length NEET-PG mock (cohort size = 1) returns calibrated percentile & rank band immediately.
  // 145 right, 32 wrong, 3 skipped out of 180 -> 580 - 32 = 548 / 720 (76.1%)
  const fullNeet = await createAndSubmitMock(student, 'neet-pg', 180, 145, 32);
  assert.ok(fullNeet.standing);
  assert.equal(fullNeet.standing.isFullLength, true);
  assert.equal(fullNeet.standing.normalizedPct, 76.1);
  assert.ok(fullNeet.standing.calibratedPercentile >= 88 && fullNeet.standing.calibratedPercentile <= 91);
  assert.ok(fullNeet.standing.estimatedRankLow >= 1 && fullNeet.standing.estimatedRankHigh > fullNeet.standing.estimatedRankLow);
  assert.equal(fullNeet.standing.calibrationLabel, 'Estimated from NEET-PG 2025 score curve');
  assert.equal(fullNeet.standing.cohortSize, null);
  assert.equal(fullNeet.standing.cohortPercentile, null);

  // 4. Full-length INI-CET mock (cohort size = 1) returns INI-CET calibrated standing.
  const fullIni = await createAndSubmitMock(student, 'ini-cet', 200, 150, 30);
  assert.ok(fullIni.standing);
  assert.equal(fullIni.standing.isFullLength, true);
  assert.equal(fullIni.standing.calibrationLabel, 'Estimated from INI-CET 2025 score curve');
  assert.ok(fullIni.standing.calibratedPercentile > 80);
  assert.ok(fullIni.standing.estimatedRankHigh > fullIni.standing.estimatedRankLow);

  // 5. Seed 48 more full-length NEET-PG submissions within 90 days (plus fullNeet = 49) + 5 old (>90d) submissions.
  // Total eligible in 90d = 49 before our next submission -> our next submission makes N = 50 and unlocks live cohort!
  const itemIds180 = Array.from({length: 180}, () => entry.item_id);
  const versionIds180 = Array.from({length: 180}, () => entry.version_id);
  const peer = await newId('student');
  for (let i = 0; i < 48; i++) {
    const score = 300 + i * 5; // 300 .. 535
    await db.query(
      `insert into traps.mock_sessions (student_id, profile_id, started_at, deadline_at, submitted_at, item_ids, version_ids, sections, result)
       values ($1, 'neet-pg', clock_timestamp() - interval '10 days', clock_timestamp() - interval '9 days',
               clock_timestamp() - interval '9 days', $2::uuid[], $3::uuid[], '[]'::jsonb,
               jsonb_build_object('score', $4::numeric, 'maxScore', 720, 'totalItems', 180))`,
      [peer, itemIds180, versionIds180, score],
    );
  }
  // Old submissions (> 90 days) should not inflate cohort size.
  for (let i = 0; i < 5; i++) {
    await db.query(
      `insert into traps.mock_sessions (student_id, profile_id, started_at, deadline_at, submitted_at, item_ids, version_ids, sections, result)
       values ($1, 'neet-pg', clock_timestamp() - interval '120 days', clock_timestamp() - interval '119 days',
               clock_timestamp() - interval '119 days', $2::uuid[], $3::uuid[], '[]'::jsonb,
               jsonb_build_object('score', 600, 'maxScore', 720, 'totalItems', 180))`,
      [peer, itemIds180, versionIds180],
    );
  }

  // Submitting the 50th eligible full-length NEET-PG mock unlocks live cohort stats.
  // 150 right, 20 wrong -> 600 - 20 = 580 / 720 (highest in cohort!)
  const cohortRes = await createAndSubmitMock(student, 'neet-pg', 180, 150, 20);
  assert.equal(cohortRes.standing.isFullLength, true);
  assert.equal(cohortRes.standing.cohortSize, 50);
  assert.ok(cohortRes.standing.cohortPercentile >= 99);
  assert.ok(typeof cohortRes.standing.cohortMedianScore === 'number');
  assert.ok(typeof cohortRes.standing.cohortTop10Score === 'number');
  assert.ok(cohortRes.standing.cohortTop10Score > cohortRes.standing.cohortMedianScore);
  // No PII in standing JSON
  const standingKeys = Object.keys(cohortRes.standing).sort();
  assert.deepEqual(standingKeys, [
    'calibratedPercentile',
    'calibrationLabel',
    'cohortMedianScore',
    'cohortPercentile',
    'cohortSize',
    'cohortTop10Score',
    'estimatedRankHigh',
    'estimatedRankLow',
    'isFullLength',
    'normalizedPct',
  ]);

  // 6. traps.recent_mocks(12) returns stored standing metadata.
  const recent = await call(student, 'traps.recent_mocks($1)', [12]);
  assert.equal(recent.length, 4);
  assert.equal(recent[0].sessionId, cohortRes.sessionId);
  assert.equal(recent[0].standing.cohortSize, 50);
  assert.equal(recent[3].sessionId, partialRes.sessionId);
  assert.equal(recent[3].standing.isFullLength, false);
});
