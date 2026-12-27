import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtemp,
  mkdir,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  blindProblems,
  plan,
  readReviewFiles,
  sameNote,
  validNoteReview,
} from "../ops/import-external-review.mjs";
import { reviewBank } from "../ops/medmcqa-review-bank.mjs";
import { buildCopies, checkCopies } from "../scripts/build-medmcqa-review.mjs";
import { orderProblems, summarise } from "../scripts/check-medmcqa-review.mjs";

const q = {
  kind: "question",
  id: "S222-q1",
  conceptId: "ANE-x",
  stem: "s",
  answerIndex: 1,
  options: [
    { text: "a", rationale: "ra" },
    { text: "b", rationale: "rb" },
  ],
};
const n = {
  kind: "note",
  id: "C-ANE-x",
  conceptId: "ANE-x",
  title: "t",
  core: "c",
  trap: "tr",
};
const bank = new Map([
  [q.id, q],
  [n.id, n],
]);
const current = new Map([
  [
    q.id,
    {
      versionId: "vq",
      kind: "question",
      body: { itemId: q.id, stem: "s", answerIndex: 1, options: q.options },
    },
  ],
  [
    n.id,
    {
      versionId: "vn",
      kind: "note",
      body: {
        itemId: n.id,
        conceptId: "ANE-x",
        title: "t",
        core: "c",
        trap: "tr",
      },
    },
  ],
]);
const qr = {
  id: q.id,
  answer: 1,
  well_formed: true,
  key_correct: true,
  rationale_correct: true,
  explanations_correct: true,
  issues: "",
};
const nr = {
  id: n.id,
  factually_correct: true,
  trap_correct: true,
  issues: "",
};

test("card reviews have their own exact shape and must match the stored card", () => {
  assert.equal(validNoteReview(nr), true);
  assert.equal(validNoteReview({ ...nr, answer: 0 }), false);
  assert.equal(validNoteReview({ ...nr, trap_correct: "yes" }), false);
  assert.equal(sameNote(current.get(n.id).body, n), true);
  assert.equal(
    sameNote({ ...current.get(n.id).body, core: "edited" }, n),
    false,
  );
});

test("plan submits question and card verdicts, and never crosses kinds", () => {
  const p = plan([qr, nr], bank, current, { approveOnly: false });
  assert.deepEqual(p.counts, { approve: 2, reject: 0 });
  assert.deepEqual(
    p.submit.map((s) => [s.kind, s.answer]),
    [
      ["question", 1],
      ["note", null],
    ],
  );
  assert.equal(
    plan([{ ...nr, trap_correct: false }], bank, current, {
      approveOnly: false,
    }).counts.reject,
    1,
  );
  assert.equal(
    plan([{ ...nr, trap_correct: false }], bank, current, { approveOnly: true })
      .skipped.held_flagged,
    1,
  );
  assert.equal(
    plan([{ ...nr, id: q.id }], bank, current, { approveOnly: false }).skipped
      .invalid,
    1,
  );
  assert.equal(
    plan([{ ...qr, id: n.id }], bank, current, { approveOnly: false }).skipped
      .invalid,
    1,
  );
  const edited = new Map([
    ...current,
    [
      n.id,
      { ...current.get(n.id), body: { ...current.get(n.id).body, trap: "x" } },
    ],
  ]);
  assert.equal(
    plan([nr], bank, edited, { approveOnly: false }).skipped
      .changed_since_review,
    1,
  );
});

test("review files pair with their blind answers files, which are never read as reviews", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "rev-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, "cards"));
  await writeFile(
    path.join(dir, "ane-1-2.answers.jsonl"),
    `${JSON.stringify({ id: q.id, answer: 1 })}\n`,
  );
  await writeFile(path.join(dir, "ane-1-2.jsonl"), `${JSON.stringify(qr)}\n`);
  await writeFile(path.join(dir, "other-1-1.jsonl"), `${JSON.stringify(qr)}\n`);
  await writeFile(
    path.join(dir, "cards", "ane.jsonl"),
    `${JSON.stringify(nr)}\n`,
  );
  const files = await readReviewFiles(dir);
  assert.deepEqual(
    files.map((f) => [f.file, !!f.answers]),
    [
      ["ane-1-2.jsonl", true],
      [path.join("cards", "ane.jsonl"), false],
      ["other-1-1.jsonl", false],
    ],
  );
  assert.deepEqual(blindProblems(files), [
    "other-1-1.jsonl: no other-1-1.answers.jsonl",
  ]);
  files[0].answers = [{ id: q.id, answer: 0 }];
  assert.deepEqual(blindProblems(files.slice(0, 2)), [
    "ane-1-2.jsonl: 1 answers differ from the blind answers file",
  ]);
});

test("the answers file must be committed before its review file", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "revgit-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const git = (...a) =>
    execFileSync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.test", ...a],
      { cwd: dir, stdio: "ignore" },
    );
  git("init", "-q");
  await writeFile(
    path.join(dir, "a-1-1.answers.jsonl"),
    `${JSON.stringify({ id: q.id, answer: 1 })}\n`,
  );
  git("add", ".");
  git("commit", "-qm", "answers");
  await writeFile(path.join(dir, "a-1-1.jsonl"), `${JSON.stringify(qr)}\n`);
  await writeFile(
    path.join(dir, "b-1-1.answers.jsonl"),
    `${JSON.stringify({ id: q.id, answer: 1 })}\n`,
  );
  await writeFile(path.join(dir, "b-1-1.jsonl"), `${JSON.stringify(qr)}\n`);
  git("add", ".");
  git("commit", "-qm", "reviews");
  assert.deepEqual(orderProblems(dir, await readReviewFiles(dir)), [
    "b-1-1.jsonl: answers file not committed before the review file",
  ]);
});

test("orderProblems scopes commit-order checks to files added after since", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "revgit-since-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const git = (...a) =>
    execFileSync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.test", ...a],
      { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    ).trim();
  git("init", "-q", "-b", "main");
  // Simulate an earlier squash-merged subject on main where answers and review share one commit.
  await writeFile(
    path.join(dir, "old-1-1.answers.jsonl"),
    `${JSON.stringify({ id: q.id, answer: 1 })}\n`,
  );
  await writeFile(path.join(dir, "old-1-1.jsonl"), `${JSON.stringify(qr)}\n`);
  git("add", ".");
  git("commit", "-qm", "squash-merged subject");
  const baseSha = git("rev-parse", "HEAD");

  // Open a PR branch that adds one valid subject and one same-commit subject.
  git("checkout", "-qb", "pr-branch");
  await writeFile(
    path.join(dir, "good-1-1.answers.jsonl"),
    `${JSON.stringify({ id: q.id, answer: 1 })}\n`,
  );
  git("add", ".");
  git("commit", "-qm", "good answers");
  await writeFile(path.join(dir, "good-1-1.jsonl"), `${JSON.stringify(qr)}\n`);
  await writeFile(
    path.join(dir, "bad-1-1.answers.jsonl"),
    `${JSON.stringify({ id: q.id, answer: 1 })}\n`,
  );
  await writeFile(path.join(dir, "bad-1-1.jsonl"), `${JSON.stringify(qr)}\n`);
  git("add", ".");
  git("commit", "-qm", "good review and bad pair");

  const files = await readReviewFiles(dir);
  assert.deepEqual(orderProblems(dir, files, { since: baseSha }), [
    "bad-1-1.jsonl: answers file not committed before the review file",
  ]);

  // Also simulate GitHub Actions pull_request merge commit (merging pr-branch into main).
  git("checkout", "-q", "main");
  await writeFile(path.join(dir, "unrelated.txt"), "main moved\n");
  git("add", ".");
  git("commit", "-qm", "unrelated main commit");
  const movedBaseSha = git("rev-parse", "HEAD");
  git("merge", "--no-ff", "-qm", "merge pr", "pr-branch");
  assert.deepEqual(
    orderProblems(dir, await readReviewFiles(dir), { since: movedBaseSha }),
    ["bad-1-1.jsonl: answers file not committed before the review file"],
  );

  assert.throws(
    () => orderProblems(dir, files, { since: "nonexistent-ref-12345" }),
    /invalid --git-since commit/,
  );
});

test("the MedMCQA review bank and copies match what the importer loads", async () => {
  const live = await reviewBank();
  const kinds = [...live.values()].reduce(
    (m, x) => ({ ...m, [x.kind]: (m[x.kind] ?? 0) + 1 }),
    {},
  );
  assert.deepEqual(kinds, { question: 72031, note: 1872 });
  const copies = await buildCopies();
  assert.equal(
    await checkCopies(copies),
    true,
    "run node scripts/build-medmcqa-review.mjs",
  );
  const blind = JSON.parse(copies.blind.values().next().value.split("\n")[0]);
  assert.deepEqual(
    Object.keys(blind),
    ["id", "stem", "options"],
    "the blind copy carries no key or rationale",
  );
  assert.equal(
    blind.options.every((o) => typeof o === "string"),
    true,
  );
  // A review of real items, scored offline the way an import would score it.
  const [first, second] = [...live.values()].filter(
    (x) => x.kind === "question",
  );
  const card = [...live.values()].find((x) => x.kind === "note");
  const files = [
    {
      file: "x.jsonl",
      answers: null,
      lines: [
        { ...qr, id: first.id, answer: first.answerIndex },
        { ...qr, id: second.id, answer: (second.answerIndex + 1) % 4 },
        { ...nr, id: card.id },
        { id: "S222-not-here", skip: "cannot judge" },
      ],
    },
  ];
  const out = summarise(files, live);
  assert.equal(out.approve, 2);
  assert.equal(out.held, 1);
  assert.deepEqual(out.reviewed, { questions: 2, cards: 1 });
  assert.equal(out.blindMatchesKey, 1);
});

test("a Gemini reviewer member can record question and card verdicts", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  for (const f of (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(await readFile(`postgres/migrations/${f}`, "utf8"));
  }
  const as = (who, role, sql, p = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: who }),
      ]);
      return tx.query(sql, p);
    });
  const member = async (role, model = null) => {
    const id = crypto.randomUUID();
    await db.query(
      'insert into recall_auth."user" (id,name,email) values ($1,$2,$3)',
      [id, role, `${id}@example.test`],
    );
    await db.query(
      "insert into gate.members(user_id,role,model,credential_verified_at) values ($1,$2,$3,now())",
      [id, role, model],
    );
    return id;
  };
  const agent = await member("agent_service");
  const gemini = await member("ai_reviewer", "external-gemini");
  const family = await db.query(
    "select family from gate.ai_models where model = 'external-gemini'",
  );
  assert.equal(family.rows[0].family, "gemini");
  const question = {
    kind: "question",
    tier: "C",
    body: {
      itemId: "S222-fixture",
      conceptId: "ANE-medmcqa-fixture",
      title: "Synthetic",
      stem: "Synthetic stem?",
      options: [
        { text: "A", rationale: "Why A." },
        { text: "B", rationale: "Why not B." },
      ],
      answerIndex: 0,
      anchors: [],
      flags: ["reworded"],
      provenance: { sourceId: "S222", batch: "medmcqa" },
    },
  };
  const card = {
    kind: "note",
    tier: "C",
    body: {
      itemId: "C-ANE-medmcqa-fixture",
      conceptId: "ANE-medmcqa-fixture",
      title: "Synthetic card",
      core: "Synthetic core.",
      trap: "Synthetic trap.",
      sourceIds: [],
      anchors: [],
      provenance: { cardFor: "medmcqa" },
    },
  };
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1,$2::jsonb)",
    ["medmcqa-review-fixture", JSON.stringify([card, question])],
  );
  const { rows } = await db.query(
    `select e.record_key, e.version_id from gate.draft_packet_entries e where e.packet_key = 'medmcqa-review-fixture'`,
  );
  const v = Object.fromEntries(rows.map((r) => [r.record_key, r.version_id]));
  await as(
    gemini,
    "recall_ai_reviewer",
    "select study_api.submit_ai_review($1,'approve','Synthetic verdict',0)",
    [v["S222-fixture"]],
  );
  await as(
    gemini,
    "recall_ai_reviewer",
    "select study_api.submit_ai_review($1,'approve','Synthetic verdict',null)",
    [v["C-ANE-medmcqa-fixture"]],
  );
  const stored = await db.query(
    "select count(*)::int n from gate.reviews where reviewer_id = $1",
    [gemini],
  );
  assert.equal(stored.rows[0].n, 2);
});
