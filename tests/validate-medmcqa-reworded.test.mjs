import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {SUBJECT_CODES} from '../ops/import-medmcqa.mjs';
import {hasExamTag, normalizeStem, validateRewordedBank} from '../ops/validate-medmcqa-reworded.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeSource(n, overrides = {}) {
  return {
    id: `S222-test-${String(n).padStart(5, '0')}`,
    conceptId: null,
    subject: 'Medicine',
    kind: 'question',
    format: 'single',
    tier: null,
    stem: `Original source stem number ${n}?`,
    options: ['A', 'B', 'C', 'D'].map((x) => ({text: `Option ${x}${n}`, rationale: null})),
    answerIndex: n % 4,
    anchors: [],
    flags: ['ai_screened_not_doctor_verified'],
    flagNote: 'MedMCQA question, AI-screened, not doctor-verified',
    provenance: {
      sourceId: 'S222',
      split: 'train',
      revision: 'synthetic-rev-1',
      recordId: `rec-${n}`,
    },
    ...overrides,
  };
}

function makeReworded(n, overrides = {}) {
  return {
    ...makeSource(n),
    stem: `Rewritten original-wording stem for case ${n}?`,
    options: ['A', 'B', 'C', 'D'].map((x) => ({
      text: `Rewritten option ${x}${n}`,
      rationale: `Clinical explanation for option ${x}${n}.`,
    })),
    flags: ['ai_screened_not_doctor_verified', 'reworded'],
    ...overrides,
  };
}

test('valid reworded, converted multiple-choice, and dropped items pass validation', () => {
  const srcSingle = makeSource(1);
  const srcMulti = makeSource(2, {
    format: 'multiple',
    flags: ['ai_screened_not_doctor_verified', 'key_restored_from_source', 'key_unverified', 'multiple_choice_needs_complete_key'],
  });
  const srcDrop = makeSource(3, {subject: 'Surgery'});

  const outSingle = makeReworded(1);
  const outMulti = makeReworded(2, {
    format: 'single',
    provenance: {...srcMulti.provenance, sourceFormat: 'multiple'},
  });
  const outDrop = {
    ...srcDrop,
    flags: ['ai_screened_not_doctor_verified', 'held_editorial'],
  };

  const res = validateRewordedBank([outSingle, outMulti, outDrop], {
    sourceRecords: [srcSingle, srcMulti, srcDrop],
  });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.equal(res.stats.total, 3);
  assert.equal(res.stats.gateClear, 2);
  assert.equal(res.stats.dropped, 1);
  assert.equal(res.stats.invalid, 0);
  assert.equal(res.stats.convertedMultiple, 1);
});

test('rejects invalid IDs, duplicate IDs, duplicate recordIds, and unknown subjects', () => {
  const badId = makeReworded(10, {id: 'S999-bad-id'});
  const dupA = makeReworded(11);
  const dupB = makeReworded(12, {id: dupA.id});
  const dupRecA = makeReworded(13);
  const dupRecB = makeReworded(14, {provenance: {...dupRecA.provenance}});
  const badSubject = makeReworded(15, {subject: 'Dental'});

  const res = validateRewordedBank([badId, dupA, dupB, dupRecA, dupRecB, badSubject]);
  assert.equal(res.ok, false);
  const codes = new Set(res.errors.map((e) => e.code));
  assert.ok(codes.has('invalid_id'));
  assert.ok(codes.has('duplicate_id'));
  assert.ok(codes.has('duplicate_record_id'));
  assert.ok(codes.has('invalid_subject'));
});

test('rejects malformed options, missing rationales on non-dropped items, and invalid keys/formats', () => {
  const missingRationale = makeReworded(20);
  missingRationale.options[2].rationale = '   ';

  const dupOptions = makeReworded(21);
  dupOptions.options[1].text = dupOptions.options[0].text.toUpperCase();

  const threeOptions = makeReworded(22);
  threeOptions.options = threeOptions.options.slice(0, 3);

  const badKey = makeReworded(23, {answerIndex: 4});
  const extraKey = makeReworded(24, {answerIndices: [0, 1]});
  const stillMultiple = makeReworded(25, {format: 'multiple'});

  const res = validateRewordedBank([missingRationale, dupOptions, threeOptions, badKey, extraKey, stillMultiple]);
  assert.equal(res.ok, false);
  const codes = new Set(res.errors.map((e) => e.code));
  assert.ok(codes.has('missing_option_rationale'));
  assert.ok(codes.has('duplicate_options'));
  assert.ok(codes.has('invalid_options'));
  assert.ok(codes.has('invalid_answer_key'));
  assert.ok(codes.has('invalid_format'));
});

test('enforces flag rules for non-dropped and dropped items', () => {
  const missingReworded = makeReworded(30, {flags: ['ai_screened_not_doctor_verified']});
  const hasKeyUnverified = makeReworded(31, {flags: ['ai_screened_not_doctor_verified', 'reworded', 'key_unverified']});
  const hasKeyRestored = makeReworded(32, {flags: ['ai_screened_not_doctor_verified', 'reworded', 'key_restored_from_source']});
  const hasMultiFlag = makeReworded(33, {flags: ['ai_screened_not_doctor_verified', 'reworded', 'multiple_choice_needs_complete_key']});
  const hasBlocker = makeReworded(34, {flags: ['ai_screened_not_doctor_verified', 'reworded', 'held_clinical']});
  const droppedWithReworded = makeReworded(35, {flags: ['ai_screened_not_doctor_verified', 'held_editorial', 'reworded']});
  const missingScreening = makeReworded(36, {flags: ['reworded']});

  const res = validateRewordedBank([
    missingReworded,
    hasKeyUnverified,
    hasKeyRestored,
    hasMultiFlag,
    hasBlocker,
    droppedWithReworded,
    missingScreening,
  ]);
  assert.equal(res.ok, false);
  assert.equal(res.stats.invalid, 7);
  const codes = new Set(res.errors.map((e) => e.code));
  assert.ok(codes.has('missing_reworded_flag'));
  assert.ok(codes.has('forbidden_flag'));
  assert.ok(codes.has('dropped_has_reworded'));
  assert.ok(codes.has('missing_screening_flag'));
});

test('detects exam tags in reworded stems and past-exam flags', () => {
  assert.equal(hasExamTag('Which nerve is injured? (AIIMS Nov 2018)'), true);
  assert.equal(hasExamTag('Which nerve is injured? NEET-PG 2021'), true);
  assert.equal(hasExamTag('Which nerve is injured? (May 2016)'), true);
  assert.equal(hasExamTag('Which nerve is injured during parotidectomy?'), false);

  const taggedStem = makeReworded(40, {stem: 'Which nerve is injured? (AIIMS 2015)'});
  const examFlag = makeReworded(41, {flags: ['ai_screened_not_doctor_verified', 'reworded', 'past_exam']});
  const res = validateRewordedBank([taggedStem, examFlag]);
  assert.equal(res.ok, false);
  const codes = new Set(res.errors.map((e) => e.code));
  assert.ok(codes.has('exam_tag_in_stem'));
  assert.ok(codes.has('past_exam_flag'));
});

test('validates --source comparison: verbatim stems, provenance preservation, and sourceFormat', () => {
  const src1 = makeSource(50, {stem: 'Herpes zoster in geniculate ganglion causes:'});
  const src2 = makeSource(51, {format: 'multiple'});
  const src3 = makeSource(52);

  // Verbatim stem (differing only in whitespace/case)
  const verbatim = makeReworded(50, {stem: '  herpes zoster  in geniculate ganglion causes: '});
  // Missing provenance.sourceFormat = "multiple"
  const missingSourceFormat = makeReworded(51, {format: 'single'});
  // Mutated provenance revision
  const driftedProv = makeReworded(52, {
    provenance: {...src3.provenance, revision: 'different-rev'},
  });
  // Unknown ID not in source
  const unknownId = makeReworded(53);

  assert.equal(normalizeStem(src1.stem), normalizeStem(verbatim.stem));

  const res = validateRewordedBank([verbatim, missingSourceFormat, driftedProv, unknownId], {
    sourceRecords: [src1, src2, src3],
  });
  assert.equal(res.ok, false);
  const codes = new Set(res.errors.map((e) => e.code));
  assert.ok(codes.has('verbatim_stem'));
  assert.ok(codes.has('missing_source_format_multiple'));
  assert.ok(codes.has('provenance_mismatch'));
  assert.ok(codes.has('source_record_not_found'));
});

test('CLI exits 0 on valid input, 1 on invalid input, supports --json, and redacts question text', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'medmcqa-validate-test-'));
  t.after(() => rm(dir, {recursive: true, force: true}));

  const srcFile = path.join(dir, 'source.jsonl');
  const validFile = path.join(dir, 'valid.jsonl');
  const invalidFile = path.join(dir, 'invalid.jsonl');

  const src1 = makeSource(60);
  const src2 = makeSource(61, {format: 'multiple'});
  await writeFile(srcFile, [src1, src2].map((r) => JSON.stringify(r)).join('\n') + '\n');

  const ok1 = makeReworded(60, {stem: 'CANARY_VALID_STEM_TEXT?'});
  const ok2 = makeReworded(61, {
    format: 'single',
    provenance: {...src2.provenance, sourceFormat: 'multiple'},
  });
  await writeFile(validFile, [ok1, ok2].map((r) => JSON.stringify(r)).join('\n') + '\n');

  const bad1 = makeReworded(60, {
    stem: src1.stem,
    options: [
      {text: 'CANARY_BAD_OPTION_TEXT', rationale: ''},
      {text: 'Option B', rationale: 'CANARY_BAD_RATIONALE_TEXT'},
      {text: 'Option C', rationale: 'ok'},
      {text: 'Option D', rationale: 'ok'},
    ],
  });
  await writeFile(invalidFile, JSON.stringify(bad1) + '\n');

  const entry = path.join(root, 'ops/validate-medmcqa-reworded.mjs');
  const run = (...args) => {
    const result = spawnSync(process.execPath, [entry, ...args], {encoding: 'utf8', timeout: 15_000});
    assert.ifError(result.error);
    return result;
  };

  const pass = run('--file', validFile, '--source', srcFile);
  assert.equal(pass.status, 0, pass.stderr);
  assert.match(pass.stdout, /gate-clear:\s*2/);
  assert.doesNotMatch(pass.stdout + pass.stderr, /CANARY_/);

  const passJson = run('--file', validFile, '--source', srcFile, '--json');
  assert.equal(passJson.status, 0, passJson.stderr);
  const parsed = JSON.parse(passJson.stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.stats.gateClear, 2);
  assert.equal(parsed.stats.convertedMultiple, 1);

  const failRun = run('--file', invalidFile, '--source', srcFile);
  assert.equal(failRun.status, 1);
  assert.match(failRun.stderr, /verbatim_stem/);
  assert.match(failRun.stderr, /missing_option_rationale/);
  assert.doesNotMatch(failRun.stdout + failRun.stderr, /CANARY_/);

  const helpRun = run('--help');
  assert.equal(helpRun.status, 0);
  assert.match(helpRun.stdout, /--file/);
});

test('full-bank reworded-manifest.json is internally consistent across all 19 subjects', async () => {
  const manifestPath = path.join(root, 'data/content/medmcqa/build/reworded-manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));

  assert.equal(manifest.sourceId, 'S222');
  assert.equal(manifest.splitProcessed, 'train');
  assert.equal(manifest.validationReserveSplit, 'validation');
  assert.equal(manifest.validationReserveCount, 1559);
  assert.equal(manifest.webVerified, false);

  const expectedSlugs = Object.keys(SUBJECT_CODES)
    .map((name) => name.toLowerCase().replace(/&/g, 'and').replace(/\s+/g, '-'))
    .sort();
  assert.equal(manifest.subjects.length, expectedSlugs.length);
  assert.equal(manifest.totals.subjects, expectedSlugs.length);

  const actualSlugs = manifest.subjects.map((s) => s.slug).sort();
  assert.deepEqual(actualSlugs, expectedSlugs);

  const SHA256_RE = /^[0-9a-f]{64}$/;
  const sums = {
    trainTotal: 0,
    validationReserve: 0,
    keep: 0,
    fix: 0,
    drop: 0,
    gateClear: 0,
    keyChanged: 0,
    convertedMultiple: 0,
    importReadyRecords: 0,
  };

  for (const s of manifest.subjects) {
    assert.equal(s.keep + s.fix + s.drop, s.trainTotal, `${s.slug}: keep+fix+drop !== trainTotal`);
    assert.equal(s.keep + s.fix, s.gateClear, `${s.slug}: keep+fix !== gateClear`);
    assert.match(s.importReadySha256, SHA256_RE, `${s.slug}: invalid SHA-256`);

    sums.trainTotal += s.trainTotal;
    sums.validationReserve += s.validationReserve;
    sums.keep += s.keep;
    sums.fix += s.fix;
    sums.drop += s.drop;
    sums.gateClear += s.gateClear;
    sums.keyChanged += s.keyChanged;
    sums.convertedMultiple += s.convertedMultiple;
    sums.importReadyRecords += s.importReadyRecords;
  }

  assert.equal(sums.trainTotal, 76435);
  assert.equal(sums.keep + sums.fix + sums.drop, 76435);
  assert.equal(sums.keep + sums.fix, 76105);
  assert.equal(sums.gateClear, 76105);
  assert.equal(sums.validationReserve, 1559);
  assert.equal(sums.trainTotal + sums.validationReserve, 77994);

  assert.equal(manifest.totals.trainTotal, sums.trainTotal);
  assert.equal(manifest.totals.keep, sums.keep);
  assert.equal(manifest.totals.fix, sums.fix);
  assert.equal(manifest.totals.drop, sums.drop);
  assert.equal(manifest.totals.gateClear, sums.gateClear);
  assert.equal(manifest.totals.keyChanged, sums.keyChanged);
  assert.equal(manifest.totals.convertedMultiple, sums.convertedMultiple);
  assert.equal(manifest.totals.importReadyRecords, sums.importReadyRecords);
  assert.equal(manifest.totals.validatorErrors, 0);
});
