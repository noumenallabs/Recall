// Local stand-in actions and fixtures for the visual preview (/preview/[screen]).
// Kept separate from ./actions so production student routes never bundle preview fixtures.
import type {ConceptEntry} from '../../lib/concept-search';
import type {
  FlashcardDeck,
  FlashcardItem,
  HuntItem,
  QuestionHighlightsEntry,
  StudyCard,
} from '../../lib/traps';
import {previewFlashcardIntervalDays} from '../../lib/flashcards';
import {
  MAX_CUSTOM_BOOKMARK_TAGS,
  PRESET_BOOKMARK_TAGS,
  UNTAGGED_TAG_KEY,
  validateBookmarkTagLabel,
  type BookmarkTag,
  type BookmarkTagSummary,
} from '../../lib/bookmark-tags';
import {
  hasAnyQuestionHighlights,
  mergeQuestionHighlights,
  normalizeQuestionHighlights,
} from '../../lib/question-tools';
import type {StudentActions} from './actions';

const previewHighlights: Record<string, QuestionHighlightsEntry> = {};

const previewDecks: FlashcardDeck[] = [
  {
    id: '00000000-0000-4000-8000-000000000501',
    name: 'Pharmacology',
    totalCards: 2,
    dueCards: 2,
    createdAt: '2026-12-28T08:00:00Z',
    updatedAt: '2026-12-30T08:00:00Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000502',
    name: 'Pathology',
    totalCards: 1,
    dueCards: 1,
    createdAt: '2026-12-28T08:00:00Z',
    updatedAt: '2026-12-30T08:00:00Z',
  },
];

const previewFlashcards: FlashcardItem[] = [
  {
    id: '00000000-0000-4000-8000-000000000601',
    deckId: '00000000-0000-4000-8000-000000000501',
    deckName: 'Pharmacology',
    cardType: 'cloze',
    front: 'Aminoglycosides bind the {{c1::30S ribosomal subunit}} and block initiation complex formation.',
    back: 'Bactericidal; require O2-dependent uptake so ineffective against strict anaerobes.',
    sourceItemId: '00000000-0000-4000-8000-0000000000a3',
    sourceSubject: 'Pharmacology',
    sourceTitle: 'Aminoglycoside mechanism',
    intervalDays: 0,
    dueOn: '2026-12-31',
    reps: 0,
    lapses: 0,
    lastReviewedAt: null,
    createdAt: '2026-12-29T10:00:00Z',
    updatedAt: '2026-12-29T10:00:00Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000602',
    deckId: '00000000-0000-4000-8000-000000000501',
    deckName: 'Pharmacology',
    cardType: 'basic',
    front: 'Which antibiotic class causes irreversible ototoxicity and nephrotoxicity via 30S inhibition?',
    back: 'Aminoglycosides (e.g., gentamicin, amikacin, streptomycin).',
    sourceItemId: '00000000-0000-4000-8000-0000000000a3',
    sourceSubject: 'Pharmacology',
    sourceTitle: 'Aminoglycoside toxicity',
    intervalDays: 2,
    dueOn: '2026-12-31',
    reps: 1,
    lapses: 0,
    lastReviewedAt: '2026-12-29T10:00:00Z',
    createdAt: '2026-12-28T10:00:00Z',
    updatedAt: '2026-12-29T10:00:00Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000603',
    deckId: '00000000-0000-4000-8000-000000000502',
    deckName: 'Pathology',
    cardType: 'cloze',
    front: 'Aschoff bodies with {{c1::Anitschkow caterpillar cells}} are pathognomonic for rheumatic fever.',
    back: 'Seen in the myocardium during acute rheumatic pancarditis.',
    sourceItemId: '00000000-0000-4000-8000-0000000000a2',
    sourceSubject: 'Pathology',
    sourceTitle: 'Acute rheumatic fever',
    intervalDays: 0,
    dueOn: '2026-12-31',
    reps: 0,
    lapses: 0,
    lastReviewedAt: null,
    createdAt: '2026-12-29T12:00:00Z',
    updatedAt: '2026-12-29T12:00:00Z',
  },
];

const PREVIEW_DELAY_MS = 350;
const wait = () => new Promise<void>((resolve) => setTimeout(resolve, PREVIEW_DELAY_MS));

/** Index of the correct option in every preview question. */
const PREVIEW_ANSWER_INDEX = 1;

export const PREVIEW_INDEX: ConceptEntry[] = [
  {id: 'FIX-a', t: 'Fixture concept A', s: 'Anatomy', a: ['fixture alpha']},
  {id: 'FIX-b', t: 'Fixture concept B', s: 'Physiology', a: []},
  {id: 'FIX-c', t: 'Fixture concept C', s: 'Pathology', a: ['fixture gamma']},
  {id: 'FIX-d', t: 'Fixture concept D', s: 'Pharmacology', a: []},
];

const PREVIEW_HUNT: HuntItem[] = [1, 2, 3, 4, 5].map((n) => ({
  itemId: `00000000-0000-4000-8000-00000000000${n}`,
  versionId: `11111111-0000-4000-8000-00000000000${n}`,
  selectionKind: 'single', reviewedAt: null,
  conceptId: `FIX-${n}`,
  title: `Fixture concept ${n}`,
  stem: `Fixture question ${n}: which option is the placeholder answer?`,
  options: ['Fixture option one', 'Fixture option two', 'Fixture option three', 'Fixture option four'],
  reviewBasis: 'ai',
}));

const PREVIEW_SAVED_ITEMS = [
  {
    itemId: '00000000-0000-4000-8000-0000000000a1',
    versionId: '11111111-0000-4000-8000-0000000000a1',
    selectionKind: 'single' as const,
    reviewedAt: null,
    conceptId: 'FIX-a',
    title: 'Fixture concept A',
    subject: 'Medicine',
    stem: 'Fixture saved question 1: a placeholder clinical vignette demonstrating how a bookmarked stem appears in the Saved tab without exposing any answer key.',
    options: ['Option A', 'Option B', 'Option C', 'Option D'],
    reviewBasis: 'clinician' as const,
    posHash: '00000000000000000000000000000001',
  },
  {
    itemId: '00000000-0000-4000-8000-0000000000a2',
    versionId: '11111111-0000-4000-8000-0000000000a2',
    selectionKind: 'single' as const,
    reviewedAt: null,
    conceptId: 'FIX-b',
    title: 'Fixture concept B',
    subject: 'Pathology',
    stem: 'Fixture saved question 2: placeholder stem saved for last-minute exam revision.',
    options: ['Option A', 'Option B', 'Option C', 'Option D'],
    reviewBasis: 'ai' as const,
    posHash: '00000000000000000000000000000002',
  },
  {
    itemId: '00000000-0000-4000-8000-0000000000a3',
    versionId: '11111111-0000-4000-8000-0000000000a3',
    selectionKind: 'single' as const,
    reviewedAt: null,
    conceptId: 'FIX-c',
    title: 'Fixture concept C',
    subject: 'Pharmacology',
    stem: 'Fixture saved question 3: placeholder stem for quick pre-exam review.',
    options: ['Option A', 'Option B', 'Option C', 'Option D'],
    reviewBasis: 'clinician' as const,
    posHash: '00000000000000000000000000000003',
  },
];

const previewCustomTags: Array<{key: string; label: string}> = [
  {key: '00000000-0000-4000-8000-000000000101', label: 'Pharma drugs'},
  {key: '00000000-0000-4000-8000-000000000102', label: 'Endocrine pearls'},
];

const previewItemTags: Record<string, string[]> = {
  '00000000-0000-4000-8000-0000000000a1': ['preset:high_yield', '00000000-0000-4000-8000-000000000102'],
  '00000000-0000-4000-8000-0000000000a2': ['preset:confusing'],
  '00000000-0000-4000-8000-0000000000a3': ['preset:high_yield', '00000000-0000-4000-8000-000000000101'],
};

const PREVIEW_QUESTION_NOTES = {
  '00000000-0000-4000-8000-0000000000a1': {
    note: 'Remember: check potassium before starting insulin; correct hypokalaemia first.',
    createdAt: '2026-12-18T08:00:00Z',
    updatedAt: '2026-12-18T08:00:00Z',
  },
  '00000000-0000-4000-8000-0000000000a3': {
    note: 'High-yield pearl: drug of choice in pregnancy differs from non-pregnant adults.',
    createdAt: '2026-12-19T10:30:00Z',
    updatedAt: '2026-12-19T10:30:00Z',
  },
};

function buildPreviewTagSummary(subjects?: string[] | null): BookmarkTagSummary {
  const scoped = subjects && subjects.length > 0
    ? PREVIEW_SAVED_ITEMS.filter((item) => item.subject && subjects.includes(item.subject))
    : PREVIEW_SAVED_ITEMS;
  const countFor = (key: string) =>
    scoped.filter((item) => (previewItemTags[item.itemId] ?? []).includes(key)).length;
  const tags: BookmarkTag[] = [
    ...PRESET_BOOKMARK_TAGS.map((p) => ({key: p.key, label: p.label, isPreset: true, count: countFor(p.key)})),
    ...previewCustomTags.map((c) => ({key: c.key, label: c.label, isPreset: false, count: countFor(c.key)})),
  ];
  const untaggedCount = scoped.filter((item) => (previewItemTags[item.itemId] ?? []).length === 0).length;
  return {
    tags,
    totalSaved: scoped.length,
    untaggedCount,
    customCount: previewCustomTags.length,
    maxCustomTags: MAX_CUSTOM_BOOKMARK_TAGS,
  };
}

export const previewActions: StudentActions = {
  logGtAction: async () => {
    await wait();
    return {ok: true, data: '00000000-0000-4000-8000-0000000000aa'};
  },
  updateGtAction: async () => {
    await wait();
    return {ok: true, data: true};
  },
  deleteGtAction: async () => {
    await wait();
    return {ok: true, data: true};
  },
  addEntryAction: async () => {
    await wait();
    return {ok: true, data: '00000000-0000-4000-8000-0000000000bb'};
  },
  addEntriesBatchAction: async (input) => {
    await wait();
    return {
      ok: true,
      data: input.entries.map((entry, idx) => ({
        id: entry.id,
        requestKey: entry.requestKey,
        ok: true,
        serverId: `00000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
        error: null,
      })),
    };
  },
  removeEntryAction: async () => {
    await wait();
    return {ok: true, data: true};
  },
  answerAction: async (input) => {
    await wait();
    const correct = input.selectedIndices.length === 1 && input.selectedIndices[0] === PREVIEW_ANSWER_INDEX;
    const tomorrow = new Date(Date.now() + 86_400_000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const dueOn = `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}`;
    return {
      ok: true,
      data: {
        correct,
        versionId: input.versionId, answerIndex: PREVIEW_ANSWER_INDEX, answerIndices: [PREVIEW_ANSWER_INDEX],
        dueOn, sources: [],
        cleared: correct,
        conceptId: 'FIX-a',
        conceptSummary: {
          title: 'Beta-lactam resistance mechanisms',
          core: 'Extended-spectrum beta-lactamases hydrolyze third-generation cephalosporins and aztreonam, while carbapenems remain stable.',
          trap: 'Do not pick aztreonam for ESBL-producing Gram-negative rods; only carbapenems resist hydrolysis.',
        },
        options: ['Fixture option one', 'Fixture option two', 'Fixture option three', 'Fixture option four'].map(
          (text, i) => ({text, rationale: `Fixture rationale for option ${i + 1}. Placeholder text only.`}),
        ),
        optionShares: null,
        findings: [],
        contrastCard: null,
        customRunUpdated: Boolean(input.customRun?.runId),
      },
    };
  },
  prefetchDailyPackAction: async () => ({ok: true, data: {items: [], doneToday: 0, size: 20, emptyReason: null}}),
  previewIntervalsAction: async () => ({ok: true, data: {sure: 3, unsure: 2, guess: 1, wrong: 1, sameDay: false}}),
  cardHistoryAction: async (itemId) => ({
    ok: true,
    data: {
      itemId,
      today: '2026-12-29',
      schedule: {
        intervalDays: 6,
        dueOn: '2027-01-04',
        reps: 4,
        lapses: 1,
        lastAt: '2026-12-29T09:15:00.000Z',
      },
      attempts: [
        {createdAt: '2026-12-29T09:15:00.000Z', correct: true, confidence: 'sure', mode: 'retest'},
        {createdAt: '2026-12-26T08:40:00.000Z', correct: true, confidence: 'unsure', mode: 'retest'},
        {createdAt: '2026-12-24T14:20:00.000Z', correct: false, confidence: 'unsure', mode: 'practice'},
        {createdAt: '2026-12-20T11:05:00.000Z', correct: true, confidence: 'sure', mode: 'retest'},
      ],
    },
  }),
  undoLastAttemptAction: async (input) => {
    await wait();
    return {
      ok: true,
      data: {
        undone: true,
        itemId: input?.itemId ?? '00000000-0000-4000-8000-000000000001',
        conceptId: 'FIX-a',
        mode: input?.mode ?? 'daily',
      },
    };
  },
  buryItemAction: async (itemId) => {
    await wait();
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    return {ok: true, data: {itemId, buriedUntil: tomorrow}};
  },
  unburyItemAction: async (itemId) => {
    await wait();
    return {ok: true, data: {itemId, buriedUntil: null}};
  },
  suspendItemAction: async (itemId) => {
    await wait();
    return {ok: true, data: {itemId, suspended: true}};
  },
  unsuspendItemAction: async (itemId) => {
    await wait();
    return {ok: true, data: {itemId, suspended: false}};
  },
  suspendedItemsAction: async () => ({ok: true, data: []}),
  toggleSavedItemAction: async () => ({ok: true, data: {saved: false}}),
  listBookmarkTagsAction: async (subjects) => ({ok: true, data: buildPreviewTagSummary(subjects)}),
  getSavedItemTagsAction: async (itemIds) => {
    const out: Record<string, string[]> = {};
    const ids = itemIds ?? Object.keys(previewItemTags);
    for (const id of ids) {
      if (previewItemTags[id]?.length) out[id] = [...previewItemTags[id]];
    }
    return {ok: true, data: out};
  },
  createBookmarkTagAction: async (label) => {
    const checked = validateBookmarkTagLabel(label);
    if (!checked.ok) return {ok: false, message: checked.message};
    if (previewCustomTags.length >= MAX_CUSTOM_BOOKMARK_TAGS) {
      return {ok: false, message: 'You can create up to 20 custom tags. Delete or rename an existing tag first.'};
    }
    if (previewCustomTags.some((t) => t.label.toLowerCase() === checked.label.toLowerCase())) {
      return {ok: false, message: 'You already have a tag with that name.'};
    }
    const key = `00000000-0000-4000-8000-${String(1000 + previewCustomTags.length).padStart(12, '0')}`;
    previewCustomTags.push({key, label: checked.label});
    return {ok: true, data: {key, label: checked.label, isPreset: false, count: 0}};
  },
  renameBookmarkTagAction: async (tagId, label) => {
    const checked = validateBookmarkTagLabel(label);
    if (!checked.ok) return {ok: false, message: checked.message};
    const tag = previewCustomTags.find((t) => t.key === tagId);
    if (!tag) return {ok: false, message: 'That tag could not be found.'};
    tag.label = checked.label;
    return {ok: true, data: {key: tag.key, label: tag.label, isPreset: false, count: 0}};
  },
  deleteBookmarkTagAction: async (tagId) => {
    const idx = previewCustomTags.findIndex((t) => t.key === tagId);
    if (idx < 0) return {ok: true, data: false};
    previewCustomTags.splice(idx, 1);
    for (const id of Object.keys(previewItemTags)) {
      previewItemTags[id] = previewItemTags[id].filter((k) => k !== tagId);
    }
    return {ok: true, data: true};
  },
  toggleSavedItemTagAction: async (itemId, tagKey) => {
    const curr = previewItemTags[itemId] ?? [];
    const attached = !curr.includes(tagKey);
    const next = attached ? [...curr, tagKey] : curr.filter((k) => k !== tagKey);
    previewItemTags[itemId] = next;
    return {ok: true, data: {itemId, tagKey, attached, tags: next}};
  },
  saveQuestionNoteAction: async (itemId, note) => ({
    ok: true,
    data: {itemId, note: note.trim() ? note.trim() : null, updatedAt: note.trim() ? new Date().toISOString() : null},
  }),
  getQuestionNotesAction: async () => ({
    ok: true,
    data: {...PREVIEW_QUESTION_NOTES},
  }),
  saveQuestionHighlightsAction: async (itemId, versionId, highlights) => {
    const key = `${itemId}:${versionId}`;
    const hasStem = Array.isArray(highlights?.stem) && highlights.stem.length > 0;
    const hasRat = Boolean(
      highlights?.rationales && Object.values(highlights.rationales).some((r) => Array.isArray(r) && r.length > 0),
    );
    const updatedAt = hasStem || hasRat ? new Date().toISOString() : null;
    if (updatedAt) {
      previewHighlights[key] = {
        itemId,
        versionId,
        stem: highlights.stem ?? [],
        rationales: highlights.rationales ?? {},
        updatedAt,
      };
    } else {
      delete previewHighlights[key];
    }
    return {
      ok: true,
      data: {
        itemId,
        versionId,
        stem: highlights.stem ?? [],
        rationales: highlights.rationales ?? {},
        updatedAt,
      },
    };
  },
  saveQuestionHighlightsBatchAction: async (entries, options) => {
    const merge = Boolean(options?.merge);
    const updatedAt = new Date().toISOString();
    let savedCount = 0;
    let deletedCount = 0;
    for (const entry of entries) {
      const key = `${entry.itemId}:${entry.versionId}`;
      const clean = normalizeQuestionHighlights(entry);
      if (merge) {
        if (!hasAnyQuestionHighlights(clean)) continue;
        const existing = previewHighlights[key];
        const next = existing ? mergeQuestionHighlights(existing, clean) : clean;
        previewHighlights[key] = {
          itemId: entry.itemId,
          versionId: entry.versionId,
          stem: next.stem,
          rationales: next.rationales,
          updatedAt,
        };
        savedCount++;
      } else if (hasAnyQuestionHighlights(clean)) {
        previewHighlights[key] = {
          itemId: entry.itemId,
          versionId: entry.versionId,
          stem: clean.stem,
          rationales: clean.rationales,
          updatedAt,
        };
        savedCount++;
      } else if (key in previewHighlights) {
        delete previewHighlights[key];
        deletedCount++;
      }
    }
    return {ok: true, data: {savedCount, deletedCount, updatedAt}};
  },
  getQuestionHighlightsAction: async (itemIds) => {
    if (!itemIds || itemIds.length === 0) {
      return {ok: true, data: {...previewHighlights}};
    }
    const want = new Set(itemIds);
    const filtered: typeof previewHighlights = {};
    for (const [k, v] of Object.entries(previewHighlights)) {
      if (want.has(v.itemId)) filtered[k] = v;
    }
    return {ok: true, data: filtered};
  },
  bankConceptsAction: async (subject) => {
    await wait();
    const prefix = subject.slice(0, 3).toUpperCase();
    return {
      ok: true,
      data: [
        {conceptId: `${prefix}-concept-1`, title: `${subject}: Autonomic cholinergic agonists`, total: 6, answered: 5, correct: 1, wrong: 4},
        {conceptId: `${prefix}-concept-2`, title: `${subject}: Beta-lactam resistance mechanisms`, total: 8, answered: 6, correct: 2, wrong: 4},
        {conceptId: `${prefix}-concept-3`, title: `${subject}: Antiarrhythmic Vaughan Williams classes`, total: 6, answered: 5, correct: 2, wrong: 3},
        {conceptId: `${prefix}-concept-4`, title: `${subject}: Opioid receptor subtypes`, total: 7, answered: 6, correct: 3, wrong: 3},
        {conceptId: `${prefix}-concept-5`, title: `${subject}: Loop vs thiazide diuretic sites`, total: 5, answered: 4, correct: 3, wrong: 1},
      ],
    };
  },
  searchQuestionNotesAction: async (input) => {
    const allNotes = [
      {
        itemId: '00000000-0000-4000-8000-0000000000b1',
        conceptId: 'FIX-d',
        title: 'Beta-blocker vs calcium channel blocker overdose',
        subject: 'Pharmacology',
        stem: 'A 34-year-old man presents to the emergency department 2 hours after an intentional ingestion with bradycardia (HR 38/min), hypotension (BP 76/44 mmHg), and lethargy.',
        note: 'Glucagon for beta-blockers (bypasses receptor via Gs); high-dose insulin + calcium for CCB.',
        createdAt: '2026-12-10T09:00:00Z',
        updatedAt: '2026-12-10T10:00:00Z',
      },
      {
        itemId: '00000000-0000-4000-8000-0000000000a1',
        conceptId: 'FIX-a',
        title: 'Minimal change disease vs FSGS',
        subject: 'Medicine',
        stem: 'A 6-year-old boy is brought with periorbital edema and frothy urine for 10 days. Urinalysis reveals 4+ proteinuria without hematuria, and serum albumin is 1.9 g/dL.',
        note: 'Normal light microscopy + foot process effacement on EM; responds to steroids in children.',
        createdAt: '2026-12-07T08:00:00Z',
        updatedAt: '2026-12-07T08:00:00Z',
      },
      {
        itemId: '00000000-0000-4000-8000-0000000000a3',
        conceptId: 'FIX-c',
        title: 'Reed-Sternberg cell markers',
        subject: 'Pathology',
        stem: 'A 24-year-old woman presents with painless cervical lymphadenopathy and night sweats. Excisional biopsy shows large binucleate cells with prominent eosinophilic nucleoli.',
        note: 'Classical Hodgkin = CD15+, CD30+, CD45-; nodular lymphocyte-predominant = CD20+, CD45+.',
        createdAt: '2026-12-05T10:30:00Z',
        updatedAt: '2026-12-05T10:30:00Z',
      },
    ];
    const term = (input?.query ?? '').trim().toLowerCase();
    const subject = (input?.subject ?? '').trim();
    const matched = allNotes.filter((row) => {
      if (subject && row.subject !== subject) return false;
      if (!term) return true;
      return (
        row.note.toLowerCase().includes(term) ||
        row.title.toLowerCase().includes(term) ||
        row.stem.toLowerCase().includes(term) ||
        (row.subject ?? '').toLowerCase().includes(term)
      );
    });
    const limit = input?.limit ?? 10;
    const afterAt = input?.afterUpdatedAt ?? null;
    const afterId = input?.afterItemId ?? null;
    const after = afterAt && afterId
      ? matched.filter((r) => r.updatedAt < afterAt || (r.updatedAt === afterAt && r.itemId < afterId))
      : matched;
    const page = after.slice(0, limit);
    const hasMore = after.length > limit;
    const last = page[page.length - 1] ?? null;
    return {
      ok: true,
      data: {
        items: page,
        totalMatching: matched.length,
        totalNotes: allNotes.length,
        hasMore,
        nextCursor: hasMore && last ? {updatedAt: last.updatedAt, itemId: last.itemId} : null,
      },
    };
  },
  bankPageAction: async (input) => {
    if (input.sources?.includes('saved')) {
      const bySubject = input.subjects && input.subjects.length > 0
        ? PREVIEW_SAVED_ITEMS.filter((item) => item.subject && input.subjects!.includes(item.subject))
        : PREVIEW_SAVED_ITEMS;
      const filtered = input.savedTags && input.savedTags.length > 0
        ? bySubject.filter((item) => {
            const assigned = previewItemTags[item.itemId] ?? [];
            return input.savedTags!.some((k) => (k === UNTAGGED_TAG_KEY ? assigned.length === 0 : assigned.includes(k)));
          })
        : bySubject;
      return {
        ok: true,
        data: {
          seed: input.seed,
          items: filtered,
          remainingFromPosition: filtered.length,
          nextCursor: null,
          hasMore: false,
          heldInScope: 0,
        },
      };
    }
    return {
      ok: true,
      data: {seed: input.seed, items: [], remainingFromPosition: 0, nextCursor: null, hasMore: false, heldInScope: 0},
    };
  },
  savedBankPageAction: async (input) => {
    const bySubject = input.subjects && input.subjects.length > 0
      ? PREVIEW_SAVED_ITEMS.filter((item) => item.subject && input.subjects!.includes(item.subject))
      : PREVIEW_SAVED_ITEMS;
    const filtered = input.savedTags && input.savedTags.length > 0
      ? bySubject.filter((item) => {
          const assigned = previewItemTags[item.itemId] ?? [];
          return input.savedTags!.some((k) => (k === UNTAGGED_TAG_KEY ? assigned.length === 0 : assigned.includes(k)));
        })
      : bySubject;
    const after = input.afterHash && input.afterId
      ? filtered.filter(
          (item) =>
            item.posHash > input.afterHash! ||
            (item.posHash === input.afterHash! && item.itemId > input.afterId!),
        )
      : filtered;
    const limit = input.limit ?? 10;
    const items = after.slice(0, limit);
    const hasMore = after.length > limit;
    const last = items[items.length - 1] ?? null;
    const itemTags: Record<string, string[]> = {};
    const notes: Record<string, {note: string; createdAt: string; updatedAt: string}> = {};
    for (const item of items) {
      if (previewItemTags[item.itemId]?.length) {
        itemTags[item.itemId] = [...previewItemTags[item.itemId]];
      }
      const entry = PREVIEW_QUESTION_NOTES[item.itemId as keyof typeof PREVIEW_QUESTION_NOTES];
      if (entry) {
        notes[item.itemId] = entry;
      }
    }
    return {
      ok: true,
      data: {
        page: {
          seed: input.seed,
          items,
          remainingFromPosition: after.length,
          nextCursor: hasMore && last ? `${last.posHash}:${last.itemId}` : null,
          hasMore,
          heldInScope: 0,
        },
        itemTags,
        notes,
        tagSummary: input.includeTagSummary ? buildPreviewTagSummary(input.subjects) : null,
      },
    };
  },
  bankSourceCountsAction: async () => ({
    ok: true,
    data: {unseen: 12, wrong: 4, guessed_right: 2, confident_miss: 1, due_week: 5, saved: 3, noted: 3, all: 20},
  }),
  bankBuilderCountsAction: async (input) => ({
    ok: true,
    data: {
      counts: input?.includeCounts === false
        ? null
        : {unseen: 12, wrong: 4, guessed_right: 2, confident_miss: 1, due_week: 5, saved: 3, noted: 3, all: 20},
      savedTags: input?.includeSavedTags ? buildPreviewTagSummary(input.subjects) : null,
    },
  }),
  searchBankQuestionsAction: async (query, limit = 8) => {
    await wait();
    const trimmed = query.trim().toLowerCase();
    if (trimmed.length < 2) return {ok: true, data: []};
    const tokens = trimmed.split(/\s+/).filter(Boolean);
    const fixtures = [
      {
        itemId: '00000000-0000-4000-8000-0000000000a1',
        conceptId: 'FIX-a',
        title: 'Fixture concept A',
        subject: 'Medicine',
        stemPreview: 'A 28-year-old with diabetic ketoacidosis has serum potassium 3.1 mEq/L before insulin infusion. Which step comes first?',
      },
      {
        itemId: '00000000-0000-4000-8000-0000000000a2',
        conceptId: 'FIX-b',
        title: 'Fixture concept B',
        subject: 'Pathology',
        stemPreview: 'Biopsy of a painless cervical lymph node shows binucleate Reed-Sternberg cells in an inflammatory background.',
      },
      {
        itemId: '00000000-0000-4000-8000-0000000000a3',
        conceptId: 'FIX-c',
        title: 'Fixture concept C',
        subject: 'Pharmacology',
        stemPreview: 'A patient started on vancomycin develops flushing over the upper trunk and neck during rapid infusion.',
      },
    ];
    const matches = fixtures.filter((item) => {
      const hay = `${item.stemPreview} ${item.title} ${item.subject}`.toLowerCase();
      return tokens.every((tok) => hay.includes(tok));
    });
    return {ok: true, data: matches.slice(0, Math.min(Math.max(limit, 1), 20))};
  },
  createCustomRunAction: async (input) => ({
    ok: true,
    data: {
      runId: '00000000-0000-4000-8000-0000000000c1',
      seed: input.seed ?? '00000000000000000000000000000001',
      subjects: input.subjects ?? null,
      concepts: input.concepts ?? null,
      sources: input.sources ?? ['all'],
      difficulty: input.difficulty ?? 'any',
      checkpointSize: input.checkpointSize ?? 20,
      blockSize: input.blockSize ?? null,
      durationMinutes: input.durationMinutes ?? null,
      remainingMs: typeof input.durationMinutes === 'number' ? input.durationMinutes * 60_000 : null,
      resumeHash: null,
      resumeItemId: null,
      answeredCount: 0,
      correctCount: 0,
      status: 'active' as const,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      completedAt: null,
    },
  }),
  updateCustomRunAction: async (input) => ({
    ok: true,
    data: {
      runId: input.runId,
      seed: '00000000000000000000000000000001',
      subjects: null,
      sources: ['all'],
      difficulty: 'any',
      checkpointSize: 20,
      blockSize: null,
      durationMinutes: null,
      remainingMs: input.remainingMs ?? null,
      resumeHash: input.resumeHash ?? null,
      resumeItemId: input.resumeItemId ?? null,
      answeredCount: input.answeredCount,
      correctCount: input.correctCount,
      status: input.status ?? 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      completedAt: input.status === 'completed' ? new Date().toISOString() : null,
    },
  }),
  dismissCustomRunAction: async () => ({ok: true, data: true}),
  setSetSizeAction: async (size) => ({ok: true, data: size}),
  contrastCardForConceptAction: async () => ({ok: true, data: null}),
  contrastCardAfterMissesAction: async () => ({ok: true, data: null}),
  listReleasedContrastSummariesAction: async () => ({
    ok: true,
    data: [
      {
        cardId: '00000000-0000-4000-8000-0000000000c1',
        titleA: 'Crohn disease',
        titleB: 'Ulcerative colitis',
        subject: 'Medicine',
        rows: [
          {feature: 'Distribution', a: 'Skip lesions, transmural', b: 'Continuous from rectum, mucosal'},
          {feature: 'Granulomas', a: 'Non-caseating', b: 'Absent'},
        ],
        tell: 'Skip lesions with transmural inflammation point to Crohn; continuous rectal disease points to UC.',
        reviewBasis: 'clinician',
      },
      {
        cardId: '00000000-0000-4000-8000-0000000000c2',
        titleA: 'Nephritic syndrome',
        titleB: 'Nephrotic syndrome',
        subject: 'Pathology',
        rows: [{feature: 'Urine sediment', a: 'RBC casts', b: 'Fatty casts, oval fat bodies'}],
        tell: 'RBC casts with hypertension indicate nephritic; massive proteinuria with edema indicates nephrotic.',
        reviewBasis: 'clinician',
      },
    ],
  }),
  startCustomBlockAction: async () => ({ok: false, message: 'Preview mode has no live mock session.'}),
  startMockAction: async () => ({ok: false, message: 'Preview mode has no live mock session.'}),
  saveMockAnswerAction: async () => ({ok: true, data: {ok: true, savedAt: new Date().toISOString()}}),
  advanceMockSectionAction: async () => ({ok: false, message: 'Preview mode has no live mock session.'}),
  saveMockAnswersAction: async (input) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return {ok: false, message: 'Could not reach Recall. Check your connection and try again.', networkError: true};
    }
    return {ok: true, data: {ok: true, savedCount: input.answers.length, savedAt: new Date().toISOString()}};
  },
  submitMockAction: async () => ({ok: false, message: 'Preview mode has no live mock session.'}),
  pauseMockAction: async () => ({ok: false, message: 'Preview mode has no live mock session.'}),
  resumeMockAction: async () => ({ok: false, message: 'Preview mode has no live mock session.'}),
  discardMockAction: async () => ({ok: true, data: {discarded: true, sessionId: null}}),
  diagnosticSummaryAction: async () => ({ok: true, data: {result: null, comparison: null}}),
  nextCardAction: async () => {
    await wait();
    const nextCard: StudyCard = {
      conceptId: 'FIX-b',
      title: 'Fixture concept B',
      subject: 'Physiology',
      card: {
        core: 'Fixture core note for concept B. Placeholder text only.',
        trap: 'Fixture trap for concept B. Placeholder text only.',
        itemId: '00000000-0000-4000-8000-000000000002',
        reviewBasis: 'ai',
      },
      mode: 'retest',
      itemId: '00000000-0000-4000-8000-000000000002',
      versionId: '11111111-0000-4000-8000-000000000002',
      selectionKind: 'single',
      reviewedAt: null,
      stem: 'Fixture question 2: which option is the placeholder answer?',
      options: ['Fixture option one', 'Fixture option two', 'Fixture option three', 'Fixture option four'],
      askConfidence: true,
      queueRemaining: 2,
      reviewBasis: 'ai',
    };
    return {ok: true, data: {card: nextCard}};
  },
  huntAction: async () => {
    await wait();
    return {ok: true, data: PREVIEW_HUNT};
  },
  setPrefsAction: async () => {
    await wait();
    return {ok: true, data: true};
  },
  setExamTrackAction: async (exam) => {
    await wait();
    return {ok: true, data: exam};
  },
  saveExamSetupAction: async (input) => {
    await wait();
    return {
      ok: true,
      data: {
        exam: input.exam,
        targetSitting: input.targetSitting,
        dailyMinutes: input.dailyMinutes,
        focusSubjects: input.focusSubjects ?? null,
        step: 2 as const,
        version: 1,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        skippedAt: null,
        seenTips: [],
        tipsMuted: false,
        firstWeekDismissedAt: null,
        hasActivity: false,
        firstWeek: {baselineDone: false, dailyDone: false, blindSpotRedone: false, gtLogged: false},
      },
    };
  },
  dismissExamSetupAction: async () => {
    await wait();
    return {
      ok: true,
      data: {
        exam: 'neetpg' as const,
        targetSitting: null,
        dailyMinutes: 60,
        step: 1 as const,
        version: 1,
        startedAt: null,
        completedAt: null,
        skippedAt: new Date().toISOString(),
        seenTips: [],
        tipsMuted: false,
        firstWeekDismissedAt: null,
        hasActivity: false,
        firstWeek: {baselineDone: false, dailyDone: false, blindSpotRedone: false, gtLogged: false},
      },
    };
  },
  setReadingPrefsAction: async () => {
    await wait();
    return {ok: true, data: true};
  },
  savePlannerAction: async (input) => {
    await wait();
    return {
      ok: true,
      data: {
        targetSitting: input.examDate,
        dailyMinutes: input.dailyMinutes,
        weeklySchedule: input.weeklySchedule ?? null,
        dailyTarget: Math.max(5, Math.floor(input.dailyMinutes / 1.5)),
        missedDays: 0,
      },
    };
  },
  savePushSubscriptionAction: async () => {
    await wait();
    return {ok: true, data: true};
  },
  deletePushSubscriptionAction: async () => {
    await wait();
    return {ok: true, data: true};
  },
  deleteMyDataAction: async () => {
    await wait();
    return {ok: true, data: true};
  },
  resetQbankProgressAction: async (input) => {
    await wait();
    return {
      ok: true,
      data: {
        scope: input.subjects && input.subjects.length > 0 ? 'subjects' : 'all',
        subjects: input.subjects ?? [],
        resetAt: new Date().toISOString(),
        keptSchedules: input.keepSchedules,
        schedulesCleared: 0,
      },
    };
  },
  replayOnboardingAction: async () => {
    await wait();
    return {ok: true, data: true};
  },
  tagMissAction: async () => {
    await wait();
    return {ok: true, data: true};
  },
  listFlashcardDecksAction: async () => {
    await wait();
    const today = new Date().toISOString().slice(0, 10);
    const decks = previewDecks.map((d) => {
      const cards = previewFlashcards.filter((c) => c.deckId === d.id);
      return {
        ...d,
        totalCards: cards.length,
        dueCards: cards.filter((c) => c.dueOn <= today).length,
      };
    });
    return {
      ok: true,
      data: {
        decks,
        totalCards: previewFlashcards.length,
        totalDue: decks.reduce((s, d) => s + d.dueCards, 0),
      },
    };
  },
  createFlashcardDeckAction: async (name) => {
    await wait();
    const now = new Date().toISOString();
    const deck: FlashcardDeck = {
      id: crypto.randomUUID(),
      name: name.trim(),
      totalCards: 0,
      dueCards: 0,
      createdAt: now,
      updatedAt: now,
    };
    previewDecks.push(deck);
    return {ok: true, data: deck};
  },
  renameFlashcardDeckAction: async (deckId, name) => {
    await wait();
    const deck = previewDecks.find((d) => d.id === deckId);
    if (!deck) return {ok: false, message: 'Deck not found.'};
    deck.name = name.trim();
    deck.updatedAt = new Date().toISOString();
    for (const c of previewFlashcards) {
      if (c.deckId === deckId) c.deckName = deck.name;
    }
    return {ok: true, data: {...deck}};
  },
  deleteFlashcardDeckAction: async (deckId) => {
    await wait();
    const idx = previewDecks.findIndex((d) => d.id === deckId);
    if (idx === -1) return {ok: false, message: 'Deck not found.'};
    previewDecks.splice(idx, 1);
    for (let i = previewFlashcards.length - 1; i >= 0; i--) {
      if (previewFlashcards[i].deckId === deckId) previewFlashcards.splice(i, 1);
    }
    return {ok: true, data: {deleted: true, deckId}};
  },
  createFlashcardAction: async (input) => {
    await wait();
    const now = new Date().toISOString();
    const today = now.slice(0, 10);
    let deck = input.deckId
      ? previewDecks.find((d) => d.id === input.deckId)
      : previewDecks.find((d) => d.name.toLowerCase() === (input.deckName || 'General').trim().toLowerCase());
    if (!deck) {
      deck = {
        id: crypto.randomUUID(),
        name: (input.deckName || 'General').trim(),
        totalCards: 0,
        dueCards: 0,
        createdAt: now,
        updatedAt: now,
      };
      previewDecks.push(deck);
    }
    const card: FlashcardItem = {
      id: crypto.randomUUID(),
      deckId: deck.id,
      deckName: deck.name,
      cardType: input.cardType,
      front: input.front.trim(),
      back: (input.back ?? '').trim(),
      sourceItemId: input.sourceItemId ?? null,
      sourceSubject: input.sourceSubject ?? null,
      sourceTitle: input.sourceTitle ?? null,
      intervalDays: 0,
      dueOn: today,
      reps: 0,
      lapses: 0,
      lastReviewedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    previewFlashcards.unshift(card);
    const deckCards = previewFlashcards.filter((c) => c.deckId === deck!.id);
    deck.totalCards = deckCards.length;
    deck.dueCards = deckCards.filter((c) => c.dueOn <= today).length;
    const itemCardCount = input.sourceItemId
      ? previewFlashcards.filter((c) => c.sourceItemId === input.sourceItemId).length
      : 0;
    return {ok: true, data: {card, deck: {...deck}, itemCardCount}};
  },
  updateFlashcardAction: async (input) => {
    await wait();
    const card = previewFlashcards.find((c) => c.id === input.cardId);
    const deck = previewDecks.find((d) => d.id === input.deckId);
    if (!card || !deck) return {ok: false, message: 'Flashcard not found.'};
    card.deckId = deck.id;
    card.deckName = deck.name;
    card.cardType = input.cardType;
    card.front = input.front.trim();
    card.back = (input.back ?? '').trim();
    card.updatedAt = new Date().toISOString();
    return {ok: true, data: {...card}};
  },
  deleteFlashcardAction: async (cardId) => {
    await wait();
    const idx = previewFlashcards.findIndex((c) => c.id === cardId);
    if (idx === -1) return {ok: false, message: 'Flashcard not found.'};
    previewFlashcards.splice(idx, 1);
    return {ok: true, data: {deleted: true, cardId}};
  },
  listFlashcardsAction: async (input = {}) => {
    await wait();
    const today = new Date().toISOString().slice(0, 10);
    const q = (input.query ?? '').trim().toLowerCase();
    const filtered = previewFlashcards.filter((c) => {
      if (input.deckId && c.deckId !== input.deckId) return false;
      if (input.dueOnly && c.dueOn > today) return false;
      if (q && !c.front.toLowerCase().includes(q) && !c.back.toLowerCase().includes(q) && !c.deckName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    const offset = input.offset ?? 0;
    const limit = input.limit ?? 100;
    const page = filtered.slice(offset, offset + limit);
    return {ok: true, data: {cards: page, totalMatching: filtered.length, hasMore: offset + page.length < filtered.length}};
  },
  reviewFlashcardAction: async (cardId, rating) => {
    await wait();
    const card = previewFlashcards.find((c) => c.id === cardId);
    if (!card) return {ok: false, message: 'Flashcard not found.'};
    const nextInterval = previewFlashcardIntervalDays(card.intervalDays, card.reps, rating);
    const due = new Date();
    due.setDate(due.getDate() + nextInterval);
    card.intervalDays = nextInterval;
    card.dueOn = due.toISOString().slice(0, 10);
    card.reps = rating === 'again' ? 0 : card.reps + 1;
    if (rating === 'again') card.lapses += 1;
    card.lastReviewedAt = new Date().toISOString();
    return {
      ok: true,
      data: {
        id: card.id,
        deckId: card.deckId,
        intervalDays: card.intervalDays,
        dueOn: card.dueOn,
        reps: card.reps,
        lapses: card.lapses,
        lastReviewedAt: card.lastReviewedAt,
      },
    };
  },
};
