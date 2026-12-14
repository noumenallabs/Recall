'use client';

import {useState} from 'react';
import Link from 'next/link';
import {Button} from '../ui';
import {reportQuestionIssue} from '../../app/question-issue-actions';

const categories = [
  ['answer_key', 'Answer key'],
  ['wording', 'Question wording'],
  ['media', 'Missing or unclear image'],
  ['explanation', 'Source or explanation'],
] as const;

/**
 * `inline` drops the disclosure: used when the sticky bar's Report button has already
 * opened the panel, so the student isn't asked to open it a second time.
 */
export function QuestionIssueForm({itemId, versionId, inline = false}: {itemId: string; versionId: string; inline?: boolean}) {
  const [kind, setKind] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState('');

  const form = (
    <form
      className="student-section"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!kind || busy) return;
        setBusy(true);
        setMessage('');
        try {
          const trimmed = note.trim();
          const result = await reportQuestionIssue({
            itemId,
            versionId,
            kind,
            note: trimmed ? trimmed : null,
          });
          if (result.ok) {
            setSaved(true);
            setMessage('Report saved for this question version.');
          } else {
            setMessage(result.message);
          }
        } catch {
          setMessage('The report could not be sent. Try again.');
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="ui-small student-muted">
        Your earlier answer stays as recorded. The corrected question comes back in your queue.
      </p>
      <label className="ui-field">
        <span className="ui-field__label">Issue category</span>
        <select
          className="ui-input"
          value={kind}
          onChange={(event) => setKind(event.target.value)}
          required
          disabled={saved}
        >
          <option value="">Choose a category</option>
          {categories.map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>
      <label className="ui-field">
        <span className="ui-field__label">Note (optional)</span>
        <textarea
          className="ui-input"
          rows={2}
          maxLength={500}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Which option, fact, or wording looks off?"
          disabled={saved}
        />
      </label>
      <div className="student-actions-row">
        <Button type="submit" size="md" variant="secondary" disabled={!kind || busy || saved}>
          {busy ? 'Sending…' : saved ? 'Report sent' : 'Send report'}
        </Button>
        {saved ? (
          <Link href="/settings/reports" className="ui-small">
            Follow your reports
          </Link>
        ) : null}
      </div>
      {message ? <p className="ui-small" role="status">{message}</p> : null}
    </form>
  );

  if (inline) return form;
  return (
    <details className="student-section">
      <summary>Report an issue with this question</summary>
      {form}
    </details>
  );
}
