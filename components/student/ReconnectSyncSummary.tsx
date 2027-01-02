'use client';

import {useId, useState} from 'react';
import Link from 'next/link';
import {Button} from '../ui/Button';
import {formatReviewDue} from '../../lib/practice-session';
import {todayLocal} from './format';
import type {SyncedAnswerSummary, SyncedVersionNotice} from './usePracticeSession';

export function ReconnectSyncSummary({
  syncedResults,
  versionChanged,
  onDismiss,
}: {
  syncedResults: SyncedAnswerSummary[];
  versionChanged: SyncedVersionNotice[];
  onDismiss: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const rightCount = syncedResults.filter((r) => r.correct).length;
  const wrongCount = syncedResults.length - rightCount;
  const today = typeof window !== 'undefined' ? todayLocal() : null;

  return (
    <section className="mp-sync-summary" aria-label="Reconnect sync summary">
      <div className="mp-offline-banner__row">
        <div>
          {syncedResults.length > 0 ? (
            <p className="ui-small">
              <strong>
                Synced {syncedResults.length} queued {syncedResults.length === 1 ? 'answer' : 'answers'}:
              </strong>{' '}
              {rightCount} right, {wrongCount} wrong.
            </p>
          ) : null}
          {versionChanged.length > 0 ? (
            <p className="ui-small">
              <strong>
                {versionChanged.length} {versionChanged.length === 1 ? 'question was updated' : 'questions were updated'} while you were offline.
              </strong>{' '}
              Answer {versionChanged.length === 1 ? 'the new version' : 'the new versions'} again.
            </p>
          ) : null}
        </div>
        <div className="student-actions-row">
          {syncedResults.length > 0 || versionChanged.length > 0 ? (
            <Button
              variant="secondary"
              size="md"
              aria-expanded={expanded}
              aria-controls={listId}
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? 'Hide details' : 'Review synced items'}
            </Button>
          ) : null}
          <Button variant="ghost" size="md" onClick={onDismiss}>
            Dismiss
          </Button>
        </div>
      </div>

      {expanded ? (
        <ul id={listId} className="mp-sync-summary__list">
          {syncedResults.map((res, idx) => {
            const due = formatReviewDue(res.dueOn, today);
            return (
              <li key={`${res.itemId}-${idx}`} className="mp-sync-summary__item">
                <div>
                  <p className="ui-small">
                    <strong>{res.correct ? 'Right' : 'Wrong'}</strong> · {res.title}
                  </p>
                  {due ? (
                    <p className="ui-small student-muted">Review again {due}</p>
                  ) : null}
                </div>
                <Link href={`/practice?item=${res.itemId}`} className="ui-small">
                  Practise again
                </Link>
              </li>
            );
          })}
          {versionChanged.map((vc, idx) => (
            <li key={`vc-${vc.itemId}-${idx}`} className="mp-sync-summary__item">
              <div>
                <p className="ui-small">
                  <strong>Version changed</strong> · {vc.title}
                </p>
                <p className="ui-small student-muted">Previous version was not graded.</p>
              </div>
              {vc.itemId ? (
                <Link href={`/practice?item=${vc.itemId}`} className="ui-small">
                  Answer updated question
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
