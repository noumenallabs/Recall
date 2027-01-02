// The student server actions wrapped with retry and data-freshness invalidation.
// Preview stand-ins live in ./preview-actions and are provided via ./PreviewActionsProvider.
import {
  addEntriesBatchAction,
  addEntryAction,
  answerAction,
  bankBuilderCountsAction,
  bankConceptsAction,
  bankPageAction,
  bankSourceCountsAction,
  buryItemAction,
  cardHistoryAction,
  unburyItemAction,
  createCustomRunAction,
  createBookmarkTagAction,
  createFlashcardAction,
  createFlashcardDeckAction,
  deleteBookmarkTagAction,
  deleteFlashcardAction,
  deleteFlashcardDeckAction,
  dismissCustomRunAction,
  getSavedItemTagsAction,
  listBookmarkTagsAction,
  listFlashcardDecksAction,
  listFlashcardsAction,
  renameBookmarkTagAction,
  renameFlashcardDeckAction,
  reviewFlashcardAction,
  setSetSizeAction,
  toggleSavedItemTagAction,
  updateCustomRunAction,
  updateFlashcardAction,
  contrastCardForConceptAction,
  contrastCardAfterMissesAction,
  listReleasedContrastSummariesAction,
  deleteGtAction,
  deleteMyDataAction,
  deletePushSubscriptionAction,
  diagnosticSummaryAction,
  dismissExamSetupAction,
  getQuestionHighlightsAction,
  getQuestionNotesAction,
  searchQuestionNotesAction,
  huntAction,
  logGtAction,
  nextCardAction,
  prefetchDailyPackAction,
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
  searchBankQuestionsAction,
  setExamTrackAction,
  saveQuestionHighlightsAction,
  saveQuestionHighlightsBatchAction,
  saveQuestionNoteAction,
  savedBankPageAction,
  setPrefsAction,
  startCustomBlockAction,
  setReadingPrefsAction,
  startMockAction,
  submitMockAction,
  pauseMockAction,
  resumeMockAction,
  discardMockAction,
  suspendItemAction,
  suspendedItemsAction,
  tagMissAction,
  toggleSavedItemAction,
  undoLastAttemptAction,
  unsuspendItemAction,
  updateGtAction,
} from '../../app/student-actions';
import {markDataChanged} from '../../lib/data-freshness';
import {createResilient, type ActionFailure} from '../../lib/resilient-action';

const serverActions = {
  logGtAction,
  updateGtAction,
  deleteGtAction,
  addEntryAction,
  addEntriesBatchAction,
  removeEntryAction,
  answerAction,
  prefetchDailyPackAction,
  previewIntervalsAction,
  cardHistoryAction,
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
  saveQuestionHighlightsAction,
  saveQuestionHighlightsBatchAction,
  getQuestionHighlightsAction,
  listFlashcardDecksAction,
  createFlashcardDeckAction,
  renameFlashcardDeckAction,
  deleteFlashcardDeckAction,
  createFlashcardAction,
  updateFlashcardAction,
  deleteFlashcardAction,
  listFlashcardsAction,
  reviewFlashcardAction,
  bankConceptsAction,
  searchQuestionNotesAction,
  bankPageAction,
  savedBankPageAction,
  bankSourceCountsAction,
  bankBuilderCountsAction,
  searchBankQuestionsAction,
  createCustomRunAction,
  updateCustomRunAction,
  dismissCustomRunAction,
  setSetSizeAction,
  contrastCardForConceptAction,
  contrastCardAfterMissesAction,
  listReleasedContrastSummariesAction,
  startCustomBlockAction,
  startMockAction,
  saveMockAnswerAction,
  advanceMockSectionAction,
  saveMockAnswersAction,
  submitMockAction,
  pauseMockAction,
  resumeMockAction,
  discardMockAction,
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
  'addEntriesBatchAction',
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
  'createFlashcardDeckAction',
  'renameFlashcardDeckAction',
  'deleteFlashcardDeckAction',
  'createFlashcardAction',
  'updateFlashcardAction',
  'deleteFlashcardAction',
  'reviewFlashcardAction',
  'submitMockAction',
  'pauseMockAction',
  'resumeMockAction',
  'discardMockAction',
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
// SetBuilder filter count and bookmark-tag queries disable retries so transient failures
// never replay stale filter snapshots after 800ms.
const NO_RETRY = new Set([
  'saveMockAnswersAction',
  'bankSourceCountsAction',
  'listBookmarkTagsAction',
  'bankBuilderCountsAction',
]);

function resilient<A extends unknown[], R>(name: string, action: (...args: A) => Promise<R>): (...args: A) => Promise<R | ActionFailure> {
  return createResilient(action, {
    onSuccess: CHANGES_DATA.has(name) ? markDataChanged : undefined,
    noRetry:
      NO_RETRY.has(name) ||
      name === 'saveQuestionHighlightsAction' ||
      name === 'saveQuestionHighlightsBatchAction' ||
      name === 'updateCustomRunAction' ||
      name === 'searchBankQuestionsAction' ||
      name === 'cardHistoryAction',
  });
}

export const realActions = Object.fromEntries(
  Object.entries(serverActions).map(([name, action]) => [name, resilient(name, action as (...args: unknown[]) => Promise<unknown>)]),
) as unknown as StudentActions;

export {replayAnswerAction, replayAnswersBatchAction, type ReplayAnswerResult} from './replay-answer';

/** Option choices are one index for a single-answer item and a toggleable set for native multiple-answer items. */
export const chooseOption = (picked: number[], i: number, multiple: boolean): number[] =>
  !multiple ? [i] : picked.includes(i) ? picked.filter((j) => j !== i) : [...picked, i];
