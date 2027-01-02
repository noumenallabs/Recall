'use client';

import {useCallback, useEffect, useState} from 'react';
import dynamic from 'next/dynamic';
import {LinkButton} from '../ui/Button';
import {EmptyState} from '../ui/EmptyState';
import {SegmentedTabs} from '../ui/SegmentedTabs';
import type {
  BankSourceCounts,
  BankSubject,
  ContrastCardSummary,
  CustomRun,
  FlashcardDecksSummary,
  MockProfileId,
  NewReviewMix,
  ReviewSortOrder,
} from '../../lib/traps';
import type {SetSize} from '../../lib/paged-run';
import {EMPTY_BOOKMARK_TAG_SUMMARY, type BookmarkTagSummary} from '../../lib/bookmark-tags';
import {parseBankTab, type BankTab} from '../../lib/bank-tabs';
import type {StudentActions} from './actions';
import {useStudentActions} from './actions-context';
import {BankFilterList, type BankChipFilter} from './BankFilterList';
import {LazyPanelBoundary} from './LazyPanelBoundary';
import {RecentCustomSets} from './RecentCustomSets';
import {SetBuilderDisclosure} from './SetBuilderDisclosure';

const n = (x: number) => x.toLocaleString('en-IN');

const loadSavedTab = () => import('./BankSavedTab').then((mod) => mod.BankSavedTab);
const SavedTabLoading = () => (
  <section id="bank-panel-saved" role="tabpanel" aria-labelledby="bank-tab-saved" className="rd-bank-panel">
    <p className="rd-meta rd-bank-empty">Loading saved questions…</p>
  </section>
);
const LazySavedTab = dynamic(loadSavedTab, {ssr: false, loading: SavedTabLoading});

const loadNotesTab = () => import('./BankNotesTab').then((mod) => mod.BankNotesTab);
const NotesTabLoading = () => (
  <section id="bank-panel-notes" role="tabpanel" aria-labelledby="bank-tab-notes" className="rd-bank-panel">
    <p className="rd-meta rd-bank-empty">Loading personal notes…</p>
  </section>
);
const LazyNotesTab = dynamic(loadNotesTab, {ssr: false, loading: NotesTabLoading});

const loadContrastTab = () => import('./BankContrastTab').then((mod) => mod.BankContrastTab);
const ContrastTabLoading = () => (
  <section id="bank-panel-contrast" role="tabpanel" aria-labelledby="bank-tab-contrast" className="rd-bank-panel">
    <p className="rd-meta rd-bank-empty">Loading contrast cards…</p>
  </section>
);
const LazyContrastTab = dynamic(loadContrastTab, {ssr: false, loading: ContrastTabLoading});

const loadFlashcardsTab = () => import('./BankFlashcardsTab').then((mod) => mod.BankFlashcardsTab);
const FlashcardsTabLoading = () => (
  <section id="bank-panel-flashcards" role="tabpanel" aria-labelledby="bank-tab-flashcards" className="rd-bank-panel">
    <p className="rd-meta rd-bank-empty">Loading flashcards…</p>
  </section>
);
const LazyFlashcardsTab = dynamic(loadFlashcardsTab, {ssr: false, loading: FlashcardsTabLoading});

export type BankHubActions = Pick<
  StudentActions,
  'bankPageAction' | 'toggleSavedItemAction' | 'createCustomRunAction' | 'dismissCustomRunAction'
> &
  Partial<
    Pick<
      StudentActions,
      | 'savedBankPageAction'
      | 'getQuestionNotesAction'
      | 'saveQuestionNoteAction'
      | 'searchBankQuestionsAction'
      | 'searchQuestionNotesAction'
      | 'listBookmarkTagsAction'
      | 'getSavedItemTagsAction'
      | 'createBookmarkTagAction'
      | 'renameBookmarkTagAction'
      | 'deleteBookmarkTagAction'
      | 'toggleSavedItemTagAction'
      | 'listReleasedContrastSummariesAction'
      | 'listFlashcardDecksAction'
      | 'createFlashcardDeckAction'
      | 'renameFlashcardDeckAction'
      | 'deleteFlashcardDeckAction'
      | 'createFlashcardAction'
      | 'updateFlashcardAction'
      | 'deleteFlashcardAction'
      | 'listFlashcardsAction'
      | 'reviewFlashcardAction'
    >
  >;

export function BankHub({
  subjects,
  total,
  poolCounts,
  savedSize,
  contrastCount: initialContrastCount,
  initialContrasts,
  contrasts: legacyContrasts,
  recentRuns = [],
  initialTagSummary = null,
  initialFlashcardSummary = null,
  nowMs,
  initialFilter = 'all',
  initialTab = 'subjects',
  initialPreset = null,
  reviewOrder,
  savedSeed,
  defaultProfile = 'neet-pg',
  preview = false,
  actions,
}: {
  subjects: BankSubject[];
  total: number;
  poolCounts: BankSourceCounts | null;
  savedSize: SetSize;
  contrastCount?: number;
  initialContrasts?: ContrastCardSummary[] | null;
  contrasts?: ContrastCardSummary[];
  recentRuns?: CustomRun[];
  initialTagSummary?: BookmarkTagSummary | null;
  initialFlashcardSummary?: FlashcardDecksSummary | null;
  nowMs?: number;
  initialFilter?: BankChipFilter;
  initialTab?: BankTab;
  initialPreset?: 'cram' | null;
  reviewOrder?: {mix: NewReviewMix; sort: ReviewSortOrder};
  savedSeed: string;
  defaultProfile?: MockProfileId;
  preview?: boolean;
  actions?: BankHubActions;
}) {
  const {actions: ctxActions} = useStudentActions();
  const act: BankHubActions = actions ?? ctxActions;
  const [tab, setTab] = useState<BankTab>(initialTab);
  // A tab whose chunk failed to download keeps failing, so a retry needs a fresh lazy component.
  const [BankSavedTab, setSavedTab] = useState(() => LazySavedTab);
  const [BankNotesTab, setNotesTab] = useState(() => LazyNotesTab);
  const [BankContrastTab, setContrastTab] = useState(() => LazyContrastTab);
  const [BankFlashcardsTab, setFlashcardsTab] = useState(() => LazyFlashcardsTab);
  const [savedCount, setSavedCount] = useState<number>(poolCounts?.saved ?? 0);
  const [notesCount, setNotesCount] = useState<number>(poolCounts?.noted ?? 0);
  const [flashcardDueCount, setFlashcardDueCount] = useState<number>(initialFlashcardSummary?.totalDue ?? 0);

  // Shared by the Saved tab and the tag names in Recent custom sets, so it outlives either tab.
  const [tagSummary, setTagSummary] = useState<BookmarkTagSummary>(() => initialTagSummary ?? EMPTY_BOOKMARK_TAG_SUMMARY);
  const [tagSummarySubject, setTagSummarySubject] = useState<string | null>(() => (initialTagSummary ? '' : null));

  const preloadedContrasts = initialContrasts ?? legacyContrasts ?? null;
  const [cachedContrasts, setCachedContrasts] = useState<ContrastCardSummary[] | null>(preloadedContrasts);
  const [contrastCount, setContrastCount] = useState<number>(
    initialContrastCount ?? preloadedContrasts?.length ?? 0,
  );

  // Keep active tab synced with browser back/forward navigation.
  useEffect(() => {
    function onPopState() {
      const url = new URL(window.location.href);
      setTab(parseBankTab(url.searchParams.get('tab')));
    }
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const selectTab = useCallback((next: BankTab) => {
    setTab(next);
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (next === 'subjects') {
      url.searchParams.delete('tab');
    } else {
      url.searchParams.set('tab', next);
    }
    window.history.replaceState(null, '', url.toString());
  }, []);

  const handleNotesCountDelta = useCallback((delta: number) => {
    setNotesCount((prev) => Math.max(0, prev + delta));
  }, []);

  const handleContrastsLoaded = useCallback((cards: ContrastCardSummary[]) => {
    setCachedContrasts(cards);
    setContrastCount(cards.length);
  }, []);

  const tabs: {id: BankTab; label: string; count: number}[] = [
    {id: 'subjects', label: 'Subjects', count: subjects.length},
    {id: 'saved', label: 'Saved', count: savedCount},
    {id: 'notes', label: 'Notes', count: notesCount},
    {id: 'flashcards', label: 'Flashcards', count: flashcardDueCount},
    {id: 'contrast', label: 'Contrast cards', count: contrastCount},
  ];

  return (
    <div className="rd-bank-hub">
      <SegmentedTabs
        mode="tablist"
        label="Questions views"
        value={tab}
        onChange={selectTab}
        items={tabs.map((t) => ({
          id: t.id,
          label: t.label,
          count: n(t.count),
          tabId: `bank-tab-${t.id}`,
          controls: `bank-panel-${t.id}`,
        }))}
      />

      {tab === 'subjects' ? (
        <section
          id="bank-panel-subjects"
          role="tabpanel"
          aria-labelledby="bank-tab-subjects"
          className="rd-bank-panel"
        >
          {subjects.length === 0 ? (
            <div className="student-stack rd-bank-empty">
              <EmptyState
                title="No questions yet."
                body="Questions appear here once they pass review."
                action={<LinkButton href="/" variant="secondary">Back to home</LinkButton>}
              />
            </div>
          ) : (
            <div className="rd-bank-grid">
              <div className="rd-bank-builder">
                <SetBuilderDisclosure
                  subjects={subjects}
                  initialCounts={poolCounts}
                  initialSetSize={savedSize}
                  defaultProfile={defaultProfile}
                  initialPreset={initialPreset}
                  reviewOrder={reviewOrder}
                  preview={preview}
                />
                <RecentCustomSets
                  initialRuns={recentRuns}
                  tags={tagSummary.tags}
                  nowMs={nowMs}
                  preview={preview}
                  actions={act}
                />
              </div>
              <BankFilterList subjects={subjects} total={total} initialFilter={initialFilter} actions={actions} />
            </div>
          )}
        </section>
      ) : null}

      {tab === 'saved' ? (
        <LazyPanelBoundary
          key="saved"
          label="Saved questions"
          onRetry={() => setSavedTab(() => dynamic(loadSavedTab, {ssr: false, loading: SavedTabLoading}))}
        >
          <BankSavedTab
            subjects={subjects}
            savedCount={savedCount}
            notesCount={notesCount}
            savedSeed={savedSeed}
            tagSummary={tagSummary}
            tagSummarySubject={tagSummarySubject}
            onTagSummaryChange={setTagSummary}
            onTagSummarySubjectChange={setTagSummarySubject}
            preview={preview}
            act={act}
            onSelectTab={selectTab}
            onSavedCountChange={setSavedCount}
            onNotesCountDelta={handleNotesCountDelta}
          />
        </LazyPanelBoundary>
      ) : null}

      {tab === 'notes' ? (
        <LazyPanelBoundary
          key="notes"
          label="Personal notes"
          onRetry={() => setNotesTab(() => dynamic(loadNotesTab, {ssr: false, loading: NotesTabLoading}))}
        >
          <BankNotesTab
            subjects={subjects}
            notesCount={notesCount}
            nowMs={nowMs}
            preview={preview}
            act={act}
            onSelectTab={selectTab}
            onNotesCountChange={setNotesCount}
          />
        </LazyPanelBoundary>
      ) : null}

      {tab === 'flashcards' ? (
        <LazyPanelBoundary
          key="flashcards"
          label="Flashcards"
          onRetry={() => setFlashcardsTab(() => dynamic(loadFlashcardsTab, {ssr: false, loading: FlashcardsTabLoading}))}
        >
          <BankFlashcardsTab
            initialSummary={initialFlashcardSummary}
            preview={preview}
            act={act}
            onDueCountChange={setFlashcardDueCount}
          />
        </LazyPanelBoundary>
      ) : null}

      {tab === 'contrast' ? (
        <LazyPanelBoundary
          key="contrast"
          label="Contrast cards"
          onRetry={() => setContrastTab(() => dynamic(loadContrastTab, {ssr: false, loading: ContrastTabLoading}))}
        >
          <BankContrastTab
            contrasts={cachedContrasts}
            contrastCount={contrastCount}
            act={act}
            onContrastsLoaded={handleContrastsLoaded}
            onSelectTab={selectTab}
          />
        </LazyPanelBoundary>
      ) : null}
    </div>
  );
}
