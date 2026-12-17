#!/usr/bin/env node
// Validates reworded MedMCQA JSONL files against gate.release_blockers and ops/import-medmcqa.mjs rules.
//
// Intended for both the 500-question trial output and the full 75,935-question scale-up.
// Question text, options, and rationales are never printed.
//
// Usage:
//   node ops/validate-medmcqa-reworded.mjs --file <reworded.jsonl | folder> [--source data/content/medmcqa/questions] [--json]

import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {parseBank, readBankText, SUBJECT_CODES} from './import-medmcqa.mjs';

const SOURCE_ID = 'S222';
const ITEM_ID_RE = /^S222-[A-Za-z0-9][A-Za-z0-9-]{0,74}$/;
const FLAG_RE = /^[a-z][a-z0-9_]{0,63}$/;
const SPLITS = new Set(['train', 'validation', 'test']);
const EXAM = String.raw`(?:AIIMS|NEET\s*[-–]?\s*PG|INI\s*[-–]?\s*CET|AIPG(?:MEE)?|PGI(?:MER)?|JIPMER|DNB)`;
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const EXAM_LABEL = new RegExp(String.raw`\b${EXAM}\b|^${MONTH}\.?\s+(?:19\d{2}|20\d{2})$`, 'i');
const SUFFIX_LABEL = new RegExp(String.raw`(?:^|\s|[-–—])(?:${EXAM}\s*[:-]?\s*\d{2,4}|${MONTH}\.?\s+(?:19\d{2}|20\d{2}))\s*[.?!]?\s*$`, 'i');
const EXAM_FLAGS = new Set(['past_exam', 'past_exam_label', 'exam_recall', 'recall_based', 'memory_based', 'pyq', 'past_paper']);
const FORBIDDEN_REWORDED_FLAGS = new Set([
  'key_unverified',
  'key_restored_from_source',
  'multiple_choice_needs_complete_key',
  'key_doubtful',
  'multi_key',
  'held_clinical',
  'duplicate',
  'image_ref',
  'chatgpt_clinical_gate',
]);
const FORBIDDEN_ANSWER_KEYS = ['formatVersion', 'selectionKind', 'answerIndices'];

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const nonblank = (v) => typeof v === 'string' && v.trim().length > 0;
const optionKey = (x) => x.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();

export function normalizeStem(text) {
  if (typeof text !== 'string') return '';
  return text.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

export function hasExamTag(stem) {
  if (typeof stem !== 'string') return false;
  const tail = /[\[({]([^\]})]{1,80})[\]})]\s*[.?!]?\s*$/.exec(stem)?.[1].trim();
  return Boolean((tail && EXAM_LABEL.test(tail)) || SUFFIX_LABEL.test(stem));
}

function fail(message) {
  const err = new Error(message);
  err.userError = true;
  return err;
}

function hasValidProvenance(p) {
  return isObject(p)
    && p.sourceId === SOURCE_ID
    && SPLITS.has(p.split)
    && nonblank(p.recordId)
    && nonblank(p.revision)
    && (p.originalTitle === undefined || typeof p.originalTitle === 'string')
    && (p.sourceFormat === undefined || p.sourceFormat === 'single' || p.sourceFormat === 'multiple');
}

export function validateRewordedBank(records, {sourceRecords = null} = {}) {
  const sourceById = sourceRecords
    ? new Map(sourceRecords.filter((r) => isObject(r) && nonblank(r.id)).map((r) => [r.id.trim(), r]))
    : null;

  const seenIds = new Set();
  const seenRecordIds = new Set();
  const errors = [];
  const countsByCode = new Map();

  let gateClear = 0;
  let dropped = 0;
  let convertedMultiple = 0;

  for (let idx = 0; idx < records.length; idx++) {
    const r = records[idx];
    const recordErrors = [];
    const safeId = isObject(r) && nonblank(r.id) && ITEM_ID_RE.test(r.id) ? r.id : `(row ${idx + 1})`;
    const addErr = (code, detail) => {
      recordErrors.push({id: safeId, row: idx + 1, code, detail});
      countsByCode.set(code, (countsByCode.get(code) ?? 0) + 1);
    };

    if (!isObject(r)) {
      addErr('invalid_record', 'record must be a JSON object');
      errors.push(...recordErrors);
      continue;
    }

    // 1. Valid S222-* ID & uniqueness
    if (!nonblank(r.id) || !ITEM_ID_RE.test(r.id)) {
      addErr('invalid_id', 'id must match S222-* pattern');
    } else {
      const idKey = r.id.trim();
      if (seenIds.has(idKey)) addErr('duplicate_id', 'duplicate item id');
      seenIds.add(idKey);
    }

    // 2. Valid Recall subject
    if (typeof r.subject !== 'string' || !Object.hasOwn(SUBJECT_CODES, r.subject)) {
      addErr('invalid_subject', 'subject is not one of the 19 Recall subjects');
    }

    // 3. Stem
    if (!nonblank(r.stem)) {
      addErr('empty_stem', 'stem must be a non-empty string');
    }

    // 4. Options: 4 unique non-empty options
    const validOptionsArray = Array.isArray(r.options) && r.options.length === 4;
    if (!validOptionsArray) {
      addErr('invalid_options', 'options must be an array of 4 items');
    } else {
      const badText = r.options.some((o) => !isObject(o) || !nonblank(o.text));
      if (badText) {
        addErr('empty_option_text', 'all 4 options must have non-empty text');
      } else if (new Set(r.options.map((o) => optionKey(o.text))).size !== 4) {
        addErr('duplicate_options', 'all 4 options must have unique text');
      }
    }

    // 5. Answer key & format
    if (!Number.isInteger(r.answerIndex) || r.answerIndex < 0 || r.answerIndex >= 4
        || FORBIDDEN_ANSWER_KEYS.some((k) => Object.hasOwn(r, k))) {
      addErr('invalid_answer_key', 'answerIndex must be an integer 0..3 without multi-selection keys');
    }
    if (r.format !== 'single') {
      addErr('invalid_format', 'format must be "single"');
    }
    if (r.flagNote !== undefined && typeof r.flagNote !== 'string') {
      addErr('invalid_flag_note', 'flagNote must be a string when present');
    }

    // 6. Provenance
    const provOk = hasValidProvenance(r.provenance);
    if (!provOk) {
      addErr('invalid_provenance', 'provenance must retain sourceId "S222", split, recordId, and revision');
    } else {
      const recKey = r.provenance.recordId.trim();
      if (seenRecordIds.has(recKey)) addErr('duplicate_record_id', 'duplicate provenance.recordId');
      seenRecordIds.add(recKey);
      if (r.provenance.sourceFormat === 'multiple') convertedMultiple++;
    }

    // 7. Flags
    const flagsArray = Array.isArray(r.flags);
    if (!flagsArray || r.flags.some((f) => typeof f !== 'string' || !FLAG_RE.test(f))) {
      addErr('invalid_flags', 'flags must be an array of lowercase snake_case strings');
    }
    const flagSet = new Set(flagsArray ? r.flags.filter((f) => typeof f === 'string') : []);
    if (!flagSet.has('ai_screened_not_doctor_verified')) {
      addErr('missing_screening_flag', 'flags must include ai_screened_not_doctor_verified');
    }

    const isDropped = flagSet.has('held_editorial');
    if (isDropped) {
      // Dropped items: held_editorial present, reworded absent
      if (flagSet.has('reworded')) {
        addErr('dropped_has_reworded', 'dropped (held_editorial) item must not carry reworded flag');
      }
    } else {
      // Non-dropped items: must be gate-clear
      if (!flagSet.has('reworded')) {
        addErr('missing_reworded_flag', 'non-dropped item must carry reworded flag');
      }
      for (const f of flagSet) {
        if (FORBIDDEN_REWORDED_FLAGS.has(f)) {
          addErr('forbidden_flag', `non-dropped item must not carry blocking/legacy flag: ${f}`);
        }
        if (EXAM_FLAGS.has(f)) {
          addErr('past_exam_flag', `non-dropped item must not carry past-exam flag: ${f}`);
        }
      }
      if (validOptionsArray && r.options.some((o) => !isObject(o) || !nonblank(o.rationale))) {
        addErr('missing_option_rationale', 'all 4 options on non-dropped items must have non-empty rationale');
      }
      if (nonblank(r.stem) && hasExamTag(r.stem)) {
        addErr('exam_tag_in_stem', 'reworded stem must not contain past-exam tags');
      }
    }

    // 8. Optional --source comparison
    if (sourceById && nonblank(r.id) && ITEM_ID_RE.test(r.id)) {
      const src = sourceById.get(r.id.trim());
      if (!src) {
        addErr('source_record_not_found', 'item id not found in --source bank');
      } else {
        if (provOk && isObject(src.provenance)) {
          if (r.provenance.sourceId !== src.provenance.sourceId
              || r.provenance.recordId !== src.provenance.recordId
              || r.provenance.revision !== src.provenance.revision
              || r.provenance.split !== src.provenance.split) {
            addErr('provenance_mismatch', 'provenance fields must match source record');
          }
        }
        if (src.format === 'multiple' && r.provenance?.sourceFormat !== 'multiple') {
          addErr('missing_source_format_multiple', 'converted multiple-choice item must set provenance.sourceFormat = "multiple"');
        }
        if (!isDropped && nonblank(r.stem) && nonblank(src.stem) && normalizeStem(r.stem) === normalizeStem(src.stem)) {
          addErr('verbatim_stem', 'reworded stem is verbatim identical to source stem');
        }
      }
    }

    if (recordErrors.length === 0) {
      if (isDropped) dropped++;
      else gateClear++;
    } else {
      errors.push(...recordErrors);
    }
  }

  return {
    ok: errors.length === 0,
    stats: {
      total: records.length,
      gateClear,
      dropped,
      invalid: records.length - gateClear - dropped,
      convertedMultiple,
      errorCount: errors.length,
      errorsByCode: Object.fromEntries([...countsByCode].sort()),
    },
    errors,
  };
}

function parseArgs(argv) {
  const opts = {file: null, source: null, json: false, help: false};
  const takeValue = (i, flag) => {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) throw fail(`${flag} needs a value`);
    return v;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--file') opts.file = takeValue(i++, a);
    else if (a === '--source') opts.source = takeValue(i++, a);
    else throw fail('unknown argument (see --help)');
  }
  return opts;
}

const USAGE = `Usage:
  node ops/validate-medmcqa-reworded.mjs --file <reworded.jsonl | folder> [--source <source.jsonl | folder>] [--json]`;

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log(USAGE);
    return 0;
  }
  if (!opts.file) throw fail('--file is required');

  const records = parseBank(await readBankText(opts.file));
  if (records.length === 0) throw fail('no records found in --file');

  let sourceRecords = null;
  if (opts.source) {
    sourceRecords = parseBank(await readBankText(opts.source));
  }

  const result = validateRewordedBank(records, {sourceRecords});

  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`total: ${result.stats.total}`);
    console.log(`gate-clear: ${result.stats.gateClear}`);
    console.log(`dropped (held_editorial): ${result.stats.dropped}`);
    console.log(`converted multiple->single: ${result.stats.convertedMultiple}`);
    console.log(`invalid records: ${result.stats.invalid}`);
    console.log(`errors: ${result.stats.errorCount}`);
    for (const [code, count] of Object.entries(result.stats.errorsByCode)) {
      console.log(`  ${code}: ${count}`);
    }
    if (!result.ok) {
      const sample = result.errors.slice(0, 20);
      for (const e of sample) {
        console.error(`${e.id} (row ${e.row}) [${e.code}]: ${e.detail}`);
      }
      if (result.errors.length > sample.length) {
        console.error(`... and ${result.errors.length - sample.length} more error(s)`);
      }
    }
  }

  return result.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      console.error(err.userError ? err.message : 'validation failed');
      process.exitCode = 1;
    },
  );
}
