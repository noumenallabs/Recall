import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { reveal, submit, validResult } from "../ops/agent-review.mjs";
import { SCHEMAS, buildBlindPrompt } from "../ops/ai-review.mjs";

const REVIEWER = "00000000-0000-4000-8000-0000000000aa";
const body = {
  title: "T",
  stem: "Which is keyed?",
  answerIndex: 1,
  options: [
    { text: "a", rationale: "no" },
    { text: "b", rationale: "yes" },
    { text: "c", rationale: "no" },
    { text: "d", rationale: "no" },
  ],
};

async function fixture() {
  const dir = await mkdtemp(path.join(tmpdir(), "agent-review-"));
  for (const d of ["blind", "notes", "answers", "verify", "verdicts", ".keys"])
    await mkdir(path.join(dir, d));
  await writeFile(
    path.join(dir, "blind", "001.json"),
    JSON.stringify({
      questions: [
        { ref: "q001001", prompt: buildBlindPrompt(body).text },
        { ref: "q001002", prompt: buildBlindPrompt(body).text },
      ],
    }),
  );
  await writeFile(
    path.join(dir, ".keys", "keys.json"),
    JSON.stringify({
      reviewer: REVIEWER,
      model: "claude-haiku-5-5",
      items: {
        q001001: { versionId: "v1", kind: "question", file: "001", body },
        q001002: { versionId: "v2", kind: "question", file: "001", body },
        n001001: {
          versionId: "v3",
          kind: "note",
          file: "n001",
          body: { title: "N", core: "c", trap: "t" },
        },
      },
    }),
  );
  await writeFile(path.join(dir, ".keys", "locks.json"), "{}");
  return dir;
}

test("blind files never carry the key; reveal waits for every answer and locks them", async () => {
  const dir = await fixture();
  try {
    assert.ok(
      !(await readFile(path.join(dir, "blind", "001.json"), "utf8")).includes(
        "answerIndex",
      ),
    );
    await assert.rejects(reveal({ dir, file: "001" }), /write answers/);
    await writeFile(
      path.join(dir, "answers", "001.json"),
      JSON.stringify([
        { ref: "q001001", answer_index: 1, well_formed: true, issues: "" },
      ]),
    );
    await assert.rejects(
      reveal({ dir, file: "001" }),
      /lacks a valid answer for q001002/,
    );
    const answers = JSON.stringify([
      { ref: "q001001", answer_index: 1, well_formed: true, issues: "" },
      { ref: "q001002", answer_index: 0, well_formed: true, issues: "" },
    ]);
    await writeFile(path.join(dir, "answers", "001.json"), answers);
    assert.deepEqual(await reveal({ dir, file: "001" }), {
      file: "001",
      revealed: 2,
    });
    assert.match(
      await readFile(path.join(dir, "verify", "001.json"), "utf8"),
      /Keyed answer: B/,
    );

    await writeFile(
      path.join(dir, "verdicts", "001.json"),
      JSON.stringify([
        {
          ref: "q001001",
          key_correct: true,
          rationale_correct: true,
          explanations_correct: true,
          issues: "",
        },
        {
          ref: "q001002",
          key_correct: true,
          rationale_correct: true,
          explanations_correct: true,
          issues: "",
        },
      ]),
    );
    await writeFile(
      path.join(dir, "verdicts", "n001.json"),
      JSON.stringify([
        {
          ref: "n001001",
          factually_correct: true,
          trap_correct: false,
          issues: "trap wrong",
        },
      ]),
    );
    // Same rule as ai-review.mjs: approve only when the blind answer matches the key and every check passes.
    assert.deepEqual(await submit({ reviewer: REVIEWER, dir, dryRun: true }), {
      approve: 1,
      reject: 2,
      stale: 0,
      skipped: {},
    });

    // Answers changed after reveal are never used.
    await writeFile(
      path.join(dir, "answers", "001.json"),
      answers.replace('"answer_index":0', '"answer_index":1'),
    );
    assert.deepEqual(
      (await submit({ reviewer: REVIEWER, dir, dryRun: true })).skipped,
      { not_revealed_or_changed: 2 },
    );
    await assert.rejects(
      reveal({ dir, file: "001" }),
      /changed after it was revealed/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("results must match the schema exactly", () => {
  assert.ok(
    validResult(
      { ref: "x", answer_index: 2, well_formed: true, issues: "" },
      SCHEMAS.blind,
    ),
  );
  assert.ok(
    !validResult(
      { ref: "x", answer_index: "2", well_formed: true, issues: "" },
      SCHEMAS.blind,
    ),
  );
  assert.ok(
    !validResult(
      { ref: "x", answer_index: 2, well_formed: true },
      SCHEMAS.blind,
    ),
  );
  assert.ok(
    !validResult(
      { ref: "x", answer_index: 2, well_formed: true, issues: "", extra: 1 },
      SCHEMAS.blind,
    ),
  );
});
