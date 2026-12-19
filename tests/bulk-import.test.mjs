import {describe, it} from 'node:test';
import assert from 'node:assert/strict';

const {
  MAX_IMPORT_ROWS,
  deterministicRequestKey,
  matchImportRows,
  matchSubjectHint,
  parseAnkiTsv,
  parseGtBulkInput,
  stripHtmlAndMarkup,
  submitBatchEntries,
  supplementUnmatchedWithReleased,
} = await import('../lib/bulk-import.ts');

const SUBJECTS = [
  'Anatomy',
  'Physiology',
  'Biochemistry',
  'Pathology',
  'Microbiology',
  'Pharmacology',
  'Forensic Medicine',
  'Community Medicine',
  'ENT',
  'Ophthalmology',
  'Medicine',
  'Surgery',
  'Obstetrics & Gynaecology',
  'Pediatrics',
  'Orthopaedics',
  'Dermatology',
  'Psychiatry',
  'Anaesthesia',
  'Radiology',
];

const TEST_INDEX = [
  {id: 'MED-wenckebach', t: 'Mobitz type I (Wenckebach) block', s: 'Medicine', a: ['wenckebach', 'mobitz 1']},
  {id: 'MED-pheochromocytoma', t: 'Pheochromocytoma', s: 'Medicine', a: ['pheo']},
  {id: 'PAT-nephrotic', t: 'Nephrotic syndrome', s: 'Pathology', a: ['minimal change disease']},
  {id: 'PHA-beta-blockers', t: 'Beta-blockers in asthma', s: 'Pharmacology', a: ['propranolol asthma']},
  {id: 'MED-dka', t: 'Diabetic ketoacidosis', s: 'Medicine', a: ['dka']},
];

describe('stripHtmlAndMarkup', () => {
  it('removes script/style tags, HTML elements, Anki sound tags, and decodes entities', () => {
    const raw =
      '<div><b>Pheochromocytoma</b> &amp; <i>MEN 2A</i><script>alert("xss")</script><style>.x{color:red}</style>[sound:audio.mp3] &lt;10%&gt;</div>';
    const clean = stripHtmlAndMarkup(raw);
    assert.equal(clean, 'Pheochromocytoma & MEN 2A <10%>');
    assert.doesNotMatch(clean, /<script|alert|sound:/i);
  });
});

describe('parseGtBulkInput', () => {
  it('parses multi-line pasted topics with numbering, bullets, and Q-prefixes', () => {
    const input = [
      '1. Wenckebach block',
      '- Pheochromocytoma',
      'Q42: Nephrotic syndrome',
      '• Diabetic ketoacidosis',
    ].join('\n');

    const res = parseGtBulkInput(input, 'auto');
    assert.equal(res.ok, true);
    assert.equal(res.format, 'lines');
    assert.equal(res.rows.length, 4);
    assert.equal(res.rows[0].rawText, 'Wenckebach block');
    assert.equal(res.rows[1].rawText, 'Pheochromocytoma');
    assert.equal(res.rows[2].rawText, 'Nephrotic syndrome');
    assert.equal(res.rows[2].questionNo, '42');
    assert.equal(res.rows[3].rawText, 'Diabetic ketoacidosis');
  });

  it('parses CSV with headers, quoted commas, optional question no., subject, and disputed key', () => {
    const csv = [
      'Question No,Topic,Subject,Key Disputed',
      '14,"Mobitz type I, Wenckebach",Medicine,false',
      '88,Nephrotic syndrome,Pathology,true',
      '105,Rare eponym not in bank,OBGYN,yes',
    ].join('\r\n');

    const res = parseGtBulkInput(csv, 'csv');
    assert.equal(res.ok, true);
    assert.equal(res.format, 'csv');
    assert.equal(res.rows.length, 3);
    assert.equal(res.rows[0].rawText, 'Mobitz type I, Wenckebach');
    assert.equal(res.rows[0].questionNo, '14');
    assert.equal(res.rows[0].subjectHint, 'Medicine');
    assert.equal(res.rows[0].keyDisputed, false);

    assert.equal(res.rows[1].questionNo, '88');
    assert.equal(res.rows[1].keyDisputed, true);

    assert.equal(res.rows[2].subjectHint, 'OBGYN');
    assert.equal(res.rows[2].keyDisputed, true);
  });

  it('rejects malformed CSV with unclosed quotes and provides recovery guidance', () => {
    const badCsv = 'Topic,Subject\n"Unclosed quote,Medicine';
    const res = parseGtBulkInput(badCsv, 'csv');
    assert.equal(res.ok, false);
    assert.match(res.error, /unclosed/i);
    assert.ok(res.recovery.length > 10);
  });

  it('enforces row cap and marks truncated when input exceeds limit', () => {
    const lines = Array.from({length: MAX_IMPORT_ROWS + 15}, (_, i) => `Topic ${i + 1}`).join('\n');
    const res = parseGtBulkInput(lines, 'lines', MAX_IMPORT_ROWS);
    assert.equal(res.ok, true);
    assert.equal(res.rows.length, MAX_IMPORT_ROWS);
    assert.equal(res.totalFound, MAX_IMPORT_ROWS + 15);
    assert.equal(res.truncated, true);
  });
});

describe('parseAnkiTsv', () => {
  it('parses Anki directives, strips HTML, and extracts hierarchical subject tags', () => {
    const tsv = [
      '#separator:tab',
      '#html:true',
      '#tags column:3',
      '<b>Pheochromocytoma</b>\t<div>Alpha before beta blockade</div>\trecall subject::medicine status::open_trap',
      'Nephrotic syndrome\tPodocyte effacement\trecall subject::pathology',
    ].join('\n');

    const res = parseAnkiTsv(tsv);
    assert.equal(res.ok, true);
    assert.equal(res.format, 'tsv');
    assert.equal(res.rows.length, 2);
    assert.equal(res.rows[0].rawText, 'Pheochromocytoma');
    assert.equal(res.rows[0].backText, 'Alpha before beta blockade');
    assert.deepEqual(res.rows[0].tags, ['recall', 'subject::medicine', 'status::open_trap']);
  });

  it('returns an actionable error for comment-only or empty TSV', () => {
    const res = parseAnkiTsv('#separator:tab\n#html:false\n');
    assert.equal(res.ok, false);
    assert.match(res.error, /no anki cards/i);
    assert.ok(res.recovery.includes('.apkg'));
  });
});

describe('matchImportRows & supplementUnmatchedWithReleased', () => {
  it('assigns confidence thresholds (high, low/typo, unmatched) and resolves subject hints', () => {
    const parsed = parseGtBulkInput(
      [
        'Topic,Subject',
        'Pheochromocytoma,Medicine', // exact -> high
        'pheochromocytmoa,Medicine', // typo -> low
        'Completely unknown zebra syndrome,obgyn', // unmatched -> prefill OBGYN
      ].join('\n'),
      'csv',
    );
    assert.equal(parsed.ok, true);

    const matched = matchImportRows(parsed.rows, TEST_INDEX, SUBJECTS, {namespace: 'gt-1'});
    assert.equal(matched[0].confidence, 'high');
    assert.equal(matched[0].conceptId, 'MED-pheochromocytoma');
    assert.equal(matched[0].selected, true);

    assert.equal(matched[1].confidence, 'low');
    assert.equal(matched[1].conceptId, 'MED-pheochromocytoma');

    assert.equal(matched[2].confidence, 'unmatched');
    assert.equal(matched[2].conceptId, null);
    assert.equal(matched[2].notListedSubject, 'Obstetrics & Gynaecology');
    assert.equal(matchSubjectHint('obgyn', SUBJECTS), 'Obstetrics & Gynaecology');
  });

  it('supplements unmatched rows using /api/released-concept-labels fetcher', async () => {
    const parsed = parseGtBulkInput('Whipple triad', 'lines');
    assert.equal(parsed.ok, true);
    const initial = matchImportRows(parsed.rows, TEST_INDEX, SUBJECTS, {namespace: 'gt-2'});
    assert.equal(initial[0].confidence, 'unmatched');

    const supplemented = await supplementUnmatchedWithReleased(initial, async (q) => {
      if (q === 'Whipple triad') {
        return [{id: 'SUR-insulinoma', t: 'Insulinoma (Whipple triad)', s: 'Surgery', a: []}];
      }
      return [];
    });

    assert.equal(supplemented[0].conceptId, 'SUR-insulinoma');
    assert.equal(supplemented[0].source, 'released');
    assert.equal(supplemented[0].confidence, 'medium');
    assert.equal(supplemented[0].selected, true);
  });

  it('extracts embedded concepts from multi-word Anki question fronts', () => {
    const parsed = parseAnkiTsv(
      'What drug class must be given before beta-blockers in Pheochromocytoma?\tAlpha blockers\trecall subject::medicine',
    );
    assert.equal(parsed.ok, true);
    const matched = matchImportRows(parsed.rows, TEST_INDEX, SUBJECTS, {namespace: 'anki-1'});
    assert.equal(matched[0].conceptId, 'MED-pheochromocytoma');
    assert.equal(matched[0].confidence, 'medium');
    assert.equal(matched[0].selected, true);
  });
});

describe('deterministicRequestKey & submitBatchEntries', () => {
  const UUID_RE = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

  it('generates valid, stable UUIDs for identical inputs and distinct UUIDs for different rows', () => {
    const k1 = deterministicRequestKey('gt-abc', '0:Wenckebach::0');
    const k2 = deterministicRequestKey('gt-abc', '0:Wenckebach::0');
    const k3 = deterministicRequestKey('gt-abc', '1:Wenckebach::0');

    assert.match(k1, UUID_RE);
    assert.equal(k1, k2);
    assert.notEqual(k1, k3);
  });

  it('handles partial failure and idempotent retry with identical requestKeys', async () => {
    const seenKeys = new Map();
    let failOnce = true;

    const addEntryMock = async (input) => {
      // Simulate server idempotency by requestKey
      if (seenKeys.has(input.requestKey)) {
        return {ok: true, data: seenKeys.get(input.requestKey)};
      }
      if (input.conceptId === 'PAT-nephrotic' && failOnce) {
        failOnce = false;
        return {ok: false, message: 'Temporary network error'};
      }
      const id = `srv-${seenKeys.size + 1}`;
      seenKeys.set(input.requestKey, id);
      return {ok: true, data: id};
    };

    const items = [
      {
        id: 'row-1',
        requestKey: deterministicRequestKey('gt-1', 'row-1'),
        gtId: '00000000-0000-4000-8000-0000000000aa',
        conceptId: 'MED-pheochromocytoma',
        notListedSubject: null,
        questionNo: '12',
        keyDisputed: false,
      },
      {
        id: 'row-2',
        requestKey: deterministicRequestKey('gt-1', 'row-2'),
        gtId: '00000000-0000-4000-8000-0000000000aa',
        conceptId: 'PAT-nephrotic',
        notListedSubject: null,
        questionNo: '18',
        keyDisputed: false,
      },
    ];

    const firstRun = await submitBatchEntries(items, addEntryMock, {concurrency: 2});
    assert.equal(firstRun[0].ok, true);
    assert.equal(firstRun[1].ok, false);
    assert.equal(seenKeys.size, 1);

    // Retry only failed item using its exact same requestKey
    const failedItems = items.filter((_, i) => !firstRun[i].ok);
    const retryRun = await submitBatchEntries(failedItems, addEntryMock, {concurrency: 2});
    assert.equal(retryRun.length, 1);
    assert.equal(retryRun[0].ok, true);
    assert.equal(retryRun[0].requestKey, items[1].requestKey);
    assert.equal(seenKeys.size, 2);

    // Re-submitting already saved item returns same serverId without creating a 3rd entry
    const dupRun = await submitBatchEntries([items[0]], addEntryMock);
    assert.equal(dupRun[0].ok, true);
    assert.equal(dupRun[0].serverId, firstRun[0].serverId);
    assert.equal(seenKeys.size, 2);
  });
});
