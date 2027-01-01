import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const src = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('bug reports support guest and email students, non-PII diagnostics, rate limiting, merge, and full data deletion', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  for (const file of (await readdir('postgres/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }

  const createMember = async (role, {anonymous = false, email = null} = {}) => {
    const id = crypto.randomUUID();
    const userEmail = email ?? (anonymous ? `guest-${id}@guest.recall.invalid` : `${id}@example.com`);
    await db.query(
      `insert into recall_auth."user" (id, name, email, "emailVerified", "isAnonymous", "createdAt", "updatedAt")
       values ($1, $2, $3, $4, $5, now(), now())`,
      [id, anonymous ? 'Anonymous' : 'Student', userEmail, !anonymous, anonymous],
    );
    await db.query(
      'insert into gate.members(user_id, role, credential_verified_at) values($1, $2, now())',
      [id, role],
    );
    return id;
  };

  const guest = await createMember('student', {anonymous: true});
  const student = await createMember('student', {anonymous: false});
  const reviewer = await createMember('reviewer', {anonymous: false});

  const as = (user, expr, args = [], role = 'recall_web') =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: user})]);
      return tx.query(`select ${expr} as res`, args);
    });

  // Non-students are denied.
  await assert.rejects(
    as(reviewer, 'traps.submit_bug_report($1, $2, $3::jsonb)', ['ui_bug', 'Cannot submit', '{}']),
    {code: '42501'},
  );
  await assert.rejects(as(reviewer, 'traps.my_bug_reports()'), {code: '42501'});

  // Invalid category, empty description, and >1000 char description are rejected.
  await assert.rejects(
    as(student, 'traps.submit_bug_report($1, $2, $3::jsonb)', ['invalid_cat', 'Valid description', '{}']),
    {code: '22023'},
  );
  await assert.rejects(
    as(student, 'traps.submit_bug_report($1, $2, $3::jsonb)', ['ui_bug', '   ', '{}']),
    {code: '22023'},
  );
  await assert.rejects(
    as(student, 'traps.submit_bug_report($1, $2, $3::jsonb)', ['ui_bug', 'a'.repeat(1001), '{}']),
    {code: '22023'},
  );

  // Guest student submits a report; PII/unknown keys are stripped from context.
  const guestReportId = (
    await as(guest, 'traps.submit_bug_report($1, $2, $3::jsonb)', [
      'sync_offline',
      'Offline queue stayed pending after reconnecting.',
      JSON.stringify({
        route: '/practice?token=secret',
        examMode: 'inicet',
        appVersion: '0.1.0',
        online: false,
        email: 'pii@example.com',
        authToken: 'should-be-stripped',
      }),
    ])
  ).rows[0].res;
  assert.ok(guestReportId);

  const guestReports = (await as(guest, 'traps.my_bug_reports()')).rows[0].res;
  assert.equal(guestReports.length, 1);
  assert.equal(guestReports[0].id, guestReportId);
  assert.equal(guestReports[0].category, 'sync_offline');
  assert.equal(guestReports[0].status, 'received');
  assert.deepEqual(guestReports[0].context, {
    route: '/practice',
    examMode: 'inicet',
    appVersion: '0.1.0',
    online: false,
  });

  // Email-authenticated student cannot see guest reports.
  assert.deepEqual((await as(student, 'traps.my_bug_reports()')).rows[0].res, []);

  // Guest-to-student merge carries bug reports over to the target student.
  await as(guest, 'traps.merge_guest_into_student($1::uuid)', [student]);
  assert.deepEqual((await as(guest, 'traps.my_bug_reports()')).rows[0].res, []);
  assert.equal((await as(student, 'traps.my_bug_reports()')).rows[0].res.length, 1);

  // Rate limiting caps submissions per hour (5/hr; student already has 1 merged report).
  for (let i = 0; i < 4; i++) {
    const id = (
      await as(student, 'traps.submit_bug_report($1, $2, $3::jsonb)', [
        'other',
        `Bug report ${i + 2}`,
        JSON.stringify({route: '/support', examMode: 'neetpg', appVersion: '0.1.0', online: true}),
      ])
    ).rows[0].res;
    assert.ok(id);
  }
  await assert.rejects(
    as(student, 'traps.submit_bug_report($1, $2, $3::jsonb)', ['other', 'Sixth report in an hour', '{}']),
    {code: '55000'},
  );

  // Deleting all student data removes bug reports alongside question reports.
  await as(student, 'traps.delete_my_data()');
  assert.deepEqual((await as(student, 'traps.my_bug_reports()')).rows[0].res, []);
  const remaining = (await db.query('select count(*)::int as n from traps.bug_reports where student_id = $1', [student])).rows[0].n;
  assert.equal(remaining, 0);
});

test('Help and Support entry points, dead-end recovery links, and focus-mode guardrails are wired', () => {
  const settings = src('components/student/SettingsForm.tsx');
  assert.match(settings, /href="\/support\?from=\/settings"/);
  assert.match(settings, /Help and Support/);

  const guide = src('components/student/GuideView.tsx');
  assert.match(guide, /href="\/support\?from=\/guide"/);
  assert.match(guide, /Need more help\?/);

  const errorView = src('components/errors/ErrorView.tsx');
  assert.match(errorView, /import \{buildSupportHref\} from '\.\.\/\.\.\/lib\/support'/);
  assert.doesNotMatch(errorView, /function buildSupportHref/);

  const notFound = src('app/not-found.tsx');
  assert.match(notFound, /buildSupportHref/);
  assert.match(notFound, /Contact support/);
  assert.match(notFound, /href="\/support"/);

  const homePage = src('app/page.tsx');
  assert.match(homePage, /buildSupportHref/);
  assert.match(homePage, /Contact support/);

  const offlineShell = src('components/student/OfflinePracticeShell.tsx');
  assert.match(offlineShell, /buildSupportHref/);
  assert.match(offlineShell, /Contact support/);

  const reportsView = src('components/student/ReportsView.tsx');
  assert.match(reportsView, /<ReportsTabs/);
  assert.match(reportsView, /<Timeline/);
  const reportsTabs = src('components/student/ReportsTabs.tsx');
  assert.match(reportsTabs, /Question reports/);
  assert.match(reportsTabs, /App reports/);
  assert.match(reportsTabs, /<SegmentedTabs/);

  const bottomNav = src('components/ui/BottomNav.tsx');
  assert.match(bottomNav, /const FOCUS_PATHS = \['/);
});

test('bug reports persist valid error digests and strip invalid ones in Postgres', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  for (const file of (await readdir('postgres/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }

  const student = crypto.randomUUID();
  await db.query(
    `insert into recall_auth."user" (id, name, email, "emailVerified", "isAnonymous", "createdAt", "updatedAt")
     values ($1, 'Student', $2, true, false, now(), now())`,
    [student, `${student}@example.com`],
  );
  await db.query(
    'insert into gate.members(user_id, role, credential_verified_at) values($1, $2, now())',
    [student, 'student'],
  );

  const asStudent = (expr, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec('set local role recall_web');
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: student})]);
      return tx.query(`select ${expr} as res`, args);
    });

  // Valid digest is persisted alongside standard non-PII diagnostic fields.
  const validId = (
    await asStudent('traps.submit_bug_report($1, $2, $3::jsonb)', [
      'ui_bug',
      'Practice screen failed to load.',
      JSON.stringify({
        route: '/practice',
        examMode: 'neetpg',
        appVersion: '0.1.0',
        online: true,
        digest: '3849102741',
      }),
    ])
  ).rows[0].res;
  assert.ok(validId);

  // Invalid digests (disallowed characters or >64 chars) are stripped.
  const badCharsId = (
    await asStudent('traps.submit_bug_report($1, $2, $3::jsonb)', [
      'ui_bug',
      'Injected digest characters should be dropped.',
      JSON.stringify({
        route: '/practice',
        digest: 'bad digest <script>',
      }),
    ])
  ).rows[0].res;
  assert.ok(badCharsId);

  const tooLongId = (
    await asStudent('traps.submit_bug_report($1, $2, $3::jsonb)', [
      'ui_bug',
      'Overlong digest should be dropped.',
      JSON.stringify({
        route: '/practice',
        digest: 'a'.repeat(65),
      }),
    ])
  ).rows[0].res;
  assert.ok(tooLongId);

  const reports = (await asStudent('traps.my_bug_reports()')).rows[0].res;
  const byId = new Map(reports.map((r) => [r.id, r]));

  assert.deepEqual(byId.get(validId).context, {
    route: '/practice',
    examMode: 'neetpg',
    appVersion: '0.1.0',
    online: true,
    digest: '3849102741',
  });
  assert.deepEqual(byId.get(badCharsId).context, {route: '/practice'});
  assert.deepEqual(byId.get(tooLongId).context, {route: '/practice'});
});

test('in-app ErrorView routes to /support with category, from, and digest while preserving buildSupportHref', () => {
  const errorView = src('components/errors/ErrorView.tsx');
  assert.match(errorView, /import \{usePathname\} from 'next\/navigation'/);
  assert.match(errorView, /buildSupportHref\(digest\)/);
  assert.match(errorView, /category: 'ui_bug'/);
  assert.match(errorView, /\/support\?/);
  assert.match(errorView, /inApp \?/);
  assert.match(errorView, /<Link href=\{inAppSupportHref\}/);
  assert.match(errorView, /<a href=\{supportHref\}/);

  const supportPage = src('app/(student)/support/page.tsx');
  assert.match(supportPage, /parseBugReportCategory\(params\.category\)/);
  assert.match(supportPage, /sanitizeBugDigest\(params\.digest\)/);
  assert.match(supportPage, /sanitizeBugRoute\(params\.from\)/);

  const supportCenter = src('components/student/SupportCenter.tsx');
  assert.match(supportCenter, /initialCategory/);
  assert.match(supportCenter, /errorDigest/);
  assert.match(supportCenter, /Error reference/);
  assert.match(supportCenter, /digest: cleanDigest \?\? undefined/);

  const reportsView = src('components/student/ReportsView.tsx');
  assert.match(reportsView, /if \(context\.digest\) parts\.push\(`Ref \$\{context\.digest\}`\)/);
});
