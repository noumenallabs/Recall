import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {describe, it, test} from 'node:test';
import {addDaysIso, findNextStudyDay} from '../lib/countdown-planner.mjs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

async function loadMigrations(db) {
  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  const files = (await readdir('postgres/migrations'))
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }
}

describe('findNextStudyDay helper', () => {
  it('picks the next active weekday from weeklySchedule and matches its forecast count', () => {
    // 2026-12-10 is Thursday (ISO index 3). Thu=0, Fri=60 -> next is Friday 2026-12-11
    const forecast = [
      {day: '2026-12-10', count: 3},
      {day: '2026-12-11', count: 11},
      {day: '2026-12-12', count: 6},
    ];
    const schedule = [60, 60, 60, 0, 60, 60, 60];
    assert.deepEqual(findNextStudyDay('2026-12-10', forecast, schedule), {
      day: '2026-12-11',
      reviews: 11,
    });
  });

  it('skips consecutive rest days when finding the next study day', () => {
    // Thu=0, Fri=0, Sat=90 -> next study day is Saturday 2026-12-12
    const forecast = [
      {day: '2026-12-10', count: 2},
      {day: '2026-12-11', count: 4},
      {day: '2026-12-12', count: 9},
    ];
    const schedule = [60, 60, 60, 0, 0, 90, 60];
    assert.deepEqual(findNextStudyDay('2026-12-10', forecast, schedule), {
      day: '2026-12-12',
      reviews: 9,
    });
  });

  it('falls back to future forecast when weeklySchedule is omitted', () => {
    const forecast = [
      {day: '2026-12-10', count: 2},
      {day: '2026-12-11', count: 0},
      {day: '2026-12-12', count: 5},
    ];
    assert.deepEqual(findNextStudyDay('2026-12-10', forecast, null), {
      day: '2026-12-12',
      reviews: 5,
    });
  });
});

describe('Rest-day UI contracts in Today.tsx, app/page.tsx, and practice/page.tsx', () => {
  it('app/page.tsx passes weeklySchedule to Today', () => {
    const homePage = src('app/page.tsx');
    assert.match(homePage, /const weeklySchedule = profile\?\.weeklySchedule \?\? null;/);
    assert.match(homePage, /weeklySchedule=\{weeklySchedule\}/);
  });

  it('Today.tsx branches on progress.isRestDay, omits BaselineRing on rest days, and offers Extra practice & Manage schedule', () => {
    const today = src('components/student/Today.tsx');
    assert.match(today, /const isRestDay = Boolean\(progress\.isRestDay\);/);
    assert.match(today, /if \(isRestDay\)\s*\{\s*headline = 'Scheduled rest day\.';/);
    const restBranch = today.match(/\{isRestDay \? \(([\s\S]*?)\) : caughtUp \?/);
    assert.ok(restBranch, 'Today.tsx has an explicit isRestDay card branch before caughtUp');
    assert.doesNotMatch(restBranch[1], /BaselineRing/, 'rest-day card must never render BaselineRing');
    assert.doesNotMatch(restBranch[1], /0 of 1/, 'rest-day card must never render 0 of 1');
    assert.match(restBranch[1], /data-tour="primary"/);
    assert.match(restBranch[1], /Extra practice/);
    assert.match(restBranch[1], /href="\/practice\?extra=1"/);
    assert.match(restBranch[1], /Manage schedule/);
    assert.match(restBranch[1], /href="\/progress#planner"/);
  });

  it('practice/page.tsx handles emptyReason === rest_day before daily_target_done without 0 questions checked today', () => {
    const practice = src('app/(student)/practice/page.tsx');
    const restIdx = practice.indexOf("set.emptyReason === 'rest_day'");
    const doneIdx = practice.indexOf("set.emptyReason === 'daily_target_done'");
    assert.ok(restIdx > 0, 'practice/page.tsx handles rest_day');
    assert.ok(restIdx < doneIdx, 'rest_day branch precedes daily_target_done branch');
    const restSection = practice.slice(restIdx, doneIdx);
    assert.match(restSection, /Scheduled rest day\./);
    assert.match(restSection, /Back to home/);
    assert.match(restSection, /Extra practice/);
    assert.match(restSection, /Manage schedule/);
    assert.match(restSection, /href="\/progress#planner"/);
    assert.doesNotMatch(restSection, /Today’s paper is done\./);
  });
});

test('SQL explicit rest-day state across adaptive_daily_plan, daily_set, and home_bundle', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await loadMigrations(db);

  // Seed 20 published questions across 2 concepts
  await db.query(
    `insert into traps.concepts(concept_id, subject, title, aliases)
     values ('MED-rd-1', 'Medicine', 'Rest day concept 1', '{}'),
            ('SUR-rd-2', 'Surgery', 'Rest day concept 2', '{}')`,
  );
  const itemIds = [];
  const verIds = [];
  const concepts = [];
  for (let i = 0; i < 20; i++) {
    itemIds.push(crypto.randomUUID());
    verIds.push(crypto.randomUUID());
    concepts.push(i % 2 === 0 ? 'MED-rd-1' : 'SUR-rd-2');
  }
  await db.query(
    `insert into gate.items(id, kind, tier, purpose)
     select u.id, 'question', 'C', 'normal' from unnest($1::uuid[]) as u(id)`,
    [itemIds],
  );
  const optionsJson = JSON.stringify([0, 1, 2, 3].map((k) => ({text: `Option ${k}`, rationale: `Rationale ${k}`})));
  await db.query(
    `insert into gate.versions(id, item_id, body)
     select u.v, u.i, jsonb_build_object('itemId', u.i::text, 'conceptId', u.c, 'title', 'Q', 'stem', 'S?', 'answerIndex', 0, 'options', $4::jsonb)
     from unnest($1::uuid[], $2::uuid[], $3::text[]) as u(i, v, c)`,
    [itemIds, verIds, concepts, optionsJson],
  );
  await db.query(
    `insert into traps.published(item_id, version_id, kind, concept_id, body)
     select u.i, u.v, 'question', u.c, jsonb_build_object('itemId', u.i::text, 'conceptId', u.c, 'title', 'Q', 'stem', 'S?', 'answerIndex', 0, 'options', $4::jsonb)
     from unnest($1::uuid[], $2::uuid[], $3::text[]) as u(i, v, c)`,
    [itemIds, verIds, concepts, optionsJson],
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
  const todayDow = (await db.query("select extract(isodow from (clock_timestamp() at time zone 'Asia/Kolkata')::date)::int as d")).rows[0].d;

  // Active day: is_rest_day = false, home_bundle.progress.isRestDay = false, daily_set(false) returns items
  const activePlan = (await db.query('select * from traps.adaptive_daily_plan($1)', [student])).rows[0];
  assert.equal(activePlan.is_rest_day, false);
  const activeHome = (await asStudent('traps.home_bundle(true)')).rows[0].res;
  assert.equal(activeHome.progress.isRestDay, false);
  const activeDaily = (await asStudent('traps.daily_set(false)')).rows[0].res;
  assert.ok(activeDaily.items.length > 0);
  assert.equal(activeDaily.emptyReason, null);

  // Configure today as a scheduled rest day (0 minutes)
  const restSchedule = [60, 60, 60, 60, 60, 60, 60];
  restSchedule[todayDow - 1] = 0;
  await asStudent('traps.save_planner($1::date, $2::int, $3::smallint[])', [
    target60,
    60,
    restSchedule,
  ]);

  const restPlan = (await db.query('select * from traps.adaptive_daily_plan($1)', [student])).rows[0];
  assert.equal(restPlan.is_rest_day, true);
  assert.equal(restPlan.daily_target, 0);

  const restHome = (await asStudent('traps.home_bundle(true)')).rows[0].res;
  assert.equal(restHome.progress.isRestDay, true);
  assert.equal(restHome.progress.dailySize, 0);

  const restDaily = (await asStudent('traps.daily_set(false)')).rows[0].res;
  assert.deepEqual(restDaily.items, []);
  assert.equal(restDaily.size, 0);
  assert.equal(restDaily.doneToday, 0);
  assert.equal(restDaily.emptyReason, 'rest_day');

  // Optional extra practice on a rest day still serves questions normally
  const extraOnRest = (await asStudent('traps.daily_set(true)')).rows[0].res;
  assert.ok(extraOnRest.items.length > 0, 'daily_set(true) serves questions on a rest day');
  assert.equal(extraOnRest.extra, true);
  assert.equal(extraOnRest.emptyReason, null);

  // Completing optional extra questions on a rest day keeps emptyReason = 'rest_day' and isRestDay = true
  const firstExtra = extraOnRest.items[0];
  await asStudent(
    'traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int)',
    [firstExtra.itemId, firstExtra.versionId, [0], 'sure', 'daily', crypto.randomUUID(), 10000],
  );
  const restAfterExtra = (await asStudent('traps.daily_set(false)')).rows[0].res;
  assert.deepEqual(restAfterExtra.items, []);
  assert.equal(restAfterExtra.size, 0);
  assert.equal(restAfterExtra.doneToday, 1);
  assert.equal(restAfterExtra.emptyReason, 'rest_day');

  const homeAfterExtra = (await asStudent('traps.home_bundle(true)')).rows[0].res;
  assert.equal(homeAfterExtra.progress.isRestDay, true);
  assert.equal(homeAfterExtra.home.paper.length, 1);

  // Non-rest day with finished paper still returns daily_target_done and isRestDay: false
  const activeSchedule = [60, 60, 60, 60, 60, 60, 60];
  await asStudent('traps.save_planner($1::date, $2::int, $3::smallint[])', [
    target60,
    60,
    activeSchedule,
  ]);
  const nonRestHome = (await asStudent('traps.home_bundle(true)')).rows[0].res;
  assert.equal(nonRestHome.progress.isRestDay, false);
  assert.ok(nonRestHome.progress.dailySize > 0);
});
