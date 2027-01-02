import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {buildMockTrajectory} from '../lib/trends.ts';

const WRONG_STATE = {code: '55000'};

const CONCEPTS = [
  ...Array.from({length: 4}, (_, i) => ({conceptId: `MED-srd-${i + 1}`, subject: 'Medicine', title: `Medicine SRD ${i + 1}`, aliases: []})),
  ...Array.from({length: 4}, (_, i) => ({conceptId: `SUR-srd-${i + 1}`, subject: 'Surgery', title: `Surgery SRD ${i + 1}`, aliases: []})),
  ...Array.from({length: 4}, (_, i) => ({conceptId: `PHR-srd-${i + 1}`, subject: 'Pharmacology', title: `Pharmacology SRD ${i + 1}`, aliases: []})),
];

const mkQ = (itemId, conceptId) => ({
  kind: 'question',
  tier: 'C',
  body: {
    itemId,
    conceptId,
    title: `Q ${itemId}`,
    stem: `Clinical vignette for ${itemId}. Which management step is indicated?`,
    options: [0, 1, 2, 3].map((i) => ({text: `Option ${i} (${itemId})`, rationale: `Secret rationale ${i}`})),
    answerIndex: 1,
    anchors: [],
  },
});

const ENTRIES = [
  ...CONCEPTS.map((c) => ({
    kind: 'note',
    tier: 'C',
    body: {itemId: `N-${c.conceptId}`, conceptId: c.conceptId, title: c.title, core: 'Core.', trap: 'Trap.', anchors: []},
  })),
  // 24 questions so NEET-PG gets 5 sections and INI-CET gets 4 sections.
  ...CONCEPTS.flatMap((c) => [1, 2].map((n) => mkQ(`${c.conceptId}-q${n}`, c.conceptId))),
];

test('ServerMockFlow and SetBuilder wire Suspend, paused summary card, and confirmed Discard actions', () => {
  const serverMock = readFileSync(new URL('../components/student/ServerMockFlow.tsx', import.meta.url), 'utf8');
  const mockRunner = readFileSync(new URL('../components/student/MockExamRunner.tsx', import.meta.url), 'utf8');
  const setBuilder = readFileSync(new URL('../components/student/SetBuilder.tsx', import.meta.url), 'utf8');
  const traps = readFileSync(new URL('../lib/traps.ts', import.meta.url), 'utf8');
  const actions = readFileSync(new URL('../app/student-actions.ts', import.meta.url), 'utf8');

  // RPC wrappers & server actions exist.
  assert.match(traps, /export const pauseMock=/);
  assert.match(traps, /export const resumeMock=/);
  assert.match(traps, /export const discardMock=/);
  assert.match(actions, /export async function pauseMockAction/);
  assert.match(actions, /export async function resumeMockAction/);
  assert.match(actions, /export async function discardMockAction/);

  // MockExamRunner exposes Suspend in mp-mock-bar and confirmed Discard in rail; ServerMockFlow renders paused summary card.
  assert.match(mockRunner, /className="mp-suspend-btn"/);
  assert.match(mockRunner, /<span>Suspend<\/span>/);
  assert.match(mockRunner, /act\.pauseMockAction\(activeSession\.sessionId\)/);
  assert.match(serverMock, /act\.resumeMockAction\(session\.sessionId\)/);
  assert.match(serverMock, /act\.discardMockAction\(targetSession\.sessionId\)/);
  assert.match(mockRunner, /act\.discardMockAction\(targetSession\.sessionId\)/);
  assert.match(serverMock, /aria-label="Paused session"/);
  assert.match(serverMock, /Resume session/);
  assert.match(serverMock, /Discard session/);
  assert.match(mockRunner, /Discard mock/);
  assert.match(serverMock, /Yes, discard session/);
  assert.match(mockRunner, /Yes, discard session/);

  // SetBuilder conflict alert exposes confirmed Discard session alongside Resume active mock.
  assert.match(setBuilder, /rd-builder-conflict__actions/);
  assert.match(setBuilder, /Resume active mock/);
  assert.match(setBuilder, /Discard session/);
  assert.match(setBuilder, /realActions\.discardMockAction\(null\)/);
  assert.match(setBuilder, /Yes, discard session/);
});

test('Home paused mock banner, conflict error copy, and ServerMockFlow conflict recovery wiring', () => {
  const traps = readFileSync(new URL('../lib/traps.ts', import.meta.url), 'utf8');
  const homePage = readFileSync(new URL('../app/page.tsx', import.meta.url), 'utf8');
  const today = readFileSync(new URL('../components/student/Today.tsx', import.meta.url), 'utf8');
  const actions = readFileSync(new URL('../app/student-actions.ts', import.meta.url), 'utf8');
  const serverMock = readFileSync(new URL('../components/student/ServerMockFlow.tsx', import.meta.url), 'utf8');

  // HomeBundle preserves mockState ('running' | 'paused' | null) alongside mockActive.
  assert.match(traps, /export type ActiveMockState='running'\|'paused'\|null;/);
  assert.match(traps, /mockState:ActiveMockState;/);
  assert.match(traps, /const MOCK_ACTIVE_SQL="select case when m is null then null when m->>'pausedAt' is not null then 'paused' else 'running' end as r from \(select traps\.active_mock\(\) as m\) s";/);
  assert.match(homePage, /mockState=\{bundle\?\.mockState \?\? null\}/);

  // Today distinguishes paused vs running mocks and falls back to 'running' when only mockActive is true.
  assert.match(today, /mockState\?:\s*ActiveMockState;/);
  assert.match(today, /const activeMockState: ActiveMockState = mockState \?\? \(mockActive \? 'running' : null\);/);
  const pausedBranch = today.match(/activeMockState === 'paused' \? \(([\s\S]*?)\) : activeMockState === 'running' \? \(([\s\S]*?)\) : null/);
  assert.ok(pausedBranch, 'Today must branch on paused vs running activeMockState');
  assert.match(pausedBranch[1], /You have a paused timed test\. Your timer is frozen\./);
  assert.match(pausedBranch[1], /Resume or discard/);
  assert.doesNotMatch(pausedBranch[1], /Its clock is still running\./);
  assert.match(pausedBranch[2], /You have a timed test in progress\. Its clock is still running\./);
  assert.match(pausedBranch[2], /Resume test/);

  // Conflict error message mentions paused sessions and Resume, submit, or discard.
  assert.match(
    actions,
    /'active mock in progress':'You already have an active or paused timed mock\. Resume, submit, or discard it before starting a new one\.'/,
  );

  // ServerMockFlow tracks activeMockConflict and renders .rd-builder-conflict recovery controls.
  assert.match(serverMock, /const \[activeMockConflict, setActiveMockConflict\] = useState\(false\);/);
  assert.match(serverMock, /'activeMockConflict' in r && Boolean\(r\.activeMockConflict\)/);
  assert.match(serverMock, /className="rd-builder-conflict"/);
  assert.match(serverMock, /className="rd-builder-conflict__actions"/);
  assert.match(serverMock, /Resume active mock/);
  assert.match(serverMock, /act\.discardMockAction\(null\)/);
});

test('mock suspend, resume, expiry-before-pause, discard, and multi-section deadlines (PGlite)', async (t) => {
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
  const call = async (who, expr, args = [], role = 'recall_web') =>
    (await as(who, role, `select ${expr} as r`, args)).rows[0].r;
  const newId = async (role) => {
    const id = crypto.randomUUID();
    await db.query('insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())', [id, role]);
    return id;
  };

  const agent = await newId('agent_service');
  const rev1 = await newId('reviewer');
  const rev2 = await newId('reviewer');
  const lead = await newId('lead_reviewer');

  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify(CONCEPTS)]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['srd-fixture', JSON.stringify(ENTRIES)]);
  const versions = (await db.query('select version_id from gate.draft_packet_entries')).rows.map((r) => r.version_id);
  for (const v of versions) {
    await as(rev1, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Reviewed']);
    await as(rev2, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Reviewed']);
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [versions]);

  await t.test('custom block pause freezes timer past wall-clock deadline, blocks edits, hides keys, and resumes at lastVisitedIndex', async () => {
    const student = await newId('student');
    const started = await call(student, 'traps.start_mock($1, $2::jsonb)', [
      'neet-pg',
      JSON.stringify({subjects: ['Medicine'], sources: ['all'], difficulty: 'any', count: 6, durationMinutes: 20}),
    ]);
    assert.equal(started.pausedAt, null);
    assert.equal(started.pausedRemainingMs, null);

    // Answer Q0 and visit Q2 so lastVisitedIndex = 2.
    await call(student, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [
      started.sessionId,
      JSON.stringify([
        {itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: false, visited: true, elapsedMs: 12000},
      ]),
    ]);
    await call(student, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [
      started.sessionId,
      JSON.stringify([
        {itemIndex: 2, selectedIndices: [0], confidence: 'unsure', marked: true, visited: true, elapsedMs: 8000},
      ]),
    ]);

    const paused = await call(student, 'traps.pause_mock($1::uuid)', [started.sessionId]);
    assert.ok(paused.pausedAt, 'pausedAt must be recorded on server');
    assert.ok(paused.pausedRemainingMs > 19 * 60 * 1000 && paused.pausedRemainingMs <= 20 * 60 * 1000,
      `expected ~20m remaining, got ${paused.pausedRemainingMs}`);
    assert.equal(paused.lastVisitedIndex, 2);

    // Answer keys and rationales must never leak while paused.
    const serialized = JSON.stringify(paused);
    assert.doesNotMatch(serialized, /Secret rationale/);
    assert.doesNotMatch(serialized, /answerIndex/);
    assert.doesNotMatch(serialized, /answerIndices/);

    // Simulate wall-clock passing far beyond the original deadline while paused.
    await db.query(
      `update traps.mock_sessions
       set deadline_at = clock_timestamp() - interval '2 hours',
           sections = jsonb_set(sections, '{0,deadlineAt}', to_jsonb(clock_timestamp() - interval '2 hours'))
       where id = $1`,
      [started.sessionId],
    );

    // Reloading via active_mock must NOT expire or auto-submit a paused session.
    const reloaded = await call(student, 'traps.active_mock()');
    assert.ok(reloaded, 'paused session must remain active');
    assert.equal(reloaded.sessionId, started.sessionId);
    assert.equal(reloaded.pausedRemainingMs, paused.pausedRemainingMs);
    assert.equal(reloaded.lastVisitedIndex, 2);

    // Mutations while paused are rejected.
    await assert.rejects(
      call(student, 'traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)', [
        started.sessionId, 1, [2], 'guess', false, true,
      ]),
      (err) => err?.code === '55000' && /mock is paused/.test(err.message),
    );
    await assert.rejects(
      call(student, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [
        started.sessionId,
        JSON.stringify([{itemIndex: 1, selectedIndices: [2], confidence: 'guess', marked: false, visited: true}]),
      ]),
      (err) => err?.code === '55000' && /mock is paused/.test(err.message),
    );

    // Resume recomputes deadlines from clock_timestamp() + pausedRemainingMs and restores lastVisitedIndex.
    const resumed = await call(student, 'traps.resume_mock($1::uuid)', [started.sessionId]);
    assert.equal(resumed.pausedAt, null);
    assert.equal(resumed.pausedRemainingMs, null);
    assert.equal(resumed.lastVisitedIndex, 2);
    const resumedSecRemaining = Date.parse(resumed.sections[0].deadlineAt) - Date.parse(resumed.serverNow);
    const resumedSessionRemaining = Date.parse(resumed.deadlineAt) - Date.parse(resumed.serverNow);
    assert.ok(
      Math.abs(resumedSecRemaining - paused.pausedRemainingMs) < 3000,
      `section deadline should shift by pausedRemainingMs (got ${resumedSecRemaining} vs ${paused.pausedRemainingMs})`,
    );
    assert.ok(
      Math.abs(resumedSessionRemaining - paused.pausedRemainingMs) < 3000,
      `session deadline should shift by pausedRemainingMs (got ${resumedSessionRemaining} vs ${paused.pausedRemainingMs})`,
    );
  });

  await t.test('expiry-before-pause: pause_mock rejects when section or session has already expired', async () => {
    const student = await newId('student');
    const custom = await call(student, 'traps.start_mock($1, $2::jsonb)', [
      'neet-pg',
      JSON.stringify({subjects: ['Surgery'], sources: ['all'], difficulty: 'any', count: 4, durationMinutes: 10}),
    ]);

    // Expire the custom block's deadline on the server.
    await db.query(
      `update traps.mock_sessions
       set deadline_at = clock_timestamp() - interval '5 minutes',
           sections = jsonb_set(sections, '{0,deadlineAt}', to_jsonb(clock_timestamp() - interval '5 minutes'))
       where id = $1`,
      [custom.sessionId],
    );

    await assert.rejects(
      call(student, 'traps.pause_mock($1::uuid)', [custom.sessionId]),
      (err) => err?.code === '55000' && /deadline passed/.test(err.message),
    );

    // Multi-section expiry-before-pause: expire Section 1 of a NEET-PG mock.
    const studentMulti = await newId('student');
    const neet = await call(studentMulti, 'traps.start_mock($1)', ['neet-pg']);
    await db.query(
      `update traps.mock_sessions
       set sections = jsonb_set(sections, '{0,deadlineAt}', to_jsonb(clock_timestamp() - interval '2 minutes'))
       where id = $1`,
      [neet.sessionId],
    );
    await assert.rejects(
      call(studentMulti, 'traps.pause_mock($1::uuid)', [neet.sessionId]),
      (err) => err?.code === '55000' && /section deadline passed/.test(err.message),
    );
  });

  await t.test('multi-section NEET-PG and INI-CET pause & resume preserve remaining section and future section budgets', async () => {
    for (const [profile, expectedSections] of [['neet-pg', 5], ['ini-cet', 4]]) {
      const student = await newId('student');
      const mock = await call(student, 'traps.start_mock($1)', [profile]);
      assert.equal(mock.sections.length, expectedSections);

      // Advance to Section 2 (index 1).
      const sec2 = await call(student, 'traps.advance_mock_section($1::uuid, $2)', [mock.sessionId, 0]);
      assert.equal(sec2.activeSectionIndex, 1);
      assert.equal(sec2.sections[0].locked, true);

      // Pause in Section 2.
      const paused = await call(student, 'traps.pause_mock($1::uuid)', [mock.sessionId]);
      assert.ok(paused.pausedAt);
      assert.equal(paused.activeSectionIndex, 1);

      // Cannot advance sections while paused.
      await assert.rejects(
        call(student, 'traps.advance_mock_section($1::uuid, $2)', [mock.sessionId, 1]),
        (err) => err?.code === '55000' && /mock is paused/.test(err.message),
      );

      // Simulate 3 hours passing while paused.
      await db.query(
        `update traps.mock_sessions
         set deadline_at = clock_timestamp() - interval '3 hours',
             sections = jsonb_set(sections, '{1,deadlineAt}', to_jsonb(clock_timestamp() - interval '3 hours'))
         where id = $1`,
        [mock.sessionId],
      );

      // Resume in Section 2.
      const resumed = await call(student, 'traps.resume_mock($1::uuid)', [mock.sessionId]);
      assert.equal(resumed.pausedAt, null);
      assert.equal(resumed.activeSectionIndex, 1);
      assert.equal(resumed.sections[0].locked, true);
      assert.equal(resumed.sections[1].locked, false);

      const futureDurMs = resumed.sections
        .slice(2)
        .reduce((sum, sec) => sum + (sec.durationSeconds ?? 60) * 1000, 0);
      const sec2LeftMs = Date.parse(resumed.sections[1].deadlineAt) - Date.parse(resumed.serverNow);
      const sessionLeftMs = Date.parse(resumed.deadlineAt) - Date.parse(resumed.serverNow);

      assert.ok(
        Math.abs(sec2LeftMs - paused.pausedRemainingMs) < 3000,
        `${profile}: Section 2 remaining ms preserved (${sec2LeftMs} vs ${paused.pausedRemainingMs})`,
      );
      assert.ok(
        Math.abs(sessionLeftMs - (paused.pausedRemainingMs + futureDurMs)) < 3000,
        `${profile}: session deadline preserves remaining + future sections (${sessionLeftMs} vs ${paused.pausedRemainingMs + futureDurMs})`,
      );
    }
  });

  await t.test('discard from /mock and SetBuilder conflict clears lock and excludes session from Recent mocks and MockScoreTrend', async () => {
    const student = await newId('student');

    // Start a NEET-PG mock, pause it, then confirm SetBuilder custom block hits active mock conflict.
    const fullMock = await call(student, 'traps.start_mock($1)', ['neet-pg']);
    await call(student, 'traps.pause_mock($1::uuid)', [fullMock.sessionId]);
    await assert.rejects(
      call(student, 'traps.start_mock($1, $2::jsonb)', [
        'neet-pg',
        JSON.stringify({subjects: ['Pharmacology'], sources: ['all'], difficulty: 'any', count: 4, durationMinutes: 10}),
      ]),
      (err) => err?.code === '55000' && /active mock in progress/.test(err.message),
    );

    // Discard via SetBuilder conflict path (null sessionId).
    const discardedConflict = await call(student, 'traps.discard_mock($1::uuid)', [null]);
    assert.deepEqual(discardedConflict, {discarded: true, sessionId: fullMock.sessionId});
    assert.equal(await call(student, 'traps.active_mock()'), null);

    // Now starting a fresh custom block succeeds immediately.
    const block1 = await call(student, 'traps.start_mock($1, $2::jsonb)', [
      'neet-pg',
      JSON.stringify({subjects: ['Pharmacology'], sources: ['all'], difficulty: 'any', count: 4, durationMinutes: 10}),
    ]);
    assert.ok(block1.sessionId);

    // Discard active custom block via /mock explicit sessionId path.
    const discardedExplicit = await call(student, 'traps.discard_mock($1::uuid)', [block1.sessionId]);
    assert.deepEqual(discardedExplicit, {discarded: true, sessionId: block1.sessionId});
    assert.equal(await call(student, 'traps.active_mock()'), null);

    // Neither discarded session appears in recent_mocks or MockScoreTrend trajectory.
    const recentAfterDiscards = await call(student, 'traps.recent_mocks(10)');
    assert.deepEqual(recentAfterDiscards, []);
    assert.equal(buildMockTrajectory(recentAfterDiscards).length, 0);

    // Submitting a real block still records it, and discarding an already submitted block is rejected.
    const block2 = await call(student, 'traps.start_mock($1, $2::jsonb)', [
      'neet-pg',
      JSON.stringify({subjects: ['Medicine'], sources: ['all'], difficulty: 'any', count: 4, durationMinutes: 10}),
    ]);
    await call(student, 'traps.submit_mock($1::uuid)', [block2.sessionId]);
    await assert.rejects(
      call(student, 'traps.discard_mock($1::uuid)', [block2.sessionId]),
      WRONG_STATE,
    );

    const recentFinal = await call(student, 'traps.recent_mocks(10)');
    assert.equal(recentFinal.length, 1);
    assert.equal(recentFinal[0].sessionId, block2.sessionId);
    assert.equal(buildMockTrajectory(recentFinal).length, 1);
  });

  await t.test('MOCK_ACTIVE_SQL returns null, running, paused, and clears after expiry or discard', async () => {
    const trapsSrc = readFileSync(new URL('../lib/traps.ts', import.meta.url), 'utf8');
    const sqlMatch = trapsSrc.match(/const MOCK_ACTIVE_SQL="([^"]+)";/);
    assert.ok(sqlMatch, 'MOCK_ACTIVE_SQL must be defined in lib/traps.ts');
    const mockStateSql = sqlMatch[1];
    const queryMockState = async (who) => (await as(who, 'recall_web', mockStateSql)).rows[0].r;

    const student = await newId('student');
    assert.equal(await queryMockState(student), null);

    // Running mock -> 'running'.
    const block = await call(student, 'traps.start_mock($1, $2::jsonb)', [
      'neet-pg',
      JSON.stringify({subjects: ['Medicine'], sources: ['all'], difficulty: 'any', count: 4, durationMinutes: 10}),
    ]);
    assert.equal(await queryMockState(student), 'running');

    // Paused mock -> 'paused'.
    await call(student, 'traps.pause_mock($1::uuid)', [block.sessionId]);
    assert.equal(await queryMockState(student), 'paused');

    // Resumed mock -> 'running'.
    await call(student, 'traps.resume_mock($1::uuid)', [block.sessionId]);
    assert.equal(await queryMockState(student), 'running');

    // Expired running mock auto-submits via active_mock() -> null.
    await db.query(
      `update traps.mock_sessions
       set deadline_at = clock_timestamp() - interval '5 minutes',
           sections = jsonb_set(sections, '{0,deadlineAt}', to_jsonb(clock_timestamp() - interval '5 minutes'))
       where id = $1`,
      [block.sessionId],
    );
    assert.equal(await queryMockState(student), null);

    // Paused then discarded -> 'paused' then null.
    const block2 = await call(student, 'traps.start_mock($1, $2::jsonb)', [
      'neet-pg',
      JSON.stringify({subjects: ['Surgery'], sources: ['all'], difficulty: 'any', count: 4, durationMinutes: 10}),
    ]);
    await call(student, 'traps.pause_mock($1::uuid)', [block2.sessionId]);
    assert.equal(await queryMockState(student), 'paused');
    await call(student, 'traps.discard_mock($1::uuid)', [null]);
    assert.equal(await queryMockState(student), null);
  });
});
