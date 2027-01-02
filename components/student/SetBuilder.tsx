'use client';

import {useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {Search} from 'lucide-react';
import {Button, LinkButton} from '../ui/Button';
import {Chip} from '../ui/Chip';
import {RadioGroup} from '../ui/RadioGroup';
import {SegmentedTabs} from '../ui/SegmentedTabs';
import type {
  BankBuilderCountsInput,
  BankDifficulty,
  BankSource,
  BankSourceCounts,
  BankSubject,
  MockProfileId,
  NewReviewMix,
  ReviewSortOrder,
} from '../../lib/traps';
import {refreshEpoch, subscribeFreshness} from '../../lib/data-freshness';
import {SET_BUILDER_DEBOUNCE_MS, createSetBuilderLoader} from '../../lib/set-builder-loader';
import {
  DEFAULT_DUE_DAYS,
  DEFAULT_SET_SIZE,
  DUE_DAYS_OPTIONS,
  SET_SIZES,
  type DueDaysWindow,
  type SetSize,
} from '../../lib/paged-run';
import {
  CUSTOM_BLOCK_SIZES,
  DEFAULT_CUSTOM_BLOCK_SIZE,
  DEFAULT_TIME_BY_SIZE,
  TIME_PRESETS_BY_SIZE,
  formatPacePerQuestion,
  type CustomBlockSize,
} from '../../lib/custom-block';
import {MAX_CUSTOM_RUN_CONCEPTS, customRunHref} from '../../lib/custom-runs';
import {UNTAGGED_TAG_KEY, type BookmarkTagSummary} from '../../lib/bookmark-tags';
import {searchConcepts, type ConceptEntry} from '../../lib/concept-search';
import {realActions} from './actions';
import {useStudentActions} from './actions-context';
import {loadConceptIndex} from './concept-index';

const DEFAULT_FILTER_KEY = 'all|any';

const EMPTY_COUNTS: BankSourceCounts = {
  unseen: 0,
  wrong: 0,
  guessed_right: 0,
  confident_miss: 0,
  due_week: 0,
  saved: 0,
  noted: 0,
  all: 0,
};

function makeSavedTagsKey(
  allSelected: boolean,
  selectedSubjects: ReadonlyArray<string>,
  difficulty: BankDifficulty,
  selectedConceptIds: ReadonlyArray<string>,
): string {
  const subjectKey = allSelected ? 'all' : [...selectedSubjects].sort().join(',');
  const base = `${subjectKey}|${difficulty}`;
  return selectedConceptIds.length > 0 ? `${base}|c:${[...selectedConceptIds].sort().join(',')}` : base;
}

function makeFilterKey(
  allSelected: boolean,
  selectedSubjects: ReadonlyArray<string>,
  difficulty: BankDifficulty,
  selectedConceptIds: ReadonlyArray<string>,
  savedTags: ReadonlyArray<string> | null,
  dueDays: DueDaysWindow,
): string {
  const base = makeSavedTagsKey(allSelected, selectedSubjects, difficulty, selectedConceptIds);
  const withTags = savedTags && savedTags.length > 0 ? `${base}|${[...savedTags].sort().join(',')}` : base;
  return dueDays === DEFAULT_DUE_DAYS ? withTags : `${withTags}|d${dueDays}`;
}

type FeedbackMode = 'tutor' | 'exam';
type TimingMode = 'untimed' | 'timed';

const FEEDBACK_MODES: ReadonlyArray<{id: FeedbackMode; label: string}> = [
  {id: 'tutor', label: 'Tutor'},
  {id: 'exam', label: 'Exam'},
];
const FEEDBACK_MODE_IDS: readonly FeedbackMode[] = FEEDBACK_MODES.map((m) => m.id);

const TIMING_MODES: ReadonlyArray<{id: TimingMode; label: string}> = [
  {id: 'untimed', label: 'Untimed'},
  {id: 'timed', label: 'Timed'},
];
const TIMING_MODE_IDS: readonly TimingMode[] = TIMING_MODES.map((m) => m.id);

const SCORING_PROFILES: ReadonlyArray<{id: MockProfileId; label: string}> = [
  {id: 'neet-pg', label: 'NEET-PG (+4 / −1)'},
  {id: 'ini-cet', label: 'INI-CET (+1 / −⅓)'},
];
const SCORING_PROFILE_IDS: readonly MockProfileId[] = SCORING_PROFILES.map((p) => p.id);

const SOURCES: ReadonlyArray<{id: BankSource; label: string}> = [
  {id: 'unseen', label: 'Unseen'},
  {id: 'wrong', label: 'Wrong'},
  {id: 'guessed_right', label: 'Guessed right'},
  {id: 'confident_miss', label: 'Sure but wrong'},
  {id: 'due_week', label: 'Due soon'},
  {id: 'saved', label: 'Saved'},
  {id: 'noted', label: 'Has note'},
  {id: 'all', label: 'All'},
];

const DIFFICULTIES: ReadonlyArray<{id: BankDifficulty; label: string}> = [
  {id: 'any', label: 'Any'},
  {id: 'easy', label: 'Easy (>70%)'},
  {id: 'medium', label: 'Medium (50–70%)'},
  {id: 'hard', label: 'Hard (<50%)'},
];
const DIFFICULTY_IDS: readonly BankDifficulty[] = DIFFICULTIES.map((d) => d.id);

const NEW_REVIEW_MIX_LABELS: Record<NewReviewMix, string> = {
  due_first: 'Due first',
  new_first: 'New first',
  interleave: 'Interleave',
};

const REVIEW_SORT_LABELS: Record<ReviewSortOrder, string> = {
  due_date: 'Due date',
  shortest_interval: 'Shortest interval',
  most_lapsed: 'Most lapsed',
  most_overdue: 'Most overdue',
};

const fmt = (x: number) => x.toLocaleString('en-IN');

export function SetBuilder({
  subjects,
  initialCounts,
  initialSetSize = DEFAULT_SET_SIZE,
  defaultProfile = 'neet-pg',
  initialPreset = null,
  reviewOrder,
  preview = false,
  embedded = false,
}: {
  subjects: ReadonlyArray<BankSubject>;
  initialCounts: BankSourceCounts | null;
  initialSetSize?: SetSize;
  defaultProfile?: MockProfileId;
  initialPreset?: 'cram' | null;
  reviewOrder?: {mix: NewReviewMix; sort: ReviewSortOrder};
  preview?: boolean;
  embedded?: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const sortedSubjects = useMemo(() => {
    return [...subjects].sort((a, b) => {
      const rateA = a.answered > 0 ? a.correct / a.answered : 1;
      const rateB = b.answered > 0 ? b.correct / b.answered : 1;
      return rateA - rateB || a.subject.localeCompare(b.subject);
    });
  }, [subjects]);

  const [feedback, setFeedback] = useState<FeedbackMode>('tutor');
  const [timing, setTiming] = useState<TimingMode>('untimed');
  const [cram, setCram] = useState<boolean>(initialPreset === 'cram');
  const [dueDays, setDueDays] = useState<DueDaysWindow>(DEFAULT_DUE_DAYS);
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>(() => sortedSubjects.map((s) => s.subject));
  const [selectedConcepts, setSelectedConcepts] = useState<ConceptEntry[]>([]);
  const [topicQuery, setTopicQuery] = useState('');
  const [conceptIndex, setConceptIndex] = useState<ConceptEntry[] | null>(null);
  const [conceptIndexStatus, setConceptIndexStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [sources, setSources] = useState<BankSource[]>(() => (initialPreset === 'cram' ? ['due_week'] : ['unseen']));
  const [selectedSavedTags, setSelectedSavedTags] = useState<string[]>([]);
  const [savedTagSummary, setSavedTagSummary] = useState<BookmarkTagSummary | null>(null);
  const [difficulty, setDifficulty] = useState<BankDifficulty>('any');
  const [checkpointSize, setCheckpointSize] = useState<SetSize>(initialSetSize);
  const [blockSize, setBlockSize] = useState<CustomBlockSize>(DEFAULT_CUSTOM_BLOCK_SIZE);
  const [timeBudget, setTimeBudget] = useState<number>(DEFAULT_TIME_BY_SIZE[DEFAULT_CUSTOM_BLOCK_SIZE]);
  const [scoringProfile, setScoringProfile] = useState<MockProfileId>(defaultProfile);
  const [counts, setCounts] = useState<BankSourceCounts | null>(initialCounts);
  const [loadingCounts, setLoadingCounts] = useState(false);
  const [countsError, setCountsError] = useState<string | null>(null);
  const [countsRetry, setCountsRetry] = useState(0);
  const [startError, setStartError] = useState<string | null>(null);
  const [activeMockConflict, setActiveMockConflict] = useState(false);
  const [confirmDiscardConflict, setConfirmDiscardConflict] = useState(false);
  const [discardingConflict, setDiscardingConflict] = useState(false);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const ensureConceptIndex = useCallback(() => {
    if (conceptIndexStatus === 'loading' || conceptIndexStatus === 'ready') return;
    setConceptIndexStatus('loading');
    loadConceptIndex()
      .then((list) => {
        if (!mountedRef.current) return;
        setConceptIndex(list);
        setConceptIndexStatus('ready');
      })
      .catch(() => {
        if (!mountedRef.current) return;
        setConceptIndexStatus('error');
      });
  }, [conceptIndexStatus]);

  const savedSourceActive = sources.includes('saved');
  // Exam blocks always use the standard 7-day window, so the wider choice only applies to tutor sets.
  const dueSoonActive = feedback === 'tutor' && sources.includes('due_week');
  const activeDueDays = feedback === 'tutor' ? dueDays : DEFAULT_DUE_DAYS;
  const activeSavedTags = savedSourceActive && selectedSavedTags.length > 0 ? selectedSavedTags : null;
  const allSelected = sortedSubjects.length > 0 && selectedSubjects.length === sortedSubjects.length;
  const selectedConceptIds = useMemo(() => selectedConcepts.map((c) => c.id), [selectedConcepts]);
  const activeConceptIds = selectedConceptIds.length > 0 ? selectedConceptIds : null;
  const tagsKey = useMemo(
    () => makeSavedTagsKey(allSelected, selectedSubjects, difficulty, selectedConceptIds),
    [allSelected, difficulty, selectedConceptIds, selectedSubjects],
  );
  const filterKey = useMemo(
    () => makeFilterKey(allSelected, selectedSubjects, difficulty, selectedConceptIds, activeSavedTags, activeDueDays),
    [activeDueDays, activeSavedTags, allSelected, difficulty, selectedConceptIds, selectedSubjects],
  );

  const scopedConceptIndex = useMemo(() => {
    if (!conceptIndex || selectedSubjects.length === 0) return null;
    if (allSelected) return conceptIndex;
    const allowed = new Set(selectedSubjects);
    return conceptIndex.filter((c) => allowed.has(c.s));
  }, [allSelected, conceptIndex, selectedSubjects]);

  const selectedConceptIdSet = useMemo(() => new Set(selectedConceptIds), [selectedConceptIds]);
  const topicTerm = topicQuery.trim();
  const topicMatches = useMemo(() => {
    if (topicTerm.length < 2 || !scopedConceptIndex) return [];
    const raw = searchConcepts(scopedConceptIndex, topicTerm, 8 + selectedConceptIdSet.size);
    return raw.filter((c) => !selectedConceptIdSet.has(c.id)).slice(0, 8);
  }, [scopedConceptIndex, selectedConceptIdSet, topicTerm]);
  const atConceptCap = selectedConcepts.length >= MAX_CUSTOM_RUN_CONCEPTS;

  const freshnessEpoch = useSyncExternalStore(subscribeFreshness, refreshEpoch, () => 0);
  const countsCacheRef = useRef<Map<string, BankSourceCounts>>(
    new Map(initialCounts ? [[DEFAULT_FILTER_KEY, initialCounts]] : []),
  );
  const savedTagsCacheRef = useRef<Map<string, BookmarkTagSummary>>(new Map());
  const activeFilterKeyRef = useRef(filterKey);
  activeFilterKeyRef.current = filterKey;

  const {bankBuilderCountsAction} = useStudentActions().actions;
  const bankBuilderCountsRef = useRef(bankBuilderCountsAction);
  bankBuilderCountsRef.current = bankBuilderCountsAction;
  const loaderRef = useRef<ReturnType<
    typeof createSetBuilderLoader<BankBuilderCountsInput, Awaited<ReturnType<typeof bankBuilderCountsAction>>>
  > | null>(null);
  if (!loaderRef.current) {
    loaderRef.current = createSetBuilderLoader((input) => bankBuilderCountsRef.current(input));
  }

  useEffect(() => {
    const loader = loaderRef.current;
    return () => {
      loader?.dispose();
    };
  }, []);

  useEffect(() => {
    loaderRef.current?.invalidateEpoch();
    countsCacheRef.current.clear();
    savedTagsCacheRef.current.clear();
    if (initialCounts) {
      countsCacheRef.current.set(DEFAULT_FILTER_KEY, initialCounts);
      if (activeFilterKeyRef.current === DEFAULT_FILTER_KEY) {
        setCounts(initialCounts);
        setLoadingCounts(false);
      }
    }
  }, [initialCounts, freshnessEpoch]);

  const lastCountsRetryRef = useRef(countsRetry);

  useEffect(() => {
    const loader = loaderRef.current!;
    const isManualRetry = countsRetry !== lastCountsRetryRef.current;
    lastCountsRetryRef.current = countsRetry;

    setCountsError(null);
    loader.cancel();
    if (selectedSubjects.length === 0) {
      setCounts(EMPTY_COUNTS);
      setSavedTagSummary((prev) =>
        prev
          ? {
              ...prev,
              totalSaved: 0,
              untaggedCount: 0,
              tags: prev.tags.map((t) => ({...t, count: 0})),
            }
          : prev,
      );
      setLoadingCounts(false);
      return;
    }

    const cachedTags = savedSourceActive ? savedTagsCacheRef.current.get(tagsKey) : undefined;
    if (cachedTags) {
      setSavedTagSummary(cachedTags);
    }
    const needTags = savedSourceActive && !cachedTags;

    if (preview) {
      if (!needTags) return;
      let alive = true;
      const arg = allSelected ? null : selectedSubjects;
      loader.schedule(
        {
          resolveInput: () =>
            savedTagsCacheRef.current.has(tagsKey)
              ? null
              : {
                  subjects: arg,
                  concepts: activeConceptIds,
                  difficulty,
                  savedTags: null,
                  includeCounts: false,
                  includeSavedTags: true,
                },
          onSkipped: () => {
            if (!alive) return;
            const latestTags = savedTagsCacheRef.current.get(tagsKey);
            if (latestTags) setSavedTagSummary(latestTags);
          },
          onSettled: (r, staleEpoch) => {
            if (!staleEpoch && r.ok && r.data?.savedTags) {
              savedTagsCacheRef.current.set(tagsKey, r.data.savedTags);
            }
            if (!alive) return;
            if (r.ok && r.data?.savedTags) {
              setSavedTagSummary(r.data.savedTags);
            }
          },
        },
        SET_BUILDER_DEBOUNCE_MS,
      );
      return () => { alive = false; };
    }

    if (!needTags) {
      const cached = countsCacheRef.current.get(filterKey);
      if (cached) {
        setCounts(cached);
        setLoadingCounts(false);
        return;
      }
    }

    const cachedCounts = countsCacheRef.current.get(filterKey);
    const needCounts = !cachedCounts;
    if (cachedCounts) {
      setCounts(cachedCounts);
      setLoadingCounts(false);
    }

    let alive = true;
    if (needCounts) {
      setLoadingCounts(true);
    }
    const arg = allSelected ? null : selectedSubjects;
    loader.schedule(
      {
        resolveInput: () => {
          const wantCounts = !countsCacheRef.current.has(filterKey);
          const wantTags = savedSourceActive && !savedTagsCacheRef.current.has(tagsKey);
          if (!wantCounts && !wantTags) return null;
          return {
            subjects: arg,
            concepts: activeConceptIds,
            difficulty,
            savedTags: activeSavedTags,
            dueDays: activeDueDays,
            includeCounts: wantCounts,
            includeSavedTags: wantTags,
          };
        },
        onSkipped: () => {
          if (!alive) return;
          const latestCounts = countsCacheRef.current.get(filterKey);
          if (latestCounts) {
            setCounts(latestCounts);
            setLoadingCounts(false);
            setCountsError(null);
          }
          if (savedSourceActive) {
            const latestTags = savedTagsCacheRef.current.get(tagsKey);
            if (latestTags) setSavedTagSummary(latestTags);
          }
        },
        onSettled: (r, staleEpoch) => {
          if (!staleEpoch && r.ok && r.data) {
            if (r.data.counts) {
              countsCacheRef.current.set(filterKey, r.data.counts);
            }
            if (r.data.savedTags) {
              savedTagsCacheRef.current.set(tagsKey, r.data.savedTags);
            }
          }
          if (!alive) return;
          if (r.ok && r.data?.savedTags) {
            setSavedTagSummary(r.data.savedTags);
          }
          if (!needCounts) return;
          setLoadingCounts(false);
          const resolvedCounts = (r.ok && r.data?.counts) || countsCacheRef.current.get(filterKey) || null;
          if (resolvedCounts) {
            setCounts(resolvedCounts);
            setCountsError(null);
          } else {
            setCounts(null);
            setCountsError(r.ok ? 'Could not load question counts. Try again.' : r.message);
          }
        },
        onError: () => {
          if (!alive || !needCounts) return;
          setLoadingCounts(false);
          setCounts(null);
          setCountsError('Could not load question counts. Check your connection and try again.');
        },
      },
      isManualRetry ? 0 : SET_BUILDER_DEBOUNCE_MS,
    );
    return () => { alive = false; };
  }, [activeConceptIds, activeSavedTags, allSelected, countsRetry, difficulty, activeDueDays, filterKey, freshnessEpoch, preview, savedSourceActive, selectedSubjects, tagsKey]);

  function toggleSource(id: BankSource) {
    setStartError(null);
    setActiveMockConflict(false);
    if (id === 'all') {
      setSources(['all']);
      return;
    }
    setSources((prev) => {
      const withoutAll = prev.filter((s) => s !== 'all');
      if (withoutAll.includes(id)) {
        const next = withoutAll.filter((s) => s !== id);
        return next.length > 0 ? next : ['all'];
      }
      return [...withoutAll, id];
    });
  }

  function toggleSubject(subject: string) {
    setStartError(null);
    setActiveMockConflict(false);
    const removing = selectedSubjects.includes(subject);
    setSelectedSubjects((prev) =>
      prev.includes(subject) ? prev.filter((s) => s !== subject) : [...prev, subject],
    );
    if (removing) {
      setSelectedConcepts((prev) => prev.filter((c) => c.s !== subject));
    }
  }

  function clearAllSubjects() {
    setStartError(null);
    setActiveMockConflict(false);
    setSelectedSubjects([]);
    setSelectedConcepts([]);
  }

  function addConcept(entry: ConceptEntry) {
    setStartError(null);
    setActiveMockConflict(false);
    setSelectedConcepts((prev) => {
      if (prev.length >= MAX_CUSTOM_RUN_CONCEPTS || prev.some((c) => c.id === entry.id)) return prev;
      return [...prev, entry];
    });
  }

  function removeConcept(id: string) {
    setStartError(null);
    setActiveMockConflict(false);
    setSelectedConcepts((prev) => prev.filter((c) => c.id !== id));
  }

  function clearTopics() {
    setStartError(null);
    setActiveMockConflict(false);
    setSelectedConcepts([]);
  }

  function pickCheckpointSize(next: SetSize) {
    setCheckpointSize(next);
    if (!preview) void realActions.setSetSizeAction(next);
  }

  function pickBlockSize(next: CustomBlockSize) {
    setBlockSize(next);
    setTimeBudget(DEFAULT_TIME_BY_SIZE[next]);
    setStartError(null);
    setActiveMockConflict(false);
  }

  function pickFeedback(next: FeedbackMode) {
    setFeedback(next);
    setStartError(null);
    setActiveMockConflict(false);
  }

  function pickTiming(next: TimingMode) {
    setTiming(next);
    setStartError(null);
    setActiveMockConflict(false);
  }

  function toggleSavedTag(tagKey: string) {
    setStartError(null);
    setActiveMockConflict(false);
    setSelectedSavedTags((prev) =>
      prev.includes(tagKey) ? prev.filter((k) => k !== tagKey) : [...prev, tagKey],
    );
  }

  function startSet() {
    if (selectedSubjects.length === 0 || isPending) return;
    setStartError(null);
    setActiveMockConflict(false);
    setConfirmDiscardConflict(false);

    if (feedback === 'exam') {
      if (preview) {
        setStartError('Preview mode has no live mock session.');
        return;
      }
      startTransition(async () => {
        try {
          const res = await realActions.startCustomBlockAction({
            profile: scoringProfile,
            subjects: allSelected ? null : selectedSubjects,
            concepts: activeConceptIds,
            sources,
            difficulty,
            savedTags: activeSavedTags,
            count: blockSize,
            durationMinutes: timing === 'timed' ? timeBudget : null,
          });
          if (!res.ok || !res.data) {
            const isConflict = !res.ok && 'activeMockConflict' in res && Boolean(res.activeMockConflict);
            setActiveMockConflict(isConflict);
            setStartError(
              res.ok
                ? timing === 'timed'
                  ? 'Could not start timed exam block. Try again.'
                  : 'Could not start untimed exam block. Try again.'
                : res.message,
            );
            return;
          }
          router.push('/mock');
        } catch {
          setStartError(`Could not start ${timing === 'timed' ? 'timed' : 'untimed'} exam block. Check your connection and try again.`);
        }
      });
      return;
    }

    if (preview) {
      const params = new URLSearchParams();
      params.set('custom', '1');
      if (!allSelected) params.set('subjects', selectedSubjects.join(','));
      if (activeConceptIds && activeConceptIds.length > 0) {
        params.set('concepts', activeConceptIds.join(','));
      }
      params.set('sources', sources.join(','));
      params.set('difficulty', difficulty);
      if (activeSavedTags && activeSavedTags.length > 0) {
        params.set('tags', activeSavedTags.join(','));
      }
      if (dueDays !== DEFAULT_DUE_DAYS) {
        params.set('dueDays', String(dueDays));
      }
      if (cram) {
        params.set('cram', '1');
      }
      if (timing === 'timed') {
        params.set('blockSize', String(blockSize));
        params.set('duration', String(timeBudget));
      } else {
        params.set('size', String(checkpointSize));
      }
      startTransition(() => {
        router.push(`/bank/practice?${params.toString()}`);
      });
      return;
    }

    startTransition(async () => {
      try {
        const res = await realActions.createCustomRunAction({
          subjects: allSelected ? null : selectedSubjects,
          concepts: activeConceptIds,
          sources,
          difficulty,
          savedTags: activeSavedTags,
          checkpointSize,
          cram,
          dueDays,
          ...(timing === 'timed' ? {blockSize, durationMinutes: timeBudget} : {}),
        });
        if (!res.ok) {
          setStartError(res.message);
          return;
        }
        router.push(customRunHref(res.data.runId));
      } catch {
        setStartError('Could not start practice set. Check your connection and try again.');
      }
    });
  }

  const noSubjects = selectedSubjects.length === 0;
  // Sources overlap (a question can be both wrong and due this week), so with several picked the
  // sum is a ceiling, not an exact count. One source, or All, gives the exact number.
  const sourceSum = counts ? sources.reduce((n, id) => n + (counts[id] ?? 0), 0) : null;
  const exact = sources.length === 1;
  const noneMatch = sourceSum === 0;
  const effectiveBlockCount =
    exact && sourceSum !== null && sourceSum > 0 ? Math.min(blockSize, sourceSum) : blockSize;

  const isCramPractice = feedback === 'tutor' && cram;
  const startLabel = noSubjects
    ? 'Pick at least one subject'
    : loadingCounts
      ? 'Updating count…'
      : noneMatch
        ? 'No questions match'
        : feedback === 'exam'
          ? timing === 'timed'
            ? `Start timed exam (${effectiveBlockCount} Q, ${timeBudget} min)`
            : `Start untimed exam (${effectiveBlockCount} Q)`
          : timing === 'timed'
            ? `Start timed ${isCramPractice ? 'cram' : 'tutor'} (${effectiveBlockCount} Q, ${timeBudget} min)`
            : isCramPractice
              ? sourceSum === null
                ? 'Start cram session'
                : exact
                  ? `Start cram session (${fmt(sourceSum)})`
                  : `Start cram session (up to ${fmt(sourceSum)})`
              : sourceSum === null
                ? 'Start untimed tutor'
                : exact
                  ? `Start untimed tutor (${fmt(sourceSum)})`
                  : `Start untimed tutor (up to ${fmt(sourceSum)})`;

  const timePresets = TIME_PRESETS_BY_SIZE[blockSize];
  const showBlockSize = timing === 'timed' || feedback === 'exam';
  const showTimeBudget = timing === 'timed';
  const showScoring = feedback === 'exam';
  const showCheckpoint = feedback === 'tutor' && timing === 'untimed';

  const body = (
    <div className="student-more__body">
        <div className="student-section">
          <p className="ui-small"><strong>Feedback</strong></p>
          <RadioGroup
            options={FEEDBACK_MODE_IDS}
            value={feedback}
            onChange={pickFeedback}
            className="rd-builder-grid rd-builder-grid--2"
            aria-label="Feedback"
          >
            {({index, checked, optionProps}) => {
              const m = FEEDBACK_MODES[index];
              return (
                <Chip
                  key={m.id}
                  {...optionProps}
                  selected={checked}
                  showCheck={false}
                  className="rd-builder-tile"
                >
                  {m.label}
                </Chip>
              );
            }}
          </RadioGroup>
          <p className="ui-small student-muted">
            {feedback === 'exam'
              ? 'Server-graded on submit. Answer keys stay locked until you submit.'
              : 'Immediate answer key and explanation after each question.'}
          </p>
          {feedback === 'tutor' ? (
            <div className="rd-builder-cram">
              <div className="rd-builder-cram__text">
                <p className="ui-small" id="cram-mode-label">
                  <strong>Cram without rescheduling</strong>
                </p>
                <p className="ui-small student-muted" id="cram-mode-hint">
                  Answers show full explanations without changing your spaced-repetition schedule or leech counts.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={cram}
                aria-labelledby="cram-mode-label"
                aria-describedby="cram-mode-hint"
                className={`rd-switch${cram ? ' rd-switch--on' : ''}`}
                onClick={() => setCram((v) => !v)}
              >
                <span className="rd-switch__track">
                  <span className="rd-switch__thumb" />
                </span>
              </button>
            </div>
          ) : null}
        </div>

        <div className="student-section">
          <p className="ui-small"><strong>Timing</strong></p>
          <RadioGroup
            options={TIMING_MODE_IDS}
            value={timing}
            onChange={pickTiming}
            className="rd-builder-grid rd-builder-grid--2"
            aria-label="Timing"
          >
            {({index, checked, optionProps}) => {
              const m = TIMING_MODES[index];
              return (
                <Chip
                  key={m.id}
                  {...optionProps}
                  selected={checked}
                  showCheck={false}
                  className="rd-builder-tile"
                >
                  {m.label}
                </Chip>
              );
            }}
          </RadioGroup>
          <p className="ui-small student-muted">
            {timing === 'timed'
              ? `${timeBudget} min block countdown (${formatPacePerQuestion(timeBudget, blockSize)} min per question).`
              : feedback === 'exam'
                ? 'No countdown. Tracks elapsed time; submit whenever you are ready.'
                : 'No countdown. Practice at your own pace with checkpoints.'}
          </p>
        </div>

        {showBlockSize ? (
          <div className="student-section">
            <p className="ui-small"><strong>Block size</strong></p>
            <RadioGroup
              options={CUSTOM_BLOCK_SIZES}
              value={blockSize}
              onChange={pickBlockSize}
              className="rd-builder-grid rd-builder-grid--4"
              aria-label="Block size"
            >
              {({option: size, checked, optionProps}) => (
                <Chip
                  key={size}
                  {...optionProps}
                  selected={checked}
                  showCheck={false}
                  className="ui-num rd-builder-tile"
                >
                  {size}
                </Chip>
              )}
            </RadioGroup>
          </div>
        ) : null}

        {showTimeBudget ? (
          <div className="student-section">
            <div className="student-count-row">
              <p className="ui-small"><strong>Time budget</strong></p>
              <span className="ui-small ui-num rd-builder-time-readout">{timeBudget} min</span>
            </div>
            <RadioGroup
              options={timePresets}
              value={timeBudget}
              onChange={setTimeBudget}
              className="rd-builder-grid rd-builder-grid--3"
              aria-label="Time budget"
            >
              {({option: minutes, checked, optionProps}) => (
                <Chip
                  key={minutes}
                  {...optionProps}
                  selected={checked}
                  showCheck={false}
                  className="ui-num rd-builder-tile"
                >
                  {minutes} min
                </Chip>
              )}
            </RadioGroup>
          </div>
        ) : null}

        {showScoring ? (
          <div className="student-section">
            <p className="ui-small"><strong>Scoring</strong></p>
            <RadioGroup
              options={SCORING_PROFILE_IDS}
              value={scoringProfile}
              onChange={setScoringProfile}
              className="rd-builder-grid rd-builder-grid--2"
              aria-label="Scoring profile"
            >
              {({index, checked, optionProps}) => {
                const p = SCORING_PROFILES[index];
                return (
                  <Chip
                    key={p.id}
                    {...optionProps}
                    selected={checked}
                    showCheck={false}
                    className="ui-num rd-builder-tile rd-builder-scoring"
                  >
                    <span className="rd-builder-radio-dot" data-checked={checked ? 'true' : undefined} aria-hidden="true" />
                    <span>{p.label}</span>
                  </Chip>
                );
              }}
            </RadioGroup>
          </div>
        ) : null}

        {showCheckpoint ? (
          <div className="student-section">
            <p className="ui-small"><strong>Checkpoint every</strong></p>
            <RadioGroup
              options={SET_SIZES}
              value={checkpointSize}
              onChange={pickCheckpointSize}
              className="student-chips"
              aria-label="Questions before checkpoint"
            >
              {({option: c, checked, optionProps}) => (
                <Chip
                  key={c}
                  {...optionProps}
                  selected={checked}
                  showCheck={false}
                  className="ui-num"
                >
                  {c}
                </Chip>
              )}
            </RadioGroup>
            <p className="ui-small student-muted">
              Summary appears every {checkpointSize} questions; keep going until the pool runs out.
            </p>
          </div>
        ) : null}

        <div className="student-section">
          <p className="ui-small"><strong>Sources</strong></p>
          <div className="student-chips" role="group" aria-label="Question sources">
            {SOURCES.map((s) => {
              const pressed = sources.includes(s.id);
              const n = counts ? counts[s.id] : null;
              return (
                <Chip
                  key={s.id}
                  selected={pressed}
                  showCheck={false}
                  count={n !== null ? `(${fmt(n)})` : undefined}
                  onClick={() => toggleSource(s.id)}
                >
                  {s.label}
                </Chip>
              );
            })}
          </div>
          {dueSoonActive ? (
            <div className="rd-builder-due-window">
              <span className="ui-small student-muted">Review ahead window</span>
              <SegmentedTabs
                mode="radiogroup"
                size="compact"
                label="Review ahead window"
                value={String(dueDays)}
                onChange={(val) => {
                  const next = Number(val) as DueDaysWindow;
                  if (DUE_DAYS_OPTIONS.includes(next)) setDueDays(next);
                }}
                items={DUE_DAYS_OPTIONS.map((days) => ({id: String(days), label: `${days} days`}))}
              />
            </div>
          ) : null}
        </div>

        {savedSourceActive && savedTagSummary ? (
          <div className="student-section rd-builder-saved-tags">
            <p className="ui-small"><strong>Saved tags</strong></p>
            <div className="student-chips" role="group" aria-label="Filter saved questions by tag">
              <Chip
                size="compact"
                showCheck={false}
                selected={selectedSavedTags.length === 0}
                count={`(${fmt(savedTagSummary.totalSaved)})`}
                onClick={() => setSelectedSavedTags([])}
              >
                All saved
              </Chip>
              {savedTagSummary.tags.map((tag) => (
                <Chip
                  key={tag.key}
                  size="compact"
                  showCheck={false}
                  selected={selectedSavedTags.includes(tag.key)}
                  count={`(${fmt(tag.count)})`}
                  onClick={() => toggleSavedTag(tag.key)}
                >
                  {tag.label}
                </Chip>
              ))}
              {savedTagSummary.untaggedCount > 0 || selectedSavedTags.includes(UNTAGGED_TAG_KEY) ? (
                <Chip
                  size="compact"
                  showCheck={false}
                  selected={selectedSavedTags.includes(UNTAGGED_TAG_KEY)}
                  count={`(${fmt(savedTagSummary.untaggedCount)})`}
                  onClick={() => toggleSavedTag(UNTAGGED_TAG_KEY)}
                >
                  Untagged
                </Chip>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="student-section">
          <p className="ui-small"><strong>Difficulty</strong></p>
          <RadioGroup
            options={DIFFICULTY_IDS}
            value={difficulty}
            onChange={setDifficulty}
            className="student-chips"
            aria-label="Difficulty"
          >
            {({index, checked, optionProps}) => {
              const d = DIFFICULTIES[index];
              return (
                <Chip
                  key={d.id}
                  {...optionProps}
                  selected={checked}
                  showCheck={false}
                >
                  {d.label}
                </Chip>
              );
            }}
          </RadioGroup>
          <p className="ui-small student-muted">
            Easy &gt;70%, Medium 50–70%, Hard &lt;50% on student first attempts (questions with 50+ attempts).
          </p>
        </div>

        <div className="student-section">
          <div className="student-count-row">
            <p className="ui-small">
              <strong>Subjects</strong> ({selectedSubjects.length} of {sortedSubjects.length})
            </p>
            <div className="student-actions-row">
              <Button
                variant="ghost"
                onClick={() => setSelectedSubjects(sortedSubjects.map((s) => s.subject))}
              >
                Select all
              </Button>
              <Button
                variant="ghost"
                onClick={clearAllSubjects}
              >
                Clear all
              </Button>
            </div>
          </div>
          <div className="student-chips" role="group" aria-label="Subjects, weakest first">
            {sortedSubjects.map((s) => (
              <Chip
                key={s.subject}
                selected={selectedSubjects.includes(s.subject)}
                showCheck={false}
                count={`(${fmt(s.total)})`}
                onClick={() => toggleSubject(s.subject)}
              >
                {s.subject}
              </Chip>
            ))}
          </div>
        </div>

        <div className="student-section rd-builder-topics">
          <div className="student-count-row">
            <p className="ui-small">
              <strong>Topics</strong>
              {selectedConcepts.length > 0 ? ` (${selectedConcepts.length} selected)` : ''}
            </p>
            {selectedConcepts.length > 0 ? (
              <Button variant="ghost" onClick={clearTopics}>
                Clear topics
              </Button>
            ) : null}
          </div>

          {selectedConcepts.length > 0 ? (
            <div className="student-chips" role="group" aria-label="Selected topics">
              {selectedConcepts.map((concept) => (
                <Chip
                  key={concept.id}
                  selected={true}
                  showCheck={false}
                  size="compact"
                  aria-label={`Remove ${concept.t}`}
                  onClick={() => removeConcept(concept.id)}
                >
                  {concept.t}
                  <span aria-hidden="true"> ×</span>
                </Chip>
              ))}
            </div>
          ) : null}

          <div className="rd-bank-search">
            <Search size={18} className="rd-bank-search__icon" aria-hidden="true" focusable="false" />
            <input
              type="search"
              className="rd-bank-search__input"
              aria-label="Search topics"
              placeholder={
                noSubjects
                  ? 'Pick a subject first to search topics'
                  : 'Search topics or aliases (e.g. AKI, kdigo, murphy sign)'
              }
              disabled={noSubjects}
              value={topicQuery}
              onFocus={ensureConceptIndex}
              onChange={(e) => {
                setTopicQuery(e.target.value);
                if (e.target.value.trim().length >= 1) ensureConceptIndex();
              }}
            />
            {topicQuery ? (
              <button
                type="button"
                className="rd-bank-search__clear"
                aria-label="Clear topic search"
                onClick={() => setTopicQuery('')}
              >
                ×
              </button>
            ) : null}
          </div>

          {atConceptCap ? (
            <p className="ui-small student-muted">
              Maximum {MAX_CUSTOM_RUN_CONCEPTS} topics selected. Remove a topic to add another.
            </p>
          ) : null}

          {!noSubjects && topicTerm.length >= 2 ? (
            <div className="rd-builder-topics__results" role="region" aria-label="Matching topics">
              {conceptIndexStatus === 'loading' ? (
                <p className="ui-small student-muted rd-builder-topics__status">Loading topics…</p>
              ) : conceptIndexStatus === 'error' ? (
                <div className="student-count-row rd-builder-topics__status" role="alert">
                  <p className="ui-small student-error">Could not load topic catalog.</p>
                  <Button variant="secondary" onClick={ensureConceptIndex}>
                    Retry
                  </Button>
                </div>
              ) : topicMatches.length > 0 ? (
                <ul className="rd-builder-topics__list">
                  {topicMatches.map((entry) => (
                    <li key={entry.id} className="rd-builder-topics__item">
                      <button
                        type="button"
                        className="rd-builder-topics__option ui-tactile"
                        disabled={atConceptCap}
                        onClick={() => addConcept(entry)}
                      >
                        <span className="rd-builder-topics__title">{entry.t}</span>
                        <span className="rd-builder-topics__sep" aria-hidden="true">·</span>
                        <span className="rd-builder-topics__subject">{entry.s}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="ui-small student-muted rd-builder-topics__status">
                  No topics match “{topicTerm}” in selected subjects.
                </p>
              )}
            </div>
          ) : null}
        </div>

        {countsError ? (
          <div className="student-count-row rd-bank-builder__error" role="alert">
            <p className="ui-small student-error">{countsError}</p>
            <Button
              variant="secondary"
              disabled={loadingCounts}
              onClick={() => setCountsRetry((n) => n + 1)}
            >
              Retry
            </Button>
          </div>
        ) : null}

        {startError ? (
          <div className="rd-builder-conflict" role="alert">
            <p className="ui-small student-error">{startError}</p>
            {activeMockConflict ? (
              !confirmDiscardConflict ? (
                <div className="rd-builder-conflict__actions">
                  <LinkButton href="/mock" variant="secondary">
                    Resume active mock
                  </LinkButton>
                  <Button
                    variant="danger-ghost"
                    disabled={discardingConflict}
                    onClick={() => setConfirmDiscardConflict(true)}
                  >
                    Discard session
                  </Button>
                </div>
              ) : (
                <div className="mp-confirm-box">
                  <p className="ui-small">
                    Discard your active or paused mock session? It won’t appear in Recent mocks or score trends.
                  </p>
                  <div className="student-actions-row">
                    <Button
                      variant="danger-ghost"
                      loading={discardingConflict}
                      onClick={async () => {
                        if (discardingConflict) return;
                        setDiscardingConflict(true);
                        try {
                          const res = await realActions.discardMockAction(null);
                          if (!res.ok) {
                            setStartError(res.message);
                            setConfirmDiscardConflict(false);
                            return;
                          }
                          setStartError(null);
                          setActiveMockConflict(false);
                          setConfirmDiscardConflict(false);
                        } catch {
                          setStartError('Could not discard active session. Check your connection and try again.');
                          setConfirmDiscardConflict(false);
                        } finally {
                          setDiscardingConflict(false);
                        }
                      }}
                    >
                      Yes, discard session
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={discardingConflict}
                      onClick={() => setConfirmDiscardConflict(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )
            ) : null}
          </div>
        ) : null}

        <Button
          size="lg"
          className="student-cta"
          loading={isPending}
          disabled={noSubjects || loadingCounts || noneMatch}
          onClick={startSet}
        >
          {startLabel}
        </Button>

        {reviewOrder ? (
          <p className="ui-small student-muted rd-builder-order-footer">
            Daily review order: {NEW_REVIEW_MIX_LABELS[reviewOrder.mix]} · {REVIEW_SORT_LABELS[reviewOrder.sort]} —{' '}
            <Link href="/settings#spaced-repetition" className="rd-link">
              Change in Settings
            </Link>
          </p>
        ) : null}
      </div>
  );

  if (embedded) return body;

  return (
    <details className="student-more rd-bank-builder__details">
      <summary>Build a custom set</summary>
      {body}
    </details>
  );
}
