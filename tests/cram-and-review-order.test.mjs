import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {describe, it} from 'node:test';

async function loadMigrations(db) {
  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  const files = (await readdir('postgres/migrations'))
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }
}

async function seedQuestions(db, count, subject = 'Pharmacology') {
  const mkActor = async (role) => {
    const id = crypto.randomUUID();
    await db.query(
      'insert into gate.members(user_id, role, credential_verified_at) values($1, $2, now())',
      [id, role],
    );
    return id;
  };
  const agent = await mkActor('agent_service');
  const rev1 = await mkActor('reviewer');
  const rev2 = await mkActor('reviewer');
  const lead = await mkActor('lead_reviewer');

  const runAs = (who, role, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: who})]);
      return tx.query(sql, args);
    });

  const conceptId = `PHA-cram-test-${crypto.randomUUID().slice(0, 8)}`;
  const concepts = [{conceptId, subject, title: 'Cram & Review Order Concept', aliases: []}];
  const entries = [
    {
      kind: 'note',
      tier: 'C',
      body: {itemId: `C-${conceptId}`, conceptId, title: 'Cram & Review Order Concept', core: 'Core.', trap: 'Trap.', anchors: []},
    },
    ...Array.from({length: count}, (_, i) => ({
      kind: 'question',
      tier: 'C',
      body: {
        itemId: `${conceptId}-q${i + 1}`,
        conceptId,
        title: `Cram Test Question ${i + 1}`,
        stem: `Clinical vignette #${i + 1} testing cram mode and review ordering.`,
        options: [
          {text: 'Option A', rationale: 'Wrong rationale A'},
          {text: 'Option B', rationale: 'Correct rationale B'},
          {text: 'Option C', rationale: 'Wrong rationale C'},
          {text: 'Option D', rationale: 'Wrong rationale D'},
        ],
        answerIndex: 1,
        anchors: [],
      },
    })),
  ];

  await runAs(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify(concepts)]);
  await runAs(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', [
    'cram-order-fixture',
    JSON.stringify(entries),
  ]);
  const packetRows = (await db.query('select item_id, version_id from gate.draft_packet_entries')).rows;
  const versions = packetRows.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2]) {
      await runAs(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Reviewed']);
    }
    await runAs(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await runAs(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [versions]);

  const rows = (
    await db.query(
      "select item_id, version_id, concept_id from traps.published where kind = 'question' and concept_id = $1 order by item_id",
      [conceptId],
    )
  ).rows;
  return rows.map((r) => ({itemId: r.item_id, versionId: r.version_id, conceptId: r.concept_id}));
}

async function mkStudent(db) {
  const id = crypto.randomUUID();
  await db.query(
    "insert into gate.members(user_id, role, credential_verified_at) values($1, 'student', now())",
    [id],
  );
  return id;
}

async function asStudent(db, studentId, fn) {
  return db.transaction(async (tx) => {
    await tx.exec('set local role recall_web');
    await tx.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({sub: studentId, role: 'authenticated'}),
    ]);
    return fn(tx);
  });
}

describe('cram mode and review order (database)', async () => {
  const db = new PGlite();
  await loadMigrations(db);
  const questions = await seedQuestions(db, 10);

  it('grades cram answers with full feedback while leaving item_schedule, leeches, and daily counts untouched', async () => {
    const studentId = await mkStudent(db);
    const q = questions[0];

    // Seed an existing schedule row at 7 lapses (1 away from leech threshold 8) due in 5 days
    await db.query(
      `insert into traps.item_schedule(student_id, item_id, concept_id, due_on, interval_days, reps, lapses, last_at)
       values ($1, $2, $3, traps.today() + 5, 10, 4, 7, now() - interval '2 days')`,
      [studentId, q.itemId, q.conceptId],
    );

    const beforeSched = (
      await db.query('select due_on, interval_days, reps, lapses from traps.item_schedule where student_id = $1 and item_id = $2', [
        studentId,
        q.itemId,
      ])
    ).rows[0];

    const res = await asStudent(db, studentId, async (tx) => {
      const {rows} = await tx.query(
        'select traps.answer($1, $2, $3::int[], $4, $5, $6) as r',
        [q.itemId, q.versionId, [0], 'sure', 'cram', crypto.randomUUID()],
      );
      return rows[0].r;
    });

    assert.equal(res.correct, false);
    assert.deepEqual(res.answerIndices, [1]);
    assert.equal(res.options.length, 4);
    assert.equal(res.dueOn, null);
    assert.equal(res.leech, null);

    // Schedule row must be completely unchanged
    const afterSched = (
      await db.query('select due_on, interval_days, reps, lapses from traps.item_schedule where student_id = $1 and item_id = $2', [
        studentId,
        q.itemId,
      ])
    ).rows[0];
    assert.deepEqual(afterSched, beforeSched);

    // No leech suspension created
    const deferrals = (
      await db.query('select count(*)::int as c from traps.item_deferrals where student_id = $1 and item_id = $2', [
        studentId,
        q.itemId,
      ])
    ).rows[0].c;
    assert.equal(deferrals, 0);

    // Attempt recorded as mode='cram'
    const attempt = (
      await db.query('select mode, correct from traps.attempts where student_id = $1 and item_id = $2', [
        studentId,
        q.itemId,
      ])
    ).rows[0];
    assert.equal(attempt.mode, 'cram');
    assert.equal(attempt.correct, false);

    // Daily set doneToday must NOT count cram attempts
    const dailySet = await asStudent(db, studentId, async (tx) => {
      const {rows} = await tx.query('select traps.daily_set(false) as r');
      return rows[0].r;
    });
    assert.equal(dailySet.doneToday, 0);

    // Cramming a brand-new item must not create a schedule row
    const qNew = questions[1];
    const resNew = await asStudent(db, studentId, async (tx) => {
      const {rows} = await tx.query(
        'select traps.answer($1, $2, $3::int[], $4, $5, $6) as r',
        [qNew.itemId, qNew.versionId, [1], 'sure', 'cram', crypto.randomUUID()],
      );
      return rows[0].r;
    });
    assert.equal(resNew.correct, true);
    assert.equal(resNew.dueOn, null);
    const newSchedCount = (
      await db.query('select count(*)::int as c from traps.item_schedule where student_id = $1 and item_id = $2', [
        studentId,
        qNew.itemId,
      ])
    ).rows[0].c;
    assert.equal(newSchedCount, 0);

    // That sure, correct cram answer is not progress towards clearing the trap.
    await db.query('insert into traps.student_concepts(student_id, concept_id) values ($1, $2)', [studentId, qNew.conceptId]);
    const overview = await asStudent(db, studentId, async (tx) => (await tx.query('select traps.overview() as r')).rows[0].r);
    assert.match(JSON.stringify(overview), new RegExp(`"${qNew.conceptId}"`));
    assert.doesNotMatch(JSON.stringify(overview), /"sureCorrect":\s*[1-9]/);
    const held = (await db.query('select traps.held_back($1, $2) as r', [studentId, qNew.conceptId])).rows[0].r;
    assert.equal(held, false);
  });

  it('filters Due soon counts and pages by 3, 7, and 14 day windows and persists cram + dueDays on custom runs', async () => {
    const studentId = await mkStudent(db);
    // q0 due in 2 days, q1 due in 5 days, q2 due in 12 days, q3 due in 20 days
    const offsets = [2, 5, 12, 20];
    for (let i = 0; i < offsets.length; i += 1) {
      await db.query(
        `insert into traps.item_schedule(student_id, item_id, concept_id, due_on, interval_days, reps, lapses, last_at)
         values ($1, $2, $3, traps.today() + $4::int, 5, 2, 0, now() - interval '1 day')`,
        [studentId, questions[i].itemId, questions[i].conceptId, offsets[i]],
      );
    }

    const counts3 = await asStudent(db, studentId, async (tx) =>
      (await tx.query("select traps.bank_pool_source_counts(null, null, 'any', null, p_due_days => 3) as r")).rows[0].r,
    );
    const counts7 = await asStudent(db, studentId, async (tx) =>
      (await tx.query("select traps.bank_pool_source_counts(null, null, 'any', null, p_due_days => 7) as r")).rows[0].r,
    );
    const counts14 = await asStudent(db, studentId, async (tx) =>
      (await tx.query("select traps.bank_pool_source_counts(null, null, 'any', null, p_due_days => 14) as r")).rows[0].r,
    );

    assert.equal(counts3.due_week, 1);
    assert.equal(counts7.due_week, 2);
    assert.equal(counts14.due_week, 3);

    const page3 = await asStudent(db, studentId, async (tx) =>
      (await tx.query("select traps.bank_page(null, null, array['due_week'], 'any', '0123456789abcdef0123456789abcdef', null, null, 10, null, p_due_days => 3) as r")).rows[0].r,
    );
    const page14 = await asStudent(db, studentId, async (tx) =>
      (await tx.query("select traps.bank_page(null, null, array['due_week'], 'any', '0123456789abcdef0123456789abcdef', null, null, 10, null, p_due_days => 14) as r")).rows[0].r,
    );
    assert.equal(page3.items.length, 1);
    assert.equal(page14.items.length, 3);

    // Custom run creation & retrieval preserves cram and dueDays
    const created = await asStudent(db, studentId, async (tx) =>
      (
        await tx.query(
          "select traps.create_custom_run(null, array['due_week'], 'any', 20, '0123456789abcdef0123456789abcdef', null, p_cram => true, p_due_days => 14) as r",
        )
      ).rows[0].r,
    );
    assert.equal(created.cram, true);
    assert.equal(created.dueDays, 14);

    const fetched = await asStudent(db, studentId, async (tx) =>
      (await tx.query('select traps.get_custom_run($1) as r', [created.runId])).rows[0].r,
    );
    assert.equal(fetched.cram, true);
    assert.equal(fetched.dueDays, 14);
  });

  it('persists newReviewMix and reviewSortOrder preferences and honors them in traps.daily_set', async () => {
    const studentId = await mkStudent(db);

    // Defaults
    const initialPrefs = await asStudent(db, studentId, async (tx) =>
      (await tx.query('select traps.study_profile() as r')).rows[0].r,
    );
    assert.equal(initialPrefs.newReviewMix, 'due_first');
    assert.equal(initialPrefs.reviewSortOrder, 'due_date');

    // Seed 4 due items with distinct due_on, interval_days, lapses, and relative overdueness:
    // q0: due -10d, interval 20d (rel 0.50), lapses 1 -> earliest due_date
    // q1: due -2d,  interval 1d  (rel 2.00), lapses 0 -> shortest_interval AND most_overdue
    // q2: due -5d,  interval 10d (rel 0.50), lapses 6 -> most_lapsed
    // q3: due -1d,  interval 3d  (rel 0.33), lapses 2
    const dueSpecs = [
      {item: questions[0], overdueDays: 10, interval: 20, lapses: 1},
      {item: questions[1], overdueDays: 2, interval: 1, lapses: 0},
      {item: questions[2], overdueDays: 5, interval: 10, lapses: 6},
      {item: questions[3], overdueDays: 1, interval: 3, lapses: 2},
    ];
    for (const s of dueSpecs) {
      await db.query(
        `insert into traps.item_schedule(student_id, item_id, concept_id, due_on, interval_days, reps, lapses, last_at)
         values ($1, $2, $3, traps.today() - $4::int, $5, 3, $6, now() - interval '2 days')`,
        [studentId, s.item.itemId, s.item.conceptId, s.overdueDays, s.interval, s.lapses],
      );
    }

    const setOrder = async (mix, sort) =>
      asStudent(db, studentId, async (tx) => {
        await tx.query(
          "select traps.set_prefs('neetpg', false, null, 'Asia/Kolkata', false, 'email', 4, 4, 90, 8, 'suspend', true, 'system', 'm', p_new_review_mix => $1, p_review_sort_order => $2)",
          [mix, sort],
        );
        return (await tx.query('select traps.daily_set(false) as r')).rows[0].r;
      });

    const dueIds = new Set(dueSpecs.map((s) => s.item.itemId));

    // 1. due_first + due_date: due items first, ordered by due_on asc (q0, q2, q1, q3), then 4 fresh items
    const sDueDate = await setOrder('due_first', 'due_date');
    assert.deepEqual(
      sDueDate.items.slice(0, 4).map((i) => i.itemId),
      [questions[0].itemId, questions[2].itemId, questions[1].itemId, questions[3].itemId],
    );
    assert.equal(sDueDate.items.slice(4, 8).every((i) => !dueIds.has(i.itemId)), true);

    // 2. due_first + shortest_interval: q1 (1), q3 (3), q2 (10), q0 (20)
    const sShortest = await setOrder('due_first', 'shortest_interval');
    assert.deepEqual(
      sShortest.items.slice(0, 4).map((i) => i.itemId),
      [questions[1].itemId, questions[3].itemId, questions[2].itemId, questions[0].itemId],
    );

    // 3. due_first + most_lapsed: q2 (6), q3 (2), q0 (1), q1 (0)
    const sLapsed = await setOrder('due_first', 'most_lapsed');
    assert.deepEqual(
      sLapsed.items.slice(0, 4).map((i) => i.itemId),
      [questions[2].itemId, questions[3].itemId, questions[0].itemId, questions[1].itemId],
    );

    // 4. due_first + most_overdue (relative overdueness): q1 (2/1=2.0), q0 (10/20=0.5, older due), q2 (5/10=0.5), q3 (1/3=0.33)
    const sOverdue = await setOrder('due_first', 'most_overdue');
    assert.deepEqual(
      sOverdue.items.slice(0, 4).map((i) => i.itemId),
      [questions[1].itemId, questions[0].itemId, questions[2].itemId, questions[3].itemId],
    );

    // 5. new_first + due_date: 4 fresh items first, then 4 due items in due_date order
    const sNewFirst = await setOrder('new_first', 'due_date');
    assert.equal(sNewFirst.items.slice(0, 4).every((i) => !dueIds.has(i.itemId)), true);
    assert.deepEqual(
      sNewFirst.items.slice(4, 8).map((i) => i.itemId),
      [questions[0].itemId, questions[2].itemId, questions[1].itemId, questions[3].itemId],
    );

    // 6. interleave + due_date: alternates due, fresh, due, fresh, ...
    const sInterleave = await setOrder('interleave', 'due_date');
    const pattern = sInterleave.items.slice(0, 8).map((i) => (dueIds.has(i.itemId) ? 'D' : 'N'));
    assert.deepEqual(pattern, ['D', 'N', 'D', 'N', 'D', 'N', 'D', 'N']);

    // Verify study_profile also returns persisted values
    const profile = await asStudent(db, studentId, async (tx) =>
      (await tx.query('select traps.study_profile() as r')).rows[0].r,
    );
    assert.equal(profile.newReviewMix, 'interleave');
    assert.equal(profile.reviewSortOrder, 'due_date');
  });
});

describe('cram mode and review order UI contracts', () => {
  it('wires SetBuilder cram toggle, Due soon 3/7/14 window, QuizFlow cram banner, SettingsForm order controls, and PracticePage CTAs', async () => {
    const [setBuilder, quizFlow, shell, settingsForm, practicePage] = await Promise.all([
      readFile('components/student/SetBuilder.tsx', 'utf8'),
      readFile('components/student/QuizFlow.tsx', 'utf8'),
      readFile('components/student/PracticeSessionShell.tsx', 'utf8'),
      readFile('components/student/SettingsForm.tsx', 'utf8'),
      readFile('app/(student)/practice/page.tsx', 'utf8'),
    ]);

    assert.match(setBuilder, /Cram without rescheduling/);
    assert.match(setBuilder, /Due soon/);
    assert.match(setBuilder, /Review ahead window/);
    assert.match(setBuilder, /Start cram session/);
    assert.match(setBuilder, /\/settings#spaced-repetition/);

    assert.match(quizFlow, /const isCram = Boolean\(pagedRun\?\.cram\)/);
    assert.match(quizFlow, /submitMode = isCram \? \('cram' as const\)/);
    assert.match(shell, /Cram mode · schedule unchanged/);

    assert.match(settingsForm, /id="spaced-repetition"/);
    assert.match(settingsForm, /New and review order/);
    assert.match(settingsForm, /Review sort order/);
    assert.match(settingsForm, /Most overdue/);

    const cramCtaMatches = practicePage.match(/Cram upcoming reviews/g) ?? [];
    assert.equal(cramCtaMatches.length, 3, 'Expected Cram upcoming reviews CTA on all 3 practice completion/cap/rest screens');
  });
});
