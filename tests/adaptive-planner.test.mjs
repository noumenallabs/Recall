import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {describe, it, test} from 'node:test';
import {addDaysIso, computeMissedDays} from '../lib/countdown-planner.mjs';
import {
  buildReminderMessage,
  isReminderDue,
  isValidTimeZone,
  localDateTimeInTz,
} from '../lib/reminder-schedule.mjs';

async function loadMigrations(db) {
  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  const files = (await readdir('postgres/migrations'))
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }
}

describe('reminder-schedule unit logic', () => {
  it('validates IANA timezones and converts UTC timestamps accurately', () => {
    assert.equal(isValidTimeZone('Asia/Kolkata'), true);
    assert.equal(isValidTimeZone('America/New_York'), true);
    assert.equal(isValidTimeZone('Not/A_Zone'), false);
    assert.equal(isValidTimeZone(''), false);

    // 2027-03-10T03:05:00Z is 08:35 in Asia/Kolkata (UTC+5:30)
    const local = localDateTimeInTz(new Date('2027-03-10T03:05:00Z'), 'Asia/Kolkata');
    assert.deepEqual(local, {
      localDate: '2027-03-10',
      localMinutes: 8 * 60 + 35,
      localTime: '08:35',
    });
  });

  it('triggers within the local time window, enforces at most once per day, and suppresses when goal is met or nothing is due', () => {
    const now = new Date('2027-03-10T03:15:00Z'); // 08:45 IST
    const base = {
      exam: 'neetpg',
      reminder: '08:30',
      reminderTz: 'Asia/Kolkata',
      lastRemindedOn: null,
      dailyDoneToday: 5,
      dailySize: 20,
      dueNow: 8,
    };

    // Inside window (08:30..09:30 IST)
    assert.deepEqual(isReminderDue(base, now, 60), {
      due: true,
      localDate: '2027-03-10',
      reason: 'due',
    });

    // Already reminded today -> suppressed
    assert.deepEqual(isReminderDue({...base, lastRemindedOn: '2027-03-10'}, now, 60), {
      due: false,
      localDate: '2027-03-10',
      reason: 'already_reminded_today',
    });

    // Reminded yesterday -> allowed today
    assert.equal(isReminderDue({...base, lastRemindedOn: '2027-03-09'}, now, 60).due, true);

    // Daily goal already met -> suppressed
    assert.deepEqual(isReminderDue({...base, dailyDoneToday: 20}, now, 60), {
      due: false,
      localDate: '2027-03-10',
      reason: 'daily_goal_met',
    });

    // No due reviews -> suppressed
    assert.deepEqual(isReminderDue({...base, dueNow: 0}, now, 60), {
      due: false,
      localDate: '2027-03-10',
      reason: 'no_due_questions',
    });

    // Before scheduled time -> suppressed
    const tooEarly = new Date('2027-03-10T02:55:00Z'); // 08:25 IST
    assert.equal(isReminderDue(base, tooEarly, 60).reason, 'outside_window');

    // Message formatting
    const msg = buildReminderMessage(base, 'https://recall.example');
    assert.match(msg.subject, /8 reviews due for NEET-PG/);
    assert.match(msg.body, /15 of 20 left/);
    assert.match(msg.text, /https:\/\/recall\.example\/practice/);
  });

  it('computes consecutive missed days strictly before today', () => {
    assert.equal(computeMissedDays([], '2027-03-10'), 0);
    assert.equal(computeMissedDays([{day: '2027-03-09', answered: 5}], '2027-03-10'), 0);
    // Last active 3 days ago (Mar 7) -> missed Mar 8 and Mar 9 = 2 missed days
    assert.equal(
      computeMissedDays(
        [
          {day: '2027-03-07', answered: 10},
          {day: '2027-03-10', answered: 2},
        ],
        '2027-03-10',
      ),
      2,
    );
    // Capped at 14 days
    assert.equal(computeMissedDays([{day: '2027-01-01', answered: 5}], '2027-03-10'), 14);
  });
});

test('server study_profile, save_planner, adaptive daily quota, push subscriptions, reminders, and delete_my_data', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await loadMigrations(db);

  const mkActor = async (role) => {
    const id = crypto.randomUUID();
    await db.query(
      'insert into gate.members(user_id, role, credential_verified_at) values($1, $2, now())',
      [id, role],
    );
    return id;
  };

  const student = await mkActor('student');
  const agent = await mkActor('agent_service');
  const rev1 = await mkActor('reviewer');
  const rev2 = await mkActor('reviewer');
  const lead = await mkActor('lead_reviewer');

  const as = async (user, expression, args = [], role = 'recall_web') =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({sub: user}),
      ]);
      return tx.query(`select ${expression} as res`, args);
    });

  const asCron = async (expression, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec('set local role recall_web');
      return tx.query(`select ${expression} as res`, args);
    });

  // Seed 30 published questions across 3 concepts via the real release gate
  const concepts = [
    {conceptId: 'MED-plan-1', subject: 'Medicine', title: 'Planner concept 1', aliases: []},
    {conceptId: 'SUR-plan-2', subject: 'Surgery', title: 'Planner concept 2', aliases: []},
    {conceptId: 'PAT-plan-3', subject: 'Pathology', title: 'Planner concept 3', aliases: []},
  ];
  const entries = concepts.flatMap((c) => [
    {
      kind: 'note',
      tier: 'C',
      body: {itemId: `C-${c.conceptId}`, conceptId: c.conceptId, title: c.title, core: 'Core.', trap: 'Trap.', anchors: []},
    },
    ...Array.from({length: 10}, (_, idx) => {
      const qid = `${c.conceptId}-q${idx + 1}`;
      return {
        kind: 'question',
        tier: 'C',
        body: {
          itemId: qid,
          conceptId: c.conceptId,
          title: `Question ${qid}`,
          stem: `Planner question ${qid}?`,
          options: [0, 1, 2, 3].map((k) => ({text: `Option ${k}`, rationale: `Rationale ${k}`})),
          answerIndex: 1,
          anchors: [],
        },
      };
    }),
  ]);

  await as(agent, 'traps.upsert_concepts($1::jsonb)', [JSON.stringify(concepts)], 'recall_agent');
  await as(agent, 'study_api.import_draft_packet($1, $2::jsonb)', ['planner-fixture', JSON.stringify(entries)], 'recall_agent');
  const drafted = (await db.query('select item_id, version_id from gate.draft_packet_entries')).rows;
  const versions = drafted.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2]) {
      await as(r, 'study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Fixture rationale']);
    }
    await as(lead, 'study_api.attest_rights($1, $2)', [v, 'Fixture rights evidence'], 'recall_lead');
  }
  await as(lead, 'study_api.release($1::uuid[])', [versions], 'recall_lead');

  const publishedQs = (await db.query("select item_id, version_id from traps.published where kind = 'question' order by item_id")).rows;
  const itemIds = publishedQs.map((r) => r.item_id);
  const versionIds = publishedQs.map((r) => r.version_id);
  assert.equal(itemIds.length, 30);

  // Non-students are denied new student RPCs
  await assert.rejects(as(rev1, 'traps.study_profile()'), {code: '42501'});
  await assert.rejects(as(rev1, 'traps.save_planner(null, 60)'), {code: '42501'});
  await assert.rejects(as(rev1, "traps.save_push_subscription('https://push.example/1', '12345678', 'abcdefgh')"), {code: '42501'});
  // Authenticated student session cannot invoke server-only reminder dispatcher RPCs
  await assert.rejects(as(student, 'traps.reminder_candidates()'), {code: '42501'});
  await assert.rejects(as(student, "traps.mark_reminded($1::uuid, current_date)", [student]), {code: '42501'});

  // Default profile before setting a target date uses default daily_size = 20
  const initProfile = (await as(student, 'traps.study_profile()')).rows[0].res;
  assert.equal(initProfile.exam, 'neetpg');
  assert.equal(initProfile.targetSitting, null);
  assert.equal(initProfile.dailyMinutes, 60);
  assert.equal(initProfile.dailyTarget, 20);
  assert.equal(initProfile.reminderTz, 'Asia/Kolkata');
  assert.equal(initProfile.reminderEnabled, false);
  assert.equal(initProfile.hasPushSubscription, false);

  // Save onboarding paper with target date 17 days out (10 effective study days) and 45 min/day
  const today = (await db.query('select traps.today()::text as d')).rows[0].d;
  const target17 = addDaysIso(today, 17);
  const obSaved = (await as(student, 'traps.save_onboarding_paper($1, $2::date, $3)', ['inicet', target17, 45])).rows[0].res;
  assert.equal(obSaved.exam, 'inicet');
  assert.equal(obSaved.targetSitting, target17);
  assert.equal(obSaved.dailyMinutes, 45);

  // Adaptive daily plan: 30 unseen / 10 effective study days = 3 new/day (budget 30)
  const profile1 = (await as(student, 'traps.study_profile()')).rows[0].res;
  assert.equal(profile1.dailyTarget, 3);
  const daily1 = (await as(student, 'traps.daily()')).rows[0].res;
  assert.equal(daily1.size, 3);
  assert.equal(daily1.items.length, 3);

  // Simulate 2 missed days: insert an attempt 3 days ago + 2 due items today
  await db.query(
    `insert into traps.attempts(student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_cleared, created_at)
     values($1, 'MED-plan-1', $2, $3, 0, array[0], false, 'unsure', 'daily', false, clock_timestamp() - interval '3 days')`,
    [student, itemIds[0], versionIds[0]],
  );
  await db.query(
    `insert into traps.item_schedule(student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
     values($1, $2, 'MED-plan-1', 1, traps.today(), 0, 1, clock_timestamp() - interval '3 days'),
           ($1, $3, 'SUR-plan-2', 1, traps.today(), 0, 1, clock_timestamp() - interval '3 days')`,
    [student, itemIds[0], itemIds[1]],
  );

  // Now missedDays = 2 -> effectiveStudyDays = 10 - 2 = 8 -> 28 unseen / 8 = 4 new + 2 due = 6 total
  const profile2 = (await as(student, 'traps.study_profile()')).rows[0].res;
  assert.equal(profile2.missedDays, 2);
  assert.equal(profile2.reviewTarget, 2);
  assert.equal(profile2.newTarget, 4);
  assert.equal(profile2.dailyTarget, 6);

  const prog2 = (await as(student, 'traps.progress()')).rows[0].res;
  assert.equal(prog2.dailySize, 6);
  assert.equal(prog2.missedDays, 2);

  // save_planner updates exam date and daily minutes on server
  const target37 = addDaysIso(today, 37);
  const savedPlan = (await as(student, 'traps.save_planner($1::date, $2)', [target37, 90])).rows[0].res;
  assert.equal(savedPlan.targetSitting, target37);
  assert.equal(savedPlan.dailyMinutes, 90);

  // Set active reminder preferences & push subscription
  await as(student, "traps.set_prefs('inicet', true, '08:30', 'America/New_York', true, 'push')");
  await as(student, "traps.save_push_subscription('https://push.example/sub/1', 'p256dh-key-1234', 'auth-key-1234')");

  const profile3 = (await as(student, 'traps.study_profile()')).rows[0].res;
  assert.equal(profile3.reminder, '08:30');
  assert.equal(profile3.reminderTz, 'America/New_York');
  assert.equal(profile3.reminderEnabled, true);
  assert.equal(profile3.reminderChannel, 'push');
  assert.equal(profile3.hasPushSubscription, true);

  // Switching exam via traps.set_prefs preserves showMarks/reminders and works with exam dates > 2 years ahead
  const targetFar = addDaysIso(today, 900);
  const farSaved = (await as(student, 'traps.save_planner($1::date, $2)', [targetFar, 90])).rows[0].res;
  assert.equal(farSaved.targetSitting, targetFar);
  await as(student, 'traps.set_prefs($1, $2, $3, $4, $5, $6)', [
    'neetpg',
    profile3.showMarks,
    profile3.reminder,
    profile3.reminderTz,
    profile3.reminderEnabled,
    profile3.reminderChannel,
  ]);
  const profileAfterSwitch = (await as(student, 'traps.study_profile()')).rows[0].res;
  assert.equal(profileAfterSwitch.exam, 'neetpg');
  assert.equal(profileAfterSwitch.showMarks, true);
  assert.equal(profileAfterSwitch.reminder, '08:30');
  assert.equal(profileAfterSwitch.reminderTz, 'America/New_York');
  assert.equal(profileAfterSwitch.reminderEnabled, true);
  assert.equal(profileAfterSwitch.reminderChannel, 'push');
  assert.equal(profileAfterSwitch.targetSitting, targetFar);

  // Restore target37 for reminder candidates check below
  await as(student, 'traps.save_planner($1::date, $2)', [target37, 90]);

  // Reminder candidates returns this student with due count and push subscriptions
  const candidates = (await asCron('traps.reminder_candidates()')).rows[0].res;
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].studentId, student);
  assert.equal(candidates[0].dueNow, 2);
  assert.equal(candidates[0].pushSubscriptions.length, 1);

  // mark_reminded marks once per local day
  assert.equal((await asCron('traps.mark_reminded($1::uuid, $2::date)', [student, today])).rows[0].res, true);
  assert.equal((await asCron('traps.mark_reminded($1::uuid, $2::date)', [student, today])).rows[0].res, false);

  // delete_my_data clears planner settings, reminder state, and push subscriptions
  await as(student, 'traps.delete_my_data()');
  const afterDelete = (await as(student, 'traps.study_profile()')).rows[0].res;
  assert.equal(afterDelete.targetSitting, null);
  assert.equal(afterDelete.dailyMinutes, 60);
  assert.equal(afterDelete.reminder, null);
  assert.equal(afterDelete.reminderEnabled, false);
  assert.equal(afterDelete.hasPushSubscription, false);
  const candidatesAfter = (await asCron('traps.reminder_candidates()')).rows[0].res;
  assert.equal(candidatesAfter.length, 0);
});

describe('CountdownPlanner exam toggle and server action validation contracts', () => {
  it('ProgressView passes initialExam={exam} into CountdownPlanner with inline NEET-PG/INI-CET toggle', async () => {
    const progressView = await readFile('components/student/ProgressView.tsx', 'utf8');
    assert.match(progressView, /<CountdownPlanner[\s\S]*initialExam=\{exam\}/);

    const planner = await readFile('components/student/CountdownPlanner.tsx', 'utf8');
    assert.match(planner, /initialExam\?: ExamKey/);
    assert.match(planner, /act\.setExamTrackAction\(nextExam\)/);
    assert.match(planner, />NEET-PG<\/button>|NEET-PG/);
    assert.match(planner, />INI-CET<\/button>|INI-CET/);
  });

  it('student-actions validates exam setup inputs and preserves prefs in setExamTrackAction', async () => {
    const actions = await readFile('app/student-actions.ts', 'utf8');
    assert.match(actions, /export async function saveExamSetupAction/);
    assert.match(actions, /!isValidSittingDate\(input\.targetSitting\)/);
    assert.match(actions, /input\.dailyMinutes<15\|\|input\.dailyMinutes>360/);
    assert.match(actions, /traps\.saveOnboardingPaper\(input\.exam,input\.targetSitting,input\.dailyMinutes(?:,cleanFocus)?\)/);
    assert.match(actions, /traps\.finishOnboarding\('complete'\)/);

    assert.match(actions, /export async function dismissExamSetupAction/);
    assert.match(actions, /traps\.finishOnboarding\('skip'\)/);

    assert.match(actions, /export async function setExamTrackAction/);
    assert.match(actions, /traps\.studyProfile\(\)\)\?\?\(await traps\.studentPrefs\(\)\)/);
    assert.match(actions, /showMarks:current\?\.showMarks\?\?false/);
    assert.match(actions, /reminder:current\?\.reminder\?\?null/);
  });
});

test('inverted planner queries, composite bundles, EXPLAIN plans, and bounded buffer hits', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await loadMigrations(db);

  const mkActor = async (role) => {
    const id = crypto.randomUUID();
    await db.query(
      'insert into gate.members(user_id, role, credential_verified_at) values($1, $2, now())',
      [id, role],
    );
    return id;
  };

  const student = await mkActor('student');
  const freshStudent = await mkActor('student');
  const reviewer = await mkActor('reviewer');

  const as = async (user, expression, args = [], role = 'recall_web') =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({sub: user}),
      ]);
      return tx.query(`select ${expression} as res`, args);
    });

  // Authorization: non-students denied bundle RPCs; internal helpers revoked from recall_web/recall_student
  await assert.rejects(as(reviewer, 'traps.home_bundle(true)'), {code: '42501'});
  await assert.rejects(as(reviewer, 'traps.progress_bundle()'), {code: '42501'});
  await assert.rejects(as(student, 'traps.progress_with_plan($1::uuid, 20, 0)', [student]), {code: '42501'});
  await assert.rejects(as(student, 'traps.home_progress_with_plan($1::uuid, 20)', [student]), {code: '42501'});
  await assert.rejects(as(student, 'traps.progress_home($1::uuid)', [student]), {code: '42501'});
  await assert.rejects(as(student, 'traps.study_profile_with_plan($1::uuid, 20, 20, 20, 0)', [student]), {code: '42501'});
  await assert.rejects(as(student, 'traps.onboarding_state_with_plan($1::uuid, 20)', [student]), {code: '42501'});

  // Seed 20 concepts and 1,000 published questions
  const subjects = ['Medicine', 'Surgery', 'Pathology', 'Pharmacology', 'Anatomy', 'Physiology', 'Biochemistry', 'Microbiology', 'Pediatrics', 'Ophthalmology'];
  for (let c = 0; c < 20; c++) {
    await db.query(
      'insert into traps.concepts(concept_id, subject, title) values($1, $2, $3)',
      [`MED-perf-${c}`, subjects[c % subjects.length], `Perf concept ${c}`],
    );
  }
  const itemIds = [];
  const versionIds = [];
  const conceptIds = [];
  for (let i = 0; i < 1000; i++) {
    const itemId = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    const conceptId = `MED-perf-${i % 20}`;
    itemIds.push(itemId);
    versionIds.push(versionId);
    conceptIds.push(conceptId);
    const body = {
      itemId: `PERF-q${i}`,
      conceptId,
      title: `Perf Q${i}`,
      stem: `Clinical vignette ${i}. `.repeat(10),
      options: [0, 1, 2, 3].map((k) => ({text: `Option ${k}`, rationale: `Rationale ${k}`})),
      answerIndex: 1,
      anchors: [],
    };
    await db.query("insert into gate.items(id, kind, tier, purpose) values($1, 'question', 'C', 'normal')", [itemId]);
    await db.query('insert into gate.versions(id, item_id, body) values($1, $2, $3::jsonb)', [versionId, itemId, JSON.stringify(body)]);
    await db.query("insert into traps.published(item_id, kind, concept_id, body, version_id) values($1, 'question', $2, $3::jsonb, $4)", [itemId, conceptId, JSON.stringify(body), versionId]);
  }

  // Seed 400 attempts across 30 days (days 3..32 ago -> 2 missed days), 195 scheduled + 5 unscheduled attempted
  for (let i = 0; i < 400; i++) {
    const dayAgo = 3 + (i % 30);
    const idx = i % 200;
    const mode = i % 3 === 0 ? 'daily' : 'practice';
    await db.query(
      `insert into traps.attempts(student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_cleared, created_at)
       values($1, $2, $3, $4, 1, array[1], $5, 'sure', $6, false, clock_timestamp() - ($7 || ' days')::interval)`,
      [student, conceptIds[idx], itemIds[idx], versionIds[idx], i % 2 === 0, mode, String(dayAgo)],
    );
  }
  for (let idx = 0; idx < 195; idx++) {
    const dueOffset = idx < 30 ? -1 : idx < 110 ? 5 : 20;
    const intervalDays = idx < 30 ? 1 : idx < 110 ? 7 : 21;
    await db.query(
      `insert into traps.item_schedule(student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
       values($1, $2, $3, $4, traps.today() + $5::int, 2, 0, clock_timestamp() - interval '3 days')`,
      [student, itemIds[idx], conceptIds[idx], intervalDays, dueOffset],
    );
  }
  await db.exec('vacuum analyze');

  // Helper to verify bundle parity with standalone RPCs
  const assertBundleParity = async (label) => {
    const [
      homeTrue,
      homeFalse,
      progBundle,
      trapSummary,
      prog,
      home,
      act7,
      act60,
      ob,
      queues,
      resolvedIssues,
      overview,
      settingsCounts,
      readiness,
      profile,
      recentMocks,
    ] = await Promise.all([
      as(student, 'traps.home_bundle(true)').then((r) => r.rows[0].res),
      as(student, 'traps.home_bundle(false)').then((r) => r.rows[0].res),
      as(student, 'traps.progress_bundle()').then((r) => r.rows[0].res),
      as(student, 'traps.today_trap_summary()').then((r) => r.rows[0].res),
      as(student, 'traps.progress()').then((r) => r.rows[0].res),
      as(student, 'traps.home()').then((r) => r.rows[0].res),
      as(student, 'traps.activity(7)').then((r) => r.rows[0].res),
      as(student, 'traps.activity(60)').then((r) => r.rows[0].res),
      as(student, 'traps.onboarding_state()').then((r) => r.rows[0].res),
      as(student, 'traps.queue_counts()').then((r) => r.rows[0].res),
      as(student, 'traps.resolved_issues_count()').then((r) => r.rows[0].res),
      as(student, 'traps.overview()').then((r) => r.rows[0].res),
      as(student, 'traps.settings_counts()').then((r) => r.rows[0].res),
      as(student, 'traps.subject_readiness()').then((r) => r.rows[0].res),
      as(student, 'traps.study_profile()').then((r) => r.rows[0].res),
      as(student, 'traps.recent_mocks(20)').then((r) => r.rows[0].res),
    ]);

    const slimProg = {
      dailySize: prog.dailySize,
      answered: prog.answered > 0 ? 1 : 0,
      recheckOpen: prog.recheckOpen,
      baseline: prog.baseline
        ? {
            finishedAt: prog.baseline.finishedAt,
            total: prog.baseline.total,
            answered: prog.baseline.finishedAt ? prog.baseline.total : prog.baseline.answered,
          }
        : null,
      isRestDay: false,
    };

    const slimHome = {
      today: home.today,
      dueNow: home.dueNow,
      register: home.register,
      blindSpots: home.blindSpots,
      missReasons: home.missReasons,
    };

    assert.deepEqual(homeTrue, {trapSummary, progress: slimProg, home, activity: act7, onboarding: ob, queues, resolvedIssues, profile}, `${label}: home_bundle(true) mismatch`);
    assert.deepEqual(homeFalse, {trapSummary, progress: slimProg, home, activity: act7, onboarding: null, queues, resolvedIssues, profile}, `${label}: home_bundle(false) mismatch`);
    for (const omitted of ['pacing', 'subjects', 'retention', 'streak', 'dueToday', 'recheck', 'comparison']) {
      assert.equal(omitted in homeTrue.progress, false, `${label}: home_bundle(true).progress must omit ${omitted}`);
    }
    assert.deepEqual(
      progBundle,
      {progress: prog, home: slimHome, onboarding: ob, conceptCount: settingsCounts.conceptCount, activity: act60, readiness, profile, recentMocks},
      `${label}: progress_bundle() mismatch`,
    );
    assert.equal('overview' in progBundle, false, `${label}: progress_bundle() must omit overview`);
    assert.equal('paper' in progBundle.home, false, `${label}: progress_bundle().home must omit paper`);
    assert.equal('forecast' in progBundle.home, false, `${label}: progress_bundle().home must omit forecast`);
    assert.equal(progBundle.conceptCount, overview.concepts.length, `${label}: conceptCount must match overview.concepts.length`);
  };

  // 0. Parity for an empty student account
  {
    const [freshProgBundle, freshHome, freshCounts] = await Promise.all([
      as(freshStudent, 'traps.progress_bundle()').then((r) => r.rows[0].res),
      as(freshStudent, 'traps.home()').then((r) => r.rows[0].res),
      as(freshStudent, 'traps.settings_counts()').then((r) => r.rows[0].res),
    ]);
    assert.equal(freshProgBundle.conceptCount, freshCounts.conceptCount);
    assert.equal(freshProgBundle.conceptCount, 0);
    assert.equal('overview' in freshProgBundle, false);
    assert.equal('paper' in freshProgBundle.home, false);
    assert.equal('forecast' in freshProgBundle.home, false);
    assert.deepEqual(freshProgBundle.home, {
      today: freshHome.today,
      dueNow: freshHome.dueNow,
      register: freshHome.register,
      blindSpots: freshHome.blindSpots,
      missReasons: freshHome.missReasons,
    });
  }

  // 1. Parity with null target_sitting
  await assertBundleParity('null target_sitting');

  // 2. Parity with active target_sitting (60 days out, 60 min/day)
  // 1000 published - 195 scheduled - 5 unscheduled attempted = 800 unseen; missedDays = 2;
  // baseStudyDays = 53 -> effectiveDays = 51; budget = 40; reviewCap = 24; dueNow = 30 -> reviewTarget = 24;
  // remainingBudget = 16; requiredNew = ceil(800/51) = 16 -> newTarget = 16; dailyTarget = 40.
  const today = (await db.query('select traps.today()::text as d')).rows[0].d;
  await as(student, 'traps.save_planner($1::date, $2)', [addDaysIso(today, 60), 60]);
  const activePlan = (await db.query('select * from traps.adaptive_daily_plan($1)', [student])).rows[0];
  assert.deepEqual(activePlan, {
    daily_target: 40,
    review_target: 24,
    new_target: 16,
    missed_days: 2,
    has_plan: true,
    explicit_review_cap: null,
    explicit_new_cap: null,
    is_rest_day: false,
  });
  await assertBundleParity('active target_sitting');

  // 3. Buffer window boundary (5 days left <= 7 buffer days -> reviewCap = full budget)
  await as(student, 'traps.save_planner($1::date, $2)', [addDaysIso(today, 5), 45]);
  const bufferPlan = (await db.query('select * from traps.adaptive_daily_plan($1)', [student])).rows[0];
  assert.equal(bufferPlan.review_target, 30);
  assert.equal(bufferPlan.new_target, 0);
  assert.equal(bufferPlan.daily_target, 30);

  // Restore 60-day active plan for EXPLAIN & buffer-hit assertions
  await as(student, 'traps.save_planner($1::date, $2)', [addDaysIso(today, 60), 60]);

  // 4. EXPLAIN (ANALYZE, BUFFERS) checks
  const todayStart = (await db.query("select (traps.today()::timestamp at time zone 'Asia/Kolkata') as t")).rows[0].t;
  const winStart = (await db.query("select clock_timestamp() - interval '60 days' as t")).rows[0].t;
  const missedExplain = (
    await db.query(
      `explain (analyze, buffers)
       select (a.created_at at time zone 'Asia/Kolkata')::date
       from traps.attempts a
       where a.student_id = $1
         and a.created_at < $2
         and a.created_at > $3
       order by a.created_at desc
       limit 1`,
      [student, todayStart, winStart],
    )
  ).rows.map((r) => r['QUERY PLAN']).join('\n');
  assert.match(missedExplain, /attempts_student_created_idx/, 'recent_missed_days must use attempts_student_created_idx');
  assert.match(missedExplain, /rows=1(?:\.00)? loops=1/, 'recent_missed_days must read at most 1 row');

  // Verify adaptive_daily_plan() does not contain a full-bank left join from traps.published
  const planFnDef = (await db.query("select pg_get_functiondef('traps.adaptive_daily_plan(uuid)'::regprocedure) as def")).rows[0].def;
  assert.doesNotMatch(planFnDef, /from\s+pub\b[\s\S]*left\s+join/i, 'adaptive_daily_plan must not left-join full published bank');

  // Verify onboarding_state_with_plan() hoists scalar threshold out of HAVING and skips planner when no daily attempts
  const obFnDef = (await db.query("select pg_get_functiondef('traps.onboarding_state_with_plan(uuid,int)'::regprocedure) as def")).rows[0].def;
  assert.doesNotMatch(obFnDef, /having\s+count\(\*\)\s*>=\s*traps\.student_daily_size/i, 'HAVING must use a scalar variable, not call student_daily_size()');

  // Verify progress_bundle() and progress_home() omit overview, gt_logs, entries, gt_rate, studyable_concepts, paper, and forecast
  const progBundleFnDef = (await db.query("select pg_get_functiondef('traps.progress_bundle()'::regprocedure) as def")).rows[0].def;
  assert.match(progBundleFnDef, /my_attempts\s+as\s+materialized/i);
  assert.doesNotMatch(progBundleFnDef, /traps\.overview\(|traps\.home\(|traps\.progress_home\(|traps\.progress_with_plan\(|traps\.subject_readiness\(|traps\.activity\(|gt_logs|traps\.entries|gt_rate|studyable_concepts|\bpaper\b|\bforecast\b/);
  const progHomeFnDef = (await db.query("select pg_get_functiondef('traps.progress_home(uuid)'::regprocedure) as def")).rows[0].def;
  assert.doesNotMatch(progHomeFnDef, /\bpaper\b|\bforecast\b|generate_series|question_selection_kind|question_answer_indices/);

  // Verify bounded shared buffer hits for onboarding_state() and recent_missed_days()
  const parseTopHits = (rows) => {
    const line = rows.map((r) => r['QUERY PLAN']).find((l) => /^\s*Buffers:/.test(l));
    const m = line && /shared hit=(\d+)/.exec(line);
    return m ? Number(m[1]) : Infinity;
  };
  const missedHits = parseTopHits(
    (await db.query('explain (analyze, buffers) select traps.recent_missed_days($1)', [student])).rows,
  );
  assert.ok(missedHits <= 10, `expected recent_missed_days shared hits <= 10, got ${missedHits}`);

  const obExplain = await db.transaction(async (tx) => {
    await tx.exec('set local role recall_web');
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: student})]);
    return tx.query('explain (analyze, buffers) select traps.onboarding_state() as r');
  });
  const obHits = parseTopHits(obExplain.rows);
  assert.ok(obHits < 250, `expected onboarding_state shared hits < 250 (previously 1,833), got ${obHits}`);

  // 5. Instrument adaptive_daily_plan() in a rolled-back transaction to prove exact call counts:
  //    - onboarding_state() with no daily attempts: 0 calls
  //    - onboarding_state() with 30 days of daily attempts: 1 call
  //    - home_bundle(true): 1 call
  //    - progress_bundle(): 1 call
  class RollbackSentinel extends Error {}
  try {
    await db.transaction(async (tx) => {
      await tx.exec(`
        create temp table _plan_calls (n int) on commit drop;
        alter function traps.adaptive_daily_plan(uuid) rename to adaptive_daily_plan_impl;
        create function traps.adaptive_daily_plan(
          p_student uuid,
          out daily_target int,
          out review_target int,
          out new_target int,
          out missed_days int,
          out has_plan boolean,
          out explicit_review_cap int,
          out explicit_new_cap int,
          out is_rest_day boolean
        ) returns record
        language plpgsql volatile security definer set search_path = pg_catalog, gate, traps as $wrap$
        begin
          insert into pg_temp._plan_calls values (1);
          select * into daily_target, review_target, new_target, missed_days, has_plan, explicit_review_cap, explicit_new_cap, is_rest_day
          from traps.adaptive_daily_plan_impl(p_student);
        end;
        $wrap$;
      `);

      const countCalls = async (actorId, expr) => {
        await tx.exec('delete from pg_temp._plan_calls');
        await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: actorId})]);
        await tx.query(`select ${expr}`);
        return (await tx.query('select count(*)::int as c from pg_temp._plan_calls')).rows[0].c;
      };

      assert.equal(await countCalls(freshStudent, 'traps.onboarding_state()'), 0, 'onboarding_state should skip planner when student has no daily attempts');
      assert.equal(await countCalls(student, 'traps.onboarding_state()'), 1, 'onboarding_state should invoke planner once across 30 study days');
      assert.equal(await countCalls(student, 'traps.home_bundle(true)'), 1, 'home_bundle(true) should invoke planner once');
      assert.equal(await countCalls(student, 'traps.progress_bundle()'), 1, 'progress_bundle() should invoke planner once');

      throw new RollbackSentinel();
    });
  } catch (err) {
    if (!(err instanceof RollbackSentinel)) throw err;
  }
});

test('traps.save_push_subscription caps stored endpoints per student and traps.reminder_candidates truncates oversized legacy rows', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await loadMigrations(db);

  const mkStudent = async () => {
    const id = crypto.randomUUID();
    await db.query(
      "insert into gate.members(user_id, role, credential_verified_at) values($1, 'student', now())",
      [id],
    );
    return id;
  };

  const s1 = await mkStudent();
  const s2 = await mkStudent();
  const sLegacy = await mkStudent();

  const asStudent = async (userId, expression, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec('set local role recall_web');
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({sub: userId}),
      ]);
      return tx.query(`select ${expression} as res`, args);
    });

  const asCron = async (expression, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec('set local role recall_web');
      return tx.query(`select ${expression} as res`, args);
    });

  // Register a subscription for s2 first to ensure eviction is strictly scoped per student
  await asStudent(s2, 'traps.save_push_subscription($1, $2, $3)', [
    'https://push.example/other-student',
    'p256dh-other-1234',
    'auth-other-1234',
  ]);

  // Register 12 distinct endpoints for s1; only the 5 newest should remain
  for (let i = 1; i <= 12; i++) {
    await asStudent(s1, 'traps.save_push_subscription($1, $2, $3)', [
      `https://push.example/s1/${String(i).padStart(2, '0')}`,
      `p256dh-key-${i}-1234`,
      `auth-key-${i}-1234`,
    ]);
  }

  const s1Rows = (
    await db.query(
      'select endpoint, p256dh from traps.push_subscriptions where student_id = $1 order by created_at desc, endpoint desc',
      [s1],
    )
  ).rows;
  assert.equal(s1Rows.length, 5, 's1 must be capped at 5 stored push subscriptions');
  assert.deepEqual(
    s1Rows.map((r) => r.endpoint).sort(),
    [
      'https://push.example/s1/08',
      'https://push.example/s1/09',
      'https://push.example/s1/10',
      'https://push.example/s1/11',
      'https://push.example/s1/12',
    ],
  );

  // Refreshing the oldest retained endpoint (08) updates its keys and keeps it when a lexicographically smaller new endpoint arrives
  await asStudent(s1, 'traps.save_push_subscription($1, $2, $3)', [
    'https://push.example/s1/08',
    'p256dh-refreshed-08',
    'auth-refreshed-08',
  ]);
  await asStudent(s1, 'traps.save_push_subscription($1, $2, $3)', [
    'https://aaa.example/new-device',
    'p256dh-new-device',
    'auth-new-device',
  ]);

  const s1AfterRefresh = (
    await db.query(
      'select endpoint, p256dh from traps.push_subscriptions where student_id = $1 order by endpoint',
      [s1],
    )
  ).rows;
  assert.equal(s1AfterRefresh.length, 5);
  assert.ok(
    s1AfterRefresh.some((r) => r.endpoint === 'https://aaa.example/new-device'),
    'newly registered endpoint must be retained even if lexicographically smaller',
  );
  assert.ok(
    s1AfterRefresh.some(
      (r) => r.endpoint === 'https://push.example/s1/08' && r.p256dh === 'p256dh-refreshed-08',
    ),
    'refreshed endpoint must keep updated credentials and avoid eviction',
  );

  // s2's subscription is completely unaffected
  const s2Count = (
    await db.query('select count(*)::int as c from traps.push_subscriptions where student_id = $1', [s2])
  ).rows[0].c;
  assert.equal(s2Count, 1);

  // Pre-existing oversized rows (inserted directly as superuser) are safely truncated to newest 5 by traps.reminder_candidates
  const conceptId = 'MED-push-cap';
  const itemId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  await db.query(
    "insert into traps.concepts(concept_id, subject, title) values($1, 'Medicine', 'Push cap concept')",
    [conceptId],
  );
  await db.query("insert into gate.items(id, kind, tier, purpose) values($1, 'question', 'C', 'normal')", [itemId]);
  await db.query(
    `insert into gate.versions(id, item_id, body)
     values($1::uuid, $2::uuid, jsonb_build_object('itemId', $2::uuid::text, 'conceptId', $3::text, 'title', 'Q', 'stem', 'S?', 'answerIndex', 0, 'options', jsonb_build_array(jsonb_build_object('text', 'A', 'rationale', 'R'))))`,
    [versionId, itemId, conceptId],
  );
  await db.query(
    `insert into traps.published(item_id, version_id, kind, concept_id, body)
     values($1::uuid, $2::uuid, 'question', $3::text, jsonb_build_object('itemId', $1::uuid::text, 'conceptId', $3::text, 'title', 'Q', 'stem', 'S?', 'answerIndex', 0, 'options', jsonb_build_array(jsonb_build_object('text', 'A', 'rationale', 'R'))))`,
    [itemId, versionId, conceptId],
  );
  const today = (await db.query('select traps.today()::text as d')).rows[0].d;
  await db.query(
    `insert into traps.prefs(student_id, exam, reminder, reminder_tz, reminder_enabled, reminder_channel)
     values($1, 'neetpg', '08:30', 'Asia/Kolkata', true, 'push')`,
    [sLegacy],
  );
  await db.query(
    `insert into traps.item_schedule(student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
     values($1, $2, $3, 1, $4::date, 0, 1, now() - interval '2 days')`,
    [sLegacy, itemId, conceptId, today],
  );
  for (let i = 1; i <= 12; i++) {
    await db.query(
      `insert into traps.push_subscriptions(student_id, endpoint, p256dh, auth, created_at)
       values($1, $2, 'p256dh-legacy-key', 'auth-legacy-key', '2027-03-01T00:00:00Z'::timestamptz + ($3 * interval '1 minute'))`,
      [sLegacy, `https://push.example/legacy/${String(i).padStart(2, '0')}`, i],
    );
  }

  const candidates = (await asCron('traps.reminder_candidates()')).rows[0].res;
  const legacyCand = candidates.find((c) => c.studentId === sLegacy);
  assert.ok(legacyCand, 'sLegacy must appear in reminder_candidates');
  assert.equal(legacyCand.pushSubscriptions.length, 5, 'reminder_candidates must truncate pushSubscriptions to 5');
  assert.deepEqual(
    legacyCand.pushSubscriptions.map((s) => s.endpoint),
    [
      'https://push.example/legacy/12',
      'https://push.example/legacy/11',
      'https://push.example/legacy/10',
      'https://push.example/legacy/09',
      'https://push.example/legacy/08',
    ],
  );
});

test('SQL weekly_schedule: save_planner validation, parity with buildCountdownPlan, rest-day zero target, and missed-day exclusion', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await loadMigrations(db);

  // Seed 200 published questions across 2 subjects
  await db.query(
    `insert into traps.concepts(concept_id, subject, title, aliases)
     values ('ANA-w1', 'Anatomy', 'Upper limb', '{}'),
            ('PHY-w1', 'Physiology', 'Renal', '{}')`,
  );
  const itemIds = [];
  const verIds = [];
  const concepts = [];
  for (let i = 0; i < 200; i++) {
    itemIds.push(crypto.randomUUID());
    verIds.push(crypto.randomUUID());
    concepts.push(i % 2 === 0 ? 'ANA-w1' : 'PHY-w1');
  }
  await db.query(
    `insert into gate.items(id, kind, tier, purpose)
     select u.id, 'question', 'C', 'normal' from unnest($1::uuid[]) as u(id)`,
    [itemIds],
  );
  await db.query(
    `insert into gate.versions(id, item_id, body)
     select u.v, u.i, jsonb_build_object('itemId', u.i::text, 'conceptId', u.c, 'title', 'Q', 'stem', 'S?', 'answerIndex', 0, 'options', jsonb_build_array(jsonb_build_object('text', 'A', 'rationale', 'R')))
     from unnest($1::uuid[], $2::uuid[], $3::text[]) as u(i, v, c)`,
    [itemIds, verIds, concepts],
  );
  await db.query(
    `insert into traps.published(item_id, version_id, kind, concept_id, body)
     select u.i, u.v, 'question', u.c, jsonb_build_object('itemId', u.i::text, 'conceptId', u.c, 'title', 'Q', 'stem', 'S?', 'answerIndex', 0, 'options', jsonb_build_array(jsonb_build_object('text', 'A', 'rationale', 'R')))
     from unnest($1::uuid[], $2::uuid[], $3::text[]) as u(i, v, c)`,
    [itemIds, verIds, concepts],
  );

  const student = crypto.randomUUID();
  await db.query(
    "insert into gate.members(user_id, role, credential_verified_at) values($1, 'student', now())",
    [student],
  );

  const asStudent = async (expr, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec('set local role recall_web');
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({sub: student}),
      ]);
      return tx.query(`select ${expr} as res`, args);
    });

  const today = (await db.query('select traps.today()::text as d')).rows[0].d;
  const target60 = addDaysIso(today, 60);
  const todayDow = (await db.query('select extract(isodow from traps.today())::int as d')).rows[0].d; // 1..7
  const yesterdayDow = ((todayDow + 5) % 7) + 1;
  const twoDaysAgoDow = ((todayDow + 4) % 7) + 1;

  // 1. All-rest schedule is rejected with 22023
  await assert.rejects(
    asStudent('traps.save_planner($1::date, $2::int, $3::smallint[])', [
      target60,
      60,
      [0, 0, 0, 0, 0, 0, 0],
    ]),
    {code: '22023'},
  );

  // 2. Schedule where yesterday & 2 days ago are rest days, today is active (90 min)
  const schedule = [60, 60, 60, 60, 60, 60, 60];
  schedule[yesterdayDow - 1] = 0;
  schedule[twoDaysAgoDow - 1] = 0;
  schedule[todayDow - 1] = 90;

  const saved = (
    await asStudent('traps.save_planner($1::date, $2::int, $3::smallint[])', [
      target60,
      60,
      schedule,
    ])
  ).rows[0].res;
  assert.deepEqual(saved.weeklySchedule, schedule);

  // Study profile and export_my_data both expose weeklySchedule
  const profile = (await asStudent('traps.study_profile()')).rows[0].res;
  assert.deepEqual(profile.weeklySchedule, schedule);
  const exported = (await asStudent('traps.export_my_data()')).rows[0].res;
  assert.deepEqual(exported.prefs.weeklySchedule, schedule);

  // 3. Last attempt was 3 days ago; since yesterday & 2 days ago are rest days, missed_days = 0
  await db.query(
    `insert into traps.attempts(student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_cleared, created_at)
     values ($1, $2, $3, $4, 0, array[0], true, 'sure', 'daily', false, ((traps.today() - 3)::timestamp + interval '10 hours') at time zone 'Asia/Kolkata')`,
    [student, concepts[0], itemIds[0], verIds[0]],
  );
  const missed = (await db.query('select traps.recent_missed_days($1) as m', [student])).rows[0].m;
  assert.equal(missed, 0, 'scheduled rest days must not count as missed days');

  // 4. Parity check: adaptive_daily_plan matches buildCountdownPlan for today (90 min -> 60 q budget)
  const {buildCountdownPlan} = await import('../lib/countdown-planner.mjs');
  const sqlPlan = (await db.query('select * from traps.adaptive_daily_plan($1)', [student])).rows[0];
  const jsPlan = buildCountdownPlan({
    examDate: target60,
    today,
    dailyMinutes: 60,
    weeklySchedule: schedule,
    register: [
      {subject: 'Anatomy', total: 100, unseen: 100, slipping: 0, solid: 0, holding: 0},
      {subject: 'Physiology', total: 100, unseen: 100, slipping: 0, solid: 0, holding: 0},
    ],
    dueNow: 0,
  });
  assert.equal(sqlPlan.daily_target, jsPlan.dailyTotalTarget);
  assert.equal(sqlPlan.review_target, jsPlan.dailyReviewTarget);
  assert.equal(sqlPlan.new_target, jsPlan.dailyNewTarget);
  assert.equal(sqlPlan.missed_days, 0);

  // 5. Legacy 2-arg save_planner preserves existing weekly_schedule
  const saved2Arg = (
    await asStudent('traps.save_planner($1::date, $2::int)', [target60, 45])
  ).rows[0].res;
  assert.deepEqual(saved2Arg.weeklySchedule, schedule);

  // 6. Setting today as a rest day yields daily_target = 0, review_target = 0, new_target = 0
  const todayRest = [60, 60, 60, 60, 60, 60, 60];
  todayRest[todayDow - 1] = 0;
  await asStudent('traps.save_planner($1::date, $2::int, $3::smallint[])', [
    target60,
    60,
    todayRest,
  ]);
  const restPlan = (await db.query('select * from traps.adaptive_daily_plan($1)', [student])).rows[0];
  assert.equal(restPlan.daily_target, 0);
  assert.equal(restPlan.review_target, 0);
  assert.equal(restPlan.new_target, 0);
  assert.equal(restPlan.has_plan, true);
});
