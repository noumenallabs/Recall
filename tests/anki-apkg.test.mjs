import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {access, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {monitorEventLoopDelay, performance} from 'node:perf_hooks';
import {DatabaseSync} from 'node:sqlite';
import {promisify} from 'node:util';
import {inflateRaw, zstdCompress} from 'node:zlib';

const inflateRawAsync = promisify(inflateRaw);
const zstdCompressAsync = promisify(zstdCompress);

const {ApkgError, buildApkgBuffer, createAnkiWorkerPool, createZipBuffer, parseApkgBuffer} = await import('../lib/anki-apkg.ts');
const {
  MAX_ANKI_IMPORT_ROWS,
  MAX_APKG_BYTES,
  MAX_IMPORT_ROWS,
  matchImportRows,
  stripHtmlAndMarkup,
  submitBatchEntries,
} = await import('../lib/bulk-import.ts');

const SAMPLE_CONCEPTS = [
  {
    conceptId: 'MED-pheochromocytoma',
    title: 'Pheochromocytoma',
    subject: 'Medicine',
    timesLogged: 3,
    sureCorrect: 1,
    clearedAt: null,
    rationale: 'Always give alpha-blocker before beta-blocker to avoid unopposed alpha vasoconstriction.',
  },
  {
    conceptId: 'OBG-preeclampsia',
    title: 'Preeclampsia vs Gestational Hypertension',
    subject: 'Obstetrics & Gynaecology',
    timesLogged: 2,
    sureCorrect: 2,
    clearedAt: '2026-11-10T00:00:00Z',
    rationale: 'Proteinuria or end-organ dysfunction after 20 weeks.',
  },
];

async function extractCollectionSqlite(apkg) {
  const method = apkg.readUInt16LE(8);
  const compSize = apkg.readUInt32LE(18);
  const nameLen = apkg.readUInt16LE(26);
  const extraLen = apkg.readUInt16LE(28);
  const name = apkg.subarray(30, 30 + nameLen).toString('utf8');
  assert.equal(name, 'collection.anki2');
  const raw = apkg.subarray(30 + nameLen + extraLen, 30 + nameLen + extraLen + compSize);
  return method === 8 ? await inflateRawAsync(raw) : raw;
}

function createMethod93Zip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const method = entry.method ?? 93;
    const payload = entry.compressedData;
    const uncompressedSize = entry.uncompressedSize ?? payload.length;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0x5421, 12);
    localHeader.writeUInt32LE(0, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(uncompressedSize, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(0, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(uncompressedSize, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt32LE(offset, 42);
    centralParts.push(centralHeader, nameBuf);

    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralSize = centralParts.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

describe('Anki .apkg writer & reader', () => {
  it('builds a valid .apkg with SQLite integrity_check=ok, structured prompts, and hierarchical tags, and round-trips via parseApkgBuffer', async () => {
    const apkg = await buildApkgBuffer(SAMPLE_CONCEPTS, {deckName: 'Recall NEET-PG Traps'});
    assert.ok(Buffer.isBuffer(apkg));
    assert.ok(apkg.length > 500);
    // ZIP local file header magic "PK\x03\x04"
    assert.equal(apkg.readUInt32LE(0), 0x04034b50);

    // Round-trip through parseApkgBuffer
    const parsed = await parseApkgBuffer(apkg);
    assert.equal(parsed.deckName, 'Recall NEET-PG Traps');
    assert.equal(parsed.totalFound, 2);
    assert.equal(parsed.truncated, false);
    assert.equal(parsed.cards.length, 2);

    assert.match(parsed.cards[0].rawText, /Pheochromocytoma/);
    assert.match(parsed.cards[0].backText ?? '', /alpha-blocker before beta-blocker/i);
    assert.deepEqual(parsed.cards[0].tags, ['recall', 'subject::medicine', 'status::open_trap']);

    assert.match(parsed.cards[1].rawText, /Preeclampsia vs Gestational Hypertension/);
    assert.deepEqual(parsed.cards[1].tags, [
      'recall',
      'subject::obstetrics_gynaecology',
      'status::cleared',
    ]);
  });

  it('formats QBank question cards with personal notes, source/bookmark tags, and deterministic GUIDs across re-exports', async () => {
    const unifiedCards = [
      {
        kind: 'concept',
        conceptId: 'MED-pheochromocytoma',
        title: 'Pheochromocytoma',
        subject: 'Medicine',
        timesLogged: 2,
        sureCorrect: 1,
        clearedAt: null,
        rationale: 'Alpha-block before beta-block.',
        sources: ['traps'],
        bookmarkTags: [],
      },
      {
        kind: 'question',
        itemId: '11111111-2222-3333-4444-555555555555',
        conceptId: 'PHA-digoxin',
        title: 'Digoxin toxicity',
        subject: 'Pharmacology',
        stem: '68-year-old woman on digoxin and furosemide presents with xanthopsia.',
        correctAnswer: 'Hypokalemia',
        explanation: 'Low K+ increases digoxin binding to Na+/K+-ATPase.',
        personalNote: 'Check K+ and Mg2+ on loop diuretics.',
        sources: ['confident_miss', 'wrong', 'saved', 'noted'],
        bookmarkTags: ['High-yield', 'Exam Eve'],
      },
    ];

    const apkg1 = await buildApkgBuffer(unifiedCards, {deckName: 'Recall Traps', nowMs: 1700000001000});
    const apkg2 = await buildApkgBuffer([...unifiedCards].reverse(), {deckName: 'Recall Traps', nowMs: 1700000099000});

    const parsed = await parseApkgBuffer(apkg1);
    assert.equal(parsed.cards.length, 2);
    assert.deepEqual(parsed.cards[0].tags, [
      'recall',
      'subject::medicine',
      'status::open_trap',
      'source::traps',
    ]);
    assert.match(parsed.cards[1].rawText, /Digoxin toxicity/);
    assert.match(parsed.cards[1].rawText, /xanthopsia/i);
    assert.match(parsed.cards[1].backText ?? '', /Hypokalemia/);
    assert.match(parsed.cards[1].backText ?? '', /Na\+\/K\+-ATPase/);
    assert.match(parsed.cards[1].backText ?? '', /Check K\+ and Mg2\+/);
    assert.deepEqual(parsed.cards[1].tags, [
      'recall',
      'subject::pharmacology',
      'source::confident_miss',
      'source::wrong',
      'source::saved',
      'source::noted',
      'bookmark::high-yield',
      'bookmark::exam_eve',
    ]);

    // Verify deterministic GUIDs across re-exports regardless of timestamp or card order
    const readGuids = async (apkg) => {
      const sqliteBytes = await extractCollectionSqlite(apkg);
      const dir = await mkdtemp(join(tmpdir(), 'recall-apkg-guid-'));
      const dbPath = join(dir, 'collection.anki2');
      let db = null;
      try {
        await writeFile(dbPath, sqliteBytes);
        db = new DatabaseSync(dbPath, {readOnly: true});
        return db.prepare('SELECT sfld, guid FROM notes').all();
      } finally {
        db?.close();
        await rm(dir, {recursive: true, force: true});
      }
    };
    const rows1 = await readGuids(apkg1);
    const rows2 = await readGuids(apkg2);
    const map1 = Object.fromEntries(rows1.map((r) => [r.sfld, r.guid]));
    const map2 = Object.fromEntries(rows2.map((r) => [r.sfld, r.guid]));
    assert.deepEqual(map1, map2);
  });

  it('passes SQLite PRAGMA integrity_check on the embedded collection.anki2 database', async () => {
    const apkg = await buildApkgBuffer(SAMPLE_CONCEPTS);
    const sqliteBytes = await extractCollectionSqlite(apkg);

    const dir = await mkdtemp(join(tmpdir(), 'recall-apkg-verify-'));
    const dbPath = join(dir, 'collection.anki2');
    let db = null;
    try {
      await writeFile(dbPath, sqliteBytes);
      db = new DatabaseSync(dbPath, {readOnly: true});
      const check = db.prepare('PRAGMA integrity_check').get();
      assert.equal(check.integrity_check, 'ok');
      const noteCount = db.prepare('SELECT COUNT(*) AS n FROM notes').get();
      const cardCount = db.prepare('SELECT COUNT(*) AS n FROM cards').get();
      assert.equal(noteCount.n, 2);
      assert.equal(cardCount.n, 2);
    } finally {
      db?.close();
      await rm(dir, {recursive: true, force: true});
    }
  });

  it('strips unsafe HTML/script tags when reading an .apkg deck', async () => {
    const apkg = await buildApkgBuffer([
      {
        title: '<img src=x onerror=alert(1)>Wenckebach<script>evil()</script>',
        subject: 'Medicine',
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

  it('parses zstd-only collection.anki21b archives natively using node:zlib', async () => {
    const baseApkg = await buildApkgBuffer(SAMPLE_CONCEPTS, {deckName: 'Modern Zstd Deck'});
    const sqliteBytes = await extractCollectionSqlite(baseApkg);
    const zstdBytes = await zstdCompressAsync(sqliteBytes);
    const zstdApkg = await createZipBuffer([
      {name: 'collection.anki21b', data: zstdBytes},
      {name: 'media', data: Buffer.from('{}')},
    ]);

    const parsed = await parseApkgBuffer(zstdApkg);
    assert.equal(parsed.deckName, 'Modern Zstd Deck');
    assert.equal(parsed.totalFound, 2);
    assert.equal(parsed.truncated, false);
    assert.equal(parsed.cards.length, 2);
    assert.match(parsed.cards[0].rawText, /Pheochromocytoma/);
    assert.match(parsed.cards[1].rawText, /Preeclampsia vs Gestational Hypertension/);
  });

  it('prefers zstd collection.anki21b over collection.anki2 update stubs and rejects stub-only archives', async () => {
    const realApkg = await buildApkgBuffer(SAMPLE_CONCEPTS, {deckName: 'Real Anki21b Deck'});
    const realSqlite = await extractCollectionSqlite(realApkg);
    const zstdReal = await zstdCompressAsync(realSqlite);

    const stubApkgBase = await buildApkgBuffer([
      {
        title: 'Please update to the latest Anki version.',
        subject: 'General',
        timesLogged: 1,
        sureCorrect: 0,
        clearedAt: null,
      },
    ]);
    const stubSqlite = await extractCollectionSqlite(stubApkgBase);

    const modernApkg = await createZipBuffer([
      {name: 'collection.anki2', data: stubSqlite},
      {name: 'collection.anki21b', data: zstdReal},
      {name: 'media', data: Buffer.from('{}')},
    ]);
    const parsed = await parseApkgBuffer(modernApkg);
    assert.equal(parsed.deckName, 'Real Anki21b Deck');
    assert.equal(parsed.totalFound, 2);
    assert.match(parsed.cards[0].rawText, /Pheochromocytoma/);

    // Archive containing only the update stub without collection.anki21b must be rejected.
    const stubOnlyApkg = await createZipBuffer([
      {name: 'collection.anki2', data: stubSqlite},
      {name: 'media', data: Buffer.from('{}')},
    ]);
    await assert.rejects(
      () => parseApkgBuffer(stubOnlyApkg),
      (err) => err instanceof ApkgError && err.code === 'INVALID_DATABASE',
    );
  });

  it('decompresses ZIP method 93 (zstd) entries inside .apkg archives', async () => {
    const baseApkg = await buildApkgBuffer(SAMPLE_CONCEPTS, {deckName: 'ZIP Method 93 Deck'});
    const sqliteBytes = await extractCollectionSqlite(baseApkg);
    const zstdSqlite = await zstdCompressAsync(sqliteBytes);
    const method93Apkg = createMethod93Zip([
      {
        name: 'collection.anki21b',
        method: 93,
        compressedData: zstdSqlite,
        uncompressedSize: sqliteBytes.length,
      },
      {
        name: 'media',
        method: 0,
        compressedData: Buffer.from('{}'),
        uncompressedSize: 2,
      },
    ]);

    const parsed = await parseApkgBuffer(method93Apkg);
    assert.equal(parsed.deckName, 'ZIP Method 93 Deck');
    assert.equal(parsed.totalFound, 2);
    assert.match(parsed.cards[0].rawText, /Pheochromocytoma/);
  });

  it('reads Anki v18 decks table names with hierarchy separators and falls back to col.decks when empty', async () => {
    const v18Apkg = await buildCustomSqliteApkg((db) => {
      db.exec(`
        CREATE TABLE decks (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
        INSERT INTO decks (id, name) VALUES (1, 'Default'), (2, 'NEET-PG\x1fMedicine\x1fCardiology');
        CREATE TABLE notes (id INTEGER PRIMARY KEY, flds TEXT NOT NULL, sfld TEXT NOT NULL, tags TEXT NOT NULL);
        INSERT INTO notes VALUES (1, 'Beck triad\x1fCardiac tamponade', 'Beck triad', 'cardio');
      `);
    });
    const v18Sqlite = await extractCollectionSqlite(v18Apkg);
    const v18ZstdApkg = await createZipBuffer([
      {name: 'collection.anki21b', data: await zstdCompressAsync(v18Sqlite)},
      {name: 'media', data: Buffer.from('{}')},
    ]);
    const parsedV18 = await parseApkgBuffer(v18ZstdApkg);
    assert.equal(parsedV18.deckName, 'NEET-PG::Medicine::Cardiology');
    assert.equal(parsedV18.cards.length, 1);
    assert.equal(parsedV18.cards[0].rawText, 'Beck triad');

    // When the v18 decks table has only Default, fall back to col.decks JSON.
    const fallbackApkg = await buildCustomSqliteApkg((db) => {
      db.exec(`
        CREATE TABLE decks (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
        INSERT INTO decks (id, name) VALUES (1, 'Default');
        CREATE TABLE col (id INTEGER PRIMARY KEY, decks TEXT NOT NULL);
        INSERT INTO col (id, decks) VALUES (1, '{"1":{"name":"Default"},"2":{"name":"Fallback Col Deck"}}');
        CREATE TABLE notes (id INTEGER PRIMARY KEY, flds TEXT NOT NULL, sfld TEXT NOT NULL, tags TEXT NOT NULL);
        INSERT INTO notes VALUES (1, 'Kussmaul sign\x1fConstrictive pericarditis', 'Kussmaul sign', '');
      `);
    });
    const parsedFallback = await parseApkgBuffer(fallbackApkg);
    assert.equal(parsedFallback.deckName, 'Fallback Col Deck');
  });

  it('rejects corrupt zstd streams with INVALID_DATABASE and oversized zstd payloads with FILE_TOO_LARGE', async () => {
    const baseApkg = await buildApkgBuffer(SAMPLE_CONCEPTS);
    const sqliteBytes = await extractCollectionSqlite(baseApkg);
    const validZstd = await zstdCompressAsync(sqliteBytes);
    const corruptZstd = Buffer.from(validZstd);
    corruptZstd[6] ^= 0xff;
    corruptZstd[corruptZstd.length - 1] ^= 0xff;
    corruptZstd[corruptZstd.length - 2] ^= 0xff;

    const corruptApkg = await createZipBuffer([
      {name: 'collection.anki21b', data: corruptZstd},
      {name: 'media', data: Buffer.from('{}')},
    ]);
    await assert.rejects(
      () => parseApkgBuffer(corruptApkg),
      (err) => err instanceof ApkgError && err.code === 'INVALID_DATABASE',
    );

    // 31 MB of zeros compresses to a few KB with zstd, exercising the 30 MB maxOutputLength zip-bomb guard.
    const bombRaw = Buffer.alloc(31 * 1024 * 1024, 0);
    const bombZstd = await zstdCompressAsync(bombRaw);
    assert.ok(bombZstd.length < MAX_APKG_BYTES);

    const rawBombApkg = await createZipBuffer([
      {name: 'collection.anki21b', data: bombZstd},
      {name: 'media', data: Buffer.from('{}')},
    ]);
    await assert.rejects(
      () => parseApkgBuffer(rawBombApkg),
      (err) => err instanceof ApkgError && err.code === 'FILE_TOO_LARGE',
    );

    // Forged small uncompressedSize in a ZIP method 93 header must still trip maxOutputLength -> FILE_TOO_LARGE.
    const method93BombApkg = createMethod93Zip([
      {
        name: 'collection.anki21b',
        method: 93,
        compressedData: bombZstd,
        uncompressedSize: 1024,
      },
    ]);
    await assert.rejects(
      () => parseApkgBuffer(method93BombApkg),
      (err) => err instanceof ApkgError && err.code === 'FILE_TOO_LARGE',
    );
  });

  it('rejects oversized .apkg archives and corrupt non-ZIP files with clear errors', async () => {
    const oversized = Buffer.alloc(MAX_APKG_BYTES + 1);
    await assert.rejects(
      () => parseApkgBuffer(oversized),
      (err) => err instanceof ApkgError && err.code === 'FILE_TOO_LARGE',
    );

    const corrupt = Buffer.from('not a zip file at all', 'utf8');
    await assert.rejects(
      () => parseApkgBuffer(corrupt),
      (err) => err instanceof ApkgError && err.code === 'INVALID_ZIP',
    );
  });

  it('exports 500 concepts transactionally with valid SQLite integrity and bounded 60-card preview parsing', async () => {
    const concepts = Array.from({length: 500}, (_, i) => ({
      conceptId: `CONCEPT-${i + 1}`,
      title: `High-yield concept ${i + 1}`,
      subject: ['Medicine', 'Surgery', 'Pharmacology', 'Pathology'][i % 4],
      timesLogged: (i % 5) + 1,
      sureCorrect: i % 3,
      clearedAt: i % 4 === 0 ? '2026-11-10T00:00:00Z' : null,
      rationale: `Key exam distinction and classic trap for concept ${i + 1}.`,
    }));

    const t0 = performance.now();
    const apkg = await buildApkgBuffer(concepts, {deckName: 'Recall 500 Deck'});
    const exportMs = performance.now() - t0;

    if (process.env.RECALL_BENCH === '1') {
      // Autocommit writes take >10 seconds for 500 concepts; transactional writes complete in milliseconds.
      assert.ok(
        exportMs < 1000,
        `Expected 500-concept buildApkgBuffer to finish under 1000 ms (transactional), took ${exportMs.toFixed(1)} ms`,
      );
    }

    const sqliteBytes = await extractCollectionSqlite(apkg);
    const dir = await mkdtemp(join(tmpdir(), 'recall-apkg-verify-500-'));
    const dbPath = join(dir, 'collection.anki2');
    let db = null;
    try {
      await writeFile(dbPath, sqliteBytes);
      db = new DatabaseSync(dbPath, {readOnly: true});
      const check = db.prepare('PRAGMA integrity_check').get();
      assert.equal(check.integrity_check, 'ok');
      const noteCount = db.prepare('SELECT COUNT(*) AS n FROM notes').get();
      const cardCount = db.prepare('SELECT COUNT(*) AS n FROM cards').get();
      assert.equal(noteCount.n, 500);
      assert.equal(cardCount.n, 500);
    } finally {
      db?.close();
      await rm(dir, {recursive: true, force: true});
    }

    const parsed = await parseApkgBuffer(apkg, MAX_IMPORT_ROWS);
    assert.equal(parsed.deckName, 'Recall 500 Deck');
    assert.equal(parsed.cards.length, MAX_IMPORT_ROWS);
    assert.equal(parsed.totalFound, 500);
    assert.equal(parsed.truncated, true);
    assert.equal(parsed.cards[0].rowIndex, 1);
    assert.equal(parsed.cards[MAX_IMPORT_ROWS - 1].rowIndex, MAX_IMPORT_ROWS);
    assert.match(parsed.cards[0].rawText, /High-yield concept 1/);
    assert.match(parsed.cards[MAX_IMPORT_ROWS - 1].rawText, new RegExp(`High-yield concept ${MAX_IMPORT_ROWS}`));
  });

  it('counts only non-empty fronts past maxRows', async () => {
    const baseApkg = await buildApkgBuffer(SAMPLE_CONCEPTS, {deckName: 'Mixed Deck'});
    const sqliteBytes = await extractCollectionSqlite(baseApkg);

    const dir = await mkdtemp(join(tmpdir(), 'recall-apkg-mixed-'));
    const dbPath = join(dir, 'collection.anki2');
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

      const {readFile} = await import('node:fs/promises');
      const modifiedSqlite = await readFile(dbPath);
      const mixedApkg = await createZipBuffer([
        {name: 'collection.anki2', data: modifiedSqlite},
        {name: 'media', data: Buffer.from('{}')},
      ]);

      const parsed = await parseApkgBuffer(mixedApkg, 1);
      assert.equal(parsed.cards.length, 1);
      assert.equal(parsed.totalFound, 3); // 2 sample + 1 plain text; image-only note excluded
      assert.equal(parsed.truncated, true);
    } finally {
      db?.close();
      await rm(dir, {recursive: true, force: true});
    }
  });

  it('keeps main-thread event loop responsive (<30ms delay) during 5,000-concept export and parse without detaching caller buffers', async () => {
    // Warm up the worker pool before measuring steady-state event-loop delay.
    await buildApkgBuffer(SAMPLE_CONCEPTS, {deckName: 'Warmup'});

    const concepts = Array.from({length: 5000}, (_, i) => ({
      conceptId: `BENCH-${i + 1}`,
      title: `High-yield clinical trap ${i + 1}`,
      subject: ['Medicine', 'Surgery', 'Pharmacology', 'Pathology'][i % 4],
      timesLogged: (i % 5) + 1,
      sureCorrect: i % 3,
      clearedAt: i % 4 === 0 ? '2026-11-10T00:00:00Z' : null,
      rationale: `Classic presentation and exam distinction for trap ${i + 1}.`,
    }));

    const histogram = monitorEventLoopDelay({resolution: 1});
    histogram.enable();
    try {
      const apkg = await buildApkgBuffer(concepts, {deckName: 'Recall 5000 Deck'});
      assert.ok(Buffer.isBuffer(apkg));
      assert.ok(apkg.length > 100_000);

      // Parse twice with the same Buffer to verify ArrayBuffer transfer does not detach the caller's Buffer.
      const [parsedA, parsedB] = await Promise.all([
        parseApkgBuffer(apkg, MAX_IMPORT_ROWS),
        parseApkgBuffer(apkg, MAX_IMPORT_ROWS),
      ]);
      assert.equal(apkg.readUInt32LE(0), 0x04034b50);
      assert.equal(parsedA.deckName, 'Recall 5000 Deck');
      assert.ok(parsedA.totalFound > MAX_IMPORT_ROWS && parsedA.totalFound <= 1001);
      assert.equal(parsedA.cards.length, MAX_IMPORT_ROWS);
      assert.equal(parsedA.truncated, true);
      assert.ok(parsedB.totalFound > MAX_IMPORT_ROWS && parsedB.totalFound <= 1001);
      assert.equal(parsedB.cards.length, MAX_IMPORT_ROWS);
    } finally {
      histogram.disable();
    }

    const maxDelayMs = histogram.max / 1e6;
    assert.ok(
      maxDelayMs < 30,
      `Expected peak main-thread event-loop delay < 30ms during 5,000-concept build & parse, got ${maxDelayMs.toFixed(2)}ms`,
    );
  });

  it('bounds active workers, queues overflow jobs in FIFO order, and shuts down idle workers', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'recall-apkg-pool-test-'));
    const scriptPath = join(dir, 'fifo-worker.mjs');
    await writeFile(
      scriptPath,
      `import {parentPort} from 'node:worker_threads';
       parentPort.on('message', async (msg) => {
         await new Promise((r) => setTimeout(r, msg.delayMs));
         parentPort.postMessage({type: 'result', id: msg.id, ok: true, data: {seq: msg.seq}});
       });\n`,
      'utf8',
    );

    const pool = createAnkiWorkerPool({maxWorkers: 1, idleTimeoutMs: 40, workerScriptPath: scriptPath});
    try {
      const completionOrder = [];
      const jobs = [1, 2, 3, 4].map((seq) =>
        pool.run({seq, delayMs: 15}).then((res) => {
          completionOrder.push(res.seq);
          return res;
        }),
      );

      // With maxWorkers=1, 1 worker is busy and 3 jobs are queued.
      const midStats = pool.stats();
      assert.equal(midStats.activeWorkers, 1);
      assert.equal(midStats.busyWorkers, 1);
      assert.equal(midStats.queuedJobs, 3);

      await Promise.all(jobs);
      assert.deepEqual(completionOrder, [1, 2, 3, 4]);

      // Idle worker shuts down automatically after idleTimeoutMs.
      await new Promise((r) => setTimeout(r, 120));
      assert.equal(pool.stats().activeWorkers, 0);
    } finally {
      await pool.shutdown();
      await rm(dir, {recursive: true, force: true});
    }
  });

  it('recovers from unexpected worker crashes by rejecting only the in-flight job, cleaning temp dirs, and running queued jobs', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'recall-apkg-crash-test-'));
    const scriptPath = join(dir, 'crash-worker.mjs');
    const leakedTempMarker = join(dir, 'worker-work-dir');
    await writeFile(
      scriptPath,
      `import {mkdir, writeFile} from 'node:fs/promises';
       import {join} from 'node:path';
       import {parentPort} from 'node:worker_threads';
       parentPort.on('message', async (msg) => {
         if (msg.op === 'crash') {
           await mkdir(msg.workDir, {recursive: true});
           await writeFile(join(msg.workDir, 'partial.sqlite'), 'partial');
           parentPort.postMessage({type: 'workDir', id: msg.id, workDir: msg.workDir});
           setTimeout(() => process.exit(1), 15);
           return;
         }
         parentPort.postMessage({type: 'result', id: msg.id, ok: true, data: {recovered: msg.label}});
       });\n`,
      'utf8',
    );

    const pool = createAnkiWorkerPool({maxWorkers: 1, idleTimeoutMs: 500, workerScriptPath: scriptPath});
    try {
      const crashingJob = pool.run({op: 'crash', workDir: leakedTempMarker});
      const queuedJob = pool.run({op: 'ok', label: 'queued-after-crash'});

      await assert.rejects(() => crashingJob, /exited unexpectedly/i);

      // Temp directory reported by the crashed worker must be cleaned up.
      await assert.rejects(() => access(leakedTempMarker), {code: 'ENOENT'});

      // Queued job must still succeed on a freshly spawned replacement worker.
      const res = await queuedJob;
      assert.deepEqual(res, {recovered: 'queued-after-crash'});
    } finally {
      await pool.shutdown();
      await rm(dir, {recursive: true, force: true});
    }
  });

  async function buildCustomSqliteApkg(setupSql) {
    const dir = await mkdtemp(join(tmpdir(), 'recall-apkg-custom-'));
    const dbPath = join(dir, 'collection.anki2');
    let db = null;
    try {
      db = new DatabaseSync(dbPath);
      db.exec('PRAGMA synchronous = OFF; PRAGMA journal_mode = MEMORY;');
      setupSql(db);
      db.close();
      db = null;
      const {readFile} = await import('node:fs/promises');
      const sqliteBytes = await readFile(dbPath);
      return await createZipBuffer([
        {name: 'collection.anki2', data: sqliteBytes},
        {name: 'media', data: Buffer.from('{}')},
      ]);
    } finally {
      db?.close();
      await rm(dir, {recursive: true, force: true});
    }
  }

  it('rejects .apkg databases where notes, cards, or col is a SQLite VIEW or where triggers exist', async () => {
    const notesViewApkg = await buildCustomSqliteApkg((db) => {
      db.exec(`
        CREATE TABLE raw_items (id INTEGER PRIMARY KEY, flds TEXT NOT NULL, sfld TEXT NOT NULL, tags TEXT NOT NULL);
        CREATE VIEW notes AS SELECT id, flds, sfld, tags FROM raw_items;
      `);
      const ins = db.prepare('INSERT INTO raw_items (id, flds, sfld, tags) VALUES (?, ?, ?, ?)');
      for (let i = 1; i <= 75; i++) {
        ins.run(i, `inert-view-marker-${i}\x1fBack ${i}`, `inert-view-marker-${i}`, '');
      }
    });

    for (const options of [{}, {isolate: true, timeoutMs: 4000}]) {
      await assert.rejects(
        () => parseApkgBuffer(notesViewApkg, MAX_IMPORT_ROWS, options),
        (err) => err instanceof ApkgError && err.code === 'INVALID_DATABASE',
      );
    }

    const cardsViewApkg = await buildCustomSqliteApkg((db) => {
      db.exec(`
        CREATE TABLE notes (id INTEGER PRIMARY KEY, flds TEXT NOT NULL, sfld TEXT NOT NULL, tags TEXT NOT NULL);
        INSERT INTO notes VALUES (1, 'Front 1\x1fBack 1', 'Front 1', '');
        CREATE TABLE raw_cards (id INTEGER PRIMARY KEY, nid INTEGER, due INTEGER, ivl INTEGER, reps INTEGER, lapses INTEGER);
        CREATE VIEW cards AS SELECT * FROM raw_cards;
      `);
    });
    await assert.rejects(
      () => parseApkgBuffer(cardsViewApkg),
      (err) => err instanceof ApkgError && err.code === 'INVALID_DATABASE',
    );

    const colViewApkg = await buildCustomSqliteApkg((db) => {
      db.exec(`
        CREATE TABLE notes (id INTEGER PRIMARY KEY, flds TEXT NOT NULL, sfld TEXT NOT NULL, tags TEXT NOT NULL);
        INSERT INTO notes VALUES (1, 'Front 1\x1fBack 1', 'Front 1', '');
        CREATE VIEW col AS SELECT '{"1":{"name":"Spoof"}}' AS decks;
      `);
    });
    await assert.rejects(
      () => parseApkgBuffer(colViewApkg),
      (err) => err instanceof ApkgError && err.code === 'INVALID_DATABASE',
    );

    const decksViewApkg = await buildCustomSqliteApkg((db) => {
      db.exec(`
        CREATE TABLE notes (id INTEGER PRIMARY KEY, flds TEXT NOT NULL, sfld TEXT NOT NULL, tags TEXT NOT NULL);
        INSERT INTO notes VALUES (1, 'Front 1\x1fBack 1', 'Front 1', '');
        CREATE VIEW decks AS SELECT 'Spoof Deck' AS name;
      `);
    });
    await assert.rejects(
      () => parseApkgBuffer(decksViewApkg),
      (err) => err instanceof ApkgError && err.code === 'INVALID_DATABASE',
    );

    const triggerApkg = await buildCustomSqliteApkg((db) => {
      db.exec(`
        CREATE TABLE notes (id INTEGER PRIMARY KEY, flds TEXT NOT NULL, sfld TEXT NOT NULL, tags TEXT NOT NULL);
        INSERT INTO notes VALUES (1, 'Front 1\x1fBack 1', 'Front 1', '');
        CREATE TRIGGER notes_noop AFTER INSERT ON notes BEGIN SELECT 1; END;
      `);
    });
    await assert.rejects(
      () => parseApkgBuffer(triggerApkg),
      (err) => err instanceof ApkgError && err.code === 'INVALID_DATABASE',
    );
  });

  it('bounds large notes tables and unindexed cards tables in SQL without materializing all rows', async () => {
    const largeApkg = await buildCustomSqliteApkg((db) => {
      db.exec('BEGIN;');
      db.exec(`
        CREATE TABLE notes (id INTEGER PRIMARY KEY, flds TEXT NOT NULL, sfld TEXT NOT NULL, tags TEXT NOT NULL);
        CREATE TABLE cards (id INTEGER PRIMARY KEY, nid INTEGER NOT NULL, due INTEGER, ivl INTEGER, reps INTEGER, lapses INTEGER);
      `);
      const insNote = db.prepare('INSERT INTO notes (id, flds, sfld, tags) VALUES (?, ?, ?, ?)');
      const insCard = db.prepare('INSERT INTO cards (id, nid, due, ivl, reps, lapses) VALUES (?, ?, ?, ?, ?, ?)');
      for (let i = 1; i <= 5000; i++) {
        insNote.run(i, `Bounded concept ${i}\x1fRationale ${i}`, `Bounded concept ${i}`, 'recall');
        insCard.run(i, i, i, 7, 2, 0);
      }
      db.exec('COMMIT;');
    });

    const t0 = performance.now();
    const parsed = await parseApkgBuffer(largeApkg, MAX_IMPORT_ROWS);
    const elapsedMs = performance.now() - t0;

    assert.equal(parsed.cards.length, MAX_IMPORT_ROWS);
    assert.equal(parsed.truncated, true);
    // Bounded SQL scan must not materialize all 5,000 rows in JS.
    assert.ok(parsed.totalFound > MAX_IMPORT_ROWS && parsed.totalFound <= 1001);
    assert.ok(elapsedMs < 1000, `Expected bounded parse to finish quickly, took ${elapsedMs.toFixed(1)} ms`);
    assert.equal(parsed.cards[0].rawText, 'Bounded concept 1');
    assert.equal(parsed.cards[0].reviewMeta?.intervalDays, 7);
  });

  it('supports minimal decks without col or cards tables and skips leading empty-front notes within lookahead', async () => {
    const minimalApkg = await buildCustomSqliteApkg((db) => {
      db.exec('BEGIN;');
      db.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY, flds TEXT NOT NULL, sfld TEXT NOT NULL, tags TEXT NOT NULL);');
      const ins = db.prepare('INSERT INTO notes (id, flds, sfld, tags) VALUES (?, ?, ?, ?)');
      for (let i = 1; i <= 120; i++) {
        ins.run(i, `<img src="img-${i}.png">\x1fBack ${i}`, '', '');
      }
      for (let i = 121; i <= 130; i++) {
        ins.run(i, `Text card ${i - 120}\x1fBack ${i}`, `Text card ${i - 120}`, 'minimal');
      }
      db.exec('COMMIT;');
    });

    const parsed = await parseApkgBuffer(minimalApkg, MAX_IMPORT_ROWS, {isolate: true, timeoutMs: 4000});
    assert.equal(parsed.deckName, 'Anki import');
    assert.equal(parsed.cards.length, 10);
    assert.equal(parsed.totalFound, 10);
    assert.equal(parsed.truncated, false);
    assert.equal(parsed.cards[0].rawText, 'Text card 1');
    assert.equal(parsed.cards[0].reviewMeta?.due, null);
  });

  it('rejects overflow jobs with ApkgError(QUEUE_FULL) when maxQueueSize is reached', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'recall-apkg-qsize-test-'));
    const scriptPath = join(dir, 'slow-worker.mjs');
    await writeFile(
      scriptPath,
      `import {parentPort} from 'node:worker_threads';
       parentPort.on('message', async (msg) => {
         await new Promise((r) => setTimeout(r, msg.delayMs));
         parentPort.postMessage({type: 'result', id: msg.id, ok: true, data: {seq: msg.seq}});
       });\n`,
      'utf8',
    );

    const pool = createAnkiWorkerPool({
      maxWorkers: 1,
      maxQueueSize: 2,
      idleTimeoutMs: 500,
      workerScriptPath: scriptPath,
    });
    try {
      const running = pool.run({seq: 1, delayMs: 80});
      const queued1 = pool.run({seq: 2, delayMs: 10});
      const queued2 = pool.run({seq: 3, delayMs: 10});

      assert.equal(pool.stats().busyWorkers, 1);
      assert.equal(pool.stats().queuedJobs, 2);

      // 4th job exceeds maxQueueSize=2 and must reject immediately with QUEUE_FULL.
      await assert.rejects(
        () => pool.run({seq: 4, delayMs: 10}),
        (err) => err instanceof ApkgError && err.code === 'QUEUE_FULL',
      );

      // Accepted jobs still complete in FIFO order.
      const results = await Promise.all([running, queued1, queued2]);
      assert.deepEqual(
        results.map((r) => r.seq),
        [1, 2, 3],
      );
      assert.equal(pool.stats().queuedJobs, 0);
    } finally {
      await pool.shutdown();
      await rm(dir, {recursive: true, force: true});
    }
  });

  it('rejects overflow jobs with ApkgError(QUEUE_FULL) when maxQueuedBytes is exceeded', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'recall-apkg-qbytes-test-'));
    const scriptPath = join(dir, 'bytes-worker.mjs');
    await writeFile(
      scriptPath,
      `import {parentPort} from 'node:worker_threads';
       parentPort.on('message', async (msg) => {
         await new Promise((r) => setTimeout(r, msg.delayMs));
         parentPort.postMessage({type: 'result', id: msg.id, ok: true, data: {bytes: msg.buf?.byteLength ?? 0}});
       });\n`,
      'utf8',
    );

    const pool = createAnkiWorkerPool({
      maxWorkers: 1,
      maxQueueSize: 10,
      maxQueuedBytes: 1024,
      idleTimeoutMs: 500,
      workerScriptPath: scriptPath,
    });
    try {
      const activeBuf = new Uint8Array(2048).buffer;
      const running = pool.run({delayMs: 80, buf: activeBuf}, [activeBuf]);
      // Active worker job is dispatched immediately and not counted in queuedBytes.
      assert.equal(pool.stats().queuedBytes, 0);

      const qBuf1 = new Uint8Array(600).buffer;
      const queued1 = pool.run({delayMs: 10, buf: qBuf1}, [qBuf1]);
      assert.equal(pool.stats().queuedBytes, 600);

      // Next 600-byte job would push queuedBytes to 1200 > 1024 -> rejected with QUEUE_FULL.
      const qBufOverflow = new Uint8Array(600).buffer;
      await assert.rejects(
        () => pool.run({delayMs: 10, buf: qBufOverflow}, [qBufOverflow]),
        (err) => err instanceof ApkgError && err.code === 'QUEUE_FULL',
      );
      // Rejected job must not have mutated queuedBytes or detached its ArrayBuffer.
      assert.equal(pool.stats().queuedBytes, 600);
      assert.equal(qBufOverflow.byteLength, 600);

      // A 400-byte job still fits (600 + 400 <= 1024).
      const qBuf2 = new Uint8Array(400).buffer;
      const queued2 = pool.run({delayMs: 10, buf: qBuf2}, [qBuf2]);
      assert.equal(pool.stats().queuedBytes, 1000);

      const results = await Promise.all([running, queued1, queued2]);
      assert.deepEqual(
        results.map((r) => r.bytes),
        [2048, 600, 400],
      );
      assert.equal(pool.stats().queuedBytes, 0);
    } finally {
      await pool.shutdown();
      await rm(dir, {recursive: true, force: true});
    }
  });

  it('enforces deadlines from enqueue time and removes expired jobs before they reach a worker', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'recall-apkg-qtimeout-test-'));
    const scriptPath = join(dir, 'timeout-worker.mjs');
    await writeFile(
      scriptPath,
      `import {parentPort} from 'node:worker_threads';
       const seen = [];
       parentPort.on('message', async (msg) => {
         seen.push(msg.label);
         await new Promise((r) => setTimeout(r, msg.delayMs));
         parentPort.postMessage({type: 'result', id: msg.id, ok: true, data: {label: msg.label, seen: [...seen]}});
       });\n`,
      'utf8',
    );

    const pool = createAnkiWorkerPool({
      maxWorkers: 1,
      maxQueueSize: 8,
      maxQueuedBytes: 1024 * 1024,
      idleTimeoutMs: 500,
      workerScriptPath: scriptPath,
    });
    try {
      const slowJob = pool.run({label: 'slow', delayMs: 250}, undefined, {timeoutMs: 1000});

      const queuedBuf = new Uint8Array(512).buffer;
      const t0 = performance.now();
      const expiringJob = pool.run(
        {label: 'expiring', delayMs: 10, buf: queuedBuf},
        [queuedBuf],
        {
          timeoutMs: 60,
          timeoutError: () => new ApkgError('INVALID_DATABASE', 'Queued job timed out.', 'Retry.'),
        },
      );

      assert.equal(pool.stats().queuedJobs, 1);
      assert.equal(pool.stats().queuedBytes, 512);

      await assert.rejects(
        () => expiringJob,
        (err) => err instanceof ApkgError && err.code === 'INVALID_DATABASE',
      );
      const elapsedMs = performance.now() - t0;
      // Must expire while queued (~60ms), well before slowJob finishes (~250ms).
      assert.ok(elapsedMs < 200, `Expected queued job to expire before slowJob completed, took ${elapsedMs.toFixed(1)}ms`);
      assert.equal(pool.stats().queuedJobs, 0);
      assert.equal(pool.stats().queuedBytes, 0);

      // Follow-up job verifies the expired job was never dispatched to the worker.
      const afterJob = pool.run({label: 'after', delayMs: 10}, undefined, {timeoutMs: 1000});
      await slowJob;
      const afterRes = await afterJob;
      assert.deepEqual(afterRes.seen, ['slow', 'after']);
    } finally {
      await pool.shutdown();
      await rm(dir, {recursive: true, force: true});
    }
  });

  it('drops aborted queued jobs immediately via AbortSignal and frees queue capacity', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'recall-apkg-abort-test-'));
    const scriptPath = join(dir, 'abort-worker.mjs');
    await writeFile(
      scriptPath,
      `import {parentPort} from 'node:worker_threads';
       const seen = [];
       parentPort.on('message', async (msg) => {
         seen.push(msg.label);
         await new Promise((r) => setTimeout(r, msg.delayMs));
         parentPort.postMessage({type: 'result', id: msg.id, ok: true, data: {label: msg.label, seen: [...seen]}});
       });\n`,
      'utf8',
    );

    const pool = createAnkiWorkerPool({
      maxWorkers: 1,
      maxQueueSize: 1,
      maxQueuedBytes: 1024,
      idleTimeoutMs: 500,
      workerScriptPath: scriptPath,
    });
    try {
      // Pre-aborted signal rejects immediately without consuming worker or queue.
      const preAborted = new AbortController();
      preAborted.abort();
      await assert.rejects(
        () => pool.run({label: 'pre-aborted', delayMs: 10}, undefined, {signal: preAborted.signal}),
        (err) => err instanceof Error && err.name === 'AbortError',
      );

      const running = pool.run({label: 'running', delayMs: 120});

      const controller = new AbortController();
      const queuedBuf = new Uint8Array(800).buffer;
      const abortedQueued = pool.run(
        {label: 'aborted-queued', delayMs: 10, buf: queuedBuf},
        [queuedBuf],
        {signal: controller.signal},
      );
      assert.equal(pool.stats().queuedJobs, 1);
      assert.equal(pool.stats().queuedBytes, 800);

      controller.abort();
      await assert.rejects(
        () => abortedQueued,
        (err) => err instanceof Error && err.name === 'AbortError',
      );

      // Queue slot and queued bytes are released immediately so a new job can be enqueued.
      assert.equal(pool.stats().queuedJobs, 0);
      assert.equal(pool.stats().queuedBytes, 0);

      const replacement = pool.run({label: 'replacement', delayMs: 10});
      await running;
      const res = await replacement;
      assert.deepEqual(res.seen, ['running', 'replacement']);
    } finally {
      await pool.shutdown();
      await rm(dir, {recursive: true, force: true});
    }
  });

  it('strips adversarial unclosed script/style/comment markup in linear time without worker timeout', async () => {
    const adversarialFront =
      '<script>'.repeat(25_000) +
      '<style>'.repeat(10_000) +
      '<!--'.repeat(10_000) +
      '[sound:'.repeat(10_000) +
      '<b>LinearSanitizerOK</b>';
    const apkg = await buildCustomSqliteApkg((db) => {
      db.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY, flds TEXT NOT NULL, sfld TEXT NOT NULL, tags TEXT NOT NULL);');
      db.prepare('INSERT INTO notes (id, flds, sfld, tags) VALUES (1, ?, ?, ?)').run(
        `${adversarialFront}\x1fBack text`,
        'LinearSanitizerOK',
        'recall',
      );
    });

    const t0 = performance.now();
    const parsed = await parseApkgBuffer(apkg, MAX_IMPORT_ROWS, {isolate: true, timeoutMs: 4000});
    const elapsedMs = performance.now() - t0;

    assert.equal(parsed.cards.length, 1);
    assert.match(parsed.cards[0].rawText, /LinearSanitizerOK/);
    assert.ok(elapsedMs < 1500, `Expected linear-time HTML stripping under 1500ms, took ${elapsedMs.toFixed(1)}ms`);
  });

  it('creates deterministic subject subdecks and populates Anki scheduling columns when enabled, with clean flat/New fallbacks when disabled', async () => {
    const nowMs = Date.UTC(2026, 11, 20, 12, 0, 0); // 2026-12-20
    const scheduledItems = [
      {
        kind: 'question',
        itemId: 'aaaaaaaa-1111-2222-3333-444444444444',
        conceptId: 'PAT-wenckebach',
        title: 'Wenckebach AV block',
        subject: 'Pathology',
        stem: 'Progressive PR prolongation before dropped beat.',
        correctAnswer: 'Mobitz Type I',
        intervalDays: 14,
        dueOn: '2027-01-03', // +14 days from 2026-12-20
        reps: 6,
        lapses: 1,
        lastAt: '2026-12-20T10:00:00Z',
        sources: ['wrong'],
      },
      {
        kind: 'concept',
        conceptId: 'PHA-atropine',
        title: 'Atropine',
        subject: 'Pharmacology',
        timesLogged: 2,
        sureCorrect: 0,
        clearedAt: null,
        rationale: 'Blocks muscarinic receptors.',
      },
    ];

    const inspectDb = async (apkg) => {
      const sqliteBytes = await extractCollectionSqlite(apkg);
      const dir = await mkdtemp(join(tmpdir(), 'recall-apkg-sched-'));
      const dbPath = join(dir, 'collection.anki2');
      let db = null;
      try {
        await writeFile(dbPath, sqliteBytes);
        db = new DatabaseSync(dbPath, {readOnly: true});
        const col = db.prepare('SELECT decks, conf FROM col WHERE id = 1').get();
        const cards = db.prepare('SELECT did, type, queue, due, ivl, factor, reps, lapses FROM cards ORDER BY id ASC').all();
        return {decks: JSON.parse(col.decks), conf: JSON.parse(col.conf), cards};
      } finally {
        db?.close();
        await rm(dir, {recursive: true, force: true});
      }
    };

    const full1 = await inspectDb(
      await buildApkgBuffer(scheduledItems, {
        deckName: 'Recall Traps',
        subdecks: true,
        preserveSchedule: true,
        nowMs,
      }),
    );
    const full2 = await inspectDb(
      await buildApkgBuffer(scheduledItems, {
        deckName: 'Recall Traps',
        subdecks: true,
        preserveSchedule: true,
        nowMs: nowMs + 60_000,
      }),
    );

    const deckEntries = Object.values(full1.decks);
    const pathSubdeck = deckEntries.find((d) => d.name === 'Recall Traps::Pathology');
    const pharmSubdeck = deckEntries.find((d) => d.name === 'Recall Traps::Pharmacology');
    assert.ok(pathSubdeck, 'Expected Recall Traps::Pathology subdeck');
    assert.ok(pharmSubdeck, 'Expected Recall Traps::Pharmacology subdeck');
    assert.equal(
      pathSubdeck.id,
      Object.values(full2.decks).find((d) => d.name === 'Recall Traps::Pathology')?.id,
      'Subdeck IDs must be deterministic across exports',
    );

    // Card 0: scheduled review card in Pathology subdeck
    assert.equal(full1.cards[0].did, pathSubdeck.id);
    assert.equal(full1.cards[0].type, 2);
    assert.equal(full1.cards[0].queue, 2);
    assert.equal(full1.cards[0].due, 14);
    assert.equal(full1.cards[0].ivl, 14);
    assert.equal(full1.cards[0].factor, 2300);
    assert.equal(full1.cards[0].reps, 6);
    assert.equal(full1.cards[0].lapses, 1);

    // Card 1: unscheduled concept card in Pharmacology subdeck -> valid New card
    assert.equal(full1.cards[1].did, pharmSubdeck.id);
    assert.equal(full1.cards[1].type, 0);
    assert.equal(full1.cards[1].queue, 0);
    assert.equal(full1.cards[1].due, 2);
    assert.equal(full1.cards[1].ivl, 0);
    assert.equal(full1.cards[1].factor, 0);
    assert.equal(full1.cards[1].reps, 0);
    assert.equal(full1.cards[1].lapses, 0);

    // Disabled toggles fall back cleanly to flat deck and New cards
    const flatNew = await inspectDb(
      await buildApkgBuffer(scheduledItems, {
        deckName: 'Recall Traps',
        subdecks: false,
        preserveSchedule: false,
        nowMs,
      }),
    );
    assert.deepEqual(
      Object.values(flatNew.decks).map((d) => d.name).sort(),
      ['Default', 'Recall Traps'],
    );
    for (const card of flatNew.cards) {
      assert.equal(card.did, 1700000000001);
      assert.equal(card.type, 0);
      assert.equal(card.queue, 0);
      assert.equal(card.ivl, 0);
      assert.equal(card.factor, 0);
      assert.equal(card.reps, 0);
      assert.equal(card.lapses, 0);
    }
  });

  it('strips {{cN::answer::hint}} cloze syntax cleanly in both bulk-import and .apkg parsing', async () => {
    const rawCloze = '{{c1::<b>Wenckebach</b>::AV block}} shows {{c2::progressive PR prolongation::ECG sign}} before a dropped beat';
    assert.equal(
      stripHtmlAndMarkup(rawCloze),
      'Wenckebach shows progressive PR prolongation before a dropped beat',
    );
    assert.equal(
      stripHtmlAndMarkup('{{c12::Atropine}} blocks {{c3::muscarinic receptors}}'),
      'Atropine blocks muscarinic receptors',
    );

    const apkg = await buildCustomSqliteApkg((db) => {
      db.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY, flds TEXT NOT NULL, sfld TEXT NOT NULL, tags TEXT NOT NULL);');
      db.prepare('INSERT INTO notes (id, flds, sfld, tags) VALUES (1, ?, ?, ?)').run(
        `${rawCloze}\x1f{{c1::AV nodal delay::mechanism}}; benign.`,
        rawCloze,
        'subject::pathology',
      );
    });

    const parsed = await parseApkgBuffer(apkg, MAX_ANKI_IMPORT_ROWS);
    assert.equal(parsed.cards.length, 1);
    assert.equal(
      parsed.cards[0].rawText,
      'Wenckebach shows progressive PR prolongation before a dropped beat',
    );
    assert.equal(parsed.cards[0].backText, 'AV nodal delay; benign.');
    assert.doesNotMatch(parsed.cards[0].rawText, /\{\{|\}\}|::/);
  });

  it('parses a 200-card cloze .apkg deck up to MAX_ANKI_IMPORT_ROWS and submits sequential 60-card chunks idempotently', async () => {
    const totalCards = 200;
    const apkg = await buildCustomSqliteApkg((db) => {
      db.exec(`
        CREATE TABLE notes (id INTEGER PRIMARY KEY, flds TEXT NOT NULL, sfld TEXT NOT NULL, tags TEXT NOT NULL);
        CREATE TABLE cards (id INTEGER PRIMARY KEY, nid INTEGER NOT NULL, due INTEGER, ivl INTEGER, reps INTEGER, lapses INTEGER);
        CREATE INDEX ix_cards_nid ON cards (nid);
      `);
      const insNote = db.prepare('INSERT INTO notes (id, flds, sfld, tags) VALUES (?, ?, ?, ?)');
      const insCard = db.prepare('INSERT INTO cards (id, nid, due, ivl, reps, lapses) VALUES (?, ?, ?, ?, ?, ?)');
      for (let i = 1; i <= totalCards; i++) {
        const front = `{{c1::Wenckebach}} card ${i} shows {{c2::PR prolongation::hint}}`;
        insNote.run(i, `${front}\x1fBack explanation ${i}`, front, 'subject::pathology');
        insCard.run(i, i, 10 + (i % 15), 14, 5, 1);
      }
    });

    const parsed = await parseApkgBuffer(apkg, MAX_ANKI_IMPORT_ROWS);
    assert.equal(parsed.totalFound, totalCards);
    assert.equal(parsed.truncated, false);
    assert.equal(parsed.cards.length, totalCards);
    assert.doesNotMatch(parsed.cards[0].rawText, /\{\{|\}\}|::/);
    assert.match(parsed.cards[0].rawText, /Wenckebach card 1 shows PR prolongation/);
    assert.equal(parsed.cards[0].backText, 'Back explanation 1');
    assert.deepEqual(parsed.cards[0].reviewMeta, {due: 11, intervalDays: 14, reps: 5, lapses: 1});

    const matched = matchImportRows(
      parsed.cards,
      [{id: 'PAT-wenckebach', t: 'Wenckebach', s: 'Pathology', a: []}],
      ['Pathology'],
      {namespace: 'anki-200-test'},
    );
    assert.equal(matched.length, totalCards);

    const gtId = '11111111-1111-4111-8111-111111111111';
    const inputs = matched.map((row) => ({
      id: row.id,
      requestKey: row.requestKey,
      gtId,
      conceptId: row.conceptId,
      notListedSubject: row.conceptId ? null : row.notListedSubject,
      questionNo: null,
      keyDisputed: false,
      backText: row.backText ?? null,
      reviewMeta: row.reviewMeta ?? null,
    }));

    const chunkSizes = [];
    const seenByRequestKey = new Map();
    const progressEvents = [];

    const mockRpc = async (req) => {
      chunkSizes.push(req.entries.length);
      assert.ok(req.entries.length <= MAX_IMPORT_ROWS);
      for (const entry of req.entries) {
        assert.ok(entry.backText?.startsWith('Back explanation '));
        assert.equal(entry.reviewMeta?.intervalDays, 14);
      }
      return {
        ok: true,
        data: req.entries.map((entry) => {
          if (!seenByRequestKey.has(entry.requestKey)) {
            seenByRequestKey.set(entry.requestKey, `srv-${seenByRequestKey.size + 1}`);
          }
          return {
            id: entry.id,
            requestKey: entry.requestKey,
            ok: true,
            serverId: seenByRequestKey.get(entry.requestKey),
            error: null,
          };
        }),
      };
    };

    const firstRun = await submitBatchEntries(inputs, mockRpc, {
      onBatchProgress: (p) => progressEvents.push(p),
    });
    assert.deepEqual(chunkSizes, [60, 60, 60, 20]);
    assert.equal(progressEvents.length, 4);
    assert.equal(progressEvents[0].batchIndex, 1);
    assert.equal(progressEvents[0].totalBatches, 4);
    assert.equal(progressEvents[3].batchIndex, 4);
    assert.equal(firstRun.filter((r) => r.ok).length, totalCards);
    assert.equal(seenByRequestKey.size, totalCards);

    // Retry with identical deterministic requestKeys must not create duplicate rows.
    const retryRun = await submitBatchEntries(inputs, mockRpc);
    assert.equal(seenByRequestKey.size, totalCards);
    assert.deepEqual(
      retryRun.map((r) => r.serverId),
      firstRun.map((r) => r.serverId),
    );
  });
});
