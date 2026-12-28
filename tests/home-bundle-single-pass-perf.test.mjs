import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const percentile = (samples, p) => {
  const sorted = [...samples].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
};

const parseTopHits = (rows) => {
  const line = rows.map((r) => r['QUERY PLAN']).find((l) => /^\s*Buffers:/.test(l));
  const m = line && /shared hit=(\d+)/.exec(line);
  return m ? Number(m[1]) : Infinity;
};

test('single-pass home bundle SQL: parity, permissions, EXPLAIN plans, and 2,000-attempt benchmark', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  const files = (await readdir('postgres/migrations')).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }

  // Define pre-change reference functions in pg_temp for exact parity and benchmark comparisons.
  await db.exec(`
    create function pg_temp.ref_blind_spot_items(p_student uuid)
    returns table (item_id uuid, concept_id text)
    language sql stable security definer set search_path = pg_catalog, gate, traps as $$
      select l.item_id, l.concept_id from (
        select distinct on (a.item_id) a.item_id, a.concept_id, a.correct
        from traps.attempts a where a.student_id = p_student
        order by a.item_id, a.created_at desc, a.id desc
      ) l
      where not l.correct
        and exists(select 1 from traps.attempts s where s.student_id = p_student and s.item_id = l.item_id
          and not s.correct and s.confidence = 'sure'
          and s.created_at > coalesce((select max(c.created_at) from traps.attempts c
            where c.student_id = p_student and c.item_id = l.item_id and c.correct), '-infinity'::timestamptz))
        and l.item_id in (select p.item_id from traps.published_items() p where p.kind = 'question')
    $$;

    create function pg_temp.ref_queue_items(p_student uuid, p_queue text)
    returns table(item_id uuid, concept_id text, sort_at timestamptz)
    language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
    declare
      v_today date := traps.today();
    begin
      if p_queue = 'slipping' then
        return query
          select s.item_id, s.concept_id, s.due_on::timestamptz as sort_at
          from traps.item_schedule s
          join traps.published p on p.item_id = s.item_id and p.kind = 'question'
          where s.student_id = p_student and s.due_on <= v_today
            and not exists (select 1 from traps.item_deferrals def
              where def.student_id = p_student and def.item_id = s.item_id
                and (def.suspended_at is not null or def.buried_until > v_today))
          order by s.due_on asc, s.last_at asc, s.item_id;
      elsif p_queue = 'recent_mistakes' then
        return query
          select l.item_id, l.concept_id, l.created_at as sort_at
          from (
            select distinct on (a.item_id) a.item_id, a.concept_id, a.correct, a.created_at
            from traps.attempts a
            where a.student_id = p_student
            order by a.item_id, a.created_at desc, a.id desc
          ) l
          join traps.published p on p.item_id = l.item_id and p.kind = 'question'
          where not l.correct
            and (l.created_at at time zone 'Asia/Kolkata')::date >= v_today - 2
            and not exists (select 1 from traps.item_deferrals def
              where def.student_id = p_student and def.item_id = l.item_id
                and (def.suspended_at is not null or def.buried_until > v_today))
          order by l.created_at desc, l.item_id;
      elsif p_queue = 'confident_misses' then
        return query
          select b.item_id, b.concept_id,
            coalesce((select max(a.created_at) from traps.attempts a where a.student_id = p_student and a.item_id = b.item_id), '-infinity'::timestamptz) as sort_at
          from pg_temp.ref_blind_spot_items(p_student) b
          where not exists (select 1 from traps.item_deferrals def
            where def.student_id = p_student and def.item_id = b.item_id
              and (def.suspended_at is not null or def.buried_until > v_today))
          order by sort_at desc, b.item_id;
      else
        raise exception 'invalid queue' using errcode = '22023';
      end if;
    end;
    $$;

    create function pg_temp.ref_queue_counts() returns jsonb
    language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
    declare v_student uuid;
    begin
      if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode = '42501'; end if;
      v_student := gate.actor();
      return jsonb_build_object(
        'slipping', (select count(*)::int from pg_temp.ref_queue_items(v_student, 'slipping')),
        'recentMistakes', (select count(*)::int from pg_temp.ref_queue_items(v_student, 'recent_mistakes')),
        'confidentMisses', (select count(*)::int from pg_temp.ref_queue_items(v_student, 'confident_misses'))
      );
    end;
    $$;

    create function pg_temp.ref_home() returns jsonb
    language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
    declare v_student uuid; v_today date; v_day_start timestamptz; v_day_end timestamptz;
    begin
      if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode = '42501'; end if;
      v_student := gate.actor();
      v_today := traps.today();
      v_day_start := v_today::timestamp at time zone 'Asia/Kolkata';
      v_day_end := (v_today+1)::timestamp at time zone 'Asia/Kolkata';
      return (
        with totals as (
          select c.subject, sum(t.n)::int as total
          from (
            select p.concept_id, count(*) as n from traps.published p
            where p.kind = 'question' group by p.concept_id
          ) t join traps.concepts c using(concept_id)
          group by c.subject
        ),
        sched as materialized (
          select c.subject, s.interval_days, s.due_on,
            def.suspended_at, def.buried_until
          from traps.item_schedule s
          join traps.published p on p.item_id = s.item_id and p.kind = 'question'
          join traps.concepts c on c.concept_id = p.concept_id
          left join traps.item_deferrals def on def.student_id = s.student_id and def.item_id = s.item_id
          where s.student_id = v_student
        ),
        reg as (
          select t.subject, t.total, t.total - coalesce(s.seen, 0) as unseen,
            coalesce(s.slipping, 0) as slipping, coalesce(s.solid, 0) as solid, coalesce(s.holding, 0) as holding
          from totals t left join (
            select subject, count(*)::int as seen,
              count(*) filter (where due_on <= v_today + 7)::int as slipping,
              count(*) filter (where due_on > v_today + 7 and interval_days >= 21)::int as solid,
              count(*) filter (where due_on > v_today + 7 and interval_days < 21)::int as holding
            from sched group by subject
          ) s using(subject)
        ),
        paper as (
          select a.correct, a.confidence, a.miss_reason, a.created_at, a.id, a.chosen,
            case when p.version_id is null then null when traps.question_selection_kind(p.body) = 'single'
              then (traps.question_answer_indices(p.body))[1] else null end as key,
            coalesce(jsonb_array_length(p.body->'options'), 0) as n_options,
            case when p.version_id is not null then a.choice_indices else '{}'::int[] end as selected_indices,
            coalesce(traps.question_answer_indices(p.body), '{}'::int[]) as answer_indices
          from traps.attempts a left join traps.published p on p.item_id = a.item_id and p.version_id = a.version_id
          where a.student_id = v_student and a.mode = 'daily'
            and a.created_at >= v_day_start and a.created_at < v_day_end
        ),
        blind as (
          select b.item_id, c.subject, c.title from pg_temp.ref_blind_spot_items(v_student) b
          join traps.concepts c on c.concept_id = b.concept_id
          where not exists (select 1 from traps.item_deferrals def
            where def.student_id = v_student and def.item_id = b.item_id
              and (def.suspended_at is not null or def.buried_until > v_today))
        )
        select jsonb_build_object(
          'today', v_today,
          'dueNow', (select count(*)::int from sched where due_on <= v_today and suspended_at is null and (buried_until is null or buried_until <= v_today)),
          'forecast', (select jsonb_agg(jsonb_build_object('day', d::date, 'count',
              (select count(*)::int from sched where due_on = d::date and suspended_at is null)) order by d)
            from generate_series(v_today + 1, v_today + 7, interval '1 day') d),
          'register', coalesce((select jsonb_agg(jsonb_build_object('subject', subject, 'total', total, 'unseen', unseen,
            'slipping', slipping, 'solid', solid, 'holding', holding) order by subject) from reg), '[]'::jsonb),
          'paper', coalesce((select jsonb_agg(jsonb_build_object('correct', correct, 'sure', confidence = 'sure',
            'missReason', miss_reason, 'chosen', chosen, 'key', key, 'options', n_options,
            'selectedIndices', selected_indices, 'answerIndices', answer_indices) order by created_at, id) from paper), '[]'::jsonb),
          'blindSpots', jsonb_build_object('count', (select count(*)::int from blind),
            'subjects', coalesce((select jsonb_agg(jsonb_build_object('subject', subject, 'count', n) order by n desc, subject)
              from (select subject, count(*)::int as n from blind group by subject) x), '[]'::jsonb)),
          'missReasons', coalesce((select jsonb_object_agg(miss_reason, n) from (
            select a.miss_reason, count(*)::int as n from traps.attempts a
            where a.student_id = v_student and a.miss_reason is not null and a.created_at > clock_timestamp() - interval '30 days'
            group by a.miss_reason) r), '{}'::jsonb)
        )
      );
    end;
    $$;

    create function pg_temp.ref_home_bundle(p_include_onboarding boolean default true) returns jsonb
    language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
    declare
      v_student uuid;
      v_plan record;
      v_trap_summary jsonb;
      v_progress jsonb;
      v_home jsonb;
      v_activity jsonb;
      v_onboarding jsonb := null;
      v_queues jsonb;
      v_resolved_issues int;
    begin
      if gate.role_of() is distinct from 'student' then
        raise exception 'not permitted' using errcode = '42501';
      end if;
      v_student := gate.actor();
      select * into v_plan from traps.adaptive_daily_plan(v_student);
      v_trap_summary := traps.today_trap_summary();
      v_progress := traps.home_progress_with_plan(v_student, v_plan.daily_target);
      v_home := pg_temp.ref_home();
      v_activity := traps.activity(7);
      if coalesce(p_include_onboarding, false) then
        v_onboarding := traps.onboarding_state_with_plan(v_student, v_plan.daily_target);
      end if;
      v_queues := pg_temp.ref_queue_counts();
      v_resolved_issues := traps.resolved_issues_count();
      return jsonb_build_object(
        'trapSummary', v_trap_summary,
        'progress', v_progress,
        'home', v_home,
        'activity', v_activity,
        'onboarding', v_onboarding,
        'queues', v_queues,
        'resolvedIssues', v_resolved_issues,
        'profile', traps.study_profile_with_plan(
          v_student, v_plan.daily_target, v_plan.review_target, v_plan.new_target, v_plan.missed_days
        )
      );
    end;
    $$;

    grant execute on function
      pg_temp.ref_queue_counts(),
      pg_temp.ref_home(),
      pg_temp.ref_home_bundle(boolean)
      to recall_web;
  `);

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

  // Seed 20 concepts and 2,000 published questions in bulk (matches 2,000-schedule benchmark scale).
  await db.exec(`
    with subjects(idx, name) as (
      values
        (0, 'Medicine'), (1, 'Surgery'), (2, 'Pathology'), (3, 'Pharmacology'), (4, 'Anatomy'),
        (5, 'Physiology'), (6, 'Biochemistry'), (7, 'Microbiology'), (8, 'Pediatrics'), (9, 'Ophthalmology')
    )
    insert into traps.concepts(concept_id, subject, title)
    select 'MED-sp-' || g, s.name, 'Single-pass concept ' || g
    from generate_series(0, 19) g
    join subjects s on s.idx = g % 10;
  `);

  const items = [];
  const itemRows = [];
  const versionRows = [];
  const pubRows = [];
  for (let i = 0; i < 2000; i++) {
    const itemId = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    const conceptId = `MED-sp-${i % 20}`;
    items.push({itemId, versionId, conceptId});
    const body = JSON.stringify({
      itemId: `SP-q${i}`,
      conceptId,
      title: `SP Q${i}`,
      stem: `Clinical vignette ${i}.`,
      options: [{text: 'A', rationale: 'RA'}, {text: 'B', rationale: 'RB'}, {text: 'C', rationale: 'RC'}, {text: 'D', rationale: 'RD'}],
      answerIndex: 1,
      anchors: [],
    });
    itemRows.push(`('${itemId}', 'question', 'C', 'normal')`);
    versionRows.push(`('${versionId}', '${itemId}', '${body}'::jsonb)`);
    pubRows.push(`('${itemId}', 'question', '${conceptId}', '${body}'::jsonb, '${versionId}')`);
  }
  await db.exec(`insert into gate.items(id, kind, tier, purpose) values ${itemRows.join(',')}`);
  await db.exec(`insert into gate.versions(id, item_id, body) values ${versionRows.join(',')}`);
  await db.exec(`insert into traps.published(item_id, kind, concept_id, body, version_id) values ${pubRows.join(',')}`);

  // Also seed 1 unpublished question (not in traps.published) to verify published-question filtering.
  const unpubItem = crypto.randomUUID();
  const unpubVer = crypto.randomUUID();
  await db.query("insert into gate.items(id, kind, tier, purpose) values($1, 'question', 'C', 'normal')", [unpubItem]);
  await db.query("insert into gate.versions(id, item_id, body) values($1, $2, '{}'::jsonb)", [unpubVer, unpubItem]);

  const assertFullParity = async (student, label) => {
    const newBlind = (await db.query('select item_id, concept_id from traps.blind_spot_items($1) order by item_id', [student])).rows;
    const refBlind = (await db.query('select item_id, concept_id from pg_temp.ref_blind_spot_items($1) order by item_id', [student])).rows;
    assert.deepEqual(newBlind, refBlind, `${label}: blind_spot_items parity`);

    for (const q of ['slipping', 'recent_mistakes', 'confident_misses']) {
      const newQ = (await db.query('select item_id, concept_id, sort_at from traps.queue_items($1, $2)', [student, q])).rows;
      const refQ = (await db.query('select item_id, concept_id, sort_at from pg_temp.ref_queue_items($1, $2)', [student, q])).rows;
      assert.deepEqual(newQ, refQ, `${label}: queue_items(${q}) parity and order`);
    }

    const newCounts = (await as(student, 'traps.queue_counts()')).rows[0].res;
    const refCounts = (await as(student, 'pg_temp.ref_queue_counts()')).rows[0].res;
    assert.deepEqual(newCounts, refCounts, `${label}: queue_counts parity`);

    const newHome = (await as(student, 'traps.home()')).rows[0].res;
    const refHome = (await as(student, 'pg_temp.ref_home()')).rows[0].res;
    assert.deepEqual(newHome, refHome, `${label}: home parity`);

    for (const includeOnboarding of [true, false]) {
      const newBundle = (await as(student, 'traps.home_bundle($1)', [includeOnboarding])).rows[0].res;
      const refBundle = (await as(student, 'pg_temp.ref_home_bundle($1)', [includeOnboarding])).rows[0].res;
      assert.deepEqual(newBundle, refBundle, `${label}: home_bundle(${includeOnboarding}) parity`);
      assert.deepEqual(newBundle.queues, newCounts, `${label}: home_bundle.queues matches standalone queue_counts`);
    }
  };

  // 1. Fresh student parity + permission checks.
  const fresh = await mkActor('student');
  const reviewer = await mkActor('reviewer');
  await assertFullParity(fresh, 'fresh student');

  await assert.rejects(as(fresh, 'traps.blind_spot_items_with_last($1::uuid)', [fresh], 'recall_web'), {code: '42501'});
  await assert.rejects(as(fresh, 'traps.blind_spot_items_with_last($1::uuid)', [fresh], 'recall_student'), {code: '42501'});
  await assert.rejects(as(reviewer, 'traps.home()'), {code: '42501'});
  await assert.rejects(as(reviewer, 'traps.queue_counts()'), {code: '42501'});
  await assert.rejects(as(reviewer, 'traps.home_bundle(true)'), {code: '42501'});

  // 2. Edge-case student: multi-attempt blind spots, deferrals, Asia/Kolkata cutoff boundaries, equal-timestamp tie-breaks.
  const edge = await mkActor('student');
  const todayRow = (await db.query("select traps.today() as today, ((traps.today() - 2)::timestamp at time zone 'Asia/Kolkata') as cutoff")).rows[0];
  const cutoffIso = todayRow.cutoff.toISOString();

  const addAttempt = (it, {correct, confidence = 'sure', mode = 'practice', atExpr}) =>
    db.query(
      `insert into traps.attempts(student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_cleared, created_at)
       values($1, $2, $3, $4, 1, array[1], $5, $6, $7, false, ${atExpr})`,
      [edge, it.conceptId, it.itemId, it.versionId, correct, confidence, mode],
    );

  // Blind spot case A: wrong sure -> wrong unsure (IS blind spot; sort_at = latest wrong unsure)
  await addAttempt(items[0], {correct: false, confidence: 'sure', atExpr: `now() - interval '10 days'`});
  await addAttempt(items[0], {correct: false, confidence: 'unsure', atExpr: `now() - interval '5 days'`});

  // Blind spot case B: wrong sure -> right -> wrong unsure (NOT blind spot; right cleared prior sure miss)
  await addAttempt(items[1], {correct: false, confidence: 'sure', atExpr: `now() - interval '10 days'`});
  await addAttempt(items[1], {correct: true, confidence: 'sure', atExpr: `now() - interval '7 days'`});
  await addAttempt(items[1], {correct: false, confidence: 'unsure', atExpr: `now() - interval '5 days'`});

  // Blind spot case C: right -> wrong sure (IS blind spot)
  await addAttempt(items[2], {correct: true, confidence: 'sure', atExpr: `now() - interval '10 days'`});
  await addAttempt(items[2], {correct: false, confidence: 'sure', atExpr: `now() - interval '4 days'`});

  // Blind spot case D: wrong sure -> right guess (NOT blind spot; latest is right)
  await addAttempt(items[3], {correct: false, confidence: 'sure', atExpr: `now() - interval '10 days'`});
  await addAttempt(items[3], {correct: true, confidence: 'guess', atExpr: `now() - interval '4 days'`});

  // Equal-timestamp tie-break by id desc: first correct, second wrong unsure at exact same timestamptz
  const tieTs = new Date(todayRow.cutoff.getTime() + 3600_000).toISOString();
  await addAttempt(items[4], {correct: true, confidence: 'sure', atExpr: `'${tieTs}'::timestamptz`});
  await addAttempt(items[4], {correct: false, confidence: 'unsure', atExpr: `'${tieTs}'::timestamptz`});

  // Equal-timestamp tie-break where wrong sure has exact same timestamp as correct (strict > excludes from blind spots)
  await addAttempt(items[5], {correct: true, confidence: 'sure', atExpr: `'${tieTs}'::timestamptz`});
  await addAttempt(items[5], {correct: false, confidence: 'sure', atExpr: `'${tieTs}'::timestamptz`});

  // Asia/Kolkata boundary timestamps around (v_today - 2) 00:00:00+05:30:
  // 1 second before cutoff -> excluded from recent_mistakes
  await addAttempt(items[6], {correct: false, confidence: 'unsure', atExpr: `'${cutoffIso}'::timestamptz - interval '1 second'`});
  // Exactly at cutoff -> included in recent_mistakes
  await addAttempt(items[7], {correct: false, confidence: 'unsure', atExpr: `'${cutoffIso}'::timestamptz`});
  // 1 second after cutoff -> included in recent_mistakes
  await addAttempt(items[8], {correct: false, confidence: 'unsure', atExpr: `'${cutoffIso}'::timestamptz + interval '1 second'`});
  // Wrong after cutoff then right later -> excluded from recent_mistakes
  await addAttempt(items[9], {correct: false, confidence: 'unsure', atExpr: `'${cutoffIso}'::timestamptz + interval '10 minutes'`});
  await addAttempt(items[9], {correct: true, confidence: 'sure', atExpr: `'${cutoffIso}'::timestamptz + interval '20 minutes'`});

  // Attempt on unpublished item -> excluded everywhere
  await db.query(
    `insert into traps.attempts(student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_cleared, created_at)
     values($1, 'MED-sp-0', $2, $3, 1, array[1], false, 'sure', 'practice', false, now())`,
    [edge, unpubItem, unpubVer],
  );

  // Schedule rows + deferrals (buried active, buried expired, suspended, forecast days +1..+7)
  await db.query(
    `insert into traps.item_schedule(student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
     values
       ($1, $2, $3, 1, traps.today() - 2, 0, 2, now() - interval '3 days'),
       ($1, $4, $5, 1, traps.today(),     0, 1, now() - interval '2 days'),
       ($1, $6, $7, 1, traps.today(),     0, 1, now() - interval '1 day'),
       ($1, $8, $9, 5, traps.today() + 1, 2, 0, now() - interval '1 day'),
       ($1, $10,$11,5, traps.today() + 3, 2, 0, now() - interval '1 day'),
       ($1, $12,$13,25,traps.today() + 8, 4, 0, now() - interval '1 day')`,
    [
      edge,
      items[0].itemId, items[0].conceptId,
      items[2].itemId, items[2].conceptId,
      items[7].itemId, items[7].conceptId,
      items[10].itemId, items[10].conceptId,
      items[11].itemId, items[11].conceptId,
      items[12].itemId, items[12].conceptId,
    ],
  );

  // Active bury on items[0] (buried_until = today + 1), suspended on items[2], expired bury on items[7] (buried_until = today),
  // active bury on forecast item[10] (must still appear in forecast!), suspended on forecast item[11] (excluded from forecast).
  await db.query(
    `insert into traps.item_deferrals(student_id, item_id, buried_until, suspended_at)
     values
       ($1, $2, traps.today() + 1, null),
       ($1, $3, null, now()),
       ($1, $4, traps.today(), null),
       ($1, $5, traps.today() + 1, null),
       ($1, $6, null, now())`,
    [edge, items[0].itemId, items[2].itemId, items[7].itemId, items[10].itemId, items[11].itemId],
  );

  await assertFullParity(edge, 'edge-case student');

  // 3. Heavy-history student: 2,000 attempts + 2,000 schedules across 2,000 published items.
  const heavy = await mkActor('student');
  const heavyAttempts = [];
  const heavySchedules = [];
  for (let i = 0; i < 2000; i++) {
    const it = items[i];
    const dayAgo = i < 40 ? (i % 3) : (3 + (i % 120));
    const correct = i % 3 === 0;
    const confidence = i % 4 === 0 ? 'sure' : i % 4 === 1 ? 'unsure' : 'guess';
    const mode = i % 5 === 0 ? 'daily' : 'practice';
    heavyAttempts.push(
      `('${heavy}', '${it.conceptId}', '${it.itemId}', '${it.versionId}', 1, array[1], ${correct}, '${confidence}', '${mode}', false, clock_timestamp() - interval '${dayAgo} days' - interval '${i % 60} minutes')`,
    );
    const dueOffset = (i % 30) - 5; // -5..+24 days so dueNow, forecast +1..+7, holding, and solid are all populated
    const intervalDays = dueOffset > 7 && i % 2 === 0 ? 25 : 4;
    heavySchedules.push(
      `('${heavy}', '${it.itemId}', '${it.conceptId}', ${intervalDays}, traps.today() + ${dueOffset}, ${correct ? 2 : 0}, ${correct ? 0 : 1}, clock_timestamp() - interval '${dayAgo} days')`,
    );
  }
  await db.exec(
    `insert into traps.attempts(student_id, concept_id, item_id, version_id, chosen, choice_indices, correct, confidence, mode, result_cleared, created_at)
     values ${heavyAttempts.join(',')}`,
  );
  await db.exec(
    `insert into traps.item_schedule(student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
     values ${heavySchedules.join(',')}`,
  );

  // Add a few deferrals on heavy student so deferral anti-joins are exercised.
  await db.query(
    `insert into traps.item_deferrals(student_id, item_id, buried_until, suspended_at)
     values ($1, $2, traps.today() + 1, null), ($1, $3, null, now())`,
    [heavy, items[1].itemId, items[2].itemId],
  );

  await db.exec('vacuum analyze');

  await assertFullParity(heavy, 'heavy-history student (2,000 attempts / 2,000 schedules)');

  // 4. Verify EXPLAIN (ANALYZE, BUFFERS) plans and function definitions.
  const blindPlan = (
    await db.query('explain (analyze, buffers) select * from traps.blind_spot_items_with_last($1)', [heavy])
  ).rows.map((r) => r['QUERY PLAN']).join('\n');
  assert.match(blindPlan, /Index Only Scan using attempts_student_item_flags_idx/, `expected Index Only Scan on attempts_student_item_flags_idx:\n${blindPlan}`);
  assert.doesNotMatch(blindPlan, /SubPlan/, `expected zero correlated SubPlan nodes in blind_spot_items_with_last:\n${blindPlan}`);

  const recentPlan = (
    await db.query(
      `explain (analyze, buffers)
       select l.item_id, l.concept_id, l.created_at as sort_at
       from (
         select distinct on (a.item_id) a.item_id, a.concept_id, a.correct, a.created_at
         from traps.attempts a
         where a.student_id = $1
           and a.created_at >= (traps.today() - 2)::timestamp at time zone 'Asia/Kolkata'
         order by a.item_id, a.created_at desc, a.id desc
       ) l
       join traps.published p on p.item_id = l.item_id and p.kind = 'question'
       where not l.correct
         and not exists (select 1 from traps.item_deferrals def
           where def.student_id = $1 and def.item_id = l.item_id
             and (def.suspended_at is not null or def.buried_until > traps.today()))
       order by l.created_at desc, l.item_id`,
      [heavy],
    )
  ).rows.map((r) => r['QUERY PLAN']).join('\n');
  assert.match(recentPlan, /attempts_student_created_idx/, `expected attempts_student_created_idx in recent_mistakes:\n${recentPlan}`);

  // Verify queue_counts queries contain zero Sort nodes.
  const slippingCountPlan = (
    await db.query(
      `explain (analyze, buffers)
       select count(*)::int
       from traps.item_schedule s
       join traps.published p on p.item_id = s.item_id and p.kind = 'question'
       where s.student_id = $1 and s.due_on <= traps.today()
         and not exists (select 1 from traps.item_deferrals def
           where def.student_id = $1 and def.item_id = s.item_id
             and (def.suspended_at is not null or def.buried_until > traps.today()))`,
      [heavy],
    )
  ).rows.map((r) => r['QUERY PLAN']).join('\n');
  assert.doesNotMatch(slippingCountPlan, /\bSort\b/, `expected no Sort in slipping count:\n${slippingCountPlan}`);

  const recentCountPlan = (
    await db.query(
      `explain (analyze, buffers)
       select count(*)::int
       from (
         select a.item_id
         from traps.attempts a
         where a.student_id = $1
           and a.created_at >= (traps.today() - 2)::timestamp at time zone 'Asia/Kolkata'
         group by a.item_id
         having not (array_agg(a.correct order by a.created_at desc, a.id desc))[1]
       ) l
       join traps.published p on p.item_id = l.item_id and p.kind = 'question'
       where not exists (select 1 from traps.item_deferrals def
         where def.student_id = $1 and def.item_id = l.item_id
           and (def.suspended_at is not null or def.buried_until > traps.today()))`,
      [heavy],
    )
  ).rows.map((r) => r['QUERY PLAN']).join('\n');
  assert.match(recentCountPlan, /attempts_student_created_idx/, `expected attempts_student_created_idx in recentMistakes count:\n${recentCountPlan}`);
  // Any Sort inside GroupAggregate is PG's presorted-aggregate optimization for the bounded 3-day slice;
  // verify there is no discarded output Sort (e.g. Sort Key: l.created_at DESC, l.item_id).
  assert.doesNotMatch(recentCountPlan, /Sort Key: (?:l|a)\.created_at DESC, (?:l|a)\.item_id/, `expected no discarded output Sort in recentMistakes count:\n${recentCountPlan}`);

  const confidentCountPlan = (
    await db.query(
      `explain (analyze, buffers)
       select count(*)::int
       from traps.blind_spot_items_with_last($1) b
       where not exists (select 1 from traps.item_deferrals def
         where def.student_id = $1 and def.item_id = b.item_id
           and (def.suspended_at is not null or def.buried_until > traps.today()))`,
      [heavy],
    )
  ).rows.map((r) => r['QUERY PLAN']).join('\n');
  assert.match(confidentCountPlan, /Index Only Scan using attempts_student_item_flags_idx/, `expected Index Only Scan in confidentMisses count:\n${confidentCountPlan}`);
  assert.doesNotMatch(confidentCountPlan, /Sort Key:.*(?:last_at|sort_at)/, `expected no discarded output Sort in confidentMisses count:\n${confidentCountPlan}`);

  const countsDef = (await db.query("select pg_get_functiondef('traps.queue_counts()'::regprocedure) as def")).rows[0].def;
  assert.doesNotMatch(countsDef, /traps\.queue_items\(/, 'traps.queue_counts() must not call sorted traps.queue_items()');

  // Verify home() and home_bundle() structure.
  const homeDef = (await db.query("select pg_get_functiondef('traps.home()'::regprocedure) as def")).rows[0].def;
  assert.match(homeDef, /blind\s+as\s+materialized/i, 'traps.home() must materialize blind CTE');
  assert.match(homeDef, /group\s+by\s+due_on/i, 'traps.home() must group forecast by due_on');

  const bundleDef = (await db.query("select pg_get_functiondef('traps.home_bundle(boolean)'::regprocedure) as def")).rows[0].def;
  assert.doesNotMatch(bundleDef, /traps\.queue_counts\(/, 'traps.home_bundle() must not call traps.queue_counts()');
  assert.match(bundleDef, /v_home->>'dueNow'/, 'traps.home_bundle() must reuse dueNow for slipping');
  assert.match(bundleDef, /v_home->'blindSpots'->>'count'/, 'traps.home_bundle() must reuse blindSpots.count for confidentMisses');

  // 5. Compare shared buffer hits and p50 latency on the 2,000-attempt / 2,000-schedule dataset.
  const explainAsHeavy = (expr) =>
    db.transaction(async (tx) => {
      await tx.exec('set local role recall_web');
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: heavy})]);
      return (await tx.query(`explain (analyze, buffers) select ${expr}`)).rows;
    });

  const homeHitsNew = parseTopHits(await explainAsHeavy('traps.home()'));
  const homeHitsRef = parseTopHits(await explainAsHeavy('pg_temp.ref_home()'));
  const countsHitsNew = parseTopHits(await explainAsHeavy('traps.queue_counts()'));
  const countsHitsRef = parseTopHits(await explainAsHeavy('pg_temp.ref_queue_counts()'));
  const bundleHitsNew = parseTopHits(await explainAsHeavy('traps.home_bundle(true)'));
  const bundleHitsRef = parseTopHits(await explainAsHeavy('pg_temp.ref_home_bundle(true)'));

  assert.ok(homeHitsNew < homeHitsRef, `expected traps.home() buffer hits (${homeHitsNew}) < ref (${homeHitsRef})`);
  assert.ok(countsHitsNew < countsHitsRef, `expected traps.queue_counts() buffer hits (${countsHitsNew}) < ref (${countsHitsRef})`);
  assert.ok(bundleHitsNew < bundleHitsRef, `expected traps.home_bundle(true) buffer hits (${bundleHitsNew}) < ref (${bundleHitsRef})`);

  // Warm up and benchmark 20 alternating iterations.
  for (const expr of [
    'traps.home()', 'pg_temp.ref_home()',
    'traps.queue_counts()', 'pg_temp.ref_queue_counts()',
    'traps.home_bundle(true)', 'pg_temp.ref_home_bundle(true)',
  ]) {
    await as(heavy, expr);
  }

  const measurePair = async (newExpr, refExpr, iterations = 20) => {
    const newTimes = [];
    const refTimes = [];
    for (let i = 0; i < iterations; i++) {
      const t0 = performance.now();
      await as(heavy, newExpr);
      newTimes.push(performance.now() - t0);

      const t1 = performance.now();
      await as(heavy, refExpr);
      refTimes.push(performance.now() - t1);
    }
    return {
      newP50: percentile(newTimes, 50),
      newP95: percentile(newTimes, 95),
      refP50: percentile(refTimes, 50),
      refP95: percentile(refTimes, 95),
    };
  };

  const homeBench = await measurePair('traps.home()', 'pg_temp.ref_home()', 20);
  const countsBench = await measurePair('traps.queue_counts()', 'pg_temp.ref_queue_counts()', 20);
  const bundleBench = await measurePair('traps.home_bundle(true)', 'pg_temp.ref_home_bundle(true)', 20);

  if (process.env.RECALL_BENCH === '1') {
    console.log(
      JSON.stringify({
        bufferHits: {
          home: {before: homeHitsRef, after: homeHitsNew},
          queueCounts: {before: countsHitsRef, after: countsHitsNew},
          homeBundle: {before: bundleHitsRef, after: bundleHitsNew},
        },
        latencyMs: {
          home: homeBench,
          queueCounts: countsBench,
          homeBundle: bundleBench,
        },
      }, null, 2),
    );
    assert.ok(homeBench.newP50 < homeBench.refP50, `home p50 ${homeBench.newP50.toFixed(2)}ms >= ref ${homeBench.refP50.toFixed(2)}ms`);
    assert.ok(countsBench.newP50 < countsBench.refP50, `queue_counts p50 ${countsBench.newP50.toFixed(2)}ms >= ref ${countsBench.refP50.toFixed(2)}ms`);
    assert.ok(bundleBench.newP50 < bundleBench.refP50, `home_bundle p50 ${bundleBench.newP50.toFixed(2)}ms >= ref ${bundleBench.refP50.toFixed(2)}ms`);
  }
});
