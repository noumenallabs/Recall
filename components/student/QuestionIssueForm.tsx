'use client';

import {useState} from 'react';
import {Button} from '../ui';
import {reportQuestionIssue} from '../../app/question-issue-actions';

const categories = [
  ['answer_key', 'Answer key'],
  ['wording', 'Question wording'],
  ['media', 'Missing or unclear image'],
  ['explanation', 'Source or explanation'],
] as const;

export function QuestionIssueForm({itemId, versionId}: {itemId: string; versionId: string}) {
  const [kind, setKind] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  return (
    <details className="student-section">
      <summary>Report an issue with this question</summary>
      <form onSubmit={async event => {
        event.preventDefault();
        if (!kind || busy) return;
        setBusy(true);
        setMessage('');
        try {
          const result = await reportQuestionIssue({itemId, versionId, kind});
          setMessage(result.ok ? 'Report saved for this question version.' : result.message);
        } catch {
          setMessage('The report could not be sent. Try again.');
        } finally {
          setBusy(false);
        }
      }}>
        <p className="ui-small student-muted">Sends the category and this question version. No free text is collected.</p>
        <label>
          Issue category{' '}
          <select value={kind} onChange={event => setKind(event.target.value)} required>
            <option value="">Choose a category</option>
            {categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <Button type="submit" size="md" variant="secondary" disabled={!kind || busy}>{busy ? 'Sending…' : 'Send report'}</Button>
        <p className="ui-small" role="status">{message}</p>
      </form>
    </details>
  );
}
