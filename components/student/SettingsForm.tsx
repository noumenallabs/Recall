'use client';

import {useState} from 'react';
import type {FormEvent} from 'react';
import {useRouter} from 'next/navigation';
import {Button, SelectField, TextField, buttonClassName} from '../ui';
import type {Prefs} from '../../lib/traps';
import {previewActions, realActions} from './actions';
import {UtilityGlyph} from '../svg/ExamPrimitives';

const CONFIRM_WORD = 'DELETE';

export function SettingsForm({initial, preview = false}: {initial: Prefs; preview?: boolean}) {
  const act = preview ? previewActions : realActions;
  const router = useRouter();
  const [exam, setExam] = useState<Prefs['exam']>(initial.exam);
  const [showMarks, setShowMarks] = useState(initial.showMarks);
  const [reminder, setReminder] = useState(initial.reminder ?? '');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{tone: 'ok' | 'error'; text: string} | null>(null);
  const [confirm, setConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setStatus(null);
    const r = await act.setPrefsAction({exam, showMarks, reminder: reminder === '' ? null : reminder});
    setSaving(false);
    setStatus(r.ok ? {tone: 'ok', text: 'Saved.'} : {tone: 'error', text: r.message});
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
    router.replace('/');
  }

  return (
    <div className="student-stack">
      <form className="student-stack" onSubmit={(e) => void save(e)}>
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
          label="Daily reminder (optional)"
          type="time"
          value={reminder}
          onChange={(e) => setReminder(e.target.value)}
          hint="Reminders are coming soon. Your time is saved for later."
        />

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

      <section className="student-section" aria-labelledby="data-heading">
        <h2 id="data-heading" className="ui-heading">Your data</h2>
        <a
          className={buttonClassName('secondary', 'lg', 'student-cta')}
          href="/settings/export"
          download
          style={{display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8}}
        >
          <UtilityGlyph kind="export" size={16} />
          <span>Download my data</span>
        </a>
        <TextField
          label={`Type ${CONFIRM_WORD} to confirm`}
          autoComplete="off"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          hint="Removes your traps, logs and settings from Recall. This cannot be undone."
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
