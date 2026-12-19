import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ratingFromAttempt, scheduleFsrs} from '../lib/fsrs.mjs';

const DENIED = {code: '42501'};
const INVALID = {code: '22023'};
const WRONG_STATE = {code: '55000'};

const CONCEPTS = [
  ...Array.from({length: 4}, (_, i) => ({conceptId: `MED-mp-${i + 1}`, subject: 'Medicine', title: `Medicine MP ${i + 1}`, aliases: []})),
  ...Array.from({length: 2}, (_, i) => ({conceptId: `PHR-mp-${i + 1}`, subject: 'Pharmacology', title: `Pharmacology MP ${i + 1}`, aliases: []})),
];

const mkQ = (itemId, conceptId, findings = undefined) => ({
  kind: 'question',
  tier: 'C',
  body: {
    itemId,
    conceptId,
    title: `Q ${itemId}`,
    stem: `A 52-year-old patient presents with finding ${itemId}. What is the diagnosis?`,
    options: [0, 1, 2, 3].map((i) => ({text: `Option ${i} for ${itemId}`, rationale: `Rationale ${i}`})),
    answerIndex: 1,
    anchors: [],
    ...(findings ? {findings} : {}),
  },
});

const ENTRIES = [
  ...CONCEPTS.map((c) => ({
    kind: 'note',
    tier: 'C',
    body: {itemId: `N-${c.conceptId}`, conceptId: c.conceptId, title: c.title, core: 'Core rule.', trap: 'Trap rule.', anchors: []},
  })),
  // 12 Medicine questions (enough to exceed 10-question readiness floor) + 4 Pharmacology questions
  ...CONCEPTS.slice(0, 4).flatMap((c) => [1, 2, 3].map((n) => mkQ(`${c.conceptId}-q${n}`, c.conceptId, n === 1 ? [{start: 0, end: 12}] : undefined))),
  ...CONCEPTS.slice(4).flatMap((c) => [1, 2].map((n) => mkQ(`${c.conceptId}-q${n}`, c.conceptId))),
];

test('missing-pieces SQL migrations (Phases 1-4)', async (t) => {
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
  const call = async (who, expr, args = [], role = 'recall_web') => (await as(who, role, `select ${expr} as r`, args)).rows[0].r;
  const newId = async (role) => {
    const id = crypto.randomUUID();
    await db.query('insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())', [id, role]);
    return id;
  };

  const agent = await newId('agent_service');
  const rev1 = await newId('reviewer');
  const rev2 = await newId('reviewer');
  const lead = await newId('lead_reviewer');
  const s1 = await newId('student');
  const s2 = await newId('student');

  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify(CONCEPTS)]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['mp-fixture', JSON.stringify(ENTRIES)]);
  const entries = (await db.query('select item_id, version_id from gate.draft_packet_entries')).rows;
  const versionByItem = new Map(entries.map((r) => [r.item_id, r.version_id]));
  const versions = entries.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2]) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Reviewed']);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [versions]);

  const qRows = (await db.query("select item_id, version_id, concept_id, body from traps.published where kind = 'question' order by concept_id, item_id")).rows;
  const answer = (who, item, chosen, confidence, mode = 'practice') =>
    call(who, 'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)', [item, versionByItem.get(item), [chosen], confidence, mode, null]);

  await t.test('4.4 preview_intervals matches traps.answer across new, same-day, aged, and wrong (FSRS-5)', async () => {
    const item = qRows[0].item_id;
    const pNew = await call(s1, 'traps.preview_intervals($1::uuid)', [item]);
    assert.deepEqual(pNew, {
      sure: scheduleFsrs(null, ratingFromAttempt(true, 'sure')).intervalDays,
      unsure: scheduleFsrs(null, ratingFromAttempt(true, 'unsure')).intervalDays,
      guess: scheduleFsrs(null, ratingFromAttempt(true, 'guess')).intervalDays,
      wrong: scheduleFsrs(null, ratingFromAttempt(false, 'sure')).intervalDays,
      sameDay: false,
    });

    const g1 = await answer(s1, item, 1, 'sure');
    assert.equal(g1.correct, true);
    const today = (await db.query('select traps.today() as d')).rows[0].d;
    const due1 = (await db.query('select due_on - traps.today() as diff from traps.item_schedule where student_id = $1 and item_id = $2', [s1, item])).rows[0].diff;
    assert.equal(due1, pNew.sure);
    assert.ok(today);

    // Same-day repeat: preview reports sameDay = true and interval does not move on repeat.
    const pSame = await call(s1, 'traps.preview_intervals($1::uuid)', [item]);
    assert.equal(pSame.sameDay, true);
    assert.equal(pSame.sure, pNew.sure);
    await answer(s1, item, 1, 'sure');
    const dueSame = (await db.query('select due_on - traps.today() as diff from traps.item_schedule where student_id = $1 and item_id = $2', [s1, item])).rows[0].diff;
    assert.equal(dueSame, pNew.sure);

    // Aged reps=2 with stability=8, difficulty=5, elapsed=2 days: matches scheduleFsrs
    await db.query("update traps.item_schedule set reps = 2, interval_days = 8, stability = 8, difficulty = 5, last_at = clock_timestamp() - interval '2 days' where student_id = $1 and item_id = $2", [s1, item]);
    const agedState = {stability: 8, difficulty: 5, reps: 2, lapses: 0};
    const pAged = await call(s1, 'traps.preview_intervals($1::uuid)', [item]);
    assert.deepEqual(pAged, {
      sure: scheduleFsrs(agedState, ratingFromAttempt(true, 'sure'), 2).intervalDays,
      unsure: scheduleFsrs(agedState, ratingFromAttempt(true, 'unsure'), 2).intervalDays,
      guess: scheduleFsrs(agedState, ratingFromAttempt(true, 'guess'), 2).intervalDays,
      wrong: scheduleFsrs(agedState, ratingFromAttempt(false, 'sure'), 2).intervalDays,
      sameDay: false,
    });
    await answer(s1, item, 1, 'sure');
    const dueAged = (await db.query('select due_on - traps.today() as diff from traps.item_schedule where student_id = $1 and item_id = $2', [s1, item])).rows[0].diff;
    assert.equal(dueAged, pAged.sure);

    // Wrong answer resets due interval to 1 day and increments lapses
    await answer(s1, item, 0, 'sure');
    const dueWrong = (await db.query('select due_on - traps.today() as diff, lapses from traps.item_schedule where student_id = $1 and item_id = $2', [s1, item])).rows[0];
    assert.equal(dueWrong.diff, 1);
    assert.equal(dueWrong.lapses, 1);
  });

  await t.test('4.4 question_view embeds intervalPreview matching preview_intervals in daily_set and bank_page across new, same-day, aged, and wrong schedules', async () => {
    const who = await newId('student');
    // Pick 4 items from distinct concepts so daily_set includes due + fresh items together
    const byConcept = new Map();
    for (const r of qRows) if (!byConcept.has(r.concept_id)) byConcept.set(r.concept_id, r);
    const [rNew, rSameDay, rAged, rWrong] = [...byConcept.values()].slice(0, 4);
    const [qNew, qSameDay, qAged, qWrong] = [rNew.item_id, rSameDay.item_id, rAged.item_id, rWrong.item_id];

    // Same-day right answer
    await answer(who, qSameDay, 1, 'sure');

    // Aged reps=2 at 8 days (due today so it also appears in daily_set)
    await answer(who, qAged, 1, 'sure');
    await db.query(
      "update traps.attempts set created_at = created_at - interval '2 days' where student_id = $1 and item_id = $2",
      [who, qAged],
    );
    await db.query(
      "update traps.item_schedule set reps = 2, interval_days = 8, stability = 8, difficulty = 5, due_on = traps.today(), last_at = clock_timestamp() - interval '2 days' where student_id = $1 and item_id = $2",
      [who, qAged],
    );

    // Wrong answer (reps=1, lapses=1, interval=1; backdate attempt and due_on so it also appears in daily_set)
    await answer(who, qWrong, 0, 'sure');
    await db.query(
      "update traps.attempts set created_at = created_at - interval '1 day' where student_id = $1 and item_id = $2",
      [who, qWrong],
    );
    await db.query(
      "update traps.item_schedule set due_on = traps.today(), last_at = clock_timestamp() - interval '1 day' where student_id = $1 and item_id = $2",
      [who, qWrong],
    );

    const expected = new Map();
    for (const id of [qNew, qSameDay, qAged, qWrong]) {
      expected.set(id, await call(who, 'traps.preview_intervals($1::uuid)', [id]));
    }
    const newSure = scheduleFsrs(null, ratingFromAttempt(true, 'sure'), 0);
    assert.deepEqual(expected.get(qNew), {
      sure: newSure.intervalDays,
      unsure: scheduleFsrs(null, ratingFromAttempt(true, 'unsure'), 0).intervalDays,
      guess: scheduleFsrs(null, ratingFromAttempt(true, 'guess'), 0).intervalDays,
      wrong: scheduleFsrs(null, ratingFromAttempt(false, 'sure'), 0).intervalDays,
      sameDay: false,
    });
    const sameDayState = {stability: newSure.stability, difficulty: newSure.difficulty, reps: 1, lapses: 0};
    assert.deepEqual(expected.get(qSameDay), {
      sure: newSure.intervalDays,
      unsure: newSure.intervalDays,
      guess: scheduleFsrs(sameDayState, ratingFromAttempt(true, 'guess'), 0).intervalDays,
      wrong: scheduleFsrs(sameDayState, ratingFromAttempt(false, 'sure'), 0).intervalDays,
      sameDay: true,
    });
    const agedState = {stability: 8, difficulty: 5, reps: 2, lapses: 0};
    assert.deepEqual(expected.get(qAged), {
      sure: scheduleFsrs(agedState, ratingFromAttempt(true, 'sure'), 2).intervalDays,
      unsure: scheduleFsrs(agedState, ratingFromAttempt(true, 'unsure'), 2).intervalDays,
      guess: scheduleFsrs(agedState, ratingFromAttempt(true, 'guess'), 2).intervalDays,
      wrong: scheduleFsrs(agedState, ratingFromAttempt(false, 'sure'), 2).intervalDays,
      sameDay: false,
    });
    const wrongAfterFirst = scheduleFsrs(null, ratingFromAttempt(false, 'sure'), 0);
    const wrongState = {stability: wrongAfterFirst.stability, difficulty: wrongAfterFirst.difficulty, reps: 1, lapses: 1};
    assert.deepEqual(expected.get(qWrong), {
      sure: scheduleFsrs(wrongState, ratingFromAttempt(true, 'sure'), 1).intervalDays,
      unsure: scheduleFsrs(wrongState, ratingFromAttempt(true, 'unsure'), 1).intervalDays,
      guess: scheduleFsrs(wrongState, ratingFromAttempt(true, 'guess'), 1).intervalDays,
      wrong: scheduleFsrs(wrongState, ratingFromAttempt(false, 'sure'), 1).intervalDays,
      sameDay: false,
    });

    // bank_page covers all 4 schedule states across initial and cursor load-ahead pages
    const bankItems = [];
    let afterHash = null;
    let afterId = null;
    for (let guard = 0; guard < 5; guard++) {
      const page = await call(
        who,
        'traps.bank_page($1::text[], $2::text, $3::text[], $4::text, $5::text, $6::text, $7::uuid, $8::int)',
        [null, null, ['all'], 'any', '0123456789abcdef0123456789abcdef', afterHash, afterId, 10],
      );
      bankItems.push(...page.items);
      if (!page.hasMore || !page.nextCursor) break;
      [afterHash, afterId] = page.nextCursor.split('.');
    }
    const bankById = new Map(bankItems.map((it) => [it.itemId, it]));
    for (const id of [qNew, qSameDay, qAged, qWrong]) {
      assert.ok(bankById.has(id), `bank_page missing ${id}`);
      assert.deepEqual(bankById.get(id).intervalPreview, expected.get(id), `bank_page intervalPreview mismatch for ${id}`);
    }
    assert.ok(!JSON.stringify(bankItems).includes('answerIndex'));
    assert.ok(!JSON.stringify(bankItems).includes('Rationale'));
    assert.ok(!JSON.stringify(bankItems).includes('"findings"'));

    // daily_set returns items whose intervalPreview matches preview_intervals exactly
    const daily = await call(who, 'traps.daily_set(false)');
    assert.ok(daily.items.length > 0);
    for (const item of daily.items) {
      const p = await call(who, 'traps.preview_intervals($1::uuid)', [item.itemId]);
      assert.deepEqual(item.intervalPreview, p, `daily_set intervalPreview mismatch for ${item.itemId}`);
    }
    const dailyById = new Map(daily.items.map((it) => [it.itemId, it]));
    assert.deepEqual(dailyById.get(qNew)?.intervalPreview, expected.get(qNew));
    assert.deepEqual(dailyById.get(qAged)?.intervalPreview, expected.get(qAged));
    assert.deepEqual(dailyById.get(qWrong)?.intervalPreview, expected.get(qWrong));
    assert.ok(!JSON.stringify(daily.items).includes('answerIndex'));
    assert.ok(!JSON.stringify(daily.items).includes('Rationale'));
    assert.ok(!JSON.stringify(daily.items).includes('"findings"'));

    // Without gate.actor(), traps.question_view still works and returns intervalPreview: null
    const noActor = (await db.query(
      'select traps.question_view($1::uuid, $2::text, $3::jsonb) as r',
      [qNew, rNew.concept_id, rNew.body],
    )).rows[0].r;
    assert.equal(noActor.itemId, qNew);
    assert.equal(noActor.intervalPreview, null);
  });

  await t.test('4.1 queue_counts equals queue_set length for all three queues', async () => {
    const who = await newId('student');
    // Seed 2 wrong answers (one sure -> confident miss + recent mistake, one unsure -> recent mistake)
    await answer(who, qRows[0].item_id, 0, 'sure');
    await answer(who, qRows[1].item_id, 0, 'unsure');
    // Make qRows[2] slipping (due today)
    await answer(who, qRows[2].item_id, 1, 'sure');
    await db.query('update traps.item_schedule set due_on = traps.today() where student_id = $1 and item_id = $2', [who, qRows[2].item_id]);

    const counts = await call(who, 'traps.queue_counts()');
    const sSet = await call(who, 'traps.queue_set($1, $2)', ['slipping', 50]);
    const rSet = await call(who, 'traps.queue_set($1, $2)', ['recent_mistakes', 50]);
    const cSet = await call(who, 'traps.queue_set($1, $2)', ['confident_misses', 50]);

    assert.equal(counts.slipping, sSet.length);
    assert.equal(counts.recentMistakes, rSet.length);
    assert.equal(counts.confidentMisses, cSet.length);
    assert.equal(counts.slipping, 1);
    assert.equal(counts.recentMistakes, 2);
    assert.equal(counts.confidentMisses, 1);
    // Keys never leaked
    assert.ok(!JSON.stringify(cSet).includes('answerIndex'));
  });

  await t.test('4.3 concept_clearance matches SQL clearance rule across edge cases', async () => {
    const who = await newId('student');
    const cId = 'MED-mp-1';
    const cQs = qRows.filter((r) => r.concept_id === cId);
    const gt = await call(who, 'traps.log_gt($1, $2, current_date, null, 100, 10)', ['Portal', 'GT 1']);
    await call(who, 'traps.add_entry($1::uuid, $2, null, null, false)', [gt, cId]);

    // Hunt answer does not count toward clearance
    await answer(who, cQs[0].item_id, 1, null, 'hunt');
    let cc = await call(who, 'traps.concept_clearance($1)', [cId]);
    assert.equal(cc.sureCorrect.length, 0);
    assert.equal(cc.clearedAt, null);

    // Same question answered Sure-correct twice -> still 1 distinct item
    await answer(who, cQs[0].item_id, 1, 'sure', 'practice');
    await answer(who, cQs[0].item_id, 1, 'sure', 'practice');
    cc = await call(who, 'traps.concept_clearance($1)', [cId]);
    assert.equal(cc.sureCorrect.length, 1);
    assert.ok(cc.nextEligibleOn);
    assert.equal(cc.clearedAt, null);

    // Different question less than 7 days apart -> still not cleared
    await answer(who, cQs[1].item_id, 1, 'sure', 'practice');
    cc = await call(who, 'traps.concept_clearance($1)', [cId]);
    assert.equal(cc.clearedAt, null);

    // Backdate first attempt by 8 days, then answer different question -> cleared!
    await db.query("update traps.entries set created_at = created_at - interval '10 days' where student_id = $1 and concept_id = $2", [who, cId]);
    await db.query("update traps.attempts set created_at = created_at - interval '8 days' where student_id = $1 and item_id = $2", [who, cQs[0].item_id]);
    await answer(who, cQs[2].item_id, 1, 'sure', 'practice');
    cc = await call(who, 'traps.concept_clearance($1)', [cId]);
    assert.ok(cc.clearedAt);
  });

  await t.test('5.1 & D5 saved_items, bank_source_counts, and bank_custom_set', async () => {
    const who = await newId('student');
    const t1 = await call(who, 'traps.toggle_saved_item($1::uuid)', [qRows[0].item_id]);
    assert.equal(t1.saved, true);
    assert.deepEqual(await call(who, 'traps.saved_item_ids()'), [qRows[0].item_id]);
    // Student isolation
    assert.deepEqual(await call(s2, 'traps.saved_item_ids()'), []);

    await answer(who, qRows[1].item_id, 1, 'guess');
    const counts = await call(who, 'traps.bank_source_counts($1::text[])', [['Medicine']]);
    assert.equal(counts.saved, 1);
    assert.equal(counts.guessed_right, 1);

    const custom = await call(who, 'traps.bank_custom_set($1::text[], $2::text[], $3, $4)', [['Medicine'], ['saved', 'guessed_right'], 'any', 10]);
    assert.equal(custom.length, 2);
    assert.ok(!JSON.stringify(custom).includes('answerIndex'));

    const t2 = await call(who, 'traps.toggle_saved_item($1::uuid)', [qRows[0].item_id]);
    assert.equal(t2.saved, false);
  });

  await t.test('5.3 & D4 subject_readiness enforces 10-question minimum and 80/60 bands', async () => {
    const who = await newId('student');
    const medQs = qRows.filter((r) => r.concept_id.startsWith('MED-'));
    // Answer 10 Medicine questions Sure-correct with long interval -> Ready; Pharmacology has 0 -> insufficient
    for (const q of medQs.slice(0, 10)) {
      await answer(who, q.item_id, 1, 'sure');
    }
    await db.query('update traps.item_schedule set interval_days = 120 where student_id = $1', [who]);
    const rows = await call(who, 'traps.subject_readiness()');
    const med = rows.find((r) => r.subject === 'Medicine');
    const phr = rows.find((r) => r.subject === 'Pharmacology');
    assert.equal(med.studied, 10);
    assert.equal(med.band, 'ready');
    assert.ok(med.projectedRecall >= 80);
    assert.equal(phr.band, 'insufficient');
    assert.equal(phr.projectedRecall, null);
  });

  await t.test('5.4 & D2 option shares are live: null below 50 first attempts, shown from the 50th', async () => {
    const target = qRows.at(-1);
    // 49 students answer (first attempts): 30 pick option 1, 19 pick option 0. No refresh job needed.
    let last = null;
    let repeat = null;
    for (let i = 0; i < 49; i++) {
      const st = await newId('student');
      last = await answer(st, target.item_id, i < 30 ? 1 : 0, 'sure');
      if (i === 0) repeat = st;
    }
    assert.equal(last.optionShares, null); // 49 first attempts
    // A second answer by the same student is not a first attempt and does not count.
    const again = await answer(repeat, target.item_id, 0, 'sure');
    assert.equal(again.optionShares, null);

    // The 50th student's own answer is counted before shares are returned.
    const at50 = await answer(await newId('student'), target.item_id, 1, 'sure');
    assert.ok(at50.optionShares);
    assert.equal(at50.optionShares.attempts, 50);
    assert.equal(at50.optionShares.shares.find((s) => s.optionIndex === 1).picks, 31);
    assert.equal(at50.optionShares.shares.find((s) => s.optionIndex === 0).picks, 19);
    assert.equal(at50.optionShares.correctPct, 62);

    // The repair rebuild gives the same numbers as the trigger.
    await as(lead, 'recall_lead', 'select study_api.refresh_option_shares()');
    const rebuilt = await answer(await newId('student'), target.item_id, 1, 'sure');
    assert.equal(rebuilt.optionShares.attempts, 51);
    assert.equal(rebuilt.optionShares.shares.find((s) => s.optionIndex === 1).picks, 32);
  });

  await t.test('5.5 followable question_issues lifecycle and student isolation', async () => {
    const who = await newId('student');
    const target = qRows[1];
    await answer(who, target.item_id, 0, 'sure');
    await call(who, 'traps.report_question_issue($1::uuid, $2::uuid, $3, $4)', [target.item_id, target.version_id, 'wording', 'Stem says mg instead of mcg']);

    const mine = await call(who, 'traps.my_question_issues()');
    assert.equal(mine.length, 1);
    assert.equal(mine[0].status, 'received');
    assert.equal(mine[0].note, 'Stem says mg instead of mcg');
    assert.deepEqual(await call(s2, 'traps.my_question_issues()'), []);

    // Student cannot update status
    await assert.rejects(call(who, 'study_api.update_question_issue($1::uuid, $2, $3, null, $4)', [mine[0].id, 'fixed', 'Nope', 'Medicine']), DENIED);

    // Lead reviewer moves to in_review -> fixed
    await as(lead, 'recall_lead', 'select study_api.update_question_issue($1::uuid, $2, $3, null, $4)', [mine[0].id, 'in_review', null, 'Pharmacology']);
    await as(lead, 'recall_lead', 'select study_api.update_question_issue($1::uuid, $2, $3, $4::uuid, $5)', [mine[0].id, 'fixed', 'Corrected unit to mcg.', target.version_id, 'Pharmacology']);
    const updated = (await call(who, 'traps.my_question_issues()'))[0];
    assert.equal(updated.status, 'fixed');
    assert.equal(updated.resolutionNote, 'Corrected unit to mcg.');
    assert.equal(updated.reviewerRole, 'A pharmacology reviewer');
    assert.ok(updated.resolvedAt);
    assert.equal(await call(who, 'traps.resolved_issues_count()'), 1);
  });

  await t.test('6.1 findings validation and post-grade reveal only', async () => {
    const withFindings = qRows.find((r) => Array.isArray(r.body.findings) && r.body.findings.length > 0);
    assert.ok(withFindings);
    // Out-of-bounds finding rejected on insert
    await assert.rejects(
      db.query(`insert into gate.versions(item_id, body) values ($1, $2::jsonb)`, [withFindings.item_id, JSON.stringify({stem: 'Short', findings: [{start: 0, end: 99}]})]),
      INVALID,
    );
    // Pre-grade question_view has no findings; post-grade answer has findings
    const pre = await call(s2, 'traps.queue_set($1, $2)', ['slipping', 5]);
    assert.ok(!JSON.stringify(pre).includes('findings'));
    const graded = await answer(s2, withFindings.item_id, 1, 'sure');
    assert.deepEqual(graded.findings, [{start: 0, end: 12}]);
  });

  await t.test('6.2 contrast cards obey the review gate', async () => {
    const who = await newId('student');
    assert.equal(await call(who, 'traps.contrast_card_for_concept($1)', ['MED-mp-1']), null);

    // Draft a contrast card through the gate
    const body = {
      conceptA: 'MED-mp-1',
      conceptB: 'MED-mp-2',
      titleA: 'Medicine MP 1',
      titleB: 'Medicine MP 2',
      rows: [
        {feature: 'Onset', a: 'Acute', b: 'Insidious'},
        {feature: 'Marker', a: 'Positive A', b: 'Positive B'},
        {feature: 'First-line', a: 'Drug X', b: 'Drug Y'},
        {feature: 'Biopsy', a: 'Pattern 1', b: 'Pattern 2'},
      ],
      tell: 'Look for acute onset with Positive A.',
      sources: [],
    };
    const cardItemId = (await as(agent, 'recall_agent', 'select study_api.draft($1, $2, $3, $4::jsonb)', ['contrast', 'C', 'normal', JSON.stringify(body)])).rows[0].draft;
    const cardVerId = (await db.query('select current_version_id from gate.items where id = $1', [cardItemId])).rows[0].current_version_id;
    // Unreleased contrast card is still invisible to students
    assert.equal(await call(who, 'traps.contrast_card_for_concept($1)', ['MED-mp-1']), null);

    for (const r of [rev1, rev2]) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [cardVerId, 'approve', 'Contrast reviewed']);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [cardVerId, 'Original table']);
    await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [[...versions, cardVerId]]);

    const card = await call(who, 'traps.contrast_card_for_concept($1)', ['MED-mp-1']);
    assert.ok(card);
    assert.equal(card.rows.length, 4);
    assert.equal(card.tell, 'Look for acute onset with Positive A.');
    const set = await call(who, 'traps.contrast_set($1::uuid, $2)', [card.cardId, 5]);
    assert.equal(set.length, 5);
    assert.ok(set.every((q) => q.conceptId === 'MED-mp-1' || q.conceptId === 'MED-mp-2'));
    assert.ok(!JSON.stringify(set).includes('answerIndex'));

    // Second trigger: two misses on either concept within 30 days, no tag needed.
    assert.equal(await call(who, 'traps.contrast_card_after_misses($1)', ['MED-mp-1']), null);
    const a1 = qRows.find((r) => r.concept_id === 'MED-mp-1').item_id;
    const b1 = qRows.find((r) => r.concept_id === 'MED-mp-2').item_id;
    await answer(who, a1, 0, 'unsure');
    assert.equal(await call(who, 'traps.contrast_card_after_misses($1)', ['MED-mp-1']), null);
    await answer(who, b1, 0, 'unsure');
    const after = await call(who, 'traps.contrast_card_after_misses($1)', ['MED-mp-1']);
    assert.equal(after?.cardId, card.cardId);
    // Older than 30 days no longer counts.
    await db.query("update traps.attempts set created_at = created_at - interval '31 days' where student_id = $1", [who]);
    assert.equal(await call(who, 'traps.contrast_card_after_misses($1)', ['MED-mp-2']), null);
  });

  await t.test('7.1 & 7.2 server-graded timed mock hides keys, persists answers, and grades accurately', async () => {
    const who = await newId('student');
    const mock = await call(who, 'traps.start_mock($1)', ['neet-pg']);
    assert.ok(mock.sessionId);
    assert.ok(mock.deadlineAt);
    assert.ok(mock.items.length > 0);
    assert.ok(!JSON.stringify(mock).includes('answerIndex') && !JSON.stringify(mock).includes('Rationale'));

    // Resuming returns same session
    const resumed = await call(who, 'traps.start_mock($1)', ['neet-pg']);
    assert.equal(resumed.sessionId, mock.sessionId);

    // Save 3 answers: 1 sure-right (+4), 1 sure-wrong (-1), 1 guess-right (+4)
    await call(who, 'traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)', [mock.sessionId, 0, [1], 'sure', false, true]);
    await call(who, 'traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)', [mock.sessionId, 1, [0], 'sure', true, true]);
    await call(who, 'traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)', [mock.sessionId, 2, [1], 'guess', false, true]);

    // Another student cannot save to this session
    await assert.rejects(
      call(s2, 'traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)', [mock.sessionId, 0, [0], 'sure', false, true]),
      WRONG_STATE,
    );

    const res = await call(who, 'traps.submit_mock($1::uuid)', [mock.sessionId]);
    assert.equal(res.correct, 2);
    assert.equal(res.wrong, 1);
    assert.equal(res.score, 7); // 2*4 - 1 = 7
    assert.equal(res.byConfidence.sure.right, 1);
    assert.equal(res.byConfidence.sure.wrong, 1);
    assert.equal(res.byConfidence.sure.marks, 3);
    assert.equal(res.confidentMisses.count, 1);
    assert.equal(res.confidentMisses.marksLost, 1);
    assert.equal(res.guessAccuracy.answered, 1);
    assert.equal(res.guessAccuracy.correct, 1);
    assert.equal(res.guessAccuracy.breakEvenRate, 20);

    // Idempotent re-submit & post-submit save rejected
    assert.deepEqual(await call(who, 'traps.submit_mock($1::uuid)', [mock.sessionId]), res);
    await assert.rejects(
      call(who, 'traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)', [mock.sessionId, 0, [0], 'sure', false, true]),
      WRONG_STATE,
    );

    const recent = await call(who, 'traps.recent_mocks($1)', [5]);
    assert.equal(recent.length, 1);
    assert.equal(recent[0].sessionId, mock.sessionId);
  });

  await t.test('7 mock review and confident-miss practice only after submit; held baseline items stay out', async () => {
    const who = await newId('student');
    // An unfinished baseline holds its questions: the mock and the builder must not serve them.
    const base = await call(who, 'traps.start_diagnostic($1)', ['baseline']);
    // The fixture bank is smaller than a baseline, so it holds every question: no mock can start.
    assert.equal(base.items.length, qRows.length);
    await assert.rejects(call(who, 'traps.start_mock($1)', ['ini-cet']), WRONG_STATE);
    // Hold just three, as a full-size bank would leave most questions free.
    const keep = base.items.slice(0, 3).map((i) => i.itemId);
    await db.query(
      `update traps.diagnostics set item_ids = $2::uuid[],
        version_ids = (select array_agg(p.version_id order by array_position($2::uuid[], p.item_id)) from traps.published p where p.item_id = any($2::uuid[]))
       where student_id = $1 and kind = 'baseline'`, [who, keep]);
    const held = new Set(keep);
    const mock = await call(who, 'traps.start_mock($1)', ['ini-cet']);
    assert.ok(mock.items.every((i) => !held.has(i.itemId)));
    const custom = await call(who, 'traps.bank_custom_set($1::text[], $2::text[], $3, $4)', [null, ['all'], 'any', 50]);
    assert.ok(custom.every((i) => !held.has(i.itemId)));
    const counts = await call(who, 'traps.bank_source_counts($1::text[])', [null]);
    assert.equal(counts.all, qRows.length - held.size);

    // Before submission there is no review and no practice set.
    await assert.rejects(call(who, 'traps.mock_review($1::uuid)', [mock.sessionId]), WRONG_STATE);
    await assert.rejects(call(who, 'traps.mock_misses_set($1::uuid, $2)', [mock.sessionId, 20]), WRONG_STATE);

    // Every fixture key is option 1: 0 = Sure-wrong, 1 = Unsure-wrong, 2 = Sure-right.
    await call(who, 'traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)', [mock.sessionId, 0, [0], 'sure', false, true]);
    await call(who, 'traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)', [mock.sessionId, 1, [2], 'unsure', false, true]);
    await call(who, 'traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)', [mock.sessionId, 2, [1], 'sure', false, true]);
    await call(who, 'traps.submit_mock($1::uuid)', [mock.sessionId]);

    const review = await call(who, 'traps.mock_review($1::uuid)', [mock.sessionId]);
    assert.equal(review.length, mock.items.length);
    assert.deepEqual(review.filter((r) => r.outcome === 'wrong').map((r) => r.itemIndex), [0, 1]); // Sure-and-wrong first
    assert.equal(review[0].itemIndex, 0);
    assert.equal(review[0].outcome, 'wrong');
    assert.equal(review[0].sectionIndex, 0);
    assert.deepEqual(review[0].answerIndices, [1]);
    assert.deepEqual(review[0].selectedIndices, [0]);
    assert.equal(review[0].options[1].rationale, 'Rationale 1');
    assert.equal(review.find((r) => r.itemIndex === 2).outcome, 'correct');
    assert.equal(review.find((r) => r.itemIndex === 3).outcome, 'skipped');

    const misses = await call(who, 'traps.mock_misses_set($1::uuid, $2)', [mock.sessionId, 20]);
    assert.equal(misses.length, 1);
    assert.equal(misses[0].itemId, mock.items[0].itemId);
    assert.ok(!JSON.stringify(misses).includes('Rationale'));

    // Another student cannot read this mock's review.
    await assert.rejects(call(s2, 'traps.mock_review($1::uuid)', [mock.sessionId]), WRONG_STATE);
  });

  await t.test('7.3 server-enforced section timers, section locking, active_mock auto-resume, and zero-wrong review', async () => {
    const who = await newId('student');

    // No active mock initially; active_mock does not create a session.
    assert.equal(await call(who, 'traps.active_mock()'), null);

    const mock = await call(who, 'traps.start_mock($1)', ['neet-pg']);
    assert.equal(mock.activeSectionIndex, 0);
    assert.equal(mock.lastVisitedIndex, 0);
    assert.equal(mock.sections.length, 5);
    assert.ok(mock.sections[0].durationSeconds >= 60);
    assert.ok(mock.sections[0].startedAt);
    assert.ok(mock.sections[0].deadlineAt);
    assert.equal(mock.sections[0].locked, false);
    assert.equal(mock.sections[1].startedAt, null);
    assert.equal(mock.sections[1].deadlineAt, null);
    assert.equal(mock.sections[1].locked, false);

    // Saving in active section succeeds; saving in a future section is rejected and leaves answers unchanged.
    const sec0End = mock.sections[0].endIndex;
    await call(who, 'traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)', [mock.sessionId, 0, [1], 'sure', true, true]);
    await call(who, 'traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)', [mock.sessionId, 1, [1], 'unsure', false, true]);
    await assert.rejects(
      call(who, 'traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)', [mock.sessionId, sec0End, [1], 'sure', false, true]),
      WRONG_STATE,
    );
    const futureSaved = (await db.query('select count(*)::int as c from traps.mock_answers where session_id = $1 and item_index = $2', [mock.sessionId, sec0End])).rows[0].c;
    assert.equal(futureSaved, 0);

    // active_mock resumes the active session with saved answers, marked flag, and lastVisitedIndex.
    const active = await call(who, 'traps.active_mock()');
    assert.equal(active.sessionId, mock.sessionId);
    assert.equal(active.activeSectionIndex, 0);
    assert.equal(active.lastVisitedIndex, 1);
    assert.equal(active.items[0].marked, true);
    assert.deepEqual(active.items[0].selectedIndices, [1]);

    // Advance from Section 0 to Section 1: Section 0 locks permanently, Section 1 opens with a fresh deadline.
    const afterAdv = await call(who, 'traps.advance_mock_section($1::uuid, $2)', [mock.sessionId, 0]);
    assert.equal(afterAdv.activeSectionIndex, 1);
    assert.equal(afterAdv.sections[0].locked, true);
    assert.ok(afterAdv.sections[0].lockedAt);
    assert.equal(afterAdv.sections[1].locked, false);
    assert.ok(afterAdv.sections[1].startedAt);
    assert.ok(afterAdv.sections[1].deadlineAt);

    // Idempotent duplicate advance with stale expectedSection returns current state without skipping Section 1.
    const dupAdv = await call(who, 'traps.advance_mock_section($1::uuid, $2)', [mock.sessionId, 0]);
    assert.equal(dupAdv.activeSectionIndex, 1);

    // Writing to locked Section 0 is rejected and preserves the previously saved answer.
    await assert.rejects(
      call(who, 'traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)', [mock.sessionId, 0, [0], 'guess', false, true]),
      WRONG_STATE,
    );
    const lockedRow = (await db.query('select selected_indices, confidence, marked from traps.mock_answers where session_id = $1 and item_index = 0', [mock.sessionId])).rows[0];
    assert.deepEqual(lockedRow.selected_indices, [1]);
    assert.equal(lockedRow.confidence, 'sure');
    assert.equal(lockedRow.marked, true);

    // Saving in active Section 1 succeeds.
    await call(who, 'traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)', [mock.sessionId, sec0End, [1], 'sure', false, true]);

    // Expired section deadline beyond grace window rejects save_mock_answer.
    await db.query(
      `update traps.mock_sessions
       set sections = jsonb_set(sections, '{1,deadlineAt}', to_jsonb(clock_timestamp() - interval '30 seconds'))
       where id = $1`,
      [mock.sessionId],
    );
    await assert.rejects(
      call(who, 'traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)', [mock.sessionId, sec0End, [0], 'guess', false, true]),
      WRONG_STATE,
    );

    // active_mock auto-advances an expired section into Section 2.
    const autoAdv = await call(who, 'traps.active_mock()');
    assert.equal(autoAdv.activeSectionIndex, 2);
    assert.equal(autoAdv.sections[1].locked, true);
    assert.equal(autoAdv.sections[2].locked, false);
    assert.ok(autoAdv.sections[2].deadlineAt);

    // Expiring all remaining sections causes active_mock to auto-submit the session.
    await db.query(
      `update traps.mock_sessions
       set sections = jsonb_set(sections, '{2,deadlineAt}', to_jsonb(clock_timestamp() - interval '30 minutes'))
       where id = $1`,
      [mock.sessionId],
    );
    assert.equal(await call(who, 'traps.active_mock()'), null);

    // Auto-submitted mock has zero wrong answers, yet mock_review returns all items with outcome, marked, and sectionIndex.
    const res = await call(who, 'traps.mock_result($1::uuid)', [mock.sessionId]);
    assert.equal(res.wrong, 0);
    assert.equal(res.correct, 3);
    const fullReview = await call(who, 'traps.mock_review($1::uuid)', [mock.sessionId]);
    assert.equal(fullReview.length, mock.items.length);
    assert.equal(fullReview.filter((r) => r.outcome === 'correct').length, 3);
    assert.equal(fullReview.filter((r) => r.outcome === 'skipped').length, mock.items.length - 3);
    assert.equal(fullReview.filter((r) => r.marked).length, 1);
    assert.equal(fullReview.find((r) => r.itemIndex === sec0End).sectionIndex, 1);
  });

  await t.test('4.9 recheck_dropped_set serves the Sure-at-baseline items missed on day 30, and only after both finish', async () => {
    const who = await newId('student');
    const picks = qRows.slice(0, 3);
    const ids = picks.map((r) => r.item_id);
    const vers = picks.map((r) => r.version_id);
    await db.query(
      `insert into traps.diagnostics (student_id, kind, item_ids, version_ids, started_at)
       values ($1, 'baseline', $2::uuid[], $3::uuid[], clock_timestamp() - interval '1 hour')`, [who, ids, vers]);
    await answer(who, ids[0], 1, 'sure', 'diagnostic');
    await answer(who, ids[1], 1, 'sure', 'diagnostic');
    await answer(who, ids[2], 1, 'unsure', 'diagnostic');
    await db.query("update traps.diagnostics set finished_at = clock_timestamp() where student_id = $1 and kind = 'baseline'", [who]);
    assert.deepEqual(await call(who, 'traps.recheck_dropped_set()'), []);

    await db.query(
      `insert into traps.diagnostics (student_id, kind, item_ids, version_ids, started_at)
       values ($1, 'recheck', $2::uuid[], $3::uuid[], clock_timestamp())`, [who, ids, vers]);
    await answer(who, ids[0], 0, 'unsure', 'recheck');
    await answer(who, ids[1], 1, 'sure', 'recheck');
    // Not finished yet: nothing to practise.
    assert.deepEqual(await call(who, 'traps.recheck_dropped_set()'), []);
    // The last answer closes the recheck.
    await answer(who, ids[2], 0, 'sure', 'recheck');
    await db.query("update traps.diagnostics set finished_at = coalesce(finished_at, clock_timestamp()) where student_id = $1 and kind = 'recheck'", [who]);

    const set = await call(who, 'traps.recheck_dropped_set()');
    // Sure then missed (even answered Unsure on day 30) is in; Unsure at baseline is not.
    assert.deepEqual(set.map((i) => i.itemId), [ids[0]]);
    assert.ok(!JSON.stringify(set).includes('Rationale'));
    // The set matches the comparison's own list.
    const cmp = await call(who, 'traps.progress()');
    if (cmp?.comparison?.sureDropped) assert.deepEqual(cmp.comparison.sureDropped.map((d) => d.itemId), [ids[0]]);
  });
});
