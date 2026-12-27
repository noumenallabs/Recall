// The student server actions, plus local stand-ins for the visual preview.
// Preview pages cannot reach the database, so the flows take `preview` and use these.
import {
  addEntryAction,
  answerAction,
  bankPageAction,
  bankSourceCountsAction,
  buryItemAction,
  unburyItemAction,
  createCustomRunAction,
  createBookmarkTagAction,
  deleteBookmarkTagAction,
  dismissCustomRunAction,
  getSavedItemTagsAction,
  listBookmarkTagsAction,
  renameBookmarkTagAction,
  setSetSizeAction,
  toggleSavedItemTagAction,
  updateCustomRunAction,
  contrastCardForConceptAction,
  contrastCardAfterMissesAction,
  deleteGtAction,
  deleteMyDataAction,
  deletePushSubscriptionAction,
  diagnosticSummaryAction,
  dismissExamSetupAction,
  getQuestionNotesAction,
  huntAction,
  logGtAction,
  nextCardAction,
  previewIntervalsAction,
  removeEntryAction,
  replayOnboardingAction,
  resetQbankProgressAction,
  advanceMockSectionAction,
  saveExamSetupAction,
  saveMockAnswerAction,
  saveMockAnswersAction,
  savePlannerAction,
  savePushSubscriptionAction,
  setExamTrackAction,
  saveQuestionNoteAction,
  setPrefsAction,
  startCustomBlockAction,
  setReadingPrefsAction,
  startMockAction,
  submitMockAction,
  suspendItemAction,
  suspendedItemsAction,
  tagMissAction,
  toggleSavedItemAction,
  undoLastAttemptAction,
  unsuspendItemAction,
  updateGtAction,
} from '../../app/student-actions';
import type {ConceptEntry} from '../../lib/concept-search';
import {markDataChanged} from '../../lib/data-freshness';
import {
  MAX_CUSTOM_BOOKMARK_TAGS,
  PRESET_BOOKMARK_TAGS,
  UNTAGGED_TAG_KEY,
  validateBookmarkTagLabel,
  type BookmarkTag,
  type BookmarkTagSummary,
} from '../../lib/bookmark-tags';
import {createResilient, type ActionFailure} from '../../lib/resilient-action';
import type {HuntItem, StudyCard} from '../../lib/traps';

const serverActions = {
  logGtAction,
  updateGtAction,
  deleteGtAction,
  addEntryAction,
  removeEntryAction,
  answerAction,
  previewIntervalsAction,
  undoLastAttemptAction,
  buryItemAction,
  unburyItemAction,
  suspendItemAction,
  unsuspendItemAction,
  suspendedItemsAction,
  toggleSavedItemAction,
  listBookmarkTagsAction,
  getSavedItemTagsAction,
  createBookmarkTagAction,
  renameBookmarkTagAction,
  deleteBookmarkTagAction,
  toggleSavedItemTagAction,
  saveQuestionNoteAction,
  getQuestionNotesAction,
  bankPageAction,
  bankSourceCountsAction,
  createCustomRunAction,
  updateCustomRunAction,
  dismissCustomRunAction,
  setSetSizeAction,
  contrastCardForConceptAction,
  contrastCardAfterMissesAction,
  startCustomBlockAction,
  startMockAction,
  saveMockAnswerAction,
  advanceMockSectionAction,
  saveMockAnswersAction,
  submitMockAction,
  nextCardAction,
  huntAction,
  setPrefsAction,
  setExamTrackAction,
  setReadingPrefsAction,
  savePlannerAction,
  saveExamSetupAction,
  dismissExamSetupAction,
  savePushSubscriptionAction,
  deletePushSubscriptionAction,
  deleteMyDataAction,
  resetQbankProgressAction,
  replayOnboardingAction,
  diagnosticSummaryAction,
  tagMissAction,
};

type ServerActions = typeof serverActions;
export type {ActionFailure};
export type StudentActions = {
  [K in keyof ServerActions]: (
    ...args: Parameters<ServerActions[K]>
  ) => Promise<Awaited<ReturnType<ServerActions[K]>> | ActionFailure>;
};

/** A request key for one student action: reuse it when the same action is sent again. */
export const newRequestKey = (): string => crypto.randomUUID();

const CHANGES_DATA = new Set([
  'logGtAction',
  'updateGtAction',
  'deleteGtAction',
  'addEntryAction',
  'removeEntryAction',
  'answerAction',
  'huntAction',
  'tagMissAction',
  'nextCardAction',
  'toggleSavedItemAction',
  'createBookmarkTagAction',
  'renameBookmarkTagAction',
  'deleteBookmarkTagAction',
  'toggleSavedItemTagAction',
  'saveQuestionNoteAction',
  'submitMockAction',
  'undoLastAttemptAction',
  'buryItemAction',
  'unburyItemAction',
  'suspendItemAction',
  'unsuspendItemAction',
  'saveExamSetupAction',
  'dismissExamSetupAction',
  'setExamTrackAction',
  'resetQbankProgressAction',
]);

// Batched mock answer saves are managed by the single-flight dirty-map flusher, which
// retries the newest snapshot on failure and must not blindly replay stale payloads.
const NO_RETRY = new Set(['saveMockAnswersAction']);

function resilient<A extends unknown[], R>(name: string, action: (...args: A) => Promise<R>): (...args: A) => Promise<R | ActionFailure> {
  return createResilient(action, {
    onSuccess: CHANGES_DATA.has(name) ? markDataChanged : undefined,
    noRetry: NO_RETRY.has(name) || name === 'updateCustomRunAction',
  });
}

export const realActions = Object.fromEntries(
  Object.entries(serverActions).map(([name, action]) => [name, resilient(name, action as (...args: unknown[]) => Promise<unknown>)]),
) as unknown as StudentActions;

export {replayAnswerAction, replayAnswersBatchAction, type ReplayAnswerResult} from './replay-answer';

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

/** Option choices are one index for a single-answer item and a toggleable set for native multiple-answer items. */
export const chooseOption = (picked: number[], i: number, multiple: boolean): number[] =>
  !multiple ? [i] : picked.includes(i) ? picked.filter((j) => j !== i) : [...picked, i];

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
        options: ['Fixture option one', 'Fixture option two', 'Fixture option three', 'Fixture option four'].map(
          (text, i) => ({text, rationale: `Fixture rationale for option ${i + 1}. Placeholder text only.`}),
        ),
        optionShares: null,
        findings: [],
      },
    };
  },
  previewIntervalsAction: async () => ({ok: true, data: {sure: 3, unsure: 2, guess: 1, wrong: 1, sameDay: false}}),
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
    data: {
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
    },
  }),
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
  bankSourceCountsAction: async () => ({
    ok: true,
    data: {unseen: 12, wrong: 4, guessed_right: 2, confident_miss: 1, due_week: 5, saved: 3, all: 20},
  }),
  createCustomRunAction: async (input) => ({
    ok: true,
    data: {
      runId: '00000000-0000-4000-8000-0000000000c1',
      seed: input.seed ?? '00000000000000000000000000000001',
      subjects: input.subjects ?? null,
      sources: input.sources ?? ['all'],
      difficulty: input.difficulty ?? 'any',
      checkpointSize: input.checkpointSize ?? 20,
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
  startCustomBlockAction: async () => ({ok: false, message: 'Preview mode has no live mock session.'}),
  startMockAction: async () => ({ok: false, message: 'Preview mode has no live mock session.'}),
  saveMockAnswerAction: async () => ({ok: true, data: {ok: true, savedAt: new Date().toISOString()}}),
  advanceMockSectionAction: async () => ({ok: false, message: 'Preview mode has no live mock session.'}),
  saveMockAnswersAction: async (input) => ({ok: true, data: {ok: true, savedCount: input.answers.length, savedAt: new Date().toISOString()}}),
  submitMockAction: async () => ({ok: false, message: 'Preview mode has no live mock session.'}),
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
};
