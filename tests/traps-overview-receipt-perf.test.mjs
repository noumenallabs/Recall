import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const TARGET_MIGRATION = '202612280100_traps_indexes_overview_receipt.sql';

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function parseSharedHits(planLines) {
  const bufLine = planLines.find((l) => /^\s*Buffers:/.test(l));
  const match = bufLine && /shared hit=(\d+)/.exec(bufLine);
  return match ? Number(match[1]) : 0;
}

test('traps indexes and overview/receipt rewrites: parity, EXPLAIN plans, and 100-student benchmark', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  const allMigrations = (await readdir('postgres/migrations')).filter((f) => f.endsWith('.sql')).sort();
  const targetIdx = allMigrations.indexOf(TARGET_MIGRATION);
  assert.ok(targetIdx > 0, `expected ${TARGET_MIGRATION} in postgres/migrations/`);

  // Apply all migrations prior to our target migration so we can capture exact BEFORE parity & metrics.
  for (const file of allMigrations.slice(0, targetIdx)) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }

  const mkActor = async (role) => {
    const id = crypto.randomUUID();
    await db.query(
      'insert into gate.members(user_id, role, credential_verified_at) values($1, $2, now())',
      [id, role],
    );
    return id;
  };

  const as = (user, expr, args = [], role = 'recall_web') =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: user})]);
      return tx.query(`select ${expr} as res`, args);
    });

  const explainAs = (user, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: user})]);
      const res = await tx.query(`explain (analyze, buffers) ${sql}`, args);
      return res.rows.map((r) => r['QUERY PLAN']);
    });

  // Seed 24 concepts across 6 subjects: first 18 are studyable (have published note + question),
  // last 6 are non-studyable (waiting for released material).
  const subjects = ['Medicine', 'Surgery', 'Pathology', 'Pharmacology', 'Anatomy', 'Physiology'];
  const concepts = [];
  for (let c = 0; c < 24; c++) {
    const conceptId = `MED-perf-${String(c).padStart(2, '0')}`;
    const subject = subjects[c % subjects.length];
    const title = `Perf concept ${String(c).padStart(2, '0')}`;
    concepts.push({conceptId, subject, title, studyable: c < 18});
    await db.query(
      'insert into traps.concepts(concept_id, subject, title) values($1, $2, $3)',
      [conceptId, subject, title],
    );
  }

  const lead = await mkActor('lead_reviewer');
  const questionByConcept = new Map();
  for (const c of concepts.filter((x) => x.studyable)) {
    for (const kind of ['note', 'question']) {
      const itemId = crypto.randomUUID();
      const versionId = crypto.randomUUID();
      const body = kind === 'note'
        ? {itemId: `N-${c.conceptId}`, conceptId: c.conceptId, title: c.title, core: 'Core', trap: 'Trap', anchors: []}
        : {
            itemId: `Q-${c.conceptId}`,
            conceptId: c.conceptId,
            title: `Q ${c.conceptId}`,
            stem: 'Clinical vignette.',
            options: [0, 1, 2, 3].map((k) => ({text: `Opt ${k}`, rationale: `Rat ${k}`})),
            answerIndex: 1,
            anchors: [],
          };
      await db.query("insert into gate.items(id, kind, tier, purpose) values($1, $2, 'C', 'normal')", [itemId, kind]);
      await db.query('insert into gate.versions(id, item_id, body) values($1, $2, $3::jsonb)', [versionId, itemId, JSON.stringify(body)]);
      await db.query(
        'insert into traps.published(item_id, kind, concept_id, body, version_id) values($1, $2, $3, $4::jsonb, $5)',
        [itemId, kind, c.conceptId, JSON.stringify(body), versionId],
      );
      if (kind === 'question') questionByConcept.set(c.conceptId, {itemId, versionId});
    }
  }

  // Seed 100 students: 1 target student (50 GTs, 1,000 entries) + 99 other students (20 GTs each, 20 entries each = 1,980 GTs, 39,600 entries).
  // Total = 2,030 traps.gt_logs rows and 40,600 traps.entries rows.
  const targetStudent = await mkActor('student');
  const otherStudents = [];
  for (let s = 0; s < 99; s++) {
    otherStudents.push(await mkActor('student'));
  }

  // Insert 99 other students' GTs (1,980) and entries (39,600) in batches.
  const baseTime = new Date('2026-06-01T10:00:00Z').getTime();
  const otherGtIds = [];
  {
    const gtRows = [];
    for (let s = 0; s < otherStudents.length; s++) {
      const sid = otherStudents[s];
      for (let g = 0; g < 20; g++) {
        const gtId = crypto.randomUUID();
        const takenDate = new Date(baseTime + g * 86400_000).toISOString().slice(0, 10);
        const createdAt = new Date(baseTime + (s * 20 + g) * 60_000).toISOString();
        otherGtIds.push({gtId, sid});
        gtRows.push(`('${gtId}', '${sid}', 'Marrow', 'Other GT ${g}', '${takenDate}', 180, 10, '${createdAt}')`);
      }
    }
    await db.exec(
      `insert into traps.gt_logs(id, student_id, platform, name, taken_on, answered, flagged, created_at)
       values ${gtRows.join(',')}`,
    );
  }

  // Insert 39,600 entries for other students in chunks of 4,000 rows.
  {
    let entryRows = [];
    for (let i = 0; i < otherGtIds.length; i++) {
      const {gtId, sid} = otherGtIds[i];
      for (let e = 0; e < 20; e++) {
        const conceptId = concepts[(i + e) % concepts.length].conceptId;
        entryRows.push(`('${gtId}', '${sid}', '${conceptId}', null, false)`);
      }
      if (entryRows.length >= 4000 || i === otherGtIds.length - 1) {
        await db.exec(
          `insert into traps.entries(gt_id, student_id, concept_id, not_listed_subject, key_disputed)
           values ${entryRows.join(',')}`,
        );
        entryRows = [];
      }
    }
  }

  // Seed target student's 50 GTs (1,000 entries total) including all edge cases:
  // - gt 0: earliest GT (null previous GT), 20 entries
  // - gt 1: zero entries GT (0 entries)
  // - gt 2: 40 entries (offsets gt 1's 0 entries to keep exact 1,000 entries for target student)
  // - gt 3: traps > answered - flagged (answered=15, flagged=5 -> unflagged=10 < 20 traps -> rate=null)
  // - gt 4: rich edge-case GT:
  //     * disputed-only concept (concepts[15] logged twice, both key_disputed=true)
  //     * mixed disputed + undisputed concept (concepts[14] logged twice, one disputed, one not)
  //     * not-listed subjects (3 entries with concept_id=null, 1 of them disputed)
  //     * cleared concept (concepts[0], cleared_at set)
  //     * held-back concept (concepts[1], recent sure-correct non-hunt attempt)
  //     * ready concept (concepts[2], studyable, uncleared, not held back)
  //     * waiting concept (concepts[18], non-studyable)
  //     * repeat concepts (times_logged >= 2)
  // - gts 5..49: 20 entries each; gt 49 is latest GT
  const targetGts = [];
  const conceptLogCounts = new Map();
  const bumpConcept = (cid) => conceptLogCounts.set(cid, (conceptLogCounts.get(cid) ?? 0) + 1);

  {
    const gtRows = [];
    for (let g = 0; g < 50; g++) {
      const gtId = crypto.randomUUID();
      const takenDate = new Date(baseTime + g * 86400_000).toISOString().slice(0, 10);
      const createdAt = new Date(baseTime + g * 86400_000 + 3600_000).toISOString();
      const answered = g === 3 ? 15 : g === 5 ? null : 180;
      const flagged = g === 3 ? 5 : g === 5 ? null : 10;
      targetGts.push({gtId, index: g});
      gtRows.push(
        `('${gtId}', '${targetStudent}', 'Marrow', 'Target GT ${String(g).padStart(2, '0')}', '${takenDate}', ${answered ?? 'null'}, ${flagged ?? 'null'}, '${createdAt}')`,
      );
    }
    await db.exec(
      `insert into traps.gt_logs(id, student_id, platform, name, taken_on, answered, flagged, created_at)
       values ${gtRows.join(',')}`,
    );
  }

  {
    const entryRows = [];
    const pushEntry = (gtId, conceptId, notListedSubject, keyDisputed) => {
      if (conceptId) bumpConcept(conceptId);
      entryRows.push(
        `('${gtId}', '${targetStudent}', ${conceptId ? `'${conceptId}'` : 'null'}, ${notListedSubject ? `'${notListedSubject}'` : 'null'}, ${keyDisputed})`,
      );
    };

    for (const {gtId, index: g} of targetGts) {
      if (g === 1) {
        // Zero entries GT
        continue;
      }
      if (g === 2) {
        // 40 entries
        for (let e = 0; e < 40; e++) {
          pushEntry(gtId, concepts[e % 14].conceptId, null, false);
        }
        continue;
      }
      if (g === 4) {
        // 20 edge-case entries:
        // 2x disputed-only concept (concepts[15])
        pushEntry(gtId, concepts[15].conceptId, null, true);
        pushEntry(gtId, concepts[15].conceptId, null, true);
        // 2x mixed disputed + undisputed concept (concepts[14])
        pushEntry(gtId, concepts[14].conceptId, null, true);
        pushEntry(gtId, concepts[14].conceptId, null, false);
        // 3x not-listed subject (1 disputed, 2 undisputed)
        pushEntry(gtId, null, 'Forensic Medicine', true);
        pushEntry(gtId, null, 'Forensic Medicine', false);
        pushEntry(gtId, null, 'Radiology', false);
        // 1x cleared concept (concepts[0])
        pushEntry(gtId, concepts[0].conceptId, null, false);
        // 1x held-back concept (concepts[1])
        pushEntry(gtId, concepts[1].conceptId, null, false);
        // 1x ready concept (concepts[2])
        pushEntry(gtId, concepts[2].conceptId, null, false);
        // 2x waiting (non-studyable) concepts (concepts[18], concepts[19])
        pushEntry(gtId, concepts[18].conceptId, null, false);
        pushEntry(gtId, concepts[19].conceptId, null, false);
        // 8x additional studyable concepts to total 20 entries
        for (let k = 0; k < 8; k++) {
          pushEntry(gtId, concepts[3 + k].conceptId, null, false);
        }
        continue;
      }
      // Normal GTs (including g=0 earliest, g=3 over-100%, g=5 null answered, g=49 latest): 20 entries each
      for (let e = 0; e < 20; e++) {
        // Reserve concepts[15] exclusively for g=4 disputed-only test
        const cIdx = (g + e) % 14;
        pushEntry(gtId, concepts[cIdx].conceptId, null, e === 0 && g % 5 === 0);
      }
    }
    assert.equal(entryRows.length, 1000, 'target student should have exactly 1,000 entries');
    await db.exec(
      `insert into traps.entries(gt_id, student_id, concept_id, not_listed_subject, key_disputed)
       values ${entryRows.join(',')}`,
    );
  }

  // Populate traps.student_concepts for targetStudent matching logged counts.
  {
    const scRows = [];
    let idx = 0;
    for (const [cid, count] of conceptLogCounts.entries()) {
      const firstLogged = new Date(baseTime + idx * 3600_000).toISOString();
      const clearedAt = cid === concepts[0].conceptId ? `'${new Date(baseTime + 90 * 86400_000).toISOString()}'` : 'null';
      scRows.push(`('${targetStudent}', '${cid}', '${firstLogged}', ${count}, ${clearedAt})`);
      idx++;
    }
    await db.exec(
      `insert into traps.student_concepts(student_id, concept_id, first_logged_at, times_logged, cleared_at)
       values ${scRows.join(',')}`,
    );
  }

  // Seed attempts for targetStudent:
  // - concepts[1]: recent sure-correct practice attempt (makes it held_back = true, sureCorrect = 1)
  // - concepts[2]: old sure-correct attempt (> 7 days ago, so NOT held_back, sureCorrect = 1) + hunt attempt (excluded from sureCorrect) + unsure attempt (excluded)
  // - concepts[3]: 3 sure-correct attempts
  {
    const q1 = questionByConcept.get(concepts[1].conceptId);
    const q2 = questionByConcept.get(concepts[2].conceptId);
    const q3 = questionByConcept.get(concepts[3].conceptId);
    await db.query(
      `insert into traps.attempts(student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_cleared, created_at)
       values
         ($1, $2, $3, $4, 1, array[1], true, 'sure', 'practice', false, clock_timestamp() - interval '1 day'),
         ($1, $5, $6, $7, 1, array[1], true, 'sure', 'practice', false, clock_timestamp() - interval '15 days'),
         ($1, $5, $6, $7, 1, array[1], true, 'sure', 'hunt', false, clock_timestamp() - interval '2 days'),
         ($1, $5, $6, $7, 1, array[1], true, 'unsure', 'practice', false, clock_timestamp() - interval '2 days'),
         ($1, $5, $6, $7, 0, array[0], false, 'sure', 'practice', false, clock_timestamp() - interval '2 days'),
         ($1, $8, $9, $10, 1, array[1], true, 'sure', 'retest', false, clock_timestamp() - interval '20 days'),
         ($1, $8, $9, $10, 1, array[1], true, 'sure', 'practice', false, clock_timestamp() - interval '12 days'),
         ($1, $8, $9, $10, 1, array[1], true, 'sure', 'daily', false, clock_timestamp() - interval '10 days')`,
      [targetStudent, concepts[1].conceptId, q1.itemId, q1.versionId, concepts[2].conceptId, q2.itemId, q2.versionId, concepts[3].conceptId, q3.itemId, q3.versionId],
    );
  }

  // Verify exact seeded row counts.
  const gtCount = (await db.query('select count(*)::int as n from traps.gt_logs')).rows[0].n;
  const entryCount = (await db.query('select count(*)::int as n from traps.entries')).rows[0].n;
  assert.equal(gtCount, 2030, 'expected 2,030 traps.gt_logs rows');
  assert.equal(entryCount, 40600, 'expected 40,600 traps.entries rows');

  await db.exec('vacuum analyze');

  const edgeGtIndices = [0, 1, 2, 3, 4, 5, 49];
  const latestGtId = targetGts[49].gtId;
  const otherGtId = otherGtIds[0].gtId;

  const measureRpc = async (label, expr, args = []) => {
    // Warm up once
    await as(targetStudent, expr, args);
    const times = [];
    for (let i = 0; i < 5; i++) {
      const t0 = performance.now();
      await as(targetStudent, expr, args);
      times.push(performance.now() - t0);
    }
    const planLines = await explainAs(targetStudent, `select ${expr}`, args);
    return {label, medianMs: median(times), hits: parseSharedHits(planLines)};
  };

  // Capture BEFORE outputs and performance metrics.
  const beforeOverview = (await as(targetStudent, 'traps.overview()')).rows[0].res;
  const beforeToday = (await as(targetStudent, 'traps.today_trap_summary()')).rows[0].res;
  const beforeReceipts = new Map();
  for (const idx of edgeGtIndices) {
    const gtId = targetGts[idx].gtId;
    beforeReceipts.set(idx, (await as(targetStudent, 'traps.receipt($1::uuid)', [gtId])).rows[0].res);
  }

  const beforeOverviewPerf = await measureRpc('overview', 'traps.overview()');
  const beforeReceiptPerf = await measureRpc('receipt', 'traps.receipt($1::uuid)', [latestGtId]);
  const beforeTodayPerf = await measureRpc('today_trap_summary', 'traps.today_trap_summary()');

  // Apply target migration (and any subsequent migrations) onto the populated DB.
  for (const file of allMigrations.slice(targetIdx)) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }
  await db.exec('vacuum analyze');

  // 1. Exact JSONB parity across overview, today_trap_summary, and all edge-case receipts.
  const afterOverview = (await as(targetStudent, 'traps.overview()')).rows[0].res;
  const afterToday = (await as(targetStudent, 'traps.today_trap_summary()')).rows[0].res;
  assert.deepEqual(afterOverview, beforeOverview, 'traps.overview() must match pre-change output exactly');
  assert.deepEqual(afterToday, beforeToday, 'traps.today_trap_summary() must match pre-change output exactly');

  for (const idx of edgeGtIndices) {
    const gtId = targetGts[idx].gtId;
    const afterReceipt = (await as(targetStudent, 'traps.receipt($1::uuid)', [gtId])).rows[0].res;
    assert.deepEqual(afterReceipt, beforeReceipts.get(idx), `traps.receipt() must match pre-change output for GT index ${idx}`);
  }

  // Spot-check edge-case semantics directly so we know every edge case was genuinely exercised.
  assert.equal(beforeReceipts.get(0).previousRate, null, 'earliest GT must have null previousRate');
  assert.equal(beforeReceipts.get(1).traps, 0, 'zero-entries GT must have traps=0');
  assert.deepEqual(beforeReceipts.get(1).bySubject, [], 'zero-entries GT must have empty bySubject');
  assert.equal(beforeReceipts.get(3).rate, null, 'traps > answered - flagged must yield null rate');
  const edgeReceipt = beforeReceipts.get(4);
  assert.equal(edgeReceipt.traps, 20);
  assert.equal(edgeReceipt.notListed, 3);
  assert.equal(edgeReceipt.disputed, 4);
  assert.equal(edgeReceipt.disputedOnly, 1);
  assert.equal(edgeReceipt.cleared, 1);
  assert.equal(edgeReceipt.later, 1);
  assert.equal(edgeReceipt.waiting, 2);
  assert.ok(edgeReceipt.readyNow >= 1);
  assert.ok(edgeReceipt.repeats.length >= 1);

  // 2. Authorization checks (42501 for non-student and other student's GT).
  await assert.rejects(as(lead, 'traps.overview()'), {code: '42501'});
  await assert.rejects(as(lead, 'traps.receipt($1::uuid)', [latestGtId]), {code: '42501'});
  await assert.rejects(as(lead, 'traps.today_trap_summary()'), {code: '42501'});
  await assert.rejects(as(targetStudent, 'traps.receipt($1::uuid)', [otherGtId]), {code: '42501'});

  // 3. Verify function definitions no longer call traps.gt_rate() (regression guard for set-based rewrites).
  const overviewDef = (await db.query("select pg_get_functiondef('traps.overview()'::regprocedure) as def")).rows[0].def;
  const receiptDef = (await db.query("select pg_get_functiondef('traps.receipt(uuid)'::regprocedure) as def")).rows[0].def;
  assert.doesNotMatch(overviewDef, /traps\.gt_rate\(/, 'traps.overview() must use traps.rate() directly');
  assert.doesNotMatch(receiptDef, /traps\.gt_rate\(/, 'traps.receipt() must use traps.rate() directly');

  // 4. Verify EXPLAIN (ANALYZE, BUFFERS) plans use gt_logs_student_taken_idx and entries_gt_idx with zero Seq Scan on gt_logs or entries.
  const assertNoSeqScanOnTrapTables = (planText, label) => {
    assert.doesNotMatch(planText, /Seq Scan on (?:traps\.)?gt_logs\b/, `${label} must not Seq Scan gt_logs:\n${planText}`);
    assert.doesNotMatch(planText, /Seq Scan on (?:traps\.)?entries\b/, `${label} must not Seq Scan entries:\n${planText}`);
  };

  const assertUsesIndex = (planText, indexName, label) => {
    const pattern = new RegExp(`(?:Bitmap )?Index (?:Only )?Scan (?:using|on) ${indexName}\\b`);
    assert.match(planText, pattern, `${label} must use ${indexName}:\n${planText}`);
  };

  // 4a. Overview GT-list query plan.
  const overviewGtPlan = (
    await explainAs(
      targetStudent,
      `with recent_gts as materialized (
         select g.id, g.name, g.taken_on, g.created_at, g.answered, g.flagged
         from traps.gt_logs g
         where g.student_id = $1
         order by g.taken_on desc, g.created_at desc
         limit 50
       ),
       entry_counts as (
         select e.gt_id, count(*)::int as n_traps
         from recent_gts rg
         join traps.entries e on e.gt_id = rg.id
         group by e.gt_id
       )
       select g.id, coalesce(ec.n_traps, 0) as n_traps, traps.rate(coalesce(ec.n_traps, 0), g.answered, g.flagged) as rate
       from recent_gts g
       left join entry_counts ec on ec.gt_id = g.id
       order by g.taken_on desc, g.created_at desc`,
      [targetStudent],
    )
  ).join('\n');
  assertNoSeqScanOnTrapTables(overviewGtPlan, 'overview GT-list query');
  assertUsesIndex(overviewGtPlan, 'gt_logs_student_taken_idx', 'overview GT-list query');
  assertUsesIndex(overviewGtPlan, 'entries_gt_idx', 'overview GT-list query');

  // 4b. today_trap_summary() latest-GT + entry-count query plan.
  const todayPlan = (
    await explainAs(
      targetStudent,
      `select g.id, g.name, (select count(*)::int from traps.entries e where e.gt_id = g.id) as traps
       from traps.gt_logs g
       where g.student_id = $1
       order by g.taken_on desc, g.created_at desc
       limit 1`,
      [targetStudent],
    )
  ).join('\n');
  assertNoSeqScanOnTrapTables(todayPlan, 'today_trap_summary query');
  assertUsesIndex(todayPlan, 'gt_logs_student_taken_idx', 'today_trap_summary query');
  assertUsesIndex(todayPlan, 'entries_gt_idx', 'today_trap_summary query');

  // 4c. receipt() current-GT entries query plan + previous-GT lookup plan.
  const receiptEntriesPlan = (
    await explainAs(
      targetStudent,
      `select e.concept_id, e.not_listed_subject, e.key_disputed, c.subject, c.title
       from traps.entries e
       left join traps.concepts c on c.concept_id = e.concept_id
       where e.gt_id = $1`,
      [latestGtId],
    )
  ).join('\n');
  assertNoSeqScanOnTrapTables(receiptEntriesPlan, 'receipt entries query');
  assertUsesIndex(receiptEntriesPlan, 'entries_gt_idx', 'receipt entries query');

  const latestGtRow = (await db.query('select taken_on, created_at from traps.gt_logs where id = $1', [latestGtId])).rows[0];
  const receiptPrevPlan = (
    await explainAs(
      targetStudent,
      `select p.id, p.answered, p.flagged
       from traps.gt_logs p
       where p.student_id = $1 and (p.taken_on, p.created_at) < ($2::date, $3::timestamptz)
       order by p.taken_on desc, p.created_at desc
       limit 1`,
      [targetStudent, latestGtRow.taken_on, latestGtRow.created_at],
    )
  ).join('\n');
  assertNoSeqScanOnTrapTables(receiptPrevPlan, 'receipt previous GT query');
  assertUsesIndex(receiptPrevPlan, 'gt_logs_student_taken_idx', 'receipt previous GT query');

  // 5. Capture AFTER performance metrics and verify sharp reductions in shared buffer hits and latency.
  const afterOverviewPerf = await measureRpc('overview', 'traps.overview()');
  const afterReceiptPerf = await measureRpc('receipt', 'traps.receipt($1::uuid)', [latestGtId]);
  const afterTodayPerf = await measureRpc('today_trap_summary', 'traps.today_trap_summary()');

  t.diagnostic(
    `100-student benchmark (2,030 gt_logs, 40,600 entries):\n` +
    `  overview():           before=${beforeOverviewPerf.medianMs.toFixed(2)}ms (${beforeOverviewPerf.hits} hits) -> after=${afterOverviewPerf.medianMs.toFixed(2)}ms (${afterOverviewPerf.hits} hits)\n` +
    `  receipt():            before=${beforeReceiptPerf.medianMs.toFixed(2)}ms (${beforeReceiptPerf.hits} hits) -> after=${afterReceiptPerf.medianMs.toFixed(2)}ms (${afterReceiptPerf.hits} hits)\n` +
    `  today_trap_summary(): before=${beforeTodayPerf.medianMs.toFixed(2)}ms (${beforeTodayPerf.hits} hits) -> after=${afterTodayPerf.medianMs.toFixed(2)}ms (${afterTodayPerf.hits} hits)`,
  );

  // Deterministic buffer-hit assertions (always active, fail if indexes or rewrites are removed).
  assert.ok(
    afterOverviewPerf.hits * 10 < beforeOverviewPerf.hits,
    `expected overview() shared buffer hits (${afterOverviewPerf.hits}) to drop >10x vs before (${beforeOverviewPerf.hits})`,
  );
  assert.ok(
    afterReceiptPerf.hits * 5 < beforeReceiptPerf.hits,
    `expected receipt() shared buffer hits (${afterReceiptPerf.hits}) to drop >5x vs before (${beforeReceiptPerf.hits})`,
  );
  assert.ok(
    afterTodayPerf.hits * 3 < beforeTodayPerf.hits,
    `expected today_trap_summary() shared buffer hits (${afterTodayPerf.hits}) to drop >3x vs before (${beforeTodayPerf.hits})`,
  );

  // Wall-clock median latency checks gated behind RECALL_BENCH=1 (matching AGENTS.md convention).
  if (process.env.RECALL_BENCH === '1') {
    assert.ok(
      afterOverviewPerf.medianMs < beforeOverviewPerf.medianMs,
      `expected overview() median latency (${afterOverviewPerf.medianMs.toFixed(2)}ms) < before (${beforeOverviewPerf.medianMs.toFixed(2)}ms)`,
    );
    assert.ok(
      afterReceiptPerf.medianMs < beforeReceiptPerf.medianMs,
      `expected receipt() median latency (${afterReceiptPerf.medianMs.toFixed(2)}ms) < before (${beforeReceiptPerf.medianMs.toFixed(2)}ms)`,
    );
    assert.ok(
      afterTodayPerf.medianMs < beforeTodayPerf.medianMs,
      `expected today_trap_summary() median latency (${afterTodayPerf.medianMs.toFixed(2)}ms) < before (${beforeTodayPerf.medianMs.toFixed(2)}ms)`,
    );
  }
});
