// A PostgreSQL-only comparison of fictional fixtures. No option accepts a database URL.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir, cpus, totalmem } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { PG, ownDataDir } from "../tests/browser/native-tools.mjs";
import { migrationsFor } from "./apply-migrations.mjs";

const SUBJECTS = [
  "Medicine",
  "Surgery",
  "Anatomy",
  "Physiology",
  "Biochemistry",
  "Pathology",
  "Pharmacology",
  "Microbiology",
  "Forensic Medicine",
  "Community Medicine",
  "Pediatrics",
  "Obstetrics and Gynaecology",
  "Orthopaedics",
  "ENT",
  "Ophthalmology",
  "Anaesthesiology",
  "Dermatology",
  "Psychiatry",
  "Radiology",
];
const STUDENTS = 20;
const WARMUP = 4;
const BUDGETS_MS = { home: 50, daily: 80, answer: 50 };

function options(args) {
  const result = {
    sizes: [3000, 30000],
    samples: 40,
    history: 1200,
    enforce: false,
  };
  for (const arg of args) {
    if (arg === "--enforce") result.enforce = true;
    else if (/^--sizes=(?:3000|30000|3000,30000)$/.test(arg))
      result.sizes = arg.slice(8).split(",").map(Number);
    else if (
      arg.startsWith("--samples=") &&
      /^\d+$/.test(arg.slice(10)) &&
      Number(arg.slice(10)) >= 20 &&
      Number(arg.slice(10)) <= 500
    )
      result.samples = Number(arg.slice(10));
    else if (
      arg.startsWith("--history=") &&
      /^\d+$/.test(arg.slice(10)) &&
      Number(arg.slice(10)) >= 200 &&
      Number(arg.slice(10)) <= 3000
    )
      result.history = Number(arg.slice(10));
    else
      throw new Error(
        "Usage: node ops/perf-check.mjs [--sizes=3000,30000|3000|30000] [--samples=20..500] [--history=200..3000] [--enforce]",
      );
  }
  return result;
}

async function freePort() {
  const socket = createServer();
  await new Promise((yes, no) =>
    socket.once("error", no).listen(0, "127.0.0.1", yes),
  );
  const { port } = socket.address();
  await new Promise((done) => socket.close(done));
  return port;
}
const clientFor = async (port, database, user = "recall_owner") => {
  const client = new pg.Client({
    host: "127.0.0.1",
    port,
    database,
    user,
    ssl: false,
    connectionTimeoutMillis: 5000,
  });
  await client.connect();
  return client;
};

async function seed(owner, count, history) {
  const concepts = Math.ceil(count / 8),
    schedule = Math.min(count, history);
  await owner.query("begin");
  try {
    // All records are invented solely for this temporary cluster. Bulk-seed review attestations
    // so the real release path and its transactional projection are exercised with realistic rows.
    await owner.query(
      `create temp table bench_student on commit preserve rows as
      select n, md5('recall-perf-student-'||n)::uuid as id
      from generate_series(1,$1::int) n`,
      [STUDENTS],
    );
    await owner.query(`insert into recall_auth."user"(id,name,email)
      select id,'Fictional benchmark student '||n,'student-'||n||'@fixture.invalid' from bench_student
      union all select md5('recall-perf-authority-'||n)::uuid,'Fictional reviewer '||n,'reviewer-'||n||'@fixture.invalid'
      from generate_series(1,2) n`);
    await owner.query(`insert into gate.members(user_id,role,credential_verified_at)
      select id,'student',null from bench_student
      union all select md5('recall-perf-authority-'||n)::uuid,
        case when n=2 then 'lead_reviewer' else 'reviewer' end, now() from generate_series(1,2) n`);
    await owner.query(
      `insert into traps.concepts(concept_id,subject,title)
      select 'MED-synthetic-'||n, ($2::text[])[1+(n-1)%cardinality($2::text[])], 'Fixture concept '||n
      from generate_series(1,$1::int) n`,
      [concepts, SUBJECTS],
    );

    await owner.query(
      `create temp table bench_item on commit drop as
      select n, md5('recall-perf-item-'||n)::uuid as item_id, md5('recall-perf-version-'||n)::uuid as version_id,
      case when n<=$1 then 'question' else 'note' end as kind,
      'MED-synthetic-'||(1+(n-1)%$2)::text as concept
      from generate_series(1,$1::int + $2::int) n`,
      [count, concepts],
    );
    // A fresh cluster has no table statistics, and autovacuum cannot see these rows
    // before commit. Analyze loader stages so the big seed follows a realistic plan.
    await owner.query("analyze bench_item");
    await owner.query(`insert into gate.items(id,kind,tier,purpose)
      select item_id,kind,'C','normal' from bench_item;
      insert into gate.versions(id,item_id,body)
      select version_id,item_id,
        jsonb_build_object('itemId','SYNTH'||n,'conceptId',concept,'title','Fictional benchmark '||n,'anchors','[]'::jsonb)
        || case when kind='question' then jsonb_build_object(
          'stem','Synthetic '||n||': which placeholder is labelled B? '||repeat('Fixture sentence. ',6),
          'options',(select jsonb_agg(jsonb_build_object('text','Fixture option '||chr(65+i),
            'rationale','Fictional benchmark rationale. '||repeat('Not medical content. ',3)) order by i)
            from generate_series(0,3) i),
          'answerIndex',1)
        else jsonb_build_object('core','Synthetic study card about a fictional example.', 'trap','The fixture is not educational content.') end
      from bench_item;
    `);
    await owner.query("analyze gate.items; analyze gate.versions;");
    await owner.query(`update gate.items i set current_version_id=b.version_id from bench_item b where i.id=b.item_id;
      insert into gate.reviews(version_id,reviewer_id,lead_at_review,decision,rationale,checklist,elapsed_seconds)
      select version_id, md5('recall-perf-authority-'||authority.n::text)::uuid, authority.n=2,'approve',
        'Fictional local seed approval. Not clinical review.', array[true,true,true], 20
      from bench_item cross join generate_series(1,2) authority(n);
      insert into gate.rights_attestations (version_id,lead_id,evidence)
      select version_id,md5('recall-perf-authority-2')::uuid,'Synthetic text created by this local benchmark.' from bench_item;
    `);
    await owner.query(
      "analyze gate.items; analyze gate.reviews; analyze gate.rights_attestations; analyze traps.concepts;",
    );
    await owner.query(`select set_config('request.jwt.claims',jsonb_build_object('sub',md5('recall-perf-authority-2')::uuid)::text,true);
      select study_api.release((select array_agg(version_id) from bench_item));
    `);

    // 20 deterministic students, storage scaled independently from the question count.
    await owner.query(
      `create temp table bench_history on commit drop as
      select s.id student_id,b.item_id,b.version_id,b.concept,past.seq as n,
        clock_timestamp()-make_interval(days=>1+(past.seq%90)) as attempted_at
      from bench_student s cross join generate_series(1,$1::int) past(seq)
      join bench_item b on b.n=1+(past.seq-1+(s.n-1)*31)%$2`,
      [history, count],
    );
    // Old imported attempts may legitimately have no recorded version. Seed such history only;
    // the grading timings exercise version binding separately through the current runtime RPC.
    await owner.query(`insert into traps.attempts(student_id,concept_id,item_id,chosen,correct,confidence,mode,created_at)
      select student_id,concept,item_id,case when n%4<>0 then 1 else 0 end,n%4<>0,
      case when n%3<>0 then 'sure' else 'guess' end,'daily',attempted_at from bench_history`);
    await owner.query(`insert into traps.item_schedule(student_id,item_id,concept_id,interval_days,due_on,reps,lapses,last_at)
      select distinct on (student_id,item_id) student_id,item_id,concept,1+(n%29),
        traps.today()+(n%21)-6, 1+(n%4), n%3,attempted_at from bench_history
      order by student_id,item_id,attempted_at desc`);
    await owner.query(`insert into traps.student_concepts(student_id,concept_id,times_logged)
      select s.id,c.concept_id,1 from bench_student s cross join
      (select concept_id from traps.concepts order by concept_id limit 5) c`);
    await owner.query("commit");
  } catch (e) {
    await owner.query("rollback");
    throw e;
  }
  await owner.query("analyze");
  const shape = (
    await owner.query(`select
    (select count(*)::int from traps.published where kind='question') as questions,
    (select count(*)::int from traps.concepts) as concepts,
    (select count(*)::int from traps.attempts) as attempts,
    (select count(*)::int from traps.item_schedule) as schedules,
    (select count(*)::int from bench_student) as students,
    traps.published_drift()::int as drift`)
  ).rows[0];
  assert.deepEqual(shape, {
    questions: count,
    concepts,
    attempts: STUDENTS * history,
    schedules: STUDENTS * schedule,
    students: STUDENTS,
    drift: 0,
  });
  return {
    ...shape,
    studentIds: (
      await owner.query("select id from bench_student order by n")
    ).rows.map((r) => r.id),
  };
}

// Report raw sample counts, not inferential confidence. Includes loopback transfer/parsing of
// the returned RPC payload, but excludes auth, BEGIN/ROLLBACK, setup, DB provisioning and app/UI.
function summarize(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const rank = (p) => sorted[Math.ceil(p * sorted.length) - 1];
  const round = (x) => Number(x.toFixed(2));
  return {
    n: sorted.length,
    min: round(sorted[0]),
    p50: round(rank(0.5)),
    p95: round(rank(0.95)),
    max: round(sorted.at(-1)),
  };
}

async function timed(client, stats, name, sql, values, keep) {
  const start = performance.now();
  const { rows } = await client.query(sql, values);
  if (keep) stats[name].push(performance.now() - start);
  return rows[0].result;
}

async function answerRpc(owner) {
  // Prefer the integrated versioned RPC when present. The legacy case lets the same script
  // run against the audit baseline when copied there, and is named in every report.
  const methods = (
    await owner.query(`select
    to_regprocedure('traps.answer(uuid,uuid,integer[],text,text,uuid)') is not null as versioned,
    to_regprocedure('traps.answer(uuid,integer,text,text,uuid)') is not null as legacy`)
  ).rows[0];
  if (methods.versioned)
    return {
      contract: "versioned choice set",
      sql: "select traps.answer($1::uuid,$2::uuid,$3::int[],$4::text,$5::text,$6::uuid) as result",
      params: (item) => [
        item.itemId,
        item.versionId,
        [1],
        "sure",
        "practice",
        randomUUID(),
      ],
    };
  if (methods.legacy)
    return {
      contract: "legacy single",
      sql: "select traps.answer($1::uuid,$2::int,$3::text,$4::text,$5::uuid) as result",
      params: (item) => [item.itemId, 1, "sure", "practice", randomUUID()],
    };
  throw new Error(
    "No supported answer RPC. Update the fixture to the app grading signature before claiming a result.",
  );
}

async function collect(client, owner, count, { samples, history }) {
  const { studentIds, ...fixture } = await seed(owner, count, history);
  const rpc = await answerRpc(owner);
  const stats = {
    home: [],
    daily: [],
    answer: [],
    progress: [],
    overview: [],
    medicineConcepts: [],
  };
  for (let i = 0; i < samples + WARMUP; i++) {
    const keep = i >= WARMUP;
    await client.query("begin");
    try {
      await client.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: studentIds[i % studentIds.length] }),
      ]);
      const home = await timed(
        client,
        stats,
        "home",
        "select traps.home() as result",
        [],
        keep,
      );
      assert.equal(
        home.register.reduce((sum, row) => sum + row.total, 0),
        count,
      );
      const daily = await timed(
        client,
        stats,
        "daily",
        "select traps.daily() as result",
        [],
        keep,
      );
      const served = daily.items[0];
      assert.ok(
        served?.itemId &&
          !("answerIndex" in served) &&
          !("answerIndices" in served),
        "served question contains no key",
      );
      if (rpc.contract.startsWith("versioned")) assert.ok(served.versionId);
      const verdict = await timed(
        client,
        stats,
        "answer",
        rpc.sql,
        rpc.params(served),
        keep,
      );
      assert.equal(verdict?.correct, true);
      for (const [name, sql] of [
        ["progress", "select traps.progress() as result"],
        ["overview", "select traps.overview() as result"],
        [
          "medicineConcepts",
          "select traps.bank_concepts('Medicine') as result",
        ],
      ])
        assert.ok(await timed(client, stats, name, sql, [], keep));
    } finally {
      await client.query("rollback");
    }
  }
  assert.equal(
    (await owner.query("select count(*)::int as n from traps.attempts")).rows[0]
      .n,
    fixture.attempts,
  );
  const statsMs = Object.fromEntries(
    Object.entries(stats).map(([key, values]) => [key, summarize(values)]),
  );
  const samplesMs = Object.fromEntries(
    Object.entries(stats).map(([key, values]) => [
      key,
      values.map((x) => Number(x.toFixed(2))),
    ]),
  );
  const budget = Object.entries(BUDGETS_MS).map(([metric, targetMs]) => {
    const observedP95Ms = statsMs[metric].p95;
    return { metric, targetMs, observedP95Ms, pass: observedP95Ms <= targetMs };
  });
  return { fixture, answerRpc: rpc.contract, statsMs, samplesMs, budget };
}

async function run(config) {
  const dir = await mkdtemp(join(tmpdir(), "recall-perf-"));
  const port = await freePort(),
    data = join(dir, "data");
  const results = [];
  let owner, web, cluster;
  try {
    await ownDataDir(dir);
    await PG("initdb", [
      "-D",
      data,
      "-A",
      "trust",
      "-U",
      "recall_owner",
      "--no-locale",
      "--encoding=UTF8",
    ]);
    await PG("pg_ctl", [
      "-D",
      data,
      "-l",
      join(dir, "pg.log"),
      "-o",
      `-h 127.0.0.1 -p ${port} -c unix_socket_directories=`,
      "-w",
      "start",
    ]);
    cluster = await clientFor(port, "postgres");
    const { server_version: postgres } = (
      await cluster.query("show server_version")
    ).rows[0];
    for (const size of config.sizes) {
      const database = "recall_benchmark_" + size;
      await cluster.query("create database " + database); // size accepted only from the fixed options
      owner = await clientFor(port, database);
      const migrations = await migrationsFor(owner, { mode: "apply" });
      if (results.length === 0)
        await owner.query(
          "create role recall_bench_web login in role recall_web",
        );
      web = await clientFor(port, database, "recall_bench_web");
      console.error(
        `Preparing fictional ${size}-question case in disposable loopback PostgreSQL…`,
      );
      results.push({
        migrations: migrations.applied,
        ...(await collect(web, owner, size, config)),
      });
      await Promise.all([web.end(), owner.end()]);
      web = owner = null;
    }
    const sha =
      spawnSync("git", ["rev-parse", "HEAD"], {
        encoding: "utf8",
      }).stdout?.trim() || null;
    const dirty = spawnSync(
      "git",
      ["status", "--porcelain", "--untracked-files=normal"],
      { encoding: "utf8" },
    );
    return {
      scope:
        "warm, serial PostgreSQL RPC calls over loopback; generated data; no auth, app, browser, or network benchmark",
      pg: postgres,
      node: process.version,
      sha,
      workingTreeChanged:
        dirty.status === 0 ? Boolean(dirty.stdout?.trim()) : null,
      machine: {
        logicalCpu: cpus().length,
        memoryMiB: Math.round(totalmem() / 1024 / 1024),
      },
      warmupPerCase: WARMUP,
      config,
      results,
    };
  } finally {
    await Promise.allSettled([web?.end(), owner?.end(), cluster?.end()]);
    await PG("pg_ctl", ["-D", data, "-w", "-m", "immediate", "stop"]).catch(
      () => {},
    );
    await rm(dir, { recursive: true, force: true });
  }
}

try {
  const config = options(process.argv.slice(2));
  const result = await run(config);
  console.log(JSON.stringify(result, null, 2));
  if (
    config.enforce &&
    result.results.some((r) => r.budget.some((b) => !b.pass))
  )
    process.exitCode = 1;
} catch (e) {
  console.error(e);
  process.exitCode = 1;
}
