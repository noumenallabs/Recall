import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {inflateRawSync} from 'node:zlib';

const {ApkgError, buildApkgBuffer, createZipBuffer, parseApkgBuffer} = await import('../lib/anki-apkg.ts');
const {MAX_APKG_BYTES} = await import('../lib/bulk-import.ts');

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

describe('Anki .apkg writer & reader', () => {
  it('builds a valid .apkg with SQLite integrity_check=ok, structured prompts, and hierarchical tags, and round-trips via parseApkgBuffer', () => {
    const apkg = buildApkgBuffer(SAMPLE_CONCEPTS, {deckName: 'Recall NEET-PG Traps'});
    assert.ok(Buffer.isBuffer(apkg));
    assert.ok(apkg.length > 500);
    // ZIP local file header magic "PK\x03\x04"
    assert.equal(apkg.readUInt32LE(0), 0x04034b50);

    // Round-trip through parseApkgBuffer
    const parsed = parseApkgBuffer(apkg);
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

  it('passes SQLite PRAGMA integrity_check on the embedded collection.anki2 database', () => {
    const apkg = buildApkgBuffer(SAMPLE_CONCEPTS);
    // Extract first ZIP entry (collection.anki2)
    const method = apkg.readUInt16LE(8);
    const compSize = apkg.readUInt32LE(18);
    const nameLen = apkg.readUInt16LE(26);
    const extraLen = apkg.readUInt16LE(28);
    const name = apkg.subarray(30, 30 + nameLen).toString('utf8');
    assert.equal(name, 'collection.anki2');
    const raw = apkg.subarray(30 + nameLen + extraLen, 30 + nameLen + extraLen + compSize);
    const sqliteBytes = method === 8 ? inflateRawSync(raw) : raw;

    const dir = mkdtempSync(join(tmpdir(), 'recall-apkg-verify-'));
    const dbPath = join(dir, 'collection.anki2');
    let db = null;
    try {
      writeFileSync(dbPath, sqliteBytes);
      db = new DatabaseSync(dbPath, {readOnly: true});
      const check = db.prepare('PRAGMA integrity_check').get();
      assert.equal(check.integrity_check, 'ok');
      const noteCount = db.prepare('SELECT COUNT(*) AS n FROM notes').get();
      const cardCount = db.prepare('SELECT COUNT(*) AS n FROM cards').get();
      assert.equal(noteCount.n, 2);
      assert.equal(cardCount.n, 2);
    } finally {
      db?.close();
      rmSync(dir, {recursive: true, force: true});
    }
  });

  it('strips unsafe HTML/script tags when reading an .apkg deck', () => {
    const apkg = buildApkgBuffer([
      {
        title: '<img src=x onerror=alert(1)>Wenckebach<script>evil()</script>',
        subject: 'Medicine',
        timesLogged: 1,
        sureCorrect: 0,
        clearedAt: null,
      },
    ]);
    const parsed = parseApkgBuffer(apkg);
    assert.equal(parsed.cards.length, 1);
    assert.doesNotMatch(parsed.cards[0].rawText, /<script|<img|onerror|evil/i);
    assert.match(parsed.cards[0].rawText, /Wenckebach/);
  });

  it('detects zstd-only collection.anki21b archives and suggests TSV or legacy .apkg recovery', () => {
    const zstdFake = Buffer.from([0x28, 0xb5, 0x2f, 0xfd, 0x00, 0x01, 0x02, 0x03]);
    const zstdApkg = createZipBuffer([
      {name: 'collection.anki21b', data: zstdFake},
      {name: 'media', data: Buffer.from('{}')},
    ]);

    assert.throws(
      () => parseApkgBuffer(zstdApkg),
      (err) => {
        assert.ok(err instanceof ApkgError);
        assert.equal(err.code, 'UNSUPPORTED_COMPRESSION');
        assert.match(err.recovery, /older Anki versions|\.tsv/i);
        return true;
      },
    );
  });

  it('rejects oversized .apkg archives and corrupt non-ZIP files with clear errors', () => {
    const oversized = Buffer.alloc(MAX_APKG_BYTES + 1);
    assert.throws(
      () => parseApkgBuffer(oversized),
      (err) => err instanceof ApkgError && err.code === 'FILE_TOO_LARGE',
    );

    const corrupt = Buffer.from('not a zip file at all', 'utf8');
    assert.throws(
      () => parseApkgBuffer(corrupt),
      (err) => err instanceof ApkgError && err.code === 'INVALID_ZIP',
    );
  });
});
