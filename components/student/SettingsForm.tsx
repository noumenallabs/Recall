'use client';

import {useRef, useState} from 'react';
import type {ReactNode} from 'react';
import Link from 'next/link';
import {Button, LinkButton, TextField} from '../ui';
import type {Prefs} from '../../lib/traps';
import {examMeta} from '../../lib/onboarding';
import {previewActions, realActions} from './actions';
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

export function SettingsForm({
  initial,
  preview = false,
  showOnboarding = false,
  guest = false,
  signOutSlot = null,
}: {
  initial: Prefs;
  preview?: boolean;
  showOnboarding?: boolean;
  guest?: boolean;
  signOutSlot?: ReactNode;
}) {
  const act = preview ? previewActions : realActions;
  const [exam, setExam] = useState<Prefs['exam']>(initial.exam);
  const [showMarks, setShowMarks] = useState(initial.showMarks);
  const [reminder, setReminder] = useState(initial.reminder ?? '');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{tone: 'ok' | 'error'; text: string} | null>(null);

  const [timeOpen, setTimeOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  const [replaying, setReplaying] = useState(false);
  const [tipsResetNotice, setTipsResetNotice] = useState<{tone: 'ok' | 'error'; text: string} | null>(null);
  const [confirm, setConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const saveSeqRef = useRef(0);

  type PrefsSnapshot = {exam: Prefs['exam']; showMarks: boolean; reminder: string};

  async function savePrefs(next: PrefsSnapshot, prev: PrefsSnapshot) {
    const seq = ++saveSeqRef.current;
    setSaving(true);
    setStatus(null);
    try {
      const r = await act.setPrefsAction({
        exam: next.exam,
        showMarks: next.showMarks,
        reminder: next.reminder === '' ? null : next.reminder,
      });
      if (seq !== saveSeqRef.current) return;
      if (r.ok) {
        setStatus({tone: 'ok', text: 'Saved.'});
      } else {
        setExam(prev.exam);
        setShowMarks(prev.showMarks);
        setReminder(prev.reminder);
        setStatus({tone: 'error', text: r.message});
      }
    } catch {
      if (seq !== saveSeqRef.current) return;
      setExam(prev.exam);
      setShowMarks(prev.showMarks);
      setReminder(prev.reminder);
      setStatus({tone: 'error', text: 'Could not save settings. Check your connection and try again.'});
    } finally {
      if (seq === saveSeqRef.current) setSaving(false);
    }
  }

  function handleExam(nextExam: Prefs['exam']) {
    if (nextExam === exam) return;
    const prev: PrefsSnapshot = {exam, showMarks, reminder};
    setExam(nextExam);
    void savePrefs({exam: nextExam, showMarks, reminder}, prev);
  }

  function handleShowMarks() {
    const prev: PrefsSnapshot = {exam, showMarks, reminder};
    const nextShow = !showMarks;
    setShowMarks(nextShow);
    void savePrefs({exam, showMarks: nextShow, reminder}, prev);
  }

  function handleReminder(nextReminder: string) {
    const prev: PrefsSnapshot = {exam, showMarks, reminder};
    setReminder(nextReminder);
    void savePrefs({exam, showMarks, reminder: nextReminder}, prev);
  }

  async function showTipsAgain() {
    if (replaying) return;
    setReplaying(true);
    setTipsResetNotice(null);
    try {
      if (preview) {
        setTipsResetNotice({tone: 'ok', text: 'Tips will show again on each page’s next visit.'});
        return;
      }
      const r = await act.replayOnboardingAction();
      if (r.ok) {
        try {
          window.localStorage.removeItem(HOME_TOUR_KEY);
        } catch {
          // Storage may be unavailable.
        }
        setTipsResetNotice({tone: 'ok', text: 'Tips will show again on each page’s next visit.'});
      } else {
        setTipsResetNotice({tone: 'error', text: r.message});
      }
    } catch {
      setTipsResetNotice({tone: 'error', text: 'Could not reset tips. Check your connection and try again.'});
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
      {saving || status ? (
        <p
          role={!saving && status?.tone === 'error' ? 'alert' : 'status'}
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
              <span className="rd-set-row__title">Study time</span>
              <span className="rd-meta rd-set-row__sub">Saved only. No reminders yet.</span>
            </span>
            <span className="rd-meta rd-set-row__val">{reminder || 'Not set'}</span>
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
                  hint="Saved only. No reminders yet."
                />
                {reminder ? (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => handleReminder('')}
                    style={{marginTop: 8}}
                  >
                    Clear study time
                  </Button>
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
                    <span
                      className={`rd-set-row__sub ${tipsResetNotice.tone === 'error' ? 'student-error' : 'rd-meta'}`}
                      role={tipsResetNotice.tone === 'error' ? 'alert' : 'status'}
                    >
                      {tipsResetNotice.text}
                    </span>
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
