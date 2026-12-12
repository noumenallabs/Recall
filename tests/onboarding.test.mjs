import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {test} from 'node:test';

async function loadMigrations(db, upTo = null) {
  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  const files = (await readdir('postgres/migrations'))
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const file of files) {
    if (upTo && file > upTo) break;
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }
}

test('onboarding backfill marks students with attempts, diagnostics, or gt_logs as completed (v0) and leaves new students pending', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  // Apply all migrations BEFORE 202612130100_onboarding_state.sql
  await loadMigrations(db, '202612129999_end.sql');

  const mkStudent = async () => {
    const id = crypto.randomUUID();
    await db.query(
      "insert into gate.members(user_id, role, credential_verified_at) values($1, 'student', now())",
      [id],
    );
    return id;
  };

  const sAttempt = await mkStudent();
  const sDiag = await mkStudent();
  const sGt = await mkStudent();
  const sFresh = await mkStudent();

  const item = crypto.randomUUID();
  const version = crypto.randomUUID();
  await db.query("insert into gate.items(id, kind, tier, purpose) values($1, 'question', 'C', 'normal')", [item]);
  await db.query("insert into gate.versions(id, item_id, body) values($1, $2, '{}')", [version, item]);
  await db.exec("insert into traps.concepts(concept_id, subject, title) values('MED-ob-test', 'Medicine', 'Test concept')");

  await db.query(
    `insert into traps.attempts(student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_cleared)
     values($1, 'MED-ob-test', $2, $3, 0, array[0], true, 'sure', 'practice', false)`,
    [sAttempt, item, version],
  );
  await db.query(
    `insert into traps.diagnostics(student_id, kind, item_ids) values($1, 'baseline', array[$2]::uuid[])`,
    [sDiag, item],
  );
  await db.query(
    `insert into traps.gt_logs(student_id, platform, name, taken_on) values($1, 'Marrow', 'GT 1', current_date)`,
    [sGt],
  );

  // Now apply the onboarding migration
  await db.exec(await readFile('postgres/migrations/202612130100_onboarding_state.sql', 'utf8'));

  const rows = (
    await db.query(
      'select student_id, onboarding_completed_at, onboarding_version from traps.prefs',
    )
  ).rows;
  const byId = new Map(rows.map((r) => [r.student_id, r]));

  for (const id of [sAttempt, sDiag, sGt]) {
    assert.ok(byId.get(id)?.onboarding_completed_at, `expected ${id} backfilled`);
    assert.equal(byId.get(id)?.onboarding_version, 0);
  }
  assert.equal(byId.has(sFresh), false, 'fresh student should not be backfilled');
});

test('onboarding RPCs enforce roles, validate inputs, are idempotent, support replay/export/delete, and expose lead-only aggregates', async (t) => {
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

  const s1 = await mkActor('student');
  const s2 = await mkActor('student');
  const reviewer = await mkActor('reviewer');
  const lead = await mkActor('lead_reviewer');

  const as = async (user, expression, args = [], role = 'recall_web') =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({sub: user}),
      ]);
      return tx.query(`select ${expression} as res`, args);
    });

  // Role enforcement: reviewer cannot call student onboarding RPCs
  await assert.rejects(as(reviewer, 'traps.onboarding_state()'), {code: '42501'});
  await assert.rejects(as(reviewer, "traps.save_onboarding_paper('neetpg', null)"), {code: '42501'});
  await assert.rejects(as(reviewer, "traps.finish_onboarding('complete')"), {code: '42501'});
  await assert.rejects(as(reviewer, "traps.mark_tip_seen('traps')"), {code: '42501'});
  await assert.rejects(as(reviewer, 'traps.mute_tips()'), {code: '42501'});
  await assert.rejects(as(reviewer, 'traps.dismiss_first_week()'), {code: '42501'});
  await assert.rejects(as(reviewer, 'traps.replay_onboarding()'), {code: '42501'});

  // Initial state for fresh student
  const init = (await as(s1, 'traps.onboarding_state()')).rows[0].res;
  assert.equal(init.exam, 'neetpg');
  assert.equal(init.step, 1);
  assert.equal(init.completedAt, null);
  assert.equal(init.skippedAt, null);
  assert.equal(init.hasActivity, false);
  assert.deepEqual(init.seenTips, []);
  assert.equal(init.tipsMuted, false);
  assert.deepEqual(init.firstWeek, {
    baselineDone: false,
    dailyDone: false,
    blindSpotRedone: false,
    gtLogged: false,
  });

  // Validation errors (22023)
  await assert.rejects(as(s1, "traps.save_onboarding_paper('usmle', null)"), {code: '22023'});
  await assert.rejects(as(s1, "traps.save_onboarding_paper('neetpg', '2020-01-01'::date)"), {code: '22023'});
  await assert.rejects(as(s1, "traps.save_onboarding_paper('neetpg', '2099-01-01'::date)"), {code: '22023'});
  await assert.rejects(as(s1, "traps.finish_onboarding('cancel')"), {code: '22023'});
  await assert.rejects(as(s1, "traps.mark_tip_seen('mock')"), {code: '22023'});

  // Valid paper save
  const nextMonth = new Date();
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 3);
  const validSitting = `${nextMonth.getUTCFullYear()}-${String(nextMonth.getUTCMonth() + 1).padStart(2, '0')}-01`;
  const saved = (await as(s1, 'traps.save_onboarding_paper($1, $2::date)', ['inicet', validSitting])).rows[0].res;
  assert.equal(saved.exam, 'inicet');
  assert.equal(saved.targetSitting, validSitting);
  assert.equal(saved.step, 2);

  // Set show_marks and reminder so we can verify replay preserves them
  await as(s1, "traps.set_prefs('inicet', true, '08:30')");

  // Idempotent finish_onboarding
  const fin1 = (await as(s1, "traps.finish_onboarding('complete')")).rows[0].res;
  assert.ok(fin1.completedAt);
  assert.equal(fin1.skippedAt, null);
  const fin2 = (await as(s1, "traps.finish_onboarding('skip')")).rows[0].res;
  assert.equal(fin2.completedAt, fin1.completedAt);
  assert.equal(fin2.skippedAt, null);

  // Tips idempotency & muting
  assert.equal((await as(s1, "traps.mark_tip_seen('traps')")).rows[0].res, true);
  assert.equal((await as(s1, "traps.mark_tip_seen('traps')")).rows[0].res, true);
  assert.equal((await as(s1, "traps.mark_tip_seen('log')")).rows[0].res, true);
  assert.equal((await as(s1, 'traps.mute_tips()')).rows[0].res, true);
  assert.equal((await as(s1, 'traps.dismiss_first_week()')).rows[0].res, true);

  const afterTips = (await as(s1, 'traps.onboarding_state()')).rows[0].res;
  assert.deepEqual(afterTips.seenTips, ['traps', 'log']);
  assert.equal(afterTips.tipsMuted, true);
  assert.ok(afterTips.firstWeekDismissedAt);

  // Export projects only agreed prefs fields (excludes seenTips, tipsMuted, firstWeekDismissedAt)
  const exported = (await as(s1, 'traps.export_my_data()')).rows[0].res;
  assert.equal(exported.prefs.exam, 'inicet');
  assert.equal(exported.prefs.showMarks, true);
  assert.equal(exported.prefs.reminder, '08:30');
  assert.equal(exported.prefs.targetSitting, validSitting);
  assert.ok(exported.prefs.onboardingStartedAt);
  assert.ok(exported.prefs.onboardingCompletedAt);
  assert.equal(exported.prefs.onboardingSkippedAt, null);
  assert.equal('seenTips' in exported.prefs, false);
  assert.equal('seen_tips' in exported.prefs, false);
  assert.equal('tipsMuted' in exported.prefs, false);
  assert.equal('firstWeekDismissedAt' in exported.prefs, false);

  // Student 2 skips at step 1
  await as(s2, 'traps.onboarding_state()');
  await as(s2, "traps.finish_onboarding('skip')");

  // Lead-only aggregate summary
  await assert.rejects(as(s1, 'study_api.onboarding_summary()', [], 'recall_web'), {code: '42501'});
  const summary = (await as(lead, 'study_api.onboarding_summary()', [], 'recall_lead')).rows[0].res;
  assert.equal(summary.started, 2);
  assert.equal(summary.completed, 1);
  assert.equal(summary.skipped, 1);
  assert.equal(summary.skippedAtStep1, 1);
  assert.equal(summary.skippedAtStep2, 0);
  assert.equal(summary.tipsMutedCount, 1);
  assert.equal(JSON.stringify(summary).includes(s1), false, 'summary must not leak student IDs');
  assert.equal(JSON.stringify(summary).includes(s2), false, 'summary must not leak student IDs');

  // Replay onboarding resets onboarding + tips while preserving exam, targetSitting, showMarks, reminder
  assert.equal((await as(s1, 'traps.replay_onboarding()')).rows[0].res, true);
  const replayed = (await as(s1, 'traps.onboarding_state()')).rows[0].res;
  assert.equal(replayed.step, 1);
  assert.equal(replayed.completedAt, null);
  assert.equal(replayed.skippedAt, null);
  assert.deepEqual(replayed.seenTips, []);
  assert.equal(replayed.tipsMuted, false);
  assert.equal(replayed.firstWeekDismissedAt, null);
  assert.equal(replayed.exam, 'inicet');
  assert.equal(replayed.targetSitting, validSitting);

  // delete_my_data() removes prefs row completely
  await as(s1, 'traps.delete_my_data()');
  const afterDelete = (await as(s1, 'traps.export_my_data()')).rows[0].res;
  assert.equal(afterDelete.prefs, null);
});
