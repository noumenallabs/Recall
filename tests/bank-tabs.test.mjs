import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {test} from 'node:test';
import vm from 'node:vm';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {
  contrastSubjects,
  filterContrastCards,
  formatStemPreview,
  parseBankTab,
} from '../lib/bank-tabs.ts';
import {
  EMPTY_BOOKMARK_TAG_SUMMARY,
  PRESET_BOOKMARK_TAGS,
  UNTAGGED_TAG_KEY,
  formatSavedPracticeLabel,
} from '../lib/bookmark-tags.ts';

const require = createRequire(import.meta.url);
const swc = require('next/dist/build/swc/index.js');
const ROOT = path.resolve(new URL('..', import.meta.url).pathname);

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const tsxModuleCache = new Map();

function loadTsxModule(relPath) {
  const absPath = path.resolve(ROOT, relPath);
  if (tsxModuleCache.has(absPath)) return tsxModuleCache.get(absPath).exports;

  const code = readFileSync(absPath, 'utf8');
  const transformed = swc.transformSync(code, {
    filename: absPath,
    jsc: {
      parser: {syntax: 'typescript', tsx: true},
      transform: {react: {runtime: 'automatic'}},
      target: 'es2022',
    },
    module: {type: 'commonjs'},
  });

  const mod = {exports: {}};
  tsxModuleCache.set(absPath, mod);

  const localRequire = (specifier) => {
    if (specifier === './actions-context') {
      return {
        __esModule: true,
        useStudentActions: () => ({actions: {}}),
      };
    }
    if (specifier === 'next/link') {
      return {
        __esModule: true,
        default: ({href, children, ...rest}) => React.createElement('a', {href, ...rest}, children),
      };
    }
    if (specifier === 'lucide-react') {
      return new Proxy(
        {},
        {
          get: (_target, prop) => {
            if (prop === '__esModule') return true;
            return (props) => React.createElement('svg', {'data-icon': String(prop), ...props});
          },
        },
      );
    }
    if (specifier.startsWith('.')) {
      const base = path.resolve(path.dirname(absPath), specifier);
      for (const ext of ['.tsx', '.ts', '.mjs', '.js']) {
        const candidate = base.endsWith(ext) ? base : `${base}${ext}`;
        try {
          readFileSync(candidate, 'utf8');
          if (candidate.endsWith('.tsx') || candidate.endsWith('.ts')) {
            return loadTsxModule(path.relative(ROOT, candidate));
          }
          return require(candidate);
        } catch {
          // try next extension
        }
      }
    }
    return require(specifier);
  };

  const fn = vm.runInThisContext(`(function(exports, require, module, __filename, __dirname) {${transformed.code}\n})`, {
    filename: absPath,
  });
  fn(mod.exports, localRequire, mod, absPath, path.dirname(absPath));
  return mod.exports;
}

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
  assert.match(savedTab, /sources:\s*\['saved'\]/);
  assert.match(savedTab, /bankPageAction/);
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

test('formatSavedPracticeLabel suppresses stale counts when count is null', () => {
  const sampleTags = PRESET_BOOKMARK_TAGS.map((p) => ({key: p.key, label: p.label}));
  assert.equal(
    formatSavedPracticeLabel({selectedTags: [], tags: sampleTags, subject: '', count: null}),
    'Practise saved',
  );
  assert.equal(
    formatSavedPracticeLabel({selectedTags: [], tags: sampleTags, subject: 'Medicine', count: null}),
    'Practise saved in Medicine',
  );
  assert.equal(
    formatSavedPracticeLabel({selectedTags: ['preset:high_yield'], tags: sampleTags, subject: '', count: null}),
    'Practise High-yield',
  );
  assert.equal(
    formatSavedPracticeLabel({selectedTags: [UNTAGGED_TAG_KEY], tags: sampleTags, subject: 'Pathology', count: null}),
    'Practise untagged in Pathology',
  );
  assert.equal(
    formatSavedPracticeLabel({
      selectedTags: ['preset:high_yield', 'preset:confusing'],
      tags: sampleTags,
      subject: 'Medicine',
      count: null,
    }),
    'Practise tagged in Medicine',
  );
});

test('BankContrastTab renders loading state on first render when contrasts is null and contrastCount > 0', () => {
  const {BankContrastTab} = loadTsxModule('components/student/BankContrastTab.tsx');
  const noopAct = {
    bankPageAction: async () => ({ok: false, message: 'noop'}),
    toggleSavedItemAction: async () => ({ok: false, message: 'noop'}),
    createCustomRunAction: async () => ({ok: false, message: 'noop'}),
    dismissCustomRunAction: async () => ({ok: false, message: 'noop'}),
    listReleasedContrastSummariesAction: async () => ({ok: true, data: []}),
  };

  const pendingHtml = renderToStaticMarkup(
    React.createElement(BankContrastTab, {
      contrasts: null,
      contrastCount: 3,
      act: noopAct,
      onContrastsLoaded: () => {},
      onSelectTab: () => {},
    }),
  );
  assert.match(pendingHtml, /Loading contrast cards…/);
  assert.doesNotMatch(pendingHtml, /No contrast cards yet\./);

  const emptyHtml = renderToStaticMarkup(
    React.createElement(BankContrastTab, {
      contrasts: null,
      contrastCount: 0,
      act: noopAct,
      onContrastsLoaded: () => {},
      onSelectTab: () => {},
    }),
  );
  assert.match(emptyHtml, /No contrast cards yet\./);
  assert.doesNotMatch(emptyHtml, /Loading contrast cards…/);
});

test('BankSavedTab and BankNotesTab render disabled CTA and loading state on first render while initial scope loads', () => {
  const {BankSavedTab} = loadTsxModule('components/student/BankSavedTab.tsx');
  const {BankNotesTab} = loadTsxModule('components/student/BankNotesTab.tsx');
  const noopAct = {
    bankPageAction: async () => ({ok: false, message: 'noop'}),
    toggleSavedItemAction: async () => ({ok: false, message: 'noop'}),
    createCustomRunAction: async () => ({ok: false, message: 'noop'}),
    dismissCustomRunAction: async () => ({ok: false, message: 'noop'}),
    listBookmarkTagsAction: async () => ({ok: true, data: EMPTY_BOOKMARK_TAG_SUMMARY}),
    getSavedItemTagsAction: async () => ({ok: true, data: {}}),
    searchQuestionNotesAction: async () => ({ok: false, message: 'noop'}),
  };
  const subjects = [
    {subject: 'Medicine', count: 10, unattempted: 5, due: 2, weak: 1},
    {subject: 'Pathology', count: 8, unattempted: 4, due: 1, weak: 0},
  ];

  const savedHtml = renderToStaticMarkup(
    React.createElement(BankSavedTab, {
      subjects,
      savedCount: 5,
      notesCount: 2,
      savedSeed: 'seed',
      tagSummary: EMPTY_BOOKMARK_TAG_SUMMARY,
      onTagSummaryChange: () => {},
      preview: false,
      act: noopAct,
      onSelectTab: () => {},
      onSavedCountChange: () => {},
      onNotesCountDelta: () => {},
    }),
  );
  assert.match(savedHtml, /Loading saved questions…/);
  assert.match(savedHtml, /<button[^>]*disabled=""[^>]*>Practise saved<\/button>/);
  assert.doesNotMatch(savedHtml, /Practise saved \(5\)/);

  const notesHtml = renderToStaticMarkup(
    React.createElement(BankNotesTab, {
      subjects,
      notesCount: 4,
      preview: false,
      act: noopAct,
      onSelectTab: () => {},
      onNotesCountChange: () => {},
    }),
  );
  assert.match(notesHtml, /Loading personal notes…/);
  assert.match(notesHtml, /<button[^>]*disabled=""[^>]*>Practise noted \(4\)<\/button>/);
});

test('Question Bank tabs enforce async rejection recovery, empty-state guards, and scope-aware CTA locks', () => {
  const savedTab = src('components/student/BankSavedTab.tsx');
  // Initial load rejection handler clears savedLoading, sets savedError, and announces assertively.
  assert.match(
    savedTab,
    /\.bankPageAction\([\s\S]*?\.catch\(\(\) => \{\s*if \(reqId !== savedRequestRef\.current\) return;\s*const msg = 'Could not load saved questions\. Try again\.';\s*setSavedLoading\(false\);\s*setSavedError\(msg\);\s*announceAssertive\(msg\);\s*\}\)/,
  );
  // loadMoreSaved wraps bankPageAction in try/catch/finally clearing savedLoadingMore.
  const loadMoreSaved = savedTab.match(/async function loadMoreSaved\(\)\s*\{[\s\S]*?\n  \}/)?.[0] ?? '';
  assert.match(loadMoreSaved, /try\s*\{[\s\S]*?await act\.bankPageAction\(/);
  assert.match(loadMoreSaved, /catch\s*\{[\s\S]*?setSavedError\(msg\);\s*announceAssertive\(msg\);/);
  assert.match(loadMoreSaved, /finally\s*\{\s*if \(reqId === savedRequestRef\.current\)\s*\{\s*setSavedLoadingMore\(false\);\s*\}\s*\}/);

  // handleUnsave wraps toggleSavedItemAction in try/catch/finally clearing unsavingIds[itemId].
  const handleUnsave = savedTab.match(/async function handleUnsave\(itemId: string\)\s*\{[\s\S]*?\n  \}/)?.[0] ?? '';
  assert.match(handleUnsave, /try\s*\{[\s\S]*?await act\.toggleSavedItemAction\(itemId\)/);
  assert.match(handleUnsave, /catch\s*\{[\s\S]*?setSavedError\(msg\);\s*announceAssertive\(msg\);/);
  assert.match(handleUnsave, /finally\s*\{\s*setUnsavingIds\(/);

  // Secondary tag fetches guard against unhandled rejections.
  const refreshTagSummary = savedTab.match(/const refreshTagSummary = useCallback\(async \(\) => \{[\s\S]*?\n  \}, \[/)?.[0] ?? '';
  assert.match(refreshTagSummary, /try\s*\{[\s\S]*?listBookmarkTagsAction[\s\S]*?\}\s*catch/);
  assert.match(savedTab, /void listBookmarkTagsAction\(subjectArg, 'any'\)[\s\S]*?\.catch\(\(\) => \{/);
  const itemTagCalls = savedTab.match(/void getSavedItemTagsAction\([^)]+\)[\s\S]*?\.catch\(\(\) => \{/g) ?? [];
  assert.equal(itemTagCalls.length, 2, 'both getSavedItemTagsAction calls must attach a .catch() handler');

  // Scope-aware CTA lock and stale count suppression.
  assert.match(savedTab, /const savedScopePending = savedCount > 0 && \(savedLoading \|\| savedLoadedScope !== savedScopeKey\);/);
  assert.match(savedTab, /const activeScopedSavedCount = savedScopePending\s*\?\s*null/);
  assert.match(savedTab, /const savedPracticeDisabled =\s*savedScopePending \|\| activeScopedSavedCount === null \|\| activeScopedSavedCount === 0 \|\| Boolean\(savedError\);/);

  const notesTab = src('components/student/BankNotesTab.tsx');
  // Initial search rejection handler clears notesLoading, sets notesError, and announces assertively.
  assert.match(
    notesTab,
    /void searchNotes\(\{[\s\S]*?\.catch\(\(\) => \{\s*if \(reqId !== notesRequestRef\.current\) return;\s*const msg = 'Could not load personal notes\. Try again\.';\s*setNotesLoading\(false\);\s*setNotesError\(msg\);\s*announceAssertive\(msg\);\s*\}\)/,
  );
  // loadMoreNotes wraps searchNotes in try/catch/finally clearing notesLoadingMore.
  const loadMoreNotes = notesTab.match(/async function loadMoreNotes\(\)\s*\{[\s\S]*?\n  \}/)?.[0] ?? '';
  assert.match(loadMoreNotes, /try\s*\{[\s\S]*?await searchNotes\(/);
  assert.match(loadMoreNotes, /catch\s*\{[\s\S]*?setNotesError\(msg\);\s*announceAssertive\(msg\);/);
  assert.match(loadMoreNotes, /finally\s*\{\s*if \(reqId === notesRequestRef\.current\)\s*\{\s*setNotesLoadingMore\(false\);\s*\}\s*\}/);

  // Error-plus-empty guard prevents rendering empty state while notesError is active.
  assert.match(notesTab, /:\s*notesError && notesItems\.length === 0 \? null : notesItems\.length === 0 \?/);

  // Subject scope pending lock and unfiltered practice CTA preservation during zero-match keyword search.
  assert.match(notesTab, /const notesSubjectScopePending =/);
  assert.match(notesTab, /const hasPracticeableNotes = notesDebouncedQuery \? notesCount > 0 : notesTotalMatching > 0;/);
  assert.match(notesTab, /const notesPracticeDisabled =\s*!hasPracticeableNotes \|\| notesSubjectScopePending \|\| Boolean\(notesError\);/);

  const contrastTab = src('components/student/BankContrastTab.tsx');
  assert.match(contrastTab, /const \[loading, setLoading\] = useState\(\(\) => contrasts === null && contrastCount > 0\);/);
});
