// Server-side Anki .apkg packaged deck reader and writer using Node built-ins
// (node:sqlite, node:zlib, node:crypto, node:fs/promises, node:os, node:util). Zero external dependencies.

import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import { Worker } from "node:worker_threads";
import { deflateRaw, inflateRaw } from "node:zlib";
import {
  MAX_APKG_BYTES,
  MAX_IMPORT_ROWS,
  stripHtmlAndMarkup,
} from "./bulk-import.ts";
import type { ParsedImportRow } from "./bulk-import.ts";

const deflateRawAsync = promisify(deflateRaw);
const inflateRawAsync = promisify(inflateRaw);

const MAX_DECOMPRESSED_BYTES = 30 * 1024 * 1024; // 30 MB zip-bomb guard
const ZSTD_MAGIC = [0x28, 0xb5, 0x2f, 0xfd];

export type ApkgErrorCode =
  | "FILE_TOO_LARGE"
  | "INVALID_ZIP"
  | "UNSUPPORTED_COMPRESSION"
  | "MISSING_COLLECTION"
  | "INVALID_DATABASE"
  | "EMPTY_DECK";

export class ApkgError extends Error {
  code: ApkgErrorCode;
  recovery: string;
  constructor(code: ApkgErrorCode, message: string, recovery: string) {
    super(message);
    this.name = "ApkgError";
    this.code = code;
    this.recovery = recovery;
  }
}

export type ApkgExportConcept = {
  conceptId?: string;
  title: string;
  subject: string;
  timesLogged?: number;
  sureCorrect?: number;
  clearedAt?: string | null;
  rationale?: string | null;
};

export type ParsedApkgDeck = {
  deckName: string;
  cards: ParsedImportRow[];
  totalFound: number;
  truncated: boolean;
};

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

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function hasZstdMagic(buf: Uint8Array): boolean {
  return (
    buf.length >= 4 &&
    buf[0] === ZSTD_MAGIC[0] &&
    buf[1] === ZSTD_MAGIC[1] &&
    buf[2] === ZSTD_MAGIC[2] &&
    buf[3] === ZSTD_MAGIC[3]
  );
}

type ZipFileEntry = {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
};

function readZipDirectory(buf: Buffer): ZipFileEntry[] {
  // Find End of Central Directory record (0x06054b50) scanning backwards from the end.
  const minOffset = Math.max(0, buf.length - 65557);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new ApkgError(
      "INVALID_ZIP",
      "This file is not a valid Anki .apkg archive.",
      "Re-export the deck from Anki as a legacy .apkg package or as a tab-separated text file (.tsv / .txt).",
    );
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = buf.readUInt32LE(eocdOffset + 16);
  if (centralDirOffset >= buf.length) {
    throw new ApkgError(
      "INVALID_ZIP",
      "This .apkg archive appears truncated or corrupted.",
      "Re-export the deck from Anki or export notes as a .tsv text file.",
    );
  }

  const entries: ZipFileEntry[] = [];
  let offset = centralDirOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== 0x02014b50) {
      throw new ApkgError(
        "INVALID_ZIP",
        "This .apkg archive has a malformed directory header.",
        "Re-export the deck from Anki or export notes as a .tsv text file.",
      );
    }
    const method = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const uncompressedSize = buf.readUInt32LE(offset + 24);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localHeaderOffset = buf.readUInt32LE(offset + 42);
    const name = buf
      .subarray(offset + 46, offset + 46 + nameLen)
      .toString("utf8");

    entries.push({
      name,
      method,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function extractZipEntry(
  buf: Buffer,
  entry: ZipFileEntry,
): Promise<Buffer> {
  if (entry.uncompressedSize > MAX_DECOMPRESSED_BYTES) {
    throw new ApkgError(
      "FILE_TOO_LARGE",
      "The Anki database inside this .apkg exceeds the 30 MB uncompressed limit.",
      "Export a smaller filtered deck or export notes as a .tsv text file.",
    );
  }
  const lh = entry.localHeaderOffset;
  if (lh + 30 > buf.length || buf.readUInt32LE(lh) !== 0x04034b50) {
    throw new ApkgError(
      "INVALID_ZIP",
      "This .apkg archive has a corrupted file entry.",
      "Re-export the deck from Anki or export notes as a .tsv text file.",
    );
  }
  const nameLen = buf.readUInt16LE(lh + 26);
  const extraLen = buf.readUInt16LE(lh + 28);
  const dataStart = lh + 30 + nameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > buf.length) {
    throw new ApkgError(
      "INVALID_ZIP",
      "This .apkg archive is incomplete.",
      "Re-export the deck from Anki or export notes as a .tsv text file.",
    );
  }
  const raw = buf.subarray(dataStart, dataEnd);

  if (entry.method === 0) {
    return Buffer.from(raw);
  }
  if (entry.method === 8) {
    const out = await inflateRawAsync(raw, {
      maxOutputLength: MAX_DECOMPRESSED_BYTES,
    });
    return out;
  }
  if (entry.method === 93) {
    throw new ApkgError(
      "UNSUPPORTED_COMPRESSION",
      "This .apkg uses zstd compression, which is not supported directly.",
      'In Anki Desktop, export with "Support older Anki versions" checked (legacy .apkg) or export as "Notes in Plain Text (.txt / .tsv)".',
    );
  }
  throw new ApkgError(
    "UNSUPPORTED_COMPRESSION",
    `Unsupported ZIP compression method (${entry.method}) inside this .apkg.`,
    'In Anki Desktop, export with "Support older Anki versions" checked (legacy .apkg) or export as a .tsv text file.',
  );
}

export async function createZipBuffer(
  files: { name: string; data: Buffer }[],
): Promise<Buffer> {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, "utf8");
    const crc = crc32(file.data);
    const compressed = await deflateRawAsync(file.data);
    const useDeflate = compressed.length < file.data.length;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? compressed : file.data;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x5421, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(file.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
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

const SQLITE_HEADER = "SQLite format 3\0";
const MAX_SCHEMA_OBJECTS = 256;
const NOTE_SCAN_MIN = 500;
const NOTE_SCAN_MAX = 1000;
const MAX_CARD_SCAN_ROWS = 2000;
const DEFAULT_PARSE_TIMEOUT_MS = 4000;

export type ParseApkgOptions = {
  isolate?: boolean;
  timeoutMs?: number;
};

type RawNoteRow = {
  nid: number;
  flds: string;
  sfld: string | number | null;
  tags: string;
};

type RawCardAggregate = {
  nid: number;
  due: number | null;
  ivl: number | null;
  reps: number | null;
  lapses: number | null;
};

type SqliteReadResult = {
  colDecks: string | null;
  noteRows: RawNoteRow[];
  cardStats: Record<string, RawCardAggregate>;
};

function hasLeadingIndexOnColumn(
  db: DatabaseSync,
  tableName: string,
  columnName: string,
): boolean {
  const targetCol = columnName.toLowerCase();
  const tableInfo = db
    .prepare(`PRAGMA table_info("${tableName}")`)
    .all() as Array<{
    name?: string;
    type?: string;
    pk?: number;
  }>;
  const pkCols = tableInfo.filter((col) => Number(col.pk ?? 0) > 0);
  if (
    pkCols.length === 1 &&
    String(pkCols[0].name ?? "").toLowerCase() === targetCol &&
    String(pkCols[0].type ?? "").toUpperCase() === "INTEGER"
  ) {
    return true;
  }

  const indexes = db
    .prepare(`PRAGMA index_list("${tableName}")`)
    .all() as Array<{
    name?: string;
    partial?: number;
  }>;
  for (const idx of indexes) {
    if (Number(idx.partial ?? 0) !== 0) continue;
    const idxName = String(idx.name ?? "");
    if (!idxName) continue;
    const escapedIdx = idxName.replace(/"/g, '""');
    const cols = db
      .prepare(`PRAGMA index_info("${escapedIdx}")`)
      .all() as Array<{
      seqno?: number;
      name?: string;
    }>;
    const leading = cols.find((c) => Number(c.seqno ?? -1) === 0);
    if (leading && String(leading.name ?? "").toLowerCase() === targetCol) {
      return true;
    }
  }
  return false;
}

function readAnkiSqliteSync(
  dbPath: string,
  noteScanLimit: number,
  cardScanLimit: number,
): SqliteReadResult {
  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
    db.exec("PRAGMA query_only = ON; PRAGMA trusted_schema = OFF;");

    const schemaRows = db
      .prepare("SELECT type, name, sql FROM sqlite_master LIMIT ?")
      .all(MAX_SCHEMA_OBJECTS) as Array<{
      type?: string;
      name?: string;
      sql?: string | null;
    }>;

    if (schemaRows.length >= MAX_SCHEMA_OBJECTS) {
      throw new ApkgError(
        "INVALID_DATABASE",
        "The Anki database inside this .apkg has an unexpectedly large schema.",
        'Re-export the deck from Anki with "Support older Anki versions" checked, or export as a .tsv text file.',
      );
    }

    const tableNames = new Set<string>();
    for (const entry of schemaRows) {
      const type = String(entry.type ?? "").toLowerCase();
      const name = String(entry.name ?? "").toLowerCase();
      const sql = String(entry.sql ?? "");

      if (type === "view" || type === "trigger") {
        throw new ApkgError(
          "INVALID_DATABASE",
          "The Anki database inside this .apkg contains unsupported views or triggers.",
          'Re-export the deck from Anki with "Support older Anki versions" checked, or export as a .tsv text file.',
        );
      }
      if (type === "table" && /^\s*create\s+virtual\s+table\b/i.test(sql)) {
        throw new ApkgError(
          "INVALID_DATABASE",
          "The Anki database inside this .apkg contains unsupported virtual tables.",
          'Re-export the deck from Anki with "Support older Anki versions" checked, or export as a .tsv text file.',
        );
      }
      if (
        (name === "notes" || name === "cards" || name === "col") &&
        type !== "table"
      ) {
        throw new ApkgError(
          "INVALID_DATABASE",
          "The Anki database inside this .apkg has an invalid table structure.",
          'Re-export the deck from Anki with "Support older Anki versions" checked, or export as a .tsv text file.',
        );
      }
      if (type === "table") {
        tableNames.add(name);
      }
    }

    if (!tableNames.has("notes")) {
      throw new ApkgError(
        "INVALID_DATABASE",
        "The Anki database inside this .apkg is missing the required notes table.",
        'Re-export the deck from Anki with "Support older Anki versions" checked, or export as a .tsv text file.',
      );
    }

    const hasColTable = tableNames.has("col");
    const hasCardsTable = tableNames.has("cards");

    let colDecks: string | null = null;
    if (hasColTable) {
      try {
        const colRow = db.prepare("SELECT decks FROM col LIMIT 1").get() as
          | { decks?: string }
          | undefined;
        if (typeof colRow?.decks === "string") {
          colDecks = colRow.decks;
        }
      } catch {
        // Deck metadata is optional; fall back to default name.
      }
    }

    const notesIndexedOnId = hasLeadingIndexOnColumn(db, "notes", "id");
    const noteSql = notesIndexedOnId
      ? "SELECT id AS nid, flds, sfld, tags FROM notes ORDER BY id ASC LIMIT ?"
      : "SELECT id AS nid, flds, sfld, tags FROM notes LIMIT ?";

    const noteRows: RawNoteRow[] = [];
    for (const raw of db.prepare(noteSql).iterate(noteScanLimit + 1)) {
      const r = raw as {
        nid: number;
        flds: string;
        sfld: string | number | null;
        tags: string;
      };
      noteRows.push({
        nid: Number(r.nid),
        flds: String(r.flds ?? ""),
        sfld: r.sfld ?? null,
        tags: String(r.tags ?? ""),
      });
    }
    if (!notesIndexedOnId && noteRows.length > 1) {
      noteRows.sort((a, b) => a.nid - b.nid);
    }

    const cardStats: Record<string, RawCardAggregate> = {};
    if (hasCardsTable && noteRows.length > 0) {
      try {
        const noteIds = Array.from(
          new Set(
            noteRows.map((r) => r.nid).filter((id) => Number.isFinite(id)),
          ),
        );
        if (noteIds.length > 0) {
          const placeholders = noteIds.map(() => "?").join(", ");
          const cardsIndexedOnNid = hasLeadingIndexOnColumn(db, "cards", "nid");
          const effectiveCardLimit = Math.min(
            cardScanLimit,
            Math.max(noteIds.length * 10, 500),
          );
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
          const params = cardsIndexedOnNid
            ? [...noteIds, effectiveCardLimit]
            : [effectiveCardLimit, ...noteIds];
          for (const raw of db.prepare(cardSql).iterate(...params)) {
            const c = raw as {
              nid: number;
              due: number | null;
              ivl: number | null;
              reps: number | null;
              lapses: number | null;
            };
            cardStats[String(c.nid)] = {
              nid: Number(c.nid),
              due: typeof c.due === "number" ? c.due : null,
              ivl: typeof c.ivl === "number" ? c.ivl : null,
              reps: typeof c.reps === "number" ? c.reps : null,
              lapses: typeof c.lapses === "number" ? c.lapses : null,
            };
          }
        }
      } catch {
        // Card review metadata is optional; fall back to null reviewMeta values.
      }
    }

    return { colDecks, noteRows, cardStats };
  } finally {
    try {
      db?.close();
    } catch {
      // ignore close errors
    }
  }
}

const SQLITE_WORKER_SCRIPT = `
'use strict';
const {parentPort, workerData} = require('node:worker_threads');
const {DatabaseSync} = require('node:sqlite');

const RECOVERY = 'Re-export the deck from Anki with "Support older Anki versions" checked, or export as a .tsv text file.';

function hasLeadingIndexOnColumn(db, tableName, columnName) {
  const targetCol = columnName.toLowerCase();
  const tableInfo = db.prepare('PRAGMA table_info("' + tableName + '")').all();
  const pkCols = tableInfo.filter((col) => Number(col.pk ?? 0) > 0);
  if (
    pkCols.length === 1 &&
    String(pkCols[0].name ?? '').toLowerCase() === targetCol &&
    String(pkCols[0].type ?? '').toUpperCase() === 'INTEGER'
  ) {
    return true;
  }
  const indexes = db.prepare('PRAGMA index_list("' + tableName + '")').all();
  for (const idx of indexes) {
    if (Number(idx.partial ?? 0) !== 0) continue;
    const idxName = String(idx.name ?? '');
    if (!idxName) continue;
    const escapedIdx = idxName.replace(/"/g, '""');
    const cols = db.prepare('PRAGMA index_info("' + escapedIdx + '")').all();
    const leading = cols.find((c) => Number(c.seqno ?? -1) === 0);
    if (leading && String(leading.name ?? '').toLowerCase() === targetCol) {
      return true;
    }
  }
  return false;
}

function run() {
  let db = null;
  try {
    const {dbPath, noteScanLimit, cardScanLimit, maxSchemaObjects} = workerData;
    db = new DatabaseSync(dbPath, {readOnly: true});
    db.exec('PRAGMA query_only = ON; PRAGMA trusted_schema = OFF;');

    const schemaRows = db.prepare('SELECT type, name, sql FROM sqlite_master LIMIT ?').all(maxSchemaObjects);
    if (schemaRows.length >= maxSchemaObjects) {
      parentPort.postMessage({
        ok: false,
        code: 'INVALID_DATABASE',
        message: 'The Anki database inside this .apkg has an unexpectedly large schema.',
        recovery: RECOVERY,
      });
      return;
    }

    const tableNames = new Set();
    for (const entry of schemaRows) {
      const type = String(entry.type ?? '').toLowerCase();
      const name = String(entry.name ?? '').toLowerCase();
      const sql = String(entry.sql ?? '');
      if (type === 'view' || type === 'trigger') {
        parentPort.postMessage({
          ok: false,
          code: 'INVALID_DATABASE',
          message: 'The Anki database inside this .apkg contains unsupported views or triggers.',
          recovery: RECOVERY,
        });
        return;
      }
      if (type === 'table' && /^\\s*create\\s+virtual\\s+table\\b/i.test(sql)) {
        parentPort.postMessage({
          ok: false,
          code: 'INVALID_DATABASE',
          message: 'The Anki database inside this .apkg contains unsupported virtual tables.',
          recovery: RECOVERY,
        });
        return;
      }
      if ((name === 'notes' || name === 'cards' || name === 'col') && type !== 'table') {
        parentPort.postMessage({
          ok: false,
          code: 'INVALID_DATABASE',
          message: 'The Anki database inside this .apkg has an invalid table structure.',
          recovery: RECOVERY,
        });
        return;
      }
      if (type === 'table') {
        tableNames.add(name);
      }
    }

    if (!tableNames.has('notes')) {
      parentPort.postMessage({
        ok: false,
        code: 'INVALID_DATABASE',
        message: 'The Anki database inside this .apkg is missing the required notes table.',
        recovery: RECOVERY,
      });
      return;
    }

    let colDecks = null;
    if (tableNames.has('col')) {
      try {
        const colRow = db.prepare('SELECT decks FROM col LIMIT 1').get();
        if (typeof colRow?.decks === 'string') {
          colDecks = colRow.decks;
        }
      } catch {}
    }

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
          const effectiveCardLimit = Math.min(cardScanLimit, Math.max(noteIds.length * 10, 500));
          const cardSql = cardsIndexedOnNid
            ? 'SELECT nid, MIN(due) AS due, MAX(ivl) AS ivl, MAX(reps) AS reps, MAX(lapses) AS lapses FROM (SELECT nid, due, ivl, reps, lapses FROM cards WHERE nid IN (' + placeholders + ') LIMIT ?) GROUP BY nid'
            : 'SELECT nid, MIN(due) AS due, MAX(ivl) AS ivl, MAX(reps) AS reps, MAX(lapses) AS lapses FROM (SELECT nid, due, ivl, reps, lapses FROM cards LIMIT ?) WHERE nid IN (' + placeholders + ') GROUP BY nid';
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
      } catch {}
    }

    parentPort.postMessage({ok: true, result: {colDecks, noteRows, cardStats}});
  } catch {
    parentPort.postMessage({
      ok: false,
      code: 'INVALID_DATABASE',
      message: 'Could not read the Anki database inside this .apkg file.',
      recovery: RECOVERY,
    });
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

run();
`;

function readAnkiSqliteInWorker(
  dbPath: string,
  noteScanLimit: number,
  cardScanLimit: number,
  timeoutMs: number,
): Promise<SqliteReadResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(SQLITE_WORKER_SCRIPT, {
      eval: true,
      workerData: {
        dbPath,
        noteScanLimit,
        cardScanLimit,
        maxSchemaObjects: MAX_SCHEMA_OBJECTS,
      },
    });

    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };

    const timer = setTimeout(
      () => {
        if (settled) return;
        settled = true;
        void worker.terminate().finally(() => {
          reject(
            new ApkgError(
              "INVALID_DATABASE",
              "Parsing this .apkg database took too long and was stopped.",
              "Export a smaller deck from Anki or export notes as a .tsv text file.",
            ),
          );
        });
      },
      Math.max(1, timeoutMs),
    );

    worker.on(
      "message",
      (
        msg:
          | { ok: true; result: SqliteReadResult }
          | {
              ok: false;
              code: ApkgErrorCode;
              message: string;
              recovery: string;
            },
      ) => {
        finish(() => {
          if (msg.ok) {
            resolve(msg.result);
          } else {
            reject(new ApkgError(msg.code, msg.message, msg.recovery));
          }
        });
      },
    );

    worker.on("error", () => {
      finish(() => {
        reject(
          new ApkgError(
            "INVALID_DATABASE",
            "Could not read the Anki database inside this .apkg file.",
            'Re-export the deck from Anki with "Support older Anki versions" checked, or export as a .tsv text file.',
          ),
        );
      });
    });

    worker.on("exit", (code) => {
      if (!settled) {
        finish(() => {
          reject(
            new ApkgError(
              "INVALID_DATABASE",
              code === 0
                ? "Could not read the Anki database inside this .apkg file."
                : "The Anki database parser stopped unexpectedly.",
              'Re-export the deck from Anki with "Support older Anki versions" checked, or export as a .tsv text file.',
            ),
          );
        });
      }
    });
  });
}

/**
 * Parses an Anki .apkg archive buffer into sanitized card rows with tags and optional review metadata.
 */
export async function parseApkgBuffer(
  buffer: Buffer,
  maxRows = MAX_IMPORT_ROWS,
  options: ParseApkgOptions = {},
): Promise<ParsedApkgDeck> {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new ApkgError(
      "INVALID_ZIP",
      "The uploaded .apkg file is empty.",
      "Choose a non-empty .apkg or .tsv file exported from Anki.",
    );
  }
  if (buffer.length > MAX_APKG_BYTES) {
    throw new ApkgError(
      "FILE_TOO_LARGE",
      "This .apkg file exceeds the 10 MB limit.",
      "Export a single deck without media, or export notes as a .tsv text file (up to 1 MB).",
    );
  }

  const entries = readZipDirectory(buffer);
  const byName = new Map(entries.map((e) => [e.name, e]));

  // Prefer collection.anki21 (Anki 2.1 uncompressed SQLite) or collection.anki2 (Anki 2.0/legacy).
  const dbEntry =
    byName.get("collection.anki21") ?? byName.get("collection.anki2");
  const hasAnki21b = byName.has("collection.anki21b");
  const hasZstdOnly = hasAnki21b && !dbEntry;

  if (hasZstdOnly) {
    throw new ApkgError(
      "UNSUPPORTED_COMPRESSION",
      "This .apkg uses Anki 2.1.50+ zstd-compressed format (collection.anki21b), which is not supported directly.",
      'In Anki Desktop, choose Export → Anki Deck Package (.apkg) with "Support older Anki versions" checked, or export as "Notes in Plain Text (.txt / .tsv)".',
    );
  }
  if (!dbEntry) {
    throw new ApkgError(
      "MISSING_COLLECTION",
      "No Anki collection database (collection.anki2 or collection.anki21) was found in this archive.",
      "Make sure you uploaded an Anki .apkg deck export, or export notes as a .tsv text file.",
    );
  }

  const dbBytes = await extractZipEntry(buffer, dbEntry);
  if (hasZstdMagic(dbBytes)) {
    throw new ApkgError(
      "UNSUPPORTED_COMPRESSION",
      "The database inside this .apkg is zstd-compressed.",
      'In Anki Desktop, export with "Support older Anki versions" checked (legacy .apkg) or export as a .tsv text file.',
    );
  }
  if (
    dbBytes.length < 100 ||
    dbBytes.subarray(0, 16).toString("utf8") !== SQLITE_HEADER
  ) {
    throw new ApkgError(
      "INVALID_DATABASE",
      "The collection database inside this .apkg is not a valid SQLite file.",
      "Re-export the deck from Anki or export notes as a .tsv text file.",
    );
  }

  const workDir = await mkdtemp(join(tmpdir(), "recall-apkg-read-"));
  const dbPath = join(workDir, "collection.anki2");

  try {
    await writeFile(dbPath, dbBytes);

    const cap = Math.max(0, Math.floor(maxRows));
    const noteScanLimit = Math.min(
      NOTE_SCAN_MAX,
      Math.max(cap + 1, cap * 5, NOTE_SCAN_MIN),
    );
    const { colDecks, noteRows, cardStats } = options.isolate
      ? await readAnkiSqliteInWorker(
          dbPath,
          noteScanLimit,
          MAX_CARD_SCAN_ROWS,
          options.timeoutMs ?? DEFAULT_PARSE_TIMEOUT_MS,
        )
      : readAnkiSqliteSync(dbPath, noteScanLimit, MAX_CARD_SCAN_ROWS);

    let deckName = "Anki import";
    if (colDecks) {
      try {
        const decksObj = JSON.parse(colDecks) as Record<
          string,
          { name?: string }
        >;
        const names = Object.values(decksObj)
          .map((d) => (typeof d?.name === "string" ? d.name.trim() : ""))
          .filter((n) => n && n.toLowerCase() !== "default");
        if (names[0])
          deckName = stripHtmlAndMarkup(names[0]).slice(0, 60) || "Anki import";
      } catch {
        // Deck metadata is optional; fall back to default name.
      }
    }

    const cards: ParsedImportRow[] = [];
    let totalFound = 0;
    let rowIdx = 0;
    const hasMoreBeyondScan = noteRows.length > noteScanLimit;

    for (const row of noteRows) {
      rowIdx++;
      const rawFlds = row.flds;
      const sepIdx = rawFlds.indexOf("\x1f");
      const rawFront = sepIdx === -1 ? rawFlds : rawFlds.slice(0, sepIdx);

      // Once preview capacity is filled, avoid sanitizing sfld/back/tags or allocating card objects.
      if (cards.length >= cap) {
        if (
          !hasAnki21b &&
          rawFront &&
          !/[<&[]/.test(rawFront) &&
          /[^\s\p{Cc}\p{Cf}]/u.test(rawFront)
        ) {
          totalFound++;
          continue;
        }
        const front = stripHtmlAndMarkup(rawFront);
        if (!front) continue;
        if (
          hasAnki21b &&
          /please update to the latest anki version/i.test(front)
        ) {
          throw new ApkgError(
            "UNSUPPORTED_COMPRESSION",
            "This .apkg was exported in Anki 2.1.50+ zstd format (collection.anki21b).",
            'In Anki Desktop, re-export with "Support older Anki versions" checked (legacy .apkg), or export as "Notes in Plain Text (.txt / .tsv)".',
          );
        }
        totalFound++;
        continue;
      }

      const front = stripHtmlAndMarkup(rawFront);
      if (!front) continue;
      // Skip Anki's built-in "Please update to the latest Anki version" stub card in anki21b fallbacks.
      if (
        hasAnki21b &&
        /please update to the latest anki version/i.test(front)
      ) {
        throw new ApkgError(
          "UNSUPPORTED_COMPRESSION",
          "This .apkg was exported in Anki 2.1.50+ zstd format (collection.anki21b).",
          'In Anki Desktop, re-export with "Support older Anki versions" checked (legacy .apkg), or export as "Notes in Plain Text (.txt / .tsv)".',
        );
      }

      totalFound++;
      const sortField = stripHtmlAndMarkup(String(row.sfld ?? ""));
      const rawBack =
        sepIdx === -1 ? "" : rawFlds.slice(sepIdx + 1).replace(/\x1f/g, " ");
      const back = stripHtmlAndMarkup(rawBack);
      const tags = row.tags.trim().split(/\s+/).filter(Boolean);
      const stats = cardStats[String(row.nid)];

      cards.push({
        rowIndex: rowIdx,
        rawText:
          sortField && sortField.length < front.length ? sortField : front,
        sortField: sortField || undefined,
        backText: back || undefined,
        questionNo: "",
        subjectHint: null,
        keyDisputed: false,
        tags,
        reviewMeta: {
          due: typeof stats?.due === "number" ? stats.due : null,
          intervalDays:
            typeof stats?.ivl === "number" && stats.ivl > 0 ? stats.ivl : null,
          reps: typeof stats?.reps === "number" ? stats.reps : null,
          lapses: typeof stats?.lapses === "number" ? stats.lapses : null,
        },
      });
    }

    if (totalFound === 0) {
      throw new ApkgError(
        "EMPTY_DECK",
        "No readable cards were found in this .apkg deck.",
        "Check that the deck contains text cards (image-only cards without text cannot be matched automatically).",
      );
    }

    return {
      deckName,
      cards,
      totalFound,
      truncated: totalFound > cap || hasMoreBeyondScan,
    };
  } catch (err) {
    if (err instanceof ApkgError) throw err;
    throw new ApkgError(
      "INVALID_DATABASE",
      "Could not read the Anki database inside this .apkg file.",
      'Re-export the deck from Anki with "Support older Anki versions" checked, or export as a .tsv text file.',
    );
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

// ---------- .apkg Writer ----------

function escapeHtml(text: string): string {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatTagSlug(value: string): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9:_-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function ankiChecksum(sfld: string): number {
  const hash = createHash("sha1").update(sfld, "utf8").digest("hex");
  return Number.parseInt(hash.slice(0, 8), 16);
}

function ankiGuid(seed: string): string {
  const hash = createHash("sha256").update(seed, "utf8").digest("base64url");
  return hash.slice(0, 10);
}

/**
 * Generates a valid packaged Anki .apkg buffer containing a SQLite collection.anki2
 * with structured front prompts, back rationales/summaries, and hierarchical recall/subject tags.
 */
export async function buildApkgBuffer(
  concepts: readonly ApkgExportConcept[],
  options: { deckName?: string; nowMs?: number } = {},
): Promise<Buffer> {
  const deckName =
    (options.deckName ?? "Recall Traps").trim() || "Recall Traps";
  const nowMs = options.nowMs ?? Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const deckId = 1700000000001;
  const modelId = 1700000000002;

  const workDir = await mkdtemp(join(tmpdir(), "recall-apkg-write-"));
  const dbPath = join(workDir, "collection.anki2");
  let db: DatabaseSync | null = null;

  try {
    db = new DatabaseSync(dbPath);
    // Ephemeral scratch DB: disable fsyncs and keep the rollback journal in memory.
    db.exec("PRAGMA synchronous = OFF; PRAGMA journal_mode = MEMORY;");
    db.exec("BEGIN;");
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

    const models = {
      [String(modelId)]: {
        id: modelId,
        name: "Recall Trap",
        type: 0,
        mod: nowSec,
        usn: -1,
        sortf: 0,
        did: deckId,
        tmpls: [
          {
            name: "Card 1",
            ord: 0,
            qfmt: "{{Front}}",
            afmt: '{{FrontSide}}\n\n<hr id="answer">\n\n{{Back}}',
            bqfmt: "",
            bafmt: "",
            did: null,
            bfont: "",
            bsize: 0,
          },
        ],
        flds: [
          {
            name: "Front",
            ord: 0,
            sticky: false,
            rtl: false,
            font: "Arial",
            size: 20,
          },
          {
            name: "Back",
            ord: 1,
            sticky: false,
            rtl: false,
            font: "Arial",
            size: 20,
          },
        ],
        css: '.card { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 18px; text-align: left; color: #15171C; background-color: #FFFFFF; line-height: 1.5; } .subject { font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; color: #4A5060; margin-bottom: 6px; } .prompt { font-size: 14px; color: #4A5060; margin-top: 8px; } .meta { font-size: 14px; color: #4A5060; margin-top: 8px; }',
        latexPre:
          "\\documentclass[12pt]{article}\n\\special{papersize=3in,5in}\n\\usepackage[utf8]{inputenc}\n\\usepackage{amssymb,amsmath}\n\\pagestyle{empty}\n\\setlength{\\parindent}{0in}\n\\begin{document}\n",
        latexPost: "\\end{document}",
        req: [[0, "any", [0]]],
        tags: [],
        vers: [],
      },
    };

    const decks = {
      "1": {
        id: 1,
        name: "Default",
        desc: "",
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
      },
      [String(deckId)]: {
        id: deckId,
        name: deckName,
        desc: "Exported from Recall — mock-test traps and high-yield revision prompts.",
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
      },
    };

    const dconf = {
      "1": {
        id: 1,
        name: "Default",
        mod: 0,
        usn: 0,
        maxTaken: 60,
        autoplay: true,
        timer: 0,
        replayq: true,
        new: {
          bury: false,
          delays: [1, 10],
          initialFactor: 2500,
          ints: [1, 4, 0],
          order: 1,
          perDay: 20,
        },
        rev: {
          bury: false,
          ease4: 1.3,
          ivlFct: 1,
          maxIvl: 36500,
          perDay: 200,
          hardFactor: 1.2,
        },
        lapse: {
          delays: [10],
          leechAction: 1,
          leechFails: 8,
          minInt: 1,
          mult: 0,
        },
      },
    };

    const conf = {
      activeDecks: [deckId],
      curDeck: deckId,
      newSpread: 0,
      collapseTime: 1200,
      timeLim: 0,
      estTimes: true,
      dueCounts: true,
      curModel: String(modelId),
      nextPos: concepts.length + 1,
      sortType: "noteFld",
      sortBackwards: false,
      addToCur: true,
    };

    db.prepare(
      "INSERT INTO col (id, crt, mod, scm, ver, dty, usn, ls, conf, models, decks, dconf, tags) VALUES (1, ?, ?, ?, 11, 0, 0, 0, ?, ?, ?, ?, ?)",
    ).run(
      nowSec,
      nowMs,
      nowMs,
      JSON.stringify(conf),
      JSON.stringify(models),
      JSON.stringify(decks),
      JSON.stringify(dconf),
      "{}",
    );

    const insertNote = db.prepare(
      "INSERT INTO notes (id, guid, mid, mod, usn, tags, flds, sfld, csum, flags, data) VALUES (?, ?, ?, ?, -1, ?, ?, ?, ?, 0, ?)",
    );
    const insertCard = db.prepare(
      "INSERT INTO cards (id, nid, did, ord, mod, usn, type, queue, due, ivl, factor, reps, lapses, left, odue, odid, flags, data) VALUES (?, ?, ?, 0, ?, -1, 0, 0, ?, 0, 0, 0, 0, 0, 0, 0, 0, ?)",
    );

    const safeConcepts = Array.isArray(concepts) ? concepts : [];
    for (let i = 0; i < safeConcepts.length; i++) {
      const c = safeConcepts[i];
      if (!c || typeof c !== "object") continue;
      const title = stripHtmlAndMarkup(c.title || "") || "Untitled concept";
      const subject = stripHtmlAndMarkup(c.subject || "") || "General";
      const timesLogged = Math.max(
        0,
        Math.floor(Number(c.timesLogged ?? 1) || 0),
      );
      const sureCorrect = Math.max(
        0,
        Math.floor(Number(c.sureCorrect ?? 0) || 0),
      );
      const statusLabel = c.clearedAt ? "Cleared" : "Open trap";
      const rationale = c.rationale ? stripHtmlAndMarkup(c.rationale) : "";

      const frontHtml = `<div class="subject">${escapeHtml(subject)}</div><div><strong>${escapeHtml(title)}</strong></div><div class="prompt">Recall the key distinction, classic presentation, and exam trap for this concept.</div>`;
      const backParts = [
        `<div><strong>${escapeHtml(title)}</strong> (${escapeHtml(subject)})</div>`,
        rationale ? `<div class="meta">${escapeHtml(rationale)}</div>` : "",
        `<div class="meta">Status: ${escapeHtml(statusLabel)} · Logged ${timesLogged}× · Sure-correct: ${sureCorrect}/2</div>`,
      ].filter(Boolean);
      const backHtml = backParts.join("");

      const subjectTag = formatTagSlug(subject);
      const statusTag = c.clearedAt ? "status::cleared" : "status::open_trap";
      const tagList = [
        "recall",
        subjectTag ? `subject::${subjectTag}` : "",
        statusTag,
      ].filter(Boolean);
      const tagsField = ` ${tagList.join(" ")} `;

      const noteId = nowMs + i * 2 + 1;
      const cardId = nowMs + i * 2 + 2;
      const guid = ankiGuid(`${c.conceptId ?? title}:${i}:${randomUUID()}`);
      const flds = `${frontHtml}\x1f${backHtml}`;
      const sfld = title;
      const csum = ankiChecksum(sfld);

      insertNote.run(
        noteId,
        guid,
        modelId,
        nowSec,
        tagsField,
        flds,
        sfld,
        csum,
        "",
      );
      insertCard.run(cardId, noteId, deckId, nowSec, i + 1, "");
    }

    db.exec("COMMIT;");
    db.close();
    db = null;

    const sqliteBytes = await readFile(dbPath);
    const mediaBytes = Buffer.from("{}", "utf8");
    return await createZipBuffer([
      { name: "collection.anki2", data: sqliteBytes },
      { name: "media", data: mediaBytes },
    ]);
  } finally {
    try {
      db?.close();
    } catch {
      // ignore close errors
    }
    await rm(workDir, { recursive: true, force: true });
  }
}
