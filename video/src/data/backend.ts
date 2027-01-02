// What Recall's server would answer, for the screens in the video. Grading uses the
// released answer keys and rationales in questions.ts; every count is sample data.
import type {
  BankSourceCounts, DiagnosticSummary, HuntItem, IntervalPreview, PagedQuizItem, QuizItem,
  ServerMockItem, ServerMockResult, ServerMockSession, StudyCard,
} from '../../../lib/traps';
import {ALL_QUESTIONS, GLUT, HELIUM, LYMPH_DRAINAGE, ORS, PSEUDOMONAS, SPHERULES, THORACIC_DUCT, VANCOMYCIN, asQuiz, grade, type SampleQuestion} from './questions';
import {TODAY} from './sample';

type Ok<T> = {ok: true; data: T};
const ok = <T,>(data: T): Ok<T> => ({ok: true, data});

const addDays = (days: number) => {
  const d = new Date(`${TODAY}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const find = (itemId: string): SampleQuestion => ALL_QUESTIONS.find((q) => q.itemId === itemId) ?? THORACIC_DUCT;

// Recall's spacing: a miss or a guess comes back tomorrow, Unsure-right in 2 days, Sure-right in 3.
export const INTERVALS: IntervalPreview = {sure: 3, unsure: 2, guess: 1, wrong: 1, sameDay: false};

export async function answerAction(input: {
  itemId: string;
  selectedIndices: number[];
  confidence: 'sure' | 'unsure' | 'guess' | null;
  mode: string;
  elapsedMs?: number | null;
  customRun?: {runId: string; resumeHash?: string | null; resumeItemId?: string | null} | null;
}) {
  const q = find(input.itemId);
  const correct = input.selectedIndices.length === 1 && input.selectedIndices[0] === q.answerIndex;
  const days = !correct || input.confidence === 'guess' ? 1 : input.confidence === 'sure' ? 3 : 2;
  const counts = ['daily', 'practice', 'retest', 'diagnostic', 'recheck'].includes(input.mode);
  const cleared = input.mode === 'retest' && correct && input.confidence === 'sure';
  return ok({
    ...grade(q, input.selectedIndices, cleared, counts ? addDays(days) : null),
    contrastCard: null,
    customRunUpdated: Boolean(input.customRun?.runId),
  });
}

export async function answerBatchAction(input: {
  answers: Array<{itemId: string; selectedIndices: number[]; confidence: 'sure' | 'unsure' | 'guess' | null; mode: string}>;
}) {
  return ok(
    input.answers.map((a) => {
      const q = find(a.itemId);
      const correct = a.selectedIndices.length === 1 && a.selectedIndices[0] === q.answerIndex;
      const days = !correct || a.confidence === 'guess' ? 1 : a.confidence === 'sure' ? 3 : 2;
      const counts = ['daily', 'practice', 'retest', 'diagnostic', 'recheck'].includes(a.mode);
      return {ok: true as const, correct, dueOn: counts ? addDays(days) : null};
    }),
  );
}

export const prefetchDailyPackAction = async () => ok({items: [] as QuizItem[], doneToday: 0, size: 20, emptyReason: null});
export const previewIntervalsAction = async () => ok(INTERVALS);
export const cardHistoryAction = async (itemId: string) =>
  ok({
    itemId,
    today: TODAY,
    schedule: {intervalDays: 6, dueOn: addDays(6), reps: 4, lapses: 1, lastAt: `${TODAY}T09:15:00.000Z`},
    attempts: [
      {createdAt: `${TODAY}T09:15:00.000Z`, correct: true, confidence: 'sure' as const, mode: 'retest' as const},
    ],
  });
export const undoLastAttemptAction = async (input?: {itemId?: string; mode?: string}) =>
  ok({undone: true, itemId: input?.itemId ?? THORACIC_DUCT.itemId, conceptId: THORACIC_DUCT.conceptId, mode: input?.mode ?? 'daily'});
export const buryItemAction = async (itemId: string) => ok({itemId, buriedUntil: addDays(1)});
export const unburyItemAction = async (itemId: string) => ok({itemId, buriedUntil: null});
export const suspendItemAction = async (itemId: string) => ok({itemId, suspended: true});
export const unsuspendItemAction = async (itemId: string) => ok({itemId, suspended: false});
export const suspendedItemsAction = async () => ok([]);
export const toggleSavedItemAction = async () => ok({saved: true});
export const listBookmarkTagsAction = async () =>
  ok({tags: [], totalSaved: 0, untaggedCount: 0, customCount: 0, maxCustomTags: 20});
export const getSavedItemTagsAction = async () => ok({} as Record<string, string[]>);
export const createBookmarkTagAction = async (label: string) =>
  ok({key: '00000000-0000-4000-8000-000000000199', label, isPreset: false, count: 0});
export const renameBookmarkTagAction = async (tagId: string, label: string) =>
  ok({key: tagId, label, isPreset: false, count: 0});
export const deleteBookmarkTagAction = async () => ok(true);
export const toggleSavedItemTagAction = async (itemId: string, tagKey: string) =>
  ok({itemId, tagKey, attached: true, tags: [tagKey]});
export const saveQuestionNoteAction = async (itemId: string, note: string) =>
  ok({itemId, note: note.trim() ? note.trim() : null, updatedAt: note.trim() ? '2026-12-10T07:30:00.000Z' : null});
export const getQuestionNotesAction = async () => ok({});
export const saveQuestionHighlightsAction = async (
  itemId: string,
  versionId: string,
  highlights: {stem?: unknown[]; rationales?: Record<string, unknown[]>},
) =>
  ok({
    itemId,
    versionId,
    stem: highlights?.stem ?? [],
    rationales: highlights?.rationales ?? {},
    updatedAt: '2026-12-10T07:30:00.000Z',
  });
export const saveQuestionHighlightsBatchAction = async (
  entries: Array<{itemId: string; versionId: string; stem?: unknown[]; rationales?: Record<string, unknown[]>}>,
  _options?: {merge?: boolean},
) =>
  ok({
    savedCount: Array.isArray(entries) ? entries.length : 0,
    deletedCount: 0,
    updatedAt: '2026-12-10T07:30:00.000Z',
  });
export const getQuestionHighlightsAction = async () => ok({});
export const searchQuestionNotesAction = async () => ok({items: [], totalMatching: 0, totalNotes: 0, hasMore: false, nextCursor: null});
export const setSetSizeAction = async (size: number) => ok(size);
export const createCustomRunAction = async () => ok({
  runId: '00000000-0000-4000-8000-0000000000c1',
  seed: '0'.repeat(32),
  subjects: null,
  concepts: null,
  sources: ['unseen' as const],
  difficulty: 'any' as const,
  checkpointSize: 20 as const,
  resumeHash: null,
  resumeItemId: null,
  answeredCount: 0,
  correctCount: 0,
  status: 'active' as const,
  createdAt: `${TODAY}T00:00:00Z`,
  updatedAt: `${TODAY}T00:00:00Z`,
  completedAt: null,
});
export const updateCustomRunAction = async () => ok({
  runId: '00000000-0000-4000-8000-0000000000c1',
  seed: '0'.repeat(32),
  subjects: null,
  concepts: null,
  sources: ['unseen' as const],
  difficulty: 'any' as const,
  checkpointSize: 20 as const,
  resumeHash: null,
  resumeItemId: null,
  answeredCount: 0,
  correctCount: 0,
  status: 'active' as const,
  createdAt: `${TODAY}T00:00:00Z`,
  updatedAt: `${TODAY}T00:00:00Z`,
  completedAt: null,
});
export const dismissCustomRunAction = async () => ok(true);

export const SOURCE_COUNTS: BankSourceCounts = {unseen: 2214, wrong: 41, guessed_right: 17, confident_miss: 9, due_week: 63, saved: 6, noted: 4, all: 2412};
export const bankSourceCountsAction = async () => ok(SOURCE_COUNTS);
export const bankBuilderCountsAction = async (input?: {subjects?: string[] | null; concepts?: string[] | null; includeCounts?: boolean; includeSavedTags?: boolean}) =>
  ok({
    counts: input?.includeCounts === false ? null : SOURCE_COUNTS,
    savedTags: input?.includeSavedTags
      ? {tags: [], totalSaved: 0, untaggedCount: 0, customCount: 0, maxCustomTags: 20}
      : null,
  });
export const bankConceptsAction = async (subject: string) => ok([
  {conceptId: `${subject.slice(0, 3).toUpperCase()}-1`, title: `${subject}: High-yield concept`, total: 6, answered: 5, correct: 2, wrong: 3},
]);
export const searchBankQuestionsAction = async () => ok([]);

const paged = (qs: SampleQuestion[]): PagedQuizItem[] => qs.map((q, i) => ({...asQuiz(q), posHash: String(i).padStart(32, '0')}));
export const bankPageAction = async () =>
  ok({seed: '0'.repeat(32), items: paged([HELIUM, SPHERULES, ORS, GLUT, VANCOMYCIN]), remainingFromPosition: 15, nextCursor: null, hasMore: false, heldInScope: 0});
export const savedBankPageAction = async (input?: {seed?: string; includeTagSummary?: boolean}) =>
  ok({
    page: {
      seed: input?.seed ?? '0'.repeat(32),
      items: paged([HELIUM, SPHERULES, ORS, GLUT, VANCOMYCIN]),
      remainingFromPosition: 15,
      nextCursor: null,
      hasMore: false,
      heldInScope: 0,
    },
    itemTags: {} as Record<string, string[]>,
    notes: {} as Record<string, {note: string; createdAt: string; updatedAt: string}>,
    tagSummary: input?.includeTagSummary
      ? {tags: [], totalSaved: 0, untaggedCount: 0, customCount: 0, maxCustomTags: 20}
      : null,
  });

export const HUNT_ITEMS: HuntItem[] = [VANCOMYCIN, PSEUDOMONAS, SPHERULES, GLUT, HELIUM].map(({subject: _s, ...item}) => asQuiz({...item, subject: null} as SampleQuestion));
export const huntAction = async () => ok(HUNT_ITEMS);

export const STUDY_CARD: StudyCard = {
  conceptId: THORACIC_DUCT.conceptId,
  title: 'Diaphragm: openings and thoracic duct',
  subject: 'Anatomy',
  card: {
    core: 'The caval opening at T8 transmits the IVC and right phrenic nerve. The oesophageal hiatus at T10 transmits the oesophagus and vagal trunks, and the aortic hiatus at T12 transmits the aorta, thoracic duct and azygos vein.',
    trap: 'Trap: A thoracic duct injury gives a unilateral chylothorax, not a bilateral one. The side depends on whether the injury is above or below T5.',
    itemId: LYMPH_DRAINAGE.itemId,
    reviewBasis: 'ai',
  },
  mode: 'retest',
  itemId: LYMPH_DRAINAGE.itemId,
  versionId: LYMPH_DRAINAGE.versionId,
  selectionKind: 'single',
  reviewedAt: null,
  stem: LYMPH_DRAINAGE.stem,
  options: LYMPH_DRAINAGE.options,
  askConfidence: true,
  queueRemaining: 4,
  reviewBasis: 'ai',
};
export const nextCardAction = async () => ok({card: null});

// A NEET-PG mock: 180 questions in five sections of 36, 42 minutes each.
const MOCK_ORDER = [PSEUDOMONAS, SPHERULES, VANCOMYCIN, ORS, HELIUM, GLUT, THORACIC_DUCT, LYMPH_DRAINAGE];
const MOCK_STARTED = '2026-12-10T04:00:00.000Z';
export const MOCK_SESSION: ServerMockSession = {
  sessionId: '5a0c8f2e-1d6b-4e8a-9f3c-2b7d4e6a1c90',
  profileId: 'neet-pg',
  startedAt: MOCK_STARTED,
  deadlineAt: '2026-12-10T07:29:42.000Z',
  serverNow: MOCK_STARTED,
  totalItems: 180,
  activeSectionIndex: 0,
  lastVisitedIndex: 0,
  sections: [0, 1, 2, 3, 4].map((s) => ({
    index: s,
    label: `Section ${s + 1}`,
    startIndex: s * 36,
    endIndex: (s + 1) * 36,
    durationSeconds: 42 * 60,
    startedAt: s === 0 ? MOCK_STARTED : null,
    deadlineAt: s === 0 ? '2026-12-10T04:42:00.000Z' : null,
    locked: false,
    lockedAt: null,
  })),
  items: Array.from({length: 180}, (_, i): ServerMockItem => {
    const q = MOCK_ORDER[i % MOCK_ORDER.length];
    return {itemIndex: i, itemId: q.itemId, versionId: q.versionId, subject: q.subject, selectionKind: 'single', stem: q.stem, options: q.options,
      selectedIndices: [], confidence: null, marked: false, visited: i === 0};
  }),
};
export const startMockAction = async () => ok(MOCK_SESSION);
export const startCustomBlockAction = async () => ok(MOCK_SESSION);
export const saveMockAnswerAction = async () => ok({ok: true, savedAt: MOCK_STARTED});
export const advanceMockSectionAction = async () => ok(MOCK_SESSION);
export const saveMockAnswersAction = async (input: {answers: unknown[]}) => ok({ok: true, savedCount: input.answers.length, savedAt: MOCK_STARTED});

export const MOCK_RESULT: ServerMockResult = {
  sessionId: MOCK_SESSION.sessionId, profileId: 'neet-pg', submittedAt: '2026-12-10T07:24:00.000Z', totalItems: 180,
  answered: 168, correct: 104, wrong: 64, skipped: 12, score: 104 * 4 - 64, maxScore: 720, markCorrect: 4, markWrong: -1,
  answerChanges: {
    trackedCount: 168,
    totalChanged: 14,
    rightToWrong: 7,
    wrongToRight: 3,
    wrongToWrong: 4,
    rightToWrongMarks: -35,
    wrongToRightMarks: 15,
    netMarks: -20,
  },
  byConfidence: {
    sure: {right: 71, wrong: 14, marks: 71 * 4 - 14},
    unsure: {right: 25, wrong: 23, marks: 25 * 4 - 23},
    guess: {right: 8, wrong: 27, marks: 8 * 4 - 27},
    unmarked: {right: 0, wrong: 0, marks: 0},
  },
  confidentMisses: {count: 14, marksLost: 14, items: [
    {itemId: THORACIC_DUCT.itemId, conceptId: THORACIC_DUCT.conceptId, title: 'Thoracic duct injury level and chylothorax side', subject: 'Anatomy'},
    {itemId: VANCOMYCIN.itemId, conceptId: VANCOMYCIN.conceptId, title: 'Oral Vancomycin Indication', subject: 'Pharmacology'},
    {itemId: GLUT.itemId, conceptId: GLUT.conceptId, title: 'Insulin-Independent vs Insulin-Dependent Glucose Uptake (GLUT1–GLUT4)', subject: 'Biochemistry'},
  ]},
  guessAccuracy: {answered: 35, correct: 8, rate: 0.23, breakEvenRate: 0.2},
  recurringTopics: [{conceptId: THORACIC_DUCT.conceptId, title: 'Diaphragm: openings and thoracic duct', subject: 'Anatomy', mocksMissed: 2}],
  bySubject: [
    ['Medicine', 26, 15, 9, 2], ['Surgery', 22, 13, 8, 1], ['Pathology', 16, 10, 5, 1], ['Pharmacology', 14, 8, 5, 1],
    ['Anatomy', 12, 7, 4, 1], ['Physiology', 10, 6, 3, 1], ['Microbiology', 12, 7, 4, 1], ['Pediatrics', 12, 8, 3, 1],
  ].map(([subject, total, correct, wrong, skipped]) => ({subject: subject as string, total: total as number, correct: correct as number, wrong: wrong as number, skipped: skipped as number})),
};
export const submitMockAction = async () => ok(MOCK_RESULT);
export const pauseMockAction = async () =>
  ok({...MOCK_SESSION, pausedAt: MOCK_STARTED, pausedRemainingMs: 42 * 60 * 1000});
export const resumeMockAction = async () => ok(MOCK_SESSION);
export const discardMockAction = async () => ok({discarded: true, sessionId: MOCK_SESSION.sessionId});

export const DIAGNOSTIC_SUMMARY: DiagnosticSummary = {
  result: {startedAt: '2026-11-20T04:00:00Z', finishedAt: '2026-11-20T04:22:00Z', total: 20, answered: 20, correct: 9,
    bySubject: [], byConfidence: {sure: {right: 6, wrong: 3}, unsure: {right: 2, wrong: 4}, guess: {right: 1, wrong: 4}}},
  comparison: null,
};
export const diagnosticSummaryAction = async () => ok(DIAGNOSTIC_SUMMARY);

export const logGtAction = async () => ok('7c1e2a90-3b4d-4f6e-8a1b-9c0d2e3f4a5b');
export const updateGtAction = async () => ok(true);
export const deleteGtAction = async () => ok(true);
let entry = 0;
export const addEntryAction = async () => ok(`8d2f3b01-4c5e-4a7f-9b2c-${String(++entry).padStart(12, '0')}`);
export const addEntriesBatchAction = async (input: {gtId: string; entries: Array<{id: string; requestKey: string}>}) =>
  ok(
    input.entries.map((item) => ({
      id: item.id,
      requestKey: item.requestKey,
      ok: true,
      serverId: `8d2f3b01-4c5e-4a7f-9b2c-${String(++entry).padStart(12, '0')}`,
      error: null,
    })),
  );
export const removeEntryAction = async () => ok(true);
export const tagMissAction = async () => ok(true);
export const setPrefsAction = async () => ok(true);
export const setExamTrackAction = async (exam: 'neetpg' | 'inicet') => ok(exam);
export const saveExamSetupAction = async (input: {exam: 'neetpg' | 'inicet'; targetSitting: string | null; dailyMinutes: number; focusSubjects?: string[] | null}) =>
  ok({
    exam: input.exam,
    targetSitting: input.targetSitting,
    dailyMinutes: input.dailyMinutes,
    focusSubjects: input.focusSubjects ?? null,
    step: 2 as const,
    version: 1,
    startedAt: MOCK_STARTED,
    completedAt: MOCK_STARTED,
    skippedAt: null,
    seenTips: [],
    tipsMuted: false,
    firstWeekDismissedAt: null,
    hasActivity: true,
    firstWeek: {baselineDone: false, dailyDone: false, blindSpotRedone: false, gtLogged: false},
  });
export const dismissExamSetupAction = async () =>
  ok({
    exam: 'neetpg' as const,
    targetSitting: null,
    dailyMinutes: 60,
    step: 1 as const,
    version: 1,
    startedAt: null,
    completedAt: null,
    skippedAt: MOCK_STARTED,
    seenTips: [],
    tipsMuted: false,
    firstWeekDismissedAt: null,
    hasActivity: true,
    firstWeek: {baselineDone: false, dailyDone: false, blindSpotRedone: false, gtLogged: false},
  });
export const setReadingPrefsAction = async () => ok(true);
export const savePlannerAction = async (input: {examDate: string | null; dailyMinutes: number; weeklySchedule?: number[] | null}) =>
  ok({targetSitting: input.examDate, dailyMinutes: input.dailyMinutes, weeklySchedule: input.weeklySchedule ?? null, dailySize: 20, missedDays: 0});
export const savePushSubscriptionAction = async () => ok(true);
export const deletePushSubscriptionAction = async () => ok(true);
export const deleteMyDataAction = async () => ok(true);
export const resetQbankProgressAction = async (input: {subjects: string[] | null; keepSchedules: boolean}) =>
  ok({
    scope: input.subjects && input.subjects.length > 0 ? ('subjects' as const) : ('all' as const),
    subjects: input.subjects ?? [],
    resetAt: `${TODAY}T00:00:00.000Z`,
    keptSchedules: input.keepSchedules,
    schedulesCleared: 0,
  });
export const markTipSeenAction = async () => ok(true);
export const muteTipsAction = async () => ok(true);
export const dismissFirstWeekAction = async () => ok(true);
export const replayOnboardingAction = async () => ok(true);
export const contrastCardForConceptAction = async () => ok(null);
export const listReleasedContrastSummariesAction = async () => ok([]);
export const contrastCardAfterMissesAction = async () => ok(null);
export const reportQuestionIssue = async () => ({ok: true} as const);

// Sets the screens start from.
export const DAILY_ITEMS: QuizItem[] = [SPHERULES, VANCOMYCIN, PSEUDOMONAS, ORS, HELIUM, GLUT].map(asQuiz);
export const BASELINE_ITEMS: QuizItem[] = [ORS, HELIUM, GLUT, SPHERULES, VANCOMYCIN, PSEUDOMONAS, LYMPH_DRAINAGE].map(asQuiz);
export const HOOK_ITEMS: QuizItem[] = [THORACIC_DUCT].map(asQuiz);
export const BLIND_ITEMS: QuizItem[] = [VANCOMYCIN, THORACIC_DUCT, GLUT].map(asQuiz);

// Flashcards are not part of the video: the lists are empty and changes say so.
const noFlashcards = async () => ({ok: false as const, message: 'Flashcards are not available in this preview.'});
export const listFlashcardDecksAction = async () => ok({decks: [], totalCards: 0, totalDue: 0});
export const listFlashcardsAction = async () => ok({cards: [], totalMatching: 0, hasMore: false});
export const createFlashcardDeckAction = noFlashcards;
export const renameFlashcardDeckAction = noFlashcards;
export const deleteFlashcardDeckAction = noFlashcards;
export const createFlashcardAction = noFlashcards;
export const updateFlashcardAction = noFlashcards;
export const deleteFlashcardAction = noFlashcards;
export const reviewFlashcardAction = noFlashcards;
