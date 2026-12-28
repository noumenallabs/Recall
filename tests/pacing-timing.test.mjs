import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import {readdir, readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {
  INI_CET_TARGET_SEC,
  MAX_QUESTION_ELAPSED_MS,
  NEET_PG_TARGET_SEC,
  clampElapsedMs,
  classifyPace,
  createActiveQuestionTimer,
  formatAllottedSeconds,
  formatPaceBadge,
  formatQuestionDuration,
  formatTotalDuration,
  getTargetSeconds,
} from '../lib/pacing.mjs';
import {
  SHOW_TIMER_COOKIE,
  SHOW_TIMER_STORAGE_KEY,
  isShowTimerPref,
  parseShowTimerPref,
  readShowTimerPref,
  subscribeReadingPrefs,
  writeShowTimerPref,
} from '../lib/reading-prefs.ts';
import {createMockAnswerFlusher} from '../lib/mock-answer-flusher.mjs';

const INVALID = {code: '22023'};

test('lib/pacing utilities format durations, clamp outliers, and classify pace accurately', () => {
  assert.equal(getTargetSeconds('neet-pg'), NEET_PG_TARGET_SEC);
  assert.equal(getTargetSeconds('neetpg'), 63);
  assert.equal(getTargetSeconds('ini-cet'), INI_CET_TARGET_SEC);
  assert.equal(getTargetSeconds('inicet'), 54);

  assert.equal(clampElapsedMs(null), null);
  assert.equal(clampElapsedMs(undefined), null);
  assert.equal(clampElapsedMs(Number.NaN), null);
  assert.equal(clampElapsedMs(-500), 0);
  assert.equal(clampElapsedMs(14250.6), 14251);
  assert.equal(clampElapsedMs(999_999), MAX_QUESTION_ELAPSED_MS);

  assert.equal(formatQuestionDuration(null), '–');
  assert.equal(formatQuestionDuration(14_000), '14s');
  assert.equal(formatQuestionDuration(79_000), '1m 19s');
  assert.equal(formatQuestionDuration(120_000), '2m 00s');

  assert.equal(formatTotalDuration(null), '–');
  assert.equal(formatTotalDuration(45_000), '45s');
  assert.equal(formatTotalDuration(2_530_000), '42m 10s');
  assert.equal(formatTotalDuration(6_120_000), '1h 42m');
  assert.equal(formatAllottedSeconds(2520), '42m');

  assert.equal(classifyPace(null, 63, 'wrong'), null);
  assert.equal(classifyPace(12_000, 63, 'wrong'), 'rushed_wrong');
  assert.equal(classifyPace(12_000, 63, 'correct'), 'rushed');
  assert.equal(classifyPace(45_000, 63, 'correct'), 'on_pace');
  assert.equal(classifyPace(63_000, 63, 'correct'), 'on_pace');
  assert.equal(classifyPace(64_000, 63, 'correct'), 'overtime');
  assert.equal(classifyPace(55_000, 54, 'wrong'), 'overtime');

  // Reveal pace badge formatting across on_pace, overtime, rushed_wrong, rushed-correct, INI-CET, and outlier clamp
  assert.equal(formatPaceBadge(null, 63, 'correct'), null);
  assert.deepEqual(formatPaceBadge(42_000, 63, 'correct'), {label: '42s', pace: 'ok'});
  assert.deepEqual(formatPaceBadge(78_000, 63, 'correct'), {label: '1m 18s · Slow', pace: 'slow'});
  assert.deepEqual(formatPaceBadge(14_000, 63, 'wrong'), {label: '14s · Rushed', pace: 'rushed'});
  assert.deepEqual(formatPaceBadge(14_000, 63, 'correct'), {label: '14s', pace: 'ok'});
  assert.deepEqual(formatPaceBadge(55_000, 54, 'correct'), {label: '55s · Slow', pace: 'slow'});
  assert.deepEqual(formatPaceBadge(900_000, 63, 'correct'), {label: '10m 00s · Slow', pace: 'slow'});
});

test('createActiveQuestionTimer pauses cleanly during hidden tabs and accumulates active time', () => {
  let now = 10_000;
  const timer = createActiveQuestionTimer(() => now);
  assert.equal(timer.isRunning(), false);
  assert.equal(timer.peek(), 0);

  timer.start();
  assert.equal(timer.isRunning(), true);
  now += 5_000;
  // peek() reads live elapsed time without resetting startedAt
  assert.equal(timer.peek(), 5_000);
  now += 10_000;
  assert.equal(timer.peek(), 15_000);
  // Tab goes hidden -> pause returns full 15s and stops clock
  assert.equal(timer.pause(), 15_000);
  assert.equal(timer.isRunning(), false);
  assert.equal(timer.peek(), 0);

  // 5 minutes pass while backgrounded
  now += 300_000;
  assert.equal(timer.pause(), 0);
  assert.equal(timer.consume(), 0);
  assert.equal(timer.peek(), 0);

  // Tab becomes visible again
  timer.start();
  now += 8_000;
  // Answer edit consumes 8s and keeps running
  assert.equal(timer.consume(), 8_000);
  assert.equal(timer.isRunning(), true);

  now += 4_000;
  assert.equal(timer.pause(), 4_000);

  // Reset on undo restarts from 0
  timer.reset(true);
  assert.equal(timer.isRunning(), true);
  assert.equal(timer.peek(), 0);
  now += 3_000;
  assert.equal(timer.peek(), 3_000);
});

test('showTimer preference defaults to enabled, persists in localStorage/cookies, and notifies subscribers', () => {
  assert.equal(isShowTimerPref('on'), true);
  assert.equal(isShowTimerPref('off'), true);
  assert.equal(isShowTimerPref('other'), false);
  assert.equal(parseShowTimerPref(undefined), 'on');
  assert.equal(parseShowTimerPref('off'), 'off');
  assert.equal(parseShowTimerPref(false), 'off');
  assert.equal(parseShowTimerPref(true), 'on');

  const origWindow = globalThis.window;
  const origDocument = globalThis.document;
  try {
    const store = new Map();
    const listeners = new Map();
    let cookieJar = '';
    globalThis.document = {
      get cookie() {
        return cookieJar;
      },
      set cookie(str) {
        const pair = String(str).split(';')[0];
        const eq = pair.indexOf('=');
        const k = pair.slice(0, eq).trim();
        const v = pair.slice(eq + 1);
        const parts = cookieJar
          ? cookieJar.split(';').map((p) => p.trim()).filter((p) => p && !p.startsWith(`${k}=`))
          : [];
        parts.push(`${k}=${v}`);
        cookieJar = parts.join('; ');
      },
      documentElement: {
        getAttribute: () => null,
        setAttribute: () => {},
        removeAttribute: () => {},
      },
    };
    globalThis.window = {
      location: {protocol: 'http:'},
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
      },
      addEventListener: (type, fn) => {
        const set = listeners.get(type) ?? new Set();
        set.add(fn);
        listeners.set(type, set);
      },
      removeEventListener: (type, fn) => {
        listeners.get(type)?.delete(fn);
      },
      dispatchEvent: (ev) => {
        for (const fn of listeners.get(ev.type) ?? []) fn(ev);
        return true;
      },
    };

    // Defaults to enabled
    assert.equal(readShowTimerPref(), true);

    let notifications = 0;
    const unsub = subscribeReadingPrefs(() => {
      notifications += 1;
    });

    // Toggling off writes localStorage + cookie and notifies subscribers
    writeShowTimerPref(false);
    assert.equal(store.get(SHOW_TIMER_STORAGE_KEY), 'off');
    assert.match(cookieJar, new RegExp(`${SHOW_TIMER_COOKIE}=off`));
    assert.equal(readShowTimerPref(), false);
    assert.equal(notifications, 1);

    // Cookie fallback works when localStorage is unavailable
    const blockedStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    globalThis.window.localStorage = blockedStorage;
    assert.equal(readShowTimerPref(), false);

    // Toggling back on updates cookie and notifies subscribers
    writeShowTimerPref(true);
    assert.match(cookieJar, new RegExp(`${SHOW_TIMER_COOKIE}=on`));
    assert.equal(readShowTimerPref(), true);
    assert.equal(notifications, 2);

    unsub();
  } finally {
    if (origWindow === undefined) delete globalThis.window;
    else globalThis.window = origWindow;
    if (origDocument === undefined) delete globalThis.document;
    else globalThis.document = origDocument;
  }
});

test('mock-answer-flusher forwards and clamps elapsedMs when provided while preserving 5-field compatibility', async () => {
  const calls = [];
  const flusher = createMockAnswerFlusher({
    debounceMs: 500,
    setTimer: () => 1,
    clearTimer: () => {},
    saveBatch: async (answers) => {
      calls.push(answers);
      return {ok: true};
    },
  });

  flusher.markDirty({
    itemIndex: 0,
    selectedIndices: [1],
    confidence: 'sure',
    marked: false,
    visited: true,
    elapsedMs: 900_000,
  });
  flusher.markDirty({
    itemIndex: 1,
    selectedIndices: [2],
    confidence: 'unsure',
    marked: false,
    visited: true,
  });

  await flusher.flushNow();
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], [
    {itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: false, visited: true, elapsedMs: 600_000},
    {itemIndex: 1, selectedIndices: [2], confidence: 'unsure', marked: false, visited: true},
  ]);
});

async function createPgliteWithMigrations() {
  const db = new PGlite();
  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  for (const file of (await readdir('postgres/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }
  return db;
}

test('SQL timing migration and RPCs persist, clamp, aggregate, and handle legacy null rows', async (t) => {
  const db = await createPgliteWithMigrations();
  t.after(async () => {
    await db.close();
  });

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

  const studentTimed = await newId('student');
  const studentLegacy = await newId('student');
  const reviewer = await newId('reviewer');
  const reviewer2 = await newId('reviewer');
  const lead = await newId('lead_reviewer');

  await db.query(`
    insert into traps.concepts (concept_id, subject, title, aliases)
    values ('MED-pace-1', 'Medicine', 'Pace Medicine', '{}'),
           ('PHR-pace-1', 'Pharmacology', 'Pace Pharmacology', '{}'),
           ('ANA-pace-1', 'Anatomy', 'Pace Anatomy', '{}')
  `);
  await db.query(`
    with nums as (select generate_series(1, 12) as n),
    ins_items as (
      insert into gate.items (kind, tier, purpose)
      select 'question', 'C', 'normal' from nums
      returning id
    ),
    numbered_items as (
      select id, row_number() over () as n from ins_items
    )
    insert into gate.versions (item_id, body)
    select ni.id, jsonb_build_object(
      'itemId', 'PACE-' || ni.n,
      'conceptId', case
        when ni.n % 3 = 1 then 'PHR-pace-1'
        when ni.n % 3 = 2 then 'MED-pace-1'
        else 'ANA-pace-1'
      end,
      'title', 'Pace Q ' || ni.n,
      'stem', 'Pace stem ' || ni.n,
      'options', jsonb_build_array(
        jsonb_build_object('text', 'Opt A', 'rationale', 'Rat A'),
        jsonb_build_object('text', 'Opt B', 'rationale', 'Rat B'),
        jsonb_build_object('text', 'Opt C', 'rationale', 'Rat C'),
        jsonb_build_object('text', 'Opt D', 'rationale', 'Rat D')
      ),
      'answerIndex', 1,
      'anchors', '[]'::jsonb
    )
    from numbered_items ni
  `);
  await db.query(`
    update gate.items i
    set current_version_id = v.id
    from gate.versions v
    where v.item_id = i.id
  `);
  await db.query(`
    insert into gate.reviews (version_id, reviewer_id, lead_at_review, decision, rationale)
    select v.id, $1::uuid, false, 'approve', 'Pace reviewed 1' from gate.versions v
    union all
    select v.id, $2::uuid, false, 'approve', 'Pace reviewed 2' from gate.versions v
  `, [reviewer, reviewer2]);
  await db.query(`
    insert into gate.rights_attestations (version_id, lead_id, evidence)
    select v.id, $1::uuid, 'Pace original fixture' from gate.versions v
  `, [lead]);
  await db.query(`
    with ins_rel as (
      insert into gate.releases (created_by) values ($1::uuid) returning id
    ),
    ins_rel_items as (
      insert into gate.release_items (release_id, item_id, version_id)
      select r.id, i.id, i.current_version_id from ins_rel r cross join gate.items i
      returning release_id
    )
    insert into gate.active_release (singleton, release_id)
    select true, id from ins_rel
    on conflict (singleton) do update set release_id = excluded.release_id
  `, [lead]);
  await db.query('select traps.refresh_published(null)');

  const pubRows = (await db.query(`
    select p.item_id, p.version_id, c.subject
    from traps.published p
    join traps.concepts c on c.concept_id = p.concept_id
    where p.kind = 'question'
    order by c.subject, p.item_id
  `)).rows;

  await t.test('traps.answer 7-arg persists and clamps elapsed_ms; 6-arg keeps elapsed_ms null', async () => {
    const q1 = pubRows.find((r) => r.subject === 'Pharmacology');
    const q2 = pubRows.find((r) => r.subject === 'Anatomy');

    // Negative elapsed_ms rejected
    await assert.rejects(
      call(studentTimed, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int)', [
        q1.item_id, q1.version_id, [1], 'sure', 'practice', crypto.randomUUID(), -5,
      ]),
      INVALID,
    );

    // Outlier elapsed_ms clamped to 600000
    await call(studentTimed, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int)', [
      q1.item_id, q1.version_id, [1], 'sure', 'practice', crypto.randomUUID(), 900_000,
    ]);
    // Rushed wrong attempt (<20s)
    await call(studentTimed, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int)', [
      q2.item_id, q2.version_id, [0], 'sure', 'practice', crypto.randomUUID(), 12_000,
    ]);
    // Legacy 6-arg overload stores null elapsed_ms
    await call(studentLegacy, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)', [
      q1.item_id, q1.version_id, [1], 'sure', 'practice', crypto.randomUUID(),
    ]);

    const timedAttempts = (await db.query(
      'select elapsed_ms, correct from traps.attempts where student_id = $1 order by id',
      [studentTimed],
    )).rows;
    assert.deepEqual(timedAttempts, [
      {elapsed_ms: 600_000, correct: true},
      {elapsed_ms: 12_000, correct: false},
    ]);

    const legacyAttempts = (await db.query(
      'select elapsed_ms from traps.attempts where student_id = $1',
      [studentLegacy],
    )).rows;
    assert.deepEqual(legacyAttempts, [{elapsed_ms: null}]);
  });

  await t.test('mock timing persists across flushes, restores on active_mock, and reports in submit_mock & mock_review', async () => {
    const mock = await call(studentTimed, 'traps.start_mock($1)', ['neet-pg']);
    const sec0 = mock.sections[0];
    assert.ok(sec0.endIndex >= 2, 'Section 0 should have at least 2 items');

    // Negative elapsedMs rejected
    await assert.rejects(
      call(studentTimed, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [
        mock.sessionId,
        JSON.stringify([{itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: false, visited: true, elapsedMs: -10}]),
      ]),
      INVALID,
    );

    // Save item 0 (overtime: 80s, correct) and item 1 (rushed wrong: 10s, wrong)
    await call(studentTimed, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [
      mock.sessionId,
      JSON.stringify([
        {itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: false, visited: true, elapsedMs: 80_000},
        {itemIndex: 1, selectedIndices: [0], confidence: 'guess', marked: true, visited: true, elapsedMs: 10_000},
      ]),
    ]);

    // Lower value on subsequent flush should not shrink accumulated time (monotonic max)
    await call(studentTimed, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [
      mock.sessionId,
      JSON.stringify([
        {itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: false, visited: true, elapsedMs: 30_000},
      ]),
    ]);

    // Refresh via active_mock restores saved elapsedMs
    const resumed = await call(studentTimed, 'traps.active_mock()');
    assert.equal(resumed.items[0].elapsedMs, 80_000);
    assert.equal(resumed.items[1].elapsedMs, 10_000);
    assert.equal(resumed.items[2]?.elapsedMs ?? null, null);

    // Submit mock and check timing breakdown
    const result = await call(studentTimed, 'traps.submit_mock($1::uuid)', [mock.sessionId]);
    assert.equal(result.timing.measuredCount, 2);
    assert.equal(result.timing.totalElapsedMs, 90_000);
    assert.equal(result.timing.avgSecPerQuestion, 45);
    assert.equal(result.timing.targetSecPerQuestion, 63);
    assert.equal(result.timing.overtimeCount, 1);
    assert.equal(result.timing.rushedWrongCount, 1);
    assert.equal(result.timing.bySection[0].measuredCount, 2);
    assert.equal(result.timing.bySection[0].elapsedMs, 90_000);
    assert.equal(result.timing.bySection[0].overtimeCount, 1);
    assert.equal(result.timing.bySection[0].rushedWrongCount, 1);

    // Mock review includes elapsedMs, targetSeconds, and preserves versionId
    const review = await call(studentTimed, 'traps.mock_review($1::uuid)', [mock.sessionId]);
    const r0 = review.find((it) => it.itemIndex === 0);
    const r1 = review.find((it) => it.itemIndex === 1);
    assert.equal(r0.elapsedMs, 80_000);
    assert.equal(r0.targetSeconds, 63);
    assert.ok(r0.versionId, 'mock_review must preserve versionId');
    assert.equal(r1.elapsedMs, 10_000);
    assert.equal(r1.outcome, 'wrong');
  });

  await t.test('legacy unmeasured mocks and attempts exclude null elapsed_ms without zero-second averages', async () => {
    const legacyMock = await call(studentLegacy, 'traps.start_mock($1)', ['neet-pg']);
    // Save answer without elapsedMs
    await call(studentLegacy, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [
      legacyMock.sessionId,
      JSON.stringify([{itemIndex: 0, selectedIndices: [1], confidence: 'sure', marked: false, visited: true}]),
    ]);
    const legacyResult = await call(studentLegacy, 'traps.submit_mock($1::uuid)', [legacyMock.sessionId]);
    assert.equal(legacyResult.timing.measuredCount, 0);
    assert.equal(legacyResult.timing.totalElapsedMs, null);
    assert.equal(legacyResult.timing.avgSecPerQuestion, null);
    assert.equal(legacyResult.timing.bySection[0].avgSecPerQuestion, null);

    const legacyProgress = await call(studentLegacy, 'traps.progress()');
    assert.equal(legacyProgress.pacing.measuredCount, 0);
    assert.equal(legacyProgress.pacing.avgSecPerQuestion, null);
    assert.deepEqual(legacyProgress.pacing.bySubject, []);
    assert.equal(legacyProgress.pacing.buckets.rushed.count, 0);
  });

  await t.test('traps.progress() aggregates practice + submitted mock timing slowest-first with accuracy splits', async () => {
    const prog = await call(studentTimed, 'traps.progress()');
    // studentTimed has 2 practice attempts (600s right, 12s wrong) + 2 mock answers (80s right, 10s wrong) = 4 measured
    assert.equal(prog.pacing.measuredCount, 4);
    assert.equal(prog.pacing.targetSec, 63);
    // (600000 + 12000 + 80000 + 10000) / 4 / 1000 = 175.5
    assert.equal(prog.pacing.avgSecPerQuestion, 175.5);
    assert.deepEqual(prog.pacing.buckets.rushed, {count: 2, correct: 0, wrong: 2});
    assert.deepEqual(prog.pacing.buckets.onPace, {count: 0, correct: 0, wrong: 0});
    assert.deepEqual(prog.pacing.buckets.overtime, {count: 2, correct: 2, wrong: 0});
    // bySubject is sorted slowest-first
    assert.ok(prog.pacing.bySubject.length >= 2);
    for (let i = 1; i < prog.pacing.bySubject.length; i++) {
      assert.ok(prog.pacing.bySubject[i - 1].avgSec >= prog.pacing.bySubject[i].avgSec);
    }
  });
});
