// Self-contained pure-JS worker for Anki .apkg parsing and building.
// Uses only Node.js built-ins so it runs reliably in both `next start` bundles and `node --test`.

import {createHash, randomUUID} from 'node:crypto';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {promisify} from 'node:util';
import {isMainThread, parentPort} from 'node:worker_threads';
import * as zlib from 'node:zlib';

const deflateRawAsync = promisify(zlib.deflateRaw);
const inflateRawAsync = promisify(zlib.inflateRaw);
const zstdDecompressAsync = typeof zlib.zstdDecompress === 'function' ? promisify(zlib.zstdDecompress) : null;

const MAX_APKG_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_DECOMPRESSED_BYTES = 30 * 1024 * 1024; // 30 MB zip-bomb guard
const ZSTD_MAGIC = [0x28, 0xb5, 0x2f, 0xfd];
const SQLITE_HEADER = 'SQLite format 3\0';
const MAX_SCHEMA_OBJECTS = 256;
const NOTE_SCAN_MIN = 500;
const NOTE_SCAN_MAX = 1000;
const MAX_CARD_SCAN_ROWS = 2000;
const DB_RECOVERY =
  'Re-export the deck from Anki as an .apkg package, or export as a .tsv text file.';

class ApkgWorkerError extends Error {
  constructor(code, message, recovery) {
    super(message);
    this.name = 'ApkgError';
    this.isApkgError = true;
    this.code = code;
    this.recovery = recovery;
  }
}

// ---------- HTML & markup sanitizer (mirrors lib/bulk-import.ts) ----------

const HTML_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function isTagNameChar(code) {
  return (
    (code >= 48 && code <= 57) || // 0-9
    (code >= 65 && code <= 90) || // A-Z
    (code >= 97 && code <= 122) || // a-z
    code === 95 // _
  );
}

function stripBlockTags(text, tagName) {
  const lower = text.toLowerCase();
  const openToken = `<${tagName}`;
  const closeToken = `</${tagName}`;
  let out = '';
  let cursor = 0;

  while (cursor < text.length) {
    const start = lower.indexOf(openToken, cursor);
    if (start === -1) {
      out += text.slice(cursor);
      break;
    }

    const afterName = start + openToken.length;
    if (afterName < lower.length && isTagNameChar(lower.charCodeAt(afterName))) {
      out += text.slice(cursor, afterName);
      cursor = afterName;
      continue;
    }

    const openEnd = lower.indexOf('>', afterName);
    if (openEnd === -1) {
      out += text.slice(cursor);
      break;
    }

    let searchFrom = openEnd + 1;
    let closeEnd = -1;
    while (searchFrom < lower.length) {
      const closeStart = lower.indexOf(closeToken, searchFrom);
      if (closeStart === -1) break;
      const afterCloseName = closeStart + closeToken.length;
      if (afterCloseName < lower.length && isTagNameChar(lower.charCodeAt(afterCloseName))) {
        searchFrom = afterCloseName;
        continue;
      }
      const gt = lower.indexOf('>', afterCloseName);
      if (gt !== -1) {
        closeEnd = gt;
      }
      break;
    }

    if (closeEnd === -1) {
      // No closing tag anywhere in the remainder of the string; terminate in O(N).
      out += text.slice(cursor);
      break;
    }

    out += text.slice(cursor, start) + ' ';
    cursor = closeEnd + 1;
  }

  return out;
}

function stripDelimited(text, openToken, closeToken, caseInsensitive = false) {
  const haystack = caseInsensitive ? text.toLowerCase() : text;
  const open = caseInsensitive ? openToken.toLowerCase() : openToken;
  const close = caseInsensitive ? closeToken.toLowerCase() : closeToken;
  let out = '';
  let cursor = 0;

  while (cursor < text.length) {
    const start = haystack.indexOf(open, cursor);
    if (start === -1) {
      out += text.slice(cursor);
      break;
    }
    const end = haystack.indexOf(close, start + open.length);
    if (end === -1) {
      // No closing delimiter in the remainder of the string; terminate in O(N).
      out += text.slice(cursor);
      break;
    }
    out += text.slice(cursor, start) + ' ';
    cursor = end + close.length;
  }

  return out;
}

function stripHtmlTags(text) {
  let out = '';
  let cursor = 0;

  while (cursor < text.length) {
    const start = text.indexOf('<', cursor);
    if (start === -1) {
      out += text.slice(cursor);
      break;
    }
    const end = text.indexOf('>', start + 1);
    if (end === -1) {
      out += text.slice(cursor);
      break;
    }
    if (end === start + 1) {
      out += text.slice(cursor, end + 1);
      cursor = end + 1;
      continue;
    }
    out += text.slice(cursor, start) + ' ';
    cursor = end + 1;
  }

  return out;
}

function stripAnkiCloze(text) {
  let current = text;
  for (let pass = 0; pass < 3; pass++) {
    if (!current.includes('{{')) break;
    let out = '';
    let cursor = 0;
    let changed = false;

    while (cursor < current.length) {
      const start = current.indexOf('{{', cursor);
      if (start === -1) {
        out += current.slice(cursor);
        break;
      }

      const cChar = current.charCodeAt(start + 2);
      if (cChar !== 99 && cChar !== 67) { // 'c' or 'C'
        out += current.slice(cursor, start + 2);
        cursor = start + 2;
        continue;
      }

      let idx = start + 3;
      const digitStart = idx;
      while (idx < current.length) {
        const code = current.charCodeAt(idx);
        if (code >= 48 && code <= 57) {
          idx++;
        } else {
          break;
        }
      }

      if (idx === digitStart || current.charCodeAt(idx) !== 58 || current.charCodeAt(idx + 1) !== 58) {
        out += current.slice(cursor, start + 2);
        cursor = start + 2;
        continue;
      }

      const contentStart = idx + 2;
      const closeIdx = current.indexOf('}}', contentStart);
      if (closeIdx === -1) {
        out += current.slice(cursor);
        break;
      }

      const inner = current.slice(contentStart, closeIdx);
      const hintSep = inner.indexOf('::');
      const answer = hintSep === -1 ? inner : inner.slice(0, hintSep);

      out += current.slice(cursor, start) + answer;
      cursor = closeIdx + 2;
      changed = true;
    }

    current = out;
    if (!changed) break;
  }
  return current;
}

function stripHtmlAndMarkup(input, {keepCloze = false} = {}) {
  if (!input) return '';
  let text = String(input);
  text = stripBlockTags(text, 'script');
  text = stripBlockTags(text, 'style');
  text = stripDelimited(text, '[sound:', ']', true);
  text = stripDelimited(text, '<!--', '-->', false);
  text = stripHtmlTags(text);
  if (!keepCloze) text = stripAnkiCloze(text);
  text = text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (_match, entity) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
    }
    return HTML_ENTITIES[entity.toLowerCase()] ?? ' ';
  });
  return text.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

// ---------- Minimal standard ZIP reader & writer (STORE + DEFLATE) ----------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function hasZstdMagic(buf) {
  return (
    buf.length >= 4 &&
    buf[0] === ZSTD_MAGIC[0] &&
    buf[1] === ZSTD_MAGIC[1] &&
    buf[2] === ZSTD_MAGIC[2] &&
    buf[3] === ZSTD_MAGIC[3]
  );
}

async function decompressZstd(input) {
  if (!zstdDecompressAsync) {
    throw new ApkgWorkerError(
      'UNSUPPORTED_COMPRESSION',
      'This server runtime does not support zstd-compressed .apkg files.',
      'Re-export the deck from Anki or export notes as a .tsv text file.',
    );
  }
  try {
    return await zstdDecompressAsync(input, {maxOutputLength: MAX_DECOMPRESSED_BYTES});
  } catch (err) {
    if (err?.code === 'ERR_BUFFER_TOO_LARGE') {
      throw new ApkgWorkerError(
        'FILE_TOO_LARGE',
        'The Anki database inside this .apkg exceeds the 30 MB uncompressed limit.',
        'Export a smaller filtered deck or export notes as a .tsv text file.',
      );
    }
    throw new ApkgWorkerError(
      'INVALID_DATABASE',
      'The zstd-compressed database inside this .apkg is corrupted or unreadable.',
      DB_RECOVERY,
    );
  }
}

function readZipDirectory(buf) {
  const minOffset = Math.max(0, buf.length - 65557);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new ApkgWorkerError(
      'INVALID_ZIP',
      'This file is not a valid Anki .apkg archive.',
      'Re-export the deck from Anki as an .apkg package or as a tab-separated text file (.tsv / .txt).',
    );
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = buf.readUInt32LE(eocdOffset + 16);
  if (centralDirOffset >= buf.length) {
    throw new ApkgWorkerError(
      'INVALID_ZIP',
      'This .apkg archive appears truncated or corrupted.',
      'Re-export the deck from Anki or export notes as a .tsv text file.',
    );
  }

  const entries = [];
  let offset = centralDirOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== 0x02014b50) {
      throw new ApkgWorkerError(
        'INVALID_ZIP',
        'This .apkg archive has a malformed directory header.',
        'Re-export the deck from Anki or export notes as a .tsv text file.',
      );
    }
    const method = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const uncompressedSize = buf.readUInt32LE(offset + 24);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localHeaderOffset = buf.readUInt32LE(offset + 42);
    const name = buf.subarray(offset + 46, offset + 46 + nameLen).toString('utf8');

    entries.push({name, method, compressedSize, uncompressedSize, localHeaderOffset});
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function extractZipEntry(buf, entry) {
  if (entry.uncompressedSize > MAX_DECOMPRESSED_BYTES) {
    throw new ApkgWorkerError(
      'FILE_TOO_LARGE',
      'The Anki database inside this .apkg exceeds the 30 MB uncompressed limit.',
      'Export a smaller filtered deck or export notes as a .tsv text file.',
    );
  }
  const lh = entry.localHeaderOffset;
  if (lh + 30 > buf.length || buf.readUInt32LE(lh) !== 0x04034b50) {
    throw new ApkgWorkerError(
      'INVALID_ZIP',
      'This .apkg archive has a corrupted file entry.',
      'Re-export the deck from Anki or export notes as a .tsv text file.',
    );
  }
  const nameLen = buf.readUInt16LE(lh + 26);
  const extraLen = buf.readUInt16LE(lh + 28);
  const dataStart = lh + 30 + nameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > buf.length) {
    throw new ApkgWorkerError(
      'INVALID_ZIP',
      'This .apkg archive is incomplete.',
      'Re-export the deck from Anki or export notes as a .tsv text file.',
    );
  }
  const raw = buf.subarray(dataStart, dataEnd);

  if (entry.method === 0) {
    return Buffer.from(raw);
  }
  if (entry.method === 8) {
    return await inflateRawAsync(raw, {maxOutputLength: MAX_DECOMPRESSED_BYTES});
  }
  if (entry.method === 93) {
    return await decompressZstd(raw);
  }
  throw new ApkgWorkerError(
    'UNSUPPORTED_COMPRESSION',
    `Unsupported ZIP compression method (${entry.method}) inside this .apkg.`,
    'Re-export the deck from Anki as an .apkg package or export notes as a .tsv text file.',
  );
}

async function createZipBuffer(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const crc = crc32(file.data);
    const compressed = await deflateRawAsync(file.data);
    const useDeflate = compressed.length < file.data.length;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? compressed : file.data;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0x5421, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(file.data.length, 22);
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
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(file.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralSize = centralParts.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

// ---------- .apkg Parser ----------

function hasLeadingIndexOnColumn(db, tableName, columnName) {
  const targetCol = columnName.toLowerCase();
  const tableInfo = db.prepare(`PRAGMA table_info("${tableName}")`).all();
  const pkCols = tableInfo.filter((col) => Number(col.pk ?? 0) > 0);
  if (
    pkCols.length === 1 &&
    String(pkCols[0].name ?? '').toLowerCase() === targetCol &&
    String(pkCols[0].type ?? '').toUpperCase() === 'INTEGER'
  ) {
    return true;
  }

  const indexes = db.prepare(`PRAGMA index_list("${tableName}")`).all();
  for (const idx of indexes) {
    if (Number(idx.partial ?? 0) !== 0) continue;
    const idxName = String(idx.name ?? '');
    if (!idxName) continue;
    const escapedIdx = idxName.replace(/"/g, '""');
    const cols = db.prepare(`PRAGMA index_info("${escapedIdx}")`).all();
    const leading = cols.find((c) => Number(c.seqno ?? -1) === 0);
    if (leading && String(leading.name ?? '').toLowerCase() === targetCol) {
      return true;
    }
  }
  return false;
}

async function parseApkgInWorker(arrayBuffer, maxRows, onWorkDir) {
  const buffer = Buffer.from(arrayBuffer);
  if (buffer.length === 0) {
    throw new ApkgWorkerError(
      'INVALID_ZIP',
      'The uploaded .apkg file is empty.',
      'Choose a non-empty .apkg or .tsv file exported from Anki.',
    );
  }
  if (buffer.length > MAX_APKG_BYTES) {
    throw new ApkgWorkerError(
      'FILE_TOO_LARGE',
      'This .apkg file exceeds the 10 MB limit.',
      'Export a single deck without media, or export notes as a .tsv text file (up to 1 MB).',
    );
  }

  const entries = readZipDirectory(buffer);
  const byName = new Map(entries.map((e) => [e.name, e]));

  const dbEntry = byName.get('collection.anki21b') ?? byName.get('collection.anki21') ?? byName.get('collection.anki2');

  if (!dbEntry) {
    throw new ApkgWorkerError(
      'MISSING_COLLECTION',
      'No Anki collection database (collection.anki21b, collection.anki21, or collection.anki2) was found in this archive.',
      'Make sure you uploaded an Anki .apkg deck export, or export notes as a .tsv text file.',
    );
  }

  let dbBytes = await extractZipEntry(buffer, dbEntry);
  if (hasZstdMagic(dbBytes)) {
    dbBytes = await decompressZstd(dbBytes);
  }
  if (dbBytes.length < 100 || dbBytes.subarray(0, 16).toString('utf8') !== SQLITE_HEADER) {
    throw new ApkgWorkerError(
      'INVALID_DATABASE',
      'The collection database inside this .apkg is not a valid SQLite file.',
      'Re-export the deck from Anki or export notes as a .tsv text file.',
    );
  }

  const workDir = await mkdtemp(join(tmpdir(), 'recall-apkg-read-'));
  onWorkDir(workDir);
  const dbPath = join(workDir, 'collection.anki2');
  let db = null;

  try {
    await writeFile(dbPath, dbBytes);
    db = new DatabaseSync(dbPath, {readOnly: true});
    db.exec('PRAGMA query_only = ON; PRAGMA trusted_schema = OFF;');

    const schemaRows = db.prepare('SELECT type, name, sql FROM sqlite_master LIMIT ?').all(MAX_SCHEMA_OBJECTS);
    if (schemaRows.length >= MAX_SCHEMA_OBJECTS) {
      throw new ApkgWorkerError(
        'INVALID_DATABASE',
        'The Anki database inside this .apkg has an unexpectedly large schema.',
        DB_RECOVERY,
      );
    }

    const tableNames = new Set();
    for (const entry of schemaRows) {
      const type = String(entry.type ?? '').toLowerCase();
      const name = String(entry.name ?? '').toLowerCase();
      const sql = String(entry.sql ?? '');

      if (type === 'view' || type === 'trigger') {
        throw new ApkgWorkerError(
          'INVALID_DATABASE',
          'The Anki database inside this .apkg contains unsupported views or triggers.',
          DB_RECOVERY,
        );
      }
      if (type === 'table' && /^\s*create\s+virtual\s+table\b/i.test(sql)) {
        throw new ApkgWorkerError(
          'INVALID_DATABASE',
          'The Anki database inside this .apkg contains unsupported virtual tables.',
          DB_RECOVERY,
        );
      }
      if ((name === 'notes' || name === 'cards' || name === 'col' || name === 'decks') && type !== 'table') {
        throw new ApkgWorkerError(
          'INVALID_DATABASE',
          'The Anki database inside this .apkg has an invalid table structure.',
          DB_RECOVERY,
        );
      }
      if (type === 'table') {
        tableNames.add(name);
      }
    }

    if (!tableNames.has('notes')) {
      throw new ApkgWorkerError(
        'INVALID_DATABASE',
        'The Anki database inside this .apkg is missing the required notes table.',
        DB_RECOVERY,
      );
    }

    let deckName = 'Anki import';
    if (tableNames.has('decks')) {
      try {
        const deckRows = db.prepare('SELECT name FROM decks LIMIT 50').all();
        for (const r of deckRows) {
          if (typeof r?.name !== 'string') continue;
          const normalized = stripHtmlAndMarkup(r.name.replace(/\x1f/g, '::')).slice(0, 60);
          if (normalized && normalized.toLowerCase() !== 'default') {
            deckName = normalized;
            break;
          }
        }
      } catch {
        // Deck metadata is optional; fall back to col.decks or default name.
      }
    }

    let colDecks = null;
    if (deckName === 'Anki import' && tableNames.has('col')) {
      try {
        const colRow = db.prepare('SELECT decks FROM col LIMIT 1').get();
        if (typeof colRow?.decks === 'string') {
          colDecks = colRow.decks;
        }
      } catch {
        // Deck metadata is optional; fall back to default name.
      }
    }

    const cap = Math.max(0, Math.floor(maxRows));
    const noteScanLimit = Math.min(NOTE_SCAN_MAX, Math.max(cap + 1, cap * 5, NOTE_SCAN_MIN));

    const notesIndexedOnId = hasLeadingIndexOnColumn(db, 'notes', 'id');
    const noteSql = notesIndexedOnId
      ? 'SELECT id AS nid, flds, sfld, tags FROM notes ORDER BY id ASC LIMIT ?'
      : 'SELECT id AS nid, flds, sfld, tags FROM notes LIMIT ?';

    const noteRows = [];
    for (const raw of db.prepare(noteSql).iterate(noteScanLimit + 1)) {
      noteRows.push({
        nid: Number(raw.nid),
        flds: String(raw.flds ?? ''),
        sfld: raw.sfld ?? null,
        tags: String(raw.tags ?? ''),
      });
    }
    if (!notesIndexedOnId && noteRows.length > 1) {
      noteRows.sort((a, b) => a.nid - b.nid);
    }

    const cardStats = {};
    if (tableNames.has('cards') && noteRows.length > 0) {
      try {
        const noteIds = Array.from(new Set(noteRows.map((r) => r.nid).filter((id) => Number.isFinite(id))));
        if (noteIds.length > 0) {
          const placeholders = noteIds.map(() => '?').join(', ');
          const cardsIndexedOnNid = hasLeadingIndexOnColumn(db, 'cards', 'nid');
          const effectiveCardLimit = Math.min(MAX_CARD_SCAN_ROWS, Math.max(noteIds.length * 10, 500));
          const cardSql = cardsIndexedOnNid
            ? `SELECT nid, MIN(due) AS due, MAX(ivl) AS ivl, MAX(reps) AS reps, MAX(lapses) AS lapses
               FROM (
                 SELECT nid, due, ivl, reps, lapses
                 FROM cards
                 WHERE nid IN (${placeholders})
                 LIMIT ?
               )
               GROUP BY nid`
            : `SELECT nid, MIN(due) AS due, MAX(ivl) AS ivl, MAX(reps) AS reps, MAX(lapses) AS lapses
               FROM (
                 SELECT nid, due, ivl, reps, lapses
                 FROM cards
                 LIMIT ?
               )
               WHERE nid IN (${placeholders})
               GROUP BY nid`;
          const params = cardsIndexedOnNid ? [...noteIds, effectiveCardLimit] : [effectiveCardLimit, ...noteIds];
          for (const c of db.prepare(cardSql).iterate(...params)) {
            cardStats[String(c.nid)] = {
              nid: Number(c.nid),
              due: typeof c.due === 'number' ? c.due : null,
              ivl: typeof c.ivl === 'number' ? c.ivl : null,
              reps: typeof c.reps === 'number' ? c.reps : null,
              lapses: typeof c.lapses === 'number' ? c.lapses : null,
            };
          }
        }
      } catch {
        // Card review metadata is optional; fall back to null reviewMeta values.
      }
    }

    if (deckName === 'Anki import' && colDecks) {
      try {
        const decksObj = JSON.parse(colDecks);
        const names = Object.values(decksObj)
          .map((d) => (typeof d?.name === 'string' ? d.name.trim() : ''))
          .filter((n) => n && n.toLowerCase() !== 'default');
        if (names[0]) deckName = stripHtmlAndMarkup(names[0]).slice(0, 60) || 'Anki import';
      } catch {
        // Deck metadata is optional; fall back to default name.
      }
    }

    const cards = [];
    let totalFound = 0;
    let rowIdx = 0;
    const hasMoreBeyondScan = noteRows.length > noteScanLimit;

    for (const row of noteRows) {
      rowIdx++;
      const rawFlds = row.flds;
      const sepIdx = rawFlds.indexOf('\x1f');
      const rawFront = sepIdx === -1 ? rawFlds : rawFlds.slice(0, sepIdx);

      // Once preview capacity is filled, avoid sanitizing sfld/back/tags or allocating card objects.
      if (cards.length >= cap) {
        if (rawFront && !/[<&[{]/.test(rawFront) && /[^\s\p{Cc}\p{Cf}]/u.test(rawFront)) {
          totalFound++;
          continue;
        }
        const front = stripHtmlAndMarkup(rawFront);
        if (!front) continue;
        totalFound++;
        continue;
      }

      const front = stripHtmlAndMarkup(rawFront);
      if (!front) continue;
      if (
        dbEntry.name !== 'collection.anki21b' &&
        noteRows.length === 1 &&
        /please update to the latest anki version/i.test(front)
      ) {
        throw new ApkgWorkerError(
          'INVALID_DATABASE',
          'This .apkg contains only an Anki update placeholder without a collection.anki21b database.',
          DB_RECOVERY,
        );
      }

      totalFound++;
      const sortField = stripHtmlAndMarkup(String(row.sfld ?? ''));
      const rawBack = sepIdx === -1 ? '' : rawFlds.slice(sepIdx + 1).replace(/\x1f/g, ' ');
      const back = stripHtmlAndMarkup(rawBack);
      const tags = row.tags
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      const stats = cardStats[String(row.nid)];

      cards.push({
        rowIndex: rowIdx,
        rawText: sortField && sortField.length < front.length ? sortField : front,
        sortField: sortField || undefined,
        backText: back || undefined,
        questionNo: '',
        subjectHint: null,
        keyDisputed: false,
        tags,
        reviewMeta: {
          due: typeof stats?.due === 'number' ? stats.due : null,
          intervalDays: typeof stats?.ivl === 'number' && stats.ivl > 0 ? stats.ivl : null,
          reps: typeof stats?.reps === 'number' ? stats.reps : null,
          lapses: typeof stats?.lapses === 'number' ? stats.lapses : null,
        },
      });
    }

    if (totalFound === 0) {
      throw new ApkgWorkerError(
        'EMPTY_DECK',
        'No readable cards were found in this .apkg deck.',
        'Check that the deck contains text cards (image-only cards without text cannot be matched automatically).',
      );
    }

    return {
      deckName,
      cards,
      totalFound,
      truncated: totalFound > cap || hasMoreBeyondScan,
    };
  } catch (err) {
    if (err?.isApkgError) throw err;
    throw new ApkgWorkerError(
      'INVALID_DATABASE',
      'Could not read the Anki database inside this .apkg file.',
      DB_RECOVERY,
    );
  } finally {
    try {
      db?.close();
    } catch {
      // ignore close errors
    }
    await rm(workDir, {recursive: true, force: true});
  }
}

// ---------- .apkg Writer ----------

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatTagSlug(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9:_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function ankiChecksum(sfld) {
  const hash = createHash('sha1').update(sfld, 'utf8').digest('hex');
  return Number.parseInt(hash.slice(0, 8), 16);
}

function ankiGuid(seed) {
  const hash = createHash('sha256').update(seed, 'utf8').digest('base64url');
  return hash.slice(0, 10);
}

function deterministicSubdeckId(fullDeckName) {
  const hash = createHash('sha256').update(fullDeckName, 'utf8').digest('hex');
  const offset = Number.parseInt(hash.slice(0, 10), 16) % 90000000000;
  return 1700000000100 + offset;
}

function makeAnkiDeckEntry(id, name, desc, nowSec) {
  return {
    id,
    name,
    desc,
    mod: nowSec,
    usn: -1,
    lrnToday: [0, 0],
    revToday: [0, 0],
    newToday: [0, 0],
    timeToday: [0, 0],
    collapsed: false,
    browserCollapsed: false,
    extendNew: 0,
    extendRev: 0,
    conf: 1,
    dyn: 0,
  };
}

function parseIsoDateToEpochDay(value) {
  if (typeof value !== 'string') return null;
  const m = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const year = Number.parseInt(m[1], 10);
  const month = Number.parseInt(m[2], 10);
  const day = Number.parseInt(m[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return Math.floor(Date.UTC(year, month - 1, day) / 86400000);
}

function resolveCardSchedule(card, index, nowMs, preserveSchedule) {
  if (!preserveSchedule) {
    return {type: 0, queue: 0, due: index + 1, ivl: 0, factor: 0, reps: 0, lapses: 0};
  }
  const rawIvl = typeof card.intervalDays === 'number' && Number.isFinite(card.intervalDays)
    ? Math.round(card.intervalDays)
    : 0;
  const rawReps = typeof card.reps === 'number' && Number.isFinite(card.reps)
    ? Math.max(0, Math.floor(card.reps))
    : 0;
  const rawLapses = typeof card.lapses === 'number' && Number.isFinite(card.lapses)
    ? Math.max(0, Math.floor(card.lapses))
    : 0;

  if (rawIvl <= 0 && rawReps <= 0) {
    return {type: 0, queue: 0, due: index + 1, ivl: 0, factor: 0, reps: 0, lapses: 0};
  }

  const ivl = Math.max(1, rawIvl || 1);
  const reps = Math.max(1, rawReps);
  const lapses = rawLapses;
  const factor = Math.max(1300, 2500 - lapses * 200);
  const todayEpochDay = Math.floor(nowMs / 86400000);
  const dueEpochDay = parseIsoDateToEpochDay(card.dueOn);
  const due = dueEpochDay !== null ? dueEpochDay - todayEpochDay : ivl;

  return {type: 2, queue: 2, due, ivl, factor, reps, lapses};
}

async function buildApkgInWorker(concepts, options, onWorkDir) {
  const deckName = (options?.deckName ?? 'Recall Traps').trim() || 'Recall Traps';
  const useSubdecks = options?.subdecks !== false;
  const preserveSchedule = options?.preserveSchedule !== false;
  const nowMs = options?.nowMs ?? Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const deckId = 1700000000001;
  const modelId = 1700000000002;

  const workDir = await mkdtemp(join(tmpdir(), 'recall-apkg-write-'));
  onWorkDir(workDir);
  const dbPath = join(workDir, 'collection.anki2');
  let db = null;

  try {
    db = new DatabaseSync(dbPath);
    db.exec('PRAGMA synchronous = OFF; PRAGMA journal_mode = MEMORY;');
    db.exec('BEGIN;');
    db.exec(`
      CREATE TABLE col (
        id integer primary key,
        crt integer not null,
        mod integer not null,
        scm integer not null,
        ver integer not null,
        dty integer not null,
        usn integer not null,
        ls integer not null,
        conf text not null,
        models text not null,
        decks text not null,
        dconf text not null,
        tags text not null
      );
      CREATE TABLE notes (
        id integer primary key,
        guid text not null,
        mid integer not null,
        mod integer not null,
        usn integer not null,
        tags text not null,
        flds text not null,
        sfld integer not null,
        csum integer not null,
        flags integer not null,
        data text not null
      );
      CREATE TABLE cards (
        id integer primary key,
        nid integer not null,
        did integer not null,
        ord integer not null,
        mod integer not null,
        usn integer not null,
        type integer not null,
        queue integer not null,
        due integer not null,
        ivl integer not null,
        factor integer not null,
        reps integer not null,
        lapses integer not null,
        left integer not null,
        odue integer not null,
        odid integer not null,
        flags integer not null,
        data text not null
      );
      CREATE TABLE revlog (
        id integer primary key,
        cid integer not null,
        usn integer not null,
        ease integer not null,
        ivl integer not null,
        lastIvl integer not null,
        factor integer not null,
        time integer not null,
        type integer not null
      );
      CREATE TABLE graves (
        usn integer not null,
        oid integer not null,
        type integer not null
      );
      CREATE INDEX ix_notes_usn ON notes (usn);
      CREATE INDEX ix_cards_usn ON cards (usn);
      CREATE INDEX ix_revlog_usn ON revlog (usn);
      CREATE INDEX ix_cards_nid ON cards (nid);
      CREATE INDEX ix_cards_sched ON cards (did, queue, due);
      CREATE INDEX ix_revlog_cid ON revlog (cid);
      CREATE INDEX ix_notes_csum ON notes (csum);
    `);

    const clozeModelId = modelId + 1;
    const cardCss =
      '.card { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 18px; text-align: left; color: #15171C; background-color: #FFFFFF; line-height: 1.5; } .subject { font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; color: #4A5060; margin-bottom: 6px; } .prompt { font-size: 14px; color: #4A5060; margin-top: 8px; } .meta { font-size: 14px; color: #4A5060; margin-top: 8px; } .cloze { font-weight: bold; color: #2340C8; }';

    const models = {
      [String(modelId)]: {
        id: modelId,
        name: 'Recall Trap',
        type: 0,
        mod: nowSec,
        usn: -1,
        sortf: 0,
        did: deckId,
        tmpls: [
          {
            name: 'Card 1',
            ord: 0,
            qfmt: '{{Front}}',
            afmt: '{{FrontSide}}\n\n<hr id="answer">\n\n{{Back}}',
            bqfmt: '',
            bafmt: '',
            did: null,
            bfont: '',
            bsize: 0,
          },
        ],
        flds: [
          {name: 'Front', ord: 0, sticky: false, rtl: false, font: 'Arial', size: 20},
          {name: 'Back', ord: 1, sticky: false, rtl: false, font: 'Arial', size: 20},
        ],
        css: cardCss,
        latexPre: '\\documentclass[12pt]{article}\n\\special{papersize=3in,5in}\n\\usepackage[utf8]{inputenc}\n\\usepackage{amssymb,amsmath}\n\\pagestyle{empty}\n\\setlength{\\parindent}{0in}\n\\begin{document}\n',
        latexPost: '\\end{document}',
        req: [[0, 'any', [0]]],
        tags: [],
        vers: [],
      },
      [String(clozeModelId)]: {
        id: clozeModelId,
        name: 'Recall Cloze',
        type: 1,
        mod: nowSec,
        usn: -1,
        sortf: 0,
        did: deckId,
        tmpls: [
          {
            name: 'Cloze',
            ord: 0,
            qfmt: '{{cloze:Text}}',
            afmt: '{{cloze:Text}}<br>\n<div class="meta">{{Back Extra}}</div>',
            bqfmt: '',
            bafmt: '',
            did: null,
            bfont: '',
            bsize: 0,
          },
        ],
        flds: [
          {name: 'Text', ord: 0, sticky: false, rtl: false, font: 'Arial', size: 20},
          {name: 'Back Extra', ord: 1, sticky: false, rtl: false, font: 'Arial', size: 20},
        ],
        css: cardCss,
        latexPre: '\\documentclass[12pt]{article}\n\\special{papersize=3in,5in}\n\\usepackage[utf8]{inputenc}\n\\usepackage{amssymb,amsmath}\n\\pagestyle{empty}\n\\setlength{\\parindent}{0in}\n\\begin{document}\n',
        latexPost: '\\end{document}',
        req: [[0, 'any', [0]]],
        tags: [],
        vers: [],
      },
    };

    const safeConcepts = Array.isArray(concepts) ? concepts : [];

    const decks = {
      '1': makeAnkiDeckEntry(1, 'Default', '', nowSec),
      [String(deckId)]: makeAnkiDeckEntry(
        deckId,
        deckName,
        'Exported from Recall — mock-test traps and high-yield revision prompts.',
        nowSec,
      ),
    };

    const subjectDeckIds = new Map();
    const activeDecks = [deckId];
    if (useSubdecks) {
      for (const c of safeConcepts) {
        if (!c || typeof c !== 'object') continue;
        const subject = (stripHtmlAndMarkup(c.subject || '') || 'General').replace(/::/g, ' - ');
        if (subjectDeckIds.has(subject)) continue;
        const subName = `${deckName}::${subject}`;
        let subId = deterministicSubdeckId(subName);
        while (decks[String(subId)] && decks[String(subId)].name !== subName) {
          subId++;
        }
        subjectDeckIds.set(subject, subId);
        decks[String(subId)] = makeAnkiDeckEntry(
          subId,
          subName,
          `Recall ${subject} study cards.`,
          nowSec,
        );
        activeDecks.push(subId);
      }
    }

    const dconf = {
      '1': {
        id: 1,
        name: 'Default',
        mod: 0,
        usn: 0,
        maxTaken: 60,
        autoplay: true,
        timer: 0,
        replayq: true,
        new: {bury: false, delays: [1, 10], initialFactor: 2500, ints: [1, 4, 0], order: 1, perDay: 20},
        rev: {bury: false, ease4: 1.3, ivlFct: 1, maxIvl: 36500, perDay: 200, hardFactor: 1.2},
        lapse: {delays: [10], leechAction: 1, leechFails: 8, minInt: 1, mult: 0},
      },
    };

    const conf = {
      activeDecks,
      curDeck: deckId,
      newSpread: 0,
      collapseTime: 1200,
      timeLim: 0,
      estTimes: true,
      dueCounts: true,
      curModel: String(modelId),
      nextPos: safeConcepts.length + 1,
      sortType: 'noteFld',
      sortBackwards: false,
      addToCur: true,
    };

    db.prepare(
      'INSERT INTO col (id, crt, mod, scm, ver, dty, usn, ls, conf, models, decks, dconf, tags) VALUES (1, ?, ?, ?, 11, 0, 0, 0, ?, ?, ?, ?, ?)',
    ).run(
      nowSec,
      nowMs,
      nowMs,
      JSON.stringify(conf),
      JSON.stringify(models),
      JSON.stringify(decks),
      JSON.stringify(dconf),
      '{}',
    );

    const insertNote = db.prepare(
      'INSERT INTO notes (id, guid, mid, mod, usn, tags, flds, sfld, csum, flags, data) VALUES (?, ?, ?, ?, -1, ?, ?, ?, ?, 0, ?)',
    );
    const insertCard = db.prepare(
      'INSERT INTO cards (id, nid, did, ord, mod, usn, type, queue, due, ivl, factor, reps, lapses, left, odue, odid, flags, data) VALUES (?, ?, ?, ?, ?, -1, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, ?)',
    );

    const SOURCE_LABELS = {
      traps: 'Logged trap',
      confident_miss: 'Sure but wrong',
      wrong: 'Wrong answer',
      saved: 'Saved bookmark',
      noted: 'Personal note',
    };

    const truncateText = (value, maxLen) => {
      const clean = stripHtmlAndMarkup(value || '');
      if (!clean || clean.length <= maxLen) return clean;
      return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
    };

    const formatMultilinePlainHtml = (value) => {
      const clean = stripHtmlAndMarkup(String(value || '').replace(/\r\n?/g, '\n'), {keepCloze: true})
        .trim();
      if (!clean) return '';
      return escapeHtml(clean);
    };

    const extractClozeOrdinals = (text) => {
      const seen = new Set();
      const re = /\{\{c([1-9][0-9]*)::([^}]+?)\}\}/g;
      let m;
      while ((m = re.exec(text)) !== null) {
        const n = Number.parseInt(m[1], 10);
        if (Number.isFinite(n) && n >= 1) seen.add(n - 1);
      }
      const list = Array.from(seen).sort((a, b) => a - b);
      return list.length > 0 ? list : [0];
    };

    let nextIdOffset = 1;
    let nextDuePos = 1;

    for (let i = 0; i < safeConcepts.length; i++) {
      const c = safeConcepts[i];
      if (!c || typeof c !== 'object') continue;
      const isFlashcard = c.kind === 'flashcard';
      const isQuestion = !isFlashcard && (c.kind === 'question' || (typeof c.itemId === 'string' && c.itemId.length > 0 && c.kind !== 'concept'));
      const title = stripHtmlAndMarkup(c.title || '') || (isQuestion ? 'QBank question' : 'Untitled concept');
      const subject = stripHtmlAndMarkup(c.subject || '') || 'General';
      const subjectTag = formatTagSlug(subject);
      const rawSources = Array.isArray(c.sources) ? c.sources.filter((s) => typeof s === 'string' && s.trim()) : [];
      const rawBookmarkTags = Array.isArray(c.bookmarkTags)
        ? c.bookmarkTags.filter((t) => typeof t === 'string' && t.trim())
        : [];

      let frontHtml;
      let backHtml;
      let sfld;
      let guidSeed;
      let activeModelId = modelId;
      let cardOrdinals = [0];
      const tagList = ['recall', subjectTag ? `subject::${subjectTag}` : ''];

      if (isFlashcard) {
        const isCloze = c.cardType === 'cloze';
        const rawFront = String(c.front || '').replace(/\r\n?/g, '\n');
        const rawBack = String(c.back || '').replace(/\r\n?/g, '\n');
        const safeFrontLines = rawFront
          .split('\n')
          .map((line) => formatMultilinePlainHtml(line))
          .join('<br>');
        const safeBackLines = rawBack
          .split('\n')
          .map((line) => formatMultilinePlainHtml(line))
          .join('<br>');

        if (isCloze) {
          activeModelId = clozeModelId;
          frontHtml = safeFrontLines;
          const backParts = [
            safeBackLines ? `<div>${safeBackLines}</div>` : '',
            c.title ? `<div class="meta">Source: ${escapeHtml(title)} (${escapeHtml(subject)})</div>` : '',
          ].filter(Boolean);
          backHtml = backParts.join('');
          cardOrdinals = extractClozeOrdinals(stripHtmlAndMarkup(rawFront, {keepCloze: true}));
          tagList.push('type::cloze');
        } else {
          frontHtml = safeFrontLines;
          const backParts = [
            safeBackLines ? `<div>${safeBackLines}</div>` : '',
            c.title ? `<div class="meta">Source: ${escapeHtml(title)} (${escapeHtml(subject)})</div>` : '',
          ].filter(Boolean);
          backHtml = backParts.join('');
          tagList.push('type::basic');
        }

        sfld = truncateText(rawFront, 140) || title;
        guidSeed = c.cardId
          ? `recall:flashcard:${String(c.cardId)}`
          : `recall:flashcard:${subject}:${sfld}:${i}`;
      } else if (isQuestion) {
        const stemSummary = truncateText(c.stem || '', 320);
        const correctAnswer = truncateText(c.correctAnswer || '', 260);
        const explanation = truncateText(c.explanation || c.rationale || '', 480);
        const personalNote = truncateText(c.personalNote || '', 400);
        const poolLabels = rawSources
          .map((s) => SOURCE_LABELS[s] || s)
          .filter(Boolean);

        frontHtml = [
          `<div class="subject">${escapeHtml(subject)}</div>`,
          `<div><strong>${escapeHtml(title)}</strong></div>`,
          stemSummary ? `<div class="prompt">${escapeHtml(stemSummary)}</div>` : '',
        ].filter(Boolean).join('');

        const backParts = [
          correctAnswer ? `<div><strong>Answer:</strong> ${escapeHtml(correctAnswer)}</div>` : `<div><strong>${escapeHtml(title)}</strong> (${escapeHtml(subject)})</div>`,
          explanation ? `<div class="meta"><strong>Takeaway:</strong> ${escapeHtml(explanation)}</div>` : '',
          personalNote ? `<div class="meta"><strong>Personal note:</strong> ${escapeHtml(personalNote)}</div>` : '',
          poolLabels.length > 0 ? `<div class="meta">Pools: ${escapeHtml(poolLabels.join(' · '))}</div>` : '',
        ].filter(Boolean);
        backHtml = backParts.join('');

        sfld = stemSummary ? `${title} — ${stemSummary.slice(0, 120)}` : title;
        guidSeed = c.itemId
          ? `recall:question:${String(c.itemId)}`
          : `recall:question:${subject}:${title}:${i}`;
      } else {
        const timesLogged = Math.max(0, Math.floor(Number(c.timesLogged ?? 1) || 0));
        const sureCorrect = Math.max(0, Math.floor(Number(c.sureCorrect ?? 0) || 0));
        const statusLabel = c.clearedAt ? 'Cleared' : 'Open trap';
        const rationale = truncateText(c.rationale || '', 480);
        const personalNote = truncateText(c.personalNote || '', 400);

        frontHtml = `<div class="subject">${escapeHtml(subject)}</div><div><strong>${escapeHtml(title)}</strong></div><div class="prompt">Recall the key distinction, classic presentation, and exam trap for this concept.</div>`;
        const backParts = [
          `<div><strong>${escapeHtml(title)}</strong> (${escapeHtml(subject)})</div>`,
          rationale ? `<div class="meta">${escapeHtml(rationale)}</div>` : '',
          personalNote ? `<div class="meta"><strong>Personal note:</strong> ${escapeHtml(personalNote)}</div>` : '',
          `<div class="meta">Status: ${escapeHtml(statusLabel)} · Logged ${timesLogged}× · Sure-correct: ${sureCorrect}/2</div>`,
        ].filter(Boolean);
        backHtml = backParts.join('');

        const statusTag = c.clearedAt ? 'status::cleared' : 'status::open_trap';
        tagList.push(statusTag);

        sfld = title;
        guidSeed = c.conceptId
          ? `recall:concept:${String(c.conceptId)}`
          : `recall:concept:${subject}:${title}:${i}`;
      }

      const seenExtraTags = new Set(tagList.filter(Boolean));
      for (const src of rawSources) {
        const slug = formatTagSlug(src);
        const tag = slug ? `source::${slug}` : '';
        if (tag && !seenExtraTags.has(tag)) {
          seenExtraTags.add(tag);
          tagList.push(tag);
        }
      }
      for (const btag of rawBookmarkTags) {
        const slug = formatTagSlug(btag);
        const tag = slug ? `bookmark::${slug}` : '';
        if (tag && !seenExtraTags.has(tag)) {
          seenExtraTags.add(tag);
          tagList.push(tag);
        }
      }

      const tagsField = ` ${tagList.filter(Boolean).join(' ')} `;

      const noteId = nowMs + nextIdOffset++;
      const guid = ankiGuid(guidSeed);
      const flds = `${frontHtml}\x1f${backHtml}`;
      const csum = ankiChecksum(sfld);

      const cardDeckId = useSubdecks
        ? (subjectDeckIds.get(subject.replace(/::/g, ' - ')) ?? deckId)
        : deckId;

      insertNote.run(noteId, guid, activeModelId, nowSec, tagsField, flds, sfld, csum, '');
      for (const ord of cardOrdinals) {
        const cardId = nowMs + nextIdOffset++;
        const sched = resolveCardSchedule(c, nextDuePos - 1, nowMs, preserveSchedule);
        nextDuePos += 1;
        insertCard.run(
          cardId,
          noteId,
          cardDeckId,
          ord,
          nowSec,
          sched.type,
          sched.queue,
          sched.due,
          sched.ivl,
          sched.factor,
          sched.reps,
          sched.lapses,
          '',
        );
      }
    }

    db.exec('COMMIT;');
    db.close();
    db = null;

    const sqliteBytes = await readFile(dbPath);
    const mediaBytes = Buffer.from('{}', 'utf8');
    return await createZipBuffer([
      {name: 'collection.anki2', data: sqliteBytes},
      {name: 'media', data: mediaBytes},
    ]);
  } finally {
    try {
      db?.close();
    } catch {
      // ignore close errors
    }
    await rm(workDir, {recursive: true, force: true});
  }
}

function toTransferableArrayBuffer(buf) {
  if (buf.byteOffset === 0 && buf.byteLength === buf.buffer.byteLength) {
    return buf.buffer;
  }
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

// ---------- Worker message loop ----------

if (!isMainThread && parentPort) {
  parentPort.on('message', async (msg) => {
    const {id, op} = msg;
    const reportWorkDir = (workDir) => {
      parentPort.postMessage({type: 'workDir', id, workDir});
    };
    try {
      if (op === 'parse') {
        const parsed = await parseApkgInWorker(msg.buffer, msg.maxRows, reportWorkDir);
        parentPort.postMessage({type: 'result', id, ok: true, data: parsed});
        return;
      }
      if (op === 'build') {
        const concepts = msg.conceptsJsonBuffer
          ? JSON.parse(Buffer.from(msg.conceptsJsonBuffer).toString('utf8'))
          : msg.concepts;
        const zipBuf = await buildApkgInWorker(concepts, msg.options, reportWorkDir);
        const ab = toTransferableArrayBuffer(zipBuf);
        parentPort.postMessage({type: 'result', id, ok: true, data: ab}, [ab]);
        return;
      }
      throw new Error(`Unknown Anki worker operation: ${String(op)}`);
    } catch (err) {
      if (err?.isApkgError) {
        parentPort.postMessage({
          type: 'result',
          id,
          ok: false,
          error: {
            isApkgError: true,
            code: err.code,
            message: err.message,
            recovery: err.recovery,
          },
        });
        return;
      }
      parentPort.postMessage({
        type: 'result',
        id,
        ok: false,
        error: {
          isApkgError: false,
          message: err instanceof Error ? err.message : String(err),
        },
      });
    }
  });
}
