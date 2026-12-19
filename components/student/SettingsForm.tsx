'use client';

import {useState} from 'react';
import type {ReactNode} from 'react';
import Link from 'next/link';
import {Button, LinkButton, TextField} from '../ui';
import type {Prefs, ReminderChannel} from '../../lib/traps';
import {examMeta} from '../../lib/onboarding';
import {COMMON_TIMEZONES, isValidTimeZone} from '../../lib/reminder-schedule';
import {previewActions, realActions} from './actions';
import {replayOnboardingAction} from '../../app/student-actions';
import {HOME_TOUR_KEY} from './HomeTour';
import {clearRecallStorage} from './ProfileScope';
import {MAKER_NAME} from '../../lib/brand';

const CONFIRM_WORD = 'DELETE';

function Chevron({open}: {open?: boolean}) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`rd-chev${open ? ' rd-chev--open' : ''}`}
      aria-hidden="true"
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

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

export function SettingsForm({
  initial,
  hasPushSubscription = false,
  vapidPublicKey = null,
  preview = false,
  showOnboarding = false,
  guest = false,
  signOutSlot = null,
}: {
  initial: Prefs;
  hasPushSubscription?: boolean;
  vapidPublicKey?: string | null;
  preview?: boolean;
  showOnboarding?: boolean;
  guest?: boolean;
  signOutSlot?: ReactNode;
}) {
  const act = preview ? previewActions : realActions;
  const [exam, setExam] = useState<Prefs['exam']>(initial.exam);
  const [showMarks, setShowMarks] = useState(initial.showMarks);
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

  const [timeOpen, setTimeOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  const [replaying, setReplaying] = useState(false);
  const [tipsResetNotice, setTipsResetNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);

  const tzOptions = COMMON_TIMEZONES.includes(reminderTz)
    ? COMMON_TIMEZONES
    : [reminderTz, ...COMMON_TIMEZONES];

  async function savePrefs(next: {
    exam: Prefs['exam'];
    showMarks: boolean;
    reminder: string;
    reminderTz: string;
    reminderEnabled: boolean;
    reminderChannel: ReminderChannel;
  }) {
    setSaving(true);
    setStatus(null);
    const r = await act.setPrefsAction({
      exam: next.exam,
      showMarks: next.showMarks,
      reminder: next.reminder === '' ? null : next.reminder,
      reminderTz: next.reminderTz,
      reminderEnabled: next.reminder === '' ? false : next.reminderEnabled,
      reminderChannel: next.reminderChannel,
    });
    setSaving(false);
    setStatus(r.ok ? {tone: 'ok', text: 'Saved.'} : {tone: 'error', text: r.message});
  }

  function handleExam(nextExam: Prefs['exam']) {
    if (nextExam === exam) return;
    setExam(nextExam);
    void savePrefs({exam: nextExam, showMarks, reminder, reminderTz, reminderEnabled, reminderChannel});
  }

  function handleShowMarks() {
    const nextShow = !showMarks;
    setShowMarks(nextShow);
    void savePrefs({exam, showMarks: nextShow, reminder, reminderTz, reminderEnabled, reminderChannel});
  }

  function handleReminder(nextReminder: string) {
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
    void savePrefs({exam, showMarks, reminder: nextReminder, reminderTz: nextTz, reminderEnabled: nextEnabled, reminderChannel});
  }

  function handleReminderTz(nextTz: string) {
    setReminderTz(nextTz);
    void savePrefs({exam, showMarks, reminder, reminderTz: nextTz, reminderEnabled, reminderChannel});
  }

  function handleReminderEnabled() {
    if (!reminder) return;
    const nextEnabled = !reminderEnabled;
    setReminderEnabled(nextEnabled);
    void savePrefs({exam, showMarks, reminder, reminderTz, reminderEnabled: nextEnabled, reminderChannel});
  }

  function handleReminderChannel(nextChannel: ReminderChannel) {
    if (nextChannel === reminderChannel) return;
    setReminderChannel(nextChannel);
    void savePrefs({exam, showMarks, reminder, reminderTz, reminderEnabled, reminderChannel: nextChannel});
  }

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
      setPushSubscribed(true);
      setReminderChannel('push');
      const nextEnabled = Boolean(reminder);
      setReminderEnabled(nextEnabled);
      await savePrefs({
        exam,
        showMarks,
        reminder,
        reminderTz,
        reminderEnabled: nextEnabled,
        reminderChannel: 'push',
      });
      setPushNotice('Browser push reminders enabled on this device.');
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
    if (preview) {
      setReplaying(false);
      setTipsResetNotice('Tips will show again on each page’s next visit.');
      return;
    }
    const r = await replayOnboardingAction();
    try {
      window.localStorage.removeItem(HOME_TOUR_KEY);
    } catch {
      // Storage may be unavailable.
    }
    setReplaying(false);
    setTipsResetNotice(
      r.ok ? 'Tips will show again on each page’s next visit.' : r.message,
    );
  }

  async function deleteAll() {
    if (deleting || confirm !== CONFIRM_WORD) return;
    setDeleting(true);
    setStatus(null);
    const r = await act.deleteMyDataAction(CONFIRM_WORD);
    setDeleting(false);
    if (!r.ok) {
      setStatus({tone: 'error', text: r.message});
      return;
    }
    clearRecallStorage();
    setDeleted(true);
  }

  if (deleted) {
    return (
      <section className="student-section" aria-labelledby="deleted-heading" style={{marginTop: 22}}>
        <h2 id="deleted-heading" className="ui-heading" role="status">Your study data was deleted.</h2>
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
      {status ? (
        <p
          role="status"
          className={`rd-set-status ${status.tone === 'error' ? 'student-error' : 'rd-meta'}`}
        >
          {saving ? 'Saving…' : status.text}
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
            <div className="rd-set-seg" role="radiogroup" aria-label="Exam">
              <button
                type="button"
                role="radio"
                aria-checked={exam === 'neetpg'}
                className={`rd-set-seg__btn${exam === 'neetpg' ? ' rd-set-seg__btn--on' : ''}`}
                onClick={() => handleExam('neetpg')}
              >
                NEET PG
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={exam === 'inicet'}
                className={`rd-set-seg__btn${exam === 'inicet' ? ' rd-set-seg__btn--on' : ''}`}
                onClick={() => handleExam('inicet')}
              >
                INI-CET
              </button>
            </div>
          </div>

          <div className="rd-set-row rd-set-row--static rd-set-row--rule">
            <div className="rd-set-row__main">
              <p className="rd-set-row__title" id="marks-label">Show marks lost</p>
              <p className="rd-meta rd-set-row__sub" id="marks-hint">
                Uses your exam&apos;s marking, {shortMarking(exam)}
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
                    role="status"
                    style={{
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-sm, 6px)',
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
                      <div className="rd-set-seg" role="radiogroup" aria-label="Reminder delivery channel">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={reminderChannel === 'email'}
                          className={`rd-set-seg__btn${reminderChannel === 'email' ? ' rd-set-seg__btn--on' : ''}`}
                          onClick={() => handleReminderChannel('email')}
                        >
                          Email
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={reminderChannel === 'push'}
                          className={`rd-set-seg__btn${reminderChannel === 'push' ? ' rd-set-seg__btn--on' : ''}`}
                          onClick={() => handleReminderChannel('push')}
                        >
                          Push
                        </button>
                      </div>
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
                  <p role="status" className="rd-meta" style={{margin: 0}}>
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
                JSON copy of your answers, logs and settings. Not a sign-in or restore code.
              </span>
            </span>
            <DownloadIcon />
          </a>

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
          <button
            type="button"
            className="rd-set-row"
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
                  {tipsResetNotice ? (
                    <span className="rd-meta rd-set-row__sub" role="status">{tipsResetNotice}</span>
                  ) : null}
                </span>
                <Chevron />
              </button>
            </>
          ) : null}

          {signOutSlot}
        </div>
      </section>
    </div>
  );
}
