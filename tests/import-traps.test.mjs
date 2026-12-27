import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  buildEntries,
  importInto,
  loadBank,
} from "../ops/import-traps-bank.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function migratedDb() {
  const db = new PGlite();
  for (const role of [
    "authenticated",
    "anon",
    "recall_web",
    "recall_auth_runtime",
    "recall_agent",
    "recall_lead",
    "recall_student",
  ]) {
    await db.exec(
      `do $$ begin create role ${role}; exception when duplicate_object then null; end $$`,
    );
  }
  const files = (await readdir(path.join(root, "postgres/migrations")))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const f of files) {
    await db.exec(
      await readFile(path.join(root, "postgres/migrations", f), "utf8"),
    );
  }
  return db;
}

test("importer loads two real concepts into the gate and is idempotent", async (t) => {
  const db = await migratedDb();
  t.after(() => db.close());

  const agent = crypto.randomUUID();
  await db.query(
    "insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())",
    [agent, "agent_service"],
  );

  const bank = await loadBank();
  const plan = buildEntries({
    concepts: bank.concepts,
    questions: bank.questions,
    conceptIds: ["MED-dka", "ANE-air-embolism"],
  });
  const expectedEntries = plan.packets.reduce(
    (n, p) => n + p.entries.length,
    0,
  );
  assert.equal(plan.stats.concepts, 2);
  assert.equal(plan.stats.notes, 2);
  assert.ok(plan.stats.questions > 0);
  assert.equal(expectedEntries, plan.stats.notes + plan.stats.questions);

  const first = await importInto(db, plan, { agent });
  assert.equal(first.conceptsUpserted, 2);
  for (const p of first.packets) {
    assert.equal(
      p.inserted,
      plan.packets.find((x) => x.key === p.key).entries.length,
    );
    assert.equal(p.unchanged, 0);
  }

  const { rows } = await db.query(
    "select count(*)::int as n from traps.concepts where concept_id in ('MED-dka','ANE-air-embolism')",
  );
  assert.equal(rows[0].n, 2);

  const second = await importInto(db, plan, { agent });
  for (const p of second.packets) {
    assert.equal(p.inserted, 0, `packet ${p.key} should not insert again`);
    assert.equal(
      p.unchanged,
      plan.packets.find((x) => x.key === p.key).entries.length,
    );
  }
});

test("importer refuses an actor that is not an agent", async (t) => {
  const db = await migratedDb();
  t.after(() => db.close());
  const bank = await loadBank();
  const plan = buildEntries({
    concepts: bank.concepts,
    questions: bank.questions,
    conceptIds: ["MED-dka"],
  });
  await assert.rejects(importInto(db, plan, { agent: crypto.randomUUID() }));
});

test("a later batch imports into its own packets after the original bank, skipping holds", async (t) => {
  const db = await migratedDb();
  t.after(() => db.close());
  const agent = crypto.randomUUID();
  await db.query(
    "insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())",
    [agent, "agent_service"],
  );
  const bank = await loadBank();
  const w01 = bank.questions.filter((q) => q.provenance?.batch === "W01");
  const grown = bank.concepts.find(
    (c) => !c.provenance?.batch && w01.some((q) => q.conceptId === c.conceptId),
  );
  const fresh = bank.concepts.find(
    (c) =>
      c.provenance?.batch === "W01" &&
      c.card?.core &&
      w01.some(
        (q) =>
          q.conceptId === c.conceptId && !q.flags.includes("held_clinical"),
      ),
  );
  assert.ok(grown && fresh, "needs one grown and one new concept");
  const conceptIds = [grown.conceptId, fresh.conceptId];

  const base = buildEntries({
    concepts: bank.concepts,
    questions: bank.questions,
    conceptIds,
    batch: "base",
  });
  assert.deepEqual(
    base.packets.map((p) => p.key),
    [`traps-${grown.conceptId.toLowerCase()}`],
  );
  await importInto(db, base, { agent });

  const later = buildEntries({
    concepts: bank.concepts,
    questions: bank.questions,
    conceptIds,
    batch: "W01",
  });
  const keys = later.packets.map((p) => p.key).sort();
  assert.deepEqual(
    keys,
    [
      `traps-${fresh.conceptId.toLowerCase()}-w01`,
      `traps-${grown.conceptId.toLowerCase()}-w01`,
    ].sort(),
  );
  for (const p of later.packets) {
    for (const e of p.entries) {
      assert.equal(
        e.kind === "question" ? e.body.provenance.batch : "W01",
        "W01",
      );
      assert.ok(
        !(e.body.flags ?? []).some(
          (f) =>
            f === "held_clinical" ||
            f === "held_editorial" ||
            f === "duplicate",
        ),
      );
    }
  }
  assert.equal(
    later.packets.find((p) =>
      p.key.startsWith(`traps-${grown.conceptId.toLowerCase()}`),
    ).noteCount,
    0,
    "the grown concept keeps its original note",
  );
  assert.equal(
    later.packets.find((p) =>
      p.key.startsWith(`traps-${fresh.conceptId.toLowerCase()}`),
    ).noteCount,
    1,
    "the new concept brings its note",
  );
  const res = await importInto(db, later, { agent });
  for (const p of res.packets) assert.equal(p.unchanged, 0);

  // The whole selection again: every packet unchanged, nothing inserted.
  const all = buildEntries({
    concepts: bank.concepts,
    questions: bank.questions,
    conceptIds,
  });
  const again = await importInto(db, all, { agent });
  for (const p of again.packets)
    assert.equal(p.inserted, 0, `packet ${p.key} should be unchanged`);
});
