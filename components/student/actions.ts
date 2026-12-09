// The student server actions, plus local stand-ins for the visual preview.
// Preview pages cannot reach the database, so the flows take `preview` and use these.
import {
  addEntryAction,
  answerAction,
  deleteMyDataAction,
  huntAction,
  logGtAction,
  nextCardAction,
  removeEntryAction,
  setPrefsAction,
} from '../../app/student-actions';
import type {ConceptEntry} from '../../lib/concept-search';
import type {HuntItem} from '../../lib/traps';

export const realActions = {
  logGtAction,
  addEntryAction,
  removeEntryAction,
  answerAction,
  nextCardAction,
  huntAction,
  setPrefsAction,
  deleteMyDataAction,
};

export type StudentActions = typeof realActions;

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
    const correct = input.chosen === PREVIEW_ANSWER_INDEX;
    return {
      ok: true,
      data: {
        correct,
        answerIndex: PREVIEW_ANSWER_INDEX,
        cleared: correct,
        conceptId: 'FIX-a',
        options: ['Fixture option one', 'Fixture option two', 'Fixture option three', 'Fixture option four'].map(
          (text, i) => ({text, rationale: `Fixture rationale for option ${i + 1}. Placeholder text only.`}),
        ),
      },
    };
  },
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
};
