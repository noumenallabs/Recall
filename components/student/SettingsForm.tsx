'use client';

import {useEffect, useRef, useState} from 'react';
import type {ChangeEvent, ReactNode} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {Button, LinkButton, SegmentedTabs, TextField, useAnnouncer} from '../ui';
import type {BankSubject, ConceptRow, Prefs, ReminderChannel, Subject} from '../../lib/traps';
import {examMeta} from '../../lib/onboarding';
import {COMMON_TIMEZONES, isValidTimeZone} from '../../lib/reminder-schedule';
import {buildAnkiTsv} from '../../lib/calibration';
import {
  MAX_APKG_BYTES,
  MAX_CSV_TSV_BYTES,
  MAX_IMPORT_ROWS,
  deterministicRequestKey,
  fetchReleasedConceptLabels,
  matchImportRows,
  parseAnkiTsv,
  submitBatchEntries,
  supplementUnmatchedWithReleased,
  type BatchEntryInput,
  type MatchedImportRow,
  type ParsedImportRow,
} from '../../lib/bulk-import';
import {PREVIEW_INDEX, previewActions, realActions} from './actions';
import {BulkImportReview, type RowSaveState} from './BulkImportReview';
import {loadConceptIndex} from './concept-index';
import {todayLocal} from './format';
import {HOME_TOUR_KEY} from './HomeTour';
import {clearRecallStorage} from './ProfileScope';
import {GuestUpgradeForm} from './GuestUpgradeForm';
import {useShortcutsEnabled} from './usePracticeSession';
import {MAKER_NAME} from '../../lib/brand';
import {Chevron} from './Chevron';

const CONFIRM_WORD = 'DELETE';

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

function CheckCircleIcon({checked}: {checked: boolean}) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="rd-reset-chip__icon"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      {checked ? <path d="M8.5 12.2l2.4 2.4 4.8-4.8" /> : null}
    </svg>
  );
}

const fmtCount = (n: number) => n.toLocaleString('en-IN');

export function SettingsForm({
  initial,
  hasPushSubscription = false,
  vapidPublicKey = null,
  subjects = [],
  bankSubjects = [],
  concepts = [],
  preview = false,
  showOnboarding = false,
  guest = false,
  canUpgradeEmail = false,
  email = null,
  signOutSlot = null,
}: {
  initial: Prefs;
  hasPushSubscription?: boolean;
  vapidPublicKey?: string | null;
  subjects?: readonly Subject[];
  bankSubjects?: readonly BankSubject[];
  concepts?: readonly ConceptRow[];
  preview?: boolean;
  showOnboarding?: boolean;
  guest?: boolean;
  canUpgradeEmail?: boolean;
  email?: string | null;
  signOutSlot?: ReactNode;
}) {
  const router = useRouter();
  const act = preview ? previewActions : realActions;
  const {announceAssertive, announcePolite} = useAnnouncer();
  const [exam, setExam] = useState<Prefs['exam']>(initial.exam);
  const [showMarks, setShowMarks] = useState(initial.showMarks);
  const [shortcutsEnabled, setShortcutsEnabled] = useShortcutsEnabled();
  const [reminder, setReminder] = useState(initial.reminder ?? '');
  const [reminderTz, setReminderTz] = useState(initial.reminderTz ?? 'Asia/Kolkata');
  const [reminderEnabled, setReminderEnabled] = useState(Boolean(initial.reminder && initial.reminderEnabled));
  const [reminderChannel, setReminderChannel] = useState<ReminderChannel>(
    initial.reminderChannel ?? (guest ? 'push' : 'email'),
  );
  const [pushSubscribed, setPushSubscribed] = useState(hasPushSubscription);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNotice, setPushNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{tone: 'ok' | 'error'; text: string} | null>(null);

  const [timeOpen, setTimeOpen] = useState(Boolean(initial.reminder));
  const [ankiImportOpen, setAnkiImportOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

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
  const [ankiExportNotice, setAnkiExportNotice] = useState<string | null>(null);
  const [ankiExporting, setAnkiExporting] = useState(false);

  // Anki import state
  const ankiFileRef = useRef<HTMLInputElement | null>(null);
  const [ankiParsing, setAnkiParsing] = useState(false);
  const [ankiError, setAnkiError] = useState<{error: string; recovery: string} | null>(null);
  const [ankiDeckName, setAnkiDeckName] = useState('Anki import');
  const [ankiBatchKey, setAnkiBatchKey] = useState<string | null>(null);
  const [ankiGtId, setAnkiGtId] = useState<string | null>(null);
  const [ankiRows, setAnkiRows] = useState<MatchedImportRow[] | null>(null);
  const [ankiTruncated, setAnkiTruncated] = useState<{shown: number; total: number} | null>(null);
  const [ankiSaving, setAnkiSaving] = useState(false);
  const [ankiRowStatus, setAnkiRowStatus] = useState<Record<string, {state: RowSaveState; error?: string | null}>>({});
  const [ankiDoneNotice, setAnkiDoneNotice] = useState<string | null>(null);

  const [replaying, setReplaying] = useState(false);
  const [tipsResetNotice, setTipsResetNotice] = useState<{tone: 'ok' | 'error'; text: string} | null>(null);
  const [confirm, setConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const saveSeqRef = useRef(0);

  type PrefsSnapshot = {
    exam: Prefs['exam'];
    showMarks: boolean;
    reminder: string;
    reminderTz: string;
    reminderEnabled: boolean;
    reminderChannel: ReminderChannel;
  };

  function currentPrefs(): PrefsSnapshot {
    return {exam, showMarks, reminder, reminderTz, reminderEnabled, reminderChannel};
  }

  function restorePrefs(prev: PrefsSnapshot) {
    setExam(prev.exam);
    setShowMarks(prev.showMarks);
    setReminder(prev.reminder);
    setReminderTz(prev.reminderTz);
    setReminderEnabled(prev.reminderEnabled);
    setReminderChannel(prev.reminderChannel);
  }

  const tzOptions = COMMON_TIMEZONES.includes(reminderTz)
    ? COMMON_TIMEZONES
    : [reminderTz, ...COMMON_TIMEZONES];

  async function savePrefs(next: PrefsSnapshot, prev: PrefsSnapshot): Promise<boolean> {
    const seq = ++saveSeqRef.current;
    setSaving(true);
    setStatus(null);
    try {
      const r = await act.setPrefsAction({
        exam: next.exam,
        showMarks: next.showMarks,
        reminder: next.reminder === '' ? null : next.reminder,
        reminderTz: next.reminderTz,
        reminderEnabled: next.reminder === '' ? false : next.reminderEnabled,
        reminderChannel: next.reminderChannel,
      });
      if (seq !== saveSeqRef.current) return false;
      if (r.ok) {
        setStatus({tone: 'ok', text: 'Saved.'});
        announcePolite('Saved.');
        return true;
      }
      restorePrefs(prev);
      setStatus({tone: 'error', text: r.message});
      announceAssertive(r.message);
      return false;
    } catch {
      if (seq !== saveSeqRef.current) return false;
      const msg = 'Could not save settings. Check your connection and try again.';
      restorePrefs(prev);
      setStatus({tone: 'error', text: msg});
      announceAssertive(msg);
      return false;
    } finally {
      if (seq === saveSeqRef.current) setSaving(false);
    }
  }

  function handleExam(nextExam: Prefs['exam']) {
    if (nextExam === exam) return;
    const prev = currentPrefs();
    setExam(nextExam);
    void savePrefs({...prev, exam: nextExam}, prev);
  }

  function handleShowMarks() {
    const prev = currentPrefs();
    const nextShow = !showMarks;
    setShowMarks(nextShow);
    void savePrefs({...prev, showMarks: nextShow}, prev);
  }

  function handleReminder(nextReminder: string) {
    const prev = currentPrefs();
    const nextEnabled = nextReminder === '' ? false : reminderEnabled;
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

  useEffect(() => {
    if (pushNotice) announcePolite(pushNotice);
  }, [pushNotice, announcePolite]);

  async function enableBrowserPush() {
    if (pushBusy) return;
    setPushBusy(true);
    setPushNotice(null);
    if (preview) {
      setPushSubscribed(true);
      setReminderChannel('push');
      setReminderEnabled(Boolean(reminder));
      setPushBusy(false);
      setPushNotice('Browser push reminders enabled on this device.');
      return;
    }
    if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
      setPushBusy(false);
      setPushNotice('This browser does not support push notifications.');
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setPushBusy(false);
        setPushNotice('Notification permission was not granted.');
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
        setPushNotice('Browser push is not configured on this server yet.');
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
        setPushNotice(saved.message);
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
      setPushNotice(
        prefsSaved
          ? 'Browser push reminders enabled on this device.'
          : 'Browser push connected, but reminder preferences could not be saved.',
      );
    } catch {
      setPushNotice('Could not enable browser push notifications.');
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

  async function handleExportApkg() {
    if (ankiExporting) return;
    setAnkiExportNotice(null);
    setAnkiExporting(true);
    try {
      const response = preview
        ? await fetch('/api/anki/export', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({concepts, deckName: 'Recall Traps'}),
          })
        : await fetch('/settings/export/anki', {cache: 'no-store'});
      if (!response.ok) {
        throw new Error('export failed');
      }
      const blob = await response.blob();
      downloadBlob(blob, 'recall-traps.apkg');
      const msg = `Downloaded recall-traps.apkg (${concepts.length} ${concepts.length === 1 ? 'card' : 'cards'}).`;
      setAnkiExportNotice(msg);
      announcePolite(msg);
    } catch {
      const msg = 'Could not generate the .apkg deck. Try downloading the .tsv option instead.';
      setAnkiExportNotice(msg);
      announceAssertive(msg);
    } finally {
      setAnkiExporting(false);
    }
  }

  function handleExportTsv() {
    if (concepts.length === 0) {
      const msg = 'Log at least one trap before exporting to Anki.';
      setAnkiExportNotice(msg);
      announcePolite(msg);
      return;
    }
    const tsv = buildAnkiTsv(concepts);
    downloadBlob(new Blob([tsv], {type: 'text/tab-separated-values;charset=utf-8'}), 'recall-traps-anki.tsv');
    const msg = `Downloaded recall-traps-anki.tsv (${concepts.length} ${concepts.length === 1 ? 'card' : 'cards'}).`;
    setAnkiExportNotice(msg);
    announcePolite(msg);
  }

  function reportAnkiError(error: string, recovery: string) {
    setAnkiError({error, recovery});
    announceAssertive(`${error} ${recovery}`);
  }

  async function matchAnkiCards(cards: ParsedImportRow[], deckName: string, truncatedInfo: {shown: number; total: number} | null) {
    let index = preview ? PREVIEW_INDEX : null;
    if (!index) {
      try {
        index = await loadConceptIndex();
      } catch {
        index = [];
      }
    }
    const batchNs = `anki-${deckName}-${todayLocal()}`;
    let matched = matchImportRows(cards, index, subjects, {namespace: batchNs});
    if (!preview) {
      matched = await supplementUnmatchedWithReleased(matched, fetchReleasedConceptLabels);
    }
    setAnkiDeckName(deckName.slice(0, 60) || 'Anki import');
    setAnkiBatchKey(deterministicRequestKey(batchNs, `${cards.length}:${cards[0]?.rawText ?? ''}`));
    setAnkiGtId(null);
    setAnkiRows(matched);
    setAnkiTruncated(truncatedInfo);
    setAnkiRowStatus({});
    setAnkiDoneNotice(null);
  }

  async function handleAnkiFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setAnkiError(null);
    setAnkiDoneNotice(null);
    const lower = file.name.toLowerCase();
    const isApkg = lower.endsWith('.apkg');
    const isText = lower.endsWith('.tsv') || lower.endsWith('.txt');

    if (!isApkg && !isText) {
      reportAnkiError(
        'Unsupported file type.',
        'Upload an Anki packaged deck (.apkg) or tab-separated notes file (.tsv or .txt).',
      );
      return;
    }

    if (isApkg && file.size > MAX_APKG_BYTES) {
      reportAnkiError(
        'This .apkg file exceeds the 10 MB limit.',
        'Export a smaller deck without media, or export notes as a .tsv text file (up to 1 MB).',
      );
      return;
    }

    if (isText && file.size > MAX_CSV_TSV_BYTES) {
      reportAnkiError(
        'This text file exceeds the 1 MB limit.',
        'Split your Anki export into batches of up to 60 cards and try again.',
      );
      return;
    }

    setAnkiParsing(true);
    try {
      if (isText) {
        const text = await file.text();
        const parsed = parseAnkiTsv(text, MAX_IMPORT_ROWS);
        if (!parsed.ok) {
          reportAnkiError(parsed.error, parsed.recovery);
          return;
        }
        const deckTitle = file.name.replace(/\.(tsv|txt)$/i, '').trim() || 'Anki import';
        await matchAnkiCards(
          parsed.rows,
          deckTitle,
          parsed.truncated ? {shown: parsed.rows.length, total: parsed.totalFound} : null,
        );
      } else {
        const form = new FormData();
        form.append('file', file);
        const res = await fetch('/api/anki/parse', {method: 'POST', body: form});
        const data = (await res.json().catch(() => null)) as
          | {deckName: string; cards: ParsedImportRow[]; totalFound: number; truncated: boolean}
          | {error?: string; recovery?: string}
          | null;
        if (!res.ok || !data || !('cards' in data)) {
          reportAnkiError(
            (data && 'error' in data && data.error) || 'Could not read this .apkg archive.',
            (data && 'recovery' in data && data.recovery) ||
              'In Anki Desktop, export with "Support older Anki versions" checked, or export as a .tsv text file.',
          );
          return;
        }
        await matchAnkiCards(
          data.cards,
          data.deckName || 'Anki import',
          data.truncated ? {shown: data.cards.length, total: data.totalFound} : null,
        );
      }
    } catch {
      reportAnkiError(
        'Could not read the selected Anki file.',
        'Try again or export notes from Anki as a tab-separated .tsv file.',
      );
    } finally {
      setAnkiParsing(false);
    }
  }

  function updateAnkiRow(id: string, patch: Partial<MatchedImportRow>) {
    setAnkiRows((prev) => (prev ? prev.map((r) => (r.id === id ? {...r, ...patch} : r)) : prev));
  }

  function toggleAllAnkiRows(selected: boolean) {
    setAnkiRows((prev) =>
      prev
        ? prev.map((r) => (ankiRowStatus[r.id]?.state === 'saved' ? r : {...r, selected}))
        : prev,
    );
  }

  async function submitAnkiImport(onlyFailed = false) {
    if (!ankiRows || ankiSaving) return;
    const targets = ankiRows.filter((r) => {
      if (!r.selected) return false;
      if (r.conceptId === null && !r.notListedSubject) return false;
      const st = ankiRowStatus[r.id]?.state;
      if (st === 'saved') return false;
      return onlyFailed ? st === 'failed' : true;
    });
    if (targets.length === 0) return;

    setAnkiSaving(true);
    setAnkiError(null);

    let gtId = ankiGtId;
    if (!gtId) {
      const gtRes = await act.logGtAction({
        platform: 'Anki',
        name: ankiDeckName.slice(0, 80) || 'Anki import',
        takenOn: todayLocal(),
        nextOn: null,
        answered: null,
        flagged: null,
        requestKey: ankiBatchKey,
      });
      if (!gtRes.ok) {
        setAnkiSaving(false);
        reportAnkiError(gtRes.message, 'Try again once your session is active.');
        return;
      }
      gtId = gtRes.data;
      setAnkiGtId(gtId);
    }

    const nextStatus: Record<string, {state: RowSaveState; error?: string | null}> = {...ankiRowStatus};
    for (const row of targets) {
      nextStatus[row.id] = {state: 'saving'};
    }
    setAnkiRowStatus(nextStatus);

    const batchInputs: BatchEntryInput[] = targets.map((row) => ({
      id: row.id,
      requestKey: row.requestKey,
      gtId,
      conceptId: row.conceptId,
      notListedSubject: row.conceptId ? null : row.notListedSubject,
      questionNo: null,
      keyDisputed: false,
    }));

    const settled = await submitBatchEntries(batchInputs, act.addEntryAction, {
      concurrency: 3,
      onRowSettled: (res) => {
        setAnkiRowStatus((prev) => ({
          ...prev,
          [res.id]: {state: res.ok ? 'saved' : 'failed', error: res.error},
        }));
      },
    });

    setAnkiSaving(false);
    const failed = settled.filter((r) => !r.ok).length;
    const saved = settled.filter((r) => r.ok).length;
    if (failed === 0) {
      setAnkiRows(null);
      setAnkiTruncated(null);
      setAnkiRowStatus({});
      const msg = `Imported ${saved} ${saved === 1 ? 'trap' : 'traps'} from "${ankiDeckName}" into Recall.`;
      setAnkiDoneNotice(msg);
      announcePolite(msg);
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
      <section className="student-section" aria-labelledby="deleted-heading" style={{marginTop: 22}}>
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
          className={`rd-set-status ${!saving && status?.tone === 'error' ? 'student-error' : 'rd-meta'}`}
        >
          {saving ? 'Saving…' : status?.text}
        </p>
      ) : null}

      {/* STUDY */}
      <section aria-labelledby="prefs-heading">
        <p id="prefs-heading" className="rd-caps rd-set-group-label">STUDY</p>
        <div className="rd-card rd-set-card">
          <div className="rd-set-row rd-set-row--static">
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
            <div className="rd-set-row__main">
              <p className="rd-set-row__title" id="marks-label">Show marks lost</p>
              <p className="rd-meta rd-set-row__sub" id="marks-hint">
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
              <span className="rd-switch__thumb" />
            </button>
          </div>

          <div className="rd-set-row rd-set-row--static rd-set-row--rule">
            <div className="rd-set-row__main">
              <p className="rd-set-row__title" id="shortcuts-label">Keyboard shortcuts</p>
              <p className="rd-meta rd-set-row__sub" id="shortcuts-hint">
                Single-key shortcuts (1–9, A–H for answers; S, U, G for confidence). Enter and arrow keys stay active.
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
              <span className="rd-switch__thumb" />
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
              <span className="rd-meta rd-set-row__sub">
                {reminder && guest && !pushSubscribed
                  ? 'Link an email or enable push to send reminders'
                  : reminder && reminderEnabled
                    ? `Daily ${reminderChannel === 'push' ? 'push' : 'email'} reminder (${reminderTz})`
                    : reminder
                      ? 'Reminders paused · tap to enable'
                      : 'Get a daily nudge when reviews are due.'}
              </span>
            </span>
            <span className="rd-meta rd-set-row__val">{reminder || 'Not set'}</span>
            <Chevron open={timeOpen} />
          </button>
          {timeOpen ? (
            <div className="rd-set-expand">
              <div className="rd-set-time-controls" style={{display: 'flex', flexDirection: 'column', gap: 12}}>
                <TextField
                  label="Preferred study time (optional)"
                  type="time"
                  value={reminder}
                  onChange={(e) => handleReminder(e.target.value)}
                  hint="Sent at most once a day when due reviews remain, and skipped if you already met today’s goal."
                />

                <div>
                  <label htmlFor="reminder-tz-select" className="ui-label" style={{display: 'block', marginBottom: 4}}>
                    Timezone
                  </label>
                  <select
                    id="reminder-tz-select"
                    value={reminderTz}
                    onChange={(e) => handleReminderTz(e.target.value)}
                    className="onboard__input"
                    style={{width: '100%'}}
                  >
                    {tzOptions.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>

                {reminder && guest ? (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-s)',
                      border: '1px solid var(--line)',
                      background: 'var(--surface)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <p className="ui-small" style={{margin: 0}}>
                      Guest profiles don&apos;t have an email address. Link an email to get reminders across devices, or
                      enable browser push notifications on this device.
                    </p>
                    <div style={{display: 'flex', flexWrap: 'wrap', gap: 8}}>
                      <LinkButton href="/sign-in" variant="secondary">
                        Sign in with email
                      </LinkButton>
                      <Button
                        type="button"
                        variant="secondary"
                        loading={pushBusy}
                        onClick={() => void enableBrowserPush()}
                      >
                        {pushSubscribed ? 'Push notifications enabled' : 'Enable browser push'}
                      </Button>
                    </div>
                  </div>
                ) : null}

                {reminder && !guest ? (
                  <>
                    <div className="rd-set-row rd-set-row--static" style={{padding: '4px 0'}}>
                      <div className="rd-set-row__main">
                        <p className="rd-set-row__title" id="reminder-active-label">Send daily study reminders</p>
                        <p className="rd-meta rd-set-row__sub" id="reminder-active-hint">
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
                        <span className="rd-switch__thumb" />
                      </button>
                    </div>

                    <div className="rd-set-row rd-set-row--static" style={{padding: '4px 0'}}>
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

                    {reminderChannel === 'push' ? (
                      <div>
                        <Button
                          type="button"
                          variant="secondary"
                          loading={pushBusy}
                          onClick={() => void enableBrowserPush()}
                        >
                          {pushSubscribed ? 'Browser push connected' : 'Enable browser push on this device'}
                        </Button>
                      </div>
                    ) : null}
                  </>
                ) : null}

                {pushNotice ? (
                  <p className="rd-meta" style={{margin: 0}}>
                    {pushNotice}
                  </p>
                ) : null}

                {reminder ? (
                  <div>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => handleReminder('')}
                    >
                      Clear study time
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* YOUR DATA */}
      <section aria-labelledby="data-heading">
        <p id="data-heading" className="rd-caps rd-set-group-label">YOUR DATA</p>
        <div className="rd-card rd-set-card">
          <a
            href="/settings/export"
            download
            className="rd-set-row"
          >
            <span className="rd-set-row__main">
              <span className="rd-set-row__title">Download my study history</span>
              <span className="rd-meta rd-set-row__sub">
                A backup file of your answers, logs, and settings (JSON format). Not a sign-in or restore code.
              </span>
            </span>
            <DownloadIcon />
          </a>

          <div className="rd-set-row rd-set-row--static rd-set-row--rule rd-set-anki-export">
            <div className="rd-set-row__main">
              <p className="rd-set-row__title">Export traps to Anki</p>
              <p className="rd-meta rd-set-row__sub">
                Packaged .apkg deck with subject tags and study prompts, or plain .tsv.
              </p>
              {ankiExportNotice ? (
                <p className="rd-meta rd-set-row__sub">{ankiExportNotice}</p>
              ) : null}
            </div>
            <div className="rd-set-anki-actions">
              <Button
                type="button"
                variant="secondary"
                disabled={ankiExporting || concepts.length === 0}
                loading={ankiExporting}
                onClick={() => void handleExportApkg()}
              >
                .apkg
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={concepts.length === 0}
                onClick={handleExportTsv}
              >
                .tsv
              </Button>
            </div>
          </div>

          <button
            type="button"
            className="rd-set-row rd-set-row--rule"
            aria-expanded={ankiImportOpen}
            onClick={() => setAnkiImportOpen((v) => !v)}
          >
            <span className="rd-set-row__main">
              <span className="rd-set-row__title">Import from Anki (.apkg or .tsv)</span>
              <span className="rd-meta rd-set-row__sub">
                Match cards from an Anki deck into your Recall trap log.
              </span>
            </span>
            <Chevron open={ankiImportOpen} />
          </button>
          {ankiImportOpen ? (
            <div className="rd-set-expand">
              <input
                ref={ankiFileRef}
                type="file"
                accept=".apkg,.tsv,.txt,text/tab-separated-values,text/plain"
                className="sr-only"
                id="anki-import-file"
                onChange={(e) => void handleAnkiFile(e)}
              />
              {ankiRows === null ? (
                <div className="rd-bulk-panel">
                  <p className="ui-small student-muted" style={{margin: 0}}>
                    Upload a legacy Anki deck (.apkg, up to 10 MB) or tab-separated notes (.tsv / .txt, up to 1 MB).
                    HTML is stripped and nothing is saved until you confirm.
                  </p>
                  <div>
                    <Button
                      type="button"
                      variant="secondary"
                      loading={ankiParsing}
                      onClick={() => ankiFileRef.current?.click()}
                    >
                      {ankiParsing ? 'Reading Anki deck…' : 'Choose .apkg or .tsv file'}
                    </Button>
                  </div>
                  {ankiDoneNotice ? (
                    <p className="student-notice">
                      {ankiDoneNotice} <Link href="/traps">View traps</Link>
                    </p>
                  ) : null}
                  {ankiError ? (
                    <div className="rd-bulk-review__alert">
                      <p className="student-error" style={{margin: 0}}>{ankiError.error}</p>
                      <p className="ui-small student-muted" style={{margin: 0}}>{ankiError.recovery}</p>
                    </div>
                  ) : null}
                </div>
              ) : (
                <BulkImportReview
                  rows={ankiRows}
                  subjects={subjects}
                  mode="anki"
                  saving={ankiSaving}
                  truncatedInfo={ankiTruncated}
                  rowStatus={ankiRowStatus}
                  confirmLabel={`Import ${ankiRows.filter((r) => r.selected && (r.conceptId !== null || r.notListedSubject !== null)).length} traps`}
                  onChangeRow={updateAnkiRow}
                  onToggleAll={toggleAllAnkiRows}
                  onConfirm={() => void submitAnkiImport(false)}
                  onRetryFailed={() => void submitAnkiImport(true)}
                  onCancel={() => {
                    setAnkiRows(null);
                    setAnkiRowStatus({});
                    setAnkiTruncated(null);
                    setAnkiGtId(null);
                  }}
                />
              )}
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
              <span className="rd-meta rd-set-row__sub">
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
                        ? `Full QBank (${fmtCount(totalBankQuestions)} questions)`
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
                      <button
                        key={s.subject}
                        type="button"
                        className={`rd-reset-chip${selected ? ' rd-reset-chip--selected' : ''}`}
                        aria-pressed={selected}
                        onClick={() => toggleResetSubject(s.subject)}
                      >
                        <span className="rd-reset-chip__left">
                          <CheckCircleIcon checked={selected} />
                          <span className="rd-reset-chip__name">{s.subject}</span>
                        </span>
                        {s.total > 0 ? (
                          <span className="rd-reset-chip__meta rd-num">
                            {fmtCount(s.answered)}/{fmtCount(s.total)}{done ? ' done' : ''}
                          </span>
                        ) : null}
                      </button>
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
                  <p className="rd-caps rd-reset-summary__heading">Resets</p>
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
                  <p className="rd-caps rd-reset-summary__heading">Stays intact</p>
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
                hint="Erases your answers, review schedule, baseline and recheck, logged tests and mistakes, concept progress, question reports and settings. This cannot be undone."
              />
              <Button
                variant="danger-ghost"
                size="lg"
                className="student-cta"
                disabled={confirm !== CONFIRM_WORD}
                loading={deleting}
                onClick={() => void deleteAll()}
                style={{marginTop: 12}}
              >
                Delete everything
              </Button>
            </div>
          ) : null}
        </div>
      </section>

      {/* ACCOUNT */}
      <section aria-labelledby="access-heading">
        <p id="access-heading" className="rd-caps rd-set-group-label">ACCOUNT</p>
        <div className="rd-card rd-set-card">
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
                  <span className="rd-meta rd-set-row__sub">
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
                <p className="rd-meta rd-set-row__sub">
                  Sign in on any device with a 6-digit code sent to this address.
                </p>
              </div>
              <span className="rd-meta rd-set-row__val">{email}</span>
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
                <p className="ui-small student-muted" style={{marginTop: 10}}>
                  Your answers are saved to a guest profile on Recall. Your access to that progress is tied to this
                  browser; clearing cookies can cut off access. To remove saved study data, use Delete everything under
                  Your data.
                </p>
              ) : null}
              <p className="ui-small student-muted" style={{marginTop: 10}}>
                Made by {MAKER_NAME}. © 2026 {MAKER_NAME}.
              </p>
            </div>
          ) : null}

          {showOnboarding ? (
            <>
              <Link href="/guide" className="rd-set-row rd-set-row--rule">
                <span className="rd-set-row__main">
                  <span className="rd-set-row__title">How Recall works</span>
                </span>
                <Chevron />
              </Link>
              <Link href="/onboarding?next=/settings" className="rd-set-row rd-set-row--rule">
                <span className="rd-set-row__main">
                  <span className="rd-set-row__title">Change exam and sitting month</span>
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
                  className={`rd-set-row__sub ${tipsResetNotice.tone === 'error' ? 'student-error' : 'rd-meta'}`}
                  style={{padding: '0 14px 10px'}}
                >
                  {tipsResetNotice.text}
                </p>
              ) : null}
            </>
          ) : null}

          {signOutSlot}
        </div>
      </section>
    </div>
  );
}
