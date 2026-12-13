// The student server actions, plus local stand-ins for the visual preview.
// Preview pages cannot reach the database, so the flows take `preview` and use these.
import {
  addEntryAction,
  answerAction,
  deleteMyDataAction,
  diagnosticSummaryAction,
  huntAction,
  logGtAction,
  nextCardAction,
  removeEntryAction,
  setPrefsAction,
  tagMissAction,
} from '../../app/student-actions';
import type {ConceptEntry} from '../../lib/concept-search';
import {markDataChanged} from '../../lib/data-freshness';
import type {HuntItem} from '../../lib/traps';

const serverActions = {
  logGtAction,
  addEntryAction,
  removeEntryAction,
  answerAction,
  nextCardAction,
  huntAction,
  setPrefsAction,
  deleteMyDataAction,
  diagnosticSummaryAction,
  tagMissAction,
};

export type StudentActions = typeof serverActions;
type Failure = {ok: false; message: string};

/** A request key for one student action: reuse it when the same action is sent again. */
export const newRequestKey = (): string => crypto.randomUUID();

// A server action throws, instead of returning a result, when the request never completes
// (signal lost, the phone slept) or when this page predates a new deploy. Without this the
// flows waited forever with the button spinning. Writes carry request keys and reads are
// harmless, so one quiet retry is safe; a page from an older deploy is told to reload.
// Writes whose result other pages show. setPrefs and deleteMyData refresh pages on the server
// already; the rest cannot (see lib/data-freshness), so a successful one marks pages for refresh.
const CHANGES_DATA = new Set(['logGtAction', 'addEntryAction', 'removeEntryAction', 'answerAction', 'huntAction', 'tagMissAction', 'nextCardAction']);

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
      },
    };
  },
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
