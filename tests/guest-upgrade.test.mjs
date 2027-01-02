import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const DENIED = {code: '42501'};
const INVALID = {code: '22023'};

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

async function setupDb() {
  const db = new PGlite();
  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  for (const file of (await readdir('postgres/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }
  return db;
}

const asRole = (db, who, role, sql, args = []) =>
  db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}`);
    if (who) {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: who})]);
    }
    return tx.query(sql, args);
  });

test('in-place guest upgrade and safe student merge preserve role boundaries and study history', async (t) => {
  const db = await setupDb();
  t.after(() => db.close());

  // Seed agent, reviewers, lead, and 2 released questions.
  const agent = crypto.randomUUID();
  const rev1 = crypto.randomUUID();
  const lead = crypto.randomUUID();
  for (const [id, role] of [
    [agent, 'agent_service'],
    [rev1, 'reviewer'],
    [lead, 'lead_reviewer'],
  ]) {
    await db.query('insert into recall_auth."user"(id, name, email, "emailVerified") values ($1, $2, $3, true)', [
      id,
      role,
      `${role}@fixture.invalid`,
    ]);
    await db.query('insert into gate.members(user_id, role, credential_verified_at) values ($1, $2, now())', [
      id,
      role,
    ]);
  }

  await asRole(db, agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [
    JSON.stringify([{conceptId: 'MED-upgrade-test', subject: 'Medicine', title: 'Upgrade test concept', aliases: []}]),
  ]);
  const makeQ = (n) => ({
    kind: 'question',
    tier: 'C',
    body: {
      itemId: `UPQ${n}`,
      conceptId: 'MED-upgrade-test',
      title: `Upgrade Q${n}`,
      stem: `Stem ${n}?`,
      options: ['A', 'B', 'C', 'D'].map((text) => ({text, rationale: 'Fixture rationale.'})),
      answerIndex: 1,
      anchors: [],
    },
  });
  await asRole(db, agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', [
    'upgrade-fixture',
    JSON.stringify([
      {
        kind: 'note',
        tier: 'C',
        body: {itemId: 'C-MED-upgrade-test', conceptId: 'MED-upgrade-test', title: 'Card', core: 'Core.', trap: 'Trap.', anchors: []},
      },
      makeQ(1),
      makeQ(2),
    ]),
  ]);
  const versions = (
    await db.query(
      "select v.id, i.id as item_id from gate.versions v join gate.items i on i.current_version_id = v.id where i.kind = 'question' order by v.body->>'itemId'",
    )
  ).rows;
  const allVersions = (await db.query('select current_version_id as id from gate.items')).rows.map((r) => r.id);
  for (const vid of allVersions) {
    for (const r of [rev1, lead]) {
      await asRole(
        db,
        r,
        'recall_web',
        "select study_api.submit_review($1, 'approve', 'Fixture approval', array[true,true,true], 10)",
        [vid],
      );
    }
    await asRole(db, lead, 'recall_lead', "select study_api.attest_rights($1, 'Fixture rights')", [vid]);
  }
  await asRole(db, lead, 'recall_lead', 'select study_api.release($1::uuid[])', [allVersions]);

  await t.test('runtime_inserts_guests_only remains intact and recall_auth_runtime cannot update email directly', async () => {
    await assert.rejects(
      asRole(
        db,
        null,
        'recall_auth_runtime',
        `insert into recall_auth."user"(id, name, email, "isAnonymous") values (gen_random_uuid(), 'Bad', 'bad@example.com', false)`,
      ),
      DENIED,
    );
    const gId = crypto.randomUUID();
    await asRole(
      db,
      null,
      'recall_auth_runtime',
      `insert into recall_auth."user"(id, name, email, "isAnonymous") values ($1, 'Anonymous', $2, true)`,
      [gId, `temp-${gId}@guest.recall.invalid`],
    );
    await assert.rejects(
      asRole(db, null, 'recall_auth_runtime', `update recall_auth."user" set email = 'hijack@example.com' where id = $1`, [gId]),
      DENIED,
    );
    await assert.rejects(
      asRole(db, null, 'recall_web', 'select recall_auth.upgrade_guest($1::uuid, $2::text)', [gId, 'x@example.com']),
      DENIED,
    );
  });

  const guestId = crypto.randomUUID();
  await t.test('upgrade_guest transitions active guest in place and preserves all study history', async () => {
    await asRole(
      db,
      null,
      'recall_auth_runtime',
      `insert into recall_auth."user"(id, name, email, "isAnonymous") values ($1, 'Anonymous', $2, true)`,
      [guestId, `temp-${guestId}@guest.recall.invalid`],
    );
    const role = (await asRole(db, guestId, 'recall_web', 'select traps.join_as_guest() as r')).rows[0].r;
    assert.equal(role, 'student');

    // Record study history as guest: prefs, GT log + trap entry, baseline answer, bookmark, issue report.
    await asRole(db, guestId, 'recall_web', "select traps.set_prefs('inicet', true, '07:30')");
    const today = (await db.query('select current_date::text as d')).rows[0].d;
    const gtId = (
      await asRole(db, guestId, 'recall_web', "select traps.log_gt('Marrow', 'GT 1', $1::date, null, 100, 10) as r", [today])
    ).rows[0].r;
    await asRole(db, guestId, 'recall_web', "select traps.add_entry($1::uuid, 'MED-upgrade-test', null, '12', false)", [gtId]);
    await asRole(db, guestId, 'recall_web', "select traps.start_diagnostic('baseline')");
    await asRole(
      db,
      guestId,
      'recall_web',
      "select traps.answer($1::uuid, $2::uuid, array[1], 'sure', 'diagnostic', null)",
      [versions[0].item_id, versions[0].id],
    );
    await asRole(db, guestId, 'recall_web', 'select traps.toggle_saved_item($1::uuid)', [versions[0].item_id]);
    await asRole(db, guestId, 'recall_web', "select traps.report_question_issue($1::uuid, $2::uuid, 'wording')", [
      versions[0].item_id,
      versions[0].id,
    ]);

    // Invalid emails are rejected.
    await assert.rejects(
      asRole(db, null, 'recall_auth_runtime', 'select recall_auth.upgrade_guest($1::uuid, $2::text)', [
        guestId,
        'foo@guest.recall.invalid',
      ]),
      INVALID,
    );

    // Upgrade in place.
    const status = (
      await asRole(db, null, 'recall_auth_runtime', 'select recall_auth.upgrade_guest($1::uuid, $2::text) as s', [
        guestId,
        'upgraded@example.com',
      ])
    ).rows[0].s;
    assert.equal(status, 'upgraded');

    const userRow = (
      await db.query('select id, email, "isAnonymous", "emailVerified", name from recall_auth."user" where id = $1', [guestId])
    ).rows[0];
    assert.equal(userRow.id, guestId);
    assert.equal(userRow.email, 'upgraded@example.com');
    assert.equal(userRow.isAnonymous, false);
    assert.equal(userRow.emailVerified, true);
    assert.equal(userRow.name, 'upgraded');

    // All study history remains linked to the same UUID.
    const exported = (await asRole(db, guestId, 'recall_web', 'select traps.export_my_data() as r')).rows[0].r;
    assert.equal(exported.attempts.length, 1);
    assert.equal(exported.gtLogs.length, 1);
    assert.equal(exported.entries.length, 1);
    assert.equal(exported.diagnostics.length, 1);
    assert.equal(exported.prefs.exam, 'inicet');
    assert.equal(exported.prefs.showMarks, true);
    assert.equal(exported.prefs.reminder, '07:30');
    const issues = (await asRole(db, guestId, 'recall_web', 'select traps.export_my_question_issues() as r')).rows[0].r;
    assert.equal(issues.length, 1);

    // Cannot upgrade a non-anonymous user again.
    await assert.rejects(
      asRole(db, null, 'recall_auth_runtime', 'select recall_auth.upgrade_guest($1::uuid, $2::text)', [
        guestId,
        'another@example.com',
      ]),
      DENIED,
    );
  });

  await t.test('existing email returns conflict and merge_guest_into_student merges without clobbering', async () => {
    const guest2 = crypto.randomUUID();
    await asRole(
      db,
      null,
      'recall_auth_runtime',
      `insert into recall_auth."user"(id, name, email, "isAnonymous") values ($1, 'Anonymous', $2, true)`,
      [guest2, `temp-${guest2}@guest.recall.invalid`],
    );
    await asRole(db, guest2, 'recall_web', 'select traps.join_as_guest()');
    await asRole(db, guest2, 'recall_web', "select traps.set_prefs('neetpg', false, null)");
    const today = (await db.query('select current_date::text as d')).rows[0].d;
    const gt2 = (
      await asRole(db, guest2, 'recall_web', "select traps.log_gt('PrepLadder', 'Guest GT 2', $1::date, null, 50, 5) as r", [today])
    ).rows[0].r;
    await asRole(db, guest2, 'recall_web', "select traps.add_entry($1::uuid, 'MED-upgrade-test', null, '7', false)", [gt2]);
    await asRole(
      db,
      guest2,
      'recall_web',
      "select traps.answer($1::uuid, $2::uuid, array[1], 'unsure', 'daily', null)",
      [versions[1].item_id, versions[1].id],
    );
    await asRole(db, guest2, 'recall_web', 'select traps.toggle_saved_item($1::uuid)', [versions[1].item_id]);

    // Attempting in-place upgrade to the existing email returns 'conflict'.
    const conflict = (
      await asRole(db, null, 'recall_auth_runtime', 'select recall_auth.upgrade_guest($1::uuid, $2::text) as s', [
        guest2,
        'upgraded@example.com',
      ])
    ).rows[0].s;
    assert.equal(conflict, 'conflict');

    // Target student is mergeable; reviewer is NOT mergeable.
    assert.equal(
      (await asRole(db, guest2, 'recall_web', 'select traps.is_mergeable_student($1::uuid) as ok', [guestId])).rows[0].ok,
      true,
    );
    assert.equal(
      (await asRole(db, guest2, 'recall_web', 'select traps.is_mergeable_student($1::uuid) as ok', [rev1])).rows[0].ok,
      false,
    );
    await assert.rejects(
      asRole(db, guest2, 'recall_web', 'select traps.merge_guest_into_student($1::uuid)', [rev1]),
      DENIED,
    );

    // Merge guest2 into guestId (upgraded@example.com).
    const summary = (
      await asRole(db, guest2, 'recall_web', 'select traps.merge_guest_into_student($1::uuid) as r', [guestId])
    ).rows[0].r;
    assert.equal(summary.attempts, 1);
    assert.equal(summary.gtLogs, 1);

    // Disable merged guest via recall_auth_runtime.
    const disabled = (
      await asRole(db, null, 'recall_auth_runtime', 'select recall_auth.disable_merged_guest($1::uuid) as ok', [guest2])
    ).rows[0].ok;
    assert.equal(disabled, true);
    const disabledAt = (await db.query('select "disabledAt" from recall_auth."user" where id = $1', [guest2])).rows[0].disabledAt;
    assert.ok(disabledAt !== null);

    // Target account now has BOTH its own history and guest2's history, with its own prefs preserved.
    const merged = (await asRole(db, guestId, 'recall_web', 'select traps.export_my_data() as r')).rows[0].r;
    assert.equal(merged.attempts.length, 2);
    assert.equal(merged.gtLogs.length, 2);
    assert.equal(merged.entries.length, 2);
    assert.equal(merged.studentConcepts[0].times_logged, 2);
    assert.equal(merged.prefs.exam, 'inicet');
    assert.equal(merged.prefs.showMarks, true);
    assert.equal(merged.prefs.reminder, '07:30');
    const savedCount = (
      await db.query('select count(*)::int as n from traps.saved_items where student_id = $1', [guestId])
    ).rows[0].n;
    assert.equal(savedCount, 2);
  });
});

test('UI contracts for guest email upgrade in Settings, SignOutForm, and /sign-in', () => {
  const settingsForm = src('components/student/SettingsForm.tsx');
  const signOutForm = src('components/student/SignOutForm.tsx');
  const signInPage = src('app/sign-in/page.tsx');
  const upgradeForm = src('components/student/GuestUpgradeForm.tsx');
  const actions = src('app/actions.ts');

  assert.match(settingsForm, /Save progress with email/);
  assert.match(settingsForm, /guest && canUpgradeEmail/);
  assert.match(settingsForm, /!guest && email/);
  assert.match(settingsForm, /Link email in Account/);
  assert.doesNotMatch(settingsForm, /href="\/sign-in"/);
  assert.match(settingsForm, /getElementById\('upgrade-email'\)/);
  assert.match(settingsForm, /scrollIntoView/);
  assert.match(signOutForm, /canUpgradeEmail/);
  assert.match(signOutForm, /Save progress with email/);
  assert.match(signInPage, /isGuest/);
  assert.match(signInPage, /GuestUpgradeForm/);
  assert.doesNotMatch(signInPage, /if \(await myRole\(\) !== undefined\) redirect\('\/'\)/);

  // Storage is never cleared on click before server confirmation; only after confirmed conflict resolution.
  assert.doesNotMatch(upgradeForm, /onClick=\{\(\) => clearRecallStorage\(\)\}/);
  assert.match(upgradeForm, /if \(state\.clearStorage\)\s*\{\s*clearRecallStorage\(\);/);
  assert.match(actions, /clearStorage:false/);
  assert.match(actions, /clearStorage:true/);

  // Code step offers cooldown-guarded Resend code without requiring token validation, and errors sit on the field and are announced assertively.
  assert.match(upgradeForm, /RESEND_COOLDOWN_SECONDS = 30/);
  assert.match(upgradeForm, /name="resend"/);
  assert.match(upgradeForm, /formNoValidate/);
  assert.match(upgradeForm, /Resend code/);
  assert.match(upgradeForm, /error=\{tokenError\}/);
  assert.match(upgradeForm, /announceAssertive\(state\.message\)/);
  assert.match(actions, /if\(form\.get\('resend'\)==='1'\)/);
});

test('inline guest save sheet contracts on Home, FirstWeekList, session summaries, and Settings', () => {
  const homePage = src('app/page.tsx');
  const practicePage = src('app/(student)/practice/page.tsx');
  const bankPracticePage = src('app/(student)/bank/practice/page.tsx');
  const diagnosticPage = src('app/(student)/diagnostic/page.tsx');
  const today = src('components/student/Today.tsx');
  const firstWeek = src('components/student/FirstWeekList.tsx');
  const quizFlowSummaries = src('components/student/QuizFlowSummaries.tsx');
  const summaryShell = src('components/student/PracticeSessionSummary.tsx');
  const prompt = src('components/student/GuestSavePrompt.tsx');
  const upgradeForm = src('components/student/GuestUpgradeForm.tsx');
  const settingsForm = src('components/student/SettingsForm.tsx');

  // Requirement 1: Server pages pass isAnonymous and canUpgradeEmail via verifiedUser() and authConfig().
  for (const [label, content] of [
    ['app/page.tsx', homePage],
    ['app/(student)/practice/page.tsx', practicePage],
    ['app/(student)/bank/practice/page.tsx', bankPracticePage],
    ['app/(student)/diagnostic/page.tsx', diagnosticPage],
  ]) {
    assert.match(content, /verified(?:User|Session)\(\)/, `${label} reads the verified session`);
    assert.match(content, /authConfig/, `${label} uses authConfig`);
    assert.match(content, /isAnonymous=\{isAnonymous\}/, `${label} passes isAnonymous`);
    assert.match(content, /canUpgradeEmail=\{canUpgradeEmail\}/, `${label} passes canUpgradeEmail`);
  }
  // Every QuizFlow render in practice/page.tsx (including mock-miss and single-item routes) passes isAnonymous & canUpgradeEmail.
  assert.equal((practicePage.match(/<QuizFlow\b/g) ?? []).length, (practicePage.match(/isAnonymous=\{isAnonymous\}/g) ?? []).length);
  assert.equal((practicePage.match(/<QuizFlow\b/g) ?? []).length, (practicePage.match(/canUpgradeEmail=\{canUpgradeEmail\}/g) ?? []).length);

  // Requirement 2: Today renders GuestSaveBanner below primary card when isAnonymous && canUpgradeEmail && hasAnswered.
  assert.match(today, /isAnonymous && canUpgradeEmail && hasAnswered/);
  assert.ok(
    today.indexOf('<GuestSaveBanner') > today.indexOf('aria-label="Today’s primary action"'),
    'GuestSaveBanner renders below Today’s paper primary card',
  );

  // Requirement 3: FirstWeekList includes fourth item "Save progress with email" when eligible and opens GuestSaveSheet.
  assert.match(firstWeek, /isAnonymous && canUpgradeEmail/);
  assert.match(firstWeek, /Save progress with email/);
  assert.match(firstWeek, /<GuestSaveSheet/);
  assert.match(firstWeek, /setEmailLinked\(true\)/);

  // Requirement 4: QuizFlowSummaries renders GuestSaveSummaryStrip inside PracticeSessionSummary across Summary, TargetedSummary, and BankSummary.
  assert.match(summaryShell, /afterActions\?: ReactNode/);
  assert.equal((quizFlowSummaries.match(/<GuestSaveSummaryStrip \/>/g) ?? []).length, 3);

  // Requirement 5 & 6: GuestSavePrompt opens Sheet hosting GuestUpgradeForm, keeps it mounted after first open, shows pending code cue & inline confirmation, and skips refresh on summaries.
  assert.match(prompt, /from '\.\.\/ui\/Sheet'/);
  assert.match(prompt, /import\('\.\/GuestUpgradeForm'\)/);
  assert.match(prompt, /const \[hasOpened, setHasOpened\] = useState\(open\)/);
  assert.match(prompt, /\{hasOpened \?/);
  assert.match(prompt, /Enter 6-digit code/);
  assert.match(prompt, /Progress saved to \$\{savedEmail\}\./);
  assert.match(prompt, /refreshOnDone=\{false\}/);
  assert.doesNotMatch(prompt, /if \(saved\) return null;/);
  assert.match(prompt, /export const GUEST_SAVE_DISMISSED_KEY = 'recall\.guestSaveDismissedAt'/);
  assert.match(prompt, /GUEST_SAVE_COOLDOWN_MS/);
  assert.match(prompt, /Save with email/);
  assert.match(prompt, /Dismiss/);

  // GuestUpgradeForm supports refreshOnDone (defaulting to true for Settings/Home) and renders confirmation with Done button when onClose is provided.
  assert.match(upgradeForm, /refreshOnDone = true/);
  assert.match(upgradeForm, /if \(refreshOnDone\) \{\s*router\.refresh\(\);/);
  assert.match(upgradeForm, /Progress saved to \$\{state\.email\}\./);
  assert.match(upgradeForm, /Done/);

  // Requirement 7: SettingsForm opens upgrade accordion by default when guest && canUpgradeEmail.
  assert.match(settingsForm, /useState\(Boolean\(guest && canUpgradeEmail\)\)/);
});
