// Client-safe bulk GT and Anki TSV parsing, HTML sanitization, concept matching,
// deterministic requestKey generation, and idempotent batch submission.
// Pure TypeScript only: no React, no Node-only APIs.

import {getEmbeddedConceptPhrases, normalise, searchConceptsWithScores} from './concept-search.ts';
import type {ConceptEntry, ScoredConceptMatch} from './concept-search.ts';

export const MAX_CSV_TSV_BYTES = 1 * 1024 * 1024; // 1 MB
export const MAX_APKG_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_IMPORT_ROWS = 60; // Matches traps.add_entry per-GT cap of 60 and per-RPC chunk ceiling
export const MAX_ANKI_IMPORT_ROWS = 500; // Ceiling for multi-batch Anki deck imports

export type MatchConfidence = 'high' | 'medium' | 'low' | 'unmatched';

export type ParsedImportRow = {
  rowIndex: number;
  rawText: string;
  sortField?: string;
  backText?: string;
  questionNo: string;
  subjectHint: string | null;
  keyDisputed: boolean;
  tags: string[];
  reviewMeta?: {
    due?: number | null;
    intervalDays?: number | null;
    reps?: number | null;
    lapses?: number | null;
  };
};

export type ParseResult = {
  ok: true;
  rows: ParsedImportRow[];
  totalFound: number;
  truncated: boolean;
  format: 'csv' | 'lines' | 'tsv';
} | {
  ok: false;
  error: string;
  recovery: string;
};

export type MatchedImportRow = ParsedImportRow & {
  id: string;
  requestKey: string;
  selected: boolean;
  confidence: MatchConfidence;
  topScore: number;
  candidates: ConceptEntry[];
  conceptId: string | null;
  notListedSubject: string | null;
  source: 'local' | 'released' | 'none';
};

export type ImportReviewMeta = {
  due?: number | null;
  intervalDays?: number | null;
  reps?: number | null;
  lapses?: number | null;
};

export type BatchEntryInput = {
  id: string;
  requestKey: string;
  gtId: string;
  conceptId: string | null;
  notListedSubject: string | null;
  questionNo: string | null;
  keyDisputed: boolean;
  backText?: string | null;
  reviewMeta?: ImportReviewMeta | null;
};

export type BatchEntryResult = {
  id: string;
  requestKey: string;
  ok: boolean;
  serverId: string | null;
  error: string | null;
};

export type AddEntryFn = (input: {
  gtId: string;
  conceptId: string | null;
  notListedSubject: string | null;
  questionNo: string | null;
  keyDisputed: boolean;
  requestKey: string;
}) => Promise<{ok: true; data: string} | {ok: false; message: string}>;

export type AddEntriesBatchFn = (input: {
  gtId: string;
  entries: Array<{
    id: string;
    conceptId: string | null;
    notListedSubject: string | null;
    questionNo: string | null;
    keyDisputed: boolean;
    requestKey: string;
    backText?: string | null;
    reviewMeta?: ImportReviewMeta | null;
  }>;
}) => Promise<{ok: true; data: BatchEntryResult[]} | {ok: false; message: string}>;

const HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function stripAnkiCloze(text: string): string {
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
      if (cChar !== 99 && cChar !== 67) {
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

/**
 * Strips script/style blocks, HTML tags, Anki [sound:...] markers, {{cN::answer::hint}} cloze wrappers,
 * and decodes common HTML entities.
 */
export function stripHtmlAndMarkup(input: string): string {
  if (!input) return '';
  let text = String(input);
  // Remove script and style blocks completely.
  text = text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  // Remove Anki media placeholders like [sound:foo.mp3].
  text = text.replace(/\[sound:[^\]]*\]/gi, ' ');
  // Convert block/line-break tags into spaces so adjacent words don't merge.
  text = text.replace(/<(?:br|\/p|\/div|\/li|\/tr|\/h[1-6])\b[^>]*>/gi, ' ');
  // Strip remaining HTML tags and comments.
  text = text.replace(/<!--[\s\S]*?-->/g, ' ');
  text = text.replace(/<[^>]+>/g, ' ');
  // Unwrap Anki cloze deletions {{c1::answer::hint}} -> answer.
  text = stripAnkiCloze(text);
  // Decode basic HTML entities (named & numeric).
  text = text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (_match, entity: string) => {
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
  // Strip control characters and collapse whitespace.
  return text.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

/** Sanitizes question numbers to fit traps.add_entry's 12-char limit. */
function cleanQuestionNo(raw: string | undefined): string {
  if (!raw) return '';
  const cleaned = raw.replace(/[\p{Cc}\p{Cf}]/gu, '').trim();
  return cleaned.slice(0, 12);
}

function parseBoolFlag(raw: string | undefined): boolean {
  if (!raw) return false;
  const v = raw.trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes' || v === 'y' || v === 'disputed' || v === 'wrong';
}

/**
 * Normalizes a subject string or Anki tag (e.g. "subject::obstetrics_gynaecology" or "obgyn")
 * to one of Recall's canonical SUBJECTS if possible.
 */
export function matchSubjectHint(raw: string | null | undefined, subjects: readonly string[]): string | null {
  if (!raw) return null;
  const cleaned = normalise(raw.replace(/^subject::/i, '').replace(/[_-]+/g, ' '));
  if (!cleaned) return null;

  for (const s of subjects) {
    if (normalise(s) === cleaned) return s;
  }

  const aliases: Record<string, string> = {
    obg: 'Obstetrics & Gynaecology',
    obgyn: 'Obstetrics & Gynaecology',
    obs: 'Obstetrics & Gynaecology',
    gynae: 'Obstetrics & Gynaecology',
    gynecology: 'Obstetrics & Gynaecology',
    obstetrics: 'Obstetrics & Gynaecology',
    psm: 'Community Medicine',
    spm: 'Community Medicine',
    fmt: 'Forensic Medicine',
    forensic: 'Forensic Medicine',
    ophtha: 'Ophthalmology',
    ophthal: 'Ophthalmology',
    ortho: 'Orthopaedics',
    orthopedics: 'Orthopaedics',
    paediatrics: 'Pediatrics',
    peds: 'Pediatrics',
    pharma: 'Pharmacology',
    path: 'Pathology',
    patho: 'Pathology',
    micro: 'Microbiology',
    biochem: 'Biochemistry',
    physio: 'Physiology',
    anat: 'Anatomy',
    derm: 'Dermatology',
    psych: 'Psychiatry',
    anesthesia: 'Anaesthesia',
    radio: 'Radiology',
    med: 'Medicine',
    surg: 'Surgery',
  };

  if (aliases[cleaned] && subjects.includes(aliases[cleaned])) {
    return aliases[cleaned];
  }

  // Fallback substring match on normalized subject name (minimum 4 chars to avoid false positives).
  if (cleaned.length >= 4) {
    for (const s of subjects) {
      const ns = normalise(s);
      if (ns.includes(cleaned) || cleaned.includes(ns)) return s;
    }
  }
  return null;
}

/** Extracts a subject hint from Anki tags such as `subject::pathology` or bare subject names. */
function subjectFromTags(tags: readonly string[], subjects: readonly string[]): string | null {
  for (const tag of tags) {
    if (/^subject::/i.test(tag)) {
      const hit = matchSubjectHint(tag.slice('subject::'.length), subjects);
      if (hit) return hit;
    }
  }
  for (const tag of tags) {
    const parts = tag.split('::');
    for (let i = parts.length - 1; i >= 0; i--) {
      const hit = matchSubjectHint(parts[i], subjects);
      if (hit) return hit;
    }
  }
  return null;
}

/**
 * RFC-4180 CSV parser returning rows of fields or a syntax error for unclosed quotes.
 */
function parseCsvRecords(input: string, delimiter = ','): {ok: true; records: string[][]} | {ok: false; error: string} {
  const text = input.replace(/^\uFEFF/, ''); // Strip UTF-8 BOM
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStart = true;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      fieldStart = false;
      continue;
    }

    if (ch === '"' && fieldStart) {
      inQuotes = true;
      fieldStart = false;
      continue;
    }

    if (ch === delimiter) {
      row.push(field);
      field = '';
      fieldStart = true;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((cell) => cell.trim() !== '')) {
        records.push(row);
      }
      row = [];
      field = '';
      fieldStart = true;
      continue;
    }

    field += ch;
    fieldStart = false;
  }

  if (inQuotes) {
    return {ok: false, error: 'Malformed CSV: unclosed double quote.'};
  }

  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) {
    records.push(row);
  }
  return {ok: true, records};
}

function detectHeaderColumns(firstRow: string[]): {
  isHeader: boolean;
  topicCol: number;
  questionCol: number;
  subjectCol: number;
  disputedCol: number;
} {
  const norm = firstRow.map((cell) => normalise(cell));
  const findCol = (patterns: RegExp[]) => norm.findIndex((h) => patterns.some((re) => re.test(h)));

  const topicCol = findCol([/^(topic|concept|title|miss|missed|question topic|trap|name|term)$/]);
  const questionCol = findCol([/^(q|qno|q no|question|question no|question number|num|number|#)$/]);
  const subjectCol = findCol([/^(subject|subj|discipline|department)$/]);
  const disputedCol = findCol([/^(disputed|key disputed|key looks wrong|wrong key|key wrong|flag)$/]);

  const isHeader = topicCol !== -1 || questionCol !== -1 || subjectCol !== -1 || disputedCol !== -1;
  return {
    isHeader,
    topicCol: topicCol !== -1 ? topicCol : 0,
    questionCol,
    subjectCol,
    disputedCol,
  };
}

/**
 * Parses pasted multi-line text or a CSV string for bulk Grand Test miss logging.
 */
export function parseGtBulkInput(
  rawInput: string,
  mode: 'auto' | 'csv' | 'lines' = 'auto',
  maxRows = MAX_IMPORT_ROWS,
): ParseResult {
  const trimmed = rawInput.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'No topics found to import.',
      recovery: 'Paste one missed topic per line, or upload a CSV file.',
    };
  }

  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const looksLikeCsv =
    mode === 'csv' ||
    (mode === 'auto' &&
      lines.some((l) => l.includes(',')) &&
      (detectHeaderColumns(lines[0].split(',')).isHeader || lines.filter((l) => l.includes(',')).length >= Math.ceil(lines.length / 2)));

  if (looksLikeCsv) {
    const parsed = parseCsvRecords(trimmed, ',');
    if (!parsed.ok) {
      return {
        ok: false,
        error: parsed.error,
        recovery: 'Check that every quoted cell has a closing quote, or paste one topic per line instead.',
      };
    }
    if (parsed.records.length === 0) {
      return {
        ok: false,
        error: 'The CSV file has no non-empty rows.',
        recovery: 'Add at least one missed topic row and try again.',
      };
    }

    const header = detectHeaderColumns(parsed.records[0]);
    const dataRows = header.isHeader ? parsed.records.slice(1) : parsed.records;
    const rows: ParsedImportRow[] = [];

    for (let i = 0; i < dataRows.length; i++) {
      const cells = dataRows[i];
      const topicRaw = header.isHeader
        ? (cells[header.topicCol] ?? '')
        : cells.length >= 2 && /^\d{1,4}$/.test(cells[0].trim())
          ? (cells[1] ?? '')
          : (cells[0] ?? '');
      const topic = stripHtmlAndMarkup(topicRaw);
      if (!topic) continue;

      let questionNo = '';
      let subjectHint: string | null = null;
      let keyDisputed = false;

      if (header.isHeader) {
        questionNo = header.questionCol >= 0 ? cleanQuestionNo(cells[header.questionCol]) : '';
        subjectHint = header.subjectCol >= 0 ? (stripHtmlAndMarkup(cells[header.subjectCol] ?? '') || null) : null;
        keyDisputed = header.disputedCol >= 0 ? parseBoolFlag(cells[header.disputedCol]) : false;
      } else if (cells.length >= 2 && /^\d{1,4}$/.test(cells[0].trim())) {
        // Headerless "14, Wenckebach, Medicine, true"
        questionNo = cleanQuestionNo(cells[0]);
        subjectHint = cells[2] ? (stripHtmlAndMarkup(cells[2]) || null) : null;
        keyDisputed = parseBoolFlag(cells[3]);
      } else {
        // Headerless "Wenckebach, 14, Medicine, true" or "Wenckebach, Medicine"
        const col1 = stripHtmlAndMarkup(cells[1] ?? '');
        if (/^q?\s*\d{1,4}[a-z]?$/i.test(col1)) {
          questionNo = cleanQuestionNo(col1.replace(/^q\s*/i, ''));
          subjectHint = cells[2] ? (stripHtmlAndMarkup(cells[2]) || null) : null;
          keyDisputed = parseBoolFlag(cells[3]);
        } else {
          subjectHint = col1 || null;
          questionNo = cleanQuestionNo(cells[2]);
          keyDisputed = parseBoolFlag(cells[3]);
        }
      }

      rows.push({
        rowIndex: i + 1,
        rawText: topic,
        questionNo,
        subjectHint,
        keyDisputed,
        tags: [],
      });
    }

    if (rows.length === 0) {
      return {
        ok: false,
        error: 'No valid topic rows were found in the CSV.',
        recovery: 'Make sure the CSV includes a topic or concept column with text values.',
      };
    }

    const totalFound = rows.length;
    const cap = Math.max(0, maxRows);
    return {
      ok: true,
      rows: rows.slice(0, cap),
      totalFound,
      truncated: totalFound > cap,
      format: 'csv',
    };
  }

  // Plain multi-line text mode
  const rows: ParsedImportRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    let line = stripHtmlAndMarkup(lines[i]);
    if (!line) continue;
    let questionNo = '';
    // Support optional "Q12: topic" or "Q 12 - topic" prefix.
    const qMatch = line.match(/^Q\.?\s*(\d{1,4})\s*[:\-–—]\s*(.+)$/i);
    if (qMatch) {
      questionNo = cleanQuestionNo(qMatch[1]);
      line = qMatch[2].trim();
    } else {
      // Strip leading bullets or list numbering like "1. " or "- " or "• ".
      line = line.replace(/^(?:[-*•]\s+|\d+[.)]\s+)/, '').trim();
    }
    if (!line) continue;
    rows.push({
      rowIndex: i + 1,
      rawText: line,
      questionNo,
      subjectHint: null,
      keyDisputed: false,
      tags: [],
    });
  }

  if (rows.length === 0) {
    return {
      ok: false,
      error: 'No topics found to import.',
      recovery: 'Paste one missed topic per line and try again.',
    };
  }

  const totalFound = rows.length;
  const cap = Math.max(0, maxRows);
  return {
    ok: true,
    rows: rows.slice(0, cap),
    totalFound,
    truncated: totalFound > cap,
    format: 'lines',
  };
}

/**
 * Parses an Anki-exported TSV / text deck file (supporting #separator, #html, #tags column headers).
 */
export function parseAnkiTsv(rawInput: string, maxRows = MAX_IMPORT_ROWS): ParseResult {
  const cleaned = rawInput.replace(/^\uFEFF/, '');
  const allLines = cleaned.split(/\r?\n/);

  let separator = '\t';
  let tagsCol = -1; // 0-based index when specified by #tags column:N
  const contentLines: string[] = [];

  for (const line of allLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#')) {
      const sepMatch = trimmed.match(/^#separator\s*:\s*(.+)$/i);
      if (sepMatch) {
        const val = sepMatch[1].trim().toLowerCase();
        if (val === 'tab' || val === '\\t') separator = '\t';
        else if (val === 'comma' || val === ',') separator = ',';
        else if (val === 'semicolon' || val === ';') separator = ';';
        else if (val === 'pipe' || val === '|') separator = '|';
        else if (val.length === 1) separator = val;
      }
      const tagsMatch = trimmed.match(/^#tags\s+column\s*:\s*(\d+)$/i);
      if (tagsMatch) {
        const colNum = Number.parseInt(tagsMatch[1], 10);
        if (Number.isInteger(colNum) && colNum >= 1) tagsCol = colNum - 1;
      }
      continue;
    }
    contentLines.push(line);
  }

  if (contentLines.length === 0) {
    return {
      ok: false,
      error: 'No Anki cards found in this text file.',
      recovery: 'Export your Anki deck as "Notes in Plain Text (.txt / .tsv)" or ".apkg" and try again.',
    };
  }

  const rows: ParsedImportRow[] = [];
  for (let i = 0; i < contentLines.length; i++) {
    const rawLine = contentLines[i];
    let cols: string[];
    if (separator === ',') {
      const parsed = parseCsvRecords(rawLine, ',');
      if (!parsed.ok) {
        return {
          ok: false,
          error: `Malformed line ${i + 1}: ${parsed.error}`,
          recovery: 'Re-export from Anki using tab-separated notes (.txt / .tsv).',
        };
      }
      cols = parsed.records[0] ?? [];
    } else {
      cols = rawLine.split(separator).map((c) => {
        const t = c.trim();
        if (t.startsWith('"') && t.endsWith('"') && t.length >= 2) {
          return t.slice(1, -1).replace(/""/g, '"');
        }
        return t;
      });
    }

    const front = stripHtmlAndMarkup(cols[0] ?? '');
    if (!front) continue;

    // Skip obvious header row like "Front\tBack\tTags".
    if (i === 0 && normalise(front) === 'front' && normalise(cols[1] ?? '') === 'back') {
      continue;
    }

    const effectiveTagsCol = tagsCol >= 0 ? tagsCol : cols.length >= 3 ? cols.length - 1 : -1;
    const back = cols.length >= 2 && effectiveTagsCol !== 1 ? stripHtmlAndMarkup(cols[1] ?? '') : '';
    const rawTags = effectiveTagsCol >= 0 ? stripHtmlAndMarkup(cols[effectiveTagsCol] ?? '') : '';
    const tags = rawTags ? rawTags.split(/\s+/).filter(Boolean) : [];

    rows.push({
      rowIndex: i + 1,
      rawText: front,
      backText: back || undefined,
      questionNo: '',
      subjectHint: null,
      keyDisputed: false,
      tags,
    });
  }

  if (rows.length === 0) {
    return {
      ok: false,
      error: 'No readable cards were found in this TSV file.',
      recovery: 'Make sure the first column contains card front text.',
    };
  }

  const totalFound = rows.length;
  const cap = Math.max(0, maxRows);
  return {
    ok: true,
    rows: rows.slice(0, cap),
    totalFound,
    truncated: totalFound > cap,
    format: 'tsv',
  };
}

/**
 * Generates a deterministic RFC-4122-shaped UUID from a namespace and seed string.
 * Valid against app/student-actions.ts's UUID validator, so retries never create duplicates.
 */
export function deterministicRequestKey(namespace: string, seed: string): string {
  const input = `${namespace}::${seed}`;
  // Compute four independent 32-bit FNV-1a hashes with distinct offsets for 128 bits.
  const seeds = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35];
  const parts = seeds.map((init, idx) => {
    let h = init >>> 0;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i) + idx * 31;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    // Final avalanche mix
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35) >>> 0;
    h ^= h >>> 16;
    return h >>> 0;
  });

  // Set RFC-4122 version (5) and variant (10xx) bits (unsigned 32-bit).
  parts[1] = ((parts[1] & 0xffff0fff) | 0x00005000) >>> 0;
  parts[2] = ((parts[2] & 0x3fffffff) | 0x80000000) >>> 0;

  const hex = parts.map((p) => p.toString(16).padStart(8, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function classifyConfidence(matches: ScoredConceptMatch[]): MatchConfidence {
  if (matches.length === 0) return 'unmatched';
  const top = matches[0].score;
  if (top >= 80) return 'high';
  if (top >= 40) return 'medium';
  return 'low';
}

/**
 * Fallback matcher for multi-word Anki card fronts: checks if any concept title or alias
 * appears as a whole phrase inside the normalised card text (e.g. a full question stem).
 */
function findEmbeddedConceptMatches(
  rawText: string,
  index: ConceptEntry[],
  limit: number,
): ScoredConceptMatch[] {
  if (index.length === 0 || limit <= 0) return [];
  const haystack = ` ${normalise(rawText)} `;
  if (haystack.length < 6) return [];
  const embedded = getEmbeddedConceptPhrases(index);
  const hits: ScoredConceptMatch[] = [];
  for (const item of embedded) {
    if (item.title !== null && haystack.includes(item.title)) {
      hits.push({entry: item.entry, score: 65});
      continue;
    }
    for (const alias of item.aliases) {
      if (haystack.includes(alias)) {
        hits.push({entry: item.entry, score: 55});
        break;
      }
    }
  }
  hits.sort((a, b) => {
    if (a.score !== b.score) return b.score - a.score;
    return b.entry.t.length - a.entry.t.length; // prefer more specific concept names
  });
  return hits.slice(0, limit);
}

/**
 * Matches parsed import rows against the loaded concept index using searchConceptsWithScores.
 */
export function matchImportRows(
  rows: readonly ParsedImportRow[],
  index: readonly ConceptEntry[],
  subjects: readonly string[],
  options: {namespace?: string; candidateLimit?: number} = {},
): MatchedImportRow[] {
  const namespace = options.namespace ?? 'bulk-import';
  const candidateLimit = options.candidateLimit ?? 6;
  const conceptArray = index as ConceptEntry[];

  return rows.map((row, idx) => {
    const resolvedSubject =
      matchSubjectHint(row.subjectHint, subjects) ??
      subjectFromTags(row.tags, subjects);

    // Search primary text first, then sortField (Anki sfld), then colon prefix, then embedded concept match.
    let scored = searchConceptsWithScores(conceptArray, row.rawText, candidateLimit);
    if (scored.length === 0 && row.sortField && row.sortField !== row.rawText) {
      scored = searchConceptsWithScores(conceptArray, row.sortField, candidateLimit);
    }
    if (scored.length === 0 && row.rawText.includes(':')) {
      const prefix = row.rawText.split(':')[0].trim();
      if (prefix.length >= 2) {
        scored = searchConceptsWithScores(conceptArray, prefix, candidateLimit);
      }
    }
    if (scored.length === 0) {
      scored = findEmbeddedConceptMatches(row.rawText, conceptArray, candidateLimit);
    }

    // Prefer candidates matching the subject hint when scores tie.
    if (resolvedSubject && scored.length > 1) {
      scored = [...scored].sort((a, b) => {
        if (a.score !== b.score) return b.score - a.score;
        const aHit = a.entry.s === resolvedSubject ? 1 : 0;
        const bHit = b.entry.s === resolvedSubject ? 1 : 0;
        return bHit - aHit;
      });
    }

    const confidence = classifyConfidence(scored);
    const candidates = scored.map((m) => m.entry);
    const best = candidates[0] ?? null;
    const rowId = `row-${idx + 1}`;
    const seed = `${idx}:${row.rawText}:${row.questionNo}:${row.keyDisputed ? '1' : '0'}`;

    return {
      ...row,
      id: rowId,
      requestKey: deterministicRequestKey(namespace, seed),
      selected: confidence !== 'unmatched' || resolvedSubject !== null,
      confidence,
      topScore: scored[0]?.score ?? 0,
      candidates,
      conceptId: best ? best.id : null,
      notListedSubject: best ? null : resolvedSubject,
      source: best ? 'local' : 'none',
    };
  });
}

export type ReleasedConceptFetcher = (query: string) => Promise<ConceptEntry[]>;
export type ReleasedConceptBatchFetcher = (queries: string[]) => Promise<ConceptEntry[][]>;

/**
 * Supplements unmatched or low-confidence rows with batch results from /api/released-concept-labels.
 */
export async function supplementUnmatchedWithReleased(
  rows: readonly MatchedImportRow[],
  fetcher: ReleasedConceptBatchFetcher = fetchReleasedConceptLabelsBatch,
): Promise<MatchedImportRow[]> {
  const needsLookup = rows.filter((r) => r.confidence === 'unmatched' || r.confidence === 'low');
  if (needsLookup.length === 0) return [...rows];

  // Deduplicate queries and enforce /api/released-concept-labels 2..80 char limit.
  const queryMap = new Map<string, ConceptEntry[]>();
  const uniqueQueries: string[] = [];
  for (const row of needsLookup) {
    const q = row.rawText.replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, 80);
    if (q.length < 2) continue;
    if (!queryMap.has(q)) {
      queryMap.set(q, []);
      uniqueQueries.push(q);
    }
  }

  for (let start = 0; start < uniqueQueries.length; start += MAX_IMPORT_ROWS) {
    const chunk = uniqueQueries.slice(start, start + MAX_IMPORT_ROWS);
    try {
      const batchMatches = await fetcher(chunk);
      for (let i = 0; i < chunk.length; i++) {
        const matches = Array.isArray(batchMatches) ? batchMatches[i] : [];
        queryMap.set(chunk[i], Array.isArray(matches) ? matches : []);
      }
    } catch {
      for (const q of chunk) {
        queryMap.set(q, []);
      }
    }
  }

  return rows.map((row) => {
    if (row.confidence !== 'unmatched' && row.confidence !== 'low') return row;
    const q = row.rawText.replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, 80);
    const released = queryMap.get(q) ?? [];
    if (released.length === 0) return row;

    const seen = new Set(released.map((c) => c.id));
    const merged = [...released, ...row.candidates.filter((c) => !seen.has(c.id))].slice(0, 8);
    const best = merged[0];

    return {
      ...row,
      candidates: merged,
      conceptId: best.id,
      notListedSubject: null,
      confidence: row.confidence === 'unmatched' ? 'medium' : row.confidence,
      selected: true,
      source: 'released',
    };
  });
}

/**
 * Default browser fetcher for single-query /api/released-concept-labels lookups.
 */
export async function fetchReleasedConceptLabels(query: string): Promise<ConceptEntry[]> {
  const res = await fetch('/api/released-concept-labels', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    cache: 'no-store',
    body: JSON.stringify({q: query}),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {concepts?: ConceptEntry[]};
  return Array.isArray(data.concepts) ? data.concepts : [];
}

/**
 * Batch browser fetcher for /api/released-concept-labels.
 */
export async function fetchReleasedConceptLabelsBatch(queries: string[]): Promise<ConceptEntry[][]> {
  if (queries.length === 0) return [];
  const res = await fetch('/api/released-concept-labels', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    cache: 'no-store',
    body: JSON.stringify({queries}),
  });
  if (!res.ok) return queries.map(() => []);
  const data = (await res.json()) as {results?: ConceptEntry[][]};
  if (!Array.isArray(data.results)) return queries.map(() => []);
  return queries.map((_, i) => (Array.isArray(data.results![i]) ? data.results![i] : []));
}

/**
 * Submits confirmed entries idempotently via addEntriesBatchAction in batches of up to 60 rows,
 * preserving ordered per-row results for partial-failure feedback and safe retries.
 */
export async function submitBatchEntries(
  items: readonly BatchEntryInput[],
  addEntriesBatch: AddEntriesBatchFn,
  options: {
    onRowSettled?: (result: BatchEntryResult) => void;
    onBatchProgress?: (progress: {
      batchIndex: number;
      totalBatches: number;
      savedSoFar: number;
      totalRows: number;
    }) => void;
  } = {},
): Promise<BatchEntryResult[]> {
  if (items.length === 0) return [];
  const results: BatchEntryResult[] = new Array(items.length);

  // Partition into chunks of at most MAX_IMPORT_ROWS sharing the same gtId.
  const chunks: Array<{gtId: string; indices: number[]}> = [];
  for (let i = 0; i < items.length; i++) {
    const gtId = items[i].gtId;
    let target = chunks.find((c) => c.gtId === gtId && c.indices.length < MAX_IMPORT_ROWS);
    if (!target) {
      target = {gtId, indices: []};
      chunks.push(target);
    }
    target.indices.push(i);
  }

  let savedSoFar = 0;
  for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
    const chunk = chunks[chunkIdx];
    options.onBatchProgress?.({
      batchIndex: chunkIdx + 1,
      totalBatches: chunks.length,
      savedSoFar,
      totalRows: items.length,
    });
    const chunkItems = chunk.indices.map((idx) => items[idx]);
    let chunkSettled: BatchEntryResult[];
    try {
      const res = await addEntriesBatch({
        gtId: chunk.gtId,
        entries: chunkItems.map((item) => ({
          id: item.id,
          requestKey: item.requestKey,
          conceptId: item.conceptId,
          notListedSubject: item.notListedSubject,
          questionNo: item.questionNo,
          keyDisputed: item.keyDisputed,
          ...(item.backText !== undefined ? {backText: item.backText} : {}),
          ...(item.reviewMeta !== undefined ? {reviewMeta: item.reviewMeta} : {}),
        })),
      });
      if (res.ok) {
        chunkSettled = chunkItems.map((item, i) => {
          const row = res.data[i];
          if (!row) {
            return {
              id: item.id,
              requestKey: item.requestKey,
              ok: false,
              serverId: null,
              error: 'Failed to save entry.',
            };
          }
          return row;
        });
      } else {
        chunkSettled = chunkItems.map((item) => ({
          id: item.id,
          requestKey: item.requestKey,
          ok: false,
          serverId: null,
          error: res.message,
        }));
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save entry.';
      chunkSettled = chunkItems.map((item) => ({
        id: item.id,
        requestKey: item.requestKey,
        ok: false,
        serverId: null,
        error: message,
      }));
    }

    for (let i = 0; i < chunk.indices.length; i++) {
      const settled = chunkSettled[i];
      results[chunk.indices[i]] = settled;
      if (settled.ok) savedSoFar++;
      options.onRowSettled?.(settled);
    }
  }

  return results;
}
