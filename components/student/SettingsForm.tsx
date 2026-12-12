'use client';

import {useState} from 'react';
import type {FormEvent} from 'react';
import {Button, LinkButton, SelectField, TextField, buttonClassName} from '../ui';
import type {Prefs} from '../../lib/traps';
import {previewActions, realActions} from './actions';
import {replayOnboardingAction} from '../../app/student-actions';
import {clearRecallStorage} from './ProfileScope';
import {UtilityGlyph} from '../svg/ExamPrimitives';

const CONFIRM_WORD = 'DELETE';

export function SettingsForm({
  initial,
  preview = false,
  showOnboarding = false,
}: {
  initial: Prefs;
  preview?: boolean;
  showOnboarding?: boolean;
}) {
  const act = preview ? previewActions : realActions;
  const [exam, setExam] = useState<Prefs['exam']>(initial.exam);
  const [showMarks, setShowMarks] = useState(initial.showMarks);
  const [reminder, setReminder] = useState(initial.reminder ?? '');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{tone: 'ok' | 'error'; text: string} | null>(null);
  const [replaying, setReplaying] = useState(false);
  const [tipsResetNotice, setTipsResetNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setStatus(null);
    const r = await act.setPrefsAction({exam, showMarks, reminder: reminder === '' ? null : reminder});
    setSaving(false);
    setStatus(r.ok ? {tone: 'ok', text: 'Saved.'} : {tone: 'error', text: r.message});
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
      <section className="student-section" aria-labelledby="deleted-heading">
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
    <div className="student-stack">
      <form className="student-stack" onSubmit={(e) => void save(e)}>
        <section className="student-section" aria-labelledby="prefs-heading">
          <h2 id="prefs-heading" className="ui-heading">Study preferences</h2>
          <SelectField label="Exam" value={exam} onChange={(e) => setExam(e.target.value as Prefs['exam'])}>
            <option value="neetpg">NEET PG</option>
            <option value="inicet">INI-CET</option>
          </SelectField>

          <label className="student-switch">
            <input
              type="checkbox"
              role="switch"
              checked={showMarks}
              onChange={(e) => setShowMarks(e.target.checked)}
              aria-describedby="marks-hint"
            />
            <span>
              <span className="student-switch__label">Show marks forgone</span>
              <span id="marks-hint" className="ui-small student-muted student-switch__hint">
                Marks forgone, using your exam’s marking (+4/−1 or +1/−⅓). Off by default.
              </span>
            </span>
          </label>

          <TextField
            label="Preferred study time (optional)"
            type="time"
            value={reminder}
            onChange={(e) => setReminder(e.target.value)}
            hint="Recall doesn't send reminders yet. This is saved as a preference only."
          />
        </section>

        {status ? (
          <p role="status" className={status.tone === 'error' ? 'student-error' : 'student-muted'}>
            {status.text}
          </p>
        ) : null}

        <div className="student-cta-group">
          <Button type="submit" size="lg" className="student-cta" loading={saving}>
            Save settings
          </Button>
        </div>
      </form>

      {showOnboarding ? (
        <section className="student-section" aria-labelledby="getting-started-heading">
          <h2 id="getting-started-heading" className="ui-heading">Getting started</h2>
          <div className="student-cta-group">
            <LinkButton href="/guide" variant="secondary" size="lg" className="student-cta">
              See how Recall works
            </LinkButton>
            <LinkButton href="/onboarding?step=1" variant="secondary" size="lg" className="student-cta">
              Change exam and sitting month
            </LinkButton>
            <Button
              type="button"
              variant="secondary"
              size="lg"
              className="student-cta"
              loading={replaying}
              onClick={() => void showTipsAgain()}
            >
              Show tips again
            </Button>
          </div>
          {tipsResetNotice ? (
            <p role="status" className="ui-small student-muted">
              {tipsResetNotice}
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="student-section" aria-labelledby="data-heading">
        <h2 id="data-heading" className="ui-heading">Your data</h2>
        <a
          className={buttonClassName('secondary', 'lg', 'student-cta')}
          href="/settings/export"
          download
          style={{display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8}}
        >
          <UtilityGlyph kind="export" size={16} />
          <span>Download my study history (JSON)</span>
        </a>
        <p className="ui-small student-muted">
          A copy of your answers, schedules, logs and settings. It is not a sign-in or restore code.
        </p>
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
        >
          <span style={{display: 'inline-flex', alignItems: 'center', gap: 8}}>
            <UtilityGlyph kind="danger" size={16} />
            <span>Delete all my data</span>
          </span>
        </Button>
      </section>
    </div>
  );
}
