'use client';

import {Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore} from 'react';
import type {ReactNode} from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {Button, LinkButton} from '../ui/Button';
import {Card} from '../ui/Card';
import {Chip} from '../ui/Chip';
import {SegmentedTabs} from '../ui/SegmentedTabs';
import {NumberField, SelectField, TextField} from '../ui/Field';
import {useAnnouncer} from '../ui/LiveRegion';
import type {
  AnkiBookmarkTagOption,
  AnkiExportItem,
  AnkiExportPool,
  AnkiPoolCounts,
  BankSubject,
  ConceptRow,
  LeechAction,
  Prefs,
  ReminderChannel,
  Subject,
  TextSizePref,
  ThemePref,
} from '../../lib/traps';
import {
  ANKI_COUNT_DEBOUNCE_MS,
  ANKI_EXPORT_POOL_META,
  MAX_ANKI_EXPORT_CARDS,
  buildAnkiCountCacheKey,
  buildAnkiExportQueryParams,
  capAnkiExportCount,
  defaultSelectedAnkiPools,
  filterPreviewAnkiItems,
  normalizeAnkiPoolCounts,
  parseAnkiExportError,
  type AnkiExportCountSummary,
} from '../../lib/anki-export';
import {
  examMeta,
  formatExamDateCountdown,
  isValidSittingDate,
  SITTING_DATE_RANGE_ERROR,
  type SittingMonthOption,
} from '../../lib/onboarding';
import {ExamDateField} from './ExamDateField';
import {
  readTextSizePref,
  readThemePref,
  subscribeReadingPrefs,
  writeTextSizePref,
  writeThemePref,
} from '../../lib/reading-prefs';
import {formatRestDaysSummary} from '../../lib/countdown-planner';
import {
  COMMON_TIMEZONES,
  canToggleStudyReminders,
  computeNextReminderEnabled,
  executePushDisconnect,
  getReminderRowSummary,
  isValidTimeZone,
} from '../../lib/reminder-schedule';
import {createSettingsSaveCoordinator, type SettingsSaveCoordinator} from '../../lib/settings-save';
import {useStudentActions} from './actions-context';
import {HOME_TOUR_KEY} from './home-tour-key';
import {clearRecallStorage} from './ProfileScope';
import {clearOfflineDailyPack} from '../../lib/offline-pack';
import {useShortcutsEnabled} from './shortcuts-pref';
import {MAKER_NAME} from '../../lib/brand';
import {Chevron} from './Chevron';

const GuestUpgradeForm = dynamic(
  () => import('./GuestUpgradeForm').then((mod) => mod.GuestUpgradeForm),
  {ssr: false},
);

const CONFIRM_WORD = 'DELETE';
const RETENTION_OPTIONS = [80, 85, 90, 95] as const;

function DownloadIcon() {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="rd-set-download-icon"
      aria-hidden="true"
    >
      <path d="M12 4v11" />
      <path d="M7 10l5 5 5-5" />
      <path d="M5 20h14" />
    </svg>
  );
}

function shortMarking(exam: Prefs['exam']): string {
  // examMeta(exam).marksLine is "+4 right / −1 wrong" or "+1 right / −⅓ wrong"
  return examMeta(exam).marksLine.replace(' right', '').replace(' wrong', '');
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

function arrayBufferToBase64(buffer: ArrayBuffer | null): string {
  if (!buffer) return '';
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

const fmtCount = (n: number) => n.toLocaleString('en-IN');

export function SettingsForm({
  initial,
  initialTargetSitting = null,
  dailyMinutes = 60,
  today,
  weeklySchedule = null,
  pausedCount = 0,
  resolvedReportsCount = 0,
  hasPushSubscription = false,
  vapidPublicKey = null,
  subjects = [],
  bankSubjects = [],
  concepts = [],
  conceptCount,
  ankiPools,
  bookmarkTags = [],
  untaggedSavedCount = 0,
  ankiPreviewItems,
  defaultAnkiOpen = false,
  preview = false,
  showOnboarding = false,
  guest = false,
  canUpgradeEmail = false,
  email = null,
  signOutSlot = null,
}: {
  initial: Prefs;
  initialTargetSitting?: string | null;
  dailyMinutes?: number;
  weeklySchedule?: readonly number[] | null;
  today?: string;
  /** @deprecated No longer used; Settings renders the shared exact ExamDateField. */
  sittingOptions?: readonly SittingMonthOption[];
  pausedCount?: number;
  resolvedReportsCount?: number;
  hasPushSubscription?: boolean;
  vapidPublicKey?: string | null;
  subjects?: readonly Subject[];
  bankSubjects?: readonly BankSubject[];
  concepts?: readonly ConceptRow[];
  conceptCount?: number;
  ankiPools?: Partial<AnkiPoolCounts> | null;
  bookmarkTags?: readonly AnkiBookmarkTagOption[];
  untaggedSavedCount?: number;
  ankiPreviewItems?: readonly AnkiExportItem[];
  defaultAnkiOpen?: boolean;
  preview?: boolean;
  showOnboarding?: boolean;
  guest?: boolean;
  canUpgradeEmail?: boolean;
  email?: string | null;
  signOutSlot?: ReactNode;
}) {
  const router = useRouter();
  const {actions: act} = useStudentActions();
  const effectiveConceptCount = conceptCount ?? concepts.length;
  const normalizedAnkiPools = useMemo(
    () => normalizeAnkiPoolCounts(ankiPools, effectiveConceptCount),
    [ankiPools, effectiveConceptCount],
  );
  const allNonEmptyAnkiPools = useMemo(
    () => defaultSelectedAnkiPools(normalizedAnkiPools),
    [normalizedAnkiPools],
  );
  const {announceAssertive, announcePolite} = useAnnouncer();
  const [exam, setExam] = useState<Prefs['exam']>(initial.exam);
  const [targetSitting, setTargetSitting] = useState<string>(initialTargetSitting ?? '');
  const [savedTargetSitting, setSavedTargetSitting] = useState<string>(initialTargetSitting ?? '');
  const [sittingError, setSittingError] = useState<string | null>(null);
  const [showMarks, setShowMarks] = useState(initial.showMarks);
  const theme = useSyncExternalStore(
    subscribeReadingPrefs,
    readThemePref,
    () => initial.theme ?? 'system',
  );
  const textSize = useSyncExternalStore(
    subscribeReadingPrefs,
    readTextSizePref,
    () => initial.textSize ?? 'm',
  );
  const [shortcutsEnabled, setShortcutsEnabled] = useShortcutsEnabled();
  const [reminder, setReminder] = useState(initial.reminder ?? '');
  const [reminderTz, setReminderTz] = useState(initial.reminderTz ?? 'Asia/Kolkata');
  const [reminderEnabled, setReminderEnabled] = useState(Boolean(initial.reminder && initial.reminderEnabled));
  const [reminderChannel, setReminderChannel] = useState<ReminderChannel>(
    initial.reminderChannel ?? (guest ? 'push' : 'email'),
  );
  const [dailyNewCap, setDailyNewCap] = useState<number | null>(initial.dailyNewCap ?? null);
  const [dailyReviewCap, setDailyReviewCap] = useState<number | null>(initial.dailyReviewCap ?? null);
  const [newCapInput, setNewCapInput] = useState<string>(
    initial.dailyNewCap !== null && initial.dailyNewCap !== undefined ? String(initial.dailyNewCap) : '',
  );
  const [reviewCapInput, setReviewCapInput] = useState<string>(
    initial.dailyReviewCap !== null && initial.dailyReviewCap !== undefined ? String(initial.dailyReviewCap) : '',
  );
  const [desiredRetention, setDesiredRetention] = useState<number>(initial.desiredRetention ?? 90);
  const [leechThreshold, setLeechThreshold] = useState<number>(initial.leechThreshold ?? 8);
  const [leechThresholdInput, setLeechThresholdInput] = useState<string>(String(initial.leechThreshold ?? 8));
  const [leechAction, setLeechAction] = useState<LeechAction>(initial.leechAction ?? 'suspend');
  const [newCapError, setNewCapError] = useState<string | null>(null);
  const [reviewCapError, setReviewCapError] = useState<string | null>(null);
  const [leechThresholdError, setLeechThresholdError] = useState<string | null>(null);
  const [pushSubscribed, setPushSubscribed] = useState(hasPushSubscription);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNotice, setPushNotice] = useState<{tone: 'ok' | 'error'; text: string} | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{tone: 'ok' | 'error'; text: string} | null>(null);

  const [timeOpen, setTimeOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [srOpen, setSrOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(Boolean(guest && canUpgradeEmail));
  const [aboutOpen, setAboutOpen] = useState(false);
  const accountSectionRef = useRef<HTMLElement | null>(null);
  const pendingFocusUpgradeRef = useRef(false);

  function focusAccountUpgrade() {
    pendingFocusUpgradeRef.current = false;
    const section = accountSectionRef.current;
    if (section && typeof section.scrollIntoView === 'function') {
      const reduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      section.scrollIntoView({behavior: reduced ? 'auto' : 'smooth', block: 'start'});
    }
    const target =
      document.getElementById('upgrade-email') ??
      document.getElementById('upgrade-token') ??
      section?.querySelector<HTMLElement>('input, button');
    target?.focus({preventScroll: true});
  }

  function jumpToAccountUpgrade() {
    pendingFocusUpgradeRef.current = true;
    if (!upgradeOpen) {
      setUpgradeOpen(true);
    } else {
      focusAccountUpgrade();
    }
  }

  useEffect(() => {
    if (upgradeOpen && pendingFocusUpgradeRef.current) {
      focusAccountUpgrade();
    }
  }, [upgradeOpen]);

  // QBank reset state
  const [bankSubjectRows, setBankSubjectRows] = useState<BankSubject[]>(() => [...bankSubjects]);
  useEffect(() => {
    setBankSubjectRows([...bankSubjects]);
  }, [bankSubjects]);
  const [resetScope, setResetScope] = useState<'all' | 'subjects'>(() =>
    bankSubjects.some((s) => s.answered > 0) ? 'subjects' : 'all',
  );
  const [selectedResetSubjects, setSelectedResetSubjects] = useState<string[]>(() => {
    const completed = bankSubjects.filter((s) => s.total > 0 && s.answered >= s.total).map((s) => s.subject);
    if (completed.length > 0) return completed;
    const started = bankSubjects.filter((s) => s.answered > 0).map((s) => s.subject);
    return started.length > 0 ? [started[0]] : [];
  });
  const [keepSchedules, setKeepSchedules] = useState(true);
  const [resettingQbank, setResettingQbank] = useState(false);
  const [resetNotice, setResetNotice] = useState<{tone: 'ok' | 'error'; text: string} | null>(null);

  // Anki export state
  const [ankiOpen, setAnkiOpen] = useState(defaultAnkiOpen);
  const [selectedAnkiPools, setSelectedAnkiPools] = useState<AnkiExportPool[]>(() =>
    defaultSelectedAnkiPools(normalizeAnkiPoolCounts(ankiPools, conceptCount ?? concepts.length)),
  );
  const [ankiSubject, setAnkiSubject] = useState<string>('all');
  const [ankiBookmarkTag, setAnkiBookmarkTag] = useState<string>('all');
  const [ankiSubdecks, setAnkiSubdecks] = useState<boolean>(true);
  const [ankiPreserveSchedule, setAnkiPreserveSchedule] = useState<boolean>(true);
  const [ankiLiveCount, setAnkiLiveCount] = useState<(AnkiExportCountSummary & {query: string}) | null>(null);
  const [ankiCountLoading, setAnkiCountLoading] = useState(false);
  const [ankiCountError, setAnkiCountError] = useState<string | null>(null);
  const [ankiCountRetrySeq, setAnkiCountRetrySeq] = useState(0);
  const [ankiExportNotice, setAnkiExportNotice] = useState<{
    tone: 'ok' | 'warn' | 'error';
    text: string;
    retryFormat?: 'apkg' | 'tsv';
  } | null>(null);
  const [ankiExporting, setAnkiExporting] = useState<'apkg' | 'tsv' | null>(null);

  const savedAnkiPoolSelected = selectedAnkiPools.includes('saved');
  const effectiveAnkiBookmarkTag = savedAnkiPoolSelected ? ankiBookmarkTag : 'all';

  const previewExportPoolItems = useMemo<AnkiExportItem[]>(() => {
    if (ankiPreviewItems && ankiPreviewItems.length > 0) {
      return [...ankiPreviewItems];
    }
    return concepts.map((c) => ({
      kind: 'concept' as const,
      conceptId: c.conceptId,
      title: c.title,
      subject: c.subject,
      timesLogged: c.timesLogged,
      sureCorrect: c.sureCorrect,
      clearedAt: c.clearedAt,
      sources: ['traps'],
      bookmarkTags: [],
    }));
  }, [ankiPreviewItems, concepts]);

  const filteredPreviewAnkiItems = useMemo(() => {
    if (!preview) return [];
    return filterPreviewAnkiItems(previewExportPoolItems, {
      sources: selectedAnkiPools,
      subject: ankiSubject,
      bookmarkTag: effectiveAnkiBookmarkTag,
    });
  }, [preview, previewExportPoolItems, selectedAnkiPools, ankiSubject, effectiveAnkiBookmarkTag]);

  const isDefaultAllNonEmptySelected = useMemo(() => {
    if (ankiSubject !== 'all' || effectiveAnkiBookmarkTag !== 'all') return false;
    if (selectedAnkiPools.length !== allNonEmptyAnkiPools.length) return false;
    const set = new Set(selectedAnkiPools);
    return allNonEmptyAnkiPools.every((p) => set.has(p));
  }, [ankiSubject, effectiveAnkiBookmarkTag, selectedAnkiPools, allNonEmptyAnkiPools]);

  const exactLocalAnkiCount = useMemo<AnkiExportCountSummary | null>(() => {
    if (preview) {
      if (ankiPreviewItems && ankiPreviewItems.length > 0) {
        return capAnkiExportCount(filteredPreviewAnkiItems.length);
      }
      if (isDefaultAllNonEmptySelected) return capAnkiExportCount(normalizedAnkiPools.totalUnique);
      return capAnkiExportCount(filteredPreviewAnkiItems.length);
    }
    if (selectedAnkiPools.length === 0) return capAnkiExportCount(0);
    if (isDefaultAllNonEmptySelected) return capAnkiExportCount(normalizedAnkiPools.totalUnique);
    if (ankiSubject === 'all' && effectiveAnkiBookmarkTag === 'all' && selectedAnkiPools.length === 1) {
      return capAnkiExportCount(normalizedAnkiPools[selectedAnkiPools[0]]);
    }
    return null;
  }, [
    preview,
    ankiPreviewItems,
    filteredPreviewAnkiItems.length,
    isDefaultAllNonEmptySelected,
    normalizedAnkiPools,
    selectedAnkiPools,
    ankiSubject,
    effectiveAnkiBookmarkTag,
  ]);

  const ankiQueryString = useMemo(
    () =>
      buildAnkiExportQueryParams({
        sources: selectedAnkiPools,
        subject: ankiSubject,
        bookmarkTag: effectiveAnkiBookmarkTag,
      }),
    [selectedAnkiPools, ankiSubject, effectiveAnkiBookmarkTag],
  );

  const ankiCountCacheKey = useMemo(
    () =>
      buildAnkiCountCacheKey({
        sources: selectedAnkiPools,
        subject: ankiSubject,
        bookmarkTag: effectiveAnkiBookmarkTag,
      }),
    [selectedAnkiPools, ankiSubject, effectiveAnkiBookmarkTag],
  );
  const ankiCountCacheRef = useRef<Map<string, AnkiExportCountSummary>>(new Map());

  useEffect(() => {
    if (!ankiOpen) {
      ankiCountCacheRef.current.clear();
    }
    if (preview || !ankiOpen || exactLocalAnkiCount !== null) {
      setAnkiLiveCount(null);
      setAnkiCountLoading(false);
      setAnkiCountError(null);
      return;
    }
    const applyCount = (summary: AnkiExportCountSummary) => {
      const {count, totalMatching, capped} = summary;
      setAnkiLiveCount({query: ankiQueryString, count, totalMatching, capped});
      setAnkiCountError(null);
      if (capped) {
        announcePolite(`Exports first ${fmtCount(count)} of ${fmtCount(totalMatching)} matching cards.`);
      } else {
        announcePolite(`${fmtCount(count)} unique ${count === 1 ? 'card' : 'cards'} selected.`);
      }
    };
    const cached = ankiCountCacheRef.current.get(ankiCountCacheKey);
    if (cached !== undefined) {
      applyCount(cached);
      setAnkiCountLoading(false);
      return;
    }
    const controller = new AbortController();
    setAnkiLiveCount(null);
    setAnkiCountError(null);
    setAnkiCountLoading(true);
    announcePolite('Updating card count...');
    const timerId = window.setTimeout(() => {
      fetch(`/settings/export/anki?format=count&${ankiCountCacheKey}`, {
        cache: 'no-store',
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok) {
            throw new Error(`Count lookup failed (${res.status})`);
          }
          return (await res.json()) as {count?: number; totalMatching?: number};
        })
        .then((data) => {
          if (controller.signal.aborted) return;
          const total = data?.totalMatching ?? data?.count;
          if (typeof total !== 'number' || !Number.isFinite(total)) {
            throw new Error('Count lookup returned no count');
          }
          const summary = capAnkiExportCount(total);
          ankiCountCacheRef.current.set(ankiCountCacheKey, summary);
          applyCount(summary);
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setAnkiCountError('Could not update card count.');
          announceAssertive('Could not update card count.');
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setAnkiCountLoading(false);
          }
        });
    }, ANKI_COUNT_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timerId);
      controller.abort();
    };
  }, [preview, ankiOpen, exactLocalAnkiCount, ankiCountCacheKey, ankiQueryString, ankiCountRetrySeq, announcePolite, announceAssertive]);

  const activeAnkiLiveCount =
    ankiLiveCount && ankiLiveCount.query === ankiQueryString ? ankiLiveCount : null;
  const ankiCountPending =
    !preview && ankiOpen && exactLocalAnkiCount === null && activeAnkiLiveCount === null && ankiCountError === null;
  const ankiCountUpdating = ankiCountLoading || ankiCountPending;

  const ankiSelectedSummary = useMemo<AnkiExportCountSummary | null>(() => {
    if (exactLocalAnkiCount !== null) return exactLocalAnkiCount;
    if (activeAnkiLiveCount !== null) {
      return {
        count: activeAnkiLiveCount.count,
        totalMatching: activeAnkiLiveCount.totalMatching,
        capped: activeAnkiLiveCount.capped,
      };
    }
    return null;
  }, [exactLocalAnkiCount, activeAnkiLiveCount]);

  const ankiSelectedCount = ankiSelectedSummary?.count ?? 0;
  const ankiExportDisabled =
    ankiExporting !== null ||
    ankiCountUpdating ||
    Boolean(ankiCountError) ||
    ankiSelectedSummary === null ||
    ankiSelectedCount === 0;

  const ankiSubjectOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of bankSubjectRows) {
      if (s.subject) set.add(s.subject);
    }
    for (const s of subjects) {
      if (s) set.add(s);
    }
    if (preview) {
      for (const item of previewExportPoolItems) {
        if (item.subject) set.add(item.subject);
      }
    }
    return Array.from(set);
  }, [bankSubjectRows, subjects, preview, previewExportPoolItems]);

  function toggleAnkiPool(pool: AnkiExportPool) {
    setAnkiExportNotice(null);
    setSelectedAnkiPools((prev) =>
      prev.includes(pool) ? prev.filter((p) => p !== pool) : [...prev, pool],
    );
  }

  const [replaying, setReplaying] = useState(false);
  const [tipsResetNotice, setTipsResetNotice] = useState<{tone: 'ok' | 'error'; text: string} | null>(null);
  const [confirm, setConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const saveSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const coordinatorRef = useRef<SettingsSaveCoordinator<PrefsSnapshot> | null>(null);
  const actRef = useRef(act);
  actRef.current = act;
  const restorePrefsRef = useRef<(prev: PrefsSnapshot) => void>(() => {});
  const announcePoliteRef = useRef(announcePolite);
  announcePoliteRef.current = announcePolite;
  const announceAssertiveRef = useRef(announceAssertive);
  announceAssertiveRef.current = announceAssertive;

  // True while Settings itself writes the theme or text size, so the listener below can tell
  // its own changes from ones made elsewhere (another tab, the reading menu).
  const ownReadingWriteRef = useRef(false);

  const examDateSummary = targetSitting
    ? `${formatExamDateCountdown(targetSitting, today)} · Synced with Home and Mark sheet`
    : 'Not set · Synced with Home and Mark sheet';

  type PrefsSnapshot = {
    exam: Prefs['exam'];
    showMarks: boolean;
    reminder: string;
    reminderTz: string;
    reminderEnabled: boolean;
    reminderChannel: ReminderChannel;
    theme: ThemePref;
    textSize: TextSizePref;
    dailyNewCap: number | null;
    dailyReviewCap: number | null;
    desiredRetention: number;
    leechThreshold: number;
    leechAction: LeechAction;
  };

  function getCoordinator(): SettingsSaveCoordinator<PrefsSnapshot> {
    if (!coordinatorRef.current) {
      coordinatorRef.current = createSettingsSaveCoordinator<PrefsSnapshot>({
        initialConfirmed: {
          exam: initial.exam,
          showMarks: initial.showMarks,
          reminder: initial.reminder ?? '',
          reminderTz: initial.reminderTz ?? 'Asia/Kolkata',
          reminderEnabled: Boolean(initial.reminder && initial.reminderEnabled),
          reminderChannel: initial.reminderChannel ?? (guest ? 'push' : 'email'),
          theme: initial.theme ?? 'system',
          textSize: initial.textSize ?? 'm',
          dailyNewCap: initial.dailyNewCap ?? null,
          dailyReviewCap: initial.dailyReviewCap ?? null,
          desiredRetention: initial.desiredRetention ?? 90,
          leechThreshold: initial.leechThreshold ?? 8,
          leechAction: initial.leechAction ?? 'suspend',
        },
        save: (next) =>
          actRef.current.setPrefsAction({
            exam: next.exam,
            showMarks: next.showMarks,
            reminder: next.reminder === '' ? null : next.reminder,
            reminderTz: next.reminderTz,
            reminderEnabled: next.reminder === '' ? false : next.reminderEnabled,
            reminderChannel: next.reminderChannel,
            theme: readThemePref(),
            textSize: readTextSizePref(),
            dailyNewCap: next.dailyNewCap,
            dailyReviewCap: next.dailyReviewCap,
            desiredRetention: next.desiredRetention,
            leechThreshold: next.leechThreshold,
            leechAction: next.leechAction,
          }),
        onStart: () => {
          if (!mountedRef.current) return;
          setSaving(true);
          setStatus(null);
        },
        onSuccess: () => {
          if (!mountedRef.current) return;
          setStatus({tone: 'ok', text: 'Saved.'});
          announcePoliteRef.current('Saved.');
        },
        onFailure: ({confirmed, message}) => {
          if (!mountedRef.current) return;
          restorePrefsRef.current(confirmed);
          setStatus({tone: 'error', text: message});
          announceAssertiveRef.current(message);
        },
        onSettled: () => {
          if (!mountedRef.current) return;
          setSaving(false);
        },
      });
    }
    return coordinatorRef.current;
  }

  function flushPendingNumericSave() {
    void coordinatorRef.current?.flushPending();
  }

  useEffect(() => {
    mountedRef.current = true;
    const onPageHide = () => {
      void coordinatorRef.current?.flushPending();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void coordinatorRef.current?.flushPending();
      }
    };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      mountedRef.current = false;
      void coordinatorRef.current?.flushPending();
    };
  }, []);

  // Theme and text size live on the device. A change made elsewhere is the value to keep if a later save fails.
  useEffect(() => {
    const sync = () => {
      if (ownReadingWriteRef.current) return;
      getCoordinator().patchConfirmed({theme: readThemePref(), textSize: readTextSizePref()});
    };
    sync();
    return subscribeReadingPrefs(sync);
  }, []);

  function writeReadingPref(write: () => void) {
    ownReadingWriteRef.current = true;
    try {
      write();
    } finally {
      ownReadingWriteRef.current = false;
    }
  }

  function currentPrefs(): PrefsSnapshot {
    return {
      exam,
      showMarks,
      reminder,
      reminderTz,
      reminderEnabled,
      reminderChannel,
      dailyNewCap,
      dailyReviewCap,
      desiredRetention,
      leechThreshold,
      leechAction,
      theme: readThemePref(),
      textSize: readTextSizePref(),
    };
  }

  function restorePrefs(prev: PrefsSnapshot) {
    setExam(prev.exam);
    setShowMarks(prev.showMarks);
    setReminder(prev.reminder);
    setReminderTz(prev.reminderTz);
    setReminderEnabled(prev.reminderEnabled);
    setReminderChannel(prev.reminderChannel);
    if (readThemePref() !== prev.theme) writeReadingPref(() => writeThemePref(prev.theme));
    if (readTextSizePref() !== prev.textSize) writeReadingPref(() => writeTextSizePref(prev.textSize));
    setDailyNewCap(prev.dailyNewCap);
    setDailyReviewCap(prev.dailyReviewCap);
    setNewCapInput(prev.dailyNewCap === null ? '' : String(prev.dailyNewCap));
    setReviewCapInput(prev.dailyReviewCap === null ? '' : String(prev.dailyReviewCap));
    setDesiredRetention(prev.desiredRetention);
    setLeechThreshold(prev.leechThreshold);
    setLeechThresholdInput(String(prev.leechThreshold));
    setLeechAction(prev.leechAction);
    setNewCapError(null);
    setReviewCapError(null);
    setLeechThresholdError(null);
  }
  restorePrefsRef.current = restorePrefs;

  const restDaysSummary = useMemo(
    () => formatRestDaysSummary(weeklySchedule),
    [weeklySchedule],
  );

  const tzOptions = COMMON_TIMEZONES.includes(reminderTz)
    ? COMMON_TIMEZONES
    : [reminderTz, ...COMMON_TIMEZONES];

  async function savePrefs(next: PrefsSnapshot, _prev?: PrefsSnapshot): Promise<boolean> {
    return getCoordinator().saveImmediate(next);
  }

  function handleExam(nextExam: Prefs['exam']) {
    if (nextExam === exam) return;
    const prev = currentPrefs();
    setExam(nextExam);
    void savePrefs({...prev, exam: nextExam}, prev).then((ok) => {
      if (!ok || preview || typeof window === 'undefined') return;
      let scope = 'default';
      try {
        scope = window.localStorage.getItem('recall.profile') || 'default';
      } catch {
        scope = 'default';
      }
      void clearOfflineDailyPack({scopeKey: scope});
    });
  }

  async function handleTargetSitting(nextSitting: string) {
    setTargetSitting(nextSitting);
    if (nextSitting !== '' && !isValidSittingDate(nextSitting, today)) {
      setSittingError(SITTING_DATE_RANGE_ERROR);
      announceAssertive(SITTING_DATE_RANGE_ERROR);
      return;
    }
    setSittingError(null);
    if (nextSitting === savedTargetSitting) return;
    const prevSitting = savedTargetSitting;
    const seq = ++saveSeqRef.current;
    setSaving(true);
    setStatus(null);
    try {
      const r = await act.savePlannerAction({
        examDate: nextSitting === '' ? null : nextSitting,
        dailyMinutes,
      });
      if (seq !== saveSeqRef.current) return;
      if (r.ok) {
        setSavedTargetSitting(nextSitting);
        setStatus({tone: 'ok', text: 'Saved.'});
        announcePolite('Saved.');
        return;
      }
      setTargetSitting(prevSitting);
      setStatus({tone: 'error', text: r.message});
      announceAssertive(r.message);
    } catch {
      if (seq !== saveSeqRef.current) return;
      const msg = 'Could not save exam date. Check your connection and try again.';
      setTargetSitting(prevSitting);
      setStatus({tone: 'error', text: msg});
      announceAssertive(msg);
    } finally {
      if (seq === saveSeqRef.current) setSaving(false);
    }
  }

  function handleTheme(nextTheme: ThemePref) {
    if (nextTheme === theme) return;
    const prev = currentPrefs();
    writeReadingPref(() => writeThemePref(nextTheme));
    void savePrefs({...prev, theme: nextTheme}, prev);
  }

  function handleTextSize(nextSize: TextSizePref) {
    if (nextSize === textSize) return;
    const prev = currentPrefs();
    writeReadingPref(() => writeTextSizePref(nextSize));
    void savePrefs({...prev, textSize: nextSize}, prev);
  }

  function handleShowMarks() {
    const prev = currentPrefs();
    const nextShow = !showMarks;
    setShowMarks(nextShow);
    void savePrefs({...prev, showMarks: nextShow}, prev);
  }

  function handleReminder(nextReminder: string) {
    const prev = currentPrefs();
    const nextEnabled = computeNextReminderEnabled({
      prevReminder: reminder,
      nextReminder,
      reminderEnabled,
      guest,
      pushSubscribed,
    });
    let nextTz = reminderTz;
    if (nextReminder && reminder === '' && typeof Intl !== 'undefined') {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected && isValidTimeZone(detected)) {
        nextTz = detected;
        setReminderTz(detected);
      }
    }
    setReminder(nextReminder);
    setReminderEnabled(nextEnabled);
    void savePrefs(
      {...prev, reminder: nextReminder, reminderTz: nextTz, reminderEnabled: nextEnabled},
      prev,
    );
  }

  function handleReminderTz(nextTz: string) {
    const prev = currentPrefs();
    setReminderTz(nextTz);
    void savePrefs({...prev, reminderTz: nextTz}, prev);
  }

  function handleReminderEnabled() {
    if (!reminder) return;
    const prev = currentPrefs();
    const nextEnabled = !reminderEnabled;
    setReminderEnabled(nextEnabled);
    void savePrefs({...prev, reminderEnabled: nextEnabled}, prev);
  }

  function handleReminderChannel(nextChannel: ReminderChannel) {
    if (nextChannel === reminderChannel) return;
    const prev = currentPrefs();
    setReminderChannel(nextChannel);
    void savePrefs({...prev, reminderChannel: nextChannel}, prev);
  }

  function reportPushNotice(tone: 'ok' | 'error', text: string) {
    setPushNotice({tone, text});
    if (tone === 'error') {
      announceAssertive(text);
    } else {
      announcePolite(text);
    }
  }

  function scheduleNumericSave(next: PrefsSnapshot) {
    getCoordinator().scheduleDebounced(next);
  }

  function handleNewCapChange(raw: string) {
    setNewCapInput(raw);
    const coordinator = getCoordinator();
    const trimmed = raw.trim();
    if (trimmed === '') {
      setNewCapError(null);
      if (dailyNewCap === null && coordinator.getConfirmed().dailyNewCap === null && !coordinator.hasPending()) return;
      setDailyNewCap(null);
      scheduleNumericSave({...currentPrefs(), dailyNewCap: null});
      return;
    }
    if (!/^\d+$/.test(trimmed)) {
      coordinator.cancelPending();
      setNewCapError('New questions per day must be a whole number between 0 and 200.');
      return;
    }
    const parsed = Number(trimmed);
    if (parsed < 0 || parsed > 200) {
      coordinator.cancelPending();
      setNewCapError('New questions per day must be between 0 and 200.');
      return;
    }
    setNewCapError(null);
    if (parsed === dailyNewCap && parsed === coordinator.getConfirmed().dailyNewCap && !coordinator.hasPending()) return;
    setDailyNewCap(parsed);
    scheduleNumericSave({...currentPrefs(), dailyNewCap: parsed});
  }

  function handleReviewCapChange(raw: string) {
    setReviewCapInput(raw);
    const coordinator = getCoordinator();
    const trimmed = raw.trim();
    if (trimmed === '') {
      setReviewCapError(null);
      if (dailyReviewCap === null && coordinator.getConfirmed().dailyReviewCap === null && !coordinator.hasPending()) return;
      setDailyReviewCap(null);
      scheduleNumericSave({...currentPrefs(), dailyReviewCap: null});
      return;
    }
    if (!/^\d+$/.test(trimmed)) {
      coordinator.cancelPending();
      setReviewCapError('Maximum reviews per day must be a whole number between 1 and 500.');
      return;
    }
    const parsed = Number(trimmed);
    if (parsed < 1 || parsed > 500) {
      coordinator.cancelPending();
      setReviewCapError('Maximum reviews per day must be between 1 and 500.');
      return;
    }
    setReviewCapError(null);
    if (parsed === dailyReviewCap && parsed === coordinator.getConfirmed().dailyReviewCap && !coordinator.hasPending()) return;
    setDailyReviewCap(parsed);
    scheduleNumericSave({...currentPrefs(), dailyReviewCap: parsed});
  }

  function handleDesiredRetention(nextStr: string) {
    const parsed = Number(nextStr);
    if (!Number.isInteger(parsed) || parsed < 75 || parsed > 95 || parsed === desiredRetention) return;
    setDesiredRetention(parsed);
    void savePrefs({...currentPrefs(), desiredRetention: parsed});
  }

  function handleLeechThresholdChange(raw: string) {
    setLeechThresholdInput(raw);
    const coordinator = getCoordinator();
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) {
      coordinator.cancelPending();
      setLeechThresholdError('Leech threshold must be between 2 and 20 lapses.');
      return;
    }
    const parsed = Number(trimmed);
    if (parsed < 2 || parsed > 20) {
      coordinator.cancelPending();
      setLeechThresholdError('Leech threshold must be between 2 and 20 lapses.');
      return;
    }
    setLeechThresholdError(null);
    if (parsed === leechThreshold && parsed === coordinator.getConfirmed().leechThreshold && !coordinator.hasPending()) return;
    setLeechThreshold(parsed);
    scheduleNumericSave({...currentPrefs(), leechThreshold: parsed});
  }

  function handleLeechAction(nextAction: LeechAction) {
    if (nextAction === leechAction) return;
    setLeechAction(nextAction);
    void savePrefs({...currentPrefs(), leechAction: nextAction});
  }

  const srSummary = `${
    dailyNewCap === null && dailyReviewCap === null
      ? 'Auto caps'
      : `${dailyNewCap ?? 'Auto'} new / ${dailyReviewCap ?? 'Auto'} rev`
  } · ${desiredRetention}%`;


  async function enableBrowserPush() {
    if (pushBusy) return;
    setPushBusy(true);
    setPushNotice(null);
    if (preview) {
      const prev = currentPrefs();
      const nextEnabled = Boolean(reminder);
      setPushSubscribed(true);
      setReminderChannel('push');
      setReminderEnabled(nextEnabled);
      const prefsSaved = await savePrefs(
        {...prev, reminderEnabled: nextEnabled, reminderChannel: 'push'},
        prev,
      );
      setPushBusy(false);
      if (prefsSaved) {
        reportPushNotice('ok', 'Browser push reminders enabled on this device.');
      } else {
        setPushSubscribed(false);
        reportPushNotice('error', 'Browser push connected, but reminder preferences could not be saved.');
      }
      return;
    }
    if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
      setPushBusy(false);
      reportPushNotice('error', 'This browser does not support push notifications.');
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setPushBusy(false);
        reportPushNotice('error', 'Notification permission was not granted.');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      const sub =
        existing ??
        (vapidPublicKey
          ? await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
            })
          : null);
      if (!sub) {
        setPushBusy(false);
        reportPushNotice('error', 'Browser push is not configured on this server yet.');
        return;
      }
      const p256dh = arrayBufferToBase64(sub.getKey('p256dh'));
      const auth = arrayBufferToBase64(sub.getKey('auth'));
      const saved = await act.savePushSubscriptionAction({
        endpoint: sub.endpoint,
        p256dh,
        auth,
      });
      if (!saved.ok) {
        setPushBusy(false);
        reportPushNotice('error', saved.message);
        return;
      }
      const prev = currentPrefs();
      setPushSubscribed(true);
      setReminderChannel('push');
      const nextEnabled = Boolean(reminder);
      setReminderEnabled(nextEnabled);
      const prefsSaved = await savePrefs(
        {...prev, reminderEnabled: nextEnabled, reminderChannel: 'push'},
        prev,
      );
      if (prefsSaved) {
        reportPushNotice('ok', 'Browser push reminders enabled on this device.');
      } else {
        reportPushNotice('error', 'Browser push connected, but reminder preferences could not be saved.');
      }
    } catch {
      reportPushNotice('error', 'Could not enable browser push notifications.');
    } finally {
      setPushBusy(false);
    }
  }

  async function disconnectBrowserPush() {
    if (pushBusy) return;
    setPushBusy(true);
    setPushNotice(null);
    const prevPrefs = currentPrefs();
    const prevPushSubscribed = pushSubscribed;
    try {
      await executePushDisconnect({
        preview,
        prevPrefs,
        prevPushSubscribed,
        guest,
        getBrowserSubscription: async () => {
          if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
          const reg = await navigator.serviceWorker.ready;
          return reg.pushManager.getSubscription();
        },
        deletePushSubscription: (endpoint) => act.deletePushSubscriptionAction(endpoint),
        savePrefs,
        applyState: ({pushSubscribed: nextSubscribed, reminderEnabled: nextEnabled}) => {
          setPushSubscribed(nextSubscribed);
          setReminderEnabled(nextEnabled);
        },
        restoreState: ({pushSubscribed: restoredSubscribed, prefs: restoredPrefs}) => {
          setPushSubscribed(restoredSubscribed);
          restorePrefs(restoredPrefs);
        },
        onSuccess: (msg) => {
          reportPushNotice('ok', msg);
        },
        onError: (msg) => {
          reportPushNotice('error', msg);
        },
      });
    } finally {
      setPushBusy(false);
    }
  }

  async function showTipsAgain() {
    if (replaying) return;
    setReplaying(true);
    setTipsResetNotice(null);
    try {
      if (preview) {
        const msg = 'Tips will show again on each page’s next visit.';
        setTipsResetNotice({tone: 'ok', text: msg});
        announcePolite(msg);
        return;
      }
      const r = await act.replayOnboardingAction();
      if (r.ok) {
        try {
          window.localStorage.removeItem(HOME_TOUR_KEY);
        } catch {
          // Storage may be unavailable.
        }
        const msg = 'Tips will show again on each page’s next visit.';
        setTipsResetNotice({tone: 'ok', text: msg});
        announcePolite(msg);
      } else {
        setTipsResetNotice({tone: 'error', text: r.message});
        announceAssertive(r.message);
      }
    } catch {
      const msg = 'Could not reset tips. Check your connection and try again.';
      setTipsResetNotice({tone: 'error', text: msg});
      announceAssertive(msg);
    } finally {
      setReplaying(false);
    }
  }

  async function deleteAll() {
    if (deleting || confirm !== CONFIRM_WORD) return;
    setDeleting(true);
    setStatus(null);
    const r = await act.deleteMyDataAction(CONFIRM_WORD);
    setDeleting(false);
    if (!r.ok) {
      setStatus({tone: 'error', text: r.message});
      announceAssertive(r.message);
      return;
    }
    clearRecallStorage();
    announcePolite('Your study data was deleted.');
    setDeleted(true);
  }

  function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function exportedCardCount(response: Response, fallback: number): number {
    const raw = response.headers.get('x-recall-card-count');
    if (raw === null) return fallback;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
  }

  async function handleExportApkg() {
    if (ankiExporting || ankiCountUpdating || ankiCountError) return;
    if (ankiSelectedCount === 0) {
      const msg =
        normalizedAnkiPools.totalUnique === 0
          ? 'Practice QBank questions, save bookmarks, add notes, or log a trap before exporting to Anki.'
          : 'Select at least one non-empty pool before exporting to Anki.';
      setAnkiExportNotice({tone: 'error', text: msg});
      announcePolite(msg);
      return;
    }
    setAnkiExportNotice(null);
    setAnkiExporting('apkg');
    try {
      const apkgParams = new URLSearchParams(ankiQueryString);
      apkgParams.set('subdecks', ankiSubdecks ? '1' : '0');
      apkgParams.set('preserveSchedule', ankiPreserveSchedule ? '1' : '0');
      const response = preview
        ? await fetch('/api/anki/export', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
              items: filteredPreviewAnkiItems.slice(0, MAX_ANKI_EXPORT_CARDS),
              concepts: filteredPreviewAnkiItems.slice(0, MAX_ANKI_EXPORT_CARDS),
              deckName: 'Recall Traps',
              subdecks: ankiSubdecks,
              preserveSchedule: ankiPreserveSchedule,
            }),
          })
        : await fetch(`/settings/export/anki?${apkgParams.toString()}`, {cache: 'no-store'});
      if (!response.ok) {
        const parsed = await parseAnkiExportError(
          response,
          'Could not generate the .apkg deck. Try downloading the .tsv option instead.',
        );
        if (response.status === 503 || parsed.code === 'QUEUE_FULL') {
          const text = parsed.recovery
            ? parsed.retryAfterSeconds && !/\b\d+\s*(?:s|sec|second)/i.test(parsed.recovery)
              ? `${parsed.recovery} Try again in ${parsed.retryAfterSeconds} seconds, or download .tsv immediately.`
              : `${parsed.recovery} Or download .tsv immediately.`
            : `Deck builder is busy right now. Wait ${parsed.retryAfterSeconds ?? 5} seconds and retry .apkg, or download .tsv immediately.`;
          setAnkiExportNotice({tone: 'warn', text, retryFormat: 'apkg'});
          announceAssertive(text);
          return;
        }
        if (response.status === 422 && parsed.code === 'EMPTY_EXPORT') {
          if (!preview && exactLocalAnkiCount === null) {
            setAnkiLiveCount({query: ankiQueryString, count: 0, totalMatching: 0, capped: false});
          }
          setAnkiExportNotice({tone: 'error', text: parsed.error});
          announceAssertive(parsed.error);
          return;
        }
        const text = parsed.recovery ? `${parsed.error} ${parsed.recovery}` : parsed.error;
        setAnkiExportNotice({tone: 'error', text});
        announceAssertive(text);
        return;
      }
      const blob = await response.blob();
      downloadBlob(blob, 'recall-traps.apkg');
      const count = exportedCardCount(response, ankiSelectedCount);
      const msg = `Downloaded recall-traps.apkg (${count} ${count === 1 ? 'card' : 'cards'}).`;
      setAnkiExportNotice({tone: 'ok', text: msg});
      announcePolite(msg);
    } catch {
      const msg = 'Could not generate the .apkg deck. Try downloading the .tsv option instead.';
      setAnkiExportNotice({tone: 'error', text: msg});
      announceAssertive(msg);
    } finally {
      setAnkiExporting(null);
    }
  }

  async function handleExportTsv() {
    if (ankiExporting || ankiCountUpdating || ankiCountError) return;
    if (ankiSelectedCount === 0) {
      const msg =
        normalizedAnkiPools.totalUnique === 0
          ? 'Practice QBank questions, save bookmarks, add notes, or log a trap before exporting to Anki.'
          : 'Select at least one non-empty pool before exporting to Anki.';
      setAnkiExportNotice({tone: 'error', text: msg});
      announcePolite(msg);
      return;
    }
    if (preview) {
      const {buildAnkiTsv} = await import('../../lib/calibration');
      const previewItems = filteredPreviewAnkiItems.slice(0, MAX_ANKI_EXPORT_CARDS);
      const tsv = buildAnkiTsv(previewItems);
      downloadBlob(new Blob([tsv], {type: 'text/tab-separated-values;charset=utf-8'}), 'recall-traps-anki.tsv');
      const count = previewItems.length;
      const msg = `Downloaded recall-traps-anki.tsv (${count} ${count === 1 ? 'card' : 'cards'}).`;
      setAnkiExportNotice({tone: 'ok', text: msg});
      announcePolite(msg);
      return;
    }
    setAnkiExportNotice(null);
    setAnkiExporting('tsv');
    try {
      const response = await fetch(`/settings/export/anki?format=tsv&${ankiQueryString}`, {cache: 'no-store'});
      if (!response.ok) {
        const parsed = await parseAnkiExportError(
          response,
          'Could not generate the .tsv export. Please try again.',
        );
        if (response.status === 422 && parsed.code === 'EMPTY_EXPORT') {
          if (exactLocalAnkiCount === null) {
            setAnkiLiveCount({query: ankiQueryString, count: 0, totalMatching: 0, capped: false});
          }
          setAnkiExportNotice({tone: 'error', text: parsed.error});
          announceAssertive(parsed.error);
          return;
        }
        const text = parsed.recovery ? `${parsed.error} ${parsed.recovery}` : parsed.error;
        setAnkiExportNotice({tone: 'error', text});
        announceAssertive(text);
        return;
      }
      const blob = await response.blob();
      downloadBlob(blob, 'recall-traps-anki.tsv');
      const count = exportedCardCount(response, ankiSelectedCount);
      const msg = `Downloaded recall-traps-anki.tsv (${count} ${count === 1 ? 'card' : 'cards'}).`;
      setAnkiExportNotice({tone: 'ok', text: msg});
      announcePolite(msg);
    } catch {
      const msg = 'Could not generate the .tsv export. Please try again.';
      setAnkiExportNotice({tone: 'error', text: msg});
      announceAssertive(msg);
    } finally {
      setAnkiExporting(null);
    }
  }

  const totalBankQuestions = bankSubjectRows.reduce((sum, s) => sum + s.total, 0);
  const resetSubjectOptions: BankSubject[] =
    bankSubjectRows.length > 0
      ? bankSubjectRows
      : subjects.map((subject) => ({subject, total: 0, answered: 0, correct: 0, wrong: 0, concepts: 0}));

  function toggleResetSubject(subject: string) {
    setResetNotice(null);
    setSelectedResetSubjects((prev) =>
      prev.includes(subject) ? prev.filter((s) => s !== subject) : [...prev, subject],
    );
  }

  async function submitQbankReset() {
    if (resettingQbank) return;
    if (resetScope === 'subjects' && selectedResetSubjects.length === 0) return;
    setResettingQbank(true);
    setResetNotice(null);
    try {
      const targetSubjects = resetScope === 'all' ? null : selectedResetSubjects;
      const r = await act.resetQbankProgressAction({
        subjects: targetSubjects,
        keepSchedules,
      });
      if (r.ok) {
        const resetSet = targetSubjects ? new Set(targetSubjects) : null;
        setBankSubjectRows((prev) =>
          prev.map((row) =>
            !resetSet || resetSet.has(row.subject)
              ? {...row, answered: 0, correct: 0, wrong: 0}
              : row,
          ),
        );
        const msg =
          resetScope === 'all'
            ? 'Full QBank progress reset. All questions are back in your unseen pool.'
            : selectedResetSubjects.length === 1
              ? `${selectedResetSubjects[0]} reset. Questions are back in your unseen pool.`
              : `${selectedResetSubjects.length} subjects reset. Questions are back in your unseen pool.`;
        setResetNotice({tone: 'ok', text: msg});
        announcePolite(msg);
        if (!preview) router.refresh();
      } else {
        setResetNotice({tone: 'error', text: r.message});
        announceAssertive(r.message);
      }
    } catch {
      const msg = 'Could not reset QBank progress. Check your connection and try again.';
      setResetNotice({tone: 'error', text: msg});
      announceAssertive(msg);
    } finally {
      setResettingQbank(false);
    }
  }

  const resetActionLabel =
    resetScope === 'all'
      ? totalBankQuestions > 0
        ? `Reset full QBank (${fmtCount(totalBankQuestions)} questions)`
        : 'Reset full QBank'
      : selectedResetSubjects.length === 0
        ? 'Select at least one subject'
        : selectedResetSubjects.length === 1
          ? 'Reset 1 selected subject'
          : `Reset ${selectedResetSubjects.length} selected subjects`;

  if (deleted) {
    return (
      <section className="student-section rd-set-deleted" aria-labelledby="deleted-heading">
        <h2 id="deleted-heading" className="ui-heading">Your study data was deleted.</h2>
        <p className="ui-small student-muted">
          Removed: your answers, review schedule, baseline and recheck results, logged tests and mistakes, concept
          progress, question reports and settings. Browser drafts on this device were cleared too.
        </p>
        <LinkButton href="/" variant="secondary" size="lg" className="student-cta">
          Back to home
        </LinkButton>
      </section>
    );
  }

  return (
    <div className="rd-set-wrap">
      {saving || status ? (
        <p
          className={`rd-set-status ${!saving && status?.tone === 'error' ? 'student-error' : 'rd-set-meta'}`}
        >
          {saving ? 'Saving…' : status?.text}
        </p>
      ) : null}

      {/* STUDY */}
      <section aria-labelledby="prefs-heading">
        <h2 id="prefs-heading" className="rd-set-group-label">STUDY</h2>
        <Card padding="none" className="rd-set-card">
          <div className="rd-set-row rd-set-row--static rd-set-row--stack-mobile">
            <div className="rd-set-row__main">
              <p className="rd-set-row__title">Exam</p>
            </div>
            <SegmentedTabs
              mode="radiogroup"
              size="compact"
              label="Exam"
              value={exam}
              onChange={handleExam}
              items={[
                {id: 'neetpg', label: 'NEET PG'},
                {id: 'inicet', label: 'INI-CET'},
              ]}
            />
          </div>

          <div className="rd-set-row rd-set-row--static rd-set-row--rule">
            <ExamDateField
              id="settings-target-sitting"
              label="Exam date"
              value={targetSitting}
              today={today}
              onChange={(nextValue) => void handleTargetSitting(nextValue)}
              hint={examDateSummary}
              error={sittingError}
              showClear
              className="rd-set-exam-date"
            />
          </div>

          <div className="rd-set-row rd-set-row--static rd-set-row--rule rd-set-row--stack-mobile">
            <div className="rd-set-row__main">
              <p className="rd-set-row__title">Theme</p>
            </div>
            <SegmentedTabs
              mode="radiogroup"
              size="compact"
              label="Theme"
              value={theme}
              onChange={handleTheme}
              items={[
                {id: 'system', label: 'System'},
                {id: 'light', label: 'Light'},
                {id: 'dark', label: 'Dark'},
              ]}
            />
          </div>

          <div className="rd-set-row rd-set-row--static rd-set-row--rule">
            <div className="rd-set-row__main">
              <p className="rd-set-row__title">Text size</p>
            </div>
            <SegmentedTabs
              mode="radiogroup"
              size="compact"
              label="Text size"
              value={textSize}
              onChange={handleTextSize}
              items={[
                {id: 's', label: 'S'},
                {id: 'm', label: 'M'},
                {id: 'l', label: 'L'},
              ]}
            />
          </div>

          <div className="rd-set-row rd-set-row--static rd-set-row--rule">
            <div className="rd-set-row__main">
              <p className="rd-set-row__title" id="marks-label">Show marks lost</p>
              <p className="rd-set-meta rd-set-row__sub" id="marks-hint">
                Shown on your Mark sheet using {shortMarking(exam)} marking.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={showMarks}
              aria-labelledby="marks-label"
              aria-describedby="marks-hint"
              className={`rd-switch${showMarks ? ' rd-switch--on' : ''}`}
              onClick={handleShowMarks}
            >
              <span className="rd-switch__track">
                <span className="rd-switch__thumb" />
              </span>
            </button>
          </div>

          <div className="rd-set-row rd-set-row--static rd-set-row--rule">
            <div className="rd-set-row__main">
              <p className="rd-set-row__title" id="shortcuts-label">Keyboard shortcuts</p>
              <p className="rd-set-meta rd-set-row__sub" id="shortcuts-hint">
                Single-key shortcuts (1–9, A–H for answers; S, U, G for confidence; Z, B, Shift+B, Shift+S for review actions). Enter and arrow keys stay active.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={shortcutsEnabled}
              aria-labelledby="shortcuts-label"
              aria-describedby="shortcuts-hint"
              className={`rd-switch${shortcutsEnabled ? ' rd-switch--on' : ''}`}
              onClick={() => setShortcutsEnabled(!shortcutsEnabled)}
            >
              <span className="rd-switch__track">
                <span className="rd-switch__thumb" />
              </span>
            </button>
          </div>
          <button
            type="button"
            className="rd-set-row rd-set-row--rule"
            aria-expanded={timeOpen}
            onClick={() => setTimeOpen((v) => !v)}
          >
            <span className="rd-set-row__main">
              <span className="rd-set-row__title">Study time &amp; reminders</span>
              <span className="rd-set-meta rd-set-row__sub">
                {getReminderRowSummary({
                  reminder,
                  reminderTz,
                  reminderEnabled,
                  reminderChannel,
                  guest,
                  pushSubscribed,
                })}
              </span>
            </span>
            <span className="rd-set-meta rd-set-row__val">{reminder || 'Not set'}</span>
            <Chevron open={timeOpen} />
          </button>
          {timeOpen ? (
            <div className="rd-set-expand">
              <div className="rd-set-time-controls">
                <TextField
                  label="Preferred study time (optional)"
                  type="time"
                  value={reminder}
                  onChange={(e) => handleReminder(e.target.value)}
                  hint="Sent at most once a day when due reviews remain, and skipped if you already met today’s goal."
                />

                <SelectField
                  id="reminder-tz-select"
                  label="Timezone"
                  value={reminderTz}
                  onChange={(e) => handleReminderTz(e.target.value)}
                >
                  {tzOptions.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </SelectField>

                {canToggleStudyReminders({reminder, guest, pushSubscribed}) ? (
                  <div className="rd-set-row rd-set-row--static rd-set-row--nested">
                    <div className="rd-set-row__main">
                      <p className="rd-set-row__title" id="reminder-active-label">Send daily study reminders</p>
                      <p className="rd-set-meta rd-set-row__sub" id="reminder-active-hint">
                        Deliver at {reminder} ({reminderTz}) when questions are due.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={reminderEnabled}
                      aria-labelledby="reminder-active-label"
                      aria-describedby="reminder-active-hint"
                      className={`rd-switch${reminderEnabled ? ' rd-switch--on' : ''}`}
                      onClick={handleReminderEnabled}
                    >
                      <span className="rd-switch__track">
                        <span className="rd-switch__thumb" />
                      </span>
                    </button>
                  </div>
                ) : null}

                {reminder && guest ? (
                  <div className="rd-set-callout">
                    <p className="ui-small rd-set-note">
                      {pushSubscribed
                        ? 'Guest profiles don’t have an email address. Link an email for reminders across devices, or manage browser push on this device.'
                        : 'Guest profiles don’t have an email address. Link an email to get reminders across devices, or enable browser push notifications on this device.'}
                    </p>
                    <div className="rd-set-callout__actions">
                      {canUpgradeEmail ? (
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={jumpToAccountUpgrade}
                        >
                          Link email in Account
                        </Button>
                      ) : null}
                      {pushSubscribed ? (
                        <Button
                          type="button"
                          variant="secondary"
                          loading={pushBusy}
                          onClick={() => void disconnectBrowserPush()}
                        >
                          Disconnect browser push
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="secondary"
                          loading={pushBusy}
                          onClick={() => void enableBrowserPush()}
                        >
                          Enable browser push
                        </Button>
                      )}
                    </div>
                  </div>
                ) : null}

                {reminder && !guest ? (
                  <>
                    <div className="rd-set-row rd-set-row--static rd-set-row--nested rd-set-row--stack-mobile">
                      <div className="rd-set-row__main">
                        <p className="rd-set-row__title">Delivery channel</p>
                      </div>
                      <SegmentedTabs
                        mode="radiogroup"
                        size="compact"
                        label="Reminder delivery channel"
                        value={reminderChannel}
                        onChange={handleReminderChannel}
                        items={[
                          {id: 'email', label: 'Email'},
                          {id: 'push', label: 'Push'},
                        ]}
                      />
                    </div>

                    {reminderChannel === 'push' || pushSubscribed ? (
                      <div className="rd-set-push-actions">
                        {pushSubscribed ? (
                          <Button
                            type="button"
                            variant="secondary"
                            loading={pushBusy}
                            onClick={() => void disconnectBrowserPush()}
                          >
                            Disconnect browser push
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="secondary"
                            loading={pushBusy}
                            onClick={() => void enableBrowserPush()}
                          >
                            Enable browser push on this device
                          </Button>
                        )}
                      </div>
                    ) : null}
                  </>
                ) : null}

                {!reminder && pushSubscribed ? (
                  <div className="rd-set-push-actions">
                    <Button
                      type="button"
                      variant="secondary"
                      loading={pushBusy}
                      onClick={() => void disconnectBrowserPush()}
                    >
                      Disconnect browser push
                    </Button>
                  </div>
                ) : null}

                {pushNotice ? (
                  <p className={`${pushNotice.tone === 'error' ? 'student-error' : 'rd-set-meta'} rd-set-note`}>
                    {pushNotice.text}
                  </p>
                ) : null}

                <div className="rd-set-row rd-set-row--static rd-set-row--nested">
                  <div className="rd-set-row__main">
                    <p className="rd-set-row__title">Scheduled rest days</p>
                    <p className="rd-set-meta rd-set-row__sub">
                      {restDaysSummary
                        ? `${restDaysSummary} · Reminders pause on rest days.`
                        : 'None scheduled · Studying 7 days/week.'}
                    </p>
                  </div>
                  <Link href="/progress#planner" className="rd-set-meta">
                    Edit in planner
                  </Link>
                </div>

                {reminder ? (
                  <div className="rd-set-clear-time">
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => handleReminder('')}
                    >
                      Clear study time
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          <Link href="/settings/paused" className="rd-set-row rd-set-row--rule">
            <span className="rd-set-row__main">
              <span className="rd-set-row__title">Paused cards</span>
            </span>
            {pausedCount > 0 ? <span className="rd-set-meta rd-set-row__val ui-num">{pausedCount}</span> : null}
            <Chevron />
          </Link>

          <Link href="/settings/reports" className="rd-set-row rd-set-row--rule">
            <span className="rd-set-row__main">
              <span className="rd-set-row__title">Your question reports</span>
            </span>
            {resolvedReportsCount > 0 ? (
              <span className="rd-set-meta rd-set-row__val ui-num">{resolvedReportsCount} updated</span>
            ) : null}
            <Chevron />
          </Link>
        </Card>
      </section>

      {/* SPACED REPETITION */}
      <section aria-labelledby="spaced-repetition-heading">
        <h2 id="spaced-repetition-heading" className="rd-set-group-label">SPACED REPETITION</h2>
        <Card padding="none" className="rd-set-card">
          <button
            type="button"
            className="rd-set-row rd-set-sr-summary-row"
            aria-expanded={srOpen}
            onClick={() => setSrOpen((v) => !v)}
          >
            <span className="rd-set-row__main">
              <span className="rd-set-row__title">Daily caps, retention &amp; leeches</span>
              <span className="rd-set-meta rd-set-row__sub">
                Control daily review pacing, target retention, and repeatedly missed questions.
              </span>
            </span>
            <span className="rd-set-meta rd-set-row__val">{srSummary}</span>
            <Chevron open={srOpen} />
          </button>

          {srOpen ? (
            <>
              <div className="rd-set-row--rule rd-set-sr-caps">
                <div className="rd-set-sr-grid">
                  <NumberField
                    id="new-questions-per-day"
                    label="New questions / day"
                    min={0}
                    max={200}
                    placeholder="Auto"
                    value={newCapInput}
                    onChange={(e) => handleNewCapChange(e.target.value)}
                    onBlur={flushPendingNumericSave}
                    error={newCapError}
                    aria-describedby="sr-caps-hint"
                    className="rd-set-sr-field"
                  />
                  <NumberField
                    id="max-reviews-per-day"
                    label="Max reviews / day"
                    min={1}
                    max={500}
                    placeholder="Auto"
                    value={reviewCapInput}
                    onChange={(e) => handleReviewCapChange(e.target.value)}
                    onBlur={flushPendingNumericSave}
                    error={reviewCapError}
                    aria-describedby="sr-caps-hint"
                    className="rd-set-sr-field"
                  />
                </div>
                <p id="sr-caps-hint" className="rd-set-meta rd-set-row__sub">
                  Leave blank to follow your countdown plan.
                </p>
              </div>

              <div className="rd-set-row rd-set-row--static rd-set-row--rule rd-set-sr-row-wrap">
                <div className="rd-set-row__main">
                  <p className="rd-set-row__title">Desired retention</p>
                  <p className="rd-set-meta rd-set-row__sub">
                    Higher retention shortens intervals and adds daily reviews.
                  </p>
                </div>
                <SegmentedTabs
                  mode="radiogroup"
                  size="compact"
                  label="Desired retention"
                  value={String(desiredRetention)}
                  onChange={handleDesiredRetention}
                  items={RETENTION_OPTIONS.map((pct) => ({id: String(pct), label: `${pct}%`}))}
                />
              </div>

              <div className="rd-set-row rd-set-row--static rd-set-row--rule rd-set-sr-row-wrap">
                <div className="rd-set-row__main">
                  <p className="rd-set-row__title">Leech threshold</p>
                  <p id="leech-threshold-desc" className="rd-set-meta rd-set-row__sub">
                    Flag or pause a question after repeated review lapses.
                  </p>
                </div>
                <div className="rd-set-sr-unit">
                  <NumberField
                    id="leech-threshold"
                    label="Leech threshold"
                    min={2}
                    max={20}
                    value={leechThresholdInput}
                    onChange={(e) => handleLeechThresholdChange(e.target.value)}
                    onBlur={flushPendingNumericSave}
                    error={leechThresholdError}
                    aria-describedby="leech-threshold-desc leech-threshold-unit"
                    className="rd-set-sr-field rd-set-sr-field--compact"
                  />
                  <span id="leech-threshold-unit" className="rd-set-meta">lapses</span>
                </div>
              </div>

              <div className="rd-set-row--rule rd-set-sr-action-block">
                <div className="rd-set-sr-action-row">
                  <span className="rd-set-row__title">Leech action</span>
                  <SegmentedTabs
                    mode="radiogroup"
                    size="compact"
                    label="Leech action"
                    value={leechAction}
                    onChange={handleLeechAction}
                    items={[
                      {id: 'warn', label: 'Warn'},
                      {id: 'suspend', label: 'Pause card'},
                      {id: 'off', label: 'Off'},
                    ]}
                  />
                </div>
                <Link href="/settings/paused" className="rd-set-sr-link">
                  View paused cards{pausedCount > 0 ? ` (${pausedCount})` : ''}
                </Link>
              </div>
            </>
          ) : null}
        </Card>
      </section>

      {/* YOUR DATA */}
      <section aria-labelledby="data-heading">
        <h2 id="data-heading" className="rd-set-group-label">YOUR DATA</h2>
        <Card padding="none" className="rd-set-card">
          <a
            href="/settings/export"
            download
            className="rd-set-row"
          >
            <span className="rd-set-row__main">
              <span className="rd-set-row__title">Download my study history</span>
              <span className="rd-set-meta rd-set-row__sub">
                A backup file of your answers, logs, and settings (JSON format). Not a sign-in or restore code.
              </span>
            </span>
            <DownloadIcon />
          </a>

          <button
            type="button"
            className="rd-set-row rd-set-row--rule"
            aria-expanded={ankiOpen}
            aria-controls="anki-export-panel"
            onClick={() => setAnkiOpen((v) => !v)}
          >
            <span className="rd-set-row__main">
              <span className="rd-set-row__title">Export to Anki</span>
              <span className="rd-set-meta rd-set-row__sub">
                Choose which study pools to include in your Anki deck. Cards show the answer, so only questions you’ve answered are included.
              </span>
            </span>
            {!ankiOpen && normalizedAnkiPools.totalUnique > 0 ? (
              <span className="rd-set-row__val">
                {normalizedAnkiPools.totalUnique > MAX_ANKI_EXPORT_CARDS
                  ? `${fmtCount(MAX_ANKI_EXPORT_CARDS)} of ${fmtCount(normalizedAnkiPools.totalUnique)} cards`
                  : `${fmtCount(normalizedAnkiPools.totalUnique)} cards`}
              </span>
            ) : null}
            <Chevron open={ankiOpen} />
          </button>
          {ankiOpen ? (
            <div className="rd-set-expand rd-set-anki-panel ui-popover-enter" id="anki-export-panel">
              <div className="rd-set-anki-pools" role="group" aria-label="Anki export study pools">
                {ANKI_EXPORT_POOL_META.map((pool) => {
                  const poolCount = normalizedAnkiPools[pool.id];
                  const checked = selectedAnkiPools.includes(pool.id);
                  return (
                    <Fragment key={pool.id}>
                      <label
                        className={`rd-set-anki-pool${poolCount === 0 ? ' rd-set-anki-pool--empty' : ''}`}
                      >
                        <span className="rd-set-anki-pool__left">
                          <input
                            type="checkbox"
                            className="rd-set-anki-checkbox"
                            checked={checked}
                            onChange={() => toggleAnkiPool(pool.id)}
                          />
                          <span className="rd-set-anki-pool__label">{pool.label}</span>
                        </span>
                        <span className="rd-set-anki-pool__count">{fmtCount(poolCount)}</span>
                      </label>
                      {pool.id === 'saved' && checked ? (
                        <div className="rd-set-anki-subrow">
                          <span className="rd-set-anki-subrow__hint">Applies to Saved bookmarks only</span>
                          <select
                            aria-label="Bookmark tags filter"
                            className="rd-set-anki-subrow__select"
                            value={ankiBookmarkTag}
                            onChange={(e) => {
                              setAnkiBookmarkTag(e.target.value);
                              setAnkiExportNotice(null);
                            }}
                          >
                            <option value="all">All tags</option>
                            {bookmarkTags.map((tag) => (
                              <option key={tag.key} value={tag.key}>
                                {tag.label} ({fmtCount(tag.count)})
                              </option>
                            ))}
                            {untaggedSavedCount > 0 ? (
                              <option value="untagged">
                                Untagged ({fmtCount(untaggedSavedCount)})
                              </option>
                            ) : null}
                          </select>
                        </div>
                      ) : null}
                    </Fragment>
                  );
                })}
              </div>

              <div className="rd-set-anki-filters">
                <select
                  aria-label="Subjects filter"
                  className="rd-set-anki-select"
                  value={ankiSubject}
                  onChange={(e) => {
                    setAnkiSubject(e.target.value);
                    setAnkiExportNotice(null);
                  }}
                >
                  <option value="all">Subjects: All subjects</option>
                  {ankiSubjectOptions.map((subjectName) => (
                    <option key={subjectName} value={subjectName}>
                      Subjects: {subjectName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="rd-set-anki-options" role="group" aria-label="Anki .apkg export options">
                <label className="rd-set-anki-option">
                  <input
                    type="checkbox"
                    className="rd-set-anki-checkbox"
                    checked={ankiSubdecks}
                    onChange={(e) => {
                      setAnkiSubdecks(e.target.checked);
                      setAnkiExportNotice(null);
                    }}
                  />
                  <span className="rd-set-anki-pool__label">Organize into subject subdecks</span>
                </label>
                <label className="rd-set-anki-option">
                  <input
                    type="checkbox"
                    className="rd-set-anki-checkbox"
                    checked={ankiPreserveSchedule}
                    onChange={(e) => {
                      setAnkiPreserveSchedule(e.target.checked);
                      setAnkiExportNotice(null);
                    }}
                  />
                  <span className="rd-set-anki-pool__label">Preserve review intervals</span>
                </label>
              </div>

              <div className="rd-set-anki-footer">
                <div
                  className="rd-set-anki-summary-block"
                  aria-live={ankiCountError ? 'assertive' : 'polite'}
                  aria-busy={ankiCountUpdating}
                >
                  {ankiCountUpdating ? (
                    <p className="rd-set-meta rd-set-anki-summary">Updating card count...</p>
                  ) : ankiCountError ? (
                    <p className="rd-set-meta rd-set-anki-summary rd-set-anki-summary--error">
                      <span>{ankiCountError}</span>
                      <button
                        type="button"
                        className="rd-set-anki-retry"
                        onClick={() => setAnkiCountRetrySeq((n) => n + 1)}
                      >
                        Retry
                      </button>
                    </p>
                  ) : normalizedAnkiPools.totalUnique === 0 ? (
                    <p className="rd-set-meta rd-set-anki-summary">
                      Answer questions or log a trap to unlock Anki export.
                    </p>
                  ) : selectedAnkiPools.length === 0 ? (
                    <p className="rd-set-meta rd-set-anki-summary">
                      Select at least one study pool to export.
                    </p>
                  ) : ankiSelectedCount === 0 ? (
                    <p className="rd-set-meta rd-set-anki-summary">
                      0 unique cards match your current pool and filter selection.
                    </p>
                  ) : ankiSelectedSummary?.capped ? (
                    <>
                      <p className="rd-set-meta rd-set-anki-summary rd-set-anki-summary--capped">
                        {ankiSelectedSummary.totalMatching > MAX_ANKI_EXPORT_CARDS
                          ? `Exports first ${fmtCount(ankiSelectedSummary.count)} of ${fmtCount(ankiSelectedSummary.totalMatching)} matching cards · capped at ${fmtCount(MAX_ANKI_EXPORT_CARDS)} per deck`
                          : `Exports first ${fmtCount(ankiSelectedSummary.count)} matching cards · capped at ${fmtCount(MAX_ANKI_EXPORT_CARDS)} per deck`}
                      </p>
                      <p className="rd-set-meta rd-set-anki-summary__sub">
                        Filter by subject or pool to export the rest
                      </p>
                    </>
                  ) : (
                    <p className="rd-set-meta rd-set-anki-summary">
                      {fmtCount(ankiSelectedCount)} unique {ankiSelectedCount === 1 ? 'card' : 'cards'} selected · tagged by subject and pool
                    </p>
                  )}
                </div>
                <div className="rd-set-anki-actions">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={ankiExportDisabled}
                    loading={ankiExporting === 'tsv'}
                    onClick={() => void handleExportTsv()}
                  >
                    Download .tsv
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    disabled={ankiExportDisabled}
                    loading={ankiExporting === 'apkg'}
                    onClick={() => void handleExportApkg()}
                  >
                    Download .apkg
                  </Button>
                </div>
              </div>

              {ankiExportNotice ? (
                ankiExportNotice.tone === 'ok' ? (
                  <p className="rd-set-meta rd-set-anki-notice">
                    {ankiExportNotice.text}
                  </p>
                ) : (
                  <div
                    className={
                      ankiExportNotice.tone === 'warn'
                        ? 'rd-set-anki-banner rd-set-anki-banner--warn'
                        : 'rd-set-anki-banner rd-set-anki-banner--error'
                    }
                    role="alert"
                  >
                    <span className="rd-set-anki-banner__text">{ankiExportNotice.text}</span>
                    {ankiExportNotice.retryFormat === 'apkg' ? (
                      <button
                        type="button"
                        className="rd-set-anki-banner__retry"
                        disabled={ankiExportDisabled}
                        onClick={() => void handleExportApkg()}
                      >
                        Retry .apkg
                      </button>
                    ) : null}
                  </div>
                )
              ) : null}
            </div>
          ) : null}

          <button
            type="button"
            className="rd-set-row rd-set-row--rule"
            aria-expanded={resetOpen}
            aria-controls="reset-qbank-panel"
            onClick={() => setResetOpen((v) => !v)}
          >
            <span className="rd-set-row__main">
              <span className="rd-set-row__title">Reset QBank progress</span>
              <span className="rd-set-meta rd-set-row__sub">
                Start a fresh second pass without losing your account data.
              </span>
            </span>
            <Chevron open={resetOpen} />
          </button>
          {resetOpen ? (
            <div className="rd-set-expand rd-reset-panel" id="reset-qbank-panel">
              <SegmentedTabs
                mode="radiogroup"
                size="compact"
                label="Reset scope"
                value={resetScope}
                onChange={(next) => {
                  setResetScope(next);
                  setResetNotice(null);
                }}
                items={[
                  {
                    id: 'all',
                    label:
                      totalBankQuestions > 0
                        ? `Full QBank (${fmtCount(totalBankQuestions)})`
                        : 'Full QBank',
                  },
                  {id: 'subjects', label: 'Specific subjects'},
                ]}
              />

              {resetScope === 'subjects' && resetSubjectOptions.length > 0 ? (
                <div className="rd-reset-chips" role="group" aria-label="Subjects to reset">
                  {resetSubjectOptions.map((s) => {
                    const selected = selectedResetSubjects.includes(s.subject);
                    const done = s.total > 0 && s.answered >= s.total;
                    return (
                      <Chip
                        key={s.subject}
                        selected={selected}
                        layout="row"
                        count={
                          s.total > 0
                            ? `${fmtCount(s.answered)}/${fmtCount(s.total)}${done ? ' done' : ''}`
                            : undefined
                        }
                        onClick={() => toggleResetSubject(s.subject)}
                      >
                        {s.subject}
                      </Chip>
                    );
                  })}
                </div>
              ) : null}

              <label className="rd-reset-check">
                <input
                  type="checkbox"
                  checked={keepSchedules}
                  onChange={(e) => setKeepSchedules(e.target.checked)}
                />
                <span>Keep spaced-repetition review schedules</span>
              </label>

              <div className="rd-reset-summary">
                <div className="rd-reset-summary__col">
                  <p className="rd-reset-summary__heading">Resets</p>
                  <ul className="rd-reset-summary__list">
                    <li>
                      Unseen question pool for{' '}
                      {resetScope === 'all' ? 'the full QBank' : 'selected subjects'}
                    </li>
                    <li>Current pass subject progress</li>
                    {!keepSchedules ? (
                      <li>
                        Spaced-repetition review schedules for{' '}
                        {resetScope === 'all' ? 'all questions' : 'selected subjects'}
                      </li>
                    ) : null}
                  </ul>
                </div>
                <div className="rd-reset-summary__col">
                  <p className="rd-reset-summary__heading">Stays intact</p>
                  <ul className="rd-reset-summary__list">
                    <li>
                      Saved bookmarks, logged Grand Tests, mistake entries, diagnostics, question
                      reports, and settings
                    </li>
                    {keepSchedules ? <li>Spaced-repetition review schedules</li> : null}
                  </ul>
                </div>
              </div>

              {resetNotice ? (
                <p
                  className={
                    resetNotice.tone === 'error'
                      ? 'student-error rd-reset-notice'
                      : 'student-notice rd-reset-notice'
                  }
                >
                  {resetNotice.text}
                </p>
              ) : null}

              <div className="rd-reset-actions">
                <Button
                  type="button"
                  disabled={
                    resettingQbank ||
                    (resetScope === 'subjects' && selectedResetSubjects.length === 0)
                  }
                  loading={resettingQbank}
                  onClick={() => void submitQbankReset()}
                >
                  {resetActionLabel}
                </Button>
              </div>
            </div>
          ) : null}

          <button
            type="button"
            className="rd-set-row rd-set-row--rule"
            aria-expanded={deleteOpen}
            onClick={() => setDeleteOpen((v) => !v)}
          >
            <span className="rd-set-row__main">
              <span className="rd-set-row__title rd-set-row__title--danger">Delete everything</span>
            </span>
            <Chevron open={deleteOpen} />
          </button>
          {deleteOpen ? (
            <div className="rd-set-expand">
              <TextField
                label={`Type ${CONFIRM_WORD} to confirm`}
                autoComplete="off"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                hint="Erases your answers, review schedule, baseline and recheck, logged tests and mistakes, concept progress, question and app reports, and settings. This cannot be undone."
              />
              <Button
                variant="danger-ghost"
                size="lg"
                className="student-cta rd-set-expand-cta"
                disabled={confirm !== CONFIRM_WORD}
                loading={deleting}
                onClick={() => void deleteAll()}
              >
                Delete everything
              </Button>
            </div>
          ) : null}
        </Card>
      </section>

      {/* ACCOUNT */}
      <section ref={accountSectionRef} aria-labelledby="access-heading">
        <h2 id="access-heading" className="rd-set-group-label">ACCOUNT</h2>
        <Card padding="none" className="rd-set-card">
          {guest && canUpgradeEmail ? (
            <>
              <button
                type="button"
                className="rd-set-row"
                aria-expanded={upgradeOpen}
                onClick={() => setUpgradeOpen((v) => !v)}
              >
                <span className="rd-set-row__main">
                  <span className="rd-set-row__title">Save progress with email</span>
                  <span className="rd-set-meta rd-set-row__sub">
                    Link an email code to keep your history across devices.
                  </span>
                </span>
                <Chevron open={upgradeOpen} />
              </button>
              {upgradeOpen ? (
                <div className="rd-set-expand">
                  <GuestUpgradeForm onDone={() => setUpgradeOpen(false)} />
                </div>
              ) : null}
            </>
          ) : null}

          {!guest && email ? (
            <div className="rd-set-row rd-set-row--static">
              <div className="rd-set-row__main">
                <p className="rd-set-row__title">Email</p>
                <p className="rd-set-meta rd-set-row__sub">
                  Sign in on any device with a 6-digit code sent to this address.
                </p>
              </div>
              <span className="rd-set-meta rd-set-row__val">{email}</span>
            </div>
          ) : null}

          <button
            type="button"
            className={`rd-set-row${(guest && canUpgradeEmail) || (!guest && email) ? ' rd-set-row--rule' : ''}`}
            aria-expanded={aboutOpen}
            onClick={() => setAboutOpen((v) => !v)}
          >
            <span className="rd-set-row__main">
              <span className="rd-set-row__title">About Recall</span>
            </span>
            <Chevron open={aboutOpen} />
          </button>
          {aboutOpen ? (
            <div className="rd-set-expand">
              <p className="ui-small student-muted">
                Each card and question is labelled with how it was checked. ‘AI-reviewed’ means an AI review checked
                the question, its answer key and every explanation; doctors have not signed it off. ‘Clinician-reviewed’
                means doctors checked and signed it off. If you think a key is wrong, mark ‘Key looks wrong’ when
                logging and that trap stays out of your queue.
              </p>
              {guest ? (
                <p className="ui-small student-muted rd-set-about-p">
                  Your answers are saved to a guest profile on Recall. Your access to that progress is tied to this
                  browser; clearing cookies can cut off access. To remove saved study data, use Delete everything under
                  Your data.
                </p>
              ) : null}
              <p className="ui-small student-muted rd-set-about-p">
                Made by {MAKER_NAME}. © 2026 {MAKER_NAME}.
              </p>
            </div>
          ) : null}

          <Link href="/support?from=/settings" className="rd-set-row rd-set-row--rule">
            <span className="rd-set-row__main">
              <span className="rd-set-row__title">Help and Support</span>
              <span className="rd-set-meta rd-set-row__sub">
                Troubleshooting answers and bug reports.
              </span>
            </span>
            <Chevron />
          </Link>

          {showOnboarding ? (
            <>
              <Link href="/guide" className="rd-set-row rd-set-row--rule">
                <span className="rd-set-row__main">
                  <span className="rd-set-row__title">How Recall works</span>
                </span>
                <Chevron />
              </Link>
              <button
                type="button"
                className="rd-set-row rd-set-row--rule"
                disabled={replaying}
                onClick={() => void showTipsAgain()}
              >
                <span className="rd-set-row__main">
                  <span className="rd-set-row__title">
                    {replaying ? 'Resetting tips…' : 'Show tips again'}
                  </span>
                </span>
                <Chevron />
              </button>
              {tipsResetNotice ? (
                <p
                  className={`rd-set-row__sub rd-set-row-notice ${tipsResetNotice.tone === 'error' ? 'student-error' : 'rd-set-meta'}`}
                >
                  {tipsResetNotice.text}
                </p>
              ) : null}
            </>
          ) : null}

          {signOutSlot}
        </Card>
      </section>
    </div>
  );
}
