import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readdir, readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {describe, it, test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {
  MAX_PUSH_SUBSCRIPTIONS_PER_STUDENT,
  createReminderRuntimeCache,
  runReminderDispatch,
} from '../lib/reminder-dispatch.ts';
import {addDaysIso} from '../lib/countdown-planner.mjs';

async function loadMigrations(db, {stopBefore} = {}) {
  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  const files = (await readdir('postgres/migrations'))
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const file of files) {
    if (stopBefore && file === stopBefore) break;
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }
}

async function seedPublishedQuestions(db, count) {
  const concepts = [
    {conceptId: 'MED-rem-1', subject: 'Medicine', title: 'Reminder concept 1', aliases: []},
    {conceptId: 'SUR-rem-2', subject: 'Surgery', title: 'Reminder concept 2', aliases: []},
    {conceptId: 'PAT-rem-3', subject: 'Pathology', title: 'Reminder concept 3', aliases: []},
    {conceptId: 'OBS-rem-4', subject: 'OBG', title: 'Reminder concept 4', aliases: []},
  ];
  for (const c of concepts) {
    await db.query(
      'insert into traps.concepts(concept_id, subject, title, aliases) values($1, $2, $3, $4) on conflict do nothing',
      [c.conceptId, c.subject, c.title, c.aliases],
    );
  }

  // Insert directly into gate.items + traps.published for fast large-bank seeding in tests
  const itemIds = [];
  const versionIds = [];
  const conceptIds = [];
  for (let i = 0; i < count; i++) {
    const itemId = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    const conceptId = concepts[i % concepts.length].conceptId;
    itemIds.push(itemId);
    versionIds.push(versionId);
    conceptIds.push(conceptId);
  }

  await db.query(
    `insert into gate.items(id, kind, tier, purpose)
     select u.item_id, 'question', 'C', 'normal'
     from unnest($1::uuid[]) as u(item_id)`,
    [itemIds],
  );
  await db.query(
    `insert into gate.versions(id, item_id, body)
     select u.version_id, u.item_id,
            jsonb_build_object('itemId', u.item_id::text, 'conceptId', u.concept_id, 'title', 'Q', 'stem', 'Stem?', 'answerIndex', 0, 'options', jsonb_build_array(jsonb_build_object('text', 'A', 'rationale', 'R')))
     from unnest($1::uuid[], $2::uuid[], $3::text[]) as u(item_id, version_id, concept_id)`,
    [itemIds, versionIds, conceptIds],
  );
  await db.query(
    `insert into traps.published(item_id, version_id, kind, concept_id, body)
     select u.item_id, u.version_id, 'question', u.concept_id,
            jsonb_build_object('itemId', u.item_id::text, 'conceptId', u.concept_id, 'title', 'Q', 'stem', 'Stem?', 'answerIndex', 0, 'options', jsonb_build_array(jsonb_build_object('text', 'A', 'rationale', 'R')))
     from unnest($1::uuid[], $2::uuid[], $3::text[]) as u(item_id, version_id, concept_id)`,
    [itemIds, versionIds, conceptIds],
  );

  return {itemIds, versionIds, conceptIds};
}

async function mkStudent(db) {
  const id = crypto.randomUUID();
  await db.query(
    "insert into gate.members(user_id, role, credential_verified_at) values($1, 'student', now())",
    [id],
  );
  return id;
}

describe('SQL traps.reminder_candidates and traps.mark_reminded_batch', () => {
  test('enforces JWT rejection (42501), window/day/goal/due filtering, limit, parity with student_daily_size, and mark_reminded_batch', async (t) => {
    const db = new PGlite();
    t.after(() => db.close());
    await loadMigrations(db);

    const {itemIds, versionIds, conceptIds} = await seedPublishedQuestions(db, 40);
    const today = (await db.query('select traps.today()::text as d')).rows[0].d;
    const target20 = addDaysIso(today, 20);

    const asStudent = async (userId, expr, args = []) =>
      db.transaction(async (tx) => {
        await tx.exec('set local role recall_web');
        await tx.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({sub: userId}),
        ]);
        return tx.query(`select ${expr} as res`, args);
      });

    const asCron = async (expr, args = []) =>
      db.transaction(async (tx) => {
        await tx.exec('set local role recall_web');
        return tx.query(`select ${expr} as res`, args);
      });

    // Reference instant: 2027-03-10T03:15:00Z
    // -> Asia/Kolkata (UTC+5:30): 2027-03-10 08:45 (525 min)
    // -> America/New_York (EDT UTC-4? March 10 2027 is EST UTC-5): 2027-03-09 22:15 (1335 min)
    // -> UTC: 2027-03-10 03:15 (195 min)
    const nowIso = '2027-03-10T03:15:00Z';

    const sDueIst = await mkStudent(db);
    const sDueUtc = await mkStudent(db);
    const sOutOfWindow = await mkStudent(db);
    const sAlreadyReminded = await mkStudent(db);
    const sGoalMet = await mkStudent(db);
    const sNoDue = await mkStudent(db);
    const sInvalidTz = await mkStudent(db);

    // 1. Security-definer JWT checks still fail with 42501 for students
    await assert.rejects(asStudent(sDueIst, 'traps.reminder_candidates()'), {code: '42501'});
    await assert.rejects(
      asStudent(sDueIst, 'traps.reminder_candidates($1::timestamptz, $2::int, $3::int)', [nowIso, 60, 10]),
      {code: '42501'},
    );
    await assert.rejects(
      asStudent(sDueIst, 'traps.mark_reminded_batch($1::uuid[], $2::date[])', [[sDueIst], ['2027-03-10']]),
      {code: '42501'},
    );

    // Configure prefs for each student
    await db.query(
      `insert into traps.prefs(student_id, exam, reminder, reminder_tz, reminder_enabled, reminder_channel, last_reminded_on, target_sitting, daily_minutes)
       values
         ($1, 'neetpg', '08:30', 'Asia/Kolkata', true, 'email', null, $8::date, 45),
         ($2, 'inicet', '03:00', 'UTC', true, 'push', '2027-03-09'::date, null, 60),
         ($3, 'neetpg', '14:00', 'Asia/Kolkata', true, 'email', null, $8::date, 60),
         ($4, 'neetpg', '08:30', 'Asia/Kolkata', true, 'email', '2027-03-10'::date, $8::date, 60),
         ($5, 'neetpg', '08:30', 'Asia/Kolkata', true, 'email', null, $8::date, 15),
         ($6, 'neetpg', '08:30', 'Asia/Kolkata', true, 'email', null, $8::date, 60),
         ($7, 'neetpg', '08:30', 'Invalid/Zone_Name', true, 'email', null, null, 60)`,
      [sDueIst, sDueUtc, sOutOfWindow, sAlreadyReminded, sGoalMet, sNoDue, sInvalidTz, target20],
    );

    await db.query(
      `insert into traps.push_subscriptions(student_id, endpoint, p256dh, auth)
       values ($1, 'https://push.example/sub/utc', 'p256dh-key-utc', 'auth-key-utc')`,
      [sDueUtc],
    );

    // Give due items to everyone except sNoDue
    for (const sid of [sDueIst, sDueUtc, sOutOfWindow, sAlreadyReminded, sGoalMet, sInvalidTz]) {
      await db.query(
        `insert into traps.item_schedule(student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
         values
           ($1, $2, $3, 1, $8::date, 0, 1, now() - interval '3 days'),
           ($1, $4, $5, 5, $8::date + 2, 2, 0, now() - interval '2 days'),
           ($1, $6, $7, 20, $8::date + 10, 4, 0, now() - interval '2 days')`,
        [sid, itemIds[0], conceptIds[0], itemIds[1], conceptIds[1], itemIds[2], conceptIds[2], today],
      );
    }

    // Add an older attempt for sDueIst to exercise missed_days and parity with traps.student_daily_size
    await db.query(
      `insert into traps.attempts(student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_cleared, created_at)
       values ($1, $2, $3, $4, 0, array[0], true, 'sure', 'daily', false, clock_timestamp() - interval '4 days')`,
      [sDueIst, conceptIds[3], itemIds[3], versionIds[3]],
    );

    // Add 1 daily attempt inside 2027-03-10 IST (2027-03-09T19:00:00Z = 2027-03-10 00:30 IST) for sDueIst
    // and 1 daily attempt BEFORE 2027-03-10 IST (2027-03-09T18:00:00Z = 2027-03-09 23:30 IST) which must NOT count for 2027-03-10
    await db.query(
      `insert into traps.attempts(student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_cleared, created_at)
       values
         ($1, $2, $3, $4, 0, array[0], true, 'sure', 'daily', false, '2027-03-09T19:00:00Z'::timestamptz),
         ($1, $5, $6, $7, 0, array[0], true, 'sure', 'daily', false, '2027-03-09T18:00:00Z'::timestamptz)`,
      [sDueIst, conceptIds[0], itemIds[0], versionIds[0], conceptIds[1], itemIds[1], versionIds[1]],
    );

    // Meet daily goal for sGoalMet (daily_minutes=15 -> budget=10, insert 10 daily attempts on 2027-03-10 IST)
    for (let i = 0; i < 10; i++) {
      await db.query(
        `insert into traps.attempts(student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_cleared, created_at)
         values ($1, $2, $3, $4, 0, array[0], true, 'sure', 'daily', false, '2027-03-10T01:00:00Z'::timestamptz + ($5 * interval '1 minute'))`,
        [sGoalMet, conceptIds[i], itemIds[i], versionIds[i], i],
      );
    }

    // Windowed call should return ONLY sDueIst, sDueUtc, and sInvalidTz (fallback to Asia/Kolkata 08:45 inside [08:30, 09:30))
    const windowed = (
      await asCron('traps.reminder_candidates($1::timestamptz, $2::int, $3::int)', [nowIso, 60, 50])
    ).rows[0].res;
    const returnedIds = windowed.map((c) => c.studentId).sort();
    assert.deepEqual(returnedIds, [sDueIst, sDueUtc, sInvalidTz].sort());

    // Exact parity check: dailySize from reminder_candidates matches traps.student_daily_size
    const expectedDailySizeIst = (
      await db.query('select traps.student_daily_size($1::uuid) as s', [sDueIst])
    ).rows[0].s;
    const istCand = windowed.find((c) => c.studentId === sDueIst);
    assert.equal(istCand.dailySize, expectedDailySizeIst);
    assert.equal(istCand.dailyDoneToday, 1);
    assert.equal(istCand.dueNow, 1);

    const utcCand = windowed.find((c) => c.studentId === sDueUtc);
    assert.equal(utcCand.dailySize, 20);
    assert.equal(utcCand.pushSubscriptions.length, 1);
    assert.equal(utcCand.pushSubscriptions[0].endpoint, 'https://push.example/sub/utc');

    // p_limit caps returned candidates
    const limited = (
      await asCron('traps.reminder_candidates($1::timestamptz, $2::int, $3::int)', [nowIso, 60, 2])
    ).rows[0].res;
    assert.equal(limited.length, 2);

    // mark_reminded_batch validation and idempotency
    await assert.rejects(
      asCron('traps.mark_reminded_batch($1::uuid[], $2::date[])', [[sDueIst], []]),
      {code: '22023'},
    );
    assert.equal(
      (await asCron('traps.mark_reminded_batch($1::uuid[], $2::date[])', [[], []])).rows[0].res,
      0,
    );
    // Duplicate student in batch deduplicates cleanly and updates both students once
    const updated1 = (
      await asCron('traps.mark_reminded_batch($1::uuid[], $2::date[])', [
        [sDueIst, sDueIst, sDueUtc],
        ['2027-03-09', '2027-03-10', '2027-03-10'],
      ])
    ).rows[0].res;
    assert.equal(updated1, 2);

    // Calling again for the same date updates 0 rows
    const updated2 = (
      await asCron('traps.mark_reminded_batch($1::uuid[], $2::date[])', [
        [sDueIst, sDueUtc],
        ['2027-03-10', '2027-03-10'],
      ])
    ).rows[0].res;
    assert.equal(updated2, 0);

    // After marking, sDueIst and sDueUtc no longer appear in windowed candidates
    const afterMark = (
      await asCron('traps.reminder_candidates($1::timestamptz, $2::int, $3::int)', [nowIso, 60, 50])
    ).rows[0].res;
    assert.deepEqual(
      afterMark.map((c) => c.studentId),
      [sInvalidTz],
    );
  });

  test('suppresses email and push reminders on scheduled rest days in learner local timezone', async (t) => {
    const {isReminderDue} = await import('../lib/reminder-schedule.mjs');

    // 2027-03-10 is Wednesday (ISO weekday index 2, 1-based ISODOW = 3)
    // 2027-03-10T03:15:00Z -> Asia/Kolkata is 2027-03-10 (Wed) 08:45; America/New_York is 2027-03-09 (Tue) 22:15
    const nowUtc = new Date('2027-03-10T03:15:00Z');
    const wedRestSchedule = [60, 60, 0, 60, 60, 90, 90];

    // In Asia/Kolkata it's Wednesday -> suppressed with reason 'rest_day'
    const istRes = isReminderDue(
      {
        exam: 'neetpg',
        reminder: '08:30',
        reminderTz: 'Asia/Kolkata',
        lastRemindedOn: null,
        dailyDoneToday: 0,
        dailySize: 20,
        dueNow: 5,
        weeklySchedule: wedRestSchedule,
      },
      nowUtc,
      60,
    );
    assert.deepEqual(istRes, {due: false, localDate: '2027-03-10', reason: 'rest_day'});

    // In America/New_York it's still Tuesday (index 1, 60 min) -> NOT suppressed as rest_day
    const nyRes = isReminderDue(
      {
        exam: 'neetpg',
        reminder: '22:00',
        reminderTz: 'America/New_York',
        lastRemindedOn: null,
        dailyDoneToday: 0,
        dailySize: 20,
        dueNow: 5,
        weeklySchedule: wedRestSchedule,
      },
      nowUtc,
      60,
    );
    assert.deepEqual(nyRes, {due: true, localDate: '2027-03-09', reason: 'due'});

    // SQL traps.reminder_candidates also suppresses the Wednesday rest-day student in Asia/Kolkata
    const db = new PGlite();
    t.after(() => db.close());
    await loadMigrations(db);

    const {itemIds, conceptIds} = await seedPublishedQuestions(db, 10);
    const today = (await db.query('select traps.today()::text as d')).rows[0].d;
    const sRestWed = await mkStudent(db);
    const sStudyWed = await mkStudent(db);

    await db.query(
      `insert into traps.prefs(student_id, exam, reminder, reminder_tz, reminder_enabled, reminder_channel, target_sitting, daily_minutes, weekly_schedule)
       values
         ($1, 'neetpg', '08:30', 'Asia/Kolkata', true, 'email', $3::date, 60, $4::smallint[]),
         ($2, 'neetpg', '08:30', 'Asia/Kolkata', true, 'email', $3::date, 60, $5::smallint[])`,
      [sRestWed, sStudyWed, addDaysIso(today, 30), wedRestSchedule, [60, 60, 60, 60, 60, 60, 0]],
    );
    for (const sid of [sRestWed, sStudyWed]) {
      await db.query(
        `insert into traps.item_schedule(student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
         values ($1, $2, $3, 1, $4::date, 0, 1, now() - interval '2 days')`,
        [sid, itemIds[0], conceptIds[0], today],
      );
    }

    const candidates = (
      await db.transaction(async (tx) => {
        await tx.exec('set local role recall_web');
        return tx.query('select traps.reminder_candidates($1::timestamptz, 60, 50) as res', [
          '2027-03-10T03:15:00Z',
        ]);
      })
    ).rows[0].res;
    assert.deepEqual(
      candidates.map((c) => c.studentId),
      [sStudyWed],
    );
  });

  test('EXPLAIN (ANALYZE, BUFFERS) confirms dailyDoneToday uses attempts_student_created_idx', async (t) => {
    const db = new PGlite();
    t.after(() => db.close());
    await loadMigrations(db);

    const {itemIds, versionIds, conceptIds} = await seedPublishedQuestions(db, 20);
    const student = await mkStudent(db);

    // Seed enough historical attempts so planner chooses the index scan over a seq scan
    const rows = 500;
    const itemArr = [];
    const verArr = [];
    const conceptArr = [];
    const tsArr = [];
    const baseMs = Date.parse('2027-01-01T00:00:00Z');
    for (let i = 0; i < rows; i++) {
      itemArr.push(itemIds[i % itemIds.length]);
      verArr.push(versionIds[i % versionIds.length]);
      conceptArr.push(conceptIds[i % conceptIds.length]);
      tsArr.push(new Date(baseMs + i * 3600_000).toISOString());
    }
    await db.query(
      `insert into traps.attempts(student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_cleared, created_at)
       select $1, u.c, u.i, u.v, 0, array[0], true, 'sure', 'daily', false, u.ts
       from unnest($2::text[], $3::uuid[], $4::uuid[], $5::timestamptz[]) as u(c, i, v, ts)`,
      [student, conceptArr, itemArr, verArr, tsArr],
    );
    await db.exec('analyze traps.attempts');

    const explain = await db.query(
      `explain (analyze, buffers)
       select count(*)::int
       from traps.attempts a
       where a.student_id = $1::uuid
         and a.mode = 'daily'
         and a.created_at >= ('2027-01-15'::date::timestamp at time zone 'Asia/Kolkata')
         and a.created_at < (('2027-01-15'::date + 1)::timestamp at time zone 'Asia/Kolkata')`,
      [student],
    );
    const planText = explain.rows.map((r) => r['QUERY PLAN']).join('\n');
    assert.match(
      planText,
      /attempts_student_created_idx/,
      `Expected attempts_student_created_idx in plan:\n${planText}`,
    );
    assert.doesNotMatch(
      planText,
      /Seq Scan on attempts/,
      `Expected index scan rather than seq scan on attempts:\n${planText}`,
    );
  });

  test('PGlite benchmark and regression guard: O(due_students) scaling with zero full-bank scans for out-of-window students', async (t) => {
    const nowIso = '2027-03-10T03:15:00Z'; // 08:45 IST

    const setupDb = async (stopBefore) => {
      const db = new PGlite();
      await loadMigrations(db, {stopBefore});
      const {itemIds, conceptIds} = await seedPublishedQuestions(db, 1000);
      const today = (await db.query('select traps.today()::text as d')).rows[0].d;
      const target30 = addDaysIso(today, 30);

      // Seed 25 reminder-enabled students: 24 out-of-window / already-reminded, 1 due in-window
      const students = [];
      for (let i = 0; i < 25; i++) {
        students.push(await mkStudent(db));
      }
      for (let i = 0; i < students.length; i++) {
        const sid = students[i];
        const inWindow = i === 0;
        const alreadyReminded = i >= 1 && i <= 5;
        await db.query(
          `insert into traps.prefs(student_id, exam, reminder, reminder_tz, reminder_enabled, reminder_channel, last_reminded_on, target_sitting, daily_minutes)
           values ($1, 'neetpg', $2, 'Asia/Kolkata', true, 'email', $3::date, $4::date, 60)`,
          [
            sid,
            inWindow ? '08:30' : '15:00',
            alreadyReminded ? '2027-03-10' : null,
            target30,
          ],
        );
        await db.query(
          `insert into traps.item_schedule(student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
           values ($1, $2, $3, 1, $4::date, 0, 1, now() - interval '2 days')`,
          [sid, itemIds[i % 10], conceptIds[i % 10], today],
        );
      }
      await db.exec('analyze traps.prefs; analyze traps.published; analyze traps.item_schedule;');
      return {db, students};
    };

    const updated = await setupDb();
    t.after(() => updated.db.close());

    // Regression check: when 0 students are in-window, zero seq_scans occur on traps.published
    const beforeStats = (
      await updated.db.query(
        "select coalesce(seq_scan, 0)::int as seq_scan from pg_stat_user_tables where schemaname = 'traps' and relname = 'published'",
      )
    ).rows[0]?.seq_scan ?? 0;

    const zeroWindowRes = await updated.db.query(
      'select traps.reminder_candidates($1::timestamptz, $2::int, $3::int) as r',
      ['2027-03-10T18:00:00Z', 60, 250], // 23:30 IST -> 0 students in window
    );
    assert.deepEqual(zeroWindowRes.rows[0].r, []);

    const afterStats = (
      await updated.db.query(
        "select coalesce(seq_scan, 0)::int as seq_scan from pg_stat_user_tables where schemaname = 'traps' and relname = 'published'",
      )
    ).rows[0]?.seq_scan ?? 0;
    assert.equal(
      afterStats - beforeStats,
      0,
      'Out-of-window reminder_candidates call must perform zero sequential scans of traps.published',
    );

    if (process.env.RECALL_BENCH === '1') {
      const baseline = await setupDb('202612200222_reminder_candidates_fast_path.sql');
      t.after(() => baseline.db.close());

      const timeRuns = async (db, sql, params = [], runs = 5) => {
        const times = [];
        for (let i = 0; i < runs; i++) {
          const t0 = performance.now();
          await db.query(sql, params);
          times.push(performance.now() - t0);
        }
        times.sort((a, b) => a - b);
        return times[Math.floor(times.length / 2)];
      };

      // Baseline scans all 25 students * 1,000 questions
      const baselineP50 = await timeRuns(baseline.db, 'select traps.reminder_candidates() as r');
      // Updated with 1 due student in-window out of 25
      const updatedOneDueP50 = await timeRuns(
        updated.db,
        'select traps.reminder_candidates($1::timestamptz, $2::int, $3::int) as r',
        [nowIso, 60, 250],
      );

      // Updated with 1 due student must be significantly faster than baseline scanning 25 students * 1,000 questions
      assert.ok(
        updatedOneDueP50 < baselineP50 * 0.5,
        `Expected updated p50 (${updatedOneDueP50.toFixed(2)}ms) < 50% of baseline p50 (${baselineP50.toFixed(2)}ms)`,
      );
    }
  });

  test('traps.claim_reminder_candidates enforces JWT rejection, atomic lease claiming, expiry retry, and lease release on mark_reminded_batch', async (t) => {
    const db = new PGlite();
    t.after(() => db.close());
    await loadMigrations(db);

    const {itemIds, conceptIds} = await seedPublishedQuestions(db, 10);
    const today = (await db.query('select traps.today()::text as d')).rows[0].d;
    const nowIso = '2027-03-10T03:15:00Z'; // 08:45 IST
    const afterExpiryIso = '2027-03-10T03:20:05Z'; // 08:50:05 IST (> 300s lease)

    const asStudent = async (userId, expr, args = []) =>
      db.transaction(async (tx) => {
        await tx.exec('set local role recall_web');
        await tx.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({sub: userId}),
        ]);
        return tx.query(`select ${expr} as res`, args);
      });

    const asCron = async (expr, args = []) =>
      db.transaction(async (tx) => {
        await tx.exec('set local role recall_web');
        return tx.query(`select ${expr} as res`, args);
      });

    const s1 = await mkStudent(db);
    const s2 = await mkStudent(db);
    const s3 = await mkStudent(db);

    // 1. JWT callers rejected with 42501
    await assert.rejects(
      asStudent(s1, 'traps.claim_reminder_candidates($1::timestamptz, $2::int, $3::int, $4::int)', [
        nowIso,
        60,
        10,
        300,
      ]),
      {code: '42501'},
    );

    for (const sid of [s1, s2, s3]) {
      await db.query(
        `insert into traps.prefs(student_id, exam, reminder, reminder_tz, reminder_enabled, reminder_channel)
         values ($1, 'neetpg', '08:30', 'Asia/Kolkata', true, 'email')`,
        [sid],
      );
      await db.query(
        `insert into traps.item_schedule(student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
         values ($1, $2, $3, 1, $4::date, 0, 1, now() - interval '2 days')`,
        [sid, itemIds[0], conceptIds[0], today],
      );
    }

    // 2. First claim with limit=2 claims 2 distinct students; second claim immediately gets the remaining 1
    const batch1 = (
      await asCron('traps.claim_reminder_candidates($1::timestamptz, $2::int, $3::int, $4::int)', [
        nowIso,
        60,
        2,
        300,
      ])
    ).rows[0].res;
    const batch2 = (
      await asCron('traps.claim_reminder_candidates($1::timestamptz, $2::int, $3::int, $4::int)', [
        nowIso,
        60,
        2,
        300,
      ])
    ).rows[0].res;
    const batch3 = (
      await asCron('traps.claim_reminder_candidates($1::timestamptz, $2::int, $3::int, $4::int)', [
        nowIso,
        60,
        2,
        300,
      ])
    ).rows[0].res;

    assert.equal(batch1.length, 2);
    assert.equal(batch2.length, 1);
    assert.equal(batch3.length, 0);
    const allClaimed = [...batch1, ...batch2].map((c) => c.studentId).sort();
    assert.deepEqual(allClaimed, [s1, s2, s3].sort());

    // Read-only traps.reminder_candidates remains unaffected for existing callers
    const readOnly = (
      await asCron('traps.reminder_candidates($1::timestamptz, $2::int, $3::int)', [nowIso, 60, 10])
    ).rows[0].res;
    assert.equal(readOnly.length, 3);

    // Verify reminder_claimed_until is populated for all 3 claimed students
    const leasedRows = (
      await db.query(
        'select student_id, reminder_claimed_until from traps.prefs where student_id = any($1::uuid[])',
        [[s1, s2, s3]],
      )
    ).rows;
    assert.ok(leasedRows.every((r) => r.reminder_claimed_until !== null));

    // 3. mark_reminded_batch clears reminder_claimed_until for confirmed deliveries
    const markedId = batch1[0].studentId;
    const updated = (
      await asCron('traps.mark_reminded_batch($1::uuid[], $2::date[])', [[markedId], ['2027-03-10']])
    ).rows[0].res;
    assert.equal(updated, 1);

    const markedPref = (
      await db.query(
        'select last_reminded_on::text as d, reminder_claimed_until from traps.prefs where student_id = $1',
        [markedId],
      )
    ).rows[0];
    assert.equal(markedPref.d, '2027-03-10');
    assert.equal(markedPref.reminder_claimed_until, null);

    // 4. After lease expires, unmarked students are reclaimable while marked student stays excluded
    const afterExpiry = (
      await asCron('traps.claim_reminder_candidates($1::timestamptz, $2::int, $3::int, $4::int)', [
        afterExpiryIso,
        60,
        10,
        300,
      ])
    ).rows[0].res;
    const expectedReclaimed = [s1, s2, s3].filter((id) => id !== markedId).sort();
    assert.deepEqual(
      afterExpiry.map((c) => c.studentId).sort(),
      expectedReclaimed,
    );
  });
});

describe('dispatchDueReminders batching, timeouts, concurrency, budget, and pool reuse', () => {
  const makeCandidate = (studentId, overrides = {}) => ({
    studentId,
    exam: 'neetpg',
    reminder: '08:30',
    reminderTz: 'Asia/Kolkata',
    reminderChannel: 'email',
    lastRemindedOn: null,
    targetSitting: null,
    dailyMinutes: 60,
    dailySize: 20,
    dailyDoneToday: 2,
    dueNow: 5,
    pushSubscriptions: [],
    ...overrides,
  });

  it('batches authDb lookup and mark_reminded_batch into 1 query each regardless of student count', async () => {
    const now = new Date('2027-03-10T03:15:00Z'); // 08:45 IST
    const s1 = crypto.randomUUID();
    const s2 = crypto.randomUUID();
    const s3 = crypto.randomUUID();
    const sAnon = crypto.randomUUID();
    const sPush = crypto.randomUUID();

    const candidates = [
      makeCandidate(s1),
      makeCandidate(s2),
      makeCandidate(s3),
      makeCandidate(sAnon),
      makeCandidate(sPush, {
        reminderChannel: 'push',
        pushSubscriptions: [{endpoint: 'https://push.example/1', p256dh: 'key1', auth: 'auth1'}],
      }),
    ];

    const reviewQueries = [];
    const authQueries = [];
    const sentEmails = [];
    const sentPushes = [];

    const reviewDb = {
      async query(sql, params) {
        reviewQueries.push({sql, params});
        if (sql.includes('traps.claim_reminder_candidates')) {
          return {rows: [{r: candidates}]};
        }
        if (sql.includes('traps.mark_reminded_batch')) {
          return {rows: [{updated: params[0].length}]};
        }
        throw new Error(`Unexpected reviewDb query: ${sql}`);
      },
    };

    const authDb = {
      async query(sql, params) {
        authQueries.push({sql, params});
        return {
          rows: [
            {id: s1, email: 's1@example.com', isAnonymous: false, emailVerified: true},
            {id: s2, email: 's2@example.com', isAnonymous: false, emailVerified: true},
            {id: s3, email: 's3@example.com', isAnonymous: false, emailVerified: false},
            {id: sAnon, email: 'anon@guest.recall.invalid', isAnonymous: true, emailVerified: true},
            {id: sPush, email: 'spush@example.com', isAnonymous: false, emailVerified: true},
          ],
        };
      },
    };

    const mailer = {
      async sendMail(msg) {
        sentEmails.push(msg.to);
      },
    };

    const fetchFn = async (url, init) => {
      sentPushes.push({url, hasSignal: Boolean(init?.signal)});
      return new Response('ok', {status: 200});
    };

    const summary = await runReminderDispatch(
      {
        authDb,
        reviewDb,
        mailer,
        from: 'noreply@recall.example',
        origin: 'https://recall.example',
        pushWebhookUrl: 'https://webhook.example/push',
        pushWebhookToken: 'tok-123',
        fetchFn,
      },
      {now, windowMinutes: 60},
    );

    assert.deepEqual(summary, {checked: 5, sent: 3, skipped: 2, errors: 0});
    assert.equal(authQueries.length, 1, 'authDb lookup must run once per batch (no N+1)');
    assert.match(authQueries[0].sql, /where id = any\(\$1::uuid\[\]\)/i);
    assert.equal(reviewQueries.length, 2, 'reviewDb must run 1 candidate query + 1 batch mark query');
    assert.match(reviewQueries[1].sql, /traps\.mark_reminded_batch/);
    assert.equal(reviewQueries[1].params[0].length, 3);
    assert.deepEqual(sentEmails.sort(), ['s1@example.com', 's2@example.com']);
    assert.equal(sentPushes.length, 1);
    assert.equal(sentPushes[0].hasSignal, true);
  });

  it('aborts stalled push webhooks via AbortSignal.timeout without blocking other deliveries', async () => {
    const now = new Date('2027-03-10T03:15:00Z');
    const sSlow = crypto.randomUUID();
    const sFast = crypto.randomUUID();

    const candidates = [
      makeCandidate(sSlow, {
        reminderChannel: 'push',
        pushSubscriptions: [{endpoint: 'https://push.example/slow', p256dh: 'k', auth: 'a'}],
      }),
      makeCandidate(sFast, {
        reminderChannel: 'push',
        pushSubscriptions: [{endpoint: 'https://push.example/fast', p256dh: 'k', auth: 'a'}],
      }),
    ];

    const marked = [];
    const reviewDb = {
      async query(sql, params) {
        if (sql.includes('traps.claim_reminder_candidates')) return {rows: [{r: candidates}]};
        if (sql.includes('traps.mark_reminded_batch')) {
          marked.push(...params[0]);
          return {rows: [{updated: params[0].length}]};
        }
        return {rows: []};
      },
    };
    const authDb = {
      async query() {
        return {
          rows: [
            {id: sSlow, email: 'slow@example.com', isAnonymous: false, emailVerified: true},
            {id: sFast, email: 'fast@example.com', isAnonymous: false, emailVerified: true},
          ],
        };
      },
    };

    const fetchFn = async (_url, init) => {
      const body = JSON.parse(init.body);
      assert.ok(init.signal instanceof AbortSignal, 'push fetch must pass an AbortSignal');
      if (body.subscription.endpoint.endsWith('/slow')) {
        return new Promise((_resolve, reject) => {
          const keepAlive = setTimeout(() => {}, 500);
          init.signal.addEventListener(
            'abort',
            () => {
              clearTimeout(keepAlive);
              reject(init.signal.reason);
            },
            {once: true},
          );
        });
      }
      return new Response('ok', {status: 200});
    };

    const summary = await runReminderDispatch(
      {
        authDb,
        reviewDb,
        mailer: null,
        from: null,
        origin: 'https://recall.example',
        pushWebhookUrl: 'https://webhook.example/push',
        fetchFn,
      },
      {now, windowMinutes: 60, pushTimeoutMs: 60, concurrency: 2},
    );

    assert.deepEqual(summary, {checked: 2, sent: 1, skipped: 0, errors: 1});
    assert.deepEqual(marked, [sFast]);
  });

  it('enforces bounded concurrency and soft execution time budget guard', async () => {
    const now = new Date('2027-03-10T03:15:00Z');
    const ids = Array.from({length: 6}, () => crypto.randomUUID());
    const candidates = ids.map((id) => makeCandidate(id));

    let inFlight = 0;
    let maxInFlight = 0;
    let fakeClock = 1000;
    const marked = [];

    const reviewDb = {
      async query(sql, params) {
        if (sql.includes('traps.claim_reminder_candidates')) return {rows: [{r: candidates}]};
        if (sql.includes('traps.mark_reminded_batch')) {
          marked.push(...params[0]);
          return {rows: [{updated: params[0].length}]};
        }
        return {rows: []};
      },
    };
    const authDb = {
      async query() {
        return {
          rows: ids.map((id, i) => ({
            id,
            email: `u${i}@example.com`,
            isAnonymous: false,
            emailVerified: true,
          })),
        };
      },
    };
    const mailer = {
      async sendMail() {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((r) => setTimeout(r, 10));
        // Advance fake clock so after the first 2 deliveries the soft budget (150ms) is reached
        fakeClock += 100;
        inFlight -= 1;
      },
    };

    const summary = await runReminderDispatch(
      {
        authDb,
        reviewDb,
        mailer,
        from: 'noreply@recall.example',
        origin: 'https://recall.example',
        nowMs: () => fakeClock,
      },
      {now, windowMinutes: 60, concurrency: 2, budgetMs: 100},
    );

    assert.ok(maxInFlight <= 2, `Expected maxInFlight <= 2, got ${maxInFlight}`);
    assert.equal(summary.checked, 6);
    assert.equal(summary.sent, 2);
    assert.equal(summary.skipped, 4);
    assert.equal(summary.errors, 0);
    assert.equal(marked.length, 2);
  });

  it('reuses authDb, reviewDb, and mailer across invocations via createReminderRuntimeCache and matches lib/reminders.ts contracts', () => {
    let authCreated = 0;
    let reviewCreated = 0;
    let mailerCreated = 0;

    const cache = createReminderRuntimeCache({
      createAuthPool: () => ({id: ++authCreated, async query() { return {rows: []}; }}),
      createReviewPool: () => ({id: ++reviewCreated, async query() { return {rows: []}; }}),
      createMailer: () => ({id: ++mailerCreated, async sendMail() {}}),
    });

    const cfg = {
      authDb: 'postgres://auth@localhost/db',
      reviewDb: 'postgres://review@localhost/db',
      smtp: 'smtp://localhost:1025',
      localMail: true,
    };

    const first = cache.get(cfg);
    const second = cache.get(cfg);
    assert.strictEqual(first.authDb, second.authDb);
    assert.strictEqual(first.reviewDb, second.reviewDb);
    assert.strictEqual(first.mailer, second.mailer);
    assert.equal(authCreated, 1);
    assert.equal(reviewCreated, 1);
    assert.equal(mailerCreated, 1);

    // Contract assertions on lib/reminders.ts
    const remindersSrc = readFileSync('lib/reminders.ts', 'utf8');
    assert.match(remindersSrc, /createReminderRuntimeCache/);
    assert.match(remindersSrc, /runReminderDispatch/);
    assert.match(remindersSrc, /pool:\s*true/);
    assert.match(remindersSrc, /maxConnections:\s*DEFAULT_CONCURRENCY/);
    assert.match(remindersSrc, /connectionTimeout:\s*\d+/);
    assert.match(remindersSrc, /greetingTimeout:\s*\d+/);
    assert.match(remindersSrc, /socketTimeout:\s*\d+/);
    assert.doesNotMatch(remindersSrc, /\.end\(\)/, 'lib/reminders.ts must not close reusable pools per invocation');
  });

  it('skips disabled and anonymous accounts for push reminders via a single batched authDb query', async () => {
    const now = new Date('2027-03-10T03:15:00Z');
    const sActive = crypto.randomUUID();
    const sAnon = crypto.randomUUID();
    const sDisabled = crypto.randomUUID();

    const candidates = [
      makeCandidate(sActive, {
        reminderChannel: 'push',
        pushSubscriptions: [{endpoint: 'https://push.example/active', p256dh: 'k1', auth: 'a1'}],
      }),
      makeCandidate(sAnon, {
        reminderChannel: 'push',
        pushSubscriptions: [{endpoint: 'https://push.example/anon', p256dh: 'k2', auth: 'a2'}],
      }),
      makeCandidate(sDisabled, {
        reminderChannel: 'push',
        pushSubscriptions: [{endpoint: 'https://push.example/disabled', p256dh: 'k3', auth: 'a3'}],
      }),
    ];

    const authQueries = [];
    const sentEndpoints = [];
    const marked = [];

    const reviewDb = {
      async query(sql, params) {
        if (sql.includes('traps.claim_reminder_candidates')) return {rows: [{r: candidates}]};
        if (sql.includes('traps.mark_reminded_batch')) {
          marked.push(...params[0]);
          return {rows: [{updated: params[0].length}]};
        }
        return {rows: []};
      },
    };
    const authDb = {
      async query(sql, params) {
        authQueries.push({sql, params});
        // sDisabled is filtered out by `"disabledAt" is null`
        return {
          rows: [
            {id: sActive, email: 'active@example.com', isAnonymous: false, emailVerified: false},
            {id: sAnon, email: 'anon@guest.recall.invalid', isAnonymous: true, emailVerified: true},
          ],
        };
      },
    };
    const fetchFn = async (_url, init) => {
      sentEndpoints.push(JSON.parse(init.body).subscription.endpoint);
      return new Response('ok', {status: 200});
    };

    const summary = await runReminderDispatch(
      {
        authDb,
        reviewDb,
        mailer: null,
        from: null,
        origin: 'https://recall.example',
        pushWebhookUrl: 'https://webhook.example/push',
        fetchFn,
      },
      {now, windowMinutes: 60},
    );

    assert.equal(authQueries.length, 1);
    assert.deepEqual(authQueries[0].params[0].sort(), [sActive, sAnon, sDisabled].sort());
    assert.deepEqual(sentEndpoints, ['https://push.example/active']);
    assert.deepEqual(marked, [sActive]);
    assert.deepEqual(summary, {checked: 3, sent: 1, skipped: 2, errors: 0});
  });

  it('truncates oversized pushSubscriptions, bounds peak in-flight webhook concurrency, and checks budgetMs before each push POST', async () => {
    const now = new Date('2027-03-10T03:15:00Z');
    const sPush = crypto.randomUUID();
    const oversizedSubs = Array.from({length: 50}, (_, i) => ({
      endpoint: `https://push.example/sub/${i + 1}`,
      p256dh: `key-${i + 1}`,
      auth: `auth-${i + 1}`,
    }));

    const candidates = [
      makeCandidate(sPush, {
        reminderChannel: 'push',
        pushSubscriptions: oversizedSubs,
      }),
    ];

    let inFlight = 0;
    let peakInFlight = 0;
    let totalCalls = 0;
    let fakeClock = 0;

    const reviewDb = {
      async query(sql, params) {
        if (sql.includes('traps.claim_reminder_candidates')) return {rows: [{r: candidates}]};
        if (sql.includes('traps.mark_reminded_batch')) return {rows: [{updated: params[0].length}]};
        return {rows: []};
      },
    };
    const authDb = {
      async query() {
        return {
          rows: [{id: sPush, email: 'push@example.com', isAnonymous: false, emailVerified: true}],
        };
      },
    };
    const fetchFn = async () => {
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      totalCalls += 1;
      await new Promise((r) => setTimeout(r, 5));
      fakeClock += 40;
      inFlight -= 1;
      return new Response('ok', {status: 200});
    };

    // With budgetMs=100 and 40ms per call, at most 3 calls fit before budget exhaustion, and never more than MAX_PUSH_SUBSCRIPTIONS_PER_STUDENT
    const summary = await runReminderDispatch(
      {
        authDb,
        reviewDb,
        mailer: null,
        from: null,
        origin: 'https://recall.example',
        pushWebhookUrl: 'https://webhook.example/push',
        fetchFn,
        nowMs: () => fakeClock,
      },
      {now, windowMinutes: 60, concurrency: 1, budgetMs: 100},
    );

    assert.equal(peakInFlight, 1, 'push webhook fan-out must stay within concurrency=1');
    assert.equal(totalCalls, 3, 'budgetMs must halt remaining push POSTs mid-student');
    assert.ok(totalCalls <= MAX_PUSH_SUBSCRIPTIONS_PER_STUDENT);
    assert.deepEqual(summary, {checked: 1, sent: 1, skipped: 0, errors: 0});
  });

  it('PGlite + loopback webhook end-to-end: 200 push registrations stay capped, peakInFlight <= concurrency, and victim email is delivered', async (t) => {
    const db = new PGlite();
    t.after(() => db.close());
    await loadMigrations(db);

    const {itemIds, conceptIds} = await seedPublishedQuestions(db, 10);
    const today = (await db.query('select traps.today()::text as d')).rows[0].d;
    const now = new Date('2027-03-10T03:15:00Z'); // 08:45 IST

    const attackerId = await mkStudent(db);
    const victimId = await mkStudent(db);

    const asStudent = async (userId, expr, args = []) =>
      db.transaction(async (tx) => {
        await tx.exec('set local role recall_web');
        await tx.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({sub: userId}),
        ]);
        return tx.query(`select ${expr} as res`, args);
      });

    for (let i = 1; i <= 200; i++) {
      await asStudent(attackerId, 'traps.save_push_subscription($1, $2, $3)', [
        `https://example.invalid/push/${i}`,
        'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFg',
        'tBHItJI5svbpC7-H2_a0qw',
      ]);
    }

    const storedCount = (
      await db.query('select count(*)::int as c from traps.push_subscriptions where student_id = $1', [
        attackerId,
      ])
    ).rows[0].c;
    assert.ok(
      storedCount <= MAX_PUSH_SUBSCRIPTIONS_PER_STUDENT,
      `Expected storedCount <= ${MAX_PUSH_SUBSCRIPTIONS_PER_STUDENT}, got ${storedCount}`,
    );

    await db.query(
      `insert into traps.prefs(student_id, exam, reminder, reminder_tz, reminder_enabled, reminder_channel)
       values
         ($1, 'neetpg', '08:30', 'Asia/Kolkata', true, 'push'),
         ($2, 'neetpg', '08:30', 'Asia/Kolkata', true, 'email')`,
      [attackerId, victimId],
    );
    for (const sid of [attackerId, victimId]) {
      await db.query(
        `insert into traps.item_schedule(student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
         values($1, $2, $3, 1, $4::date, 0, 1, now() - interval '2 days')`,
        [sid, itemIds[0], conceptIds[0], today],
      );
    }

    let inFlight = 0;
    let peakInFlight = 0;
    let pushRequests = 0;
    const server = createServer((req, res) => {
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      pushRequests += 1;
      req.resume();
      req.on('end', () => {
        setTimeout(() => {
          inFlight -= 1;
          res.writeHead(200, {'content-type': 'application/json'});
          res.end('{"ok":true}');
        }, 5);
      });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const {port} = server.address();
    const loopbackUrl = `http://127.0.0.1:${port}/push`;

    const reviewDb = {
      query: (sql, params) =>
        db.transaction(async (tx) => {
          await tx.exec('set local role recall_web');
          return tx.query(sql, params);
        }),
    };
    const authDb = {
      async query() {
        return {
          rows: [
            {id: attackerId, email: 'attacker@example.com', isAnonymous: false, emailVerified: true},
            {id: victimId, email: 'victim@example.com', isAnonymous: false, emailVerified: true},
          ],
        };
      },
    };
    const sentEmails = [];
    const mailer = {
      async sendMail(msg) {
        sentEmails.push(msg.to);
      },
    };

    const summary = await runReminderDispatch(
      {
        authDb,
        reviewDb,
        mailer,
        from: 'noreply@recall.example',
        origin: 'https://recall.example',
        pushWebhookUrl: loopbackUrl,
      },
      {now, windowMinutes: 60, concurrency: 1, budgetMs: 120, pushTimeoutMs: 5000},
    );

    assert.equal(storedCount, MAX_PUSH_SUBSCRIPTIONS_PER_STUDENT);
    assert.ok(peakInFlight <= 1, `Expected peakInFlight <= 1, got ${peakInFlight}`);
    assert.ok(
      pushRequests <= MAX_PUSH_SUBSCRIPTIONS_PER_STUDENT,
      `Expected pushRequests <= ${MAX_PUSH_SUBSCRIPTIONS_PER_STUDENT}, got ${pushRequests}`,
    );
    assert.deepEqual(sentEmails, ['victim@example.com']);
    assert.equal(summary.sent, 2);
    assert.equal(summary.errors, 0);
  });

  it('sends zero duplicate reminders across two overlapping runReminderDispatch runs', async (t) => {
    const db = new PGlite();
    t.after(() => db.close());
    await loadMigrations(db);

    const {itemIds, conceptIds} = await seedPublishedQuestions(db, 10);
    const today = (await db.query('select traps.today()::text as d')).rows[0].d;
    const now = new Date('2027-03-10T03:15:00Z'); // 08:45 IST

    const s1 = await mkStudent(db);
    const s2 = await mkStudent(db);
    const s3 = await mkStudent(db);
    const s4 = await mkStudent(db);

    for (const sid of [s1, s2, s3, s4]) {
      await db.query(
        `insert into traps.prefs(student_id, exam, reminder, reminder_tz, reminder_enabled, reminder_channel)
         values ($1, 'neetpg', '08:30', 'Asia/Kolkata', true, 'email')`,
        [sid],
      );
      await db.query(
        `insert into traps.item_schedule(student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
         values ($1, $2, $3, 1, $4::date, 0, 1, now() - interval '2 days')`,
        [sid, itemIds[0], conceptIds[0], today],
      );
    }

    const reviewDb = {
      query: (sql, params) =>
        db.transaction(async (tx) => {
          await tx.exec('set local role recall_web');
          return tx.query(sql, params);
        }),
    };
    const authDb = {
      async query() {
        return {
          rows: [s1, s2, s3, s4].map((id, i) => ({
            id,
            email: `student${i + 1}@example.com`,
            isAnonymous: false,
            emailVerified: true,
          })),
        };
      },
    };

    const sentEmails = [];
    const mailer = {
      async sendMail(msg) {
        await new Promise((r) => setTimeout(r, 25));
        sentEmails.push(msg.to);
      },
    };

    const [runA, runB] = await Promise.all([
      runReminderDispatch(
        {authDb, reviewDb, mailer, from: 'noreply@recall.example', origin: 'https://recall.example'},
        {now, windowMinutes: 60, batchLimit: 2, concurrency: 2},
      ),
      runReminderDispatch(
        {authDb, reviewDb, mailer, from: 'noreply@recall.example', origin: 'https://recall.example'},
        {now, windowMinutes: 60, batchLimit: 2, concurrency: 2},
      ),
    ]);

    assert.equal(runA.sent + runB.sent, 4);
    assert.equal(sentEmails.length, 4);
    assert.equal(new Set(sentEmails).size, 4, 'overlapping runs must send zero duplicate reminders');
    assert.equal(runA.errors + runB.errors, 0);

    // Confirm leases are cleared and last_reminded_on is persisted for all 4 students
    const prefs = (
      await db.query(
        'select last_reminded_on::text as d, reminder_claimed_until from traps.prefs where student_id = any($1::uuid[])',
        [[s1, s2, s3, s4]],
      )
    ).rows;
    assert.ok(prefs.every((p) => p.d === '2027-03-10' && p.reminder_claimed_until === null));
  });

  it('bounds stalled SMTP calls within budgetMs and persists fast checkpoints before budget expiry', async () => {
    const now = new Date('2027-03-10T03:15:00Z');
    const sFast = crypto.randomUUID();
    const sSlow = crypto.randomUUID();
    const candidates = [makeCandidate(sFast), makeCandidate(sSlow)];

    const markTimestamps = [];
    const markedIds = [];
    const t0 = Date.now();

    const reviewDb = {
      async query(sql, params) {
        if (sql.includes('traps.claim_reminder_candidates')) return {rows: [{r: candidates}]};
        if (sql.includes('traps.mark_reminded_batch')) {
          markTimestamps.push(Date.now() - t0);
          markedIds.push(...params[0]);
          return {rows: [{updated: params[0].length}]};
        }
        return {rows: []};
      },
    };
    const authDb = {
      async query() {
        return {
          rows: [
            {id: sFast, email: 'fast@example.com', isAnonymous: false, emailVerified: true},
            {id: sSlow, email: 'slow@example.com', isAnonymous: false, emailVerified: true},
          ],
        };
      },
    };
    const mailer = {
      async sendMail(msg) {
        if (msg.to === 'slow@example.com') {
          await new Promise((r) => setTimeout(r, 800));
          return;
        }
        await new Promise((r) => setTimeout(r, 15));
      },
    };

    const budgetMs = 200;
    const summary = await runReminderDispatch(
      {authDb, reviewDb, mailer, from: 'noreply@recall.example', origin: 'https://recall.example'},
      {now, windowMinutes: 60, concurrency: 2, budgetMs},
    );
    const elapsedMs = Date.now() - t0;

    assert.ok(elapsedMs < budgetMs + 100, `Expected bounded runtime near ${budgetMs}ms, got ${elapsedMs}ms`);
    assert.deepEqual(markedIds, [sFast]);
    assert.equal(markTimestamps.length, 1);
    assert.ok(
      markTimestamps[0] <= budgetMs + 50,
      `Expected checkpoint persisted before budget expiry (${budgetMs}ms), got ${markTimestamps[0]}ms`,
    );
    assert.deepEqual(summary, {checked: 2, sent: 1, skipped: 0, errors: 1});
  });

  it('fans out up to 5 push subscriptions concurrently per student and clips push timeout to remaining delivery budget', async () => {
    const now = new Date('2027-03-10T03:15:00Z');
    const sFanout = crypto.randomUUID();
    const sStalled = crypto.randomUUID();
    const subs = Array.from({length: 5}, (_, i) => ({
      endpoint: `https://push.example/fanout/${i + 1}`,
      p256dh: `k-${i + 1}`,
      auth: `a-${i + 1}`,
    }));
    const candidates = [
      makeCandidate(sFanout, {reminderChannel: 'push', pushSubscriptions: subs}),
      makeCandidate(sStalled, {
        reminderChannel: 'push',
        pushSubscriptions: [{endpoint: 'https://push.example/stalled', p256dh: 'ks', auth: 'as'}],
      }),
    ];

    let inFlightFanout = 0;
    let peakFanout = 0;
    const markedIds = [];
    const t0 = Date.now();

    const reviewDb = {
      async query(sql, params) {
        if (sql.includes('traps.claim_reminder_candidates')) return {rows: [{r: candidates}]};
        if (sql.includes('traps.mark_reminded_batch')) {
          markedIds.push(...params[0]);
          return {rows: [{updated: params[0].length}]};
        }
        return {rows: []};
      },
    };
    const authDb = {
      async query() {
        return {
          rows: [
            {id: sFanout, email: 'fanout@example.com', isAnonymous: false, emailVerified: true},
            {id: sStalled, email: 'stalled@example.com', isAnonymous: false, emailVerified: true},
          ],
        };
      },
    };
    const fetchFn = async (_url, init) => {
      const body = JSON.parse(init.body);
      if (body.subscription.endpoint.includes('/stalled')) {
        return new Promise((_resolve, reject) => {
          const timer = setTimeout(() => {}, 2000);
          timer.unref?.();
          init.signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              reject(init.signal.reason);
            },
            {once: true},
          );
        });
      }
      inFlightFanout += 1;
      peakFanout = Math.max(peakFanout, inFlightFanout);
      await new Promise((r) => setTimeout(r, 30));
      inFlightFanout -= 1;
      return new Response('ok', {status: 200});
    };

    const budgetMs = 200;
    const summary = await runReminderDispatch(
      {
        authDb,
        reviewDb,
        mailer: null,
        from: null,
        origin: 'https://recall.example',
        pushWebhookUrl: 'https://webhook.example/push',
        fetchFn,
      },
      {now, windowMinutes: 60, concurrency: 5, pushTimeoutMs: 5000, budgetMs},
    );
    const elapsedMs = Date.now() - t0;

    assert.equal(peakFanout, 5, `Expected 5 concurrent push requests per student, got ${peakFanout}`);
    assert.ok(elapsedMs < budgetMs + 100, `Expected clipped push timeout within ${budgetMs}ms, got ${elapsedMs}ms`);
    assert.deepEqual(markedIds, [sFanout]);
    assert.deepEqual(summary, {checked: 2, sent: 1, skipped: 0, errors: 1});
  });

  it('flushes mark_reminded_batch incrementally in batches during worker execution', async () => {
    const now = new Date('2027-03-10T03:15:00Z');
    const ids = Array.from({length: 5}, () => crypto.randomUUID());
    const candidates = ids.map((id) => makeCandidate(id));
    const flushBatchSizes = [];

    const reviewDb = {
      async query(sql, params) {
        if (sql.includes('traps.claim_reminder_candidates')) return {rows: [{r: candidates}]};
        if (sql.includes('traps.mark_reminded_batch')) {
          flushBatchSizes.push(params[0].length);
          return {rows: [{updated: params[0].length}]};
        }
        return {rows: []};
      },
    };
    const authDb = {
      async query() {
        return {
          rows: ids.map((id, i) => ({
            id,
            email: `batch${i}@example.com`,
            isAnonymous: false,
            emailVerified: true,
          })),
        };
      },
    };
    const mailer = {
      async sendMail() {
        await new Promise((r) => setTimeout(r, 5));
      },
    };

    const summary = await runReminderDispatch(
      {authDb, reviewDb, mailer, from: 'noreply@recall.example', origin: 'https://recall.example'},
      {now, windowMinutes: 60, concurrency: 1, checkpointBatchSize: 2},
    );

    assert.deepEqual(flushBatchSizes, [2, 2, 1]);
    assert.deepEqual(summary, {checked: 5, sent: 5, skipped: 0, errors: 0});
  });
});
