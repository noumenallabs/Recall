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
    assert.match(actions, /traps\.saveOnboardingPaper\(input\.exam,input\.targetSitting,input\.dailyMinutes\)/);
    assert.match(actions, /traps\.finishOnboarding\('complete'\)/);

    assert.match(actions, /export async function dismissExamSetupAction/);
    assert.match(actions, /traps\.finishOnboarding\('skip'\)/);

    assert.match(actions, /export async function setExamTrackAction/);
    assert.match(actions, /traps\.studyProfile\(\)\)\?\?\(await traps\.studentPrefs\(\)\)/);
    assert.match(actions, /showMarks:current\?\.showMarks\?\?false/);
    assert.match(actions, /reminder:current\?\.reminder\?\?null/);
  });
});
