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
  MockProfileId,
} from '../../lib/traps';
import type {SetSize} from '../../lib/paged-run';
import {parseBankTab, type BankTab} from '../../lib/bank-tabs';
import type {StudentActions} from './actions';
import {useStudentActions} from './actions-context';
import {BankFilterList, type BankChipFilter} from './BankFilterList';
import {RecentCustomSets} from './RecentCustomSets';
import {SetBuilderDisclosure} from './SetBuilderDisclosure';

const n = (x: number) => x.toLocaleString('en-IN');

const BankSavedTab = dynamic(
  () => import('./BankSavedTab').then((mod) => mod.BankSavedTab),
  {
    ssr: false,
    loading: () => (
      <section id="bank-panel-saved" role="tabpanel" aria-labelledby="bank-tab-saved" className="rd-bank-panel">
        <p className="rd-meta rd-bank-empty">Loading saved questions…</p>
      </section>
    ),
  },
);

const BankNotesTab = dynamic(
  () => import('./BankNotesTab').then((mod) => mod.BankNotesTab),
  {
    ssr: false,
    loading: () => (
      <section id="bank-panel-notes" role="tabpanel" aria-labelledby="bank-tab-notes" className="rd-bank-panel">
        <p className="rd-meta rd-bank-empty">Loading personal notes…</p>
      </section>
    ),
  },
);

const BankContrastTab = dynamic(
  () => import('./BankContrastTab').then((mod) => mod.BankContrastTab),
  {
    ssr: false,
    loading: () => (
      <section id="bank-panel-contrast" role="tabpanel" aria-labelledby="bank-tab-contrast" className="rd-bank-panel">
        <p className="rd-meta rd-bank-empty">Loading contrast cards…</p>
      </section>
    ),
  },
);

export type BankHubActions = Pick<
  StudentActions,
  'bankPageAction' | 'toggleSavedItemAction' | 'createCustomRunAction' | 'dismissCustomRunAction'
> &
  Partial<
    Pick<
      StudentActions,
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
  nowMs,
  initialFilter = 'all',
  initialTab = 'subjects',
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
  nowMs?: number;
  initialFilter?: BankChipFilter;
  initialTab?: BankTab;
  savedSeed: string;
  defaultProfile?: MockProfileId;
  preview?: boolean;
  actions?: BankHubActions;
}) {
  const {actions: ctxActions} = useStudentActions();
  const act: BankHubActions = actions ?? ctxActions;
  const [tab, setTab] = useState<BankTab>(initialTab);
  const [savedCount, setSavedCount] = useState<number>(poolCounts?.saved ?? 0);
  const [notesCount, setNotesCount] = useState<number>(poolCounts?.noted ?? 0);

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
            <div className="student-stack" style={{marginTop: 18}}>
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
                  preview={preview}
                />
                <RecentCustomSets initialRuns={recentRuns} nowMs={nowMs} preview={preview} actions={act} />
              </div>
              <BankFilterList subjects={subjects} total={total} initialFilter={initialFilter} actions={actions} />
            </div>
          )}
        </section>
      ) : null}

      {tab === 'saved' ? (
        <BankSavedTab
          subjects={subjects}
          savedCount={savedCount}
          notesCount={notesCount}
          savedSeed={savedSeed}
          preview={preview}
          act={act}
          onSelectTab={selectTab}
          onSavedCountChange={setSavedCount}
          onNotesCountDelta={handleNotesCountDelta}
        />
      ) : null}

      {tab === 'notes' ? (
        <BankNotesTab
          subjects={subjects}
          notesCount={notesCount}
          nowMs={nowMs}
          preview={preview}
          act={act}
          onSelectTab={selectTab}
          onNotesCountChange={setNotesCount}
        />
      ) : null}

      {tab === 'contrast' ? (
        <BankContrastTab
          contrasts={cachedContrasts}
          contrastCount={contrastCount}
          act={act}
          onContrastsLoaded={handleContrastsLoaded}
          onSelectTab={selectTab}
        />
      ) : null}
    </div>
  );
}
