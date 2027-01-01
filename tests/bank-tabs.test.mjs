import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {
  contrastSubjects,
  filterContrastCards,
  formatStemPreview,
  parseBankTab,
} from '../lib/bank-tabs.ts';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const SAMPLE_CARDS = [
  {
    cardId: '11111111-0000-4000-8000-000000000001',
    versionId: '22222222-0000-4000-8000-000000000001',
    conceptA: 'MED-crohn',
    conceptB: 'MED-uc',
    titleA: 'Crohn disease',
    titleB: 'Ulcerative colitis',
    subject: 'Medicine',
    rows: [
      {feature: 'Distribution', a: 'Skip lesions, transmural', b: 'Continuous from rectum, mucosal'},
      {feature: 'Granulomas', a: 'Non-caseating', b: 'Absent'},
    ],
    tell: 'Skip lesions with transmural inflammation point to Crohn; continuous rectal disease points to UC.',
    sources: [],
    reviewBasis: 'clinician',
  },
  {
    cardId: '11111111-0000-4000-8000-000000000002',
    versionId: '22222222-0000-4000-8000-000000000002',
    conceptA: 'PAT-nephritic',
    conceptB: 'PAT-nephrotic',
    titleA: 'Nephritic syndrome',
    titleB: 'Nephrotic syndrome',
    subject: 'Pathology',
    rows: [{feature: 'Urine sediment', a: 'RBC casts', b: 'Fatty casts, oval fat bodies'}],
    tell: 'RBC casts with hypertension indicate nephritic; massive proteinuria with edema indicates nephrotic.',
    sources: [],
    reviewBasis: 'clinician',
  },
  {
    cardId: '11111111-0000-4000-8000-000000000003',
    versionId: '22222222-0000-4000-8000-000000000003',
    conceptA: 'MED-siadh',
    conceptB: 'MED-di',
    titleA: 'SIADH',
    titleB: 'Diabetes insipidus',
    subject: 'Medicine',
    rows: [{feature: 'Serum sodium', a: 'Hyponatremia', b: 'Hypernatremia'}],
    tell: 'Euvolemic hyponatremia with concentrated urine is SIADH.',
    sources: [],
    reviewBasis: 'clinician',
  },
];

test('parseBankTab accepts saved, notes, and contrast, defaults everything else to subjects', () => {
  assert.equal(parseBankTab('saved'), 'saved');
  assert.equal(parseBankTab('notes'), 'notes');
  assert.equal(parseBankTab('contrast'), 'contrast');
  assert.equal(parseBankTab(['saved', 'contrast']), 'saved');
  assert.equal(parseBankTab(['notes', 'saved']), 'notes');
  assert.equal(parseBankTab('subjects'), 'subjects');
  assert.equal(parseBankTab('unknown'), 'subjects');
  assert.equal(parseBankTab(undefined), 'subjects');
  assert.equal(parseBankTab(null), 'subjects');
});

test('contrastSubjects returns sorted unique subjects with accurate counts', () => {
  assert.deepEqual(contrastSubjects(SAMPLE_CARDS), [
    {subject: 'Medicine', count: 2},
    {subject: 'Pathology', count: 1},
  ]);
  assert.deepEqual(contrastSubjects([]), []);
});

test('filterContrastCards filters by subject and keyword across titles, tell, and rows', () => {
  assert.equal(filterContrastCards(SAMPLE_CARDS, null, '').length, 3);
  assert.deepEqual(
    filterContrastCards(SAMPLE_CARDS, 'Medicine', '').map((c) => c.cardId),
    [SAMPLE_CARDS[0].cardId, SAMPLE_CARDS[2].cardId],
  );
  assert.deepEqual(
    filterContrastCards(SAMPLE_CARDS, null, 'RBC casts').map((c) => c.cardId),
    [SAMPLE_CARDS[1].cardId],
  );
  assert.deepEqual(
    filterContrastCards(SAMPLE_CARDS, 'Medicine', 'skip lesions').map((c) => c.cardId),
    [SAMPLE_CARDS[0].cardId],
  );
  assert.deepEqual(filterContrastCards(SAMPLE_CARDS, 'Pathology', 'SIADH'), []);
});

test('formatStemPreview normalizes whitespace and truncates cleanly', () => {
  assert.equal(formatStemPreview('  A 45-year-old\n  man presents   with fever.  ', 100), 'A 45-year-old man presents with fever.');
  const long = 'A '.repeat(150).trim();
  const preview = formatStemPreview(long, 60);
  assert.ok(preview.length <= 60);
  assert.ok(preview.endsWith('…'));
});

test('Questions hub Saved and Contrast tab contracts', () => {
  const bankPage = src('app/(student)/bank/page.tsx');
  assert.match(bankPage, /\bbankBundle\s*\(\s*\{\s*includeContrasts:\s*initialTab === 'contrast'\s*\}\s*\)/);
  assert.match(bankPage, /contrastCount=\{contrastCount\}/);
  assert.match(bankPage, /initialContrasts=\{initialContrasts\}/);
  assert.match(bankPage, /parseBankTab/);
  assert.match(bankPage, /<BankHub/);

  const trapsSrc = src('lib/traps.ts');
  const bankBundleSrc = trapsSrc.match(/export async function bankBundle[\s\S]*?\n\}\n/)[0];
  assert.match(bankBundleSrc, /traps\.count_released_contrasts\(\)/);
  assert.match(bankBundleSrc, /traps\.list_released_contrast_summaries\(\)/);
  assert.match(bankBundleSrc, /bank_pool_source_counts/);
  assert.match(bankBundleSrc, /errorCode\(e\)!=='42883'/);
  assert.match(bankBundleSrc, /includeContrasts\?listReleasedContrastSummaries\(\):countReleasedContrasts\(\)/);
  assert.match(trapsSrc, /export async function countReleasedContrasts[\s\S]*?listReleasedContrasts\(\)/);
  assert.match(trapsSrc, /export async function listReleasedContrastSummaries[\s\S]*?listReleasedContrasts\(\)/);

  const bankHub = src('components/student/BankHub.tsx');
  assert.match(bankHub, /id:\s*'notes',\s*label:\s*'Notes'/);
  assert.match(bankHub, /import\('\.\/BankSavedTab'\)/);
  assert.match(bankHub, /import\('\.\/BankNotesTab'\)/);
  assert.match(bankHub, /import\('\.\/BankContrastTab'\)/);
  assert.match(bankHub, /ssr:\s*false/);
  assert.doesNotMatch(bankHub, /BookmarkTagBar|ManageTagsSheet|QuestionNoteEditor|from '\.\/SetBuilder'/);
  assert.doesNotMatch(bankHub, /\b(contrastSubjects|filterContrastCards)\b/);

  const savedTab = src('components/student/BankSavedTab.tsx');
  assert.match(savedTab, /savedBankPageAction/);
  assert.doesNotMatch(savedTab, /\bbankPageAction\b/);
  assert.match(savedTab, /toggleSavedItemAction/);
  assert.match(savedTab, /\/bank\/practice\?custom=1&sources=saved/);
  assert.match(savedTab, /<Button[\s\S]*?variant="danger-ghost"[\s\S]*?size="md"[\s\S]*?loading=\{busy\}[\s\S]*?Unsave/);
  assert.doesNotMatch(savedTab, /rd-saved-unsave/);
  // Never expose answer keys or rationales in Saved tab.
  assert.doesNotMatch(savedTab, /answerIndex|answerIndices|rationale/);

  const notesTab = src('components/student/BankNotesTab.tsx');
  assert.match(notesTab, /searchQuestionNotesAction/);
  assert.match(notesTab, /\/bank\/practice\?custom=1&sources=noted/);
  assert.doesNotMatch(notesTab, /answerIndex|answerIndices|rationale/);

  const contrastTab = src('components/student/BankContrastTab.tsx');
  assert.match(contrastTab, /listReleasedContrastSummariesAction/);
  assert.match(contrastTab, /contrastSubjects/);
  assert.match(contrastTab, /filterContrastCards/);
  assert.match(contrastTab, /Loading contrast cards…/);
  assert.match(contrastTab, /Retry/);
  assert.match(contrastTab, /\/contrast\/\$\{card\.cardId\}\?practice=1/);
  assert.match(contrastTab, /Test pair/);
  assert.doesNotMatch(contrastTab, />\s*Compare\s*</);
  assert.doesNotMatch(contrastTab, /answerIndex|answerIndices|rationale/);

  const contrastPage = src('app/(student)/contrast/[cardId]/page.tsx');
  assert.match(contrastPage, /href="\/bank\?tab=contrast"/);
  assert.doesNotMatch(contrastPage, /href="\/bank"/);
  assert.match(contrastPage, /<ContrastCardView card=\{card\} \/>/);

  const contrastView = src('components/student/ContrastCardView.tsx');
  assert.match(contrastView, /backHref="\/bank\?tab=contrast"/);
  assert.doesNotMatch(contrastView, /href="\/bank"/);
});
