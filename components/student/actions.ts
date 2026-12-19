// The student server actions, plus local stand-ins for the visual preview.
// Preview pages cannot reach the database, so the flows take `preview` and use these.
import {
  addEntryAction,
  answerAction,
  bankPageAction,
  bankSourceCountsAction,
  buryItemAction,
  setSetSizeAction,
  contrastCardForConceptAction,
  contrastCardAfterMissesAction,
  deleteMyDataAction,
  diagnosticSummaryAction,
  huntAction,
  logGtAction,
  nextCardAction,
  previewIntervalsAction,
  removeEntryAction,
  saveMockAnswerAction,
  setPrefsAction,
  startMockAction,
  submitMockAction,
  suspendItemAction,
  suspendedItemsAction,
  tagMissAction,
  toggleSavedItemAction,
  undoLastAttemptAction,
  unsuspendItemAction,
} from '../../app/student-actions';
import type {ConceptEntry} from '../../lib/concept-search';
import {markDataChanged} from '../../lib/data-freshness';
import type {HuntItem} from '../../lib/traps';

const serverActions = {
  logGtAction,
  addEntryAction,
  removeEntryAction,
  answerAction,
  previewIntervalsAction,
  undoLastAttemptAction,
  buryItemAction,
  suspendItemAction,
  unsuspendItemAction,
  suspendedItemsAction,
  toggleSavedItemAction,
  bankPageAction,
  bankSourceCountsAction,
  setSetSizeAction,
  contrastCardForConceptAction,
  contrastCardAfterMissesAction,
  startMockAction,
  saveMockAnswerAction,
  submitMockAction,
  nextCardAction,
  huntAction,
  setPrefsAction,
  deleteMyDataAction,
  diagnosticSummaryAction,
  tagMissAction,
};

export type StudentActions = typeof serverActions;
type Failure = {ok: false; message: string; sessionExpired?: boolean; versionChanged?: boolean};

/** A request key for one student action: reuse it when the same action is sent again. */
export const newRequestKey = (): string => crypto.randomUUID();

const CHANGES_DATA = new Set([
  'logGtAction',
  'addEntryAction',
  'removeEntryAction',
  'answerAction',
  'huntAction',
  'tagMissAction',
  'nextCardAction',
  'toggleSavedItemAction',
  'submitMockAction',
  'undoLastAttemptAction',
  'buryItemAction',
  'suspendItemAction',
  'unsuspendItemAction',
]);

function succeeded(result: unknown): boolean {
  return !(result && typeof result === 'object' && 'ok' in result && result.ok === false);
}

function resilient<A extends unknown[], R>(name: string, action: (...args: A) => Promise<R>): (...args: A) => Promise<R | Failure> {
  return async (...args: A) => {
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await action(...args);
        if (CHANGES_DATA.has(name) && succeeded(result)) markDataChanged();
        return result;
      } catch (error) {
        const text = error instanceof Error ? error.message : '';
        if (/server action/i.test(text)) {
          return {ok: false, message: 'Recall was updated. Reload the page to continue; your answers so far are saved.'};
        }
        if (attempt >= 1) {
          return {ok: false, message: 'Could not reach Recall. Check your connection and try again.'};
        }
        await new Promise((resolve) => setTimeout(resolve, 800));
      }
    }
  };
}

export const realActions = Object.fromEntries(
  Object.entries(serverActions).map(([name, action]) => [name, resilient(name, action as (...args: unknown[]) => Promise<unknown>)]),
) as unknown as StudentActions;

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

export const previewActions: StudentActions = {
  logGtAction: async () => {
    await wait();
    return {ok: true, data: '00000000-0000-4000-8000-0000000000aa'};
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
    return {
      ok: true,
      data: {
        correct,
        versionId: input.versionId, answerIndex: PREVIEW_ANSWER_INDEX, answerIndices: [PREVIEW_ANSWER_INDEX],
        dueOn: null, sources: [],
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
  previewIntervalsAction: async () => ({ok: true, data: {sure: 16, unsure: 3, guess: 1, wrong: 1, sameDay: false}}),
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
  suspendItemAction: async (itemId) => {
    await wait();
    return {ok: true, data: {itemId, suspended: true}};
  },
  unsuspendItemAction: async (itemId) => {
    await wait();
    return {ok: true, data: {itemId, suspended: false}};
  },
  suspendedItemsAction: async () => ({ok: true, data: []}),
  toggleSavedItemAction: async () => ({ok: true, data: {saved: true}}),
  bankPageAction: async (input) => ({
    ok: true,
    data: {seed: input.seed, items: [], remainingFromPosition: 0, nextCursor: null, hasMore: false, heldInScope: 0},
  }),
  bankSourceCountsAction: async () => ({
    ok: true,
    data: {unseen: 12, wrong: 4, guessed_right: 2, confident_miss: 1, due_week: 5, saved: 3, all: 20},
  }),
  setSetSizeAction: async (size) => ({ok: true, data: size}),
  contrastCardForConceptAction: async () => ({ok: true, data: null}),
  contrastCardAfterMissesAction: async () => ({ok: true, data: null}),
  startMockAction: async () => ({ok: false, message: 'Preview mode has no live mock session.'}),
  saveMockAnswerAction: async () => ({ok: true, data: {ok: true, savedAt: new Date().toISOString()}}),
  submitMockAction: async () => ({ok: false, message: 'Preview mode has no live mock session.'}),
  diagnosticSummaryAction: async () => ({ok: true, data: {result: null, comparison: null}}),
  nextCardAction: async () => {
    await wait();
    return {ok: true, data: {card: null}};
  },
  huntAction: async () => {
    await wait();
    return {ok: true, data: PREVIEW_HUNT};
  },
  setPrefsAction: async () => {
    await wait();
    return {ok: true, data: true};
  },
  deleteMyDataAction: async () => {
    await wait();
    return {ok: true, data: true};
  },
  tagMissAction: async () => {
    await wait();
    return {ok: true, data: true};
  },
};
