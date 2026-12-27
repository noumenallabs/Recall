import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import { inflateRaw } from "node:zlib";

const inflateRawAsync = promisify(inflateRaw);

const { ApkgError, buildApkgBuffer, createZipBuffer, parseApkgBuffer } =
  await import("../lib/anki-apkg.ts");
const { MAX_APKG_BYTES, MAX_IMPORT_ROWS } =
  await import("../lib/bulk-import.ts");

const SAMPLE_CONCEPTS = [
  {
    conceptId: "MED-pheochromocytoma",
    title: "Pheochromocytoma",
    subject: "Medicine",
    timesLogged: 3,
    sureCorrect: 1,
    clearedAt: null,
    rationale:
      "Always give alpha-blocker before beta-blocker to avoid unopposed alpha vasoconstriction.",
  },
  {
    conceptId: "OBG-preeclampsia",
    title: "Preeclampsia vs Gestational Hypertension",
    subject: "Obstetrics & Gynaecology",
    timesLogged: 2,
    sureCorrect: 2,
    clearedAt: "2026-11-10T00:00:00Z",
    rationale: "Proteinuria or end-organ dysfunction after 20 weeks.",
  },
];

async function extractCollectionSqlite(apkg) {
  const method = apkg.readUInt16LE(8);
  const compSize = apkg.readUInt32LE(18);
  const nameLen = apkg.readUInt16LE(26);
  const extraLen = apkg.readUInt16LE(28);
  const name = apkg.subarray(30, 30 + nameLen).toString("utf8");
  assert.equal(name, "collection.anki2");
  const raw = apkg.subarray(
    30 + nameLen + extraLen,
    30 + nameLen + extraLen + compSize,
  );
  return method === 8 ? await inflateRawAsync(raw) : raw;
}

describe("Anki .apkg writer & reader", () => {
  it("builds a valid .apkg with SQLite integrity_check=ok, structured prompts, and hierarchical tags, and round-trips via parseApkgBuffer", async () => {
    const apkg = await buildApkgBuffer(SAMPLE_CONCEPTS, {
      deckName: "Recall NEET-PG Traps",
    });
    assert.ok(Buffer.isBuffer(apkg));
    assert.ok(apkg.length > 500);
    // ZIP local file header magic "PK\x03\x04"
    assert.equal(apkg.readUInt32LE(0), 0x04034b50);

    // Round-trip through parseApkgBuffer
    const parsed = await parseApkgBuffer(apkg);
    assert.equal(parsed.deckName, "Recall NEET-PG Traps");
    assert.equal(parsed.totalFound, 2);
    assert.equal(parsed.truncated, false);
    assert.equal(parsed.cards.length, 2);

    assert.match(parsed.cards[0].rawText, /Pheochromocytoma/);
    assert.match(
      parsed.cards[0].backText ?? "",
      /alpha-blocker before beta-blocker/i,
    );
    assert.deepEqual(parsed.cards[0].tags, [
      "recall",
      "subject::medicine",
      "status::open_trap",
    ]);

    assert.match(
      parsed.cards[1].rawText,
      /Preeclampsia vs Gestational Hypertension/,
    );
    assert.deepEqual(parsed.cards[1].tags, [
      "recall",
      "subject::obstetrics_gynaecology",
      "status::cleared",
    ]);
  });

  it("passes SQLite PRAGMA integrity_check on the embedded collection.anki2 database", async () => {
    const apkg = await buildApkgBuffer(SAMPLE_CONCEPTS);
    const sqliteBytes = await extractCollectionSqlite(apkg);

    const dir = await mkdtemp(join(tmpdir(), "recall-apkg-verify-"));
    const dbPath = join(dir, "collection.anki2");
    let db = null;
    try {
      await writeFile(dbPath, sqliteBytes);
      db = new DatabaseSync(dbPath, { readOnly: true });
      const check = db.prepare("PRAGMA integrity_check").get();
      assert.equal(check.integrity_check, "ok");
      const noteCount = db.prepare("SELECT COUNT(*) AS n FROM notes").get();
      const cardCount = db.prepare("SELECT COUNT(*) AS n FROM cards").get();
      assert.equal(noteCount.n, 2);
      assert.equal(cardCount.n, 2);
    } finally {
      db?.close();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("strips unsafe HTML/script tags when reading an .apkg deck", async () => {
    const apkg = await buildApkgBuffer([
      {
        title: "<img src=x onerror=alert(1)>Wenckebach<script>evil()</script>",
        subject: "Medicine",
        timesLogged: 1,
        sureCorrect: 0,
        clearedAt: null,
      },
    ]);
    const parsed = await parseApkgBuffer(apkg);
    assert.equal(parsed.cards.length, 1);
    assert.doesNotMatch(parsed.cards[0].rawText, /<script|<img|onerror|evil/i);
    assert.match(parsed.cards[0].rawText, /Wenckebach/);
  });

  it("detects zstd-only collection.anki21b archives and suggests TSV or legacy .apkg recovery", async () => {
    const zstdFake = Buffer.from([
      0x28, 0xb5, 0x2f, 0xfd, 0x00, 0x01, 0x02, 0x03,
    ]);
    const zstdApkg = await createZipBuffer([
      { name: "collection.anki21b", data: zstdFake },
      { name: "media", data: Buffer.from("{}") },
    ]);

    await assert.rejects(
      () => parseApkgBuffer(zstdApkg),
      (err) => {
        assert.ok(err instanceof ApkgError);
        assert.equal(err.code, "UNSUPPORTED_COMPRESSION");
        assert.match(err.recovery, /older Anki versions|\.tsv/i);
        return true;
      },
    );
  });

  it("rejects oversized .apkg archives and corrupt non-ZIP files with clear errors", async () => {
    const oversized = Buffer.alloc(MAX_APKG_BYTES + 1);
    await assert.rejects(
      () => parseApkgBuffer(oversized),
      (err) => err instanceof ApkgError && err.code === "FILE_TOO_LARGE",
    );

    const corrupt = Buffer.from("not a zip file at all", "utf8");
    await assert.rejects(
      () => parseApkgBuffer(corrupt),
      (err) => err instanceof ApkgError && err.code === "INVALID_ZIP",
    );
  });

  it("exports 500 concepts transactionally with valid SQLite integrity and bounded 60-card preview parsing", async () => {
    const concepts = Array.from({ length: 500 }, (_, i) => ({
      conceptId: `CONCEPT-${i + 1}`,
      title: `High-yield concept ${i + 1}`,
      subject: ["Medicine", "Surgery", "Pharmacology", "Pathology"][i % 4],
      timesLogged: (i % 5) + 1,
      sureCorrect: i % 3,
      clearedAt: i % 4 === 0 ? "2026-11-10T00:00:00Z" : null,
      rationale: `Key exam distinction and classic trap for concept ${i + 1}.`,
    }));

    const t0 = performance.now();
    const apkg = await buildApkgBuffer(concepts, {
      deckName: "Recall 500 Deck",
    });
    const exportMs = performance.now() - t0;

    // Autocommit writes take >10 seconds for 500 concepts; transactional writes complete in milliseconds.
    assert.ok(
      exportMs < 1000,
      `Expected 500-concept buildApkgBuffer to finish under 1000 ms (transactional), took ${exportMs.toFixed(1)} ms`,
    );

    const sqliteBytes = await extractCollectionSqlite(apkg);
    const dir = await mkdtemp(join(tmpdir(), "recall-apkg-verify-500-"));
    const dbPath = join(dir, "collection.anki2");
    let db = null;
    try {
      await writeFile(dbPath, sqliteBytes);
      db = new DatabaseSync(dbPath, { readOnly: true });
      const check = db.prepare("PRAGMA integrity_check").get();
      assert.equal(check.integrity_check, "ok");
      const noteCount = db.prepare("SELECT COUNT(*) AS n FROM notes").get();
      const cardCount = db.prepare("SELECT COUNT(*) AS n FROM cards").get();
      assert.equal(noteCount.n, 500);
      assert.equal(cardCount.n, 500);
    } finally {
      db?.close();
      await rm(dir, { recursive: true, force: true });
    }

    const parsed = await parseApkgBuffer(apkg, MAX_IMPORT_ROWS);
    assert.equal(parsed.deckName, "Recall 500 Deck");
    assert.equal(parsed.cards.length, MAX_IMPORT_ROWS);
    assert.equal(parsed.totalFound, 500);
    assert.equal(parsed.truncated, true);
    assert.equal(parsed.cards[0].rowIndex, 1);
    assert.equal(parsed.cards[MAX_IMPORT_ROWS - 1].rowIndex, MAX_IMPORT_ROWS);
    assert.match(parsed.cards[0].rawText, /High-yield concept 1/);
    assert.match(
      parsed.cards[MAX_IMPORT_ROWS - 1].rawText,
      new RegExp(`High-yield concept ${MAX_IMPORT_ROWS}`),
    );
  });

  it("counts only non-empty fronts past maxRows and detects zstd anki21b fallback stubs", async () => {
    const baseApkg = await buildApkgBuffer(SAMPLE_CONCEPTS, {
      deckName: "Mixed Deck",
    });
    const sqliteBytes = await extractCollectionSqlite(baseApkg);

    const dir = await mkdtemp(join(tmpdir(), "recall-apkg-mixed-"));
    const dbPath = join(dir, "collection.anki2");
    let db = null;
    try {
      await writeFile(dbPath, sqliteBytes);
      db = new DatabaseSync(dbPath);
      // Insert an image-only (empty text) note and a valid note after the 2 sample notes.
      db.prepare(
        `INSERT INTO notes (id, guid, mid, mod, usn, tags, flds, sfld, csum, flags, data)
         VALUES (9000001, 'guid-img', 1700000000002, 1700000000, -1, '', '<img src="a.png">\x1fBack', '', 0, 0, ''),
                (9000002, 'guid-txt', 1700000000002, 1700000000, -1, '', 'Plain text front\x1fBack', 'Plain text front', 0, 0, '')`,
      ).run();
      db.close();
      db = null;

      const { readFile } = await import("node:fs/promises");
      const modifiedSqlite = await readFile(dbPath);
      const mixedApkg = await createZipBuffer([
        { name: "collection.anki2", data: modifiedSqlite },
        { name: "media", data: Buffer.from("{}") },
      ]);

      const parsed = await parseApkgBuffer(mixedApkg, 1);
      assert.equal(parsed.cards.length, 1);
      assert.equal(parsed.totalFound, 3); // 2 sample + 1 plain text; image-only note excluded
      assert.equal(parsed.truncated, true);
    } finally {
      db?.close();
      await rm(dir, { recursive: true, force: true });
    }

    // Zstd fallback: both collection.anki21b and a collection.anki2 with Anki's update stub.
    const stubApkgBase = await buildApkgBuffer([
      {
        title: "Please update to the latest Anki version.",
        subject: "General",
        timesLogged: 1,
        sureCorrect: 0,
        clearedAt: null,
      },
    ]);
    const stubSqlite = await extractCollectionSqlite(stubApkgBase);
    const zstdFallbackApkg = await createZipBuffer([
      { name: "collection.anki2", data: stubSqlite },
      {
        name: "collection.anki21b",
        data: Buffer.from([0x28, 0xb5, 0x2f, 0xfd, 0x00]),
      },
      { name: "media", data: Buffer.from("{}") },
    ]);
    await assert.rejects(
      () => parseApkgBuffer(zstdFallbackApkg),
      (err) =>
        err instanceof ApkgError && err.code === "UNSUPPORTED_COMPRESSION",
    );
  });
});
