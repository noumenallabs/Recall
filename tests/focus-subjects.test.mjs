import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  activeSubjectGroup,
  applySubjectGroupPreset,
  FOCUS_SUBJECTS,
  formatFocusSummary,
  normalizeFocusSubjects,
  SUBJECT_GROUP_PRESETS,
  toggleFocusSubject,
} from '../lib/focus-subjects.ts';

test('focus-subjects helpers: canonical parity, presets, normalization, and formatting', async () => {
  const trapsSrc = await readFile('lib/traps.ts', 'utf8');
  const match = trapsSrc.match(/export const SUBJECTS=\[([^\]]+)\]/);
  assert.ok(match, 'SUBJECTS constant should exist in lib/traps.ts');
  const trapsSubjects = match[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''));
  assert.deepEqual([...FOCUS_SUBJECTS], trapsSubjects);
  assert.equal(FOCUS_SUBJECTS.length, 19);

  // Pre-clinical + Para-clinical + Clinical partition all 19 subjects with no overlap.
  const partitioned = SUBJECT_GROUP_PRESETS.filter((g) => g.id !== 'all').flatMap((g) => g.subjects);
  assert.equal(partitioned.length, 19);
  assert.equal(new Set(partitioned).size, 19);
  for (const s of FOCUS_SUBJECTS) {
    assert.ok(partitioned.includes(s), `${s} must belong to a preset group`);
  }

  // Normalization
  assert.deepEqual(normalizeFocusSubjects(null), {ok: true, subjects: null});
  assert.deepEqual(normalizeFocusSubjects([]), {ok: true, subjects: null});
  assert.deepEqual(normalizeFocusSubjects([...FOCUS_SUBJECTS]), {ok: true, subjects: null});
  assert.deepEqual(normalizeFocusSubjects(['Pharmacology', 'Pathology', 'Pathology']), {
    ok: true,
    subjects: ['Pathology', 'Pharmacology'],
  });
  assert.equal(normalizeFocusSubjects(['Not A Subject']).ok, false);
  assert.equal(normalizeFocusSubjects('Pathology').ok, false);

  // Presets & toggling
  assert.deepEqual(applySubjectGroupPreset('all'), []);
  assert.deepEqual(applySubjectGroupPreset('preclinical'), ['Anatomy', 'Physiology', 'Biochemistry']);
  assert.equal(activeSubjectGroup([]), 'all');
  assert.equal(activeSubjectGroup(['Anatomy', 'Physiology', 'Biochemistry']), 'preclinical');
  assert.equal(activeSubjectGroup(['Pathology', 'Pharmacology']), null);
  assert.deepEqual(toggleFocusSubject([], 'Pathology'), ['Pathology']);
  assert.deepEqual(toggleFocusSubject(['Pathology'], 'Pathology'), []);

  // Formatting
  assert.equal(formatFocusSummary(null), null);
  assert.equal(formatFocusSummary([]), null);
  assert.equal(formatFocusSummary(['Pathology']), 'Pathology');
  assert.equal(formatFocusSummary(['Pharmacology', 'Pathology']), 'Pathology, Pharmacology');
  assert.equal(formatFocusSummary(['Anatomy', 'Pathology', 'Pharmacology']), '3 subjects');
});

test('SQL: persistent focus_subjects in prefs, onboarding, daily_set filtering, due reviews, and shortfall', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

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
  const call = async (who, expr, args = []) => (await as(who, 'recall_web', `select ${expr} as r`, args)).rows[0].r;
  const newId = async (role) => {
    const id = crypto.randomUUID();
    await db.query('insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())', [id, role]);
    return id;
  };

  const agent = await newId('agent_service');
  const reviewers = [await newId('reviewer'), await newId('reviewer')];
  const lead = await newId('lead_reviewer');

  const concepts = [
    {conceptId: 'PAT-foc-1', subject: 'Pathology', title: 'Pathology Concept', aliases: []},
    {conceptId: 'PHA-foc-1', subject: 'Pharmacology', title: 'Pharmacology Concept', aliases: []},
    {conceptId: 'ANA-foc-1', subject: 'Anatomy', title: 'Anatomy Concept', aliases: []},
    {conceptId: 'OPH-foc-1', subject: 'Ophthalmology', title: 'Ophthalmology Concept', aliases: []},
  ];
  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify(concepts)]);

  const mkQ = (conceptId, n) => ({
    kind: 'question',
    tier: 'C',
    body: {
      itemId: `${conceptId}-q${n}`,
      conceptId,
      title: `${conceptId} Q${n}`,
      stem: `Clinical vignette ${conceptId} #${n}. Which option is correct?`,
      options: [0, 1, 2, 3].map((i) => ({text: `Option ${i}`, rationale: `Rationale ${i}`})),
      answerIndex: 1,
      anchors: [],
    },
  });

  // 3 Pathology, 3 Pharmacology, 6 Anatomy, 6 Ophthalmology = 18 questions total.
  const entries = [
    ...Array.from({length: 3}, (_, i) => mkQ('PAT-foc-1', i + 1)),
    ...Array.from({length: 3}, (_, i) => mkQ('PHA-foc-1', i + 1)),
    ...Array.from({length: 6}, (_, i) => mkQ('ANA-foc-1', i + 1)),
    ...Array.from({length: 6}, (_, i) => mkQ('OPH-foc-1', i + 1)),
  ];

  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', [
    'focus-subjects-fixture',
    JSON.stringify(entries),
  ]);
  const versions = (await db.query('select version_id from gate.draft_packet_entries')).rows.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of reviewers) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [
        v,
        'approve',
        'Reviewed',
      ]);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [versions]);

  const student = await newId('student');

  // 1. Default student has null focusSubjects everywhere and draws across all 4 seeded subjects.
  const initialProfile = await call(student, 'traps.study_profile()');
  assert.equal(initialProfile.focusSubjects, null);

  const defaultDaily = await call(student, 'traps.daily_set(false)');
  const defaultSubjects = new Set(defaultDaily.items.map((item) => item.subject));
  assert.equal(defaultSubjects.size, 4, 'unfiltered daily_set should draw across all seeded subjects');
  assert.equal(Boolean(defaultDaily.focusShortfall), false);

  // 2. Reject invalid subject names in both save_onboarding_paper and set_prefs.
  await assert.rejects(
    () =>
      call(student, 'traps.save_onboarding_paper($1, $2::date, $3, $4::text[], $5)', [
        'neetpg',
        null,
        60,
        ['Pathology', 'MadeUpSubject'],
        true,
      ]),
    /invalid focus subjects/,
  );
  await assert.rejects(
    () =>
      call(
        student,
        'traps.set_prefs($1, $2, $3, p_focus_subjects => $4::text[], p_update_focus_subjects => $5)',
        ['neetpg', false, null, ['NotValid'], true],
      ),
    /invalid focus subjects/,
  );

  // 3. Save focus subjects via save_onboarding_paper (unsorted + duplicate -> normalized canonical order).
  const obSaved = await call(student, 'traps.save_onboarding_paper($1, $2::date, $3, $4::text[], $5)', [
    'neetpg',
    null,
    60,
    ['Pharmacology', 'Pathology', 'Pathology'],
    true,
  ]);
  assert.deepEqual(obSaved.focusSubjects, ['Pathology', 'Pharmacology']);

  const profileAfterOb = await call(student, 'traps.study_profile()');
  assert.deepEqual(profileAfterOb.focusSubjects, ['Pathology', 'Pharmacology']);
  const homeBundleAfterOb = await call(student, 'traps.home_bundle(true)');
  assert.deepEqual(homeBundleAfterOb.profile.focusSubjects, ['Pathology', 'Pharmacology']);
  assert.deepEqual(homeBundleAfterOb.onboarding.focusSubjects, ['Pathology', 'Pharmacology']);
  const exported = await call(student, 'traps.export_my_data()');
  assert.deepEqual(exported.prefs.focusSubjects, ['Pathology', 'Pharmacology']);

  // 4. Add an open trap in Ophthalmology (non-focus) and Pathology (focus), plus a DUE review in Anatomy (non-focus).
  await db.query(
    `insert into traps.student_concepts (student_id, concept_id, times_logged, first_logged_at)
     values ($1, 'OPH-foc-1', 1, now()), ($1, 'PAT-foc-1', 1, now())`,
    [student],
  );
  const anatomyItem = (
    await db.query("select item_id from traps.published where concept_id = 'ANA-foc-1' and kind = 'question' limit 1")
  ).rows[0].item_id;
  await db.query(
    `insert into traps.item_schedule (student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
     values ($1, $2, 'ANA-foc-1', 3, traps.today(), 1, 0, now() - interval '3 days')`,
    [student, anatomyItem],
  );

  // 5. daily_set(false) must return the due Anatomy review + ONLY Pathology/Pharmacology fresh items (Stage 1 + Stage 2),
  //    never Ophthalmology open traps or other Anatomy fresh items, and flag focusShortfall since 6 < daily_target-1.
  const focusedDaily = await call(student, 'traps.daily_set(false)');
  assert.equal(focusedDaily.due, 1, 'due review from non-focus Anatomy must remain scheduled');
  assert.equal(focusedDaily.fresh, 6, 'all 6 focus-subject unseen questions should be served');
  assert.equal(focusedDaily.items.length, 7);
  assert.equal(focusedDaily.items[0].itemId, anatomyItem, 'due review should come first');
  const freshItems = focusedDaily.items.slice(1);
  for (const item of freshItems) {
    assert.ok(
      item.subject === 'Pathology' || item.subject === 'Pharmacology',
      `unexpected non-focus fresh subject: ${item.subject}`,
    );
  }
  assert.equal(focusedDaily.focusShortfall, true, 'should flag shortfall when focus subjects have fewer unseen items than target');

  // 6. daily_set(true) (extra practice) must also respect focus_subjects for fresh items while keeping due reviews.
  const focusedExtra = await call(student, 'traps.daily_set(true)');
  assert.equal(focusedExtra.due, 1);
  assert.equal(focusedExtra.fresh, 6);
  for (const item of focusedExtra.items.slice(1)) {
    assert.ok(item.subject === 'Pathology' || item.subject === 'Pharmacology');
  }

  // 7. Updating unrelated prefs via set_prefs WITHOUT p_update_focus_subjects preserves existing focus_subjects.
  await call(student, 'traps.set_prefs($1, $2, $3)', ['inicet', true, null]);
  const profilePreserved = await call(student, 'traps.study_profile()');
  assert.equal(profilePreserved.exam, 'inicet');
  assert.deepEqual(profilePreserved.focusSubjects, ['Pathology', 'Pharmacology']);

  // 8. Clearing focus_subjects via set_prefs with p_update_focus_subjects = true restores all 19 subjects.
  await call(
    student,
    'traps.set_prefs($1, $2, $3, p_focus_subjects => $4::text[], p_update_focus_subjects => $5)',
    ['inicet', true, null, null, true],
  );
  const profileCleared = await call(student, 'traps.study_profile()');
  assert.equal(profileCleared.focusSubjects, null);

  const clearedDaily = await call(student, 'traps.daily_set(false)');
  const clearedSubjects = new Set(clearedDaily.items.map((item) => item.subject));
  assert.equal(clearedSubjects.size, 4, 'clearing focus_subjects must restore all subjects immediately');
  assert.equal(Boolean(clearedDaily.focusShortfall), false);
});
